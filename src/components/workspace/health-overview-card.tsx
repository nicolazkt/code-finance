import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Badge } from "@/components/ui/badge";
import { MaskedValue } from "@/app/app/money-visibility";
import { buildHealthAttentionUrl } from "@/domain/finance/classification-confidence.mts";
import type {
  ClarificationSummary,
  financialHealth,
} from "@/domain/finance/experience-health.mts";
import { cn } from "@/lib/utils";
import {
  HealthCharacter,
  healthStateMeta,
  resolveHealthCharacterState,
} from "./health-character";

type HealthResult = ReturnType<typeof financialHealth>;

const primaryPriority = ["saving", "reserve", "balance", "liquidity"];

function conciseExplanation(
  health: HealthResult | null,
  hidden: boolean,
  availableCount: number,
) {
  if (hidden) {
    return "A pontuação e os indicadores permanecem protegidos enquanto os valores estiverem ocultos.";
  }
  if (!health) {
    return "Não foi possível consultar a avaliação agora. Tente recarregar a página.";
  }
  if (health.assessmentState === "insufficient" || health.score === null) {
    if (availableCount > 0) {
      return `${availableCount} de ${health.metrics.length} indicadores já calculados. A nota estimada será liberada conforme o histórico fechar.`;
    }
    return `Acompanhamos ${health.comparableMonths} de 3 meses fechados para liberar a avaliação automática.`;
  }
  if (
    health.assessmentState === "estimated" &&
    health.scoreBandCrossesTier &&
    health.rangeMinLabel &&
    health.rangeMaxLabel
  ) {
    return `Os indicadores conhecidos sugerem uma situação entre ${health.rangeMinLabel.toLowerCase()} e ${health.rangeMaxLabel.toLowerCase()}, considerando lançamentos provisórios ou a esclarecer.`;
  }
  if (health.score >= 85) {
    return "Margem, liquidez e compromissos mostram uma base financeira consistente no recorte recente.";
  }
  if (health.score >= 70) {
    return "Bom equilíbrio entre renda, despesas e reserva, com espaço para ajustes pontuais.";
  }
  if (health.score >= 45) {
    return "Estrutura financeira em evolução. Vale acompanhar sua margem mensal e a reserva.";
  }
  return "Alguns indicadores pedem cuidado próximo. Abra a análise completa para ver onde agir primeiro.";
}

