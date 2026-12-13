import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { partialBrl } from "../../domain/finance/dashboard.mts";
import { estimateNetWealth } from "../../domain/finance/wealth.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
} from "../../domain/finance/values.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";

const Total = Decimal.clone({ precision: 48 });

export type WealthHistoryPoint = {
  day: string;
  bankBalanceTotal: string | null;
  investmentsTotal: string | null;
  knownAssetsTotal: string | null;
  estimatedNetWealth: string | null;
  coveredConnections: number;
  totalConnections: number;
};

/**
 * Records an idempotent daily wealth observation snapshot for the owner.
 * - Never duplicates snapshots on the same day (upsert on userId + observedOn).
 * - Never writes stale/expired connection balances as fresh observations.
 * - Differentiates known assets (bank + non-overlapping investments) from
 *   estimated net wealth (only when overlap is resolved and liabilities are covered).
 */
export async function recordDailyWealthSnapshot(
  db: PrismaClient,
  userId: string,
  now = new Date(),
): Promise<{ recorded: boolean; reason?: string; day: string }> {
  const today = currentBrazilianDay(now);
  const todayIso = isoDay(today);
  const freshness = addDays(today, -7);

  const [connections, liabilities] = await Promise.all([
    db.bankConnection.findMany({
      where: { userId, source: { in: ["PLUGGY", "FIXTURE"] } },
      select: {
        id: true,
        availability: true,
        lastSuccessfulSyncAt: true,
        institutionUpdatedAt: true,
        checkpoints: {
          where: {
            userId,
            step: { in: ["ACCOUNTS", "INVESTMENTS"] },
            scope: "",
          },
          select: { step: true, availability: true, catalogToken: true },
        },
        accounts: {
          where: { userId, type: "BANK" },
          select: {
            id: true,
            availability: true,
            currency: true,
            balance: true,
            balanceInvestmentTreatment: true,
            catalogToken: true,
          },
        },
        investments: {
          where: {
            userId,
            OR: [
              { status: null },
              { status: { notIn: ["PENDING", "TOTAL_WITHDRAWAL"] } },
            ],
          },
          select: {
            id: true,
            availability: true,
            currency: true,
            balance: true,
            catalogToken: true,
            positionDate: true,
          },
        },
      },
    }),
    db.liability.findMany({
      where: { userId },
      select: { availability: true, currency: true, balance: true },
    }),
  ]);

  if (connections.length === 0) {
    return { recorded: false, reason: "no-connections", day: todayIso };
  }

  const freshConnections = connections.filter((conn) => {
    if (conn.availability !== "AVAILABLE") return false;
    const updated = conn.institutionUpdatedAt ?? conn.lastSuccessfulSyncAt;
    return updated !== null && updated >= freshness;
  });

  // Never present stale balances as new fresh daily observations!
  if (freshConnections.length === 0) {
    return { recorded: false, reason: "all-connections-stale", day: todayIso };
  }

  const bankEntries: { currency: string | null; amount: Decimal | null }[] = [];
  const investmentEntries: {
    currency: string | null;
    amount: Decimal | null;
  }[] = [];
  const wealthAccounts: Parameters<typeof estimateNetWealth>[0] = [];
  const wealthPositions: Parameters<typeof estimateNetWealth>[1] = [];
  const cohortParts: string[] = [];

  for (const conn of freshConnections) {
    const accCk = conn.checkpoints.find((c) => c.step === "ACCOUNTS");
    const invCk = conn.checkpoints.find((c) => c.step === "INVESTMENTS");

    const connBanks = conn.accounts.filter(
      (a) =>
        a.availability === "AVAILABLE" &&
        (!accCk?.catalogToken || a.catalogToken === accCk.catalogToken),
    );
    const connInvs = conn.investments.filter(
      (i) =>
        i.availability === "AVAILABLE" &&
        (!invCk?.catalogToken || i.catalogToken === invCk.catalogToken) &&
        (!i.positionDate || i.positionDate <= today),
    );

    const connDate = conn.institutionUpdatedAt ?? conn.lastSuccessfulSyncAt;
    for (const b of connBanks) {
      const amt = b.balance !== null ? new Total(b.balance.toString()) : null;
      bankEntries.push({ currency: b.currency, amount: amt });
      wealthAccounts.push({
        connectionId: conn.id,
        currency: b.currency,
        amount: b.balance,
        date: connDate,
        treatment: b.balanceInvestmentTreatment,
      });
      cohortParts.push(`acc:${b.id}:${b.currency ?? "?"}`);
    }
    for (const inv of connInvs) {
      const amt =
        inv.balance !== null ? new Total(inv.balance.toString()) : null;
      investmentEntries.push({ currency: inv.currency, amount: amt });
      wealthPositions.push({
        connectionId: conn.id,
        currency: inv.currency,
        amount: inv.balance,
        date: inv.positionDate ?? connDate,
      });
      cohortParts.push(`inv:${inv.id}:${inv.currency ?? "?"}`);
    }
  }

  const bankSummary = partialBrl(bankEntries);
  const invSummary = partialBrl(investmentEntries);
  const wealth = estimateNetWealth(
    wealthAccounts,
    wealthPositions,
    liabilities.map((l) => ({
      currency: l.currency,
      amount: l.availability === "AVAILABLE" ? l.balance : null,
    })),
  );

  const hasOverlap = wealth.ambiguousConnections > 0;
  const knownAssetsTotal =
    !hasOverlap && bankSummary.value !== null
      ? new Total(bankSummary.value).plus(invSummary.value ?? "0").toFixed()
      : bankSummary.value !== null && invSummary.value === null
        ? bankSummary.value
        : null;

  const cohort = createHash("sha256")
    .update(JSON.stringify(cohortParts.sort()))
    .digest("hex");

  const data = {
    currency: "BRL",
    bankBalanceTotal: bankSummary.value,
    investmentsTotal: invSummary.value,
    knownLiabilitiesTotal: wealth.obligations.value,
    knownAssetsTotal,
    estimatedNetWealth: wealth.value,
    coveredConnections: freshConnections.length,
    totalConnections: connections.length,
    cohort,
    hasOverlap,
    isStale: freshConnections.length < connections.length,
  };

  await db.wealthHistorySnapshot.upsert({
    where: { userId_observedOn: { userId, observedOn: today } },
    create: { userId, observedOn: today, ...data },
    update: data,
  });

  return { recorded: true, day: todayIso };
}

