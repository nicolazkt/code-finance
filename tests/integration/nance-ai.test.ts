import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  NanceProviderError,
  type ChatCompletionMessage,
  type NanceLlmClient,
} from "../../src/server/ai/nance-provider.mts";
import {
  createNanceTurnCache,
  executeNanceTool,
} from "../../src/server/ai/nance-tools.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import {
  acquireNanceGenerationSlot,
  deleteAllNanceConversations,
  deleteNanceConversation,
  listNanceConversations,
  readNanceConversation,
  readNancePreferencesAndUsage,
  reconcileNanceProviderBudget,
  recordNanceProviderCall,
  releaseNanceGenerationSlot,
  reserveNanceProviderBudget,
  runNanceTurn,
  updateNanceExternalConsent,
  type NanceStreamEvent,
} from "../../src/server/data/nance-chat.mts";

const testDbUrl = process.env.CODEFINANCE_TEST_DATABASE_URL;

describe.skipIf(!testDbUrl)(
  "Fase 10 — Integração Nance AI (hardening: cota atômica, privacidade, paginação, cache de turno e guarda pessoal)",
  () => {
    const db = createDatabase(testDbUrl!);
    let ownerId = "";
    let otherUserId = "";
    const now = new Date("2026-12-13T15:00:00Z");

    beforeAll(async () => {
      await db.databaseProfile.upsert({
        where: { id: 1 },
        create: { id: 1, environment: "TEST" },
        update: { environment: "TEST" },
      });
      const owner = await db.user.upsert({
        where: { handle: "phase10-nance-owner" },
        create: {
          handle: "phase10-nance-owner",
          authEmail: "owner@nanceai.invalid",
        },
        update: {},
        select: { id: true },
      });
      const other = await db.user.upsert({
        where: { handle: "phase10-other-owner" },
        create: {
          handle: "phase10-other-owner",
          authEmail: "other@nanceai.invalid",
        },
        update: {},
        select: { id: true },
      });
      ownerId = owner.id;
      otherUserId = other.id;

      await db.nanceUsageQuota.deleteMany({
        where: { userId: { in: [ownerId, otherUserId] } },
      });

      const conn = await db.bankConnection.upsert({
        where: {
          userId_source_externalId: {
            userId: ownerId,
            source: "FIXTURE",
            externalId: "phase10-conn-1",
          },
        },
        create: {
          userId: ownerId,
          source: "FIXTURE",
          externalId: "phase10-conn-1",
          institution: "Banco Aurora · Nance",
          availability: "AVAILABLE",
          lastSuccessfulSyncAt: now,
          institutionUpdatedAt: now,
        },
        update: { availability: "AVAILABLE", lastSuccessfulSyncAt: now },
        select: { id: true },
      });

      await db.account.upsert({
        where: {
          userId_connectionId_externalId: {
            userId: ownerId,
            connectionId: conn.id,
            externalId: "phase10-acc-1",
          },
        },
        create: {
          userId: ownerId,
          connectionId: conn.id,
          externalId: "phase10-acc-1",
          type: "BANK",
          currency: "BRL",
          balance: "8420.50",
          availability: "AVAILABLE",
          balanceInvestmentTreatment: "EXCLUDES",
        },
        update: { balance: "8420.50", availability: "AVAILABLE" },
      });
    });

    afterAll(async () => {
      await db.nanceMessage.deleteMany({
        where: { userId: { in: [ownerId, otherUserId] } },
      });
      await db.nanceConversation.deleteMany({
        where: { userId: { in: [ownerId, otherUserId] } },
      });
      await db.nanceUsageQuota.deleteMany({
        where: { userId: { in: [ownerId, otherUserId] } },
      });
      await db.$disconnect();
    });

    it("executa tool calling real, evita chamada final redundante quando resposta já está pronta e isola usuários", async () => {
      const capturedToolPayloads: string[] = [];
      let round = 0;
      let streamCalled = false;

      const mockClient: NanceLlmClient = {
        async completeWithTools({ messages }) {
          round += 1;
          if (round === 1) {
            return {
              content: "",
              toolCalls: [
                {
                  id: "call_wealth",
                  name: "get_accounts_and_wealth",
                  argumentsJson: "{}",
                },
              ],
            };
          }
          for (const m of messages) {
            if (m.role === "tool") capturedToolPayloads.push(m.content);
          }
          return {
            content:
              "Dado observado: você possui saldo disponível nas contas conectadas.",
            toolCalls: [],
          };
        },
        async streamFinalAnswer() {
          streamCalled = true;
          return "Não deveria ser chamado";
        },
      };

      const events: NanceStreamEvent[] = [];
      const turn = await runNanceTurn({
        db,
        userId: ownerId,
        userMessage: "Qual o resumo das minhas contas?",
        valuesHidden: false,
        healthTarget: 3,
        now,
        clientOverride: mockClient,
        onEvent: (e) => events.push(e),
      });

      expect(streamCalled).toBe(false);
      expect(turn.providerCalls).toBe(2);
      expect(turn.interrupted).toBe(false);
      expect(turn.toolsUsed).toContain("get_accounts_and_wealth");
      expect(turn.moduleLinks.some((l) => l.href === "/app/contas")).toBe(true);
      expect(capturedToolPayloads.join(" ")).toContain("8420.50");
      expect(events.some((e) => e.type === "tool")).toBe(true);
      expect(events.some((e) => e.type === "delta")).toBe(true);
      expect(events.some((e) => e.type === "done")).toBe(true);

      // Persistência + isolamento rigoroso por proprietário
      const ownerConvs = await listNanceConversations(db, ownerId);
      expect(ownerConvs.some((c) => c.id === turn.conversationId)).toBe(true);
      const loaded = await readNanceConversation(
        db,
        ownerId,
        turn.conversationId,
      );
      expect(loaded?.messages).toHaveLength(2);

      // Outro usuário NÃO pode ler nem excluir a conversa do titular!
      const foreignRead = await readNanceConversation(
        db,
        otherUserId,
        turn.conversationId,
      );
      expect(foreignRead).toBeNull();
      const foreignDelete = await deleteNanceConversation(
        db,
        otherUserId,
        turn.conversationId,
      );
      expect(foreignDelete.count).toBe(0);
    });

    it("redige valores em ferramentas, títulos, histórico carregado e contexto enviado ao LLM quando valuesHidden está ativo", async () => {
      // Primeiro cria uma conversa com valor monetário visível no histórico
      const seededConv = await db.nanceConversation.create({
        data: {
          userId: ownerId,
          title: "Compra de R$ 4.500,00 no cartão",
        },
        select: { id: true },
      });
      await db.nanceMessage.create({
        data: {
          userId: ownerId,
          conversationId: seededConv.id,
          role: "assistant",
          content: "Seu saldo anterior era R$ 8.420,50.",
          createdAt: new Date(now.getTime() - 60_000),
        },
      });

      // Leitura com valuesHidden=true redige título e mensagens
      const hiddenList = await listNanceConversations(db, ownerId, {
        valuesHidden: true,
      });
      const listed = hiddenList.find((c) => c.id === seededConv.id);
      expect(listed?.title).toContain("[valor oculto]");
      expect(listed?.title).not.toContain("4.500");

      const hiddenConv = await readNanceConversation(
        db,
        ownerId,
        seededConv.id,
        { valuesHidden: true },
      );
      expect(hiddenConv?.title).not.toContain("4.500");
      expect(hiddenConv?.messages[0]?.content).toContain("[valor oculto]");
      expect(hiddenConv?.messages[0]?.content).not.toContain("8.420");

      // Novo turno na mesma conversa com valuesHidden=true também redige o histórico enviado ao LLM
      // e faz buffering seguro do streaming para não vazar valores divididos entre chunks!
      const seenAllMessages: ChatCompletionMessage[] = [];
      const emittedDeltas: string[] = [];
      let round = 0;
      const privacyClient: NanceLlmClient = {
        async completeWithTools({ messages }) {
          round += 1;
          if (round === 1) {
            seenAllMessages.push(...messages);
            return {
              content: "",
              toolCalls: [
                {
                  id: "call_priv",
                  name: "get_accounts_and_wealth",
                  argumentsJson: "{}",
                },
              ],
            };
          }
          seenAllMessages.push(...messages.filter((m) => m.role === "tool"));
          return {
            content: "",
            toolCalls: [],
          };
        },
        async streamFinalAnswer({ onDelta }) {
          // Simula valor monetário quebrado em múltiplos chunks ("R$ 8." + "420,50")
          const parts = ["Seu saldo observado é R$ 8.", "420,50 no momento."];
          for (const p of parts) onDelta(p);
          return parts.join("");
        },
      };

      const privacyTurn = await runNanceTurn({
        db,
        userId: ownerId,
        conversationId: seededConv.id,
        userMessage: "Quanto tenho em conta?",
        valuesHidden: true,
        healthTarget: 3,
        now,
        clientOverride: privacyClient,
        onEvent: (e) => {
          if (e.type === "delta") emittedDeltas.push(e.text);
        },
      });

      const rawSentToLlm = JSON.stringify(seenAllMessages);
      expect(rawSentToLlm).toContain("[valor oculto]");
      expect(rawSentToLlm).not.toContain("8420");
      expect(rawSentToLlm).not.toContain("8.420");

      // Nenhum fragmento com dígitos vazados chegou ao cliente durante o streaming!
      expect(emittedDeltas).toHaveLength(1);
      expect(emittedDeltas[0]).toBe(
        "Seu saldo observado é [valor oculto] no momento.",
      );
      expect(privacyTurn.assistantContent).toBe(
        "Seu saldo observado é [valor oculto] no momento.",
      );
    });

    it("aplica cota atômica (NanceUsageQuota) não burlável por exclusão, trava de concorrência e orçamento diário", async () => {
      await db.nanceUsageQuota.deleteMany({ where: { userId: otherUserId } });

      // 1. Trava de concorrência: 1º slot bloqueia o 2º simultâneo até ser liberado
      const slot1 = await acquireNanceGenerationSlot(db, otherUserId, now, {
        maxWindowMessages: 2,
        dailyCallBudget: 5,
      });
      expect(slot1.ok).toBe(true);
      if (!slot1.ok) throw new Error("expected slot1 ok");

      const concurrent = await acquireNanceGenerationSlot(
        db,
        otherUserId,
        now,
        { maxWindowMessages: 2, dailyCallBudget: 5 },
      );
      expect(concurrent.ok).toBe(false);
      if (!concurrent.ok) expect(concurrent.reason).toBe("concurrent");

      await releaseNanceGenerationSlot(db, otherUserId, slot1.lockId);

      // 2. Segunda mensagem dentro da janela passa; 3ª é bloqueada MESMO após deleteAllNanceConversations!
      const slot2 = await acquireNanceGenerationSlot(db, otherUserId, now, {
        maxWindowMessages: 2,
        dailyCallBudget: 5,
      });
      expect(slot2.ok).toBe(true);
      if (slot2.ok) {
        await releaseNanceGenerationSlot(db, otherUserId, slot2.lockId);
      }

      await deleteAllNanceConversations(db, otherUserId);

      const blocked = await acquireNanceGenerationSlot(db, otherUserId, now, {
        maxWindowMessages: 2,
        dailyCallBudget: 5,
      });
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) {
        expect(blocked.reason).toBe("rate_limited");
        expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
      }

      // 3. Orçamento diário de chamadas ao provedor
      const laterWindow = new Date(now.getTime() + 20 * 60 * 1000);
      await recordNanceProviderCall(db, otherUserId, "2026-12-13");
      await recordNanceProviderCall(db, otherUserId, "2026-12-13");
      const budgetHit = await acquireNanceGenerationSlot(
        db,
        otherUserId,
        laterWindow,
        { maxWindowMessages: 20, dailyCallBudget: 2 },
      );
      expect(budgetHit.ok).toBe(false);
      if (!budgetHit.ok) expect(budgetHit.reason).toBe("daily_budget");
    });

    it("pagina conversas longas trazendo as mensagens mais recentes primeiro e carregando anteriores por cursor", async () => {
      const conv = await db.nanceConversation.create({
        data: { userId: ownerId, title: "Conversa longa" },
        select: { id: true },
      });
      await db.nanceMessage.createMany({
        data: Array.from({ length: 15 }, (_, i) => ({
          userId: ownerId,
          conversationId: conv.id,
          role: i % 2 === 0 ? "user" : "assistant",
          content: `Mensagem #${i + 1}`,
          createdAt: new Date(now.getTime() + i * 1000),
        })),
      });

      const page1 = await readNanceConversation(db, ownerId, conv.id, {
        limit: 10,
      });
      expect(page1?.messages).toHaveLength(10);
      expect(page1?.messages[0]?.content).toBe("Mensagem #6");
      expect(page1?.messages[9]?.content).toBe("Mensagem #15");
      expect(page1?.hasMore).toBe(true);
      expect(page1?.nextBefore).not.toBeNull();

      const page2 = await readNanceConversation(db, ownerId, conv.id, {
        limit: 10,
        before: page1?.nextBefore,
      });
      expect(page2?.messages).toHaveLength(5);
      expect(page2?.messages[0]?.content).toBe("Mensagem #1");
      expect(page2?.messages[4]?.content).toBe("Mensagem #5");
      expect(page2?.hasMore).toBe(false);
    });

    it("trata cancelamento (AbortSignal), bloqueia NVIDIA no ambiente personal e memoiza ferramentas no turno", async () => {
      // 1. Guarda server-side: modelo Groq não listado e NVIDIA bloqueados em dbEnvironment === "personal"
      await expect(
        runNanceTurn({
          db,
          userId: ownerId,
          userMessage: "Teste pessoal Groq modelo não autorizado",
          valuesHidden: false,
          healthTarget: 3,
          dbEnvironment: "personal",
          env: {
            GROQ_API_KEY: "gsk_synthetic_test_key_123456",
            NANCE_AI_MODEL: "llama-3.3-70b-versatile",
          },
          now,
          onEvent: () => {},
        }),
      ).rejects.toMatchObject({
        code: "provider_restricted",
        statusCode: 403,
      } satisfies Partial<NanceProviderError>);

      await expect(
        runNanceTurn({
          db,
          userId: ownerId,
          userMessage: "Teste pessoal NVIDIA",
          valuesHidden: false,
          healthTarget: 3,
          dbEnvironment: "personal",
          env: {
            NANCE_AI_PROVIDER: "nvidia",
            NVIDIA_API_KEY: "nvapi-synthetic-test-key-123456",
          },
          now,
          onEvent: () => {},
        }),
      ).rejects.toMatchObject({
        code: "provider_restricted",
        statusCode: 403,
      } satisfies Partial<NanceProviderError>);

      // 2. AbortSignal interrompe de forma transparente
      const ac = new AbortController();
      ac.abort();
      const events: NanceStreamEvent[] = [];
      const interrupted = await runNanceTurn({
        db,
        userId: ownerId,
        userMessage: "Pergunta cancelada",
        valuesHidden: false,
        healthTarget: 3,
        now,
        signal: ac.signal,
        clientOverride: {
          async completeWithTools() {
            return { content: "nunca", toolCalls: [] };
          },
          async streamFinalAnswer() {
            return "";
          },
        },
        onEvent: (e) => events.push(e),
      });
      expect(interrupted.interrupted).toBe(true);
      expect(events.some((e) => e.type === "interrupted")).toBe(true);

      // 3. Validação estrita de argumentos + memoização por turno (NanceTurnCache)
      const cache = createNanceTurnCache();
      const badArgs = await executeNanceTool(
        "get_period_summary",
        { period: "invalid_period" },
        {
          db,
          userId: ownerId,
          valuesHidden: false,
          healthTarget: 3,
          now,
          cache,
        },
      );
      expect(badArgs.ok).toBe(false);

      const first = await executeNanceTool(
        "get_accounts_and_wealth",
        {},
        {
          db,
          userId: ownerId,
          valuesHidden: false,
          healthTarget: 3,
          now,
          cache,
        },
      );
      const second = await executeNanceTool(
        "get_accounts_and_wealth",
        {},
        {
          db,
          userId: ownerId,
          valuesHidden: false,
          healthTarget: 3,
          now,
          cache,
        },
      );
      expect(first.ok).toBe(true);
      expect(second).toBe(first); // Exatamente a mesma referência do cache do turno!
    });

    it("persiste consentimento externo independente e aplica reserva/reconciliação atômica de tokens e limites por minuto", async () => {
      await db.nanceUsageQuota.deleteMany({ where: { userId: otherUserId } });

      // 1. Consentimento começa desativado e pode ser ativado/revogado explicitamente
      const initialPrefs = await readNancePreferencesAndUsage(
        db,
        otherUserId,
        now,
      );
      expect(initialPrefs.consentGranted).toBe(false);

      await updateNanceExternalConsent(db, otherUserId, true, "groq", now);
      const afterGrant = await readNancePreferencesAndUsage(
        db,
        otherUserId,
        now,
      );
      expect(afterGrant.consentGranted).toBe(true);
      expect(afterGrant.consentProvider).toBe("groq:v1");

      // Consentimento de "groq" NÃO autoriza chamada exigindo "nvidia"!
      const wrongProvider = await reserveNanceProviderBudget(
        db,
        otherUserId,
        now,
        {
          estimatedTokens: 1500,
          requiredProvider: "nvidia",
        },
      );
      expect(wrongProvider.ok).toBe(false);
      if (!wrongProvider.ok) {
        expect(wrongProvider.reason).toBe("consent_required");
      }

      // 2. Reserva antes da chamada (validando consentimento) e reconciliação após a resposta
      const res1 = await reserveNanceProviderBudget(db, otherUserId, now, {
        estimatedTokens: 1500,
        dailyCallBudget: 5,
        dailyTokenBudget: 3000,
        minuteCallLimit: 2,
        minuteTokenLimit: 2500,
        requiredProvider: "groq",
      });
      expect(res1.ok).toBe(true);
      if (!res1.ok) throw new Error("expected res1 ok");

      // Reconcilia para 900 tokens reais (devolve 600 tokens ao orçamento)
      await reconcileNanceProviderBudget(
        db,
        otherUserId,
        res1.reservation,
        900,
      );
      const midUsage = await readNancePreferencesAndUsage(db, otherUserId, now);
      expect(midUsage.todayCalls).toBe(1);
      expect(midUsage.todayTokens).toBe(900);

      // 3. Limite por minuto de tokens bloqueia reserva acima da janela de 1 min
      const overTpm = await reserveNanceProviderBudget(db, otherUserId, now, {
        estimatedTokens: 2000,
        dailyCallBudget: 5,
        dailyTokenBudget: 3000,
        minuteCallLimit: 5,
        minuteTokenLimit: 2500,
      });
      expect(overTpm.ok).toBe(false);
      if (!overTpm.ok) {
        expect(overTpm.reason).toBe("minute_token_limit");
        expect(overTpm.retryAfterSeconds).toBeGreaterThan(0);
      }

      // 4. Revogar consentimento volta para false e bloqueia reservas futuras
      await updateNanceExternalConsent(db, otherUserId, false, "groq", now);
      const afterRevoke = await readNancePreferencesAndUsage(
        db,
        otherUserId,
        now,
      );
      expect(afterRevoke.consentGranted).toBe(false);

      // 5. Headers Groq (x-ratelimit-remaining-tokens baixo) interrompem rodada seguinte ANTES de nova chamada HTTP!
      let callsMade = 0;
      const headerLimitedClient: NanceLlmClient = {
        async completeWithTools() {
          callsMade += 1;
          return {
            content: "",
            toolCalls: [
              {
                id: "call_rl",
                name: "get_accounts_and_wealth",
                argumentsJson: "{}",
              },
            ],
            rateLimits: {
              limitRequests: 100,
              remainingRequests: 50,
              limitTokens: 8000,
              remainingTokens: 150, // Insuficiente para a rodada seguinte!
              resetRequests: "1h",
              resetTokens: "12s",
            },
          };
        },
        async streamFinalAnswer() {
          callsMade += 1;
          return "";
        },
      };

      await expect(
        runNanceTurn({
          db,
          userId: ownerId,
          userMessage: "Qual meu saldo?",
          valuesHidden: false,
          healthTarget: 3,
          now,
          clientOverride: headerLimitedClient,
          onEvent: () => {},
        }),
      ).rejects.toMatchObject({
        code: "rate_limited",
        statusCode: 429,
        retryAfterSeconds: 12,
      } satisfies Partial<NanceProviderError>);
      // Apenas a 1ª rodada foi chamada; a 2ª foi bloqueada preventivamente pelos headers da Groq!
      expect(callsMade).toBe(1);
    });
  },
);
