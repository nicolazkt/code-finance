import { createHash } from "node:crypto";
import {
  catalogObservation,
  observedCatalogSeries,
  type ObservationStep,
} from "../../domain/finance/asset-observations.mts";
import { partialBrl } from "../../domain/finance/dashboard.mts";
import { addDays, currentBrazilianDay } from "../../domain/finance/values.mts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import type { ConnectionOwner } from "./financial-records.mts";

export async function storeDashboardObservation(
  tx: Prisma.TransactionClient,
  scope: ConnectionOwner,
  step: "ACCOUNTS" | "INVESTMENTS",
  observedOn: Date,
  catalogToken: string,
) {
  const select = {
    id: true,
    currency: true,
    snapshots: {
      where: { observedOn, catalogToken },
      select: { balance: true },
      take: 1,
    },
  } as const;
  const rows =
    step === "ACCOUNTS"
      ? await tx.account.findMany({
          where: { ...scope, catalogToken, type: "BANK" },
          select,
        })
      : await tx.investment.findMany({
          where: {
            ...scope,
            catalogToken,
            OR: [
              { status: null },
              { status: { notIn: ["PENDING", "TOTAL_WITHDRAWAL"] } },
            ],
          },
          select: {
            ...select,
            snapshots: {
              ...select.snapshots,
              where: {
                ...select.snapshots.where,
                OR: [
                  { positionDate: null },
                  { positionDate: { lte: observedOn } },
                ],
              },
            },
          },
        });
  const { members, value } = catalogObservation(
    rows.map(({ id, currency, snapshots }) => ({
      id,
      currency,
      amount: snapshots[0]?.balance ?? null,
    })),
  );
  const key = { ...scope, step, observedOn };
  const data = {
    value,
    cohort: createHash("sha256").update(JSON.stringify(members)).digest("hex"),
  };
  await tx.dashboardCatalogObservation.upsert({
    where: { userId_connectionId_step_observedOn: key },
    create: { ...key, ...data },
    update: data,
  });
}

export function assetHistoryPeriod(value: unknown) {
  return value === "90" || value === "365" ? value : "all";
}

export type AssetHistoryPeriod = ReturnType<typeof assetHistoryPeriod>;

export function assetHistoryDates(period: AssetHistoryPeriod) {
  const today = currentBrazilianDay();
  return {
    lte: today,
    ...(period !== "all" && { gte: addDays(today, 1 - Number(period)) }),
  };
}

export async function readInstitutionObservations(
  db: PrismaClient,
  userId: string,
  connectionIds: string[],
  step: ObservationStep,
  period: AssetHistoryPeriod,
) {
  const rows = await db.dashboardCatalogObservation.findMany({
    where: {
      userId,
      connectionId: { in: connectionIds },
      step,
      observedOn: assetHistoryDates(period),
    },
    select: {
      connectionId: true,
      observedOn: true,
      step: true,
      cohort: true,
      value: true,
    },
  });
  return observedCatalogSeries(rows, connectionIds, step);
}

export function readAccountObservations(
  db: PrismaClient,
  userId: string,
  accountId: string,
  period: AssetHistoryPeriod,
) {
  return db.balanceSnapshot.findMany({
    where: {
      userId,
      accountId,
      account: { type: "BANK" },
      observedOn: assetHistoryDates(period),
    },
    orderBy: { observedOn: "asc" },
    select: { observedOn: true, currency: true, balance: true },
  });
}

export async function readCurrentBankBalances(
  db: PrismaClient,
  userId: string,
  connectionIds: string[],
) {
  const connections = await db.bankConnection.findMany({
    where: {
      userId,
      id: { in: connectionIds },
      availability: { notIn: ["EXPIRED", "ERROR", "UNAVAILABLE"] },
    },
    select: {
      checkpoints: {
        where: { userId, step: "ACCOUNTS", scope: "" },
        select: { catalogToken: true, availability: true },
      },
      accounts: {
        where: { userId, type: "BANK", availability: "AVAILABLE" },
        select: { balance: true, catalogToken: true, currency: true },
      },
    },
  });
  return partialBrl(
    connections.flatMap(({ accounts, checkpoints: [checkpoint] }) =>
      accounts.map(({ balance, catalogToken, currency }) => ({
        currency,
        amount:
          !checkpoint ||
          (checkpoint.availability === "AVAILABLE" &&
            checkpoint.catalogToken &&
            checkpoint.catalogToken === catalogToken)
            ? balance
            : null,
      })),
    ),
  );
}
