import { createECDH, createHash, randomUUID } from "node:crypto";
import * as webpush from "web-push";
import {
  isCategoryEnabled,
  isWithinQuietHours,
  notificationValidityHours,
  resolvePushCopy,
  validatePushEndpoint,
  validatePushSubscriptionKeys,
  type NotificationCategory,
  type NotificationPreferencesInput,
} from "../../domain/finance/notifications.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";

export type VapidConfig = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

export type PushDeliveryStatus =
  | "pending"
  | "processing"
  | "sent"
  | "retryable_failure"
  | "failed"
  | "expired"
  | "suppressed";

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
  options?: { timeoutMs?: number },
) => Promise<PushTransportResult>;

const BASE64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/;
const MAX_ACTIVE_DEVICES_PER_USER = 10;
const MAX_DELIVERY_ATTEMPTS = 3;
const STALE_PROCESSING_MS = 5 * 60 * 1000;
const DEFAULT_TRANSPORT_TIMEOUT_MS = 10_000;

function decodeBase64Url(value: string): Buffer | null {
  const trimmed = value.trim();
  if (!trimmed || !BASE64URL_RE.test(trimmed)) return null;
  try {
    const normalized = trimmed.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const buf = Buffer.from(padded, "base64");
    return buf.length > 0 ? buf : null;
  } catch {
    return null;
  }
}

