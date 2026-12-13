import { timingSafeEqual } from "node:crypto";
import type { Environment } from "../../config/database.mts";
import { parsePluggyEnv } from "../../config/pluggy-env.mts";
import {
  evaluateFinancialEvents,
  type SyncEventSummary,
  type UpcomingBillEvent,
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
const TOTAL_CRON_BUDGET_MS = 220_000;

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

export type AutoSyncResult = {
  status:
    | "completed"
    | "partial"
    | "disabled"
    | "skipped-duplicate"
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
};

/**
 * Orchestrates the Vercel Hobby daily automatic sync:
 * - Resolves owner strictly on the server (never from request parameters).
 * - Enforces environment isolation, authorized item list, and user opt-in toggle.
 * - Guards against duplicate cron deliveries within 12h (unless resumption needed).
 * - Reuses `synchronizeConnection` exclusive leases & checkpoints (safe alongside manual sync).
 * - Records daily wealth snapshot + evaluates idempotent events + dispatches push
 *   without letting post-sync failures corrupt or fail the financial sync.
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
  }: {
    env?: Record<string, string | undefined>;
    environment?: Environment;
    now?: Date;
    sourceOverride?: SyncSource;
    pushTransport?: PushTransport;
    force?: boolean;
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

  const connections = await db.bankConnection.findMany({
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

  if (connections.length === 0) {
    return emptyResult("no-connections");
  }

  // Guard against duplicate Vercel Cron deliveries within DUPLICATE_GUARD_HOURS,
  // unless at least one connection ended PARTIAL or FAILED and needs resumption.
  const hasPendingResumption = connections.some(
    (c) => c.runs[0]?.state === "PARTIAL" || c.runs[0]?.state === "FAILED",
  );
  if (
    !force &&
    !hasPendingResumption &&
    prefs.lastAutoSyncStatus === "completed" &&
    prefs.lastAutoSyncRunAt &&
    now.getTime() - prefs.lastAutoSyncRunAt.getTime() <
      DUPLICATE_GUARD_HOURS * 3_600_000
  ) {
    return emptyResult("skipped-duplicate", "already-completed-within-window");
  }

  const runDeadline = performance.now() + TOTAL_CRON_BUDGET_MS;
  const counts = {
    total: connections.length,
    succeeded: 0,
    partial: 0,
    expired: 0,
    failed: 0,
    inProgress: 0,
  };

  for (const conn of connections) {
    const remainingMs = Math.floor(runDeadline - performance.now());
    if (remainingMs < 8_000) {
      counts.partial += 1;
      continue;
    }
    const perConnBudget = Math.min(
      PER_CONNECTION_BUDGET_MS,
      remainingMs - 5_000,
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
      if (summary.state === "SUCCEEDED") counts.succeeded += 1;
      else if (summary.state === "PARTIAL") counts.partial += 1;
      else if (summary.state === "CONSENT_EXPIRED") counts.expired += 1;
      else if (summary.state === "IN_PROGRESS") counts.inProgress += 1;
      else counts.failed += 1;
    } catch {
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

  // Post-sync step 1: idempotent daily wealth history snapshot (non-blocking)
  const snapshotResult = await recordDailyWealthSnapshot(
    db,
    owner.id,
    now,
  ).catch(() => ({ recorded: false, day: todayIso }));

  // Post-sync step 2: evaluate deterministic financial events + persist notifications + push
  let notificationsCreated = 0;
  let notificationsDeduplicated = 0;
  let pushSent = 0;

  try {
    const valuesHidden = owner.experiencePreference?.hidden ?? false;
    const healthTarget = owner.experiencePreference?.healthTarget ?? 3;
    const billHorizon = addDays(today, 6);

    const [planning, subsData, rawBills, staleCount] = await Promise.all([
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
          account: { select: { name: true, displayName: true, type: true } },
        },
      }),
      db.bankConnection.count({
        where: { userId: owner.id, availability: "STALE" },
      }),
    ]);

    const upcomingBills: UpcomingBillEvent[] = rawBills
      .filter((b) => b.dueDate !== null)
      .map((b) => {
        const dueIso = isoDay(b.dueDate!);
        const daysUntilDue = Math.round(
          (b.dueDate!.getTime() - today.getTime()) / 86_400_000,
        );
        return {
          id: b.id,
          cardName: accountDisplayName(b.account),
          dueDateIso: dueIso,
          daysUntilDue,
        };
      });

    const syncSummary: SyncEventSummary = {
      expiredConnections: counts.expired,
      failedConnections: counts.failed,
      staleConnections: staleCount,
      succeededConnections: counts.succeeded,
      dateKey: todayIso,
    };

    const candidates = evaluateFinancialEvents({
      referenceDate: todayIso,
      subscriptions: subsData?.analysis ?? null,
      upcomingBills,
      budget: planning?.budgets.evaluation ?? null,
      goals: planning?.goals.summary ?? null,
      planning: planning?.overview ?? null,
      sync: syncSummary,
    });

    const dispatch = await persistAndDispatchEvents(db, owner.id, candidates, {
      valuesHidden,
      now,
      env,
      transport: pushTransport,
    });
    notificationsCreated = dispatch.created;
    notificationsDeduplicated = dispatch.deduplicated;
    pushSent = dispatch.pushSent;
  } catch {
    // Notification pipeline errors NEVER roll back or fail the financial sync!
  }

  const sanitizedSummary = {
    date: todayIso,
    connections: counts,
    wealthSnapshotRecorded: snapshotResult.recorded,
    notificationsCreated,
  };

  await db.automationPreference.upsert({
    where: { userId: owner.id },
    create: {
      userId: owner.id,
      autoSyncEnabled: prefs.autoSyncEnabled,
      lastAutoSyncRunAt: now,
      lastAutoSyncStatus: finalStatus,
      lastAutoSyncSummary: sanitizedSummary,
    },
    update: {
      lastAutoSyncRunAt: now,
      lastAutoSyncStatus: finalStatus,
      lastAutoSyncSummary: sanitizedSummary,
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
  };
}
