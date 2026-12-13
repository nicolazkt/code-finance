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
const FRESHNESS_HOURS = 48;

export type WealthHistoryPoint = {
  day: string;
  bankBalanceTotal: string | null;
  investmentsTotal: string | null;
  knownAssetsTotal: string | null;
  estimatedNetWealth: string | null;
  coveredConnections: number;
  totalConnections: number;
  liabilitiesComplete: boolean;
};

/**
 * Records an idempotent daily wealth observation snapshot for the owner:
 * - Never clones stale balances onto new dates: requires institution/sync freshness
 *   within 48h AND a fresher source observation than the previous day's snapshot.
 * - Verifies ACCOUNTS and INVESTMENTS checkpoint availability and catalog completion.
 * - Reuses canonical `estimateNetWealth` (`assetsTotal`) so `knownAssetsTotal`
 *   NEVER double-counts investments folded into bank balances (`treatment === "INCLUDES"`).
 * - Never stores `estimatedNetWealth` as consolidated when liabilities are incomplete
 *   or connections are partial.
 */
export async function recordDailyWealthSnapshot(
  db: PrismaClient,
  userId: string,
  now = new Date(),
): Promise<{ recorded: boolean; reason?: string; day: string }> {
  const today = currentBrazilianDay(now);
  const todayIso = isoDay(today);
  const freshnessThreshold = new Date(
    now.getTime() - FRESHNESS_HOURS * 3_600_000,
  );

  const [connections, liabilities, previousSnapshot] = await Promise.all([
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
          select: {
            step: true,
            availability: true,
            catalogToken: true,
            lastSuccessAt: true,
          },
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
            snapshots: {
              where: { userId, observedOn: { lte: today } },
              orderBy: { observedOn: "desc" },
              take: 1,
              select: { observedOn: true, catalogToken: true },
            },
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
            snapshots: {
              where: { userId, observedOn: { lte: today } },
              orderBy: { observedOn: "desc" },
              take: 1,
              select: { observedOn: true, catalogToken: true },
            },
          },
        },
      },
    }),
    db.liability.findMany({
      where: { userId },
      select: { availability: true, currency: true, balance: true },
    }),
    db.wealthHistorySnapshot.findFirst({
      where: { userId, observedOn: { lt: today } },
      orderBy: { observedOn: "desc" },
      select: { observedOn: true, cohort: true, sourceObservedAt: true },
    }),
  ]);

  if (connections.length === 0) {
    return { recorded: false, reason: "no-connections", day: todayIso };
  }

  // Differentiate collection date, institution update date, and checkpoint completion
  const freshConnections = connections.filter((conn) => {
    if (conn.availability !== "AVAILABLE") return false;
    const accCk = conn.checkpoints.find((c) => c.step === "ACCOUNTS");
    const invCk = conn.checkpoints.find((c) => c.step === "INVESTMENTS");
    // If checkpoints exist, require ACCOUNTS to be AVAILABLE and INVESTMENTS not in error/partial
    if (accCk && (accCk.availability !== "AVAILABLE" || !accCk.catalogToken)) {
      return false;
    }
    if (
      invCk &&
      invCk.availability !== "AVAILABLE" &&
      invCk.availability !== "UNKNOWN"
    ) {
      return false;
    }
    const sourceDate = conn.institutionUpdatedAt ?? conn.lastSuccessfulSyncAt;
    return sourceDate !== null && sourceDate >= freshnessThreshold;
  });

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
  let maxSourceObservedAt: Date | null = null;
  let allInvestmentCatalogsComplete = true;

  for (const conn of freshConnections) {
    const accCk = conn.checkpoints.find((c) => c.step === "ACCOUNTS");
    const invCk = conn.checkpoints.find((c) => c.step === "INVESTMENTS");

    const connSourceDate =
      conn.institutionUpdatedAt ?? conn.lastSuccessfulSyncAt;
    if (
      connSourceDate &&
      (!maxSourceObservedAt || connSourceDate > maxSourceObservedAt)
    ) {
      maxSourceObservedAt = connSourceDate;
    }

    const connBanks = conn.accounts.filter(
      (a) =>
        a.availability === "AVAILABLE" &&
        (!accCk?.catalogToken || a.catalogToken === accCk.catalogToken),
    );
    const invCatalogComplete =
      !invCk ||
      (invCk.availability === "AVAILABLE" && invCk.catalogToken !== null) ||
      invCk.availability === "UNKNOWN";
    if (!invCatalogComplete) {
      allInvestmentCatalogsComplete = false;
    }
    const connInvs = invCatalogComplete
      ? conn.investments.filter(
          (i) =>
            i.availability === "AVAILABLE" &&
            (!invCk?.catalogToken || i.catalogToken === invCk.catalogToken) &&
            (!i.positionDate || i.positionDate <= today),
        )
      : [];

    for (const b of connBanks) {
      const amt = b.balance !== null ? new Total(b.balance.toString()) : null;
      bankEntries.push({ currency: b.currency, amount: amt });
      const effectiveDate = b.snapshots[0]?.observedOn ?? connSourceDate;
      wealthAccounts.push({
        connectionId: conn.id,
        currency: b.currency,
        amount: b.balance,
        date: effectiveDate,
        treatment: b.balanceInvestmentTreatment,
      });
      cohortParts.push(`acc:${b.id}:${b.currency ?? "?"}`);
    }
    for (const inv of connInvs) {
      const amt =
        inv.balance !== null ? new Total(inv.balance.toString()) : null;
      investmentEntries.push({ currency: inv.currency, amount: amt });
      const effectiveDate =
        inv.positionDate ?? inv.snapshots[0]?.observedOn ?? connSourceDate;
      wealthPositions.push({
        connectionId: conn.id,
        currency: inv.currency,
        amount: inv.balance,
        date: effectiveDate,
      });
      cohortParts.push(`inv:${inv.id}:${inv.currency ?? "?"}`);
    }
  }

  const cohort = createHash("sha256")
    .update(JSON.stringify(cohortParts.sort()))
    .digest("hex");

  // Never clone an unchanged older institution balance onto a new day!
  if (
    previousSnapshot &&
    previousSnapshot.cohort === cohort &&
    previousSnapshot.sourceObservedAt !== null &&
    maxSourceObservedAt !== null &&
    maxSourceObservedAt <= previousSnapshot.sourceObservedAt
  ) {
    return {
      recorded: false,
      reason: "no-fresh-institution-update",
      day: todayIso,
    };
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

  // Canonical non-overlapping known assets directly from estimateNetWealth (prevents
  // double-counting investments when a bank account's balanceInvestmentTreatment === "INCLUDES"!)
  const hasOverlap = wealth.ambiguousConnections > 0;
  const knownAssetsTotal =
    !hasOverlap && allInvestmentCatalogsComplete
      ? wealth.assetsTotal
      : bankSummary.value !== null && invSummary.value === null
        ? bankSummary.value
        : null;

  const hasUnavailableLiabilities = liabilities.some(
    (l) => l.availability !== "AVAILABLE" || l.currency !== "BRL",
  );
  const allConnectionsFresh = freshConnections.length === connections.length;
  const liabilitiesComplete =
    allConnectionsFresh &&
    allInvestmentCatalogsComplete &&
    !hasUnavailableLiabilities &&
    wealth.obligations.omitted === 0;

  // Never present estimatedNetWealth as consolidated when liabilities or coverage are incomplete
  const estimatedNetWealth =
    liabilitiesComplete && !hasOverlap ? wealth.value : null;

  const data = {
    currency: "BRL",
    bankBalanceTotal: bankSummary.value,
    investmentsTotal: invSummary.value,
    knownLiabilitiesTotal: wealth.obligations.value,
    knownAssetsTotal,
    estimatedNetWealth,
    coveredConnections: freshConnections.length,
    totalConnections: connections.length,
    cohort,
    hasOverlap,
    isStale: !allConnectionsFresh,
    sourceObservedAt: maxSourceObservedAt,
    liabilitiesComplete,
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
      liabilitiesComplete: true,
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
    estimatedNetWealth: r.liabilitiesComplete
      ? (r.estimatedNetWealth?.toString() ?? null)
      : null,
    coveredConnections: r.coveredConnections,
    totalConnections: r.totalConnections,
    liabilitiesComplete: r.liabilitiesComplete,
  }));

  const hasEstimatedWealthSeries =
    points.filter((p) => p.estimatedNetWealth !== null).length >= 2;

  return { points, hasEstimatedWealthSeries, totalSnapshots: rows.length };
}
