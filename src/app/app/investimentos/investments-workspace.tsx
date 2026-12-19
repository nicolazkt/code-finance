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
import { useId, useState } from "react";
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
import type {
  AllocationSlice,
  ForeignExposureItem,
  MaturityBucketKey,
  MaturityItem,
  MonthlyGainPoint,
  PortfolioEvolutionPoint,
  PositionPerformance,
} from "@/domain/finance/investments-analytics.mts";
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
  period: "90" | "365" | "all";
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

function periodHref(
  period: "90" | "365" | "all",
  institutionId: string | null,
) {
  const params = new URLSearchParams();
  if (period !== "all") params.set("history", period);
  if (institutionId) params.set("institution", institutionId);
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

function formatWindowShort(win: { fromIso: string; toIso: string } | null) {
  if (!win) return null;
  const from = formatYmShort(win.fromIso.slice(0, 7));
  const to = formatYmShort(win.toIso.slice(0, 7));
  return from === to ? from : `${from}–${to}`;
}

export function InvestmentsWorkspace(props: InvestmentsWorkspaceProps) {
  const [tab, setTab] = useState<InvestmentWorkspaceTab>("overview");
  const [distributionMode, setDistributionMode] = useState<
    "class" | "institution"
  >("class");
  const [showCapitalLine, setShowCapitalLine] = useState(true);
  const gradientId = useId().replace(/:/g, "");

  const hasNetCapitalSeries = props.evolution.some(
    (pt) => pt.cumulativeNetCapital !== null,
  );
  const evolutionData = props.evolution.map((pt) => ({
    label: formatDayShort(pt.dateIso),
    dateIso: pt.dateIso,
    patrimony: Number(pt.patrimony),
    capital:
      pt.cumulativeNetCapital !== null ? Number(pt.cumulativeNetCapital) : null,
  }));

  // Merge real computed monthly gains with missing gap months (gain: null -> honest blank slot)
  const monthlyChartRows = [
    ...props.monthlyGains.map((m) => ({
      monthKey: m.monthKey,
      label: m.label,
      gain: Number(m.gain),
      returnPercent: m.returnPercent,
      status: m.status as "closed" | "partial" | "gap",
      rangeLabel: `${formatDayShort(m.startDateIso)}–${formatDayShort(m.endDateIso)}`,
    })),
    ...props.monthlyGainsGaps.map((ym) => ({
      monthKey: ym,
      label: formatYmShort(ym),
      gain: null as number | null,
      returnPercent: null as number | null,
      status: "gap" as const,
      rangeLabel: "Sem observações",
    })),
  ].sort((a, b) => a.monthKey.localeCompare(b.monthKey));

  const partialMonthlyLabels = props.monthlyGains
    .filter((m) => m.status === "partial")
    .map((m) => m.label);
  const gapMonthlyLabels = props.monthlyGainsGaps.map(formatYmShort);
  const windowLabel = formatWindowShort(props.returnWindow);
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

  return (
    <div className="space-y-4 sm:space-y-5">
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
              href={periodHref(props.period, null)}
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
                  href={periodHref(props.period, inst.id)}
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
          {/* Hero Card: clean, number-first, íon/Nubank clarity */}
          <section className="wealth-hero rounded-[1.5rem] border border-overview-border/70 p-5 text-overview-text sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium tracking-wide text-overview-muted uppercase">
                  Total investido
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
                {props.capitalSource === "movements" && windowLabel && (
                  <p className="mt-0.5 text-[0.68rem] text-overview-muted">
                    no período ({windowLabel})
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
                    : "Rendimento"}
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
              </div>
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <dt className="text-[0.72rem] font-medium text-overview-muted">
                  {props.returnMethodology === "modified_dietz"
                    ? "Rentabilidade no período"
                    : "Rentabilidade"}
                </dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums sm:text-lg">
                  {fmtSignedPct(props.returnPercent)}
                </dd>
              </div>
            </dl>
          </section>

          {/* Charts grid: Patrimony Evolution + Month-by-month Gains */}
          <div className="grid gap-4 xl:grid-cols-12">
            {/* Evolution Area Chart */}
            <section className="workspace-panel flex flex-col justify-between gap-4 xl:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    Evolução patrimonial
                  </h2>
                  {props.dateRangeLabel && (
                    <p className="text-xs text-muted-foreground">
                      {props.dateRangeLabel}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1 rounded-xl border border-border/70 bg-secondary/60 p-0.5">
                  {(
                    [
                      { key: "90", label: "90d" },
                      { key: "365", label: "12m" },
                      { key: "all", label: "Tudo" },
                    ] as const
                  ).map((p) => (
                    <Link
                      key={p.key}
                      href={periodHref(p.key, props.selectedInstitutionId)}
                      scroll={false}
                      className={cn(
                        "inline-flex min-h-8 items-center rounded-lg px-2.5 text-xs font-medium transition-colors",
                        props.period === p.key
                          ? "bg-surface text-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {p.label}
                    </Link>
                  ))}
                </div>
              </div>

              {evolutionData.length >= 2 ? (
                <div className="finance-chart space-y-2.5">
                  {hasNetCapitalSeries && (
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => setShowCapitalLine((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border/70 px-2.5 py-1 text-[0.7rem] font-medium text-muted-foreground hover:text-foreground"
                      >
                        <span
                          className={cn(
                            "size-2 rounded-full",
                            showCapitalLine ? "bg-emerald-500" : "bg-border",
                          )}
                        />
                        {showCapitalLine
                          ? "Ocultar base + aportes"
                          : "Comparar com base + aportes"}
                      </button>
                    </div>
                  )}
                  <div className="h-56 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={evolutionData}
                        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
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
                          tickFormatter={(v) => compactBrlFmt.format(Number(v))}
                          tick={{
                            fontSize: 11,
                            fill: "var(--muted-foreground)",
                          }}
                          axisLine={false}
                          tickLine={false}
                          width={64}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "var(--surface)",
                            borderColor: "var(--border)",
                            borderRadius: "0.75rem",
                            fontSize: "0.75rem",
                          }}
                          formatter={(val, name) => [
                            brlFmt.format(Number(val)),
                            name === "patrimony"
                              ? "Patrimônio"
                              : "Base + aportes no período",
                          ]}
                        />
                        <Area
                          type="monotone"
                          dataKey="patrimony"
                          stroke="var(--chart-blue)"
                          strokeWidth={2.2}
                          fill={`url(#inv-area-${gradientId})`}
                        />
                        {hasNetCapitalSeries && showCapitalLine && (
                          <Area
                            type="monotone"
                            dataKey="capital"
                            stroke="var(--chart-green)"
                            strokeWidth={1.7}
                            strokeDasharray="4 4"
                            fill="none"
                          />
                        )}
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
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
                        ({formatBrToMonthShort(props.cdi.fromDate)}–
                        {formatBrToMonthShort(props.cdi.toDate)})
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
                        ({formatBrToMonthShort(props.ipca.fromDate)}–
                        {formatBrToMonthShort(props.ipca.toDate)})
                      </span>
                    </span>
                  )}
                </div>
              )}
            </section>

            {/* Month-by-Month Gains / Losses Bar Chart */}
            <section className="workspace-panel flex flex-col justify-between gap-4 xl:col-span-5">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Ganhos e perdas por mês
                </h2>
                <p className="text-xs text-muted-foreground">
                  Resultado mensal líquido de aportes
                </p>
              </div>

              {props.monthlyGains.length > 0 ? (
                <div className="space-y-2.5">
                  <figure
                    aria-label="Ganhos e perdas por mês"
                    className="finance-chart h-56 w-full min-w-0"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={monthlyChartRows}
                        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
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
                          width={60}
                        />
                        <ReferenceLine y={0} stroke="var(--border)" />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "var(--surface)",
                            borderColor: "var(--border)",
                            borderRadius: "0.75rem",
                            fontSize: "0.75rem",
                          }}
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
                              payload?.status === "partial"
                                ? `Parcial · ${payload.rangeLabel}`
                                : "Mês fechado";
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
                          {monthlyChartRows.map((entry) => (
                            <Cell
                              key={entry.monthKey}
                              fill={
                                entry.gain === null
                                  ? "transparent"
                                  : entry.gain >= 0
                                    ? "var(--positive)"
                                    : "var(--negative)"
                              }
                              fillOpacity={
                                entry.status === "partial" ? 0.55 : 1
                              }
                              stroke={
                                entry.status === "partial" &&
                                entry.gain !== null
                                  ? entry.gain >= 0
                                    ? "var(--positive)"
                                    : "var(--negative)"
                                  : "none"
                              }
                              strokeDasharray={
                                entry.status === "partial" ? "3 2" : undefined
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </figure>
                  {(gapMonthlyLabels.length > 0 ||
                    partialMonthlyLabels.length > 0) && (
                    <p className="text-[0.7rem] text-muted-foreground">
                      {[
                        gapMonthlyLabels.length > 0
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
                  className="h-52 w-full md:col-span-5"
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
                        contentStyle={{
                          backgroundColor: "var(--surface)",
                          borderColor: "var(--border)",
                          borderRadius: "0.75rem",
                          fontSize: "0.75rem",
                        }}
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
