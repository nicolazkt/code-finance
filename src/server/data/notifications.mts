import {
  defaultNotificationPreferences,
  isCategoryEnabled,
  sanitizeNotificationHref,
  type NotificationCandidate,
  type NotificationCategory,
  type NotificationPreferencesInput,
} from "../../domain/finance/notifications.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";
import {
  deliverNotificationPush,
  enqueueNotificationDeliveries,
  recoverPendingPushDeliveries,
  type PushTransport,
} from "../notifications/web-push.mts";

export type AutomationSettingsView = NotificationPreferencesInput & {
  autoSyncEnabled: boolean;
  lastAutoSyncRunAt: Date | null;
  lastAutoSyncStatus: string | null;
  lastAutoSyncSummary: Record<string, unknown> | null;
  autoSyncCursorConnectionId: string | null;
  lastSyncAlertState: string | null;
  lastSyncAlertAt: Date | null;
  notificationBaselineAt: Date | null;
};

export async function readAutomationPreferences(
  db: PrismaClient,
  userId: string,
): Promise<AutomationSettingsView> {
  const row = await db.automationPreference.findUnique({
    where: { userId },
  });
  if (!row) {
    return {
      autoSyncEnabled: false,
      lastAutoSyncRunAt: null,
      lastAutoSyncStatus: null,
      lastAutoSyncSummary: null,
      autoSyncCursorConnectionId: null,
      lastSyncAlertState: null,
      lastSyncAlertAt: null,
      notificationBaselineAt: null,
      ...defaultNotificationPreferences,
    };
  }
  return {
    autoSyncEnabled: row.autoSyncEnabled,
    lastAutoSyncRunAt: row.lastAutoSyncRunAt,
    lastAutoSyncStatus: row.lastAutoSyncStatus,
    lastAutoSyncSummary:
      row.lastAutoSyncSummary &&
      typeof row.lastAutoSyncSummary === "object" &&
      !Array.isArray(row.lastAutoSyncSummary)
        ? (row.lastAutoSyncSummary as Record<string, unknown>)
        : null,
    autoSyncCursorConnectionId: row.autoSyncCursorConnectionId,
    lastSyncAlertState: row.lastSyncAlertState,
    lastSyncAlertAt: row.lastSyncAlertAt,
    notificationBaselineAt: row.notificationBaselineAt,
    pushEnabled: row.pushEnabled,
    notifySubscriptions: row.notifySubscriptions,
    notifyBills: row.notifyBills,
    notifyBudgets: row.notifyBudgets,
    notifyGoals: row.notifyGoals,
    notifySync: row.notifySync,
    notifySyncSuccess: row.notifySyncSuccess,
    notifyIntelligence: row.notifyIntelligence,
    dailyDigestEnabled: row.dailyDigestEnabled,
    quietHoursEnabled: row.quietHoursEnabled,
    quietHoursStart: row.quietHoursStart,
    quietHoursEnd: row.quietHoursEnd,
    detailedPushAllowed: row.detailedPushAllowed,
  };
}

export async function saveAutomationPreferences(
  db: PrismaClient,
  userId: string,
  input: NotificationPreferencesInput & { autoSyncEnabled: boolean },
) {
  const saved = await db.automationPreference.upsert({
    where: { userId },
    create: {
      userId,
      ...input,
    },
    update: {
      ...input,
    },
    select: { userId: true },
  });

  // When user disables Web Push, immediately suppress queued pending/retryable deliveries
  if (!input.pushEnabled) {
    await db.notificationDelivery.updateMany({
      where: {
        userId,
        status: { in: ["pending", "retryable_failure"] },
      },
      data: { status: "suppressed", nextRetryAt: null },
    });
  }

  return saved;
}

export async function countUnreadNotifications(
  db: PrismaClient,
  userId: string,
): Promise<number> {
  return db.appNotification.count({
    where: { userId, readAt: null, archivedAt: null },
  });
}

