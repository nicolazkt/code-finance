import { NextResponse } from "next/server";
import { getFinancialAccess } from "@/server/auth/access";
import {
  readPublicVapidKey,
  registerPushSubscription,
  revokePushSubscription,
} from "@/server/notifications/web-push.mts";
import {
  pushSubscribeSchema,
  pushUnsubscribeSchema,
} from "@/validation/always-on.mts";

export const dynamic = "force-dynamic";

function summarizeUserAgent(ua: string | null): string {
  if (!ua) return "Navegador";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS / Safari";
  if (/Android/i.test(ua)) return "Android";
  if (/Edg\//i.test(ua)) return "Edge";
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/Chrome\//i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua)) return "Safari";
  return "Navegador";
}

export async function GET() {
  const owner = await getFinancialAccess();
  if (!owner) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const publicKey = readPublicVapidKey(process.env);
  return NextResponse.json(
    { configured: Boolean(publicKey), publicKey },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const owner = await getFinancialAccess();
  if (!owner) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!readPublicVapidKey(process.env)) {
    return NextResponse.json(
      {
        error: "vapid-not-configured",
        message: "Chaves VAPID não estão configuradas neste servidor.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid-json" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = pushSubscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "invalid-subscription",
        message:
          parsed.error.issues[0]?.message ?? "Subscription Web Push inválida.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const saved = await registerPushSubscription(owner.db, owner.id, {
      endpoint: parsed.data.endpoint,
      keys: parsed.data.keys,
      deviceLabel: parsed.data.deviceLabel,
      userAgentSummary: summarizeUserAgent(request.headers.get("user-agent")),
    });
    return NextResponse.json(
      { ok: true, id: saved.id, deviceLabel: saved.deviceLabel },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const code = err instanceof Error ? err.message : "push-register-failed";
    const status = code === "device-limit-reached" ? 429 : 400;
    return NextResponse.json(
      { error: code },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function DELETE(request: Request) {
  const owner = await getFinancialAccess();
  if (!owner) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const parsed = pushUnsubscribeSchema.safeParse(body);
  if (
    !parsed.success ||
    (!parsed.data.subscriptionId && !parsed.data.endpoint)
  ) {
    return NextResponse.json(
      { error: "invalid-input" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  await revokePushSubscription(owner.db, owner.id, parsed.data);
  return NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
