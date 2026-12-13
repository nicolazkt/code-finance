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
  type PushTransport,
} from "../notifications/web-push.mts";

export type AutomationSettingsView = NotificationPreferencesInput & {
  autoSyncEnabled: boolean;
  lastAutoSyncRunAt: Date | null;
  lastAutoSyncStatus: string | null;
  lastAutoSyncSummary: Record<string, unknown> | null;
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
  return db.automationPreference.upsert({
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

/**
 * Persists candidate financial events idempotently (via @@unique([userId, dedupeKey]))
 * and dispatches Web Push deliveries for newly created notifications without
 * letting push failures break synchronization.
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
  }: {
    valuesHidden: boolean;
    now?: Date;
    env?: Record<string, string | undefined>;
    transport?: PushTransport;
  },
): Promise<{
  created: number;
  deduplicated: number;
  pushSent: number;
  pushFailed: number;
  pushExpired: number;
}> {
  const prefs = await readAutomationPreferences(db, userId);

  let created = 0;
  let deduplicated = 0;
  let pushSent = 0;
  let pushFailed = 0;
  let pushExpired = 0;

  const newlyCreated: {
    id: string;
    category: NotificationCategory;
    dedupeKey: string;
    title: string;
    body: string;
    privateTitle: string;
    privateBody: string;
    href: string;
  }[] = [];

  for (const evt of candidates) {
    const isSyncSuccess = evt.dedupeKey.startsWith("evt:sync:success:");
    if (!isCategoryEnabled(prefs, evt.category, isSyncSuccess)) {
      continue;
    }

    const existing = await db.appNotification.findUnique({
      where: { userId_dedupeKey: { userId, dedupeKey: evt.dedupeKey } },
      select: { id: true },
    });
    if (existing) {
      deduplicated += 1;
      continue;
    }

    const inserted = await db.appNotification.create({
      data: {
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
      },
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
    created += 1;
    newlyCreated.push({
      ...inserted,
      category: inserted.category as NotificationCategory,
    });
  }

  // Push delivery: daily digest collapses multiple alerts into one concise private push
  if (prefs.pushEnabled && newlyCreated.length > 0) {
    if (prefs.dailyDigestEnabled && newlyCreated.length > 1) {
      const digest = newlyCreated[0];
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
        { valuesHidden, now, env, transport },
      ).catch(() => ({ sent: 0, failed: 1, expired: 0, skipped: 0 }));
      pushSent += res.sent;
      pushFailed += res.failed;
      pushExpired += res.expired;
    } else {
      // Cap individual push bursts per run at 3 to avoid overwhelming the user
      for (const item of newlyCreated.slice(0, 3)) {
        const res = await deliverNotificationPush(db, userId, item, prefs, {
          valuesHidden,
          now,
          env,
          transport,
        }).catch(() => ({ sent: 0, failed: 1, expired: 0, skipped: 0 }));
        pushSent += res.sent;
        pushFailed += res.failed;
        pushExpired += res.expired;
      }
    }
  }

  return { created, deduplicated, pushSent, pushFailed, pushExpired };
}