/**
 * Reads temporally compatible wealth history observations for the owner.
 * Only compares points belonging to the same institution/account cohort and
 * differentiates known assets from estimated net wealth.
 */
export async function readWealthHistorySeries(
  db: PrismaClient,
  userId: string,
  days = 90,
  now = new Date(),
): Promise<{
  points: WealthHistoryPoint[];
  hasEstimatedWealthSeries: boolean;
  totalSnapshots: number;
}> {
  const today = currentBrazilianDay(now);
  const from = addDays(today, 1 - Math.max(7, Math.min(366, days)));

  const rows = await db.wealthHistorySnapshot.findMany({
    where: { userId, observedOn: { gte: from, lte: today } },
    orderBy: { observedOn: "asc" },
    select: {
      observedOn: true,
      bankBalanceTotal: true,
      investmentsTotal: true,
      knownAssetsTotal: true,
      estimatedNetWealth: true,
      coveredConnections: true,
      totalConnections: true,
      cohort: true,
      isStale: true,
    },
  });

  if (rows.length === 0) {
    return { points: [], hasEstimatedWealthSeries: false, totalSnapshots: 0 };
  }

  // Keep points temporally compatible with the latest non-stale observation cohort
  const latest = rows[rows.length - 1];
  const compatible = rows.filter(
    (r) => r.cohort === latest.cohort && !r.isStale,
  );

  const points: WealthHistoryPoint[] = compatible.map((r) => ({
    day: isoDay(r.observedOn),
    bankBalanceTotal: r.bankBalanceTotal?.toString() ?? null,
    investmentsTotal: r.investmentsTotal?.toString() ?? null,
    knownAssetsTotal: r.knownAssetsTotal?.toString() ?? null,
    estimatedNetWealth: r.estimatedNetWealth?.toString() ?? null,
    coveredConnections: r.coveredConnections,
    totalConnections: r.totalConnections,
  }));

  const hasEstimatedWealthSeries =
    points.filter((p) => p.estimatedNetWealth !== null).length >= 2;

  return { points, hasEstimatedWealthSeries, totalSnapshots: rows.length };
}
