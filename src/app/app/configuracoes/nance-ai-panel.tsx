"use client";

import { ChevronRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  setNanceContextualSuggestionsEnabled,
  useNanceContextualSuggestionsEnabled,
} from "@/components/workspace/nance-insight";
import { cn } from "@/lib/utils";

export function NanceAiSettingsPanel({
  providerLabel,
  allowedInEnvironment,
  initialConsentGranted,
  todayCalls,
  dailyCallBudget,
}: {
  providerLabel: string;
  allowedInEnvironment: boolean;
  initialConsentGranted: boolean;
  todayCalls: number;
  dailyCallBudget: number;
}) {
  const [consent, setConsent] = useState(initialConsentGranted);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const contextualSuggestions = useNanceContextualSuggestionsEnabled();

  const usagePercent = Math.min(
    100,
    Math.round((todayCalls / Math.max(1, dailyCallBudget)) * 100),
  );

  async function toggleConsent() {
    if (saving) return;
    const next = !consent;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/private/nance/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: next }),
      });
      if (!res.ok) {
        throw new Error("Não foi possível atualizar sua preferência agora.");
      }
      setConsent(next);
      setFeedback(
        next
          ? "Consentimento ativado para consultas sob demanda."
          : "Processamento externo desativado.",
      );
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Erro ao salvar preferência.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="nance-privacidade-titulo"
      className="overflow-hidden rounded-panel border border-border bg-surface shadow-xs"
    >
      <header className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
          <Sparkles size={16} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2
            id="nance-privacidade-titulo"
            className="text-sm font-semibold tracking-tight sm:text-base"
          >
            Nance AI e privacidade
          </h2>
          <p className="text-xs text-muted-foreground">
            Consentimento externo, uso diário e histórico local.
          </p>
        </div>
      </header>

      <div className="divide-y divide-border text-sm">
        <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-medium text-foreground">
              Processamento externo sob demanda
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Autoriza o envio apenas dos resumos necessários à sua pergunta
              para {providerLabel} em modo somente leitura e informativo. Nunca
              envia credenciais, tokens, CPF, e-mails ou números completos de
              contas.
            </p>
            {!allowedInEnvironment && (
              <p className="text-xs text-muted-foreground">
                Status neste ambiente: em preparação para dados reais.
              </p>
            )}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={consent}
            aria-label="Autorizar processamento externo do Nance AI"
            disabled={saving}
            onClick={toggleConsent}
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 motion-safe:transition-colors motion-safe:duration-[var(--duration-fast)]",
              consent ? "bg-primary" : "bg-border",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none block size-5 rounded-full bg-white shadow-xs motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] motion-safe:ease-[var(--ease-standard)]",
                consent ? "translate-x-5.5" : "translate-x-0.5",
              )}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-medium text-foreground">
              Sugestões contextuais nas telas
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Exibe atalhos determinísticos do Nance em módulos financeiros, sem
              consumir IA até você clicar e enviar uma pergunta.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={contextualSuggestions}
            aria-label="Ativar sugestões contextuais do Nance"
            onClick={() =>
              setNanceContextualSuggestionsEnabled(!contextualSuggestions)
            }
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-colors motion-safe:duration-[var(--duration-fast)]",
              contextualSuggestions ? "bg-primary" : "bg-border",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none block size-5 rounded-full bg-white shadow-xs motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] motion-safe:ease-[var(--ease-standard)]",
                contextualSuggestions ? "translate-x-5.5" : "translate-x-0.5",
              )}
            />
          </button>
        </div>

        <div className="space-y-2 px-4 py-3.5 sm:px-5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">Uso de hoje</span>
            <span className="tabular-nums text-muted-foreground">
              {todayCalls} de {dailyCallBudget} consultas
            </span>
          </div>
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${usagePercent}%` }}
            />
          </div>
          <p className="text-[0.72rem] leading-relaxed text-muted-foreground">
            Consultas ocorrem apenas quando você envia uma pergunta. O histórico
            local expira automaticamente após 30 dias sem uso.
          </p>
        </div>

        {feedback && (
          <p
            role="status"
            className="px-4 py-2.5 text-xs text-muted-foreground sm:px-5"
          >
            {feedback}
          </p>
        )}

        <Link
          href="/app/nance"
          className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5"
        >
          <span>Abrir Nance AI e gerenciar histórico</span>
          <ChevronRight
            size={16}
            aria-hidden="true"
            className="shrink-0 text-muted-foreground"
          />
        </Link>
      </div>
    </section>
  );
}
