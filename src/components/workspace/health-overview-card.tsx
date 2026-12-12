import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Badge } from "@/components/ui/badge";
import { MaskedValue } from "@/app/app/money-visibility";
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

const defaultPriority = ["saving", "balance", "reserve", "liquidity"];

const assessmentMeta = {
  consolidated: {
    label: "Avaliação consolidada",
    tone: "positive" as const,
  },
  estimated: {
    label: "Avaliação estimada",
    tone: "accent" as const,
  },
  insufficient: {
    label: "Dados insuficientes",
    tone: "neutral" as const,
  },
};

function summaryExplanation(
  health: HealthResult | null,
  hidden: boolean,
  availableCount: number,
) {
  if (hidden) {
    return "Os indicadores, a pontuação e a classificação permanecem protegidos enquanto os valores estiverem ocultos.";
  }
  if (!health) {
    return "Não foi possível consultar a avaliação financeira agora. Tente recarregar a página.";
  }
  if (health.assessmentState === "insufficient" || health.score === null) {
    if (availableCount > 0) {
      return `${availableCount} de ${health.metrics.length} indicadores já calculados. Conforme a cobertura histórica avança, a pontuação estimada é liberada automaticamente.`;
    }
    return `Acompanhamos ${health.comparableMonths} de 3 meses fechados. Os indicadores aparecerão aqui conforme a cobertura avançar.`;
  }
  const estimatedPrefix =
    health.assessmentState === "estimated"
      ? `Nota sobre os componentes conhecidos (${health.coverage.weightPercent}% dos pesos). `
      : "";
  if (health.score >= 85) {
    return `${estimatedPrefix}Suas margens, liquidez e compromissos mostram uma base financeira consistente no recorte recente.`;
  }
  if (health.score >= 70) {
    return `${estimatedPrefix}O equilíbrio entre renda, despesas e reserva está saudável, com espaço para ajustes pontuais.`;
  }
  if (health.score >= 45) {
    return `${estimatedPrefix}A estrutura financeira está evoluindo. Vale acompanhar a margem mensal e a evolução da reserva.`;
  }
  return `${estimatedPrefix}Alguns indicadores pedem cuidado próximo. Consulte a análise completa para ver onde agir primeiro.`;
}

export function HealthOverviewCard({
  health,
  hidden,
  hasAmbiguousBalances,
  clarification,
  className,
}: {
  health: HealthResult | null;
  hidden: boolean;
  hasConfirmation?: boolean;
  hasAmbiguousBalances?: boolean;
  clarification?: ClarificationSummary | null;
  className?: string;
}) {
  const safeScore = hidden ? null : (health?.score ?? null);
  const safeRange = hidden ? null : (health?.scoreRange ?? null);
  const state = resolveHealthCharacterState(safeScore, hidden);
  const meta = healthStateMeta[state];
  const assessment =
    !hidden && health ? assessmentMeta[health.assessmentState] : null;

  const availableMetrics =
    !hidden && health
      ? health.metrics.filter((metric) => metric.value !== null)
      : [];
  const availableCount = availableMetrics.length;
  const totalMetrics = health?.metrics.length ?? 6;
  const explanation = summaryExplanation(health, hidden, availableCount);

  // Prioritize calculated metrics first so the user always sees actionable numbers.
  const keyMetrics =
    !hidden && health
      ? [...health.metrics]
          .sort((a, b) => {
            const aAvail = a.value !== null ? 0 : 1;
            const bAvail = b.value !== null ? 0 : 1;
            if (aAvail !== bAvail) return aAvail - bAvail;
            const aPref = defaultPriority.indexOf(a.key);
            const bPref = defaultPriority.indexOf(b.key);
            return (aPref === -1 ? 99 : aPref) - (bPref === -1 ? 99 : bPref);
          })
          .slice(0, 4)
      : [];

  const unresolvedCount =
    !hidden && clarification
      ? clarification.unresolvedOutflowsCount +
        clarification.unresolvedInflowsCount
      : 0;

  // Contextual high-impact actions only — never an exhaustive admin checklist.
  const nextActions: { href: string; label: string }[] = [];
  if (!hidden && health && health.assessmentState !== "consolidated") {
    if (hasAmbiguousBalances) {
      nextActions.push({
        href: "/app/contas",
        label: "Confirmar saldos e investimentos",
      });
    }
    if (unresolvedCount > 0 && health.coverage.monetaryPercent < 95) {
      nextActions.push({
        href: "/app/transacoes?review=PENDING",
        label: `Esclarecer ${unresolvedCount} ${unresolvedCount === 1 ? "lançamento" : "lançamentos"}`,
      });
    }
  }

  return (
    <section
      aria-labelledby="saude-home-titulo"
      className={cn(
        "workspace-panel relative flex h-full flex-col justify-between gap-4 overflow-hidden",
        className,
      )}
    >
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <HealthCharacter state={state} size={58} />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2
                  id="saude-home-titulo"
                  className="text-lg font-semibold tracking-tight"
                >
                  Saúde financeira
                </h2>
                <Badge tone={meta.tone} dot>
                  {meta.label}
                </Badge>
                {assessment && health?.assessmentState !== "insufficient" && (
                  <Badge tone={assessment.tone}>{assessment.label}</Badge>
                )}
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
                    / 100 pontos
                  </span>
                  {safeRange && (
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                      (faixa {safeRange.min}–{safeRange.max})
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-xs font-medium text-muted-foreground sm:text-sm">
                  {health
                    ? `Dados insuficientes · ${availableCount} de ${totalMetrics} indicadores · ${health.comparableMonths}/3 meses`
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

        {!hidden && health && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Cobertura dos dados:{" "}
                <strong className="font-semibold text-foreground tabular-nums">
                  {health.coverage.monetaryPercent}%
                </strong>{" "}
                do valor · {availableCount}/{totalMetrics} indicadores
              </span>
              <span className="tabular-nums">
                {health.comparableMonths}{" "}
                {health.comparableMonths === 1 ? "mês" : "meses"} fechados
              </span>
            </div>
            <div
              aria-hidden="true"
              className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
            >
              <div
                className="h-full rounded-full motion-safe:transition-[width] motion-safe:duration-[var(--duration-slow)] motion-safe:ease-[var(--ease-standard)]"
                style={{
                  width:
                    safeScore !== null
                      ? `${Math.max(4, Math.min(100, safeScore))}%`
                      : `${Math.max(8, Math.min(100, health.coverage.monetaryPercent))}%`,
                  backgroundColor: meta.surface,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {!hidden && keyMetrics.length > 0 && (
        <div className="space-y-3 border-t border-border pt-3.5">
          <dl className="grid grid-cols-2 gap-2">
            {keyMetrics.map((metric) => (
              <div
                key={metric.key}
                className="min-w-0 rounded-xl bg-background px-3 py-2.5"
              >
                <dt className="truncate text-[0.72rem] font-medium text-muted-foreground">
                  {metric.label}
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tracking-tight tabular-nums sm:text-base">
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

          {nextActions.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
              {nextActions.slice(0, 2).map((action) => (
                <Link
                  key={action.href}
                  href={action.href}
                  className="inline-flex min-h-9 items-center gap-1 rounded-control text-xs font-medium text-accent-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {action.label}
                  <ArrowUpRight size={13} aria-hidden="true" />
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
