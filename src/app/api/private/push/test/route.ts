import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getFinancialAccess } from "@/server/auth/access";
import { readAutomationPreferences } from "@/server/data/notifications.mts";
import {
  deliverNotificationPush,
  readVapidConfig,
} from "@/server/notifications/web-push.mts";

export const dynamic = "force-dynamic";

export async function POST() {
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
          "As chaves VAPID ainda não estão configuradas nas variáveis do servidor.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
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
    { ...testNotification, category: "sync" },
    { ...prefs, pushEnabled: true, notifySync: true },
    {
      valuesHidden: expPref?.hidden ?? false,
      ignoreQuietHours: true,
    },
  );

  return NextResponse.json(
    { ok: delivery.sent > 0, ...delivery },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
