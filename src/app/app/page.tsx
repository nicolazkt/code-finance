import type { Metadata } from "next";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Landmark,
  Settings2,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ConnectionsOverview } from "@/components/workspace/connections-overview";
import { FinanceChart } from "@/components/workspace/finance-chart";
import { fieldStyle } from "@/components/workspace/financial-ui";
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
import { isoDay } from "@/domain/finance/values.mts";
import { requireFinancialAccess } from "@/server/auth/access";
import { readFinanceDashboard } from "@/server/data/finance-dashboard.mts";
import { readExperienceIntelligence } from "@/server/data/experience-analytics.mts";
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
  "inline-flex min-h-11 items-center gap-1.5 rounded-md font-medium text-accent-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring";
const subdued = "text-sm leading-relaxed text-muted-foreground";

function Amount({
  amount,
  currency = "BRL",
  hidden,
}: {
  amount: Parameters<typeof money>[0];
  currency?: string | null;
  hidden: boolean;
}) {
  if (hidden) return <MaskedValue />;
  if (amount === null)
    return (
      <span aria-label="Indisponível" role="img">
        —
      </span>
    );
  return money(amount, currency);
}

function Section({
  title,
  children,
  href,
  action,
}: {
  title: string;
  children: ReactNode;
  href?: string;
  action?: string;
}) {
  return (
    <section className="workspace-panel">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="text-xl leading-tight font-semibold tracking-tight">
          {title}
        </h2>
        {href && (
          <Link href={href} className={textAction}>
            {action}
            <ChevronRight aria-hidden="true" size={15} />
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}

function PeriodToolbar({
  range,
}: {
  range: ReturnType<typeof experienceRange>;
}) {
  const monthLinks = Object.entries(dashboardPeriods);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <nav
        aria-label="Período do dashboard"
        className="flex max-w-full flex-wrap gap-0.5 rounded-xl border border-border bg-surface p-0.5"
      >
        {monthLinks.map(([period, label]) => (
          <Link
            key={period}
            href={`/app?periodo=${period}`}
            scroll={false}
            aria-current={range.period === period ? "page" : undefined}
            className="flex min-h-11 items-center rounded-[0.6rem] px-2.5 text-sm font-medium text-muted-foreground hover:bg-secondary aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring motion-safe:transition-colors sm:px-4"
          >
            {label}
          </Link>
        ))}
      </nav>
      <details className="period-picker relative">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
          <CalendarDays size={16} aria-hidden="true" />{" "}
          {range.period === "custom" ? "Período personalizado" : "Datas"}
        </summary>
        <form
          action="/app"
          className="workspace-panel z-10 mt-2 grid gap-3 sm:absolute sm:right-0 sm:w-72"
        >
          <label className="grid gap-1 text-sm font-medium">
            Data inicial
            <input
              type="date"
              name="inicio"
              required
              defaultValue={isoDay(range.from)}
              className={fieldStyle}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Data final
            <input
              type="date"
              name="fim"
              required
              defaultValue={isoDay(range.to)}
              className={fieldStyle}
            />
          </label>
          <button className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            Aplicar
          </button>
        </form>
      </details>
    </div>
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
  const { db, id } = await requireFinancialAccess();
  const [params, preferences] = await Promise.all([
    searchParams,
    readExperiencePreferences(id),
  ]);
  const range = experienceRange({
    ...params,
    periodo: params.periodo ?? preferences.period,
  });
  const hidden = preferences.hidden;
  const [data, intelligence] = await Promise.all([
    readFinanceDashboard(db, id, range).catch(() => null),
    preferences.widgets.includes("attention")
      ? readExperienceIntelligence(db, id, {
          healthTarget: preferences.healthTarget,
        }).catch(() => null)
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

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex items-center justify-between gap-x-4">
        <h1 className="text-3xl leading-[1.08] font-semibold tracking-[-0.05em] sm:text-5xl">
          Visão geral
        </h1>
        <Link
          href="/app/configuracoes"
          aria-label="Personalizar a Visão geral"
          className={textAction + " min-w-11 shrink-0 justify-center px-2"}
        >
          <Settings2 size={18} aria-hidden="true" />
          <span className="hidden sm:inline">Personalizar painel</span>
        </Link>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">
          {civilDateLabel(range.from)} a {civilDateLabel(range.to)}
        </p>
        <PeriodToolbar range={range} />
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
        preferences.widgets.map((widget) => {
          switch (widget) {
            case "wealth":
              return (
                <section
                  key={widget}
                  aria-labelledby="patrimonio-titulo"
                  className="wealth-hero rounded-panel border border-overview-border p-5 text-overview-text sm:p-7"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2
                        id="patrimonio-titulo"
                        className="text-sm font-medium text-overview-muted"
                      >
                        Patrimônio líquido
                      </h2>
                      <p className="mt-3 text-[clamp(2rem,4.4vw,3.45rem)] leading-none font-semibold tracking-[-0.065em] tabular-nums">
                        {!hidden && data.wealth.value === null ? (
                          "Sem estimativa"
                        ) : (
                          <Amount amount={data.wealth.value} hidden={hidden} />
                        )}
                      </p>
                    </div>
                    <Landmark
                      aria-hidden="true"
                      className="hidden size-10 text-overview-muted sm:block"
                      strokeWidth={1.3}
                    />
                  </div>
                  <p className="mt-3 max-w-2xl text-sm text-overview-muted">
                    {data.wealth.value !== null
                      ? "Estimativa parcial em BRL. As obrigações registradas são deduzidas conforme a cobertura disponível."
                      : data.wealth.ambiguousConnections
                        ? "Confirme nas contas se o saldo já inclui investimentos para calcular uma estimativa."
                        : "Ainda faltam saldos ou posições com cobertura suficiente para a estimativa."}
                  </p>
                  <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-overview-border pt-4 empty:hidden sm:grid-cols-3">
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
                              className="inline-flex items-center gap-2 rounded-md py-2 text-sm font-medium text-overview-muted hover:text-overview-text focus-visible:outline-2 focus-visible:outline-overview-text"
                            >
                              {indicatorLabels[key]}
                              <ArrowUpRight size={14} aria-hidden="true" />
                            </Link>
                          </dt>
                          <dd className="text-xl font-semibold tracking-tight tabular-nums">
                            <Amount amount={value} hidden={hidden} />
                          </dd>
                        </div>
                      ))}
                  </dl>
                </section>
              );
            case "cash":
              return (
                <Section key={widget} title="Fluxo do período">
                  <div className="grid gap-2 empty:hidden sm:grid-cols-3">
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
                      .map(([key, href, Icon, tone]) => (
                        <Link
                          key={key}
                          href={dated(href)}
                          className="group rounded-xl bg-background p-3.5 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring sm:p-4"
                        >
                          <span className="flex items-center gap-2 text-sm font-medium">
                            <Icon
                              size={17}
                              aria-hidden="true"
                              className={tone}
                            />
                            {indicatorLabels[key]}
                          </span>
                          <span className="mt-2 block text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
                            <Amount
                              amount={data.flow.period[key]}
                              hidden={hidden}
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
                  <p className={`my-4 ${subdued}`}>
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
                >
                  {data.observed.bank.points.length === 0 &&
                    data.observed.investments.points.length === 0 && (
                      <p className={`mb-3 ${subdued}`}>
                        Ainda faltam observações com cobertura completa para
                        calcular a evolução consolidada.
                        {(data.observed.legacy.bank > 0 ||
                          data.observed.legacy.investments > 0) &&
                          " As observações iniciais estão disponíveis no detalhe das contas e posições."}
                      </p>
                    )}
                  <p className={`mb-3 ${subdued}`}>
                    O patrimônio consolidado exige passivos reconciliados e
                    saldos sem sobreposição. As contas e os investimentos têm
                    séries próprias.
                  </p>
                  {hidden ? (
                    <p className={subdued}>
                      Gráficos ocultos pela preferência de privacidade.
                    </p>
                  ) : (
                    <div className="grid gap-4 xl:grid-cols-2">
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
                      <div className="xl:col-span-2">
                        <FinanceChart
                          title="Fluxo acumulado de lançamentos classificados"
                          rows={data.flow.cumulative.map(({ day, result }) => ({
                            label: dateShort.format(new Date(day)),
                            values: [result],
                          }))}
                          series={[{ label: "Fluxo acumulado" }]}
                        />
                        <p className={subdued}>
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
                        .slice(0, 9)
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
                  className="grid items-start gap-5 lg:grid-cols-2"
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
                              className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-md text-sm hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <span>
                                {bill.account.name || "Fatura de cartão"}{" "}
                                <time className="block text-muted-foreground">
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
                              <time className="block text-muted-foreground">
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
                  <div className="grid gap-5">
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
                    </Section>
                    <ConnectionsOverview data={data.overview} showLink />
                  </div>
                </div>
              );
            case "recent":
              return (
                <Section
                  key={widget}
                  title="Movimentações recentes"
                  href="/app/transacoes"
                  action="Ver movimentações"
                >
                  {data.recent.length ? (
                    <ul className="divide-y divide-border">
                      {data.recent.map((row) => (
                        <li key={row.id}>
                          <Link
                            href={`/app/transacoes/${row.id}`}
                            className="flex min-h-14 min-w-0 flex-wrap items-center justify-between gap-2 rounded-md px-2 py-2 text-sm hover:bg-background focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            <span className="max-w-full min-w-0">
                              <span className="block truncate font-medium">
                                {row.description ||
                                  "Movimentação sem descrição"}
                              </span>
                              <span className="block text-muted-foreground">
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
                            <strong className="tabular-nums">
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
                    <p className={subdued}>Nenhuma movimentação no período.</p>
                  )}
                </Section>
              );
          }
        })
      )}
    </div>
  );
}
