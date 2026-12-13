import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  NanceProviderError,
  type ChatCompletionMessage,
  type NanceLlmClient,
} from "../../src/server/ai/nance-provider.mts";
import { ownerHandle } from "../../src/server/auth/identity.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import {
  checkNanceRateLimit,
  deleteNanceConversation,
  listNanceConversations,
  readNanceConversation,
  runNanceTurn,
  type NanceStreamEvent,
} from "../../src/server/data/nance-chat.mts";

const testDbUrl = process.env.CODEFINANCE_TEST_DATABASE_URL;

describe.skipIf(!testDbUrl)(
  "Fase 10 — Integração Nance AI (persistência, isolamento, tool calling, privacidade, streaming e rate limit)",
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
        where: { handle: ownerHandle },
        create: { handle: ownerHandle, authEmail: "owner@nanceai.invalid" },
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
      await db.$disconnect();
    });

    it("executa tool calling real, faz streaming, persiste conversa e isola dados entre usuários", async () => {
      const capturedToolPayloads: string[] = [];
      let round = 0;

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
          return { content: "", toolCalls: [] };
        },
        async streamFinalAnswer({ onDelta }) {
          onDelta("Você possui saldo observado ");
          onDelta("disponível nas contas conectadas.");
          return "Você possui saldo observado disponível nas contas conectadas.";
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

      expect(turn.toolsUsed).toContain("get_accounts_and_wealth");
      expect(turn.moduleLinks.some((l) => l.href === "/app/contas")).toBe(true);
      expect(capturedToolPayloads.join(" ")).toContain("8420.50");
      expect(events.some((e) => e.type === "tool")).toBe(true);
      expect(events.filter((e) => e.type === "delta")).toHaveLength(2);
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

    it("redige valores monetários ANTES de enviar ao provedor quando privacidade estiver ativa", async () => {
      const seenToolMessages: ChatCompletionMessage[] = [];
      let round = 0;

      const privacyClient: NanceLlmClient = {
        async completeWithTools({ messages }) {
          round += 1;
          if (round === 1) {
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
          seenToolMessages.push(...messages.filter((m) => m.role === "tool"));
          return { content: "", toolCalls: [] };
        },
        async streamFinalAnswer({ onDelta }) {
          onDelta("Modo de privacidade ativo: valores ocultos preservados.");
          return "Modo de privacidade ativo: valores ocultos preservados.";
        },
      };

      await runNanceTurn({
        db,
        userId: ownerId,
        userMessage: "Quanto tenho em conta?",
        valuesHidden: true,
        healthTarget: 3,
        now,
        clientOverride: privacyClient,
        onEvent: () => {},
      });

      const rawSentToLlm = JSON.stringify(seenToolMessages);
      expect(rawSentToLlm).toContain("[valor oculto]");
      expect(rawSentToLlm).not.toContain("8420");
    });

    it("aplica rate limiting persistente e propaga erro elegante em falha do provedor", async () => {
      const failingClient: NanceLlmClient = {
        async completeWithTools() {
          throw new NanceProviderError(
            "upstream_error",
            "Provedor indisponível",
            502,
          );
        },
        async streamFinalAnswer() {
          return "";
        },
      };

      await expect(
        runNanceTurn({
          db,
          userId: ownerId,
          userMessage: "Teste de erro",
          valuesHidden: false,
          healthTarget: 3,
          now,
          clientOverride: failingClient,
          onEvent: () => {},
        }),
      ).rejects.toBeInstanceOf(NanceProviderError);

      // Rate limit: 20 mensagens em 15 minutos por usuário
      const conv = await db.nanceConversation.create({
        data: { userId: otherUserId, title: "Rate limit test" },
        select: { id: true },
      });
      await db.nanceMessage.createMany({
        data: Array.from({ length: 20 }, (_, i) => ({
          userId: otherUserId,
          conversationId: conv.id,
          role: "user",
          content: `Pergunta ${i + 1}`,
          createdAt: now,
        })),
      });
      const check = await checkNanceRateLimit(db, otherUserId, now);
      expect(check.allowed).toBe(false);
      expect(check.retryAfterSeconds).toBeGreaterThan(0);
    });
  },
);
