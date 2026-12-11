import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import {
  partialBrl,
  summarizeDashboardFlow,
  type DashboardRange,
} from "../../domain/finance/dashboard.mts";
import { investmentPortfolio } from "../../domain/finance/investments.mts";
import { addDays, isoDay } from "../../domain/finance/values.mts";
import { institutionName } from "./financial-workspace.mts";
import { readOwnerOverview } from "./owner-overview.mts";

const institution = {
  displayName: true,
  institution: true,
  source: true,
} as const;
const valuation = {
  connectionId: true,
  catalogToken: true,
  balance: true,
  availability: true,
  currency: true,
  connection: { select: institution },
} as const;
const transferSelect = {
  where: { kind: "TRANSFER" as const },
  take: 1,
  select: { id: true },
} as const;
const recordSelect = {
  id: true,
  accountId: true,
  amount: true,
  currency: true,
  status: true,
  classification: true,
  categoryOrigin: true,
  movementDate: true,
  operationType: true,
  originalCategory: true,
  effectiveCategory: { select: { name: true } },
  account: { select: { type: true } },
} as const;
const originalSelect = {
  ...recordSelect,
  outgoingLinks: transferSelect,
  incomingLinks: transferSelect,
} as const;
type EconomicData = Prisma.TransactionGetPayload<{
  select: typeof recordSelect;
}>;

function economicData(row: EconomicData, transfer: boolean) {
  return {
    ...row,
    accountType: row.account.type,
    category:
      row.effectiveCategory?.name ??
      (row.categoryOrigin === "MANUAL" ? null : row.originalCategory) ??
      "Sem categoria",
    transfer,
  };
}

