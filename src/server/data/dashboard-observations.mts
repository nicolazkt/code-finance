import { createHash } from "node:crypto";
import { Decimal } from "decimal.js";
import {
  catalogObservation,
  observedCatalogSeries,
  type InvestmentCatalogReconciliation,
  type InvestmentClosureEvidence,
  type InvestmentDayMembers,
  type InvestmentReconciliationMovement,
  type ObservationStep,
} from "../../domain/finance/asset-observations.mts";
import { partialBrl } from "../../domain/finance/dashboard.mts";
import { classifyInvestmentMovement } from "../../domain/finance/investments-analytics.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
} from "../../domain/finance/values.mts";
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

function cohortHashForMembers(members: string[]) {
  return createHash("sha256").update(JSON.stringify(members)).digest("hex");
}

function hasInvestmentCohortDrift(
  observations: { connectionId: string; step: string; cohort: string }[],
  connectionIds: string[],
) {
  const expected = new Set(connectionIds);
  const cohortsByConn = new Map<string, Set<string>>();
  for (const row of observations) {
    if (row.step !== "INVESTMENTS" || !expected.has(row.connectionId)) continue;
    const set = cohortsByConn.get(row.connectionId) ?? new Set<string>();
    set.add(row.cohort);
    cohortsByConn.set(row.connectionId, set);
    if (set.size > 1) return true;
  }
  return false;
}

/**
 * Loads cryptographically verified per-day investment member sets and proven BRL
 * investment movements ONLY when at least one connection actually has a cohort change.
 * Zero extra SQL queries are executed when the investment catalog cohort is stable.
 */
