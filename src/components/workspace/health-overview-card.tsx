import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Badge } from "@/components/ui/badge";
import {
  NANCE_IDENTITY,
  NanceAvatar,
  nanceHealthVoice,
  nanceStateMeta,
  resolveNanceState,
  type HealthResult,
} from "@/components/workspace/nance";
import { buildHealthAttentionUrl } from "@/domain/finance/classification-confidence.mts";
import type {
  ClarificationSummary,
  ExpenseEstimate,
} from "@/domain/finance/experience-health.mts";
import { cn } from "@/lib/utils";
import { MaskedValue } from "@/app/app/money-visibility";

type CompactMetric = {
  key: string;
  label: string;
  value: string | null;
  unit: "%" | "meses" | "BRL";
};

function selectBalancedMetrics(
  health: HealthResult | null,
  habitualExpense: string | null,
): CompactMetric[] {
  if (!health) return [];
  const byKey = new Map(health.metrics.map((metric) => [metric.key, metric]));
  const saving = byKey.get("saving");
  const reserve = byKey.get("reserve");
  const obligations = byKey.get("obligations");
  const balance = byKey.get("balance");
  const recurring = byKey.get("recurring");

  const candidates: CompactMetric[] = [
    {
      key: "saving",
      label: "Poupança",
      value: saving?.value ?? null,
      unit: "%",
    },
    {
      key: "reserve",
      label: "Reserva",
      value: reserve?.value ?? null,
      unit: "meses",
    },
    habitualExpense !== null
      ? {
          key: "habitual",
          label: "Gasto habitual",
          value: habitualExpense,
          unit: "BRL",
        }
      : {
          key: "balance",
          label: "Gasto sobre renda",
          value: balance?.value ?? null,
          unit: "%",
        },
    obligations && obligations.value !== null
      ? {
          key: "obligations",
          label: "Comprometimento",
          value: obligations.value,
          unit: "%",
        }
      : recurring && recurring.value !== null
        ? {
            key: "recurring",
            label: "Recorrentes",
            value: recurring.value,
            unit: "%",
          }
        : {
            key: "obligations",
            label: "Comprometimento",
            value: obligations?.value ?? null,
            unit: "%",
          },
  ];

  return candidates.slice(0, 4);
}

export function HealthOverviewCard({
  health,
  expenseEstimate,
  hidden,
  hasAmbiguousBalances,
  clarification,
  historyFrom,
  historyThrough,
  className,
}: {
  health: HealthResult | null;
  expenseEstimate?: ExpenseEstimate | null;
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
  const state = resolveNanceState(safeScore, hidden);
  const meta = nanceStateMeta[state];

  const availableMetrics =
    !hidden && health
      ? health.metrics.filter((metric) => metric.value !== null)
      : [];
  const availableCount = availableMetrics.length;
  const totalMetrics = health?.metrics.length ?? 6;
  const explanation = nanceHealthVoice(health, hidden, availableCount);

  const compactMetrics = hidden
    ? []
    : selectBalancedMetrics(
        health,
        expenseEstimate?.netExpenseReference ?? null,
      );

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
        "workspace-panel relative flex h-full min-w-0 flex-col justify-between gap-3.5 overflow-hidden",
        className,
      )}
    >
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <NanceAvatar state={state} size={52} />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2
                  id="saude-home-titulo"
                  className="text-base font-semibold tracking-tight sm:text-lg"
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
                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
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
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-control border border-border bg-background px-2.5 text-xs font-medium text-foreground touch-manipulation hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.98] sm:px-3 sm:text-sm"
          >
            <span className="hidden sm:inline">Análise completa</span>
            <span className="sm:hidden">Análise</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
          {explanation}
        </p>
      </div>

      {!hidden && compactMetrics.length > 0 && (
        <div className="space-y-2.5 border-t border-border pt-3">
          <dl className="grid grid-cols-2 gap-2">
            {compactMetrics.map((metric) => (
              <div
                key={metric.key}
                className="min-w-0 rounded-xl bg-background px-3 py-2"
              >
                <dt className="truncate text-[0.72rem] font-medium text-muted-foreground">
                  {metric.label}
                </dt>
                <dd className="mt-0.5 truncate text-sm font-semibold tracking-tight tabular-nums sm:text-base">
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

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {health && (
              <span className="tabular-nums">
                {NANCE_IDENTITY.name} · cobertura{" "}
                {health.coverage.monetaryPercent}% ({availableCount}/
                {totalMetrics})
              </span>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {hasAmbiguousBalances && (
                <Link
                  href="/app/contas"
                  className="inline-flex min-h-8 items-center gap-1 rounded-control font-medium text-accent-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Confirmar saldos
                  <ArrowUpRight size={12} aria-hidden="true" />
                </Link>
              )}
              {clarifyHref &&
                health &&
                health.coverage.monetaryPercent < 90 && (
                  <Link
                    href={clarifyHref}
                    className="inline-flex min-h-8 items-center gap-1 rounded-control font-medium text-accent-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    Esclarecer {unresolvedCount}
                    <ArrowUpRight size={12} aria-hidden="true" />
                  </Link>
                )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