function isValidVapidSubject(subject: string): boolean {
  if (subject.startsWith("mailto:")) {
    const email = subject.slice("mailto:".length).trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  }
  if (subject.startsWith("https://")) {
    try {
      const parsed = new URL(subject);
      const host = parsed.hostname.toLowerCase();
      return (
        parsed.protocol === "https:" &&
        !parsed.username &&
        !parsed.password &&
        host !== "localhost" &&
        !host.endsWith(".localhost") &&
        !host.endsWith(".local") &&
        host.includes(".")
      );
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Reads and cryptographically validates server-only VAPID configuration:
 * - Standardized strictly on VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
 * - Verifies uncompressed P-256 public key (65 bytes, 0x04 prefix), 32-byte private key,
 *   and cryptographic correspondence via prime256v1 ECDH derivation.
 * - Never logs or exposes VAPID_PRIVATE_KEY.
 */
export function readVapidConfig(
  env: Record<string, string | undefined> = process.env,
): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  if (!isValidVapidSubject(subject)) return null;

  const pubBuf = decodeBase64Url(publicKey);
  const privBuf = decodeBase64Url(privateKey);
  if (!pubBuf || pubBuf.length !== 65 || pubBuf[0] !== 0x04) return null;
  if (!privBuf || privBuf.length !== 32) return null;

  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(privBuf);
    const derivedPub = ecdh.getPublicKey();
    if (!derivedPub.equals(pubBuf)) return null;
  } catch {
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

/**
 * Produces an opaque, privacy-safe notification tag so neither merchant names,
 * dates, nor entity IDs leak in the Web Push payload's `tag` field.
 */
export function opaqueNotificationTag(dedupeKey: string): string {
  return `cf-${createHash("sha256").update(dedupeKey).digest("hex").slice(0, 16)}`;
}

/**
 * Default W3C Web Push transport:
 * - Uses Node's https.request inside `web-push` which NEVER follows HTTP 3xx redirects.
 * - Enforces explicit socket timeout to avoid hanging serverless executions.
 */
const defaultWebPushTransport: PushTransport = async (
  subscription,
  payload,
  vapid,
  options,
) => {
  const timeout = Math.max(
    2_000,
    Math.min(
      DEFAULT_TRANSPORT_TIMEOUT_MS,
      options?.timeoutMs ?? DEFAULT_TRANSPORT_TIMEOUT_MS,
    ),
  );
  try {
    const res = await webpush.sendNotification(subscription, payload, {
      TTL: 3600,
      timeout,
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
        : 504;
    // 3xx redirects are never followed and treated as non-transient failure
    const expired = statusCode === 404 || statusCode === 410;
    const transient = statusCode === 429 || statusCode >= 500;
    return { ok: false, statusCode, expired, transient };
  }
};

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
  const keyCheck = validatePushSubscriptionKeys(input.keys);
  if (!keyCheck.ok) {
    throw new Error(`invalid-push-keys:${keyCheck.reason}`);
  }
  const endpointHash = hashEndpoint(check.normalized);

  return db.$transaction(async (tx) => {
    const [activeCount, existing] = await Promise.all([
      tx.pushSubscriptionRecord.count({
        where: { userId, revokedAt: null },
      }),
      tx.pushSubscriptionRecord.findUnique({
        where: { userId_endpointHash: { userId, endpointHash } },
        select: { id: true, revokedAt: true },
      }),
    ]);

    // Enforce device limit for BOTH new devices and reactivation of revoked devices
    const addsActiveDevice = !existing || existing.revokedAt !== null;
    if (addsActiveDevice && activeCount >= MAX_ACTIVE_DEVICES_PER_USER) {
      throw new Error("device-limit-reached");
    }

    return tx.pushSubscriptionRecord.upsert({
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
  });
}

export async function revokePushSubscription(
  db: PrismaClient,
  userId: string,
  target: { subscriptionId?: string; endpoint?: string },
) {
  const now = new Date();
  let revokedIds: string[] = [];
  if (target.subscriptionId) {
    const found = await db.pushSubscriptionRecord.findMany({
      where: { userId, id: target.subscriptionId, revokedAt: null },
      select: { id: true },
    });
    revokedIds = found.map((r) => r.id);
  } else if (target.endpoint) {
    const endpointHash = hashEndpoint(target.endpoint);
    const found = await db.pushSubscriptionRecord.findMany({
      where: { userId, endpointHash, revokedAt: null },
      select: { id: true },
    });
    revokedIds = found.map((r) => r.id);
  }
  if (revokedIds.length === 0) return { count: 0 };

  const [res] = await Promise.all([
    db.pushSubscriptionRecord.updateMany({
      where: { userId, id: { in: revokedIds }, revokedAt: null },
      data: { revokedAt: now },
    }),
    // Cancel any queued pending/retryable deliveries for the revoked device
    db.notificationDelivery.updateMany({
      where: {
        userId,
        subscriptionId: { in: revokedIds },
        status: { in: ["pending", "retryable_failure"] },
      },
      data: { status: "expired", nextRetryAt: null },
    }),
  ]);
  return res;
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

function nextBackoffDate(now: Date, attemptCount: number): Date {
  // Exponential backoff: 15 min after 1st failure, 60 min after 2nd failure
  const minutes = attemptCount <= 1 ? 15 : 60;
  return new Date(now.getTime() + minutes * 60_000);
}

/**
 * Idempotently enqueues `pending` NotificationDelivery rows for active devices
 * so notifications generated during quiet hours or beyond per-run caps are
 * preserved and can be recovered on the next available run within their validity window.
 */
export async function enqueueNotificationDeliveries(
  db: PrismaClient,
  userId: string,
  notification: {
    id: string;
    category: NotificationCategory;
    dedupeKey: string;
    validityHours?: number;
  },
  {
    now = new Date(),
    targetSubscriptionId,
    targetEndpointHash,
    initialStatus = "pending",
  }: {
    now?: Date;
    targetSubscriptionId?: string;
    targetEndpointHash?: string;
    initialStatus?: "pending" | "suppressed";
  } = {},
): Promise<number> {
  const devices = await db.pushSubscriptionRecord.findMany({
    where: {
      userId,
      revokedAt: null,
      ...(targetSubscriptionId ? { id: targetSubscriptionId } : {}),
      ...(targetEndpointHash ? { endpointHash: targetEndpointHash } : {}),
    },
    select: { id: true },
  });
  if (devices.length === 0) return 0;

  const validityHours =
    notification.validityHours ??
    notificationValidityHours(notification.category, notification.dedupeKey);
  const expiresAt = new Date(now.getTime() + validityHours * 3_600_000);

  const inserted = await db.notificationDelivery.createMany({
    data: devices.map((d) => ({
      userId,
      notificationId: notification.id,
      subscriptionId: d.id,
      status: initialStatus,
      attemptCount: 0,
      expiresAt,
      nextRetryAt: initialStatus === "pending" ? now : null,
    })),
    skipDuplicates: true,
  });
  return inserted.count;
}

async function claimAndSendSingleDelivery(
  db: PrismaClient,
  userId: string,
  row: {
    id: string;
    attemptCount: number;
    expiresAt: Date | null;
    subscription: {
      id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
      revokedAt: Date | null;
    };
  },
  payload: string,
  vapid: VapidConfig,
  {
    now,
    transport,
    deadlineMs,
  }: {
    now: Date;
    transport: PushTransport;
    deadlineMs?: number;
  },
): Promise<"sent" | "retryable_failure" | "failed" | "expired" | "skipped"> {
  if (row.subscription.revokedAt !== null) {
    await db.notificationDelivery.updateMany({
      where: {
        id: row.id,
        userId,
        status: { in: ["pending", "retryable_failure"] },
      },
      data: { status: "expired", nextRetryAt: null },
    });
    return "expired";
  }

  if (row.expiresAt && row.expiresAt <= now) {
    await db.notificationDelivery.updateMany({
      where: {
        id: row.id,
        userId,
        status: { in: ["pending", "retryable_failure"] },
      },
      data: { status: "expired", nextRetryAt: null },
    });
    return "expired";
  }

  if (deadlineMs !== undefined && performance.now() >= deadlineMs) {
    return "skipped";
  }

  const claimToken = randomUUID();
  const staleThreshold = new Date(now.getTime() - STALE_PROCESSING_MS);

  // Atomic conditional claim: guarantees concurrent workers NEVER send the same delivery twice
  const claimed = await db.notificationDelivery.updateMany({
    where: {
      id: row.id,
      userId,
      OR: [
        { status: "pending" },
        {
          status: "retryable_failure",
          attemptCount: { lt: MAX_DELIVERY_ATTEMPTS },
          OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
        },
        {
          status: "processing",
          claimedAt: { lte: staleThreshold },
        },
      ],
    },
    data: {
      status: "processing",
      claimToken,
      claimedAt: now,
    },
  });

  if (claimed.count === 0) {
    return "skipped";
  }

  // Re-validate endpoint & keys before outbound call (defense-in-depth against SSRF)
  const validEndpoint = validatePushEndpoint(row.subscription.endpoint);
  const validKeys = validatePushSubscriptionKeys({
    p256dh: row.subscription.p256dh,
    auth: row.subscription.auth,
  });
  if (!validEndpoint.ok || !validKeys.ok) {
    await Promise.all([
      db.notificationDelivery.updateMany({
        where: { id: row.id, userId, claimToken },
        data: {
          status: "expired",
          httpStatus: 400,
          claimToken: null,
          nextRetryAt: null,
        },
      }),
      db.pushSubscriptionRecord.update({
        where: { userId_id: { userId, id: row.subscription.id } },
        data: { revokedAt: now, lastFailureCode: 400 },
      }),
    ]);
    return "expired";
  }

  const remainingMs =
    deadlineMs !== undefined
      ? Math.max(2_000, Math.floor(deadlineMs - performance.now()))
      : DEFAULT_TRANSPORT_TIMEOUT_MS;

  const result = await transport(
    {
      endpoint: validEndpoint.normalized,
      keys: {
        p256dh: row.subscription.p256dh,
        auth: row.subscription.auth,
      },
    },
    payload,
    vapid,
    { timeoutMs: Math.min(DEFAULT_TRANSPORT_TIMEOUT_MS, remainingMs) },
  );

  const nextAttempts = row.attemptCount + 1;

  if (result.ok) {
    await Promise.all([
      db.notificationDelivery.updateMany({
        where: { id: row.id, userId, claimToken },
        data: {
          status: "sent",
          httpStatus: result.statusCode,
          attemptCount: nextAttempts,
          deliveredAt: now,
          nextRetryAt: null,
          claimToken: null,
        },
      }),
      db.pushSubscriptionRecord.update({
        where: { userId_id: { userId, id: row.subscription.id } },
        data: {
          lastDeliveredAt: now,
          failureCount: 0,
          lastFailureCode: null,
        },
      }),
    ]);
    return "sent";
  }

  if (result.expired) {
    await Promise.all([
      db.notificationDelivery.updateMany({
        where: { id: row.id, userId, claimToken },
        data: {
          status: "expired",
          httpStatus: result.statusCode,
          attemptCount: nextAttempts,
          nextRetryAt: null,
          claimToken: null,
        },
      }),
      db.pushSubscriptionRecord.update({
        where: { userId_id: { userId, id: row.subscription.id } },
        data: {
          revokedAt: now,
          lastFailureCode: result.statusCode,
          failureCount: { increment: 1 },
        },
      }),
    ]);
    return "expired";
  }

  const canRetry = result.transient && nextAttempts < MAX_DELIVERY_ATTEMPTS;
  await Promise.all([
    db.notificationDelivery.updateMany({
      where: { id: row.id, userId, claimToken },
      data: {
        status: canRetry ? "retryable_failure" : "failed",
        httpStatus: result.statusCode,
        attemptCount: nextAttempts,
        nextRetryAt: canRetry ? nextBackoffDate(now, nextAttempts) : null,
        claimToken: null,
      },
    }),
    db.pushSubscriptionRecord.update({
      where: { userId_id: { userId, id: row.subscription.id } },
      data: {
        lastFailureCode: result.statusCode,
        failureCount: { increment: 1 },
      },
    }),
  ]);
  return canRetry ? "retryable_failure" : "failed";
}

/**
 * Atomically enqueues, claims, and delivers a persisted AppNotification across
 * active devices (or one targeted device for user-initiated push tests).
 * - Best-effort / at-least-once semantics via atomic delivery claim (W3C Web Push
 *   does not guarantee network-level exactly-once).
 * - Leaves deliveries as `pending` during quiet hours so the next run can recover
 *   them while still within their validity window.
 * - Uses an opaque hashed `tag` so private context never leaks in the payload.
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
    validityHours?: number;
  },
  prefs: NotificationPreferencesInput,
  {
    valuesHidden,
    now = new Date(),
    env = process.env,
    transport = defaultWebPushTransport,
    ignoreQuietHours = false,
    targetSubscriptionId,
    targetEndpointHash,
    deadlineMs,
  }: {
    valuesHidden: boolean;
    now?: Date;
    env?: Record<string, string | undefined>;
    transport?: PushTransport;
    ignoreQuietHours?: boolean;
    targetSubscriptionId?: string;
    targetEndpointHash?: string;
    deadlineMs?: number;
  },
): Promise<{
  sent: number;
  failed: number;
  expired: number;
  skipped: number;
  deferred: number;
}> {
  const isSyncSuccess = notification.dedupeKey.startsWith("evt:sync:success:");
  if (
    !prefs.pushEnabled ||
    !isCategoryEnabled(prefs, notification.category, isSyncSuccess)
  ) {
    return { sent: 0, failed: 0, expired: 0, skipped: 1, deferred: 0 };
  }

  const vapid = readVapidConfig(env);
  if (!vapid) {
    return { sent: 0, failed: 0, expired: 0, skipped: 1, deferred: 0 };
  }

  await enqueueNotificationDeliveries(db, userId, notification, {
    now,
    targetSubscriptionId,
    targetEndpointHash,
    initialStatus: "pending",
  });

  const quiet =
    !ignoreQuietHours &&
    isWithinQuietHours(
      now,
      prefs.quietHoursEnabled,
      prefs.quietHoursStart,
      prefs.quietHoursEnd,
    );

  const queuedRows = await db.notificationDelivery.findMany({
    where: {
      userId,
      notificationId: notification.id,
      ...(targetSubscriptionId ? { subscriptionId: targetSubscriptionId } : {}),
      ...(targetEndpointHash
        ? { subscription: { endpointHash: targetEndpointHash } }
        : {}),
    },
    select: {
      id: true,
      status: true,
      attemptCount: true,
      expiresAt: true,
      subscription: {
        select: {
          id: true,
          endpoint: true,
          p256dh: true,
          auth: true,
          revokedAt: true,
        },
      },
    },
  });

  if (queuedRows.length === 0) {
    return { sent: 0, failed: 0, expired: 0, skipped: 0, deferred: 0 };
  }

  if (quiet) {
    // Keep rows as `pending` so the next available run outside quiet hours recovers them
    const pendingCount = queuedRows.filter(
      (r) => r.status === "pending",
    ).length;
    return {
      sent: 0,
      failed: 0,
      expired: 0,
      skipped: queuedRows.length - pendingCount,
      deferred: pendingCount,
    };
  }

  const copy = resolvePushCopy(notification, {
    detailedPushAllowed: prefs.detailedPushAllowed,
    valuesHidden,
  });
  const payload = JSON.stringify({
    title: copy.title,
    body: copy.body,
    url: copy.url,
    tag: opaqueNotificationTag(notification.dedupeKey),
  });

  let sent = 0;
  let failed = 0;
  let expired = 0;
  let skipped = 0;
  let deferred = 0;

  for (const row of queuedRows) {
    if (deadlineMs !== undefined && performance.now() >= deadlineMs) {
      deferred += 1;
      continue;
    }
    const outcome = await claimAndSendSingleDelivery(
      db,
      userId,
      row,
      payload,
      vapid,
      { now, transport, deadlineMs },
    );
    if (outcome === "sent") sent += 1;
    else if (outcome === "expired") expired += 1;
    else if (outcome === "failed" || outcome === "retryable_failure")
      failed += 1;
    else skipped += 1;
  }

  return { sent, failed, expired, skipped, deferred };
}

/**
 * Recovers previously deferred (`pending` during quiet hours or cap overflow)
 * and `retryable_failure` deliveries that are still within their validity window.
 * Marks expired or user-disabled deliveries cleanly without sending stale alerts.
 */
export async function recoverPendingPushDeliveries(
  db: PrismaClient,
  userId: string,
  prefs: NotificationPreferencesInput,
  {
    valuesHidden,
    now = new Date(),
    env = process.env,
    transport = defaultWebPushTransport,
    maxNotifications = 3,
    deadlineMs,
  }: {
    valuesHidden: boolean;
    now?: Date;
    env?: Record<string, string | undefined>;
    transport?: PushTransport;
    maxNotifications?: number;
    deadlineMs?: number;
  },
): Promise<{
  sent: number;
  failed: number;
  expired: number;
  suppressed: number;
}> {
  // First mark expired rows cleanly regardless of quiet hours
  const expiredRes = await db.notificationDelivery.updateMany({
    where: {
      userId,
      status: { in: ["pending", "retryable_failure"] },
      expiresAt: { lte: now },
    },
    data: { status: "expired", nextRetryAt: null },
  });

  if (!prefs.pushEnabled) {
    const sup = await db.notificationDelivery.updateMany({
      where: {
        userId,
        status: { in: ["pending", "retryable_failure"] },
      },
      data: { status: "suppressed", nextRetryAt: null },
    });
    return {
      sent: 0,
      failed: 0,
      expired: expiredRes.count,
      suppressed: sup.count,
    };
  }

  const vapid = readVapidConfig(env);
  if (!vapid) {
    return { sent: 0, failed: 0, expired: expiredRes.count, suppressed: 0 };
  }

  if (
    isWithinQuietHours(
      now,
      prefs.quietHoursEnabled,
      prefs.quietHoursStart,
      prefs.quietHoursEnd,
    )
  ) {
    return { sent: 0, failed: 0, expired: expiredRes.count, suppressed: 0 };
  }

  const staleThreshold = new Date(now.getTime() - STALE_PROCESSING_MS);
  const candidates = await db.notificationDelivery.findMany({
    where: {
      userId,
      OR: [
        { status: "pending" },
        {
          status: "retryable_failure",
          attemptCount: { lt: MAX_DELIVERY_ATTEMPTS },
          OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
        },
        {
          status: "processing",
          claimedAt: { lte: staleThreshold },
        },
      ],
      AND: [
        {
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: Math.max(1, maxNotifications) * MAX_ACTIVE_DEVICES_PER_USER,
    select: {
      id: true,
      notificationId: true,
      attemptCount: true,
      expiresAt: true,
      notification: {
        select: {
          id: true,
          category: true,
          dedupeKey: true,
          title: true,
          body: true,
          privateTitle: true,
          privateBody: true,
          href: true,
          archivedAt: true,
          readAt: true,
        },
      },
      subscription: {
        select: {
          id: true,
          endpoint: true,
          p256dh: true,
          auth: true,
          revokedAt: true,
        },
      },
    },
  });

  let sent = 0;
  let failed = 0;
  let expired = expiredRes.count;
  let suppressed = 0;
  const processedNotifications = new Set<string>();

  for (const row of candidates) {
    if (deadlineMs !== undefined && performance.now() >= deadlineMs) break;

    const notif = row.notification;
    const isSyncSuccess = notif.dedupeKey.startsWith("evt:sync:success:");
    // Suppress if already read/archived in app OR category disabled
    if (
      notif.archivedAt !== null ||
      notif.readAt !== null ||
      !isCategoryEnabled(
        prefs,
        notif.category as NotificationCategory,
        isSyncSuccess,
      )
    ) {
      await db.notificationDelivery.updateMany({
        where: {
          id: row.id,
          userId,
          status: { in: ["pending", "retryable_failure"] },
        },
        data: { status: "suppressed", nextRetryAt: null },
      });
      suppressed += 1;
      continue;
    }

    if (
      !processedNotifications.has(row.notificationId) &&
      processedNotifications.size >= maxNotifications
    ) {
      // Leave remaining rows as `pending` for the next run
      continue;
    }
    processedNotifications.add(row.notificationId);

    const copy = resolvePushCopy(notif, {
      detailedPushAllowed: prefs.detailedPushAllowed,
      valuesHidden,
    });
    const payload = JSON.stringify({
      title: copy.title,
      body: copy.body,
      url: copy.url,
      tag: opaqueNotificationTag(notif.dedupeKey),
    });

    const outcome = await claimAndSendSingleDelivery(
      db,
      userId,
      row,
      payload,
      vapid,
      { now, transport, deadlineMs },
    );
    if (outcome === "sent") sent += 1;
    else if (outcome === "expired") expired += 1;
    else if (outcome === "failed" || outcome === "retryable_failure")
      failed += 1;
  }

  return { sent, failed, expired, suppressed };
}
