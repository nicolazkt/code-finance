import { sanitizeNotificationHref } from "../../domain/finance/notifications.mts";
import type { SimulationModuleLink } from "../../domain/finance/simulations.mts";
import { currentBrazilianDay, isoDay } from "../../domain/finance/values.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";
import {
  createOpenAiCompatibleClient,
  NanceProviderError,
  readNanceAiConfig,
  type ChatCompletionMessage,
  type NanceLlmClient,
} from "../ai/nance-provider.mts";
import {
  executeNanceTool,
  NANCE_TOOL_DEFINITIONS,
  NANCE_TOOL_LABELS,
} from "../ai/nance-tools.mts";

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_MESSAGES = 20;
const MAX_HISTORY_MESSAGES = 10;
const MAX_TOOL_ROUNDS = 4;

export type NanceStreamEvent =
  | { type: "conversation"; id: string; title: string }
  | { type: "tool"; name: string; label: string }
  | { type: "delta"; text: string }
  | {
      type: "done";
      messageId: string;
      toolsUsed: string[];
      moduleLinks: SimulationModuleLink[];
    }
  | { type: "error"; message: string; code?: string };

export function buildNanceSystemPrompt(
  valuesHidden: boolean,
  todayIso: string,
): string {
  return [
    "Você é o Nance, a inteligência financeira do Code Finance (Code Fable).",
    `Data de referência: ${todayIso} (horário de Brasília).`,
    "Personalidade: amigável, inteligente, objetivo, natural e profissional — nunca infantil, nunca exagerado e nunca genérico.",
    "Idioma: responda sempre em português do Brasil claro e conciso, usando formatação brasileira (R$ 1.234,56 quando os valores estiverem visíveis).",
    "Regras absolutas de integridade e modo somente leitura:",
    "1. Você é estritamente SOMENTE LEITURA: nunca diga que alterou transações, categorias, regras, orçamentos, metas, sincronizações ou notificações. Você apenas explica, resume, analisa, simula e sugere.",
    "2. Sempre consulte as ferramentas internas antes de afirmar qualquer número, categoria, assinatura, orçamento, meta ou tendência. Nunca invente dados.",
    "3. Diferencie explicitamente: (a) Dado observado, (b) Projeção estimada e (c) Suposição da simulação. Quando a cobertura for parcial ou um dado estiver indisponível, diga isso com transparência.",
    "4. Não dê aconselhamento financeiro regulado nem prometa rentabilidade futura.",
    valuesHidden
      ? "5. PRIVACIDADE ATIVA: o titular ocultou os valores monetários. Os dados recebidos têm valores redigidos como '[valor oculto]'. NÃO tente adivinhar valores e responda de forma útil usando contagens, categorias, tendências qualitativas e estados."
      : "5. Mantenha respostas objetivas, bem estruturadas (parágrafos curtos ou tópicos enxutos) e indique quando vale abrir o módulo correspondente no Code Finance.",
  ].join("\n");
}

function summarizeConversationTitle(firstMessage: string): string {
  const clean = firstMessage.replace(/\s+/g, " ").trim();
  if (clean.length <= 64) return clean;
  return `${clean.slice(0, 61).trimEnd()}…`;
}

export async function checkNanceRateLimit(
  db: PrismaClient,
  userId: string,
  now = new Date(),
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const windowStart = new Date(now.getTime() - RATE_LIMIT_WINDOW_MS);
  const recentCount = await db.nanceMessage.count({
    where: {
      userId,
      role: "user",
      createdAt: { gte: windowStart },
    },
  });
  if (recentCount >= RATE_LIMIT_MAX_MESSAGES) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(RATE_LIMIT_WINDOW_MS / 1000),
    };
  }
  return {
    allowed: true,
    remaining: RATE_LIMIT_MAX_MESSAGES - recentCount,
    retryAfterSeconds: 0,
  };
}

