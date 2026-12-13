import { randomUUID, timingSafeEqual } from "node:crypto";
import Decimal from "decimal.js";
import type { Environment } from "../../config/database.mts";
import { parsePluggyEnv } from "../../config/pluggy-env.mts";
import {
  evaluateFinancialEvents,
  resolveSyncAlertState,
  type SyncEventSummary,
  type UpcomingBillEvent,
  type UpcomingObligationEvent,
} from "../../domain/finance/notifications.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
} from "../../domain/finance/values.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";
import { ownerHandle } from "../auth/identity.mts";
import { PluggyClient } from "../integrations/pluggy/client.mts";
import type { PushTransport } from "../notifications/web-push.mts";
import { assertDatabaseProfile } from "./database.mts";
import { accountDisplayName } from "./financial-workspace.mts";
import {
  persistAndDispatchEvents,
  readAutomationPreferences,
} from "./notifications.mts";
import { readIntegratedPlanning } from "./planning.mts";
import { readSubscriptionsWorkspace } from "./subscriptions.mts";
import { synchronizeConnection, type SyncSource } from "./synchronization.mts";
import { recordDailyWealthSnapshot } from "./wealth-history.mts";

const DUPLICATE_GUARD_HOURS = 12;
const PER_CONNECTION_BUDGET_MS = 45_000;
/** Global budget inside Vercel maxDuration = 300s (leaves 60s safety margin for cleanup). */
const GLOBAL_CRON_BUDGET_MS = 240_000;
/** Reserve at least 55s of the global budget for wealth snapshot, analysis, notifications & push. */
const POST_SYNC_RESERVE_MS = 55_000;
/** Persistent lock TTL matching function maxDuration so crashed runs recover automatically. */
const AUTO_SYNC_LOCK_TTL_MS = 300_000;

/**
 * Constant-time CRON_SECRET verification matching Vercel's official
 * `Authorization: Bearer <CRON_SECRET>` contract.
 */
