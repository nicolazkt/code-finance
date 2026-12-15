import {
  cashFlowByCurrency,
  resolveCashFlow,
} from "../../domain/finance/cash-flow.mts";
import {
  isHealthProvisionalRow,
  isHealthUnlinkedRefundRow,
  isHealthUnresolvedRow,
} from "../../domain/finance/classification-confidence.mts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import { addDays, movementDate } from "../../domain/finance/values.mts";
import { transferPair } from "../../domain/finance/presentation.mts";
import { matchesTransferReference } from "../../domain/finance/categorization.mts";
import type { TransactionFilters } from "../../validation/financial-workspace.mts";

import { readFlowRows } from "./financial-flow.mts";

const institutionSelect = {
  displayName: true,
  institution: true,
  source: true,
} as const;
export function institutionName(row: {
  displayName: string | null;
  institution: string | null;
  source: string;
}) {
  return (
    row.displayName ??
    (row.source === "FIXTURE" ? row.institution : null) ??
    "Instituição não confirmada"
  );
}

const accountLabels = {
  id: true,
  name: true,
  displayName: true,
  type: true,
  subtype: true,
  currency: true,
  availability: true,
} as const;

export function accountDisplayName(account: {
  displayName?: string | null;
  name?: string | null;
  type?: string;
}) {
  return (
    account.displayName?.trim() ||
    account.name?.trim() ||
    (account.type === "CREDIT" ? "Cartão sem nome" : "Conta sem nome")
  );
}
const accountSelect = {
  ...accountLabels,
  balance: true,
  automaticallyInvestedBalance: true,
  balanceInvestmentTreatment: true,
  overdraftContractedLimit: true,
  overdraftUsedLimit: true,
  unarrangedOverdraftAmount: true,
  creditLimit: true,
  availableCreditLimit: true,
  cycleDueDate: true,
  cycleCloseDate: true,
  connection: { select: institutionSelect },
} as const;

export function listConnections(db: PrismaClient, userId: string) {
  return db.bankConnection.findMany({
    where: { userId },
    orderBy: { id: "asc" },
    select: {
      id: true,
      ...institutionSelect,
      availability: true,
      consentExpiresAt: true,
      institutionUpdatedAt: true,
      lastSuccessfulSyncAt: true,
      runs: {
        take: 1,
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        select: { state: true },
      },
      accounts: {
        where: { type: { not: "CREDIT" } },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: accountSelect,
      },
    },
  });
}

export function getAccount(
  db: PrismaClient,
  userId: string,
  id: string,
  credit: boolean,
) {
  return db.account.findFirst({
    where: { userId, id, type: credit ? "CREDIT" : { not: "CREDIT" } },
    select: accountSelect,
  });
}

export function listCards(db: PrismaClient, userId: string) {
  return db.account.findMany({
    where: { userId, type: "CREDIT" },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: accountSelect,
  });
}

const transferLink = {
  where: { kind: "TRANSFER" as const },
  take: 1,
  select: { id: true },
};
const transactionListSelect = {
  id: true,
  movementDate: true,
  description: true,
  merchantName: true,
  originalType: true,
  operationType: true,
  amount: true,
  currency: true,
  status: true,
  effectiveCategory: {
    select: { id: true, name: true, color: true, icon: true },
  },
  categoryOrigin: true,
  categoryReason: true,
  classification: true,
  classificationOrigin: true,
  reviewState: true,
  outgoingLinks: transferLink,
  incomingLinks: transferLink,
  account: {
    select: { ...accountLabels, connection: { select: institutionSelect } },
  },
} as const;
export type ListedTransaction = Prisma.TransactionGetPayload<{
  select: typeof transactionListSelect;
}>;

const noTransfer = {
  outgoingLinks: { none: { kind: "TRANSFER" } },
  incomingLinks: { none: { kind: "TRANSFER" } },
} satisfies Prisma.TransactionWhereInput;
const hasTransfer = { NOT: noTransfer } satisfies Prisma.TransactionWhereInput;