export async function readFinanceDashboard(
  db: PrismaClient,
  userId: string,
  range: DashboardRange,
) {
  const [result, overview] = await Promise.all([
    db.$transaction(
      [
        db.transaction.findMany({
          where: {
            userId,
            movementDate: { lte: range.to },
            OR: [
              { movementDate: { gte: range.historyFrom } },
              { classification: "REVERSAL", status: "POSTED" },
            ],
          },
          orderBy: [{ movementDate: "asc" }, { id: "asc" }],
          select: {
            ...recordSelect,
            outgoingLinks: {
              take: 2,
              orderBy: { kind: "asc" },
              select: { kind: true, toTransaction: { select: originalSelect } },
            },
            incomingLinks: {
              take: 2,
              orderBy: { kind: "asc" },
              select: {
                kind: true,
                fromTransaction: { select: originalSelect },
              },
            },
          },
        }),
        db.account.findMany({
          where: { userId, type: "BANK" },
          select: { ...valuation, automaticallyInvestedBalance: true },
        }),
        db.investment.findMany({
          where: { userId },
          select: {
            ...valuation,
            type: true,
            status: true,
            positionDate: true,
          },
        }),
        db.liability.findMany({
          where: { userId },
          select: {
            id: true,
            title: true,
            balance: true,
            currency: true,
            dueDate: true,
          },
        }),
        db.balanceSnapshot.findMany({
          where: {
            userId,
            account: { userId, type: "BANK" },
            observedOn: { gte: range.from, lte: range.to },
          },
          select: { observedOn: true, balance: true, currency: true },
        }),
        db.investmentSnapshot.findMany({
          where: { userId, observedOn: { gte: range.from, lte: range.to } },
          select: { observedOn: true, balance: true, currency: true },
        }),
        db.creditCardBill.findMany({
          where: {
            userId,
            dueDate: { gte: range.to, lte: addDays(range.to, 30) },
          },
          orderBy: [{ dueDate: "asc" }, { id: "asc" }],
          take: 8,
          select: {
            id: true,
            accountId: true,
            dueDate: true,
            totalAmount: true,
            currency: true,
            account: { select: { name: true } },
          },
        }),
        db.transaction.findMany({
          where: { userId, movementDate: { gte: range.from, lte: range.to } },
          orderBy: [{ movementDate: "desc" }, { id: "desc" }],
          take: 6,
          select: {
            id: true,
            description: true,
            amount: true,
            currency: true,
            movementDate: true,
            classification: true,
            outgoingLinks: transferSelect,
            incomingLinks: transferSelect,
          },
        }),
        db.syncCheckpoint.findMany({
          where: {
            userId,
            step: { in: ["ACCOUNTS", "INVESTMENTS"] },
            scope: "",
          },
          select: {
            connectionId: true,
            step: true,
            catalogToken: true,
            availability: true,
          },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    ),
    readOwnerOverview(db, userId),
  ]);
  const [
    rows,
    accounts,
    investments,
    liabilities,
    bankHistory,
    investmentHistory,
    bills,
    recent,
    checkpoints,
  ] = result;
  const catalogs = new Map(
    checkpoints.map((row) => [row.step + "/" + row.connectionId, row]),
  );
  const accountsObserved = accounts.map((row) => {
    const catalog = catalogs.get("ACCOUNTS/" + row.connectionId);
    const current =
      !catalog ||
      (catalog.availability === "AVAILABLE" &&
        (!catalog.catalogToken || catalog.catalogToken === row.catalogToken));
    return {
      amount: row.availability === "AVAILABLE" && current ? row.balance : null,
      currency: row.currency,
      name: institutionName(row.connection),
    };
  });
  const portfolio = investmentPortfolio(
    investments.map((row) => ({
      ...row,
      institution: institutionName(row.connection),
      catalog: catalogs.get("INVESTMENTS/" + row.connectionId) ?? null,
    })),
  );
  const portfolioByInstitution = new Map(
    portfolio.byInstitution.map((row) => [row.name, row.total]),
  );
  const institutions = [
    ...new Set([
      ...accountsObserved.map((row) => row.name),
      ...portfolioByInstitution.keys(),
    ]),
  ]
    .sort((left, right) => left.localeCompare(right, "pt-BR"))
    .map((name) => ({
      name,
      bank: partialBrl(accountsObserved.filter((row) => row.name === name))
        .value,
      investments: portfolioByInstitution.get(name) ?? null,
    }));
  const timeline = new Map<
    string,
    { bank: typeof bankHistory; investments: typeof investmentHistory }
  >();
  for (const row of bankHistory) {
    const day = isoDay(row.observedOn);
    const entry = timeline.get(day) ?? { bank: [], investments: [] };
    entry.bank.push(row);
    timeline.set(day, entry);
  }
  for (const row of investmentHistory) {
    const day = isoDay(row.observedOn);
    const entry = timeline.get(day) ?? { bank: [], investments: [] };
    entry.investments.push(row);
    timeline.set(day, entry);
  }
  const toAmounts = (series: typeof bankHistory | typeof investmentHistory) =>
    partialBrl(
      series.map((row) => ({ amount: row.balance, currency: row.currency })),
    );

  return {
    overview,
    flow: summarizeDashboardFlow(
      rows.map((row) => {
        const linked = [
          ...row.outgoingLinks
            .filter((link) => link.kind === "REVERSAL")
            .map((link) => link.toTransaction),
          ...row.incomingLinks
            .filter((link) => link.kind === "REVERSAL")
            .map((link) => link.fromTransaction),
        ];
        const original = linked.length === 1 ? linked[0] : null;
        return {
          ...economicData(
            row,
            [...row.outgoingLinks, ...row.incomingLinks].some(
              (link) => link.kind === "TRANSFER",
            ),
          ),
          original: original
            ? economicData(
                original,
                Boolean(
                  original.incomingLinks.length ||
                  original.outgoingLinks.length,
                ),
              )
            : null,
        };
      }),
      range,
    ),
    balances: partialBrl(accountsObserved),
    investments: {
      value: portfolio.total,
      known: portfolio.included,
      omitted: investments.length - portfolio.included,
    },
    obligations: partialBrl(
      liabilities.map((row) => ({
        amount: row.balance,
        currency: row.currency,
      })),
    ),
    automaticInvestmentsReported: accounts.some(
      (row) => row.automaticallyInvestedBalance != null,
    ),
    institutions,
    assetTypes: portfolio.byClass.map((row) => ({
      name: row.name,
      amount: row.total,
    })),
    timeline: Array.from(timeline, ([day, rows]) => ({
      day,
      bank: toAmounts(rows.bank),
      investments: toAmounts(rows.investments),
    })).sort((left, right) => left.day.localeCompare(right.day)),
    bills,
    pendingObligations: liabilities.filter(
      (row) =>
        row.dueDate &&
        row.dueDate >= range.to &&
        row.dueDate <= addDays(range.to, 30),
    ),
    recent,
  };
}
