import { NextResponse } from "next/server";
import { getFinancialAccess } from "@/server/auth/access";
import {
  deleteAllNanceConversations,
  deleteNanceConversation,
  listNanceConversations,
  readNanceConversation,
} from "@/server/data/nance-chat.mts";
import { nanceConversationDeleteSchema } from "@/validation/nance-ai.mts";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const owner = await getFinancialAccess();
  if (!owner) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const pref = await owner.db.experiencePreference.findUnique({
    where: { userId: owner.id },
    select: { hidden: true },
  });
  const valuesHidden = pref?.hidden ?? false;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const before = searchParams.get("before");

  if (id) {
    const conv = await readNanceConversation(owner.db, owner.id, id, {
      before,
      valuesHidden,
    });
    if (!conv) {
      return NextResponse.json(
        { error: "not-found" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { conversation: conv },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const conversations = await listNanceConversations(owner.db, owner.id, {
    valuesHidden,
  });
  return NextResponse.json(
    { conversations },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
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
    return NextResponse.json(
      { error: "invalid-json" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = nanceConversationDeleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid-input" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (parsed.data.deleteAll) {
    await deleteAllNanceConversations(owner.db, owner.id);
  } else {
    await deleteNanceConversation(
      owner.db,
      owner.id,
      parsed.data.conversationId,
    );
  }

  return NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