export function effectiveDecision(row: ListedTransaction) {
  if (row.outgoingLinks.length || row.incomingLinks.length) {
    return {
      classification: "INTERNAL_TRANSFER" as const,
      review: "REVIEWED" as const,
    };
  }
  return { classification: row.classification, review: row.reviewState };
}

function matchesAttention(
  value: TransactionFilters["attention"],
): Prisma.TransactionWhereInput {
  if (!value) return {};
  if (value === "health") {
    return {
      status: "POSTED",
      currency: "BRL",
      classification: "UNCLASSIFIED",
      ...noTransfer,
    };
  }
  if (value === "unlinked-refunds") {
    return {
      status: "POSTED",
      currency: "BRL",
      classification: "REVERSAL",
      ...noTransfer,
    };
  }
  if (value === "health-all") {
    return {
      status: "POSTED",
      currency: "BRL",
      ...noTransfer,
      OR: [{ classification: "UNCLASSIFIED" }, { classification: "REVERSAL" }],
    };
  }
  return {
    status: "POSTED",
    currency: "BRL",
    classification: "EXPENSE",
    ...noTransfer,
    categoryReason: { in: ["PROVISIONAL_PIX", "PROVISIONAL_GENERIC"] },
  };
}

function matchesClassification(
  value: TransactionFilters["classification"],
): Prisma.TransactionWhereInput {
  if (!value) return {};
  if (value === "INTERNAL_TRANSFER")
    return { OR: [{ classification: value }, hasTransfer] };
  return { classification: value, ...noTransfer };
}

function matchesReview(
  value: TransactionFilters["review"],
): Prisma.TransactionWhereInput {
  if (!value) return {};
  if (value === "REVIEWED")
    return { OR: [{ reviewState: value }, hasTransfer] };
  return { reviewState: value, ...noTransfer };
}

export async function listTransactions(
  db: PrismaClient,
  userId: string,
  filters: TransactionFilters,
  size = 25,
  includeTotals = true,
) {
  const searchTerm = filters.q?.replace(/[\\%_]/g, "\\$&");
  const where = {
    userId,
    movementDate: {
      gte: movementDate(filters.from),
      lte: movementDate(filters.to),
    },
    ...(filters.institution && {
      account: { connectionId: filters.institution },
    }),
    accountId: filters.account,
    status: filters.status,
    paymentMethod: filters.payment,
    AND: [
      searchTerm
        ? {
            OR: [
              { description: { contains: searchTerm, mode: "insensitive" } },
              { merchantName: { contains: searchTerm, mode: "insensitive" } },
              {
                originalCategory: { contains: searchTerm, mode: "insensitive" },
              },
              {
                effectiveCategory: {
                  name: { contains: searchTerm, mode: "insensitive" },
                },
              },
            ],
          }
        : {},
      filters.category
        ? {
            OR: [
              { effectiveCategoryId: filters.category },
              { effectiveCategory: { parentId: filters.category } },
            ],
          }
        : {},
      matchesClassification(filters.classification),
      matchesReview(filters.review),
      matchesAttention(filters.attention),
    ],
  } satisfies Prisma.TransactionWhereInput;
  const order = filters.order === "oldest" ? "asc" : "desc";
  const fromDate = movementDate(filters.from);
  const toDate = movementDate(filters.to);

  const [items, totalCount, pending, rows] = await db.$transaction(
    async (tx) => {
      let effectiveWhere: Prisma.TransactionWhereInput = where;
      if (filters.attention) {
        // Guarantee 100% parity with summarizeIntelligence by resolving cash-flow
        // reconciliation (links, excluded rows, unreconciled reversals, transfers)
        // over the exact same period before querying the page.
        const periodRows = await readFlowRows(
          tx,
          userId,
          { movementDate: { gte: fromDate, lte: toDate } },
          toDate,
        );
        const reconciledIds = new Set(
          resolveCashFlow(periodRows)
            .filter(
              ({ row, entry }) =>
                row.selected !== false &&
                row.currency === "BRL" &&
                entry !== null,
            )
            .map(({ row }) => row.id),
        );
        const exactIds = periodRows
          .filter((row) => {
            if (filters.attention === "health") {
              return isHealthUnresolvedRow(row);
            }
            if (filters.attention === "unlinked-refunds") {
              return isHealthUnlinkedRefundRow(row, reconciledIds);
            }
            if (filters.attention === "health-all") {
              return (
                isHealthUnresolvedRow(row) ||
                isHealthUnlinkedRefundRow(row, reconciledIds)
              );
            }
            return isHealthProvisionalRow(row);
          })
          .map((row) => row.id);
        effectiveWhere = {
          AND: [where, { id: { in: exactIds } }],
        };
      }

      const cursor = filters.after
        ? await tx.transaction.findFirst({
            where: { AND: [effectiveWhere, { id: filters.after }] },
            select: { id: true },
          })
        : null;

      return Promise.all([
        tx.transaction.findMany({
          where: effectiveWhere,
          orderBy: [{ movementDate: order }, { id: order }],
          take: size + 1,
          ...(cursor && {
            cursor: { userId_id: { userId, id: cursor.id } },
            skip: 1,
          }),
          select: transactionListSelect,
        }),
        tx.transaction.count({ where: effectiveWhere }),
        tx.transaction.count({
          where: { AND: [effectiveWhere, matchesReview("PENDING")] },
        }),
        includeTotals ? readFlowRows(tx, userId, effectiveWhere, toDate) : [],
      ]);
    },
    { isolationLevel: "RepeatableRead", timeout: 10000 },
  );
  return {
    items: items.slice(0, size),
    next: items.length > size ? items[size - 1].id : null,
    totalCount,
    pending,
    totals: cashFlowByCurrency(rows),
  };
}

