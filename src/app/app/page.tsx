import type { Metadata } from "next";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Landmark,
  Settings2,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Badge } from "@/components/ui/badge";
import { ConnectionsOverview } from "@/components/workspace/connections-overview";
import { FinanceChart } from "@/components/workspace/finance-chart";
import { GreetingHeading } from "@/components/workspace/greeting-heading";
import { HealthOverviewCard } from "@/components/workspace/health-overview-card";
import { InstitutionBadge } from "@/components/workspace/institution-badge";
import { PeriodToolbar } from "@/components/workspace/period-toolbar";
import { WealthEstimationDialog } from "@/components/workspace/wealth-estimation-dialog";
import { accountDisplayName } from "@/server/data/financial-workspace.mts";
import { dashboardPeriods } from "@/domain/finance/dashboard.mts";
import {
  change,
  experienceRange,
} from "@/domain/finance/experience-analytics.mts";
import {
  civilDateLabel,
  classifications,
  money,
} from "@/domain/finance/presentation.mts";
import { currentBrazilianDay, isoDay } from "@/domain/finance/values.mts";
import { computeBentoSpans } from "@/lib/bento";
import { cn } from "@/lib/utils";
import { requireFinancialAccess } from "@/server/auth/access";
import { readFinanceDashboard } from "@/server/data/finance-dashboard.mts";
import { readExperienceIntelligence } from "@/server/data/experience-analytics.mts";
import { readIntegratedPlanning } from "@/server/data/planning.mts";
import { readWealthHistorySeries } from "@/server/data/wealth-history.mts";
import { readExperiencePreferences } from "./experience-preferences";
import { MaskedValue } from "./money-visibility";
import { indicatorLabels } from "@/lib/experience";

export const metadata: Metadata = { title: "Visão geral | Code Finance" };

const dateShort = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const textAction =
  "inline-flex min-h-11 items-center gap-1.5 rounded-control font-medium text-accent-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring";
const subdued = "text-sm leading-relaxed text-muted-foreground";

function Amount({
  amount,
  currency = "BRL",
  hidden,
  animate = false,
}: {
  amount: Parameters<typeof money>[0];
  currency?: string | null;
  hidden: boolean;
  animate?: boolean;
}) {
  if (hidden) return <MaskedValue />;
  if (amount === null)
    return (
      <span aria-label="Indisponível" role="img">
        —
      </span>
    );
  if (animate) {
    return (
      <AnimatedNumber
        value={amount.toString()}
        currency={currency}
        format="currency"
      />
    );
  }
  return money(amount, currency);
}

function Section({
  title,
  children,
  href,
  action,
  className,
}: {
  title: string;
  children: ReactNode;
  href?: string;
  action?: string;
  className?: string;
}) {
  return (
    <section
      className={cn("workspace-panel flex h-full min-w-0 flex-col", className)}
    >
      <header className="mb-3 flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="min-w-0 text-lg leading-tight font-semibold tracking-tight sm:text-xl">
          {title}
        </h2>
        {href && (
          <Link href={href} className={textAction}>
            {action}
            <ChevronRight aria-hidden="true" size={15} />
          </Link>
        )}
      </header>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  );
}

