"use client";

import {
  AlertCircle,
  ArrowUp,
  ArrowUpRight,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NanceAvatar } from "@/components/workspace/nance";
import { useNanceAssistant } from "@/components/workspace/nance-context";
import { useNanceContextualSuggestionsEnabled } from "@/components/workspace/nance-insight";
import { NanceRichCardList } from "@/components/workspace/nance-rich-cards";
import { cn } from "@/lib/utils";

type QuickSuggestion = { label: string; prompt: string };

function contextualSuggestionsForPath(pathname: string): {
  area: string;
  suggestions: QuickSuggestion[];
} {
  if (pathname.startsWith("/app/cartoes")) {
    return {
      area: "Cartões e faturas",
      suggestions: [
        {
          label: "Situação das faturas",
          prompt: "Qual a situação atual das minhas faturas de cartão?",
        },
        {
          label: "Parcelamentos ativos",
          prompt: "Quais parcelamentos estão pesando mais nos meus cartões?",
        },
      ],
    };
  }
  if (pathname.startsWith("/app/assinaturas")) {
    return {
      area: "Assinaturas",
      suggestions: [
        {
          label: "Revisar assinaturas",
          prompt:
            "Quais assinaturas têm maior impacto anual e poderiam ser revisadas?",
        },
        {
          label: "Simular economia",
          prompt:
            "Quanto eu economizaria por ano revisando minhas assinaturas?",
        },
      ],
    };
  }
  if (pathname.startsWith("/app/orcamentos")) {
    return {
      area: "Orçamentos",
      suggestions: [
        {
          label: "Ritmo do mês",
          prompt:
            "Meus gastos deste mês estão dentro do ritmo esperado do orçamento?",
        },
      ],
    };
  }
  if (pathname.startsWith("/app/metas")) {
    return {
      area: "Metas",
      suggestions: [
        {
          label: "Prazo das metas",
          prompt:
            "Como está o progresso das minhas metas e quanto preciso guardar por mês?",
        },
      ],
    };
  }
  if (pathname.startsWith("/app/investimentos")) {
    return {
      area: "Investimentos",
      suggestions: [
        {
          label: "Liquidez observada",
          prompt:
            "Como está a composição da minha carteira e minha liquidez imediata?",
        },
      ],
    };
  }
  if (pathname.startsWith("/app/transacoes")) {
    return {
      area: "Transações",
      suggestions: [
        {
          label: "Maiores gastos",
          prompt:
            "Quais categorias concentraram mais gastos nos últimos 3 meses?",
        },
      ],
    };
  }
  if (pathname.startsWith("/app/relatorios")) {
    return {
      area: "Relatórios",
      suggestions: [
        {
          label: "Comparar períodos",
          prompt:
            "Compare minhas receitas e despesas do trimestre com o anterior.",
        },
      ],
    };
  }
  return {
    area: "Visão geral",
    suggestions: [
      {
        label: "Resumo do mês",
        prompt: "Qual o resumo das minhas finanças neste mês?",
      },
      {
        label: "Saúde financeira",
        prompt: "Como está minha saúde financeira e o que posso melhorar?",
      },
    ],
  };
}

/**
 * Real in-page conversational floating Nance assistant:
 * - Streams live responses via `POST /api/private/nance/chat` without leaving the current page.
 * - Never puts financial prompts in the URL; expands cleanly via opaque `conversa=<uuid>`.
 * - Zero API calls at rest (opening/minimizing/switching routes never triggers Groq).
 * - Adapts as a translucent desktop popover and safe-area-aware mobile sheet above the bottom island.
 */
