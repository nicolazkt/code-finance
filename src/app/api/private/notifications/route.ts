import { NextResponse } from "next/server";
import { getFinancialAccess } from "@/server/auth/access";
import {
  applyNotificationAction,
  countUnreadNotifications,
  listNotifications,
} from "@/server/data/notifications.mts";
import { notificationActionSchema } from "@/validation/always-on.mts";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const owner = await getFinancialAccess();
  if (!owner) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const url = new URL(request.url);
  const category = url.searchParams.get("categoria");
  const unreadOnly = url.searchParams.get("naoLidas") === "1";

  const pref = await owner.db.experiencePreference.findUnique({
    where: { userId: owner.id },
    select: { hidden: true },
  });
  const valuesHidden = pref?.hidden ?? false;

  const [items, unreadCount] = await Promise.all([
    listNotifications(owner.db, owner.id, {
      category,
      unreadOnly,
      valuesHidden,
    }),
    countUnreadNotifications(owner.db, owner.id),
  ]);

  return NextResponse.json(
    { items, unreadCount, hidden: valuesHidden },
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid-json" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = notificationActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid-input" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  await applyNotificationAction(owner.db, owner.id, parsed.data);
  const unreadCount = await countUnreadNotifications(owner.db, owner.id);
  return NextResponse.json(
    { ok: true, unreadCount },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
