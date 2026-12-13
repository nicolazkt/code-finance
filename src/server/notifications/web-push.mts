import { createHash } from "node:crypto";
import * as webpush from "web-push";
import {
  isCategoryEnabled,
  isWithinQuietHours,
  resolvePushCopy,
  validatePushEndpoint,
  type NotificationCategory,
  type NotificationPreferencesInput,
} from "../../domain/finance/notifications.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";

export type VapidConfig = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

export type PushTransportResult =
  | { ok: true; statusCode: number }
  | { ok: false; statusCode: number; expired: boolean; transient: boolean };

export type PushTransport = (
  subscription: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  },
  payload: string,
  vapid: VapidConfig,
) => Promise<PushTransportResult>;

export function readVapidConfig(
  env: Record<string, string | undefined> = process.env,
): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim() || "mailto:admin@codefable.dev";
  if (!publicKey || !privateKey) return null;
  if (publicKey.length < 32 || privateKey.length < 24) return null;
  if (!subject.startsWith("mailto:") && !subject.startsWith("https://")) {
    return null;
  }
  return { publicKey, privateKey, subject };
}

export function readPublicVapidKey(
  env: Record<string, string | undefined> = process.env,
): string | null {
  return readVapidConfig(env)?.publicKey ?? null;
}

export function hashEndpoint(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex");
}

const defaultWebPushTransport: PushTransport = async (
  subscription,
  payload,
  vapid,
) => {
  try {
    const res = await webpush.sendNotification(subscription, payload, {
      TTL: 3600,
      vapidDetails: {
        subject: vapid.subject,
        publicKey: vapid.publicKey,
        privateKey: vapid.privateKey,
      },
    });
    return { ok: true, statusCode: res.statusCode ?? 201 };
  } catch (error) {
    const statusCode =
      typeof error === "object" &&
      error !== null &&
      "statusCode" in error &&
      typeof (error as { statusCode?: unknown }).statusCode === "number"
        ? (error as { statusCode: number }).statusCode
        : 500;
    const expired = statusCode === 404 || statusCode === 410;
    const transient = statusCode === 429 || statusCode >= 500;
    return { ok: false, statusCode, expired, transient };
  }
};

const MAX_ACTIVE_DEVICES_PER_USER = 10;

export async function registerPushSubscription(
  db: PrismaClient,
  userId: string,
  input: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
    deviceLabel: string;
    userAgentSummary?: string | null;
  },
) {
  const check = validatePushEndpoint(input.endpoint);
  if (!check.ok) {
    throw new Error(`invalid-push-endpoint:${check.reason}`);
  }
  const endpointHash = hashEndpoint(check.normalized);

  const activeCount = await db.pushSubscriptionRecord.count({
    where: { userId, revokedAt: null },
  });
  const existing = await db.pushSubscriptionRecord.findUnique({
    where: { userId_endpointHash: { userId, endpointHash } },
    select: { id: true },
  });
  if (!existing && activeCount >= MAX_ACTIVE_DEVICES_PER_USER) {
    throw new Error("device-limit-reached");
  }

  return db.pushSubscriptionRecord.upsert({
    where: { userId_endpointHash: { userId, endpointHash } },
    create: {
      userId,
      endpoint: check.normalized,
      endpointHash,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      deviceLabel: input.deviceLabel.slice(0, 80),
      userAgentSummary: input.userAgentSummary?.slice(0, 120) ?? null,
    },
    update: {
      endpoint: check.normalized,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      deviceLabel: input.deviceLabel.slice(0, 80),
      userAgentSummary: input.userAgentSummary?.slice(0, 120) ?? null,
      revokedAt: null,
      failureCount: 0,
      lastFailureCode: null,
    },
    select: { id: true, deviceLabel: true, createdAt: true },
  });
}

