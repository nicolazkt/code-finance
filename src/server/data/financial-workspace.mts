import { Decimal } from "decimal.js";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import { addDays, movementDate } from "../../domain/finance/values.mts";
import { transferPair } from "../../domain/finance/presentation.mts";
import { matchesTransferReference } from "../../domain/finance/categorization.mts";
import type { TransactionFilters } from "../../validation/financial-workspace.mts";

const TotalDecimal = Decimal.clone({ precision: 48 });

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
  type: true,
  subtype: true,
  currency: true,
  availability: true,
} as const;
const accountSelect = {
  ...accountLabels,
  balance: true,
  automaticallyInvestedBalance: true,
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
  amount: true,
  currency: true,
  effectiveCategory: { select: { name: true } },
  classification: true,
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
const expenseEligible = [
  { account: { type: "BANK" }, amount: { lt: 0 } },
  { account: { type: "CREDIT" }, amount: { gt: 0 } },
] satisfies Prisma.TransactionWhereInput[];

export function effectiveDecision(row: ListedTransaction) {
  if (row.outgoingLinks.length || row.incomingLinks.length) {
    return {
      classification: "INTERNAL_TRANSFER" as const,
      review: "REVIEWED" as const,
    };
  }
  return { classification: row.classification, review: row.reviewState };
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
) {
  const where = {
    userId,
    movementDate: {
      gte: movementDate(filters.from),
      lte: movementDate(filters.to),
    },
    ...(filters.q && {
      description: {
        contains: filters.q.replace(/[\\%_]/g, "\\$&"),
        mode: "insensitive",
      },
    }),
    ...(filters.institution && {
      account: { connectionId: filters.institution },
    }),
    accountId: filters.account,
    effectiveCategoryId: filters.category,
    AND: [
      matchesClassification(filters.classification),
      matchesReview(filters.review),
    ],
  } satisfies Prisma.TransactionWhereInput;
  const order = filters.order === "oldest" ? "asc" : "desc";
  const cursor = filters.after
    ? await db.transaction.findFirst({
        where: { ...where, id: filters.after },
        select: { id: true },
      })
    : null;

  const eligible = {
    ...noTransfer,
    currency: { not: null },
    OR: [
      { operationType: null },
      { operationType: { not: "PAGAMENTO_FATURA" } },
    ],
  } satisfies Prisma.TransactionWhereInput;
  const group = (constraint: Prisma.TransactionWhereInput) =>
    db.transaction.groupBy({
      by: ["currency"],
      where: { AND: [where, eligible, constraint] },
      _sum: { amount: true },
    });
  const [items, pending, income, bankExpense, cardExpense] =
    await db.$transaction(
      [
        db.transaction.findMany({
          where,
          orderBy: [{ movementDate: order }, { id: order }],
          take: size + 1,
          ...(cursor && {
            cursor: { userId_id: { userId, id: cursor.id } },
            skip: 1,
          }),
          select: transactionListSelect,
        }),
        db.transaction.count({
          where: { AND: [where, matchesReview("PENDING")] },
        }),
        group({
          classification: "INCOME",
          account: { type: "BANK" },
          amount: { gt: 0 },
        }),
        group({ classification: "EXPENSE", ...expenseEligible[0] }),
        group({ classification: "EXPENSE", ...expenseEligible[1] }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
  const totals = new Map<string, { income: Decimal; expense: Decimal }>();
  for (const [kind, rows] of [
    ["income", income],
    ["expense", bankExpense],
    ["expense", cardExpense],
  ] as const) {
    for (const row of rows) {
      if (!row.currency || !row._sum.amount) continue;
      const total = totals.get(row.currency) ?? {
        income: new TotalDecimal(0),
        expense: new TotalDecimal(0),
      };
      total[kind] = total[kind].plus(
        new TotalDecimal(row._sum.amount.toString()).abs(),
      );
      totals.set(row.currency, total);
    }
  }
  return {
    items: items.slice(0, size),
    next: items.length > size ? items[size - 1].id : null,
    pending,
    totals: Array.from(totals)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, { income, expense }]) => ({
        currency,
        income: income.toFixed(),
        expense: expense.toFixed(),
        result: income.minus(expense).toFixed(),
      })),
  };
}

export async function listFilterOptions(db: PrismaClient, userId: string) {
  const [accounts, institutions, categories] = await Promise.all([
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
  ]);
  return { accounts, institutions, categories };
}

export function listCategories(db: PrismaClient, userId: string) {
  return db.category.findMany({
    where: { userId },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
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
      effectiveCategory: { select: { id: true, name: true } },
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
    select: billSelect,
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
