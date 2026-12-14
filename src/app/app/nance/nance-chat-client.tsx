"use client";

import {
  AlertCircle,
  ArrowUp,
  ArrowUpRight,
  ChevronUp,
  EyeOff,
  History,
  Loader2,
  MessageSquarePlus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NanceAvatar, type NanceState } from "@/components/workspace/nance";
import { cn } from "@/lib/utils";

type ModuleLink = { label: string; href: string };

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed: string[];
  moduleLinks: ModuleLink[];
  createdAt: string;
  interrupted?: boolean;
};

type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
};

type LoadedConversation = {
  id: string;
  title: string;
  updatedAt: string;
  hasMore: boolean;
  nextBefore: string | null;
  messages: ChatMessage[];
};

type NancePublicStatus = {
  configured: boolean;
  provider: string;
  providerLabel: string;
  model: string;
  experimental: boolean;
  allowedInEnvironment: boolean;
  restrictionReason: string | null;
};

const SUGGESTED_PROMPTS = [
  {
    category: "Gastos",
    prompt: "Quanto eu gastei com alimentação este mês?",
  },
  {
    category: "Tendência",
    prompt: "Por que meus gastos mudaram no último trimestre?",
  },
  {
    category: "Poupança",
    prompt: "Quanto sobra por mês para eu investir?",
  },
  {
    category: "Metas",
    prompt:
      "Quanto tempo levaria para bater minha meta se eu guardar R$ 800 por mês?",
  },
  {
    category: "Simulação",
    prompt:
      "Se eu comprar um celular de R$ 4.500, como isso afeta minha reserva?",
  },
  {
    category: "Assinaturas",
    prompt: "Quais assinaturas eu poderia revisar para economizar?",
  },
] as const;

const TOOL_DISPLAY: Record<string, string> = {
  get_period_summary: "Resumo do período",
  search_transactions: "Transações",
  get_categories_breakdown: "Categorias",
  get_budgets_status: "Orçamentos",
  get_goals_progress: "Metas",
  get_subscriptions_summary: "Assinaturas",
  get_accounts_and_wealth: "Contas e patrimônio",
  get_cards_and_bills: "Cartões e faturas",
  get_investments_summary: "Investimentos",
  get_financial_health: "Saúde financeira",
  get_monthly_planning: "Planejamento mensal",
  run_financial_simulation: "Simulação",
};

