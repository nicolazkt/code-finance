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
} from "@/server/data/nance-chat.mts";
import { readExperiencePreferences } from "../experience-preferences";
import { NanceChatClient } from "./nance-chat-client";

export const metadata: Metadata = { title: "Nance AI | Code Finance" };

export default async function NanceAiPage({
  searchParams,
}: {
  searchParams: Promise<{ conversa?: string }>;
}) {
  const { db, id } = await requireFinancialAccess();
  const params = await searchParams;
  const [{ hidden, healthTarget }, conversations, intel] = await Promise.all([
    readExperiencePreferences(id),
    listNanceConversations(db, id, 20),
    readExperienceIntelligence(db, id, { healthTarget: 3 }).catch(() => null),
  ]);

  // Respect owner's actual healthTarget if different from default
  const effectiveHealth =
    healthTarget !== 3
      ? await readExperienceIntelligence(db, id, { healthTarget }).catch(
          () => intel,
        )
      : intel;

  const initialConversation =
    params.conversa && /^[0-9a-f-]{36}$/i.test(params.conversa)
      ? await readNanceConversation(db, id, params.conversa)
      : null;

  const nanceState = resolveNanceState(
    effectiveHealth?.health.score ?? null,
    hidden,
  );
  const aiStatus = readNanceAiPublicStatus(process.env);

  return (
    <>
      <IntelligenceNav active="nance" nanceState={nanceState} />
      <PageHeading
        title="Nance AI"
        description="Converse sobre suas transações, orçamento, metas, assinaturas e simulações com base nos dados reais do Code Finance."
      />
      <NanceChatClient
        initialConversations={conversations}
        initialConversation={initialConversation}
        nanceState={nanceState}
        valuesHidden={hidden}
        aiStatus={aiStatus}
      />
    </>
  );
}
