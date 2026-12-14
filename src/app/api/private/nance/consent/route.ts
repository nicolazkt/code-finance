import { NextResponse } from "next/server";
import { getFinancialAccess } from "@/server/auth/access";
import { readNanceAiPublicStatus } from "@/server/ai/nance-provider.mts";
import { updateNanceExternalConsent } from "@/server/data/nance-chat.mts";
import { nanceConsentSchema } from "@/validation/nance-ai.mts";

export const dynamic = "force-dynamic";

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

  const parsed = nanceConsentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid-input" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const status = readNanceAiPublicStatus(
    process.env,
    owner.settings.environment,
  );
  const updated = await updateNanceExternalConsent(
    owner.db,
    owner.id,
    parsed.data.consent,
    status.provider,
  );

  return NextResponse.json(
    {
      consentGranted: updated.externalAiConsent,
      consentAt: updated.externalAiConsentAt?.toISOString() ?? null,
      consentProvider: updated.externalAiConsentProvider ?? null,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