export async function loadInvestmentCatalogReconciliation(
  db: Prisma.TransactionClient | PrismaClient,
  userId: string,
  observations: {
    connectionId: string;
    observedOn: Date;
    step: string;
    cohort: string;
  }[],
  connectionIds: string[],
): Promise<InvestmentCatalogReconciliation | undefined> {
  if (!hasInvestmentCohortDrift(observations, connectionIds)) {
    return undefined;
  }

  const expected = new Set(connectionIds);
  const investmentObs = observations.filter(
    (row) => row.step === "INVESTMENTS" && expected.has(row.connectionId),
  );
  const observedDates = [
    ...new Map(
      investmentObs.map((row) => [isoDay(row.observedOn), row.observedOn]),
    ).values(),
  ];

  const [snapshots, movements] = await Promise.all([
    db.investmentSnapshot.findMany({
      where: {
        userId,
        observedOn: { in: observedDates },
        investment: { connectionId: { in: connectionIds } },
      },
      select: {
        observedOn: true,
        currency: true,
        balance: true,
        positionDate: true,
        catalogToken: true,
        investment: {
          select: {
            id: true,
            connectionId: true,
            status: true,
            balance: true,
            dueDate: true,
          },
        },
      },
    }),
    db.investmentTransaction.findMany({
      where: {
        userId,
        investment: { connectionId: { in: connectionIds } },
      },
      select: {
        investmentId: true,
        movementDate: true,
        movementType: true,
        originalType: true,
        currency: true,
        amount: true,
        netAmount: true,
      },
    }),
  ]);

  // Group eligible snapshots by connectionId + day and gather closure/zero-balance evidence
  type DaySnap = (typeof snapshots)[number];
  const snapsByConnDay = new Map<string, Map<string, DaySnap[]>>();
  const closureByInvestment = new Map<string, InvestmentClosureEvidence>();
  for (const snap of snapshots) {
    if (snap.currency !== null && snap.currency.toUpperCase() !== "BRL") {
      continue;
    }
    if (snap.positionDate && snap.positionDate > snap.observedOn) continue;
    const inv = snap.investment;
    const day = isoDay(snap.observedOn);
    const existingClosure = closureByInvestment.get(inv.id) ?? {
      status: inv.status,
      currentBalance: inv.balance !== null ? inv.balance.toString() : null,
      dueDay: inv.dueDate ? isoDay(inv.dueDate) : null,
      zeroBalanceDays: [],
    };
    if (
      snap.balance !== null &&
      new Decimal(snap.balance.toString()).isZero() &&
      !existingClosure.zeroBalanceDays.includes(day)
    ) {
      existingClosure.zeroBalanceDays.push(day);
    }
    closureByInvestment.set(inv.id, existingClosure);

    const connId = inv.connectionId;
    const byDay = snapsByConnDay.get(connId) ?? new Map<string, DaySnap[]>();
    const list = byDay.get(day) ?? [];
    list.push(snap);
    byDay.set(day, list);
    snapsByConnDay.set(connId, byDay);
  }

  const dayMembersByConnection = new Map<
    string,
    Map<string, InvestmentDayMembers>
  >();

  for (const obs of investmentObs) {
    const day = isoDay(obs.observedOn);
    const daySnaps = snapsByConnDay.get(obs.connectionId)?.get(day) ?? [];
    if (daySnaps.length === 0) continue;

    // Build candidate member sets (handling positions that were active on `day`
    // and later transitioned to TOTAL_WITHDRAWAL) and accept ONLY a cryptographic SHA-256 match.
    const positiveBalance = (s: DaySnap) =>
      s.balance !== null && new Decimal(s.balance.toString()).gt(0);
    const activeNow = (s: DaySnap) =>
      s.investment.status !== "PENDING" &&
      s.investment.status !== "TOTAL_WITHDRAWAL";
    const withToken = daySnaps.filter((s) => s.catalogToken !== null);
    const candidates: DaySnap[][] = [
      withToken.filter((s) => activeNow(s) || positiveBalance(s)),
      withToken.filter(activeNow),
      withToken.filter(positiveBalance),
      withToken,
      daySnaps.filter((s) => activeNow(s) || positiveBalance(s)),
      daySnaps.filter(activeNow),
    ];

    for (const candidate of candidates) {
      const members = candidate
        .map((s) => `${s.investment.id}:${s.currency ?? "?"}`)
        .sort();
      if (cohortHashForMembers(members) === obs.cohort) {
        const balancesByInvestment: Record<string, string> = {};
        for (const snap of candidate) {
          if (snap.balance !== null) {
            balancesByInvestment[snap.investment.id] = snap.balance.toString();
          }
        }
        const byDay =
          dayMembersByConnection.get(obs.connectionId) ??
          new Map<string, InvestmentDayMembers>();
        byDay.set(day, {
          cohort: obs.cohort,
          investmentIds: candidate.map((s) => s.investment.id).sort(),
          balancesByInvestment,
        });
        dayMembersByConnection.set(obs.connectionId, byDay);
        break;
      }
    }
  }

  const movementsByInvestment = new Map<
    string,
    InvestmentReconciliationMovement[]
  >();
  for (const m of movements) {
    if (m.currency !== null && m.currency.toUpperCase() !== "BRL") continue;
    const kind = classifyInvestmentMovement({
      movementDate: m.movementDate,
      movementType: m.movementType,
      originalType: m.originalType,
      amount: m.amount,
      netAmount: m.netAmount,
      currency: m.currency,
    });
    if (kind !== "contribution" && kind !== "redemption") continue;
    const rawAmount = m.amount ?? m.netAmount;
    const amount =
      rawAmount !== null
        ? new Decimal(rawAmount.toString()).abs().toFixed()
        : null;
    const list = movementsByInvestment.get(m.investmentId) ?? [];
    list.push({ day: isoDay(m.movementDate), kind, amount });
    movementsByInvestment.set(m.investmentId, list);
  }

  return {
    dayMembersByConnection,
    movementsByInvestment,
    closureByInvestment,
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
  const reconciliation =
    step === "INVESTMENTS"
      ? await loadInvestmentCatalogReconciliation(
          db,
          userId,
          rows,
          connectionIds,
        )
      : undefined;
  return observedCatalogSeries(rows, connectionIds, step, reconciliation);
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
