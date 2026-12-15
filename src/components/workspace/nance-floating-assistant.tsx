"use client";

import { ArrowUp, ArrowUpRight, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { NanceAvatar } from "@/components/workspace/nance";
import { useNanceContextualSuggestionsEnabled } from "@/components/workspace/nance-insight";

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
      area: "Assinaturas e recorrências",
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
        {
          label: "Categorias pressionadas",
          prompt: "Quais categorias têm risco de ultrapassar o orçamento?",
        },
      ],
    };
  }
  if (pathname.startsWith("/app/metas")) {
    return {
      area: "Metas financeiras",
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
 * Discreet global floating access point to Nance AI.
 * - Zero API calls at rest (never opens automatically, never calls Groq on open).
 * - On desktop: compact bottom-right pill + translucent expandable panel.
 * - On mobile: positioned cleanly above the floating bottom navigation island
 *   with safe-area awareness and zero overlap.
 */
export function NanceFloatingAssistant() {
  const pathname = usePathname() || "/app";
  const router = useRouter();
  const contextualEnabled = useNanceContextualSuggestionsEnabled();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Hide on dedicated Nance AI page so there's no duplicate launcher
  if (pathname.startsWith("/app/nance")) return null;

  const { area, suggestions } = contextualSuggestionsForPath(pathname);

  function openInFullNance(promptText: string) {
    const clean = promptText.trim();
    setOpen(false);
    setDraft("");
    router.push(
      clean ? `/app/nance?prompt=${encodeURIComponent(clean)}` : "/app/nance",
    );
  }

  return (
    <div className="pointer-events-none fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-2.5 lg:right-6 lg:bottom-6">
      {open && (
        <section
          role="dialog"
          aria-label="Assistente rápido do Nance"
          className="pointer-events-auto w-[min(21.5rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border/80 bg-surface/95 shadow-lg backdrop-blur-xl"
        >
          <header className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <NanceAvatar state="private" size={24} />
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-tight text-foreground">
                  Nance · {area}
                </p>
                <p className="truncate text-[0.68rem] text-muted-foreground">
                  Somente leitura · abre no Nance AI
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar assistente rápido do Nance"
              className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </header>

          <div className="space-y-3 p-3.5">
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
                      onClick={() => openInFullNance(s.prompt)}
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

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!draft.trim()) return;
                openInFullNance(draft);
              }}
              className="flex items-center gap-1.5 rounded-xl border border-input bg-background px-2 py-1.5 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20"
            >
              <label htmlFor="nance-quick-input" className="sr-only">
                Perguntar ao Nance
              </label>
              <input
                id="nance-quick-input"
                type="text"
                maxLength={400}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Escreva uma pergunta…"
                className="min-h-8 min-w-0 flex-1 bg-transparent px-1.5 text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-xs"
              />
              <Button
                type="submit"
                variant="primary"
                size="icon"
                disabled={!draft.trim()}
                aria-label="Abrir pergunta no Nance AI"
                className="size-8 shrink-0 rounded-lg"
              >
                <ArrowUp size={14} aria-hidden="true" />
              </Button>
            </form>

            <div className="flex items-center justify-between pt-0.5 text-[0.7rem]">
              <span className="text-muted-foreground">
                Nenhuma consulta é enviada sem sua confirmação.
              </span>
              <Link
                href="/app/nance"
                onClick={() => setOpen(false)}
                className="shrink-0 font-medium text-primary hover:underline"
              >
                Abrir chat
              </Link>
            </div>
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? "Minimizar Nance AI" : "Abrir assistente Nance AI"}
        className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-border/80 bg-surface/90 px-3.5 py-2 text-xs font-semibold text-foreground shadow-md backdrop-blur-xl transition-transform hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95"
      >
        <NanceAvatar state="private" size={22} />
        <span className="hidden sm:inline">Nance</span>
      </button>
    </div>
  );
}