export function verifyCronSecret(
  authorizationHeader: string | null,
  configuredSecret: string | undefined,
): boolean {
  const secret = configuredSecret?.trim();
  if (!secret || secret.length < 16 || !authorizationHeader) return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authorizationHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Fair round-robin connection ordering: starts immediately after the last
 * processed connection cursor so later connections never starve under time budgets.
 */
export function orderConnectionsFairly<T extends { id: string }>(
  connections: T[],
  lastCursorId: string | null,
): T[] {
  if (!lastCursorId || connections.length <= 1) return connections;
  const idx = connections.findIndex((c) => c.id === lastCursorId);
  if (idx === -1 || idx === connections.length - 1) return connections;
  return [...connections.slice(idx + 1), ...connections.slice(0, idx + 1)];
}

export type AutoSyncResult = {
  status:
    | "completed"
    | "partial"
    | "disabled"
    | "skipped-duplicate"
    | "skipped-locked"
    | "no-connections"
    | "failed";
  reason?: string;
  date: string;
  connections: {
    total: number;
    succeeded: number;
    partial: number;
    expired: number;
    failed: number;
    inProgress: number;
  };
  wealthSnapshotRecorded: boolean;
  notificationsCreated: number;
  notificationsDeduplicated: number;
  pushSent: number;
  budgetExhausted?: boolean;
};

/**
 * Orchestrates the Vercel Hobby daily automatic sync:
 * - Resolves owner strictly on the server (never from request parameters).
 * - Acquires an atomic persistent per-owner lock on `AutomationPreference` with TTL
 *   expiration so concurrent cron invocations never run duplicate pipelines.
 * - Preserves individual `synchronizeConnection` exclusive leases & checkpoints.
 * - Enforces a single global deadline across sync, snapshot, analytics, and push delivery,
 *   rotating connection order fairly across runs to prevent starvation.
 * - Evaluates smart state-transition alerts (no daily spam, no paid-bill false alarms,
 *   no first-run historical flood) and recovers deferred push deliveries.
 */
export async function runAutomatedDailySync(
  db: PrismaClient,
  {
    env = process.env,
    environment = "personal",
    now = new Date(),
    sourceOverride,
    pushTransport,
    force = false,
    totalBudgetMs = GLOBAL_CRON_BUDGET_MS,
  }: {
    env?: Record<string, string | undefined>;
    environment?: Environment;
    now?: Date;
    sourceOverride?: SyncSource;
    pushTransport?: PushTransport;
    force?: boolean;
    totalBudgetMs?: number;
  } = {},
): Promise<AutoSyncResult> {
  const today = currentBrazilianDay(now);
  const todayIso = isoDay(today);

  const emptyResult = (
    status: AutoSyncResult["status"],
    reason?: string,
  ): AutoSyncResult => ({
    status,
    ...(reason ? { reason } : {}),
    date: todayIso,
    connections: {
      total: 0,
      succeeded: 0,
      partial: 0,
      expired: 0,
      failed: 0,
      inProgress: 0,
    },
    wealthSnapshotRecorded: false,
    notificationsCreated: 0,
    notificationsDeduplicated: 0,
    pushSent: 0,
  });

  if (env.CODEFINANCE_AUTO_SYNC_ENABLED !== "true") {
    return emptyResult("disabled", "auto-sync-env-disabled");
  }
  if (!sourceOverride && environment !== "personal") {
    return emptyResult("disabled", "personal-environment-required");
  }
  if (!sourceOverride && env.CODEFINANCE_ALLOW_REAL_SYNC !== "true") {
    return emptyResult("disabled", "real-sync-disabled");
  }

  await assertDatabaseProfile(db, environment);

  const owner = await db.user.findUnique({
    where: { handle: ownerHandle },
    select: {
      id: true,
      experiencePreference: {
        select: { hidden: true, healthTarget: true },
      },
    },
  });
  if (!owner) {
    return emptyResult("failed", "owner-not-provisioned");
  }

  const prefs = await readAutomationPreferences(db, owner.id);
  if (!prefs.autoSyncEnabled) {
    return emptyResult("disabled", "user-disabled");
  }

  // Resolve source & authorized connections
  let source: SyncSource;
  let authorizedExternalIds: string[] | null = null;
  if (sourceOverride) {
    source = sourceOverride;
  } else {
    let pluggyConfig;
    try {
      pluggyConfig = parsePluggyEnv(env);
    } catch {
      return emptyResult("disabled", "pluggy-not-configured");
    }
    if (!pluggyConfig) {
      return emptyResult("disabled", "pluggy-not-configured");
    }
    authorizedExternalIds = pluggyConfig.itemIds;
    source = { kind: "PLUGGY", client: new PluggyClient(pluggyConfig) };
  }

  // Atomic persistent lock acquisition per owner (prevents concurrent pipeline overlap!)
  const lockId = randomUUID();
  const lockExpiresAt = new Date(now.getTime() + AUTO_SYNC_LOCK_TTL_MS);
  const lockClaim = await db.automationPreference.updateMany({
    where: {
      userId: owner.id,
      autoSyncEnabled: true,
      OR: [
        { autoSyncLockExpiresAt: null },
        { autoSyncLockExpiresAt: { lte: now } },
      ],
    },
    data: {
      autoSyncLockId: lockId,
      autoSyncLockExpiresAt: lockExpiresAt,
    },
  });
  if (lockClaim.count === 0) {
    return emptyResult("skipped-locked", "concurrent-run-active");
  }

  try {
    const rawConnections = await db.bankConnection.findMany({
      where: {
        userId: owner.id,
        source: source.kind,
        ...(authorizedExternalIds
          ? { externalId: { in: authorizedExternalIds } }
          : {}),
      },
      orderBy: { id: "asc" },
      select: {
        id: true,
        availability: true,
        runs: {
          take: 1,
          orderBy: [{ startedAt: "desc" }, { id: "desc" }],
          select: { state: true },
        },
      },
    });

    if (rawConnections.length === 0) {
      return emptyResult("no-connections");
    }

    // Re-read fresh preference inside lock for duplicate guard
    const freshPrefs = await readAutomationPreferences(db, owner.id);
    const hasPendingResumption = rawConnections.some(
      (c) => c.runs[0]?.state === "PARTIAL" || c.runs[0]?.state === "FAILED",
    );
    if (
      !force &&
      !hasPendingResumption &&
      freshPrefs.lastAutoSyncStatus === "completed" &&
      freshPrefs.lastAutoSyncRunAt &&
      now.getTime() - freshPrefs.lastAutoSyncRunAt.getTime() <
        DUPLICATE_GUARD_HOURS * 3_600_000
    ) {
      return emptyResult(
        "skipped-duplicate",
        "already-completed-within-window",
      );
    }

    // Fair round-robin ordering across connections
    const connections = orderConnectionsFairly(
      rawConnections,
      freshPrefs.autoSyncCursorConnectionId,
    );

    const globalDeadline = performance.now() + totalBudgetMs;
    const syncPhaseDeadline =
      performance.now() +
      Math.max(15_000, totalBudgetMs - POST_SYNC_RESERVE_MS);

    const counts = {
      total: connections.length,
      succeeded: 0,
      partial: 0,
      expired: 0,
      failed: 0,
      inProgress: 0,
    };
    let lastProcessedConnectionId: string | null =
      freshPrefs.autoSyncCursorConnectionId;
    let budgetExhausted = false;

    for (const conn of connections) {
      const remainingSyncMs = Math.floor(syncPhaseDeadline - performance.now());
      if (remainingSyncMs < 8_000) {
        counts.partial += 1;
        budgetExhausted = true;
        continue;
      }
      const perConnBudget = Math.min(
        PER_CONNECTION_BUDGET_MS,
        remainingSyncMs - 4_000,
      );
      try {
        const summary = await synchronizeConnection(
          db,
          { userId: owner.id, connectionId: conn.id },
          source,
          environment,
          {
            through: todayIso,
            budgetMs: perConnBudget,
            maxCalls: 60,
            maxCatalogPages: 40,
            transactionMs: 20_000,
          },
          env.CODEFINANCE_ALLOW_REAL_SYNC,
        );
        lastProcessedConnectionId = conn.id;
        if (summary.state === "SUCCEEDED") counts.succeeded += 1;
        else if (summary.state === "PARTIAL") counts.partial += 1;
        else if (summary.state === "CONSENT_EXPIRED") counts.expired += 1;
        else if (summary.state === "IN_PROGRESS") counts.inProgress += 1;
        else counts.failed += 1;
      } catch {
        lastProcessedConnectionId = conn.id;
        counts.failed += 1;
      }
    }

    const finalStatus: AutoSyncResult["status"] =
      counts.failed === counts.total && counts.total > 0
        ? "failed"
        : counts.partial > 0 ||
            counts.failed > 0 ||
            counts.expired > 0 ||
            counts.inProgress > 0
          ? "partial"
          : "completed";

    // Post-sync step 1: idempotent daily wealth history snapshot (budget-guarded)
    let snapshotResult: { recorded: boolean; reason?: string; day: string } = {
      recorded: false,
      reason: "budget-exhausted",
      day: todayIso,
    };
    if (globalDeadline - performance.now() >= 15_000) {
      snapshotResult = await recordDailyWealthSnapshot(db, owner.id, now).catch(
        () => ({ recorded: false, day: todayIso }),
      );
    } else {
      budgetExhausted = true;
    }

    // Post-sync step 2: evaluate deterministic financial events + persist notifications + push (budget-guarded)
    let notificationsCreated = 0;
    let notificationsDeduplicated = 0;
    let pushSent = 0;
    let nextSyncAlertState = freshPrefs.lastSyncAlertState;
    let nextSyncAlertAt = freshPrefs.lastSyncAlertAt;

    if (globalDeadline - performance.now() >= 15_000) {
      try {
        const valuesHidden = owner.experiencePreference?.hidden ?? false;
        const healthTarget = owner.experiencePreference?.healthTarget ?? 3;
        const billHorizon = addDays(today, 6);
        const isInitialBaselineRun =
          freshPrefs.notificationBaselineAt === null &&
          freshPrefs.lastAutoSyncRunAt === null;

        const [planning, subsData, rawBills, rawObligations, staleCount] =
          await Promise.all([
            readIntegratedPlanning(db, owner.id, { healthTarget, now }).catch(
              () => null,
            ),
            readSubscriptionsWorkspace(db, owner.id, { now }).catch(() => null),
            db.creditCardBill.findMany({
              where: {
                userId: owner.id,
                dueDate: { gte: today, lte: billHorizon },
              },
              select: {
                id: true,
                dueDate: true,
                totalAmount: true,
                currency: true,
                account: {
                  select: { name: true, displayName: true, type: true },
                },
                payments: {
                  where: { userId: owner.id },
                  select: { amount: true, currency: true },
                },
              },
            }),
            db.liability.findMany({
              where: {
                userId: owner.id,
                availability: "AVAILABLE",
                currency: "BRL",
                dueDate: { gte: today, lte: billHorizon },
              },
              select: {
                id: true,
                title: true,
                dueDate: true,
                balance: true,
              },
            }),
            db.bankConnection.count({
              where: { userId: owner.id, availability: "STALE" },
            }),
          ]);

        // Determine paid-in-full status so paid credit card bills NEVER trigger pending alerts
        const upcomingBills: UpcomingBillEvent[] = rawBills
          .filter((b) => b.dueDate !== null)
          .map((b) => {
            const dueIso = isoDay(b.dueDate!);
            const daysUntilDue = Math.round(
              (b.dueDate!.getTime() - today.getTime()) / 86_400_000,
            );
            const totalBill =
              b.totalAmount !== null
                ? new Decimal(b.totalAmount.toString())
                : null;
            const paidSum = b.payments
              .filter((p) => p.currency === b.currency && p.amount !== null)
              .reduce(
                (sum, p) => sum.plus(new Decimal(p.amount!.toString()).abs()),
                new Decimal(0),
              );
            const isPaidInFull =
              totalBill !== null &&
              totalBill.gt(0) &&
              b.payments.length > 0 &&
              paidSum.gte(totalBill.minus("0.01"));
            return {
              id: b.id,
              cardName: accountDisplayName(b.account),
              dueDateIso: dueIso,
              daysUntilDue,
              isPaidInFull,
            };
          });

        const upcomingObligations: UpcomingObligationEvent[] = rawObligations
          .filter(
            (o) =>
              o.dueDate !== null &&
              o.balance !== null &&
              new Decimal(o.balance.toString()).gt(0),
          )
          .map((o) => ({
            id: o.id,
            title: o.title,
            dueDateIso: isoDay(o.dueDate!),
            daysUntilDue: Math.round(
              (o.dueDate!.getTime() - today.getTime()) / 86_400_000,
            ),
          }));

        // Compute monthly expense shift % for Nance intelligence alerts
        let monthlyExpenseChangePercent: number | null = null;
        const monthlyHist = planning?.intelligence?.monthlyHistory ?? [];
        if (monthlyHist.length >= 2) {
          const latest = new Decimal(
            monthlyHist[monthlyHist.length - 1].expense,
          );
          const prior = monthlyHist.slice(0, -1);
          const priorAvg = prior
            .reduce((sum, m) => sum.plus(m.expense), new Decimal(0))
            .div(prior.length);
          if (priorAvg.gt(0)) {
            monthlyExpenseChangePercent = latest
              .minus(priorAvg)
              .div(priorAvg)
              .times(100)
              .toNumber();
          }
        }

        const cardCoverageGapDetected = Boolean(
          planning?.intelligence?.expenseEstimate.cardCoverageGapMonthly,
        );

        const syncSummary: SyncEventSummary = {
          expiredConnections: counts.expired,
          failedConnections: counts.failed,
          staleConnections: staleCount,
          succeededConnections: counts.succeeded,
          dateKey: todayIso,
          previousAlertState: freshPrefs.lastSyncAlertState,
          previousAlertAt: freshPrefs.lastSyncAlertAt,
          now,
        };

        const candidates = evaluateFinancialEvents({
          referenceDate: todayIso,
          subscriptions: subsData?.analysis ?? null,
          upcomingBills,
          upcomingObligations,
          budget: planning?.budgets.evaluation ?? null,
          goals: planning?.goals.summary ?? null,
          planning: planning?.overview ?? null,
          sync: syncSummary,
          monthlyExpenseChangePercent,
          cardCoverageGapDetected,
          isInitialBaselineRun,
        });

        const currentSyncAlertState = resolveSyncAlertState(syncSummary);
        const emittedSyncIssue = candidates.some(
          (c) =>
            c.category === "sync" &&
            !c.dedupeKey.startsWith("evt:sync:success:"),
        );
        if (currentSyncAlertState === "ok") {
          nextSyncAlertState = "ok";
        } else if (emittedSyncIssue) {
          nextSyncAlertState = currentSyncAlertState;
          nextSyncAlertAt = now;
        }

        // Leave 8s before globalDeadline for final AutomationPreference persistence
        const pushDeadline = globalDeadline - 8_000;
        const dispatch = await persistAndDispatchEvents(
          db,
          owner.id,
          candidates,
          {
            valuesHidden,
            now,
            env,
            transport: pushTransport,
            deadlineMs: pushDeadline,
          },
        );
        notificationsCreated = dispatch.created;
        notificationsDeduplicated = dispatch.deduplicated;
        pushSent = dispatch.pushSent;
      } catch {
        // Notification pipeline errors NEVER roll back or fail the financial sync!
      }
    } else {
      budgetExhausted = true;
    }

    const sanitizedSummary = {
      date: todayIso,
      connections: counts,
      wealthSnapshotRecorded: snapshotResult.recorded,
      notificationsCreated,
      budgetExhausted,
    };

    await db.automationPreference.updateMany({
      where: { userId: owner.id, autoSyncLockId: lockId },
      data: {
        lastAutoSyncRunAt: now,
        lastAutoSyncStatus: finalStatus,
        lastAutoSyncSummary: sanitizedSummary,
        autoSyncCursorConnectionId: lastProcessedConnectionId,
        lastSyncAlertState: nextSyncAlertState,
        lastSyncAlertAt: nextSyncAlertAt,
        notificationBaselineAt: freshPrefs.notificationBaselineAt ?? now,
      },
    });

    return {
      status: finalStatus,
      date: todayIso,
      connections: counts,
      wealthSnapshotRecorded: snapshotResult.recorded,
      notificationsCreated,
      notificationsDeduplicated,
      pushSent,
      ...(budgetExhausted ? { budgetExhausted: true } : {}),
    };
  } finally {
    // Release lock ONLY if we still own it
    await db.automationPreference
      .updateMany({
        where: { userId: owner.id, autoSyncLockId: lockId },
        data: { autoSyncLockId: null, autoSyncLockExpiresAt: null },
      })
      .catch(() => null);
  }
}