export function NanceFloatingAssistant() {
  const pathname = usePathname() || "/app";
  const assistant = useNanceAssistant();
  const contextualEnabled = useNanceContextualSuggestionsEnabled();
  const [desktopHovered, setDesktopHovered] = useState(false);
  const [desktopFocused, setDesktopFocused] = useState(false);
  const desktopExpanded = desktopHovered || desktopFocused;
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const open = assistant?.open ?? false;
  const setOpen = assistant?.setOpen;

  useEffect(() => {
    if (!open || !setOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [open, assistant?.messages, assistant?.activeToolLabel]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(110, Math.max(36, el.scrollHeight))}px`;
  }, [assistant?.draft]);

  if (!assistant || pathname.startsWith("/app/nance")) return null;

  const {
    valuesHidden,
    activeConversationId,
    messages,
    draft,
    setDraft,
    contextLabel,
    sending,
    activeToolLabel,
    errorMsg,
    noticeMsg,
    sendMessage,
    cancelGeneration,
    startNewConversation,
  } = assistant;

  const { area, suggestions } = contextualSuggestionsForPath(pathname);
  const expandHref = activeConversationId
    ? `/app/nance?conversa=${encodeURIComponent(activeConversationId)}`
    : "/app/nance";

  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-2.5 sm:inset-x-auto sm:right-4 lg:right-6 lg:bottom-6">
      {open && (
        <section
          role="dialog"
          aria-label="Assistente rápido do Nance"
          className="workspace-popover pointer-events-auto flex max-h-[min(36rem,70dvh)] w-full origin-bottom-right flex-col overflow-hidden rounded-[1.4rem] border border-border/80 bg-surface/96 shadow-2xl backdrop-blur-2xl sm:w-[25rem]"
        >
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <NanceAvatar state="private" size={24} />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold tracking-tight text-foreground">
                  Nance · {contextLabel ?? area}
                </p>
                <p className="truncate text-[0.68rem] text-muted-foreground">
                  Conversa na página · somente leitura
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={startNewConversation}
                  disabled={sending}
                  aria-label="Nova conversa no Nance"
                  title="Nova conversa"
                  className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                >
                  <MessageSquarePlus size={14} aria-hidden="true" />
                </button>
              )}
              <Link
                href={expandHref}
                onClick={() => assistant.setOpen(false)}
                aria-label="Expandir conversa completa no Nance AI"
                title="Expandir para tela cheia"
                className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Maximize2 size={14} aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => assistant.setOpen(false)}
                aria-label="Fechar assistente rápido do Nance"
                className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Pergunte sobre seus dados sem sair de{" "}
                  <strong className="font-medium text-foreground">
                    {area}
                  </strong>
                  . Nenhuma consulta externa é feita até você enviar.
                </p>
                {contextualEnabled && (
                  <div className="space-y-1.5">
                    <p className="inline-flex items-center gap-1 text-[0.68rem] font-medium text-muted-foreground">
                      <Sparkles size={11} aria-hidden="true" />
                      Sugestões para esta tela
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {suggestions.map((s) => (
                        <button
                          key={s.label}
                          type="button"
                          onClick={() => {
                            setDraft(s.prompt);
                            inputRef.current?.focus();
                          }}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/70 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.99]"
                        >
                          <span className="min-w-0 truncate">{s.label}</span>
                          <ArrowUpRight
                            size={13}
                            aria-hidden="true"
                            className="shrink-0 text-muted-foreground"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((msg) => {
                  const isUser = msg.role === "user";
                  return (
                    <article
                      key={msg.id}
                      className={cn(
                        "flex gap-2",
                        isUser ? "justify-end" : "justify-start",
                      )}
                    >
                      <div
                        className={cn(
                          "max-w-[92%] space-y-2 rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed",
                          isUser
                            ? "bg-primary text-primary-foreground"
                            : "bg-background/85 text-foreground ring-1 ring-border/60",
                        )}
                      >
                        {msg.content ? (
                          <div className="whitespace-pre-wrap break-words">
                            {msg.content}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <Loader2
                              size={13}
                              aria-hidden="true"
                              className="animate-spin"
                            />
                            <span>
                              {activeToolLabel ?? "Consultando seus dados…"}
                            </span>
                          </div>
                        )}

                        {!isUser &&
                          msg.richCards &&
                          msg.richCards.length > 0 && (
                            <NanceRichCardList
                              cards={msg.richCards}
                              valuesHidden={valuesHidden}
                            />
                          )}

                        {!isUser && msg.interrupted && (
                          <Badge tone="warning" className="text-[0.64rem]">
                            Resposta interrompida
                          </Badge>
                        )}

                        {!isUser && msg.moduleLinks.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {msg.moduleLinks.map((link) => (
                              <Link
                                key={link.href}
                                href={link.href}
                                onClick={() => assistant.setOpen(false)}
                                className="inline-flex min-h-7 items-center gap-1 rounded-full border border-border/70 bg-surface px-2.5 py-0.5 text-[0.7rem] font-medium text-foreground transition-colors hover:bg-secondary/70"
                              >
                                {link.label}
                                <ArrowUpRight size={11} aria-hidden="true" />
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

            {noticeMsg && !errorMsg && (
              <p
                role="status"
                className="rounded-xl bg-background/80 px-3 py-2 text-[0.72rem] text-muted-foreground ring-1 ring-border/60"
              >
                {noticeMsg}
              </p>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-negative/30 bg-negative/10 px-3 py-2 text-[0.72rem] text-negative"
              >
                <AlertCircle
                  size={14}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0"
                />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="shrink-0 border-t border-border/60 bg-background/70 p-2.5"
          >
            <div className="flex items-end gap-1.5 rounded-xl border border-input/90 bg-surface px-2 py-1.5 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
              <label htmlFor="nance-quick-input" className="sr-only">
                Perguntar ao Nance
              </label>
              <textarea
                ref={inputRef}
                id="nance-quick-input"
                rows={1}
                maxLength={1200}
                value={draft}
                disabled={sending}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder="Pergunte ao Nance…"
                className="max-h-28 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1.5 text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-xs"
              />
              {sending ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  onClick={cancelGeneration}
                  aria-label="Cancelar geração do Nance"
                  className="size-8 shrink-0 rounded-lg"
                >
                  <Square size={12} aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  variant="primary"
                  size="icon"
                  disabled={!draft.trim()}
                  aria-label="Enviar pergunta ao Nance"
                  className="size-8 shrink-0 rounded-lg"
                >
                  <ArrowUp size={14} aria-hidden="true" />
                </Button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* Desktop floating trigger: compact circle at rest, smoothly expands horizontally on hover/focus revealing "Nance AI" and subtle facial smile */}
      <button
        type="button"
        onClick={() => assistant.setOpen(!open)}
        onMouseEnter={() => setDesktopHovered(true)}
        onMouseLeave={() => setDesktopHovered(false)}
        onFocus={() => setDesktopFocused(true)}
        onBlur={() => setDesktopFocused(false)}
        aria-expanded={open}
        aria-label={open ? "Minimizar Nance AI" : "Abrir assistente Nance AI"}
        data-nance-desktop-trigger=""
        data-expanded={desktopExpanded ? "true" : "false"}
        className={cn(
          "workspace-island pointer-events-auto hidden h-12 items-center rounded-full border border-border/80 px-2 text-xs font-semibold text-foreground touch-manipulation lg:inline-flex",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          "motion-safe:transition-[padding,background-color,box-shadow,transform] motion-safe:duration-[var(--duration-base)] motion-safe:ease-[var(--ease-standard)] motion-safe:active:scale-[0.96]",
          desktopExpanded && "pr-4 pl-2.5",
        )}
      >
        <span className="grid size-8 shrink-0 place-items-center">
          <NanceAvatar
            state={sending ? "building" : "private"}
            interactive={desktopExpanded || open ? "greet" : "idle"}
            size={30}
          />
        </span>
        <span
          aria-hidden={!desktopExpanded}
          className={cn(
            "grid overflow-hidden motion-safe:transition-[grid-template-columns,opacity,margin] motion-safe:duration-[var(--duration-base)] motion-safe:ease-[var(--ease-standard)]",
            desktopExpanded
              ? "ml-2 grid-cols-[1fr] opacity-100"
              : "ml-0 grid-cols-[0fr] opacity-0",
          )}
        >
          <span className="min-w-0 overflow-hidden whitespace-nowrap tracking-[-0.015em]">
            {sending ? "Nance AI…" : "Nance AI"}
          </span>
        </span>
      </button>
    </div>
  );
}
