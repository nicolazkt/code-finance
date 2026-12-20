import type { PrismaClient } from "../../generated/prisma/client.mts";
import {
  assetHistoryDates,
  type AssetHistoryPeriod,
} from "./dashboard-observations.mts";
import { institutionName } from "./financial-workspace.mts";

const checkpointSelect = {
  availability: true,
  catalogToken: true,
  lastSuccessAt: true,
  throughDate: true,
} as const;

const positionSelect = {
  id: true,
  name: true,
  type: true,
  subtype: true,
  status: true,
  currency: true,
  balance: true,
  amountOriginal: true,
  amountProfit: true,
  amountWithdrawal: true,
  positionDate: true,
  purchaseDate: true,
  dueDate: true,
  indexer: true,
  contractedRate: true,
  fixedAnnualRate: true,
  observedTwelveMonthRate: true,
  liquidityCondition: true,
  availability: true,
  catalogToken: true,
} as const;

const connectionSelect = {
  displayName: true,
  institution: true,
  source: true,
  availability: true,
  consentExpiresAt: true,
} as const;

export async function readInvestmentPortfolio(
  db: PrismaClient,
  userId: string,
) {
  const connections = await db.$transaction(
    (tx) =>
      tx.bankConnection.findMany({
        where: { userId },
        orderBy: [{ displayName: "asc" }, { id: "asc" }],
        select: {
          id: true,
          ...connectionSelect,
          checkpoints: {
            where: {
              userId,
              OR: [
                { step: "INVESTMENTS", scope: "" },
                { step: "INVESTMENT_TRANSACTIONS" },
              ],
            },
            select: { step: true, scope: true, ...checkpointSelect },
          },
          investments: {
            where: { userId },
            orderBy: [{ name: "asc" }, { id: "asc" }],
            select: {
              ...positionSelect,
              movements: {
                where: { userId },
                orderBy: { movementDate: "asc" },
                select: {
                  movementDate: true,
                  originalType: true,
                  movementType: true,
                  currency: true,
                  amount: true,
                  netAmount: true,
                },
              },
            },
          },
        },
      }),
    { isolationLevel: "RepeatableRead" },
  );

  return connections.map(({ investments, checkpoints, ...connection }) => {
    const catalog =
      checkpoints.find((c) => c.step === "INVESTMENTS" && c.scope === "") ??
      null;
    const movementCheckpoints = new Map(
      checkpoints
        .filter((c) => c.step === "INVESTMENT_TRANSACTIONS")
        .map((c) => [c.scope, c]),
    );
    return {
      ...connection,
      name: institutionName(connection),
      catalog,
      movementCheckpoints,
      investments,
    };
  });
}

export type CalibrationSnapshotRow = {
  observedOn: Date;
  balance: { toString(): string } | string | null;
  positionDate: Date | null;
  currency: string | null;
};

/**
 * Loads ALL observed snapshots for the specified investment IDs strictly on demand
 * when the user explicitly activates retrospective CDB estimation (`?estimativa=1`).
 * Never called on default page load or when `valuesHidden` is active.
 */
export async function readInvestmentCalibrationSnapshots(
  db: PrismaClient,
  userId: string,
  investmentIds: readonly string[],
): Promise<Map<string, CalibrationSnapshotRow[]>> {
  const uniqueIds = [...new Set(investmentIds)];
  const byInvestment = new Map<string, CalibrationSnapshotRow[]>();
  if (uniqueIds.length === 0) {
    return byInvestment;
  }

  const rows = await db.investmentSnapshot.findMany({
    where: {
      userId,
      investmentId: { in: uniqueIds },
    },
    orderBy: [{ observedOn: "asc" }, { id: "asc" }],
    select: {
      investmentId: true,
      observedOn: true,
      balance: true,
      positionDate: true,
      currency: true,
    },
  });

  for (const row of rows) {
    const list = byInvestment.get(row.investmentId) ?? [];
    list.push({
      observedOn: row.observedOn,
      balance: row.balance,
      positionDate: row.positionDate,
      currency: row.currency,
    });
    byInvestment.set(row.investmentId, list);
  }
  return byInvestment;
}

export async function readInvestment(
  db: PrismaClient,
  userId: string,
  id: string,
  period: AssetHistoryPeriod = "all",
) {
  return db.$transaction(
    (tx) =>
      tx.investment.findFirst({
        where: { userId, id },
        select: {
          ...positionSelect,
          issuer: true,
          amount: true,
          amountOriginal: true,
          amountWithdrawal: true,
          amountProfit: true,
          quantity: true,
          unitPrice: true,
          indexer: true,
          contractedRate: true,
          fixedAnnualRate: true,
          observedAnnualRate: true,
          observedMonthlyRate: true,
          observedTwelveMonthRate: true,
          purchaseDate: true,
          issueDate: true,
          dueDate: true,
          connection: {
            select: {
              ...connectionSelect,
              checkpoints: {
                where: {
                  userId,
                  OR: [
                    { step: "INVESTMENTS", scope: "" },
                    { step: "INVESTMENT_TRANSACTIONS", scope: id },
                  ],
                },
                select: { step: true, ...checkpointSelect },
              },
            },
          },
          movements: {
            where: { userId },
            orderBy: [{ movementDate: "desc" }, { id: "desc" }],
            select: {
              id: true,
              movementDate: true,
              tradeDate: true,
              originalType: true,
              movementType: true,
              classification: true,
              currency: true,
              amount: true,
              netAmount: true,
              quantity: true,
              unitPrice: true,
              agreedRate: true,
              indexerPercentage: true,
            },
          },
          snapshots: {
            where: { userId, observedOn: assetHistoryDates(period) },
            orderBy: { observedOn: "desc" },
            select: {
              id: true,
              observedOn: true,
              positionDate: true,
              balance: true,
              amount: true,
              currency: true,
            },
          },
        },
      }),
    { isolationLevel: "RepeatableRead" },
  );
}