export async function listFilterOptions(db: PrismaClient, userId: string) {
  const [accounts, institutions, categories, payments] = await Promise.all([
    db.account.findMany({
      where: { userId },
      orderBy: { name: "asc" },
      select: accountLabels,
    }),
    db.bankConnection.findMany({
      where: { userId },
      orderBy: { id: "asc" },
      select: { id: true, ...institutionSelect },
    }),
    listCategories(db, userId),
    db.transaction.findMany({
      where: { userId, paymentMethod: { not: null } },
      distinct: ["paymentMethod"],
      orderBy: { paymentMethod: "asc" },
      select: { paymentMethod: true },
    }),
  ]);
  return {
    accounts,
    institutions,
    categories,
    payments: payments.flatMap(({ paymentMethod }) =>
      paymentMethod && paymentMethod.length <= 60 ? [paymentMethod] : [],
    ),
  };
}

export function listCategories(db: PrismaClient, userId: string) {
  return db.category.findMany({
    where: { userId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      parentId: true,
      color: true,
      icon: true,
      starterKey: true,
    },
  });
}

const paymentSelect = {
  paymentDate: true,
  amount: true,
  currency: true,
  valueType: true,
  paymentMode: true,
} as const;
const billSelect = {
  id: true,
  dueDate: true,
  closeDate: true,
  currency: true,
  totalAmount: true,
  minimumPayment: true,
} as const;
const installmentSelect = {
  installmentNumber: true,
  totalInstallments: true,
  installmentTotalAmount: true,
  billForecastDate: true,
} as const;

export function getTransaction(db: PrismaClient, userId: string, id: string) {
  return db.transaction.findUnique({
    where: { userId_id: { userId, id } },
    select: {
      ...transactionListSelect,
      ...installmentSelect,
      accountId: true,
      categoryOrigin: true,
      categoryReason: true,
      classificationOrigin: true,
      originalCategory: true,
      originalType: true,
      merchantName: true,
      paymentMethod: true,
      paymentReference: true,
      operationType: true,
      billPostDate: true,
      bill: { select: { id: true, dueDate: true } },
      account: {
        select: { ...transactionListSelect.account.select, connectionId: true },
      },
      outgoingLinks: {
        ...transferLink,
        select: {
          id: true,
          toTransaction: { select: { id: true, description: true } },
        },
      },
      incomingLinks: {
        ...transferLink,
        select: {
          id: true,
          fromTransaction: { select: { id: true, description: true } },
        },
      },
    },
  });
}

