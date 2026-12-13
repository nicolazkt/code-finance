import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getFinancialAccess } from "@/server/auth/access";
import { readAutomationPreferences } from "@/server/data/notifications.mts";
import {
  deliverNotificationPush,
  hashEndpoint,
  readVapidConfig,
} from "@/server/notifications/web-push.mts";
import { pushTestSchema } from "@/validation/always-on.mts";

export const dynamic = "force-dynamic";

const TEST_RATE_WINDOW_MS = 5 * 60 * 1000;
const TEST_RATE_LIMIT = 3;

export async function POST(request: Request) {
  const owner = await getFinancialAccess();
  if (!owner) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!readVapidConfig(process.env)) {
    return NextResponse.json(
      {
        error: "vapid-not-configured",
        message:
          "As chaves VAPID ainda não estão configuradas ou são inválidas no servidor.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Persistent rate limiting (survives serverless cold starts): max 3 test pushes / 5 min
  const now = new Date();
  const windowStart = new Date(now.getTime() - TEST_RATE_WINDOW_MS);
  const recentTests = await owner.db.appNotification.count({
    where: {
      userId: owner.id,
      entityRef: "push-test",
      createdAt: { gte: windowStart },
    },
  });
  if (recentTests >= TEST_RATE_LIMIT) {
    return NextResponse.json(
      {
        error: "rate-limited",
        message:
          "Limite de notificações de teste atingido (máximo de 3 a cada 5 minutos). Aguarde alguns instantes.",
      },
      {
        status: 429,
        headers: { "Cache-Control": "no-store", "Retry-After": "300" },
      },
    );
  }

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) rawBody = JSON.parse(text);
  } catch {
    return NextResponse.json(
      { error: "invalid-json" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = pushTestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid-target", message: "Dispositivo de destino inválido." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const targetSubscriptionId = parsed.data.subscriptionId;
  const targetEndpointHash = parsed.data.endpoint
    ? hashEndpoint(parsed.data.endpoint)
    : undefined;

  // Verify targeted device belongs to owner and is active before sending
  if (targetSubscriptionId || targetEndpointHash) {
    const matchedDevice = await owner.db.pushSubscriptionRecord.findFirst({
      where: {
        userId: owner.id,
        revokedAt: null,
        ...(targetSubscriptionId ? { id: targetSubscriptionId } : {}),
        ...(targetEndpointHash ? { endpointHash: targetEndpointHash } : {}),
      },
      select: { id: true },
    });
    if (!matchedDevice) {
      return NextResponse.json(
        {
          error: "device-not-found",
          message:
            "Este dispositivo não está registrado ou foi revogado. Ative o push neste aparelho primeiro.",
        },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  const [prefs, expPref] = await Promise.all([
    readAutomationPreferences(owner.db, owner.id),
    owner.db.experiencePreference.findUnique({
      where: { userId: owner.id },
      select: { hidden: true },
    }),
  ]);

  const testNotification = await owner.db.appNotification.create({
    data: {
      userId: owner.id,
      dedupeKey: `evt:test:${randomUUID()}`,
      category: "sync",
      severity: "info",
      title: "Notificação de teste do Nance",
      body: "Suas notificações push do Code Finance estão conectadas neste dispositivo.",
      privateTitle: "Teste de notificação do Code Finance",
      privateBody:
        "O canal de notificações deste dispositivo respondeu corretamente.",
      href: "/app/notificacoes",
      entityRef: "push-test",
    },
    select: {
      id: true,
      dedupeKey: true,
      title: true,
      body: true,
      privateTitle: true,
      privateBody: true,
      href: true,
    },
  });

  const delivery = await deliverNotificationPush(
    owner.db,
    owner.id,
    { ...testNotification, category: "sync", validityHours: 1 },
    { ...prefs, pushEnabled: true, notifySync: true },
    {
      valuesHidden: expPref?.hidden ?? false,
      now,
      ignoreQuietHours: true,
      targetSubscriptionId,
      targetEndpointHash,
    },
  );

  return NextResponse.json(
    {
      ok: delivery.sent > 0,
      targeted: Boolean(targetSubscriptionId || targetEndpointHash),
      ...delivery,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