function Comparison({
  current,
  previous,
}: {
  current: string | null;
  previous: string | null;
}) {
  const { absolute, percent } = change(current, previous);
  if (absolute === null)
    return <p className={subdued}>Sem base para comparar</p>;
  const percentText =
    percent === null
      ? null
      : new Intl.NumberFormat("pt-BR", {
          style: "percent",
          maximumFractionDigits: 1,
          signDisplay: "exceptZero",
        }).format(Number(percent) / 100);
  return (
    <p className={subdued}>
      {Number(absolute) > 0 ? "+" : ""}
      {money(absolute, "BRL")}
      {percentText && ` (${percentText})`}
    </p>
  );
}

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    periodo?: string | string[];
    inicio?: string;
    fim?: string;
  }>;
}) {
  const { db, id, displayName } = await requireFinancialAccess();
  const brHour = Number(
    new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hour12: false,
      timeZone: "America/Sao_Paulo",
    }).format(new Date()),
  );
  const [params, preferences] = await Promise.all([
    searchParams,
    readExperiencePreferences(id),
  ]);
  const range = experienceRange({
    ...params,
    periodo: params.periodo ?? preferences.period,
  });
  const hidden = preferences.hidden;
  const needsIntelligence =
    !hidden &&
    (preferences.widgets.includes("health") ||
      preferences.widgets.includes("attention"));
  const needsPlanning =
    !hidden &&
    (preferences.widgets.includes("budgets") ||
      preferences.widgets.includes("goals"));
  const needsWealthHistory = !hidden && preferences.widgets.includes("history");
  const [data, intelligence, planning, wealthHistory] = await Promise.all([
    readFinanceDashboard(db, id, range).catch(() => null),
    needsIntelligence
      ? readExperienceIntelligence(db, id, {
          healthTarget: preferences.healthTarget,
        }).catch(() => null)
      : null,
    needsPlanning
      ? readIntegratedPlanning(db, id, {
          healthTarget: preferences.healthTarget,
        }).catch(() => null)
      : null,
    needsWealthHistory
      ? readWealthHistorySeries(db, id, 90).catch(() => null)
      : null,
  ]);
  const insights =
    intelligence?.insights
      .filter(
        (insight) =>
          !preferences.dismissedInsights.includes(insight.key) &&
          (preferences.insightDisplay === "all" ||
            preferences.insightDisplay === insight.kind),
      )
      .slice(0, 2) ?? [];
  const query = new URLSearchParams({
    inicio: isoDay(range.from),
    fim: isoDay(range.to),
  }).toString();
  const dated = (href: string) => `${href}?${query}`;
  const usingCustomRange =
    params.inicio !== undefined || params.fim !== undefined;
  const bentoSpans = computeBentoSpans(preferences.widgets);
  const sanitizedAmbiguousDetails = (data?.wealth.ambiguousDetails ?? []).map(
    (conn) => ({
      ...conn,
      investmentTotal: hidden ? null : conn.investmentTotal,
      bankAccounts: conn.bankAccounts.map((acc) => ({
        ...acc,
        balance: hidden ? null : acc.balance,
      })),
    }),
  );

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div className="flex items-end justify-between gap-x-3">
        <div className="min-w-0">
          <GreetingHeading displayName={displayName} fallbackHour={brHour} />
          <p className="mt-1 text-xs font-medium text-muted-foreground sm:text-sm">
            {civilDateLabel(range.from)} a {civilDateLabel(range.to)}
          </p>
        </div>
        <Link
          href="/app/configuracoes"
          aria-label="Personalizar a Visão geral"
          className={
            textAction +
            " min-w-10 shrink-0 justify-center rounded-full px-2.5 text-xs sm:text-sm"
          }
        >
          <Settings2 size={17} aria-hidden="true" />
          <span className="hidden sm:inline">Personalizar painel</span>
        </Link>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PeriodToolbar
          ariaLabel="Período do dashboard"
          items={Object.entries(dashboardPeriods).map(([period, label]) => ({
            key: period,
            label,
            href: `/app?periodo=${period}`,
            scroll: false,
          }))}
          activePeriod={range.period}
          action="/app"
          from={isoDay(range.from)}
          to={isoDay(range.to)}
          maxDate={isoDay(currentBrazilianDay())}
        />
      </div>
      {usingCustomRange && range.period !== "custom" && (
        <p role="alert" className="text-sm font-medium text-negative">
          Selecione duas datas válidas, em ordem, com até 366 dias corridos.
        </p>
      )}
      {!data ? (
        <p
          role="status"
          className="workspace-panel text-sm text-muted-foreground"
        >
          Os dados financeiros estão indisponíveis. Tente recarregar a página.
        </p>
      ) : preferences.widgets.length === 0 ? (
        <Section
          title="Seu painel está vazio"
          href="/app/configuracoes"
          action="Escolher seções"
        >
          <p className={subdued}>
            Escolha os indicadores que deseja acompanhar.
          </p>
        </Section>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
          {preferences.widgets.map((widget) => {
            const span = bentoSpans[widget] ?? "xl:col-span-12";
            switch (widget) {
              case "wealth": {
                const bankNum =
                  !hidden &&
                  data.wealth.ambiguousConnections === 0 &&
                  data.balances.value !== null
                    ? Math.max(0, Number(data.balances.value))
                    : 0;
                const invNum =
                  !hidden &&
                  data.wealth.ambiguousConnections === 0 &&
                  data.investments.value !== null
                    ? Math.max(0, Number(data.investments.value))
                    : 0;
                const assetSum = bankNum + invNum;
                const bankPct =
                  assetSum > 0 ? Math.round((bankNum / assetSum) * 100) : null;
                return (
                  <section
                    key={widget}
                    aria-labelledby="patrimonio-titulo"
                    className={cn(
                      "wealth-hero -order-3 flex h-full min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-[1.5rem] border border-overview-border/70 p-4 text-overview-text sm:rounded-panel sm:p-6 xl:order-none",
                      span,
                    )}
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <h2
                            id="patrimonio-titulo"
                            className="text-xs font-medium tracking-wide text-overview-muted uppercase sm:text-sm sm:normal-case sm:tracking-normal"
                          >
                            Patrimônio líquido
                          </h2>
                          <Badge
                            tone="neutral"
                            className="border border-white/12 bg-white/8 text-[0.68rem] text-overview-muted"
                          >
                            {data.wealth.value !== null
                              ? "Estimativa · BRL"
                              : data.wealth.ambiguousConnections > 0
                                ? "Ativos separados"
                                : "Cobertura parcial"}
                          </Badge>
                        </div>
                        <Landmark
                          aria-hidden="true"
                          className="hidden size-5 shrink-0 text-overview-muted/75 sm:block"
                          strokeWidth={1.5}
                        />
                      </div>

                      {!hidden && data.wealth.value === null ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <div className="min-w-0">
                            <p className="text-lg leading-tight font-semibold tracking-[-0.03em] sm:text-2xl">
                              {data.wealth.ambiguousConnections > 0
                                ? "Estimativa pendente"
                                : "Sem estimativa"}
                            </p>
                            <p className="mt-0.5 text-xs text-overview-muted/90">
                              {data.wealth.ambiguousConnections > 0
                                ? "Confirme a relação entre saldos e investimentos."
                                : "Faltam saldos ou posições com cobertura suficiente."}
                            </p>
                          </div>
                          {sanitizedAmbiguousDetails.length > 0 && (
                            <WealthEstimationDialog
                              connections={sanitizedAmbiguousDetails}
                              hidden={hidden}
                              variant="hero"
                            />
                          )}
                        </div>
                      ) : (
                        <>
                          <p className="mt-1 break-words text-[clamp(1.75rem,6.5vw,2.65rem)] leading-none font-semibold tracking-[-0.05em] tabular-nums">
                            <Amount
                              amount={data.wealth.value}
                              hidden={hidden}
                              animate
                            />
                          </p>
                          <p className="hidden text-xs leading-relaxed text-overview-muted/85 sm:block">
                            Ativos conhecidos em BRL; faturas sem confirmação
                            ficam fora.
                          </p>
                        </>
                      )}
                    </div>

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-white/12 pt-3 empty:hidden sm:grid-cols-3">
                      {(
                        [
                          ["bank", data.balances.value, "/app/contas"],
                          [
                            "portfolio",
                            data.investments.value,
                            "/app/investimentos",
                          ],
                          [
                            "liabilities",
                            data.wealth.obligations.value,
                            "/app/cartoes",
                          ],
                        ] as const
                      )
                        .filter(([key]) => preferences.indicators.includes(key))
                        .map(([key, value, href]) => (
                          <div key={key} className="min-w-0">
                            <dt>
                              <Link
                                href={href}
                                className="inline-flex items-center gap-1 rounded-control py-0.5 text-[0.72rem] font-medium text-overview-muted hover:text-overview-text focus-visible:outline-2 focus-visible:outline-overview-text sm:text-xs"
                              >
                                {indicatorLabels[key]}
                                <ArrowUpRight size={12} aria-hidden="true" />
                              </Link>
                            </dt>
                            <dd
                              data-wealth-amount={key}
                              className="mt-0.5 text-[1.1rem] font-semibold tracking-tight tabular-nums sm:text-lg"
                            >
                              <Amount amount={value} hidden={hidden} animate />
                            </dd>
                          </div>
                        ))}
                    </dl>

                    {data.institutions.length > 0 && (
                      <details className="group border-t border-white/12 pt-2.5">
                        <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium text-overview-muted select-none hover:text-overview-text [&::-webkit-details-marker]:hidden">
                          <span>
                            Composição por instituição (
                            {data.institutions.length})
                          </span>
                          <ChevronDown
                            size={15}
                            aria-hidden="true"
                            className="shrink-0 transition-transform duration-200 group-open:rotate-180"
                          />
                        </summary>
                        <div className="mt-2.5 min-w-0 space-y-2.5">
                          {bankPct !== null && (
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-x-2 text-[0.7rem] text-overview-muted">
                                <span>Contas · {bankPct}%</span>
                                <span>Investimentos · {100 - bankPct}%</span>
                              </div>
                              <div
                                aria-hidden="true"
                                className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/15"
                              >
                                <div
                                  className="h-full bg-sky-300"
                                  style={{ width: `${bankPct}%` }}
                                />
                                <div
                                  className="h-full bg-emerald-300"
                                  style={{ width: `${100 - bankPct}%` }}
                                />
                              </div>
                            </div>
                          )}
                          <ul
                            aria-label="Composição por instituição"
                            className="divide-y divide-white/10 sm:grid sm:grid-cols-2 sm:gap-2 sm:divide-y-0"
                          >
                            {data.institutions.slice(0, 4).map((inst) => (
                              <li
                                key={inst.name}
                                className="min-w-0 py-2 first:pt-0 last:pb-0 sm:rounded-xl sm:bg-white/[0.06] sm:px-3 sm:py-2.5"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <InstitutionBadge
                                    name={inst.name}
                                    size="xs"
                                  />
                                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-overview-text">
                                    {inst.name}
                                  </span>
                                </div>
                                <div className="mt-1.5 min-w-0 space-y-1 text-[0.75rem] text-overview-muted">
                                  {inst.accounts.slice(0, 2).map((acc) => (
                                    <div
                                      key={acc.id}
                                      className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5"
                                    >
                                      <Link
                                        href={`/app/contas/${acc.id}`}
                                        className="min-w-0 max-w-full flex-1 break-words leading-snug hover:text-overview-text hover:underline sm:truncate"
                                      >
                                        {acc.name}
                                      </Link>
                                      <span
                                        data-wealth-amount="account"
                                        className="max-w-full shrink-0 text-right font-medium text-overview-text tabular-nums"
                                      >
                                        <Amount
                                          amount={acc.balance}
                                          currency={acc.currency}
                                          hidden={hidden}
                                        />
                                      </span>
                                    </div>
                                  ))}
                                  {inst.investments !== null && (
                                    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                                      <Link
                                        href="/app/investimentos"
                                        className="min-w-0 max-w-full flex-1 truncate hover:text-overview-text hover:underline"
                                      >
                                        Investimentos
                                      </Link>
                                      <span
                                        data-wealth-amount="investment"
                                        className="max-w-full shrink-0 text-right font-medium text-emerald-200 tabular-nums"
                                      >
                                        <Amount
                                          amount={inst.investments}
                                          hidden={hidden}
                                        />
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </details>
                    )}
                  </section>
                );
              }
              case "health":
                return (
                  <HealthOverviewCard
                    key={widget}
                    className={cn("-order-1 xl:order-none", span)}
                    health={intelligence?.health ?? null}
                    expenseEstimate={intelligence?.expenseEstimate ?? null}
                    hidden={hidden}
                    hasConfirmation={Boolean(
                      intelligence?.history.confirmation,
                    )}
                    hasAmbiguousBalances={
                      hidden ? false : data.wealth.ambiguousConnections > 0
                    }
                    clarification={
                      hidden ? null : (intelligence?.clarification ?? null)
                    }
                    historyFrom={
                      hidden ? null : (intelligence?.history.from ?? null)
                    }
                    historyThrough={
                      hidden ? null : (intelligence?.history.through ?? null)
                    }
                  />
                );
              case "cash":
                return (
                  <Section
                    key={widget}
                    title="Fluxo do período"
                    className={cn("-order-2 xl:order-none", span)}
                  >
                    <div className="grid grid-cols-2 gap-2 empty:hidden sm:grid-cols-3">
                      {(
                        [
                          [
                            "income",
                            "/app/receitas",
                            ArrowDownRight,
                            "text-positive",
                          ],
                          [
                            "expense",
                            "/app/despesas",
                            ArrowUpRight,
                            "text-negative",
                          ],
                          [
                            "result",
                            "/app/saude",
                            Wallet,
                            "text-accent-foreground",
                          ],
                        ] as const
                      )
                        .filter(([key]) => preferences.indicators.includes(key))
                        .map(([key, href, Icon, tone], index, list) => (
                          <Link
                            key={key}
                            href={dated(href)}
                            className={cn(
                              "group rounded-2xl bg-background/85 px-3.5 py-3 transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring motion-safe:active:scale-[0.98] sm:rounded-xl sm:p-3.5",
                              list.length === 3 &&
                                index === 2 &&
                                "col-span-2 sm:col-span-1",
                            )}
                          >
                            <span className="flex items-center gap-1.5 text-xs font-medium sm:text-sm">
                              <Icon
                                size={16}
                                aria-hidden="true"
                                className={tone}
                              />
                              {indicatorLabels[key]}
                            </span>
                            <span className="mt-1.5 block text-lg font-semibold tracking-tight tabular-nums sm:text-xl">
                              <Amount
                                amount={data.flow.period[key]}
                                hidden={hidden}
                                animate
                              />
                            </span>
                            {!hidden && (
                              <Comparison
                                current={data.flow.matched[key]}
                                previous={data.flow.previous[key]}
                              />
                            )}
                          </Link>
                        ))}
                    </div>
                    <p
                      className={`my-3 hidden text-xs leading-relaxed text-muted-foreground sm:block sm:text-sm`}
                    >
                      Comparação entre {civilDateLabel(range.from)} e{" "}
                      {civilDateLabel(range.comparisonTo)} com{" "}
                      {civilDateLabel(range.previousFrom)} a{" "}
                      {civilDateLabel(range.previousTo)}.
                      {data.flow.excluded > 0 &&
                        ` ${data.flow.excluded} movimentações ficaram fora do cálculo.`}
                      {data.flow.unresolvedRefunds > 0 &&
                        ` Há ${data.flow.unresolvedRefunds} estornos sem vínculo confirmado.`}
                    </p>
                    {!hidden && (
                      <FinanceChart
                        title="Receitas e despesas por mês"
                        variant="bar"
                        rows={data.flow.months.map((row) => ({
                          label: row.month.split("-").reverse().join("/"),
                          values: [row.income, row.expense, row.result],
                        }))}
                        series={[
                          { label: "Receitas" },
                          { label: "Despesas" },
                          { label: "Resultado" },
                        ]}
                      />
                    )}
                  </Section>
                );
              case "history":
                return (
                  <Section
                    key={widget}
                    title="Evolução observada"
                    href="/app/contas"
                    action="Ver contas"
                    className={span}
                  >
                    {data.observed.bank.points.length === 0 &&
                      data.observed.investments.points.length === 0 && (
                        <p className={`mb-2.5 ${subdued}`}>
                          Ainda faltam observações com cobertura completa para
                          calcular a evolução consolidada.
                          {(data.observed.legacy.bank > 0 ||
                            data.observed.legacy.investments > 0) &&
                            " As observações iniciais estão disponíveis no detalhe das contas e posições."}
                        </p>
                      )}
                    <p
                      className={`mb-3 text-xs leading-relaxed text-muted-foreground sm:text-sm`}
                    >
                      O patrimônio consolidado exige passivos reconciliados e
                      saldos sem sobreposição. As contas e os investimentos têm
                      séries próprias.
                    </p>
                    {hidden ? (
                      <p className={subdued}>
                        Gráficos ocultos pela preferência de privacidade.
                      </p>
                    ) : (
                      <div className="grid gap-4 lg:grid-cols-2">
                        {wealthHistory && wealthHistory.points.length >= 2 && (
                          <div className="lg:col-span-2">
                            <p className="mb-2 text-xs font-medium text-muted-foreground">
                              {wealthHistory.hasEstimatedWealthSeries
                                ? "Histórico diário real: ativos conhecidos vs. patrimônio líquido estimado (mesmo conjunto de conexões)."
                                : "Histórico diário real dos ativos conhecidos em BRL (patrimônio líquido estimado exige passivos e sobreposição resolvidos)."}
                            </p>
                            <FinanceChart
                              title="Evolução patrimonial diária observada"
                              rows={wealthHistory.points.map((pt) => ({
                                label: dateShort.format(new Date(pt.day)),
                                values: wealthHistory.hasEstimatedWealthSeries
                                  ? [pt.knownAssetsTotal, pt.estimatedNetWealth]
                                  : [pt.knownAssetsTotal],
                              }))}
                              series={
                                wealthHistory.hasEstimatedWealthSeries
                                  ? [
                                      { label: "Ativos conhecidos" },
                                      { label: "Patrimônio líquido estimado" },
                                    ]
                                  : [{ label: "Ativos conhecidos" }]
                              }
                            />
                          </div>
                        )}
                        {(
                          [
                            ["Saldo bancário observado", data.observed.bank],
                            [
                              "Investimentos observados",
                              data.observed.investments,
                            ],
                          ] as const
                        )
                          .filter(([, series]) => series.points.length)
                          .map(([title, series]) => (
                            <div key={title}>
                              {series.points.length === 1 && (
                                <p className={subdued}>
                                  Primeira observação comparável.
                                </p>
                              )}
                              <FinanceChart
                                title={title}
                                rows={series.points.map(({ day, value }) => ({
                                  label: dateShort.format(new Date(day)),
                                  values: [value],
                                }))}
                                series={[{ label: title }]}
                              />
                            </div>
                          ))}
                        <div className="lg:col-span-2">
                          <FinanceChart
                            title="Fluxo acumulado de lançamentos classificados"
                            rows={data.flow.cumulative.map(
                              ({ day, result }) => ({
                                label: dateShort.format(new Date(day)),
                                values: [result],
                              }),
                            )}
                            series={[{ label: "Fluxo acumulado" }]}
                          />
                          <p className={`mt-1 text-xs text-muted-foreground`}>
                            Soma de receitas e despesas líquidas ao longo do
                            período.
                          </p>
                        </div>
                      </div>
                    )}
                  </Section>
                );
              case "categories":
                return (
                  <Section
                    key={widget}
                    title="Despesas por categoria"
                    href={dated("/app/despesas")}
                    action="Analisar despesas"
                    className={span}
                  >
                    {hidden ? (
                      <p className={subdued}>
                        Distribuição oculta pela preferência de privacidade.
                      </p>
                    ) : (
                      <FinanceChart
                        title="Categorias com maior movimentação"
                        variant="bar"
                        rows={data.flow.categories
                          .slice(0, 8)
                          .map(({ id, name, total }) => ({
                            label: name,
                            values: [total],
                            href: dated(
                              id
                                ? `/app/transacoes/categorias/${id}`
                                : "/app/transacoes/categorias",
                            ),
                          }))}
                        series={[{ label: "Despesas líquidas" }]}
                      />
                    )}
                  </Section>
                );
              case "attention":
                return (
                  <div
                    key={widget}
                    className={cn(
                      "grid items-stretch gap-4 sm:gap-5 lg:grid-cols-3",
                      span,
                    )}
                  >
                    <Section
                      title="Próximos vencimentos"
                      href="/app/cartoes"
                      action="Ver cartões"
                    >
                      {data.bills.length || data.pendingObligations.length ? (
                        <ul className="divide-y divide-border">
                          {data.bills.map((bill) => (
                            <li key={bill.id} className="py-2">
                              <Link
                                href={`/app/cartoes/${bill.accountId}/faturas/${bill.id}`}
                                className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-control text-sm hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
                              >
                                <span>
                                  {accountDisplayName({
                                    ...bill.account,
                                    type: "CREDIT",
                                  })}{" "}
                                  <time className="block text-xs text-muted-foreground">
                                    {civilDateLabel(bill.dueDate)}
                                  </time>
                                </span>
                                <strong className="tabular-nums">
                                  <Amount
                                    amount={bill.totalAmount}
                                    currency={bill.currency}
                                    hidden={hidden}
                                  />
                                </strong>
                              </Link>
                            </li>
                          ))}
                          {data.pendingObligations.map((row) => (
                            <li
                              key={row.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                            >
                              <span>
                                {row.title}{" "}
                                <time className="block text-xs text-muted-foreground">
                                  {civilDateLabel(row.dueDate)}
                                </time>
                              </span>
                              <strong className="tabular-nums">
                                <Amount
                                  amount={row.balance}
                                  currency={row.currency}
                                  hidden={hidden}
                                />
                              </strong>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className={subdued}>
                          Nenhum vencimento informado para os próximos 30 dias.
                        </p>
                      )}
                    </Section>
                    <Section
                      title="O que merece atenção"
                      href="/app/insights"
                      action="Abrir insights"
                    >
                      {insights.length > 0 ? (
                        <ul className="mb-2 divide-y divide-border">
                          {insights.map((insight) => (
                            <li key={insight.key} className="py-2 text-sm">
                              <div className="text-xs font-medium text-muted-foreground">
                                {insight.kind === "quality"
                                  ? "Qualidade dos dados"
                                  : "Insights financeiros"}
                              </div>
                              <Link href={insight.href} className={textAction}>
                                {insight.title}
                                <ChevronRight
                                  className="shrink-0"
                                  size={15}
                                  aria-hidden="true"
                                />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className={subdued}>
                          {preferences.insightDisplay === "off"
                            ? "A exibição de insights está desativada."
                            : "Nenhum insight novo com os dados disponíveis."}
                        </p>
                      )}
                      {!preferences.widgets.includes("health") && (
                        <Link
                          href="/app/saude"
                          className={`${textAction} flex justify-between border-t border-border pt-2`}
                        >
                          <span>Saúde financeira</span>
                          <span className="text-right text-sm font-normal">
                            {hidden ? (
                              <MaskedValue />
                            ) : intelligence?.health.score != null ? (
                              `${intelligence.health.score}/100`
                            ) : (
                              "Análise parcial"
                            )}
                          </span>
                        </Link>
                      )}
                    </Section>
                    <ConnectionsOverview data={data.overview} showLink />
                  </div>
                );
              case "recent":
                return (
                  <Section
                    key={widget}
                    title="Movimentações recentes"
                    href="/app/transacoes"
                    action="Ver movimentações"
                    className={span}
                  >
                    {data.recent.length ? (
                      <ul className="divide-y divide-border">
                        {data.recent.map((row) => (
                          <li key={row.id}>
                            <Link
                              href={`/app/transacoes/${row.id}`}
                              className="flex min-h-14 min-w-0 flex-wrap items-center justify-between gap-2 rounded-control px-2 py-2 text-sm hover:bg-background focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <span className="max-w-full min-w-0 flex-1">
                                <span className="block truncate font-medium">
                                  {row.description ||
                                    "Movimentação sem descrição"}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {civilDateLabel(row.movementDate)} ·{" "}
                                  {
                                    classifications[
                                      row.outgoingLinks.length ||
                                      row.incomingLinks.length
                                        ? "INTERNAL_TRANSFER"
                                        : row.classification
                                    ]
                                  }
                                </span>
                              </span>
                              <strong className="shrink-0 tabular-nums">
                                <Amount
                                  amount={row.amount}
                                  currency={row.currency}
                                  hidden={hidden}
                                />
                              </strong>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className={subdued}>
                        Nenhuma movimentação no período.
                      </p>
                    )}
                  </Section>
                );
              case "budgets": {
                const budgetEval = planning?.budgets.evaluation;
                return (
                  <Section
                    key={widget}
                    className={span}
                    title="Orçamentos do mês"
                    href="/app/orcamentos"
                    action="Abrir orçamentos"
                  >
                    {hidden ? (
                      <p className={subdued}>
                        Valores ocultos enquanto a privacidade estiver ativa.
                      </p>
                    ) : !budgetEval ||
                      (budgetEval.overallLimit === null &&
                        budgetEval.categories.length === 0) ? (
                      <p className={subdued}>
                        Nenhum limite configurado neste mês. Veja sugestões
                        iniciais do Nance na tela de Orçamentos.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-xl font-semibold tabular-nums">
                            <Amount
                              amount={budgetEval.totalSpent}
                              hidden={false}
                            />
                            {budgetEval.overallLimit && (
                              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                de{" "}
                                <Amount
                                  amount={budgetEval.overallLimit}
                                  hidden={false}
                                />
                              </span>
                            )}
                          </p>
                          {budgetEval.percentUsed !== null && (
                            <Badge
                              tone={
                                budgetEval.overallStatus === "exceeded"
                                  ? "negative"
                                  : budgetEval.overallStatus === "near-limit" ||
                                      budgetEval.overallStatus ===
                                        "pace-warning"
                                    ? "warning"
                                    : "positive"
                              }
                              dot
                            >
                              {budgetEval.percentUsed}% utilizado
                            </Badge>
                          )}
                        </div>
                        {budgetEval.categories.slice(0, 3).map((cat) => (
                          <div key={cat.limitId} className="space-y-1">
                            <div className="flex justify-between gap-2 text-xs">
                              <span className="truncate font-medium">
                                {cat.categoryName}
                              </span>
                              <span className="shrink-0 text-muted-foreground tabular-nums">
                                {cat.percentUsed}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                              <div
                                className={
                                  cat.status === "exceeded"
                                    ? "h-full rounded-full bg-negative"
                                    : cat.status === "near-limit"
                                      ? "h-full rounded-full bg-warning"
                                      : "h-full rounded-full bg-primary"
                                }
                                style={{
                                  width: `${Math.min(100, cat.percentUsed)}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </Section>
                );
              }
              case "goals": {
                const goalsSum = planning?.goals.summary;
                const activeGoals =
                  goalsSum?.goals.filter((g) => g.status === "ACTIVE") ?? [];
                return (
                  <Section
                    key={widget}
                    className={span}
                    title="Metas financeiras"
                    href="/app/metas"
                    action="Abrir metas"
                  >
                    {hidden ? (
                      <p className={subdued}>
                        Valores ocultos enquanto a privacidade estiver ativa.
                      </p>
                    ) : activeGoals.length === 0 ? (
                      <p className={subdued}>
                        Nenhuma meta ativa. Crie objetivos de reserva, viagem ou
                        patrimônio na tela de Metas.
                      </p>
                    ) : (
                      <ul className="space-y-2.5">
                        {activeGoals.slice(0, 3).map((goal) => (
                          <li key={goal.id} className="space-y-1">
                            <div className="flex justify-between gap-2 text-xs">
                              <span className="truncate font-medium">
                                {goal.name}
                              </span>
                              <span className="shrink-0 font-semibold tabular-nums">
                                {goal.progressPercent}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{ width: `${goal.progressPercent}%` }}
                              />
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Section>
                );
              }
            }
          })}
        </div>
      )}
    </div>
  );
}