export async function listNotifications(
  db: PrismaClient,
  userId: string,
  {
    category,
    unreadOnly = false,
    limit = 40,
    valuesHidden = false,
  }: {
    category?: string | null;
    unreadOnly?: boolean;
    limit?: number;
    valuesHidden?: boolean;
  } = {},
) {
  const rows = await db.appNotification.findMany({
    where: {
      userId,
      archivedAt: null,
      ...(category && category !== "all" ? { category } : {}),
      ...(unreadOnly ? { readAt: null } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(100, Math.max(1, limit)),
    select: {
      id: true,
      category: true,
      severity: true,
      title: true,
      body: true,
      privateTitle: true,
      privateBody: true,
      href: true,
      readAt: true,
      createdAt: true,
    },
  });

  // Server-side privacy enforcement: when hidden === true, NEVER serialize detailed
  // title/body to the client; serve only privacy-safe copy!
  return rows.map((row) => ({
    id: row.id,
    category: row.category as NotificationCategory,
    severity: row.severity,
    title: valuesHidden ? row.privateTitle : row.title,
    body: valuesHidden ? row.privateBody : row.body,
    href: sanitizeNotificationHref(row.href),
    read: row.readAt !== null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function applyNotificationAction(
  db: PrismaClient,
  userId: string,
  input: {
    action: "read" | "read_all" | "archive" | "delete";
    notificationId?: string;
  },
) {
  const now = new Date();
  if (input.action === "read_all") {
    return db.appNotification.updateMany({
      where: { userId, readAt: null, archivedAt: null },
      data: { readAt: now },
    });
  }
  if (!input.notificationId) return { count: 0 };
  if (input.action === "read") {
    return db.appNotification.updateMany({
      where: { userId, id: input.notificationId },
      data: { readAt: now },
    });
  }
  if (input.action === "archive") {
    return db.appNotification.updateMany({
      where: { userId, id: input.notificationId },
      data: { archivedAt: now, readAt: now },
    });
  }
  return db.appNotification.deleteMany({
    where: { userId, id: input.notificationId },
  });
}

const MAX_PUSH_PER_RUN = 3;

/**
 * Atomically persists candidate financial events (`createMany({ skipDuplicates: true })`
 * on `@@unique([userId, dedupeKey])`), enqueues pending push deliveries so alerts
 * created during quiet hours or cap overflow are NOT forgotten, recovers eligible
 * pending/retryable deliveries from previous runs, and respects global `deadlineMs`.
 */
export async function persistAndDispatchEvents(
  db: PrismaClient,
  userId: string,
  candidates: NotificationCandidate[],
  {
    valuesHidden,
    now = new Date(),
    env = process.env,
    transport,
    deadlineMs,
  }: {
    valuesHidden: boolean;
    now?: Date;
    env?: Record<string, string | undefined>;
    transport?: PushTransport;
    deadlineMs?: number;
  },
): Promise<{
  created: number;
  deduplicated: number;
  pushSent: number;
  pushFailed: number;
  pushExpired: number;
  pushDeferred: number;
}> {
  const prefs = await readAutomationPreferences(db, userId);

  const enabledCandidates = candidates.filter((evt) => {
    const isSyncSuccess = evt.dedupeKey.startsWith("evt:sync:success:");
    return isCategoryEnabled(prefs, evt.category, isSyncSuccess);
  });

  // Deduplicate within the same batch by dedupeKey
  const uniqueMap = new Map<string, NotificationCandidate>();
  for (const evt of enabledCandidates) {
    if (!uniqueMap.has(evt.dedupeKey)) uniqueMap.set(evt.dedupeKey, evt);
  }
  const uniqueCandidates = [...uniqueMap.values()];

  let created = 0;
  let deduplicated = 0;
  let pushSent = 0;
  let pushFailed = 0;
  let pushExpired = 0;
  let pushDeferred = 0;

  const newlyCreated: {
    id: string;
    category: NotificationCategory;
    dedupeKey: string;
    title: string;
    body: string;
    privateTitle: string;
    privateBody: string;
    href: string;
    validityHours?: number;
  }[] = [];

  if (uniqueCandidates.length > 0) {
    const keys = uniqueCandidates.map((c) => c.dedupeKey);
    const alreadyExisting = await db.appNotification.findMany({
      where: { userId, dedupeKey: { in: keys } },
      select: { dedupeKey: true },
    });
    const existingSet = new Set(alreadyExisting.map((r) => r.dedupeKey));
    const toInsert = uniqueCandidates.filter(
      (c) => !existingSet.has(c.dedupeKey),
    );
    deduplicated = uniqueCandidates.length - toInsert.length;

    if (toInsert.length > 0) {
      // Atomic idempotent insert: race-safe against concurrent executions!
      const insertedRes = await db.appNotification.createMany({
        data: toInsert.map((evt) => ({
          userId,
          dedupeKey: evt.dedupeKey,
          category: evt.category,
          severity: evt.severity,
          title: evt.title.slice(0, 140),
          body: evt.body.slice(0, 360),
          privateTitle: evt.privateTitle.slice(0, 140),
          privateBody: evt.privateBody.slice(0, 240),
          href: sanitizeNotificationHref(evt.href),
          entityRef: evt.entityRef?.slice(0, 120) ?? null,
        })),
        skipDuplicates: true,
      });
      created = insertedRes.count;
      deduplicated += toInsert.length - insertedRes.count;

      if (insertedRes.count > 0) {
        const persisted = await db.appNotification.findMany({
          where: {
            userId,
            dedupeKey: { in: toInsert.map((c) => c.dedupeKey) },
          },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            category: true,
            dedupeKey: true,
            title: true,
            body: true,
            privateTitle: true,
            privateBody: true,
            href: true,
          },
        });
        const validityByKey = new Map(
          toInsert.map((c) => [c.dedupeKey, c.validityHours]),
        );
        for (const row of persisted) {
          newlyCreated.push({
            ...row,
            category: row.category as NotificationCategory,
            validityHours: validityByKey.get(row.dedupeKey),
          });
        }
      }
    }
  }

  let remainingSlots = MAX_PUSH_PER_RUN;

  // Enqueue & deliver newly created events
  if (prefs.pushEnabled && newlyCreated.length > 0) {
    if (prefs.dailyDigestEnabled && newlyCreated.length > 1) {
      const digest = newlyCreated[0];
      // Mark the remaining events of this batch as suppressed (covered by digest)
      for (const extra of newlyCreated.slice(1)) {
        await enqueueNotificationDeliveries(db, userId, extra, {
          now,
          initialStatus: "suppressed",
        }).catch(() => 0);
      }
      const res = await deliverNotificationPush(
        db,
        userId,
        {
          ...digest,
          title: `Resumo diário do Nance (${newlyCreated.length} atualizações)`,
          body: "Abra a central de notificações para acompanhar as novidades de hoje.",
          privateTitle: `Nance reuniu ${newlyCreated.length} atualizações hoje`,
          privateBody: "Abra o Code Finance para consultar o resumo diário.",
          href: "/app/notificacoes",
        },
        prefs,
        { valuesHidden, now, env, transport, deadlineMs },
      ).catch(() => ({
        sent: 0,
        failed: 1,
        expired: 0,
        skipped: 0,
        deferred: 0,
      }));
      pushSent += res.sent;
      pushFailed += res.failed;
      pushExpired += res.expired;
      pushDeferred += res.deferred;
      remainingSlots = Math.max(0, remainingSlots - 1);
    } else {
      // Enqueue ALL new notifications as pending first so anything above the
      // per-run cap of 3 is persisted and recovered on the next available run!
      for (const item of newlyCreated) {
        await enqueueNotificationDeliveries(db, userId, item, {
          now,
          initialStatus: "pending",
        }).catch(() => 0);
      }

      const toSendNow = newlyCreated.slice(0, remainingSlots);
      const deferredBeyondCap = newlyCreated.length - toSendNow.length;
      pushDeferred += deferredBeyondCap;

      for (const item of toSendNow) {
        if (deadlineMs !== undefined && performance.now() >= deadlineMs) {
          pushDeferred += 1;
          continue;
        }
        const res = await deliverNotificationPush(db, userId, item, prefs, {
          valuesHidden,
          now,
          env,
          transport,
          deadlineMs,
        }).catch(() => ({
          sent: 0,
          failed: 1,
          expired: 0,
          skipped: 0,
          deferred: 0,
        }));
        pushSent += res.sent;
        pushFailed += res.failed;
        pushExpired += res.expired;
        pushDeferred += res.deferred;
        remainingSlots = Math.max(0, remainingSlots - 1);
      }
    }
  }

  // Recover previously deferred (quiet hours / cap overflow) or retryable deliveries
  if (
    remainingSlots > 0 &&
    (deadlineMs === undefined || performance.now() < deadlineMs)
  ) {
    const recovered = await recoverPendingPushDeliveries(db, userId, prefs, {
      valuesHidden,
      now,
      env,
      transport,
      maxNotifications: remainingSlots,
      deadlineMs,
    }).catch(() => ({ sent: 0, failed: 0, expired: 0, suppressed: 0 }));
    pushSent += recovered.sent;
    pushFailed += recovered.failed;
    pushExpired += recovered.expired;
  }

  return {
    created,
    deduplicated,
    pushSent,
    pushFailed,
    pushExpired,
    pushDeferred,
  };
}