export async function listNanceConversations(
  db: PrismaClient,
  userId: string,
  limit = 20,
) {
  const rows = await db.nanceConversation.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: Math.min(40, Math.max(1, limit)),
    select: {
      id: true,
      title: true,
      updatedAt: true,
      _count: { select: { messages: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    updatedAt: r.updatedAt.toISOString(),
    messageCount: r._count.messages,
  }));
}

export async function readNanceConversation(
  db: PrismaClient,
  userId: string,
  conversationId: string,
) {
  const conv = await db.nanceConversation.findUnique({
    where: { userId_id: { userId, id: conversationId } },
    select: {
      id: true,
      title: true,
      updatedAt: true,
      messages: {
        orderBy: { createdAt: "asc" },
        take: 40,
        select: {
          id: true,
          role: true,
          content: true,
          toolsUsed: true,
          moduleLinks: true,
          createdAt: true,
        },
      },
    },
  });
  if (!conv) return null;
  return {
    id: conv.id,
    title: conv.title,
    updatedAt: conv.updatedAt.toISOString(),
    messages: conv.messages.map((m) => ({
      id: m.id,
      role: m.role as "user" | "assistant",
      content: m.content,
      toolsUsed: m.toolsUsed,
      moduleLinks: Array.isArray(m.moduleLinks)
        ? (m.moduleLinks as SimulationModuleLink[]).map((l) => ({
            label: String(l.label),
            href: sanitizeNotificationHref(String(l.href)),
          }))
        : [],
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function deleteNanceConversation(
  db: PrismaClient,
  userId: string,
  conversationId: string,
) {
  return db.nanceConversation.deleteMany({
    where: { userId, id: conversationId },
  });
}

function dedupeLinks(links: SimulationModuleLink[]): SimulationModuleLink[] {
  const seen = new Set<string>();
  const out: SimulationModuleLink[] = [];
  for (const l of links) {
    const href = sanitizeNotificationHref(l.href);
    if (seen.has(href)) continue;
    seen.add(href);
    out.push({ label: l.label, href });
  }
  return out.slice(0, 4);
}

/**
 * Executes a single owner-authenticated Nance AI chat turn:
 * - Enforces owner isolation, bounded history (last 10 messages), read-only tool
 *   calling (max 4 rounds), privacy redaction, and live token streaming.
 * - Persists user & assistant messages safely in PostgreSQL.
 */
export async function runNanceTurn({
  db,
  userId,
  conversationId,
  userMessage,
  valuesHidden,
  healthTarget,
  now = new Date(),
  env = process.env,
  clientOverride,
  onEvent,
}: {
  db: PrismaClient;
  userId: string;
  conversationId?: string | null;
  userMessage: string;
  valuesHidden: boolean;
  healthTarget: number;
  now?: Date;
  env?: Record<string, string | undefined>;
  clientOverride?: NanceLlmClient;
  onEvent: (event: NanceStreamEvent) => void;
}): Promise<{
  conversationId: string;
  assistantContent: string;
  toolsUsed: string[];
  moduleLinks: SimulationModuleLink[];
}> {
  const client =
    clientOverride ??
    (() => {
      const cfg = readNanceAiConfig(env);
      if (!cfg) {
        throw new NanceProviderError(
          "unconfigured",
          "O Nance AI ainda não está conectado ao provedor NVIDIA neste ambiente. Configure NVIDIA_API_KEY no servidor.",
          503,
        );
      }
      return createOpenAiCompatibleClient(cfg);
    })();

  // Ensure owner-isolated conversation exists
  let activeConv: { id: string; title: string };
  if (conversationId) {
    const existing = await db.nanceConversation.findUnique({
      where: { userId_id: { userId, id: conversationId } },
      select: { id: true, title: true },
    });
    if (!existing) {
      throw new NanceProviderError(
        "upstream_error",
        "Conversa não encontrada para este perfil.",
        404,
      );
    }
    activeConv = existing;
  } else {
    activeConv = await db.nanceConversation.create({
      data: {
        userId,
        title: summarizeConversationTitle(userMessage),
      },
      select: { id: true, title: true },
    });
  }

  onEvent({
    type: "conversation",
    id: activeConv.id,
    title: activeConv.title,
  });

  // Load bounded recent history BEFORE inserting current message
  const priorRows = await db.nanceMessage.findMany({
    where: { userId, conversationId: activeConv.id },
    orderBy: { createdAt: "desc" },
    take: MAX_HISTORY_MESSAGES,
    select: { role: true, content: true },
  });
  priorRows.reverse();

  // Persist user message immediately (also counts toward rate limit)
  await db.nanceMessage.create({
    data: {
      userId,
      conversationId: activeConv.id,
      role: "user",
      content: userMessage.slice(0, 1200),
    },
  });

  const todayIso = isoDay(currentBrazilianDay(now));
  const messages: ChatCompletionMessage[] = [
    { role: "system", content: buildNanceSystemPrompt(valuesHidden, todayIso) },
    ...priorRows.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content.slice(0, 2000),
    })),
    { role: "user", content: userMessage.slice(0, 1200) },
  ];

  const toolsUsed: string[] = [];
  const collectedLinks: SimulationModuleLink[] = [];
  let directContent = "";

  // Tool-calling loop (strictly read-only, capped at MAX_TOOL_ROUNDS)
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const turn = await client.completeWithTools({
      messages,
      tools: NANCE_TOOL_DEFINITIONS,
      maxTokens: 900,
    });

    if (turn.toolCalls.length === 0) {
      directContent = turn.content;
      break;
    }

    messages.push({
      role: "assistant",
      content: turn.content || null,
      tool_calls: turn.toolCalls.map((tc) => ({
        id: tc.id,
        type: "function",
        function: { name: tc.name, arguments: tc.argumentsJson },
      })),
    });

    for (const tc of turn.toolCalls.slice(0, 4)) {
      const label = NANCE_TOOL_LABELS[tc.name] ?? tc.name;
      onEvent({ type: "tool", name: tc.name, label });
      if (!toolsUsed.includes(tc.name)) toolsUsed.push(tc.name);

      let parsedArgs: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(tc.argumentsJson || "{}");
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          parsedArgs = parsed as Record<string, unknown>;
        }
      } catch {
        parsedArgs = {};
      }

      const result = await executeNanceTool(tc.name, parsedArgs, {
        db,
        userId,
        valuesHidden,
        healthTarget,
        now,
      });
      collectedLinks.push(...result.moduleLinks);

      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        name: tc.name,
        content: JSON.stringify(result.data).slice(0, 6000),
      });
    }
  }

  let assistantContent: string;
  if (toolsUsed.length > 0 || !directContent.trim()) {
    // Stream final grounded answer directly to client!
    assistantContent = await client.streamFinalAnswer({
      messages,
      maxTokens: 1024,
      onDelta: (chunk) => onEvent({ type: "delta", text: chunk }),
    });
  } else {
    assistantContent = directContent;
    onEvent({ type: "delta", text: assistantContent });
  }

  assistantContent =
    assistantContent.trim() ||
    "Não consegui montar uma resposta completa agora. Tente reformular a pergunta.";
  const moduleLinks = dedupeLinks(collectedLinks);

  const [savedMsg] = await Promise.all([
    db.nanceMessage.create({
      data: {
        userId,
        conversationId: activeConv.id,
        role: "assistant",
        content: assistantContent.slice(0, 8000),
        toolsUsed,
        moduleLinks,
      },
      select: { id: true },
    }),
    db.nanceConversation.update({
      where: { userId_id: { userId, id: activeConv.id } },
      data: { updatedAt: now },
    }),
  ]);

  onEvent({
    type: "done",
    messageId: savedMsg.id,
    toolsUsed,
    moduleLinks,
  });

  return {
    conversationId: activeConv.id,
    assistantContent,
    toolsUsed,
    moduleLinks,
  };
}
