"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Info,
  Layers,
  PieChart as PieChartIcon,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Badge } from "@/components/ui/badge";
import { InstitutionBadge } from "@/components/workspace/institution-badge";
import { NanceInsight } from "@/components/workspace/nance-insight";
import { PeriodToolbar } from "@/components/workspace/period-toolbar";
import type { CdbRetrospectiveResult } from "@/domain/finance/cdb-retrospective.mts";
import type {
  AllocationSlice,
  ForeignExposureItem,
  MaturityBucketKey,
  MaturityItem,
  MonthlyGainPoint,
  PortfolioEvolutionPoint,
  PositionPerformance,
} from "@/domain/finance/investments-analytics.mts";
import {
  computeAdaptiveYDomain,
  investmentPeriodPresets,
  type InvestmentPeriodKey,
  type ResolvedInvestmentPeriod,
} from "@/domain/finance/investments-period.mts";
import type { BenchmarkSeriesResult } from "@/server/data/market-benchmarks.mts";
import { cn } from "@/lib/utils";
import { InvestmentSimulator } from "./investment-simulator";

export type InvestmentWorkspaceTab = "overview" | "portfolio" | "analytics";

export type SerializedPositionItem = {
  id: string;
  name: string;
  classLabel: string;
  dateLabel: string | null;
  catalogNote: string | null;
  balanceLabel: string;
  currency: string | null;
  performance: PositionPerformance | null;
};

export type SerializedInstitutionGroup = {
  id: string;
  name: string;
  coverageLabel: string;
  positions: SerializedPositionItem[];
};

export type InvestmentsWorkspaceProps = {
  period: ResolvedInvestmentPeriod;
  todayIso: string;
  observedCoverageLabel: string | null;
  calculatedRangeLabel: string | null;
  usedOpeningAnchor: boolean;
  selectedInstitutionId: string | null;
  selectedInstitutionLabel: string | null;
  institutions: { id: string; label: string }[];
  totalBalance: string | null;
  includedPositions: number;
  totalPositions: number;
  dateRangeLabel: string | null;
  undatedCount: number;
  capitalSource: "movements" | "original_amount" | "unavailable";
  netInvestedCapital: string | null;
  originalCapitalTotal: string | null;
  originalCapitalCoverageCount: number;
  periodNetFlows: string | null;
  returnWindow: { fromIso: string; toIso: string } | null;
  nominalGain: string | null;
  returnPercent: number | null;
  returnMethodology:
    "modified_dietz" | "original_capital" | "provider_profit" | "unavailable";
  returnLimitationNote: string;
  closedPositions: number;
  staleOrUnavailablePositions: number;
  evolution: PortfolioEvolutionPoint[];
  monthlyGains: MonthlyGainPoint[];
  monthlyGainsGaps: string[];
  hasEligibleCdb?: boolean;
  estimationEnabled?: boolean;
  estimatedRetrospective?: CdbRetrospectiveResult | null;
  cdi: BenchmarkSeriesResult | null;
  cdiScope: "period" | "12m" | null;
  ipca: BenchmarkSeriesResult | null;
  ipcaScope: "period" | "12m" | null;
  cdi12mPercent: number | null;
  ipca12mPercent: number | null;
  byClass: AllocationSlice[];
  byInstitution: AllocationSlice[];
  concentration: {
    level: "diversified" | "moderate" | "concentrated" | "unavailable";
    hhi: number | null;
    topAsset: { name: string; amount: string; percent: number } | null;
    topInstitution: { name: string; amount: string; percent: number } | null;
  };
  liquidity: {
    confirmedImmediateAmount: string;
    potentiallyWithdrawableAmount: string;
    confirmedAtMaturityAmount: string;
    uninformedAmount: string;
    confirmedImmediatePercent: number;
  };
  maturities: {
    buckets: Record<MaturityBucketKey, { count: number; amount: string }>;
    upcoming: MaturityItem[];
  };
  foreignExposure: ForeignExposureItem[];
  groups: SerializedInstitutionGroup[];
};

const brlFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const compactBrlFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

const DONUT_COLORS = [
  "#0048F5",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#06B6D4",
  "#EC4899",
  "#64748B",
];

function fmtBrl(value: string | number | null): string {
  if (value === null || value === undefined) return "—";
  const num = Number(value);
  return Number.isFinite(num) ? brlFmt.format(num) : "—";
}

function fmtSignedPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2).replace(".", ",")}%`;
}

const CHART_TOOLTIP_CONTENT_STYLE = {
  backgroundColor: "var(--surface)",
  borderColor: "var(--border)",
  borderWidth: "1px",
  borderStyle: "solid",
  borderRadius: "0.75rem",
  color: "var(--foreground)",
  fontSize: "0.75rem",
  boxShadow: "var(--shadow-panel)",
  padding: "0.5rem 0.75rem",
  maxWidth: "min(15rem, calc(100vw - 2rem))",
  whiteSpace: "normal" as const,
} as const;

const CHART_TOOLTIP_LABEL_STYLE = {
  color: "var(--muted-foreground)",
  fontWeight: 600,
  marginBottom: "0.2rem",
} as const;

const CHART_TOOLTIP_ITEM_STYLE = {
  color: "var(--foreground)",
  fontWeight: 500,
  padding: "0.1rem 0",
} as const;

const CHART_TOOLTIP_WRAPPER_STYLE = {
  zIndex: 30,
  pointerEvents: "none" as const,
  maxWidth: "calc(100vw - 2rem)",
};

const BAR_CURSOR_STYLE = {
  fill: "var(--foreground)",
  fillOpacity: 0.06,
  stroke: "none",
  radius: 8,
} as const;

const LINE_CURSOR_STYLE = {
  stroke: "var(--muted-foreground)",
  strokeOpacity: 0.35,
  strokeWidth: 1.25,
  strokeDasharray: "3 3",
} as const;

function buildInvestmentsHref(
  periodKey: InvestmentPeriodKey,
  institutionId: string | null,
  custom?: { fromIso: string; toIso: string },
  estimationEnabled?: boolean,
) {
  const params = new URLSearchParams();
  if (periodKey === "custom" && custom) {
    params.set("inicio", custom.fromIso);
    params.set("fim", custom.toIso);
  } else if (periodKey !== "all") {
    params.set("periodo", periodKey);
  }
  if (institutionId) params.set("institution", institutionId);
  if (estimationEnabled) params.set("estimativa", "1");
  const qs = params.toString();
  return qs ? `/app/investimentos?${qs}` : "/app/investimentos";
}

function formatDayShort(iso: string) {
  const [, m, d] = iso.split("-");
  return d && m ? `${d}/${m}` : iso;
}

const MONTH_ABBR = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

function formatYmShort(ym: string) {
  const [yy, mm] = ym.split("-");
  const idx = Number(mm) - 1;
  return yy && idx >= 0 && idx < 12 ? `${MONTH_ABBR[idx]}/${yy.slice(2)}` : ym;
}

function formatBrToMonthShort(brDate: string) {
  const [, mm, yyyy] = brDate.split("/");
  const idx = Number(mm) - 1;
  return yyyy && idx >= 0 && idx < 12
    ? `${MONTH_ABBR[idx]}/${yyyy.slice(2)}`
    : brDate;
}

export function InvestmentsWorkspace(props: InvestmentsWorkspaceProps) {
  const router = useRouter();
  const [isTogglingEstimation, startEstimationTransition] = useTransition();
  const [tab, setTab] = useState<InvestmentWorkspaceTab>("overview");
  const [distributionMode, setDistributionMode] = useState<
    "class" | "institution"
  >("class");
  const gradientId = useId().replace(/:/g, "");

  const estimationEnabled = Boolean(props.estimationEnabled);
  const est = props.estimatedRetrospective ?? null;
  const hasEstimatedCdb = Boolean(
    est?.available &&
    (est.evolution.length >= 2 || est.monthlyGains.length >= 1),
  );
  const estimatedActive = estimationEnabled && hasEstimatedCdb;
  const showEstimationControl = Boolean(
    props.hasEligibleCdb || estimationEnabled,
  );
  const validatedWindowLabel =
    est?.calibration.validatedFromIso && est.calibration.validatedToIso
      ? est.calibration.validatedFromIso === est.calibration.validatedToIso
        ? formatDayShort(est.calibration.validatedFromIso)
        : `${formatDayShort(est.calibration.validatedFromIso)} a ${formatDayShort(est.calibration.validatedToIso)}`
      : null;

  const hasNetCapitalSeries = props.evolution.some(
    (pt) => pt.cumulativeNetCapital !== null,
  );
  const evolutionData = (() => {
    if (!estimatedActive || !est) {
      return props.evolution.map((pt) => ({
        label: formatDayShort(pt.dateIso),
        dateIso: pt.dateIso,
        patrimony: Number(pt.patrimony) as number | null,
        capital:
          pt.cumulativeNetCapital !== null
            ? Number(pt.cumulativeNetCapital)
            : null,
        estimated: null as number | null,
      }));
    }
    const byDate = new Map<
      string,
      {
        label: string;
        dateIso: string;
        patrimony: number | null;
        capital: number | null;
        estimated: number | null;
      }
    >();
    for (const pt of est.evolution) {
      byDate.set(pt.dateIso, {
        label: formatDayShort(pt.dateIso),
        dateIso: pt.dateIso,
        patrimony: null,
        capital: null,
        estimated: Number(pt.estimatedPatrimony),
      });
    }
    for (const pt of props.evolution) {
      const existing = byDate.get(pt.dateIso);
      byDate.set(pt.dateIso, {
        label: formatDayShort(pt.dateIso),
        dateIso: pt.dateIso,
        patrimony: Number(pt.patrimony),
        capital:
          pt.cumulativeNetCapital !== null
            ? Number(pt.cumulativeNetCapital)
            : null,
        estimated: existing?.estimated ?? null,
      });
    }
    return [...byDate.values()].sort((a, b) =>
      a.dateIso.localeCompare(b.dateIso),
    );
  })();

  const evolutionValues = evolutionData.flatMap((d) =>
    [d.patrimony, d.capital, d.estimated].filter(
      (v): v is number => v !== null && Number.isFinite(v),
    ),
  );
  const { domain: evolutionYDomain, isAdaptiveZoom } =
    computeAdaptiveYDomain(evolutionValues);

  // Merge real computed monthly gains with missing gap months (and optionally separated estimated CDB months)
  const monthlyChartRows = (() => {
    const observedRows = props.monthlyGains.map((m) => ({
      monthKey: m.monthKey,
      label: m.label,
      gain: Number(m.gain) as number | null,
      returnPercent: m.returnPercent,
      status: m.status as
        "closed" | "partial" | "gap" | "estimated_closed" | "estimated_partial",
      source: "observed" as "observed" | "estimated" | "gap",
      rangeLabel: `${formatDayShort(m.startDateIso)}–${formatDayShort(m.endDateIso)}`,
    }));
    const observedKeys = new Set(observedRows.map((r) => r.monthKey));

    if (estimatedActive && est && est.monthlyGains.length > 0) {
      const estimatedRows = est.monthlyGains
        .filter((m) => !observedKeys.has(m.monthKey))
        .map((m) => ({
          monthKey: m.monthKey,
          label: m.label,
          gain: Number(m.gain) as number | null,
          returnPercent: m.returnPercent,
          status: m.status as
            | "closed"
            | "partial"
            | "gap"
            | "estimated_closed"
            | "estimated_partial",
          source: "estimated" as "observed" | "estimated" | "gap",
          rangeLabel: `${formatDayShort(m.startDateIso)}–${formatDayShort(m.endDateIso)}`,
        }));
      return [...observedRows, ...estimatedRows].sort((a, b) =>
        a.monthKey.localeCompare(b.monthKey),
      );
    }

    return [
      ...observedRows,
      ...props.monthlyGainsGaps.map((ym) => ({
        monthKey: ym,
        label: formatYmShort(ym),
        gain: null as number | null,
        returnPercent: null as number | null,
        status: "gap" as const,
        source: "gap" as const,
        rangeLabel: "Sem observações",
      })),
    ].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  })();

  const partialMonthlyLabels = props.monthlyGains
    .filter((m) => m.status === "partial")
    .map((m) => m.label);
  const gapMonthlyLabels = props.monthlyGainsGaps.map(formatYmShort);
  const calculatedIntervalCompact = props.returnWindow
    ? `${formatDayShort(props.returnWindow.fromIso)} a ${formatDayShort(props.returnWindow.toIso)}`
    : null;
  const periodFlowNum =
    props.periodNetFlows !== null ? Number(props.periodNetFlows) : null;

  const activeSlices =
    distributionMode === "class" ? props.byClass : props.byInstitution;
  const donutData = activeSlices.map((s, idx) => ({
    name: s.label,
    value: Math.max(0, Number(s.amount)),
    percent: s.percent,
    count: s.count,
    color: DONUT_COLORS[idx % DONUT_COLORS.length]!,
  }));

  const gainNum = props.nominalGain !== null ? Number(props.nominalGain) : null;
  const totalNum = props.totalBalance !== null ? Number(props.totalBalance) : 0;

  // Liquidity stacked bar shares
  const liqImmediate = Number(props.liquidity.confirmedImmediateAmount);
  const liqPot = Number(props.liquidity.potentiallyWithdrawableAmount);
  const liqMat = Number(props.liquidity.confirmedAtMaturityAmount);
  const liqUninf = Number(props.liquidity.uninformedAmount);
  const liqSum = Math.max(0.01, liqImmediate + liqPot + liqMat + liqUninf);

  const concentrationLabel =
    props.concentration.level === "concentrated"
      ? "Concentrada"
      : props.concentration.level === "moderate"
        ? "Moderada"
        : props.concentration.level === "diversified"
          ? "Diversificada"
          : "Indisponível";

  const concentrationTone =
    props.concentration.level === "concentrated"
      ? ("warning" as const)
      : props.concentration.level === "diversified"
        ? ("positive" as const)
        : ("neutral" as const);

  const currentCustomRange =
    props.period.key === "custom" && props.period.fromIso
      ? { fromIso: props.period.fromIso, toIso: props.period.toIso }
      : undefined;

  const periodHiddenParams: [string, string][] = [
    ...(props.selectedInstitutionId
      ? ([["institution", props.selectedInstitutionId]] as [string, string][])
      : []),
    ...(estimationEnabled ? ([["estimativa", "1"]] as [string, string][]) : []),
  ];

  function handleToggleEstimation() {
    const nextHref = buildInvestmentsHref(
      props.period.key,
      props.selectedInstitutionId,
      currentCustomRange,
      !estimationEnabled,
    );
    startEstimationTransition(() => {
      router.replace(nextHref, { scroll: false });
    });
  }

  const isSingleObservedMonth =
    !estimatedActive &&
    props.monthlyGains.length === 1 &&
    props.monthlyGainsGaps.length === 0;
  const singleMonth = isSingleObservedMonth ? props.monthlyGains[0]! : null;
  const estimatedMonthsVisibleCount = estimatedActive
    ? monthlyChartRows.filter((r) => r.source === "estimated").length
    : 0;
  const monthlyObservedSummary =
    estimatedActive && estimatedMonthsVisibleCount > 0
      ? `${monthlyChartRows[0]!.label} a ${monthlyChartRows[monthlyChartRows.length - 1]!.label} · ${props.monthlyGains.length} observado(s) + ${estimatedMonthsVisibleCount} estimado(s) via CDI`
      : props.monthlyGains.length === 0
        ? "Resultado mensal líquido de aportes"
        : props.monthlyGains.length === 1
          ? `${props.monthlyGains[0]!.label} (${formatDayShort(props.monthlyGains[0]!.startDateIso)} a ${formatDayShort(props.monthlyGains[0]!.endDateIso)}) · ${props.monthlyGains[0]!.status === "partial" ? "período parcial" : "mês fechado"}`
          : `${props.monthlyGains[0]!.label} a ${props.monthlyGains[props.monthlyGains.length - 1]!.label} · ${props.monthlyGains.length} meses observados`;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Universal Period Bar at top of Investments */}
      <section
        aria-label="Período de análise dos investimentos"
        className="space-y-2"
      >
        <PeriodToolbar
          ariaLabel="Período dos investimentos"
          size="sm"
          scrollable
          items={investmentPeriodPresets.map((preset) => ({
            key: preset.key,
            label: preset.label,
            href: buildInvestmentsHref(
              preset.key,
              props.selectedInstitutionId,
              undefined,
              estimationEnabled,
            ),
            scroll: false,
          }))}
          activePeriod={props.period.key}
          action="/app/investimentos"
          from={props.period.inputFromIso}
          to={props.period.inputToIso}
          maxDate={props.todayIso}
          hiddenParams={periodHiddenParams}
          className="w-full"
        />

        {/* Requested vs effectively covered interval bar */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[0.72rem] text-muted-foreground">
          <span>
            Período:{" "}
            <strong className="font-medium text-foreground">
              {props.period.label}
            </strong>
            {props.period.key !== "all" &&
              ` (${props.period.requestedRangeLabel})`}
          </span>
          <span aria-hidden="true" className="text-border">
            ·
          </span>
          <span>
            Cobertura observada:{" "}
            <strong className="font-medium text-foreground">
              {props.observedCoverageLabel ?? "Sem observações no recorte"}
            </strong>
          </span>
          {props.calculatedRangeLabel && (
            <>
              <span aria-hidden="true" className="text-border">
                ·
              </span>
              <span>
                Intervalo calculado:{" "}
                <strong className="font-medium text-foreground">
                  {props.calculatedRangeLabel}
                </strong>
              </span>
            </>
          )}
        </div>
      </section>

      {/* Segmented primary tabs: Visão geral · Carteira · Análises */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Áreas de Investimentos"
          className="grid w-full max-w-md grid-cols-3 rounded-2xl border border-border/70 bg-secondary/70 p-1"
        >
          {(
            [
              { key: "overview", label: "Visão geral", Icon: TrendingUp },
              { key: "portfolio", label: "Carteira", Icon: PieChartIcon },
              { key: "analytics", label: "Análises", Icon: BarChart3 },
            ] as const
          ).map(({ key, label, Icon }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(key)}
                className={cn(
                  "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,color,box-shadow,transform] motion-safe:duration-[var(--duration-fast)] motion-safe:active:scale-[0.97] sm:text-sm",
                  active
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon size={15} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Institution filter pills */}
        {props.institutions.length > 1 && (
          <div
            role="navigation"
            aria-label="Filtrar por instituição"
            className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            <Link
              href={buildInvestmentsHref(
                props.period.key,
                null,
                currentCustomRange,
                estimationEnabled,
              )}
              prefetch={false}
              scroll={false}
              className={cn(
                "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                !props.selectedInstitutionId
                  ? "border-primary/40 bg-accent text-accent-foreground"
                  : "border-border/70 bg-surface text-muted-foreground hover:text-foreground",
              )}
            >
              Todas
            </Link>
            {props.institutions.map((inst) => {
              const active = props.selectedInstitutionId === inst.id;
              return (
                <Link
                  key={inst.id}
                  href={buildInvestmentsHref(
                    props.period.key,
                    inst.id,
                    currentCustomRange,
                    estimationEnabled,
                  )}
                  prefetch={false}
                  scroll={false}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors",
                    active
                      ? "border-primary/40 bg-accent text-accent-foreground"
                      : "border-border/70 bg-surface text-muted-foreground hover:text-foreground",
                  )}
                >
                  <InstitutionBadge name={inst.label} size="xs" />
                  <span className="max-w-[9rem] truncate">{inst.label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* TAB 1: VISÃO GERAL */}
      {tab === "overview" && (
        <div
          role="tabpanel"
          className="workspace-tab-panel space-y-4 sm:space-y-5"
        >
          {/* Hero Card: distinguishes current portfolio balance vs historical period metrics */}
          <section className="wealth-hero rounded-[1.5rem] border border-overview-border/70 p-5 text-overview-text sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium tracking-wide text-overview-muted uppercase">
                  Patrimônio atual investido
                  {props.selectedInstitutionLabel
                    ? ` · ${props.selectedInstitutionLabel}`
                    : ""}
                </p>
                <p className="mt-1.5 text-[clamp(1.9rem,7vw,2.75rem)] leading-none font-semibold tracking-[-0.045em] tabular-nums">
                  <AnimatedNumber
                    value={props.totalBalance}
                    currency="BRL"
                    format="currency"
                    unavailable="text"
                  />
                </p>
                {props.includedPositions < props.totalPositions && (
                  <p className="mt-1.5 text-xs text-overview-muted">
                    Total parcial com {props.includedPositions} de{" "}
                    {props.totalPositions} posições em BRL
                  </p>
                )}
              </div>
              {props.returnPercent !== null && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold tabular-nums",
                    props.returnPercent >= 0
                      ? "bg-emerald-400/18 text-emerald-200"
                      : "bg-rose-400/20 text-rose-200",
                  )}
                >
                  {props.returnPercent >= 0 ? (
                    <ArrowUpRight size={14} aria-hidden="true" />
                  ) : (
                    <ArrowDownRight size={14} aria-hidden="true" />
                  )}
                  {fmtSignedPct(props.returnPercent)}
                </span>
              )}
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/12 pt-4 sm:grid-cols-3">
              <div className="min-w-0">
                <dt className="text-[0.72rem] font-medium text-overview-muted">
                  {props.capitalSource === "movements"
                    ? "Aportes líquidos"
                    : props.capitalSource === "original_amount"
                      ? "Capital original"
                      : "Capital aplicado"}
                </dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums sm:text-lg">
                  {props.capitalSource === "movements" && periodFlowNum !== null
                    ? `${periodFlowNum > 0 ? "+" : ""}${brlFmt.format(periodFlowNum)}`
                    : fmtBrl(
                        props.capitalSource === "original_amount"
                          ? props.originalCapitalTotal
                          : props.netInvestedCapital,
                      )}
                </dd>
                {props.capitalSource === "movements" &&
                  calculatedIntervalCompact && (
                    <p className="mt-0.5 text-[0.68rem] text-overview-muted">
                      calculado de {calculatedIntervalCompact}
                    </p>
                  )}
                {props.capitalSource === "original_amount" &&
                  props.originalCapitalCoverageCount <
                    props.includedPositions && (
                    <p className="mt-0.5 text-[0.68rem] text-overview-muted">
                      em {props.originalCapitalCoverageCount} de{" "}
                      {props.includedPositions} posições
                    </p>
                  )}
              </div>
              <div className="min-w-0">
                <dt className="text-[0.72rem] font-medium text-overview-muted">
                  {props.returnMethodology === "modified_dietz"
                    ? "Rendimento no período"
                    : props.returnMethodology === "original_capital" ||
                        props.returnMethodology === "provider_profit"
                      ? "Rendimento acumulado atual"
                      : "Rendimento no período"}
                </dt>
                <dd
                  className={cn(
                    "mt-0.5 text-base font-semibold tabular-nums sm:text-lg",
                    gainNum !== null &&
                      (gainNum >= 0 ? "text-emerald-200" : "text-rose-200"),
                  )}
                >
                  {gainNum !== null
                    ? `${gainNum > 0 ? "+" : ""}${brlFmt.format(gainNum)}`
                    : "—"}
                </dd>
                {(props.returnMethodology === "original_capital" ||
                  props.returnMethodology === "provider_profit") && (
                  <p className="mt-0.5 text-[0.68rem] text-overview-muted">
                    {props.returnMethodology === "original_capital"
                      ? "referência vs. valor original"
                      : "referência acumulada da instituição"}
                  </p>
                )}
              </div>
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <dt className="text-[0.72rem] font-medium text-overview-muted">
                  {props.returnMethodology === "modified_dietz"
                    ? "Rentabilidade no período"
                    : props.returnMethodology === "original_capital" ||
                        props.returnMethodology === "provider_profit"
                      ? "Rentabilidade acumulada atual"
                      : "Rentabilidade no período"}
                </dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums sm:text-lg">
                  {fmtSignedPct(props.returnPercent)}
                </dd>
                {props.returnMethodology === "modified_dietz" &&
                  calculatedIntervalCompact && (
                    <p className="mt-0.5 text-[0.68rem] text-overview-muted">
                      {calculatedIntervalCompact}
                    </p>
                  )}
              </div>
            </dl>
          </section>

          {/* Charts grid: Patrimony Evolution + Month-by-month Gains */}
          {showEstimationControl && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <button
                type="button"
                aria-pressed={estimationEnabled}
                aria-busy={isTogglingEstimation}
                disabled={isTogglingEstimation}
                onClick={handleToggleEstimation}
                className={cn(
                  "inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-xs font-medium touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 motion-safe:transition-[background-color,border-color,color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:active:scale-[0.98]",
                  estimationEnabled
                    ? "border-amber-500/45 bg-amber-500/12 text-amber-600 dark:text-amber-300"
                    : "border-border bg-surface text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 rounded-full",
                    estimationEnabled
                      ? "bg-amber-500"
                      : "bg-muted-foreground/45",
                  )}
                />
                {isTogglingEstimation
                  ? "Calculando histórico estimado…"
                  : "Histórico estimado (CDB)"}
              </button>
              {estimatedActive && est && (
                <p className="text-[0.7rem] leading-relaxed text-muted-foreground">
                  {est.calibration.hasPartialCoverage
                    ? `Cobertura parcial: ${est.calibration.calibratedCount} de ${est.calibration.totalPositionsCount} posições calibradas (${est.calibration.excludedCount} excluída(s))`
                    : `${est.calibration.calibratedCount} de ${est.calibration.totalPositionsCount} posições calibradas`}
                  {validatedWindowLabel
                    ? ` · ${est.calibration.validatedDatesCount} data(s) observada(s) (${validatedWindowLabel})`
                    : ""}
                  {est.calibration.validatedClosureChecksCount > 0
                    ? ` · ${est.calibration.validatedClosureChecksCount} encerramento(s) comprovado(s)`
                    : ""}
                  {est.calibration.maxBalanceErrorPct !== null &&
                  est.calibration.avgBalanceErrorPct !== null &&
                  est.calibration.maxYieldErrorPct !== null &&
                  est.calibration.avgYieldErrorPct !== null
                    ? ` · saldo erro máx. ${est.calibration.maxBalanceErrorPct.toFixed(2).replace(".", ",")}% / méd. ${est.calibration.avgBalanceErrorPct.toFixed(2).replace(".", ",")}% · rendimento máx. ${est.calibration.maxYieldErrorPct.toFixed(1).replace(".", ",")}% / méd. ${est.calibration.avgYieldErrorPct.toFixed(1).replace(".", ",")}%`
                    : ""}
                  {est.calibration.hasUnobservedHistoricalSpan &&
                  est.calibration.validatedFromIso
                    ? ` · meses anteriores a ${formatDayShort(est.calibration.validatedFromIso)} sem referência observada`
                    : est.calibration.hasUnobservedHistoricalSpan
                      ? " · sem snapshots observados no período"
                      : ""}{" "}
                  · não altera indicadores oficiais.
                </p>
              )}
              {estimationEnabled && !estimatedActive && (
                <p className="text-[0.7rem] text-muted-foreground">
                  Estimativa indisponível neste recorte (
                  {est
                    ? `${est.calibration.excludedCount} de ${est.calibration.totalPositionsCount} posições sem cobertura ou calibração válida`
                    : "sem CDBs elegíveis no filtro atual"}
                  ). Indicadores oficiais preservados.
                </p>
              )}
            </div>
          )}
          <div className="grid gap-4 xl:grid-cols-12">
            {/* Evolution Area Chart */}
            <section className="workspace-panel flex flex-col justify-between gap-4 xl:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold tracking-tight text-foreground">
                      Evolução patrimonial
                    </h2>
                    {estimatedActive && (
                      <Badge tone="warning">Inclui estimativa CDB</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {estimatedActive &&
                    est?.calibration.fromIso &&
                    est.calibration.toIso
                      ? `Observado ${props.observedCoverageLabel ?? "indisponível"} · Estimado ${formatDayShort(est.calibration.fromIso)} a ${formatDayShort(est.calibration.toIso)}`
                      : props.observedCoverageLabel
                        ? `Observado em ${props.observedCoverageLabel}`
                        : (props.dateRangeLabel ??
                          "Aguardando histórico diário")}
                  </p>
                </div>
                {/* Permanent intuitive legend for observed & optional estimated series */}
                {evolutionData.length >= 2 && (
                  <div
                    aria-label="Legenda da evolução patrimonial"
                    className="flex flex-wrap items-center gap-3 text-[0.72rem] text-muted-foreground"
                  >
                    {props.evolution.length >= 1 && (
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-block h-0.5 w-3.5 rounded-full bg-[var(--chart-blue)]"
                        />
                        {estimatedActive ? "Observado" : "Patrimônio"}
                      </span>
                    )}
                    {hasNetCapitalSeries && (
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-block w-3.5 border-t-2 border-dashed border-[var(--chart-green)]"
                        />
                        Base + aportes
                      </span>
                    )}
                    {estimatedActive && (
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-block w-3.5 border-t-2 border-dashed border-amber-500"
                        />
                        Estimado (CDB % CDI)
                      </span>
                    )}
                  </div>
                )}
              </div>

              {evolutionData.length >= 2 ? (
                <div className="space-y-2">
                  <figure
                    aria-label="Evolução patrimonial"
                    className="finance-chart h-56 w-full min-w-0"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={evolutionData}
                        margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id={`inv-area-${gradientId}`}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="var(--chart-blue)"
                              stopOpacity={0.28}
                            />
                            <stop
                              offset="100%"
                              stopColor="var(--chart-blue)"
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke="var(--border)"
                          strokeOpacity={0.55}
                        />
                        <XAxis
                          dataKey="label"
                          tick={{
                            fontSize: 11,
                            fill: "var(--muted-foreground)",
                          }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          domain={evolutionYDomain}
                          tickFormatter={(v) => compactBrlFmt.format(Number(v))}
                          tick={{
                            fontSize: 11,
                            fill: "var(--muted-foreground)",
                          }}
                          axisLine={false}
                          tickLine={false}
                          width={70}
                        />
                        <Tooltip
                          cursor={LINE_CURSOR_STYLE}
                          contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                          labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                          itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                          wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
                          allowEscapeViewBox={{ x: false, y: false }}
                          formatter={(val, name) => [
                            brlFmt.format(Number(val)),
                            name === "patrimony"
                              ? "Patrimônio observado"
                              : name === "estimated"
                                ? "Estimado (CDB % CDI)"
                                : "Base + aportes no período",
                          ]}
                        />
                        {estimatedActive && (
                          <Area
                            type="monotone"
                            dataKey="estimated"
                            connectNulls
                            stroke="#F59E0B"
                            strokeWidth={1.85}
                            strokeDasharray="6 4"
                            fill="none"
                            activeDot={{
                              r: 3.5,
                              fill: "#F59E0B",
                              stroke: "var(--surface)",
                              strokeWidth: 2,
                            }}
                          />
                        )}
                        <Area
                          type="monotone"
                          dataKey="patrimony"
                          connectNulls
                          stroke="var(--chart-blue)"
                          strokeWidth={2.2}
                          fill={`url(#inv-area-${gradientId})`}
                          activeDot={{
                            r: 4,
                            fill: "var(--chart-blue)",
                            stroke: "var(--surface)",
                            strokeWidth: 2,
                          }}
                        />
                        {hasNetCapitalSeries && (
                          <Area
                            type="monotone"
                            dataKey="capital"
                            connectNulls
                            stroke="var(--chart-green)"
                            strokeWidth={1.75}
                            strokeDasharray="4 4"
                            fill="none"
                            activeDot={{
                              r: 3.5,
                              fill: "var(--chart-green)",
                              stroke: "var(--surface)",
                              strokeWidth: 2,
                            }}
                          />
                        )}
                      </AreaChart>
                    </ResponsiveContainer>
                  </figure>
                  {isAdaptiveZoom && (
                    <p className="text-[0.68rem] text-muted-foreground">
                      Escala vertical ajustada ao intervalo observado para
                      facilitar a leitura das variações.
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex min-h-44 flex-col items-center justify-center rounded-xl bg-background/60 px-4 py-6 text-center">
                  <TrendingUp
                    size={22}
                    className="mb-2 text-muted-foreground/70"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-foreground">
                    Histórico em construção
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                    A curva aparece assim que houver dois ou mais dias com
                    posições comparáveis registradas.
                  </p>
                </div>
              )}

              {/* Compact CDI & IPCA benchmarks bar with separate windows */}
              {(props.cdi || props.ipca) && (
                <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3 text-xs">
                  <span className="font-medium text-muted-foreground">
                    Referências BCB:
                  </span>
                  {props.cdi && (
                    <span
                      title={`CDI acumulado BCB SGS (${props.cdi.fromDate} a ${props.cdi.toDate} · ${props.cdi.monthsCount} meses)`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-secondary/80 px-2.5 py-1 font-medium tabular-nums"
                    >
                      <span>
                        CDI {props.cdiScope === "12m" ? "12m" : "período"}{" "}
                        {props.cdi.percent.toFixed(2).replace(".", ",")}%
                      </span>
                      <span className="text-[0.68rem] text-muted-foreground">
                        (
                        {formatBrToMonthShort(props.cdi.fromDate) ===
                        formatBrToMonthShort(props.cdi.toDate)
                          ? formatBrToMonthShort(props.cdi.fromDate)
                          : `${formatBrToMonthShort(props.cdi.fromDate)}–${formatBrToMonthShort(props.cdi.toDate)}`}
                        )
                      </span>
                    </span>
                  )}
                  {props.ipca && (
                    <span
                      title={`IPCA acumulado BCB SGS (${props.ipca.fromDate} a ${props.ipca.toDate} · ${props.ipca.monthsCount} meses)`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-secondary/80 px-2.5 py-1 font-medium tabular-nums"
                    >
                      <span>
                        IPCA {props.ipcaScope === "12m" ? "12m" : "período"}{" "}
                        {props.ipca.percent.toFixed(2).replace(".", ",")}%
                      </span>
                      <span className="text-[0.68rem] text-muted-foreground">
                        (
                        {formatBrToMonthShort(props.ipca.fromDate) ===
                        formatBrToMonthShort(props.ipca.toDate)
                          ? formatBrToMonthShort(props.ipca.fromDate)
                          : `${formatBrToMonthShort(props.ipca.fromDate)}–${formatBrToMonthShort(props.ipca.toDate)}`}
                        )
                      </span>
                    </span>
                  )}
                </div>
              )}
            </section>

            {/* Month-by-Month Gains / Losses */}
            <section className="workspace-panel flex flex-col justify-between gap-4 xl:col-span-5">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    Ganhos e perdas por mês
                  </h2>
                  {estimatedActive && estimatedMonthsVisibleCount > 0 && (
                    <Badge tone="warning">Estimado · CDB % CDI</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {monthlyObservedSummary}
                </p>
              </div>

              {singleMonth ? (
                <div className="flex flex-1 flex-col justify-between gap-4 rounded-xl border border-border/60 bg-background/60 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-muted-foreground uppercase">
                        {singleMonth.label}
                      </p>
                      <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
                        {formatDayShort(singleMonth.startDateIso)} a{" "}
                        {formatDayShort(singleMonth.endDateIso)}
                      </p>
                    </div>
                    <Badge
                      tone={
                        singleMonth.status === "partial" ? "warning" : "neutral"
                      }
                    >
                      {singleMonth.status === "partial"
                        ? "Período parcial"
                        : "Mês fechado"}
                    </Badge>
                  </div>

                  <div>
                    <p
                      className={cn(
                        "text-2xl font-semibold tracking-tight tabular-nums",
                        Number(singleMonth.gain) >= 0
                          ? "text-positive"
                          : "text-negative",
                      )}
                    >
                      {Number(singleMonth.gain) > 0 ? "+" : ""}
                      {brlFmt.format(Number(singleMonth.gain))}
                    </p>
                    {singleMonth.returnPercent !== null && (
                      <p className="mt-1 text-xs font-medium text-muted-foreground tabular-nums">
                        Rentabilidade no período:{" "}
                        <span className="text-foreground">
                          {fmtSignedPct(singleMonth.returnPercent)}
                        </span>
                      </p>
                    )}
                    <div
                      aria-hidden="true"
                      className="mt-3 h-2 w-full overflow-hidden rounded-full bg-secondary"
                    >
                      <div
                        className={cn(
                          "h-full rounded-full",
                          Number(singleMonth.gain) >= 0
                            ? "bg-positive"
                            : "bg-negative",
                          singleMonth.status === "partial" && "opacity-65",
                        )}
                        style={{ width: "100%" }}
                      />
                    </div>
                  </div>

                  <p className="text-[0.72rem] leading-relaxed text-muted-foreground">
                    Apenas 1 mês disponível neste recorte. Meses anteriores não
                    observados não são estimados retroativamente.
                  </p>
                </div>
              ) : monthlyChartRows.length > 0 ? (
                <div className="space-y-2.5">
                  <figure
                    aria-label="Ganhos e perdas por mês"
                    className="finance-chart h-56 w-full min-w-0"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={monthlyChartRows}
                        margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke="var(--border)"
                          strokeOpacity={0.55}
                        />
                        <XAxis
                          dataKey="label"
                          tick={{
                            fontSize: 11,
                            fill: "var(--muted-foreground)",
                          }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tickFormatter={(v) => compactBrlFmt.format(Number(v))}
                          tick={{
                            fontSize: 11,
                            fill: "var(--muted-foreground)",
                          }}
                          axisLine={false}
                          tickLine={false}
                          width={68}
                        />
                        <ReferenceLine y={0} stroke="var(--border)" />
                        <Tooltip
                          cursor={BAR_CURSOR_STYLE}
                          contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                          labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                          itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                          wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
                          allowEscapeViewBox={{ x: false, y: false }}
                          formatter={(val, _name, item) => {
                            const payload = item?.payload as
                              (typeof monthlyChartRows)[number] | undefined;
                            if (val === null || val === undefined) {
                              return ["Sem dados", "Lacuna"];
                            }
                            const pctPart =
                              payload?.returnPercent !== null &&
                              payload?.returnPercent !== undefined
                                ? ` (${fmtSignedPct(payload.returnPercent)})`
                                : "";
                            const tag =
                              payload?.source === "estimated"
                                ? payload.status === "estimated_partial"
                                  ? "Estimado (CDB) · Parcial"
                                  : "Estimado (CDB) · Fechado"
                                : payload?.status === "partial"
                                  ? "Observado · Parcial"
                                  : "Observado · Fechado";
                            return [
                              `${brlFmt.format(Number(val))}${pctPart}`,
                              tag,
                            ];
                          }}
                        />
                        <Bar
                          dataKey="gain"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={32}
                        >
                          {monthlyChartRows.map((entry) => {
                            const isEst = entry.source === "estimated";
                            const isPartial =
                              entry.status === "partial" ||
                              entry.status === "estimated_partial";
                            const fillColor =
                              entry.gain === null
                                ? "transparent"
                                : isEst
                                  ? entry.gain >= 0
                                    ? "#F59E0B"
                                    : "#F97316"
                                  : entry.gain >= 0
                                    ? "var(--positive)"
                                    : "var(--negative)";
                            return (
                              <Cell
                                key={entry.monthKey}
                                fill={fillColor}
                                fillOpacity={
                                  isEst
                                    ? isPartial
                                      ? 0.42
                                      : 0.68
                                    : isPartial
                                      ? 0.55
                                      : 1
                                }
                                stroke={
                                  (isEst || isPartial) && entry.gain !== null
                                    ? fillColor
                                    : "none"
                                }
                                strokeDasharray={
                                  isEst || isPartial ? "3 2" : undefined
                                }
                              />
                            );
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </figure>
                  {(gapMonthlyLabels.length > 0 ||
                    partialMonthlyLabels.length > 0 ||
                    (estimatedActive && estimatedMonthsVisibleCount > 0)) && (
                    <p className="text-[0.7rem] text-muted-foreground">
                      {[
                        estimatedActive && estimatedMonthsVisibleCount > 0
                          ? "Barras tracejadas em âmbar são estimativas contratuais de CDB (% CDI) separadas dos meses observados"
                          : null,
                        !estimatedActive && gapMonthlyLabels.length > 0
                          ? `Sem dados em ${gapMonthlyLabels.join(", ")}`
                          : null,
                        partialMonthlyLabels.length > 0
                          ? `Período parcial: ${partialMonthlyLabels.join(", ")}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex min-h-44 flex-col items-center justify-center rounded-xl bg-background/60 px-4 py-6 text-center">
                  <BarChart3
                    size={22}
                    className="mb-2 text-muted-foreground/70"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-foreground">
                    Sem meses fechados comparáveis
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                    Ganhos e perdas mensais aparecem automaticamente com
                    fechamentos consecutivos e fluxos confirmados.
                  </p>
                </div>
              )}
            </section>
          </div>

          {/* Discreet expandable methodology footer */}
          <details className="group rounded-2xl border border-border/60 bg-surface/60 px-4 py-3 text-xs text-muted-foreground">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-foreground select-none [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-2">
                <Info
                  size={14}
                  className="text-muted-foreground"
                  aria-hidden="true"
                />
                Metodologia e cobertura ({props.includedPositions} de{" "}
                {props.totalPositions} posições em BRL)
              </span>
              <ChevronDown
                size={15}
                aria-hidden="true"
                className="shrink-0 transition-transform duration-200 group-open:rotate-180"
              />
            </summary>
            <div className="mt-2.5 space-y-1.5 border-t border-border/60 pt-2.5 leading-relaxed">
              <p>{props.returnLimitationNote}</p>
              {props.capitalSource === "movements" &&
                props.originalCapitalTotal !== null && (
                  <p>
                    Capital original registrado em{" "}
                    {props.originalCapitalCoverageCount} de{" "}
                    {props.includedPositions} posições ativas:{" "}
                    {fmtBrl(props.originalCapitalTotal)} (distinto dos aportes
                    líquidos da janela observada).
                  </p>
                )}
              {props.undatedCount > 0 && (
                <p>{props.undatedCount} posição(ões) sem data de referência.</p>
              )}
              {props.closedPositions > 0 && (
                <p>
                  {props.closedPositions} posição(ões) encerrada(s) excluída(s)
                  do saldo ativo.
                </p>
              )}
              {props.staleOrUnavailablePositions > 0 && (
                <p>
                  {props.staleOrUnavailablePositions} posição(ões) indisponível
                  ou de catálogo anterior fora do total.
                </p>
              )}
              {estimatedActive && est && (
                <p>
                  Histórico estimado (CDB % CDI · BCB SGS 12):{" "}
                  {est.calibration.calibratedActiveCount} ativo(s) e{" "}
                  {est.calibration.calibratedClosedCount} encerrado(s)
                  verificados em {est.calibration.validatedChecksCount}{" "}
                  checagens de snapshots individuais (
                  {est.calibration.validatedDatesCount} data(s))
                  {est.calibration.validatedClosureChecksCount > 0
                    ? ` e ${est.calibration.validatedClosureChecksCount} encerramento(s) individual(is) comprovado(s)`
                    : ""}
                  . Validações individuais não representam histórico consolidado
                  da carteira; períodos anteriores aos snapshots observados são
                  reconstrução contratual.
                </p>
              )}
            </div>
          </details>
        </div>
      )}

      {/* TAB 2: CARTEIRA */}
      {tab === "portfolio" && (
        <div
          role="tabpanel"
          className="workspace-tab-panel space-y-4 sm:space-y-5"
        >
          {donutData.length > 0 && (
            <section className="workspace-panel space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Distribuição da carteira
                </h2>
                <div className="inline-flex rounded-xl border border-border/70 bg-secondary/60 p-0.5">
                  <button
                    type="button"
                    onClick={() => setDistributionMode("class")}
                    className={cn(
                      "min-h-8 rounded-lg px-3 text-xs font-medium transition-colors",
                      distributionMode === "class"
                        ? "bg-surface text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Por classe
                  </button>
                  <button
                    type="button"
                    onClick={() => setDistributionMode("institution")}
                    className={cn(
                      "min-h-8 rounded-lg px-3 text-xs font-medium transition-colors",
                      distributionMode === "institution"
                        ? "bg-surface text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Por instituição
                  </button>
                </div>
              </div>

              <div className="grid items-center gap-5 md:grid-cols-12">
                <figure
                  aria-label={
                    distributionMode === "class"
                      ? "Por classe"
                      : "Por instituição"
                  }
                  className="finance-chart h-52 w-full md:col-span-5"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={donutData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="58%"
                        outerRadius="86%"
                        paddingAngle={2}
                        stroke="none"
                      >
                        {donutData.map((slice) => (
                          <Cell key={slice.name} fill={slice.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                        labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                        itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                        wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
                        allowEscapeViewBox={{ x: false, y: false }}
                        formatter={(val) => [
                          brlFmt.format(Number(val)),
                          "Saldo",
                        ]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </figure>

                <ul className="space-y-3 md:col-span-7">
                  {donutData.map((slice) => (
                    <li key={slice.name} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                        <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                          <span
                            aria-hidden="true"
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span className="truncate">{slice.name}</span>
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums">
                          {brlFmt.format(slice.value)}{" "}
                          <span className="font-normal text-muted-foreground">
                            ({slice.percent}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(2, slice.percent)}%`,
                            backgroundColor: slice.color,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          {/* Organized positions list with bank logos + balance + gain/return */}
          {props.groups.length > 0 ? (
            <div className="grid gap-4 xl:grid-cols-2">
              {props.groups.map((group) => (
                <section
                  key={group.id}
                  className="overflow-hidden rounded-[1.25rem] border border-border/70 bg-surface shadow-panel"
                >
                  <header className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3.5 sm:px-5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <InstitutionBadge name={group.name} size="sm" />
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-foreground sm:text-base">
                          {group.name}
                        </h3>
                        <p className="truncate text-[0.7rem] text-muted-foreground">
                          {group.coverageLabel}
                        </p>
                      </div>
                    </div>
                    <Badge tone="neutral">
                      {group.positions.length}{" "}
                      {group.positions.length === 1 ? "ativo" : "ativos"}
                    </Badge>
                  </header>

                  {group.positions.length > 0 ? (
                    <ul className="divide-y divide-border/60">
                      {group.positions.map((pos) => {
                        const perf = pos.performance;
                        const hasGain = perf && perf.gain !== null;
                        const hasPct = perf && perf.returnPercent !== null;
                        const posGainNum = hasGain ? Number(perf.gain) : null;
                        return (
                          <li key={pos.id}>
                            <Link
                              href={`/app/investimentos/${pos.id}`}
                              className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-secondary/45 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-foreground">
                                  {pos.name}
                                </p>
                                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                  {[
                                    pos.classLabel,
                                    pos.dateLabel,
                                    pos.catalogNote,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2.5 text-right">
                                <div className="space-y-0.5">
                                  <p className="text-sm font-semibold text-foreground tabular-nums">
                                    {pos.balanceLabel}
                                  </p>
                                  {(hasGain || hasPct) && (
                                    <div
                                      title={
                                        [perf?.originLabel, perf?.periodLabel]
                                          .filter(Boolean)
                                          .join(" · ") || undefined
                                      }
                                    >
                                      <p
                                        className={cn(
                                          "text-[0.7rem] font-medium tabular-nums",
                                          (posGainNum ??
                                            perf?.returnPercent ??
                                            0) >= 0
                                            ? "text-positive"
                                            : "text-negative",
                                        )}
                                      >
                                        {hasGain &&
                                          `${posGainNum! > 0 ? "+" : ""}${brlFmt.format(posGainNum!)}`}
                                        {hasGain && hasPct ? " · " : ""}
                                        {hasPct &&
                                          fmtSignedPct(perf!.returnPercent)}
                                      </p>
                                      {perf?.originLabel && (
                                        <p className="text-[0.64rem] text-muted-foreground">
                                          {perf.originLabel}
                                        </p>
                                      )}
                                    </div>
                                  )}
                                </div>
                                <ChevronRight
                                  size={16}
                                  aria-hidden="true"
                                  className="text-muted-foreground"
                                />
                              </div>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="px-4 py-4 text-xs text-muted-foreground sm:px-5">
                      Nenhuma aplicação registrada nesta instituição.
                    </p>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <section className="workspace-panel text-center">
              <Layers
                size={22}
                className="mx-auto mb-2 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-foreground">
                Nenhuma aplicação encontrada
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Conecte uma instituição com cobertura de investimentos para
                visualizar sua carteira.
              </p>
            </section>
          )}
        </div>
      )}

      {/* TAB 3: ANÁLISES */}
      {tab === "analytics" && (
        <div
          role="tabpanel"
          className="workspace-tab-panel space-y-4 sm:space-y-5"
        >
          {/* Concentration + Liquidity + Maturities */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Concentration & Liquidity */}
            <section className="workspace-panel space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Concentração e liquidez
                </h2>
                <Badge tone={concentrationTone}>{concentrationLabel}</Badge>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-background/70 p-3">
                  <dt className="text-xs text-muted-foreground">Maior ativo</dt>
                  <dd className="mt-0.5 text-base font-semibold tabular-nums">
                    {props.concentration.topAsset
                      ? `${props.concentration.topAsset.percent}%`
                      : "—"}
                  </dd>
                  <p className="truncate text-[0.7rem] text-muted-foreground">
                    {props.concentration.topAsset?.name ?? "Indisponível"}
                  </p>
                </div>
                <div className="rounded-xl bg-background/70 p-3">
                  <dt className="text-xs text-muted-foreground">
                    Maior instituição
                  </dt>
                  <dd className="mt-0.5 text-base font-semibold tabular-nums">
                    {props.concentration.topInstitution
                      ? `${props.concentration.topInstitution.percent}%`
                      : "—"}
                  </dd>
                  <p className="truncate text-[0.7rem] text-muted-foreground">
                    {props.concentration.topInstitution?.name ?? "Indisponível"}
                  </p>
                </div>
              </dl>

              {/* Stacked Liquidity Bar */}
              <div className="space-y-2.5 border-t border-border/60 pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">
                    Liquidez da carteira
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {props.liquidity.confirmedImmediatePercent}% imediata
                    confirmada
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="flex h-2.5 w-full overflow-hidden rounded-full bg-secondary"
                >
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${(liqImmediate / liqSum) * 100}%` }}
                  />
                  <div
                    className="h-full bg-sky-500"
                    style={{ width: `${(liqPot / liqSum) * 100}%` }}
                  />
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${(liqMat / liqSum) * 100}%` }}
                  />
                  <div
                    className="h-full bg-slate-400/70"
                    style={{ width: `${(liqUninf / liqSum) * 100}%` }}
                  />
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex flex-col gap-0.5 rounded-lg bg-background/60 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="size-2 shrink-0 rounded-full bg-emerald-500" />
                      <span>Imediata</span>
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums">
                      {fmtBrl(props.liquidity.confirmedImmediateAmount)}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5 rounded-lg bg-background/60 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="size-2 shrink-0 rounded-full bg-sky-500" />
                      <span>Resgatável*</span>
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums">
                      {fmtBrl(props.liquidity.potentiallyWithdrawableAmount)}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5 rounded-lg bg-background/60 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="size-2 shrink-0 rounded-full bg-amber-500" />
                      <span>No vencimento</span>
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums">
                      {fmtBrl(props.liquidity.confirmedAtMaturityAmount)}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5 rounded-lg bg-background/60 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="size-2 shrink-0 rounded-full bg-slate-400" />
                      <span>Não informada</span>
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums">
                      {fmtBrl(props.liquidity.uninformedAmount)}
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            {/* Maturities & Foreign Currency Exposure */}
            <section className="workspace-panel space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Vencimentos e câmbio
                </h2>
                <span className="text-xs text-muted-foreground">
                  {props.maturities.upcoming.length} com data futura
                </span>
              </div>

              <dl className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-background/70 p-2.5">
                  <dt className="text-muted-foreground">Até 90d</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {fmtBrl(props.maturities.buckets.upTo90Days.amount)}
                  </dd>
                </div>
                <div className="rounded-xl bg-background/70 p-2.5">
                  <dt className="text-muted-foreground">Até 12m</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {fmtBrl(props.maturities.buckets.upTo12Months.amount)}
                  </dd>
                </div>
                <div className="rounded-xl bg-background/70 p-2.5">
                  <dt className="text-muted-foreground">+12 meses</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {fmtBrl(props.maturities.buckets.over12Months.amount)}
                  </dd>
                </div>
              </dl>

              {props.maturities.upcoming.length > 0 ? (
                <ul className="divide-y divide-border/60 border-t border-border/60 text-xs">
                  {props.maturities.upcoming.slice(0, 4).map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          {m.name}
                        </p>
                        <p className="truncate text-[0.7rem] text-muted-foreground">
                          {m.institution} · {m.dueDateIso} ({m.daysRemaining}d)
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {fmtBrl(m.balance)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="border-t border-border/60 pt-3 text-xs text-muted-foreground">
                  Nenhuma posição com vencimento futuro registrado.
                </p>
              )}

              {props.foreignExposure.length > 0 && (
                <div className="border-t border-border/60 pt-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <ShieldCheck
                      size={14}
                      className="text-primary"
                      aria-hidden="true"
                    />
                    Exposição cambial (separada de BRL)
                  </p>
                  <ul className="mt-2 space-y-1 text-xs">
                    {props.foreignExposure.map((fx) => (
                      <li
                        key={fx.currency}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-muted-foreground">
                          {fx.currency} · {fx.count}{" "}
                          {fx.count === 1 ? "posição" : "posições"}
                        </span>
                        <span className="font-semibold tabular-nums">
                          {fx.currency} {fx.total}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>

          {/* Interactive Simulator */}
          <InvestmentSimulator
            initialBalance={totalNum}
            cdi12mPercent={props.cdi12mPercent}
            ipca12mPercent={props.ipca12mPercent}
          />

          {/* Contextual Nance analysis on demand */}
          <NanceInsight
            title={
              props.concentration.level === "concentrated" &&
              props.concentration.topAsset
                ? `Concentração em ${props.concentration.topAsset.name}`
                : "Análise da carteira com o Nance"
            }
            summary={
              props.concentration.level === "concentrated" &&
              props.concentration.topAsset
                ? `Seu maior ativo concentra ${props.concentration.topAsset.percent}% da carteira em reais. Explore cenários de diversificação e liquidez sob demanda.`
                : `Analise composição, liquidez confirmada e prazos dos seus ${props.includedPositions} ativos em reais sem recomendações categóricas.`
            }
            actions={[
              {
                label: "Conversar com o Nance",
                prompt:
                  "Analise de forma informativa a composição, concentração, liquidez confirmada, exposição cambial e prazos dos meus investimentos atuais sem fazer recomendações de compra ou venda.",
              },
            ]}
          />
        </div>
      )}
    </div>
  );
}
