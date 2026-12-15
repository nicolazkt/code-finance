import type { Metadata } from "next";
import { IntelligenceNav } from "@/components/workspace/intelligence-nav";
import { resolveNanceState } from "@/components/workspace/nance";
import { PageHeading } from "@/components/workspace/page-parts";
import { requireFinancialAccess } from "@/server/auth/access";
import { readNanceAiPublicStatus } from "@/server/ai/nance-provider.mts";
import { readExperienceIntelligence } from "@/server/data/experience-analytics.mts";
import {
  listNanceConversations,
  readNanceConversation,
  readNancePreferencesAndUsage,
} from "@/server/data/nance-chat.mts";
import { readExperiencePreferences } from "../experience-preferences";
import { NanceChatClient } from "./nance-chat-client";

export const metadata: Metadata = { title: "Nance AI | Code Finance" };

export default async function NanceAiPage({
  searchParams,
}: {
  searchParams: Promise<{ conversa?: string; prompt?: string }>;
}) {
  const { db, id, settings } = await requireFinancialAccess();
  const params = await searchParams;
  const { hidden, healthTarget } = await readExperiencePreferences(id);
  const initialPrompt =
    typeof params.prompt === "string" ? params.prompt.trim().slice(0, 600) : "";

  const [conversations, intel, initialConversation, nancePrefs] =
    await Promise.all([
      listNanceConversations(db, id, { limit: 20, valuesHidden: hidden }),
      readExperienceIntelligence(db, id, { healthTarget }).catch(() => null),
      params.conversa && /^[0-9a-f-]{36}$/i.test(params.conversa)
        ? readNanceConversation(db, id, params.conversa, {
            valuesHidden: hidden,
          })
        : Promise.resolve(null),
      readNancePreferencesAndUsage(db, id),
    ]);

  const nanceState = resolveNanceState(intel?.health.score ?? null, hidden);
  const aiStatus = readNanceAiPublicStatus(process.env, settings.environment);

  return (
    <>
      <IntelligenceNav active="nance" nanceState={nanceState} />
      <PageHeading
        title="Nance AI"
        description="Converse sobre suas transações, orçamento, metas, assinaturas e simulações com base nos dados autorizados do Code Finance."
      />
      <NanceChatClient
        initialConversations={conversations}
        initialConversation={initialConversation}
        initialPrompt={initialPrompt}
        nanceState={nanceState}
        valuesHidden={hidden}
        initialConsentGranted={nancePrefs.consentGranted}
        aiStatus={aiStatus}
      />
    </>
  );
}