export async function revokePushSubscription(
  db: PrismaClient,
  userId: string,
  target: { subscriptionId?: string; endpoint?: string },
) {
  if (target.subscriptionId) {
    return db.pushSubscriptionRecord.updateMany({
      where: { userId, id: target.subscriptionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  if (target.endpoint) {
    const endpointHash = hashEndpoint(target.endpoint);
    return db.pushSubscriptionRecord.updateMany({
      where: { userId, endpointHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  return { count: 0 };
}

export async function listActivePushSubscriptions(
  db: PrismaClient,
  userId: string,
) {
  return db.pushSubscriptionRecord.findMany({
    where: { userId, revokedAt: null },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      deviceLabel: true,
      userAgentSummary: true,
      lastDeliveredAt: true,
      createdAt: true,
    },
  });
}

/**
 * Delivers a persisted AppNotification across all active devices of the owner:
 * - Idempotent per (notificationId, subscriptionId).
 * - Respects pushEnabled, category toggle, quiet hours (America/Sao_Paulo), and
 *   strict default lock-screen privacy (detailedPushAllowed && !valuesHidden).
 * - Retries transient 429/5xx at most once, auto-revokes expired 404/410 devices,
 *   and isolates failures per device so delivery errors never break sync.
 */
export async function deliverNotificationPush(
  db: PrismaClient,
  userId: string,
  notification: {
    id: string;
    category: NotificationCategory;
    dedupeKey: string;
    title: string;
    body: string;
    privateTitle: string;
    privateBody: string;
    href: string;
  },
  prefs: NotificationPreferencesInput,
  {
    valuesHidden,
    now = new Date(),
    env = process.env,
    transport = defaultWebPushTransport,
    ignoreQuietHours = false,
  }: {
    valuesHidden: boolean;
    now?: Date;
    env?: Record<string, string | undefined>;
    transport?: PushTransport;
    ignoreQuietHours?: boolean;
  },
): Promise<{
  sent: number;
  failed: number;
  expired: number;
  skipped: number;
}> {
  const isSyncSuccess = notification.dedupeKey.startsWith("evt:sync:success:");
  if (
    !prefs.pushEnabled ||
    !isCategoryEnabled(prefs, notification.category, isSyncSuccess)
  ) {
    return { sent: 0, failed: 0, expired: 0, skipped: 1 };
  }

  const vapid = readVapidConfig(env);
  if (!vapid) {
    return { sent: 0, failed: 0, expired: 0, skipped: 1 };
  }

  const devices = await db.pushSubscriptionRecord.findMany({
    where: { userId, revokedAt: null },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  if (devices.length === 0) {
    return { sent: 0, failed: 0, expired: 0, skipped: 0 };
  }

  const quiet =
    !ignoreQuietHours &&
    isWithinQuietHours(
      now,
      prefs.quietHoursEnabled,
      prefs.quietHoursStart,
      prefs.quietHoursEnd,
    );

  const copy = resolvePushCopy(notification, {
    detailedPushAllowed: prefs.detailedPushAllowed,
    valuesHidden,
  });
  const payload = JSON.stringify({
    title: copy.title,
    body: copy.body,
    url: copy.url,
    tag: notification.dedupeKey,
  });

  let sent = 0;
  let failed = 0;
  let expired = 0;
  let skipped = 0;

  for (const device of devices) {
    // Check idempotency: never re-deliver same notification to same device
    const existingDelivery = await db.notificationDelivery.findUnique({
      where: {
        notificationId_subscriptionId: {
          notificationId: notification.id,
          subscriptionId: device.id,
        },
      },
      select: { id: true },
    });
    if (existingDelivery) {
      skipped += 1;
      continue;
    }

    if (quiet) {
      await db.notificationDelivery
        .create({
          data: {
            userId,
            notificationId: notification.id,
            subscriptionId: device.id,
            status: "skipped_quiet",
            attemptCount: 0,
          },
        })
        .catch(() => null);
      skipped += 1;
      continue;
    }

    // Re-validate endpoint before outbound call (defense-in-depth against SSRF)
    const validEndpoint = validatePushEndpoint(device.endpoint);
    if (!validEndpoint.ok) {
      await db.pushSubscriptionRecord.update({
        where: { userId_id: { userId, id: device.id } },
        data: { revokedAt: now, lastFailureCode: 400 },
      });
      expired += 1;
      continue;
    }

    let attempts = 0;
    let lastResult: PushTransportResult = {
      ok: false,
      statusCode: 500,
      expired: false,
      transient: false,
    };

    while (attempts < 2) {
      attempts += 1;
      lastResult = await transport(
        {
          endpoint: validEndpoint.normalized,
          keys: { p256dh: device.p256dh, auth: device.auth },
        },
        payload,
        vapid,
      );
      if (lastResult.ok || !lastResult.transient) break;
    }

    if (lastResult.ok) {
      sent += 1;
      await Promise.all([
        db.notificationDelivery
          .create({
            data: {
              userId,
              notificationId: notification.id,
              subscriptionId: device.id,
              status: "sent",
              httpStatus: lastResult.statusCode,
              attemptCount: attempts,
              deliveredAt: now,
            },
          })
          .catch(() => null),
        db.pushSubscriptionRecord.update({
          where: { userId_id: { userId, id: device.id } },
          data: {
            lastDeliveredAt: now,
            failureCount: 0,
            lastFailureCode: null,
          },
        }),
      ]);
    } else if (lastResult.expired) {
      expired += 1;
      await Promise.all([
        db.notificationDelivery
          .create({
            data: {
              userId,
              notificationId: notification.id,
              subscriptionId: device.id,
              status: "expired",
              httpStatus: lastResult.statusCode,
              attemptCount: attempts,
            },
          })
          .catch(() => null),
        db.pushSubscriptionRecord.update({
          where: { userId_id: { userId, id: device.id } },
          data: {
            revokedAt: now,
            lastFailureCode: lastResult.statusCode,
            failureCount: { increment: 1 },
          },
        }),
      ]);
    } else {
      failed += 1;
      await Promise.all([
        db.notificationDelivery
          .create({
            data: {
              userId,
              notificationId: notification.id,
              subscriptionId: device.id,
              status: "failed",
              httpStatus: lastResult.statusCode,
              attemptCount: attempts,
            },
          })
          .catch(() => null),
        db.pushSubscriptionRecord.update({
          where: { userId_id: { userId, id: device.id } },
          data: {
            lastFailureCode: lastResult.statusCode,
            failureCount: { increment: 1 },
          },
        }),
      ]);
    }
  }

  return { sent, failed, expired, skipped };
}