export function NanceChatClient({
  initialConversations,
  initialConversation,
  nanceState,
  valuesHidden,
  initialConsentGranted,
  aiStatus,
}: {
  initialConversations: ConversationSummary[];
  initialConversation: LoadedConversation | null;
  nanceState: NanceState;
  valuesHidden: boolean;
  initialConsentGranted: boolean;
  aiStatus: NancePublicStatus;
}) {
  const [consentGranted, setConsentGranted] = useState(initialConsentGranted);
  const [savingConsent, setSavingConsent] = useState(false);
  const [conversations, setConversations] =
    useState<ConversationSummary[]>(initialConversations);
  const [activeId, setActiveId] = useState<string | null>(
    initialConversation?.id ?? null,
  );
  const [messages, setMessages] = useState<ChatMessage[]>(
    initialConversation?.messages ?? [],
  );
  const [hasMore, setHasMore] = useState<boolean>(
    initialConversation?.hasMore ?? false,
  );
  const [nextBefore, setNextBefore] = useState<string | null>(
    initialConversation?.nextBefore ?? null,
  );
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [activeToolLabel, setActiveToolLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [loadingConvId, setLoadingConvId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const skipAutoScrollRef = useRef(false);

  const composerDisabled =
    sending || !aiStatus.allowedInEnvironment || !consentGranted;

  async function grantExternalConsent() {
    if (savingConsent) return;
    setSavingConsent(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/private/nance/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: true }),
      });
      if (!res.ok) {
        throw new Error("Não foi possível registrar seu consentimento agora.");
      }
      setConsentGranted(true);
      setNoticeMsg(
        "Consentimento ativado. Você pode desativá-lo a qualquer momento em Configurações.",
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao salvar consentimento.",
      );
    } finally {
      setSavingConsent(false);
    }
  }

  useEffect(() => {
    if (skipAutoScrollRef.current) {
      skipAutoScrollRef.current = false;
      return;
    }
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, activeToolLabel]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function openConversation(id: string) {
    if (sending || id === activeId) {
      setMobileHistoryOpen(false);
      return;
    }
    setLoadingConvId(id);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch(
        `/api/private/nance/conversations?id=${encodeURIComponent(id)}`,
      );
      if (!res.ok) throw new Error("Não foi possível carregar a conversa.");
      const data = (await res.json()) as { conversation: LoadedConversation };
      setActiveId(data.conversation.id);
      setMessages(data.conversation.messages);
      setHasMore(data.conversation.hasMore);
      setNextBefore(data.conversation.nextBefore);
      setMobileHistoryOpen(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao carregar conversa.",
      );
    } finally {
      setLoadingConvId(null);
    }
  }

  async function loadOlderMessages() {
    if (!activeId || !nextBefore || loadingOlder || sending) return;
    setLoadingOlder(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/private/nance/conversations?id=${encodeURIComponent(activeId)}&before=${encodeURIComponent(nextBefore)}`,
      );
      if (!res.ok) {
        throw new Error("Não foi possível carregar mensagens anteriores.");
      }
      const data = (await res.json()) as { conversation: LoadedConversation };
      skipAutoScrollRef.current = true;
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const older = data.conversation.messages.filter(
          (m) => !existingIds.has(m.id),
        );
        return [...older, ...prev];
      });
      setHasMore(data.conversation.hasMore);
      setNextBefore(data.conversation.nextBefore);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erro ao carregar histórico anterior.",
      );
    } finally {
      setLoadingOlder(false);
    }
  }

  function startNewConversation() {
    if (sending) return;
    setActiveId(null);
    setMessages([]);
    setHasMore(false);
    setNextBefore(null);
    setErrorMsg(null);
    setNoticeMsg(null);
    setActiveToolLabel(null);
    setMobileHistoryOpen(false);
    textareaRef.current?.focus();
  }

  async function removeConversation(id: string) {
    if (sending) return;
    try {
      const res = await fetch("/api/private/nance/conversations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: id }),
      });
      if (!res.ok) return;
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeId === id) {
        setActiveId(null);
        setMessages([]);
        setHasMore(false);
        setNextBefore(null);
      }
    } catch {
      // Ignore transient delete errors
    }
  }

  async function clearAllConversations() {
    if (sending || clearingAll) return;
    setClearingAll(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/private/nance/conversations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deleteAll: true }),
      });
      if (!res.ok) throw new Error("Não foi possível limpar o histórico.");
      setConversations([]);
      setActiveId(null);
      setMessages([]);
      setHasMore(false);
      setNextBefore(null);
      setConfirmClearAll(false);
      setNoticeMsg("Histórico de conversas removido com segurança.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao limpar histórico.",
      );
    } finally {
      setClearingAll(false);
    }
  }

  function cancelGeneration() {
    abortRef.current?.abort();
  }

  async function sendMessage(rawText?: string) {
    const text = (rawText ?? input).trim();
    if (!text || composerDisabled) return;

    const controller = new AbortController();
    abortRef.current = controller;

    setSending(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    setActiveToolLabel(null);
    if (!rawText) setInput("");

    seqRef.current += 1;
    const seq = seqRef.current;
    const tempUserId = `u-${seq}`;
    const tempAssistantId = `a-${seq}`;
    const nowIso = new Date().toISOString();

    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: "user",
        content: text,
        toolsUsed: [],
        moduleLinks: [],
        createdAt: nowIso,
      },
      {
        id: tempAssistantId,
        role: "assistant",
        content: "",
        toolsUsed: [],
        moduleLinks: [],
        createdAt: nowIso,
      },
    ]);

    try {
      const res = await fetch("/api/private/nance/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: text,
          conversationId: activeId,
        }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new Error(
          errData.message ||
            "Não foi possível obter resposta do Nance agora. Tente novamente.",
        );
      }

      if (!res.body) {
        throw new Error("Stream indisponível na resposta.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finishedCleanly = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const evt = JSON.parse(trimmed) as
            | { type: "conversation"; id: string; title: string }
            | { type: "tool"; name: string; label: string }
            | { type: "delta"; text: string }
            | {
                type: "done";
                messageId: string;
                toolsUsed: string[];
                moduleLinks: ModuleLink[];
              }
            | { type: "interrupted"; messageId?: string; message: string }
            | { type: "error"; message: string };

          if (evt.type === "conversation") {
            setActiveId(evt.id);
            setConversations((prev) => {
              const exists = prev.some((c) => c.id === evt.id);
              if (exists) {
                return [
                  {
                    ...prev.find((c) => c.id === evt.id)!,
                    updatedAt: new Date().toISOString(),
                  },
                  ...prev.filter((c) => c.id !== evt.id),
                ];
              }
              return [
                {
                  id: evt.id,
                  title: evt.title,
                  updatedAt: new Date().toISOString(),
                  messageCount: 1,
                },
                ...prev,
              ];
            });
          } else if (evt.type === "tool") {
            setActiveToolLabel(`Consultando ${evt.label}…`);
          } else if (evt.type === "delta") {
            setActiveToolLabel(null);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? { ...m, content: m.content + evt.text }
                  : m,
              ),
            );
          } else if (evt.type === "done") {
            finishedCleanly = true;
            setActiveToolLabel(null);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? {
                      ...m,
                      id: evt.messageId,
                      toolsUsed: evt.toolsUsed,
                      moduleLinks: evt.moduleLinks,
                    }
                  : m,
              ),
            );
          } else if (evt.type === "interrupted") {
            finishedCleanly = true;
            setActiveToolLabel(null);
            setNoticeMsg(evt.message);
            setMessages((prev) =>
              prev
                .map((m) =>
                  m.id === tempAssistantId
                    ? {
                        ...m,
                        id: evt.messageId ?? m.id,
                        interrupted: true,
                      }
                    : m,
                )
                .filter(
                  (m) => !(m.id === tempAssistantId && !m.content.trim()),
                ),
            );
          } else if (evt.type === "error") {
            throw new Error(evt.message);
          }
        }
      }

      if (!finishedCleanly && !controller.signal.aborted) {
        setNoticeMsg(
          "A conexão foi encerrada antes do término completo da resposta.",
        );
        setMessages((prev) =>
          prev
            .map((m) =>
              m.id === tempAssistantId ? { ...m, interrupted: true } : m,
            )
            .filter((m) => !(m.id === tempAssistantId && !m.content.trim())),
        );
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setNoticeMsg("Geração cancelada.");
        setMessages((prev) =>
          prev
            .map((m) =>
              m.id === tempAssistantId ? { ...m, interrupted: true } : m,
            )
            .filter((m) => !(m.id === tempAssistantId && !m.content.trim())),
        );
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : "Erro ao conversar com o Nance AI.";
        setErrorMsg(msg);
        setMessages((prev) =>
          prev.filter((m) => !(m.id === tempAssistantId && !m.content.trim())),
        );
      }
    } finally {
      abortRef.current = null;
      setSending(false);
      setActiveToolLabel(null);
    }
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
      {/* Conversas recentes (desktop rail + mobile toggle) */}
      <aside className="min-w-0 rounded-panel border border-border bg-surface shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <History
              size={15}
              aria-hidden="true"
              className="shrink-0 text-muted-foreground"
            />
            <h2 className="truncate text-xs font-semibold tracking-tight text-foreground">
              Conversas recentes
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1 px-2 text-xs"
              onClick={startNewConversation}
              disabled={sending}
            >
              <MessageSquarePlus size={14} aria-hidden="true" />
              <span>Nova</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="px-2 text-xs xl:hidden"
              onClick={() => setMobileHistoryOpen((v) => !v)}
              aria-expanded={mobileHistoryOpen}
            >
              {mobileHistoryOpen ? "Ocultar" : `Ver (${conversations.length})`}
            </Button>
          </div>
        </div>

        <div
          className={cn(
            "max-h-72 overflow-y-auto p-2 xl:block xl:max-h-[34rem]",
            mobileHistoryOpen ? "block" : "hidden",
          )}
        >
          {conversations.length === 0 ? (
            <p className="px-2 py-4 text-xs text-muted-foreground">
              Suas conversas com o Nance aparecerão aqui, isoladas na sua conta
              com retenção automática de 30 dias.
            </p>
          ) : (
            <>
              <ul className="space-y-1">
                {conversations.map((conv) => {
                  const isActive = conv.id === activeId;
                  return (
                    <li
                      key={conv.id}
                      className={cn(
                        "group flex items-center gap-1 rounded-control transition-colors",
                        isActive
                          ? "bg-accent text-accent-foreground"
                          : "hover:bg-secondary/60",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => openConversation(conv.id)}
                        disabled={loadingConvId === conv.id}
                        className="min-h-10 min-w-0 flex-1 px-2.5 py-2 text-left text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span className="block truncate">{conv.title}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeConversation(conv.id)}
                        aria-label={`Excluir conversa ${conv.title}`}
                        className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground opacity-70 transition-opacity hover:text-negative hover:opacity-100 focus-visible:opacity-100"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-2 border-t border-border/70 px-1 pt-2">
                {confirmClearAll ? (
                  <div className="flex items-center justify-between gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={clearingAll}
                      onClick={() => setConfirmClearAll(false)}
                      className="h-8 flex-1 text-[0.72rem]"
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={clearingAll}
                      onClick={clearAllConversations}
                      className="h-8 flex-1 text-[0.72rem] text-negative"
                    >
                      {clearingAll ? "Limpando…" : "Confirmar"}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={sending}
                    onClick={() => setConfirmClearAll(true)}
                    className="h-8 w-full justify-start gap-1.5 px-2 text-[0.72rem] text-muted-foreground hover:text-negative"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    Limpar histórico
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Área principal de conversa */}
      <section
        aria-label="Conversa com Nance AI"
        className="flex min-h-[28rem] min-w-0 flex-col overflow-hidden rounded-panel border border-border bg-surface shadow-xs sm:min-h-[36rem]"
      >
        {/* Cabeçalho discreto do chat */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <NanceAvatar state={nanceState} size={32} />
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight text-foreground">
                Nance AI
              </p>
              <p className="truncate text-[0.72rem] text-muted-foreground">
                Análise e simulação sob demanda · somente leitura
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral" className="gap-1">
              <ShieldCheck size={11} aria-hidden="true" />
              Somente leitura
            </Badge>
            {!aiStatus.allowedInEnvironment ? (
              <Badge tone="neutral" className="gap-1">
                Em preparação
              </Badge>
            ) : aiStatus.experimental ? (
              <Badge tone="warning" className="gap-1">
                Experimental
              </Badge>
            ) : null}
            {valuesHidden && (
              <Badge tone="warning" className="gap-1">
                <EyeOff size={11} aria-hidden="true" />
                Valores ocultos
              </Badge>
            )}
          </div>
        </header>

        {/* Estado elegante de indisponibilidade no ambiente pessoal */}
        {!aiStatus.allowedInEnvironment && (
          <div
            role="status"
            className="flex items-start gap-2.5 border-b border-border bg-background/80 px-4 py-3.5 text-xs text-muted-foreground sm:px-5"
          >
            <ShieldAlert
              size={15}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-muted-foreground"
            />
            <div className="min-w-0 space-y-0.5">
              <p className="font-medium text-foreground">
                Nance AI temporariamente indisponível
              </p>
              <p className="leading-relaxed">
                {aiStatus.restrictionReason ??
                  "O Nance AI está em preparação para uso com seus dados reais. Enquanto isso, todas as análises de Insights e Saúde financeira continuam disponíveis."}
              </p>
            </div>
          </div>
        )}

        {/* Aviso elegante caso provedor ainda não esteja configurado */}
        {aiStatus.allowedInEnvironment && !aiStatus.configured && (
          <div className="border-b border-border bg-background/80 px-4 py-3 text-xs text-muted-foreground sm:px-5">
            <p className="font-medium text-foreground">
              Nance AI aguardando configuração neste ambiente
            </p>
            <p className="mt-0.5">
              Configure a chave de desenvolvimento com dados sintéticos para
              testar o Nance AI neste ambiente.
            </p>
          </div>
        )}

        {/* Consentimento explícito para processamento externo (independente de ocultar valores) */}
        {aiStatus.allowedInEnvironment && !consentGranted && (
          <div
            role="region"
            aria-label="Consentimento para processamento externo do Nance AI"
            className="border-b border-border bg-background/85 px-4 py-4 text-xs text-muted-foreground sm:px-5"
          >
            <div className="mx-auto max-w-2xl space-y-2.5">
              <p className="text-sm font-semibold tracking-tight text-foreground">
                Ativar processamento externo do Nance AI
              </p>
              <p className="leading-relaxed">
                Para responder às suas perguntas, o Code Finance envia apenas os
                resumos financeiros estritamente necessários à sua solicitação
                para o provedor externo{" "}
                <strong className="font-medium text-foreground">
                  {aiStatus.providerLabel}
                </strong>
                . Credenciais, tokens bancários, CPF, e-mails e números
                completos de contas ou cartões nunca são enviados.
              </p>
              <p className="leading-relaxed">
                O Nance atua em modo exclusivamente informativo, analítico e
                somente leitura — sem aconselhamento financeiro profissional nem
                execução automática de operações. Você pode desativar o recurso
                em{" "}
                <Link
                  href="/app/configuracoes"
                  className="font-medium text-foreground underline underline-offset-2 hover:text-primary"
                >
                  Configurações
                </Link>{" "}
                e excluir o histórico local quando desejar.
              </p>
              <div className="pt-1">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={savingConsent}
                  onClick={grantExternalConsent}
                >
                  {savingConsent
                    ? "Salvando preferência…"
                    : "Concordar e ativar Nance AI"}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Corpo de mensagens */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-5">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-2xl space-y-5 py-4">
              <div className="space-y-1.5 text-center">
                <div className="mx-auto flex justify-center">
                  <NanceAvatar state={nanceState} size={56} />
                </div>
                <h3 className="text-base font-semibold tracking-tight text-foreground">
                  Como posso ajudar nas suas finanças hoje?
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Consulto seus módulos sob demanda para explicar gastos,
                  comparar meses, revisar assinaturas e simular cenários sem
                  alterar nenhum dado da sua conta.
                </p>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {SUGGESTED_PROMPTS.map((item) => (
                  <button
                    key={item.prompt}
                    type="button"
                    disabled={composerDisabled}
                    onClick={() => sendMessage(item.prompt)}
                    className="group flex flex-col items-start gap-1 rounded-xl border border-border bg-background/70 p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-secondary/50 focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
                  >
                    <span className="inline-flex items-center gap-1 text-[0.68rem] font-semibold tracking-wide text-accent-foreground uppercase">
                      <Sparkles size={11} aria-hidden="true" />
                      {item.category}
                    </span>
                    <span className="text-xs leading-relaxed font-medium text-foreground">
                      {item.prompt}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4">
              {hasMore && nextBefore && (
                <div className="flex justify-center">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={loadingOlder || sending}
                    onClick={loadOlderMessages}
                    className="gap-1.5 text-xs"
                  >
                    {loadingOlder ? (
                      <Loader2
                        size={13}
                        aria-hidden="true"
                        className="animate-spin"
                      />
                    ) : (
                      <ChevronUp size={13} aria-hidden="true" />
                    )}
                    Carregar mensagens anteriores
                  </Button>
                </div>
              )}

              {messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <article
                    key={msg.id}
                    className={cn(
                      "flex gap-3",
                      isUser ? "justify-end" : "justify-start",
                    )}
                  >
                    {!isUser && (
                      <div className="mt-0.5 shrink-0">
                        <NanceAvatar state={nanceState} size={28} />
                      </div>
                    )}
                    <div
                      className={cn(
                        "max-w-[88%] space-y-2.5 rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[82%]",
                        isUser
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-background text-foreground",
                      )}
                    >
                      {msg.content ? (
                        <div className="whitespace-pre-wrap break-words">
                          {msg.content}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2
                            size={14}
                            aria-hidden="true"
                            className="animate-spin"
                          />
                          <span>
                            {activeToolLabel ?? "Analisando seus dados…"}
                          </span>
                        </div>
                      )}

                      {!isUser && msg.interrupted && (
                        <Badge tone="warning" className="text-[0.66rem]">
                          Resposta interrompida
                        </Badge>
                      )}

                      {!isUser && msg.toolsUsed.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2">
                          <span className="text-[0.68rem] font-medium text-muted-foreground">
                            Baseado em:
                          </span>
                          {msg.toolsUsed.map((t) => (
                            <Badge
                              key={t}
                              tone="neutral"
                              className="text-[0.66rem]"
                            >
                              {TOOL_DISPLAY[t] ?? t}
                            </Badge>
                          ))}
                        </div>
                      )}

                      {!isUser && msg.moduleLinks.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {msg.moduleLinks.map((link) => (
                            <Link
                              key={link.href}
                              href={link.href}
                              className="inline-flex min-h-8 items-center gap-1 rounded-control border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary/70"
                            >
                              {link.label}
                              <ArrowUpRight size={12} aria-hidden="true" />
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* Aviso informativo discreto (ex.: cancelamento / limpeza) */}
        {noticeMsg && !errorMsg && (
          <div
            role="status"
            className="mx-4 mb-2 rounded-xl border border-border bg-background/80 px-3.5 py-2 text-xs text-muted-foreground sm:mx-5"
          >
            {noticeMsg}
          </div>
        )}

        {/* Erro elegante */}
        {errorMsg && (
          <div
            role="alert"
            className="mx-4 mb-2 flex items-start gap-2 rounded-xl border border-negative/30 bg-negative/10 px-3.5 py-2.5 text-xs text-negative sm:mx-5"
          >
            <AlertCircle
              size={15}
              aria-hidden="true"
              className="mt-0.5 shrink-0"
            />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Composer acessível */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="border-t border-border bg-background/60 p-3 sm:p-4"
        >
          <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-input bg-surface p-2 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
            <label htmlFor="nance-chat-input" className="sr-only">
              Pergunte ao Nance
            </label>
            <textarea
              ref={textareaRef}
              id="nance-chat-input"
              rows={1}
              maxLength={1200}
              value={input}
              disabled={composerDisabled}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={
                !aiStatus.allowedInEnvironment
                  ? "Nance AI em preparação para este ambiente."
                  : !consentGranted
                    ? "Ative o consentimento acima para conversar com o Nance."
                    : "Pergunte sobre gastos, metas, assinaturas ou simule uma compra…"
              }
              className="max-h-32 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-sm"
            />
            {sending ? (
              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={cancelGeneration}
                aria-label="Cancelar geração do Nance"
                className="shrink-0 rounded-xl"
              >
                <Square size={14} aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                size="icon"
                disabled={composerDisabled || !input.trim()}
                aria-label="Enviar mensagem para o Nance"
                className="shrink-0 rounded-xl"
              >
                <ArrowUp size={16} aria-hidden="true" />
              </Button>
            )}
          </div>
          <p className="mx-auto mt-1.5 max-w-3xl text-center text-[0.68rem] text-muted-foreground">
            Nance analisa apenas seus dados autorizados em modo somente leitura
            e diferencia dados observados de projeções.
          </p>
        </form>
      </section>
    </div>
  );
}
