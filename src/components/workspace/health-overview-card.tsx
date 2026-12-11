import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Badge } from "@/components/ui/badge";
import { MaskedValue } from "@/app/app/money-visibility";
import type { financialHealth } from "@/domain/finance/experience-health.mts";
import {
  HealthCharacter,
  healthStateMeta,
  resolveHealthCharacterState,
} from "./health-character";

type HealthResult = ReturnType<typeof financialHealth>;

const highlightedKeys = new Set(["saving", "reserve", "balance", "liquidity"]);

function summaryExplanation(health: HealthResult | null, hidden: boolean) {
  if (hidden) {
    return "Os indicadores e a classificação permanecem protegidos enquanto os valores estiverem ocultos.";
  }
  if (!health) {
    return "Não foi possível consultar a avaliação financeira agora. Tente recarregar a página.";
  }
  if (health.score === null) {
    if (health.comparableMonths < 3) {
      return `Acompanhamos ${health.comparableMonths} de 3 meses fechados. Os indicadores já observados seguem disponíveis abaixo enquanto completamos a cobertura.`;
    }
    return "Os principais indicadores já podem ser consultados. Faltam poucos critérios de cobertura para liberar a pontuação completa.";
  }
  if (health.score >= 85) {
    return "Suas margens, liquidez e compromissos mostram uma base financeira consistente no recorte recente.";
  }
  if (health.score >= 70) {
    return "O equilíbrio entre renda, despesas e reserva está saudável, com espaço para ajustes pontuais.";
  }
  if (health.score >= 45) {
    return "A estrutura financeira está evoluindo. Vale acompanhar a margem mensal e a evolução da reserva.";
  }
  return "Alguns indicadores pedem cuidado próximo. Consulte a análise completa para ver onde agir primeiro.";
}

export function HealthOverviewCard({
  health,
  hidden,
  hasConfirmation,
}: {
  health: HealthResult | null;
  hidden: boolean;
  hasConfirmation?: boolean;
}) {
  const safeScore = hidden ? null : (health?.score ?? null);
  const state = resolveHealthCharacterState(safeScore, hidden);
  const meta = healthStateMeta[state];
  const explanation = summaryExplanation(health, hidden);

  const keyMetrics =
    !hidden && health
      ? health.metrics.filter((metric) => highlightedKeys.has(metric.key))
      : [];

  return (
    <section
      aria-labelledby="saude-home-titulo"
      className="workspace-panel relative overflow-hidden"
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4 sm:items-center">
          <HealthCharacter state={state} size={68} />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="saude-home-titulo"
                className="text-lg font-semibold tracking-tight sm:text-xl"
              >
                Saúde financeira
              </h2>
              <Badge tone={meta.tone} dot>
                {meta.label}
              </Badge>
            </div>

            {hidden ? (
              <p className="text-2xl leading-none font-semibold tracking-tight tabular-nums">
                <MaskedValue />
              </p>
            ) : safeScore !== null ? (
              <div className="flex items-baseline gap-2">
                <p className="text-3xl leading-none font-semibold tracking-[-0.04em] tabular-nums sm:text-4xl">
                  <AnimatedNumber value={safeScore} format="integer" />
                </p>
                <span className="text-sm font-medium text-muted-foreground">
                  de 100 pontos
                </span>
              </div>
            ) : (
              <p className="text-sm font-medium text-muted-foreground">
                {health
                  ? `Análise parcial · ${health.comparableMonths} de 3 meses fechados`
                  : "Avaliação indisponível"}
              </p>
            )}

            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {explanation}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-end">
          <Link
            href="/app/saude"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border bg-background px-4 text-sm font-medium text-foreground touch-manipulation hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.98]"
          >
            Ver análise completa
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          {!hidden && health && safeScore === null && !hasConfirmation && (
            <Link
              href="/app/configuracoes#obrigacoes"
              className="inline-flex min-h-9 items-center gap-1 rounded-control px-2 text-xs font-medium text-accent-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              Confirmar obrigações (30 dias)
            </Link>
          )}
        </div>
      </div>

      {!hidden && safeScore !== null && (
        <div
          aria-hidden="true"
          className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className="h-full rounded-full motion-safe:transition-[width] motion-safe:duration-[var(--duration-slow)] motion-safe:ease-[var(--ease-standard)]"
            style={{
              width: `${Math.max(4, Math.min(100, safeScore))}%`,
              backgroundColor: meta.surface,
            }}
          />
        </div>
      )}

      {!hidden && keyMetrics.length > 0 && (
        <dl className="mt-5 grid grid-cols-2 gap-2.5 border-t border-border pt-4 lg:grid-cols-4">
          {keyMetrics.map((metric) => (
            <div
              key={metric.key}
              className="min-w-0 rounded-xl bg-background px-3.5 py-3"
            >
              <dt className="truncate text-xs font-medium text-muted-foreground">
                {metric.label}
              </dt>
              <dd className="mt-1 text-base font-semibold tracking-tight tabular-nums sm:text-lg">
                {metric.value === null ? (
                  <span className="text-sm font-medium text-muted-foreground">
                    Indisponível
                  </span>
                ) : metric.unit === "BRL" ? (
                  <AnimatedNumber value={metric.value} format="currency" />
                ) : metric.unit === "%" ? (
                  <AnimatedNumber
                    value={metric.value}
                    format="percent"
                    maximumFractionDigits={1}
                  />
                ) : (
                  <AnimatedNumber
                    value={metric.value}
                    format="number"
                    maximumFractionDigits={1}
                    suffix=" meses"
                  />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