export function HealthOverviewCard({
  health,
  hidden,
  hasAmbiguousBalances,
  clarification,
  historyFrom,
  historyThrough,
  className,
}: {
  health: HealthResult | null;
  hidden: boolean;
  hasConfirmation?: boolean;
  hasAmbiguousBalances?: boolean;
  clarification?: ClarificationSummary | null;
  historyFrom?: string | null;
  historyThrough?: string | null;
  className?: string;
}) {
  const safeScore = hidden ? null : (health?.score ?? null);
  const safeRange = hidden ? null : (health?.scoreRange ?? null);
  const state = resolveHealthCharacterState(safeScore, hidden);
  const meta = healthStateMeta[state];

  const availableMetrics =
    !hidden && health
      ? health.metrics.filter((metric) => metric.value !== null)
      : [];
  const availableCount = availableMetrics.length;
  const totalMetrics = health?.metrics.length ?? 6;
  const explanation = conciseExplanation(health, hidden, availableCount);

  // Minimalist composition: surface only the 2 highest-signal calculated metrics.
  const keyMetrics =
    !hidden && health
      ? [...health.metrics]
          .sort((a, b) => {
            const aAvail = a.value !== null ? 0 : 1;
            const bAvail = b.value !== null ? 0 : 1;
            if (aAvail !== bAvail) return aAvail - bAvail;
            const aPref = primaryPriority.indexOf(a.key);
            const bPref = primaryPriority.indexOf(b.key);
            return (aPref === -1 ? 99 : aPref) - (bPref === -1 ? 99 : bPref);
          })
          .slice(0, 2)
      : [];

  const unresolvedCount =
    !hidden && clarification
      ? clarification.unresolvedOutflowsCount +
        clarification.unresolvedInflowsCount
      : 0;

  // Qualitative badge never claims definitive "Sólida" if the uncertainty band crosses tiers.
  const qualitativeBadgeLabel =
    !hidden &&
    health?.assessmentState === "estimated" &&
    health.scoreBandCrossesTier &&
    health.rangeMinLabel &&
    health.rangeMaxLabel
      ? `${health.rangeMinLabel} a ${health.rangeMaxLabel}`
      : meta.label;

  const qualitativeTone =
    !hidden &&
    health?.assessmentState === "estimated" &&
    health.scoreBandCrossesTier
      ? "accent"
      : meta.tone;

  // Exact period + predicate link so clicking "Esclarecer X lançamentos" matches 1:1.
  const clarifyHref =
    unresolvedCount > 0 && historyFrom && historyThrough
      ? buildHealthAttentionUrl(historyFrom, historyThrough, "health")
      : null;

  return (
    <section
      aria-labelledby="saude-home-titulo"
      className={cn(
        "workspace-panel relative flex h-full flex-col justify-between gap-4 overflow-hidden",
        className,
      )}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <HealthCharacter state={state} size={56} />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2
                  id="saude-home-titulo"
                  className="text-lg font-semibold tracking-tight"
                >
                  Saúde financeira
                </h2>
                <Badge tone={qualitativeTone} dot>
                  {qualitativeBadgeLabel}
                </Badge>
              </div>
              {hidden ? (
                <p className="text-2xl leading-none font-semibold tracking-tight tabular-nums">
                  <MaskedValue />
                </p>
              ) : safeScore !== null ? (
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <p className="text-3xl leading-none font-semibold tracking-[-0.04em] tabular-nums">
                    <AnimatedNumber value={safeScore} format="integer" />
                  </p>
                  <span className="text-xs font-medium text-muted-foreground sm:text-sm">
                    / 100
                  </span>
                  <span className="text-xs text-muted-foreground">
                    ·{" "}
                    {health?.assessmentState === "consolidated"
                      ? "Consolidada"
                      : safeRange
                        ? `Estimada (${safeRange.min}–${safeRange.max})`
                        : "Estimada"}
                  </span>
                </div>
              ) : (
                <p className="text-xs font-medium text-muted-foreground sm:text-sm">
                  {health
                    ? `Dados insuficientes · ${availableCount}/${totalMetrics} indicadores`
                    : "Avaliação indisponível"}
                </p>
              )}
            </div>
          </div>

          <Link
            href="/app/saude"
            aria-label="Ver análise completa de saúde financeira"
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-control border border-border bg-background px-3 text-xs font-medium text-foreground touch-manipulation hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.98] sm:text-sm"
          >
            <span className="hidden sm:inline">Análise completa</span>
            <span className="sm:hidden">Detalhes</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>

        <p className="text-sm leading-relaxed text-muted-foreground">
          {explanation}
        </p>
      </div>

      {!hidden && keyMetrics.length > 0 && (
        <div className="space-y-2.5 border-t border-border pt-3.5">
          <dl className="grid grid-cols-2 gap-2.5">
            {keyMetrics.map((metric) => (
              <div
                key={metric.key}
                className="min-w-0 rounded-xl bg-background px-3.5 py-2.5"
              >
                <dt className="truncate text-xs font-medium text-muted-foreground">
                  {metric.label}
                </dt>
                <dd className="mt-0.5 text-base font-semibold tracking-tight tabular-nums sm:text-lg">
                  {metric.value === null ? (
                    <span className="text-xs font-medium text-muted-foreground">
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

          {(hasAmbiguousBalances ||
            (clarifyHref &&
              health &&
              health.coverage.monetaryPercent < 90)) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5">
              {hasAmbiguousBalances && (
                <Link
                  href="/app/contas"
                  className="inline-flex min-h-9 items-center gap-1 rounded-control text-xs font-medium text-accent-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Confirmar saldos e investimentos
                  <ArrowUpRight size={13} aria-hidden="true" />
                </Link>
              )}
              {clarifyHref &&
                health &&
                health.coverage.monetaryPercent < 90 && (
                  <Link
                    href={clarifyHref}
                    className="inline-flex min-h-9 items-center gap-1 rounded-control text-xs font-medium text-accent-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    Esclarecer {unresolvedCount}{" "}
                    {unresolvedCount === 1 ? "lançamento" : "lançamentos"}
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </Link>
                )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
