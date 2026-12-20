import {
  observedAssetSeries,
  observedCatalogSeries,
} from "../../domain/finance/asset-observations.mts";
import {
  partialBrl,
  summarizeDashboardFlow,
  type DashboardRange,
} from "../../domain/finance/dashboard.mts";
import {
  investmentCatalogState,
  investmentPortfolio,
} from "../../domain/finance/investments.mts";
import { addDays, currentBrazilianDay } from "../../domain/finance/values.mts";
import { estimateNetWealth } from "../../domain/finance/wealth.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";
import { loadInvestmentCatalogReconciliation } from "./dashboard-observations.mts";
import { flowTransferSelect, readFlowRows } from "./financial-flow.mts";
import { accountDisplayName, institutionName } from "./financial-workspace.mts";
import { readOwnerOverview } from "./owner-overview.mts";

const valuation = {
  connectionId: true,
  catalogToken: true,
  balance: true,
  availability: true,
  currency: true,
  connection: {
    select: {
      displayName: true,
      institution: true,
      source: true,
      availability: true,
    },
  },
} as const;

function connectionUsable(availability: string) {
  return !["EXPIRED", "ERROR", "UNAVAILABLE"].includes(availability);
}

export async function readFinanceDashboard(
  db: PrismaClient,
  userId: string,
  range: DashboardRange,
) {
  const today = currentBrazilianDay();
  const legacyObservation = {
    catalogToken: null,
    observedOn: { gte: range.from, lte: range.to },
  };
  const snapshot = {
    where: { observedOn: { lte: today } },
    orderBy: { observedOn: "desc" as const },
    take: 1,
    select: { observedOn: true, catalogToken: true },
  };
  const [result, overview] = await Promise.all([
    db.$transaction(
      (tx) =>
        Promise.all([
          readFlowRows(
            tx,
            userId,
            { movementDate: { gte: range.historyFrom } },
            range.to,
          ),
          tx.account.findMany({
            where: { userId, type: "BANK" },
            select: {
              id: true,
              name: true,
              displayName: true,
              ...valuation,
              balanceInvestmentTreatment: true,
              snapshots: snapshot,
            },
          }),
          tx.investment.findMany({
            where: { userId },
            select: {
              ...valuation,
              type: true,
              status: true,
              positionDate: true,
              snapshots: snapshot,
            },
          }),
          tx.liability.findMany({
            where: { userId },
            select: {
              id: true,
              title: true,
              balance: true,
              currency: true,
              dueDate: true,
              availability: true,
            },
          }),
          tx.dashboardCatalogObservation.findMany({
            where: { userId, observedOn: { gte: range.from, lte: range.to } },
            select: {
              observedOn: true,
              connectionId: true,
              step: true,
              cohort: true,
              value: true,
            },
          }),
          tx.bankConnection.findMany({
            where: { userId, source: { in: ["FIXTURE", "PLUGGY"] } },
            select: { id: true },
          }),
          tx.creditCardBill.findMany({
            where: {
              userId,
              dueDate: { gte: today, lte: addDays(today, 30) },
            },
            orderBy: [{ dueDate: "asc" }, { id: "asc" }],
            take: 8,
            select: {
              id: true,
              accountId: true,
              dueDate: true,
              totalAmount: true,
              currency: true,
              account: { select: { name: true, displayName: true } },
            },
          }),
          tx.transaction.findMany({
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
              outgoingLinks: flowTransferSelect,
              incomingLinks: flowTransferSelect,
            },
          }),
          tx.syncCheckpoint.findMany({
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
          tx.account.count({
            where: {
              userId,
              type: "BANK",
              snapshots: { some: legacyObservation },
            },
          }),
          tx.investment.count({
            where: { userId, snapshots: { some: legacyObservation } },
          }),
        ]),
      { isolationLevel: "RepeatableRead", timeout: 15000 },
    ),
    readOwnerOverview(db, userId),
  ]);
  const [
    rows,
    accounts,
    investments,
    liabilities,
    observations,
    connections,
    bills,
    recent,
    checkpoints,
    legacyBank,
    legacyInvestments,
  ] = result;
  const catalogs = new Map(
    checkpoints.map((row) => [row.step + "/" + row.connectionId, row]),
  );
  const accountsObserved = accounts.map((row) => {
    const catalog = catalogs.get("ACCOUNTS/" + row.connectionId);
    const previousCatalog =
      catalog?.availability === "AVAILABLE" &&
      catalog.catalogToken !== null &&
      catalog.catalogToken !== row.catalogToken;
    const current =
      !catalog ||
      (catalog.availability === "AVAILABLE" &&
        catalog.catalogToken !== null &&
        catalog.catalogToken === row.catalogToken);
    return {
      id: row.id,
      accountName: accountDisplayName(row),
      connectionId: row.connectionId,
      amount:
        row.availability === "AVAILABLE" &&
        current &&
        connectionUsable(row.connection.availability)
          ? row.balance
          : null,
      currency: row.currency,
      name: institutionName(row.connection),
      treatment: row.balanceInvestmentTreatment,
      date: snapshotDate(row),
      previousCatalog,
    };
  });
  const positions = investments.map((row) => ({
    ...row,
    balance:
      connectionUsable(row.connection.availability) &&
      (!row.positionDate || row.positionDate <= today)
        ? row.balance
        : null,
    institution: institutionName(row.connection),
    catalog: catalogs.get("INVESTMENTS/" + row.connectionId) ?? null,
  }));
  const portfolio = investmentPortfolio(positions);
  const positionsForWealth = positions.map((row) => {
    const catalog = investmentCatalogState(row);
    return {
      connectionId: row.connectionId,
      currency: row.currency,
      amount:
        row.availability === "AVAILABLE" &&
        row.status !== "PENDING" &&
        row.status !== "TOTAL_WITHDRAWAL" &&
        catalog !== "incomplete" &&
        catalog !== "previous"
          ? row.balance
          : null,
      date: row.positionDate ?? snapshotDate(row),
    };
  });
  const wealth = estimateNetWealth(
    accountsObserved.filter((row) => !row.previousCatalog),
    positionsForWealth,
    liabilities.map((row) => ({
      amount: row.availability === "AVAILABLE" ? row.balance : null,
      currency: row.currency,
    })),
  );
  const comparableAccounts = accountsObserved.filter(
    (row) =>
      !row.previousCatalog && row.currency === "BRL" && row.amount !== null,
  );
  const ambiguousConnectionDetails = [
    ...new Set(
      positionsForWealth
        .filter((row) => row.currency === "BRL" && row.amount !== null)
        .map((row) => row.connectionId),
    ),
  ]
    .map((connectionId) => {
      const bankAccounts = comparableAccounts.filter(
        (account) => account.connectionId === connectionId,
      );
      if (bankAccounts.length === 0) return null;
      const singleIncludes =
        bankAccounts.length === 1 && bankAccounts[0].treatment === "INCLUDES";
      const allExclude = bankAccounts.every(
        (account) => account.treatment === "EXCLUDES",
      );
      if (singleIncludes || allExclude) return null;
      const connPositions = positionsForWealth.filter(
        (pos) =>
          pos.connectionId === connectionId &&
          pos.currency === "BRL" &&
          pos.amount !== null,
      );
      return {
        connectionId,
        institutionName: bankAccounts[0].name,
        bankAccounts: bankAccounts.map((acc) => ({
          id: acc.id,
          name: acc.accountName ?? "Conta bancária",
          balance: acc.amount?.toString() ?? null,
          currency: acc.currency,
          treatment: acc.treatment,
        })),
        investmentTotal: partialBrl(connPositions).value,
        investmentCount: connPositions.length,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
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
    .map((name) => {
      const bankRows = accountsObserved.filter(
        (row) => row.name === name && !row.previousCatalog,
      );
      return {
        name,
        connectionId: bankRows[0]?.connectionId ?? null,
        bank: partialBrl(bankRows).value,
        investments: portfolioByInstitution.get(name) ?? null,
        accounts: bankRows.map((acc) => ({
          id: acc.id,
          name: acc.accountName ?? "Conta bancária",
          balance: acc.amount?.toString() ?? null,
          currency: acc.currency,
        })),
      };
    });
  const connectionIds = connections.map(({ id }) => id);
  const investmentReconciliation = await loadInvestmentCatalogReconciliation(
    db,
    userId,
    observations,
    connectionIds,
  );
  return {
    overview,
    flow: summarizeDashboardFlow(rows, range),
    wealth: {
      ...wealth,
      ambiguousDetails: ambiguousConnectionDetails,
    },
    balances: partialBrl(accountsObserved),
    investments: {
      value: portfolio.total,
      known: portfolio.included,
      omitted: investments.length - portfolio.included,
    },
    institutions,
    assetTypes: portfolio.byClass.map((row) => ({
      name: row.name,
      amount: row.total,
    })),
    timeline: observedAssetSeries(
      observations,
      connectionIds,
      investmentReconciliation,
    ),
    observed: {
      bank: observedCatalogSeries(observations, connectionIds, "ACCOUNTS"),
      investments: observedCatalogSeries(
        observations,
        connectionIds,
        "INVESTMENTS",
        investmentReconciliation,
      ),
      legacy: {
        bank: legacyBank,
        investments: legacyInvestments,
      },
    },
    bills,
    pendingObligations: liabilities.filter(
      (row) =>
        row.dueDate &&
        row.dueDate >= today &&
        row.dueDate <= addDays(today, 30),
    ),
    recent,
  };
}

function snapshotDate(row: {
  catalogToken: string | null;
  snapshots: { observedOn: Date; catalogToken: string | null }[];
}) {
  const snapshot = row.snapshots[0];
  return snapshot &&
    (!snapshot.catalogToken || snapshot.catalogToken === row.catalogToken)
    ? snapshot.observedOn
    : null;
}