export async function transferCandidates(
  db: PrismaClient,
  userId: string,
  row: NonNullable<Awaited<ReturnType<typeof getTransaction>>>,
) {
  if (
    !row.currency ||
    row.amount.isZero() ||
    row.account.type !== "BANK" ||
    (effectiveDecision(row).classification === "INTERNAL_TRANSFER" &&
      (row.outgoingLinks.length || row.incomingLinks.length))
  )
    return [];
  const candidates = await db.transaction.findMany({
    where: {
      userId,
      accountId: { not: row.accountId },
      account: { type: "BANK" },
      currency: row.currency,
      amount: row.amount.neg(),
      ...noTransfer,
      movementDate: {
        gte: addDays(row.movementDate, -3),
        lte: addDays(row.movementDate, 3),
      },
    },
    orderBy: [{ movementDate: "desc" }, { id: "desc" }],
    take: 25,
    select: {
      ...transactionListSelect,
      accountId: true,
      operationType: true,
      paymentReference: true,
      account: {
        select: { ...transactionListSelect.account.select, connectionId: true },
      },
    },
  });
  return candidates
    .filter((candidate) => transferPair(row, candidate))
    .map(({ paymentReference, ...candidate }) => ({
      ...candidate,
      samePaymentReference: matchesTransferReference(
        {
          connectionId: row.account.connectionId,
          paymentReference: row.paymentReference,
        },
        { connectionId: candidate.account.connectionId, paymentReference },
      ),
    }))
    .sort(
      (left, right) =>
        Number(right.samePaymentReference) - Number(left.samePaymentReference),
    );
}

export async function readCard(db: PrismaClient, userId: string, id: string) {
  const card = await getAccount(db, userId, id, true);
  if (!card) return null;
  const [bills, recent, forecasts] = await Promise.all([
    listBills(db, userId, id),
    db.transaction.findMany({
      where: {
        userId,
        accountId: id,
        classification: "EXPENSE",
        amount: { gt: 0 },
      },
      orderBy: [{ movementDate: "desc" }, { id: "desc" }],
      take: 8,
      select: { ...transactionListSelect, ...installmentSelect },
    }),
    db.transaction.findMany({
      where: {
        userId,
        accountId: id,
        billId: null,
        billForecastDate: { not: null },
      },
      distinct: ["billForecastDate"],
      orderBy: { billForecastDate: "desc" },
      take: 12,
      select: { billForecastDate: true },
    }),
  ]);
  return { card, bills, recent, forecasts };
}

export function listBills(db: PrismaClient, userId: string, accountId: string) {
  return db.creditCardBill.findMany({
    where: { userId, accountId },
    orderBy: [{ dueDate: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    select: {
      ...billSelect,
      payments: {
        orderBy: [{ paymentDate: { sort: "desc", nulls: "last" } }],
        select: paymentSelect,
      },
    },
  });
}

export async function readBill(
  db: PrismaClient,
  userId: string,
  accountId: string,
  billId: string,
  after?: string,
) {
  const bill = await db.creditCardBill.findFirst({
    where: { userId, accountId, id: billId, account: { type: "CREDIT" } },
    select: {
      ...billSelect,
      account: {
        select: {
          name: true,
          displayName: true,
          connection: { select: institutionSelect },
        },
      },
      payments: {
        orderBy: [{ paymentDate: "desc" }, { id: "desc" }],
        select: paymentSelect,
      },
    },
  });
  if (!bill) return null;
  const where = { userId, accountId, billId };
  const cursor = after
    ? await db.transaction.findFirst({
        where: { ...where, id: after },
        select: { id: true },
      })
    : null;
  const [periods, rows] = await Promise.all([
    listBills(db, userId, accountId),
    db.transaction.findMany({
      where,
      orderBy: [{ movementDate: "desc" }, { id: "desc" }],
      take: 26,
      ...(cursor && {
        cursor: { userId_id: { userId, id: cursor.id } },
        skip: 1,
      }),
      select: { ...transactionListSelect, ...installmentSelect },
    }),
  ]);
  return {
    bill,
    periods,
    rows: rows.slice(0, 25),
    next: rows[25] ? rows[24].id : null,
  };
}
