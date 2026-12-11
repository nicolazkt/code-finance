import type { Metadata } from "next";
import { ArrowUpRight, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { ConnectionsOverview } from "@/components/workspace/connections-overview";
import { PageHeading } from "@/components/workspace/page-parts";
import {
  dashboardPeriods,
  dashboardRange,
  type DashboardPeriod,
} from "@/domain/finance/dashboard.mts";
import {
  civilDateLabel,
  classifications,
  money,
} from "@/domain/finance/presentation.mts";
import { requireFinancialAccess } from "@/server/auth/access";
import { readFinanceDashboard } from "@/server/data/finance-dashboard.mts";
import { ChartSeries, Distribution } from "./dashboard-charts";

export const metadata: Metadata = { title: "Visão geral | Code Finance" };

const panel =
  "min-w-0 rounded-panel border border-border bg-surface p-5 sm:p-6";
const control =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,transform] motion-safe:duration-150 motion-safe:ease-press motion-safe:active:scale-[0.97]";

function pageLink(period: DashboardPeriod, hidden: boolean) {
  const params = new URLSearchParams();
  if (period !== "month") params.set("periodo", period);
  if (hidden) params.set("ocultar", "1");
  return params.size ? "/app?" + params : "/app";
}

function SectionHeader({
  id,
  title,
  href,
  link,
}: {
  id: string;
  title: string;
  href?: string;
  link?: string;
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <h2 id={id} className="text-lg font-semibold tracking-tight sm:text-xl">
        {title}
      </h2>
      {href && (
        <Link
          href={href}
          aria-label={link}
          className={
            control + " shrink-0 text-accent-foreground hover:bg-accent"
          }
        >
          <ArrowUpRight size={17} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

function DisplayAmount({
  value,
  currency = "BRL",
  hidden,
}: {
  value: Parameters<typeof money>[0];
  currency?: string | null;
  hidden: boolean;
}) {
  return hidden && value !== null ? (
    <span aria-label="Valor oculto">••••</span>
  ) : (
    money(value, currency)
  );
}

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    periodo?: string | string[];
    ocultar?: string | string[];
  }>;
}) {
  const { db, id } = await requireFinancialAccess();
  const params = await searchParams;
  const range = dashboardRange(params.periodo);
  const hidden = params.ocultar === "1";
  const data = await readFinanceDashboard(db, id, range).catch(() => null);
  const PrivacyIcon = hidden ? Eye : EyeOff;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
        <PageHeading
          title="Visão geral"
          description="Acompanhe seus saldos, investimentos e o fluxo do período."
        />
        <Link
          href={pageLink(range.period, !hidden)}
          scroll={false}
          className={
            control + " mb-5 border border-border bg-surface hover:bg-accent"
          }
        >
          <PrivacyIcon size={17} aria-hidden="true" />
          {hidden ? "Mostrar valores" : "Ocultar valores"}
        </Link>
      </div>
      {!data ? (
        <p role="status" className={panel + " text-sm text-muted-foreground"}>
          Os dados financeiros estão indisponíveis. Tente recarregar a página.
        </p>
      ) : (
        <div className="space-y-5 sm:space-y-6">
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.14fr)_minmax(0,0.86fr)]">
            <section
              aria-labelledby="patrimonio-titulo"
              className="min-w-0 rounded-panel border border-overview-border bg-overview p-5 text-overview-text sm:p-7"
            >
              <h2
                id="patrimonio-titulo"
                className="text-sm font-medium text-overview-muted"
              >
                Patrimônio líquido
              </h2>
              <p className="mt-3 text-[clamp(1.9rem,4vw,3rem)] leading-none font-semibold tracking-[-0.055em]">
                <DisplayAmount value={data.wealth.value} hidden={hidden} />
              </p>
              <div className="mt-3 max-w-xl space-y-2 text-sm leading-relaxed text-overview-muted">
                {data.wealth.value !== null ? (
                  <>
                    <p>
                      Estimativa parcial em BRL. Subtrai os passivos registrados
                      com saldo disponível. A cobertura de dívidas e faturas
                      ainda está em aberto.
                    </p>
                    {data.wealth.dateFrom && data.wealth.dateTo && (
                      <p>
                        Datas dos ativos utilizados:{" "}
                        {civilDateLabel(data.wealth.dateFrom)}
                        {data.wealth.dateFrom.getTime() !==
                          data.wealth.dateTo.getTime() &&
                          ` a ${civilDateLabel(data.wealth.dateTo)}`}
                        .
                      </p>
                    )}
                    {data.wealth.undated > 0 && (
                      <p>Há ativos incluídos sem data informada.</p>
                    )}
                    {data.wealth.foldedPositions > 0 && (
                      <p>
                        As posições informadas como incorporadas ao saldo da
                        conta entram uma vez.
                      </p>
                    )}
                  </>
                ) : data.wealth.ambiguousConnections > 0 ? (
                  <>
                    <p>
                      Confirme se os saldos das contas já incluem as posições de
                      investimento para evitar dupla contagem.
                    </p>
                    <Link
                      href="/app/contas"
                      className={
                        control +
                        " -ms-3 underline underline-offset-4 hover:text-overview-text"
                      }
                    >
                      Conferir tratamento nas contas
                    </Link>
                  </>
                ) : (
                  <p>Os ativos observados em BRL estão indisponíveis.</p>
                )}
              </div>
              <dl className="mt-6 grid gap-4 border-t border-overview-border pt-4 sm:grid-cols-3">
                {[
                  { label: "Saldo em contas", total: data.balances },
                  { label: "Total investido", total: data.investments },
                  {
                    label: "Obrigações registradas",
                    total: data.wealth.obligations,
                  },
                ].map(({ label, total }) => (
                  <div className="min-w-0" key={label}>
                    <dt className="text-xs text-overview-muted sm:text-sm">
                      {label}
                    </dt>
                    <dd className="mt-1 break-words text-lg leading-tight font-semibold tabular-nums">
                      <DisplayAmount value={total.value} hidden={hidden} />
                    </dd>
                    {total.known > 0 && (
                      <dd className="mt-1 text-xs text-overview-muted">
                        Subtotal observado
                        {total.omitted ? " · com lacunas" : ""}
                      </dd>
                    )}
                  </div>
                ))}
              </dl>
            </section>
            <ConnectionsOverview data={data.overview} showLink />
          </div>

          <section aria-labelledby="fluxo-titulo" className={panel}>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2
                  id="fluxo-titulo"
                  className="text-lg font-semibold tracking-tight sm:text-xl"
                >
                  Fluxo financeiro
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {civilDateLabel(range.from)} a {civilDateLabel(range.to)} ·
                  BRL
                </p>
              </div>
              <nav
                aria-label="Período do dashboard"
                className="flex max-w-full flex-wrap items-center gap-0.5 rounded-md bg-muted p-1"
              >
                {(
                  Object.entries(dashboardPeriods) as [
                    DashboardPeriod,
                    string,
                  ][]
                ).map(([period, label]) => (
                  <Link
                    key={period}
                    href={pageLink(period, hidden)}
                    scroll={false}
                    aria-current={range.period === period ? "page" : undefined}
                    className={
                      control +
                      (range.period === period
                        ? " bg-surface text-foreground shadow-sm"
                        : " text-muted-foreground hover:text-foreground")
                    }
                  >
                    {label}
                  </Link>
                ))}
              </nav>
            </div>
            <dl className="grid gap-4 border-y border-border py-4 sm:grid-cols-3">
              {(
                [
                  ["Receitas", data.flow.period.income],
                  ["Despesas líquidas", data.flow.period.expense],
                  ["Resultado do período", data.flow.period.result],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="mt-1 break-words text-lg font-semibold tracking-tight tabular-nums sm:text-2xl">
                    <DisplayAmount value={value} hidden={hidden} />
                  </dd>
                </div>
              ))}
            </dl>
            <p className="my-4 text-xs leading-relaxed text-muted-foreground">
              Totais parciais de receitas e despesas classificadas.{" "}
              {data.flow.excluded > 0
                ? `${data.flow.excluded} movimentações ficaram fora dos indicadores.`
                : ""}
              {data.flow.unresolvedRefunds > 0
                ? ` Estornos sem vínculo confirmado ficaram pendentes (${data.flow.unresolvedRefunds}).`
                : ""}
            </p>
            <ChartSeries
              title="Comparativo mensal"
              labels={["Receitas", "Despesas líquidas"]}
              hidden={hidden}
              period="month"
              rows={data.flow.months.map((row) => ({
                key: row.month,
                first: row.income,
                second: row.expense,
                result: row.result,
              }))}
            />
          </section>

          <div className="grid items-start gap-5 xl:grid-cols-2">
            <section aria-labelledby="categorias-titulo" className={panel}>
              <SectionHeader
                id="categorias-titulo"
                title="Despesas por categoria"
                href="/app/transacoes"
                link="Ver transações"
              />
              <Distribution
                hidden={hidden}
                items={data.flow.categories.map(({ name, total }) => ({
                  name,
                  amount: total,
                }))}
                empty="Nenhuma despesa classificada no período."
              />
            </section>
            <section aria-labelledby="evolucao-titulo" className={panel}>
              <SectionHeader
                id="evolucao-titulo"
                title="Evolução observada"
                href="/app/investimentos"
                link="Ver investimentos"
              />
              <p className="mb-3 text-xs text-muted-foreground">
                As séries em BRL usam as datas em que todas as conexões têm
                catálogos completos e o mesmo conjunto comparável de contas e
                posições.
              </p>
              <ChartSeries
                title="Saldos e investimentos observados"
                labels={["Contas", "Investimentos"]}
                hidden={hidden}
                period="day"
                rows={data.timeline.map((row) => ({
                  key: row.day,
                  first: row.bank,
                  second: row.investments,
                }))}
              />
            </section>
          </div>

          <section aria-labelledby="distribuicao-titulo" className={panel}>
            <SectionHeader
              id="distribuicao-titulo"
              title="Distribuição de ativos observados"
            />
            <div className="grid gap-5 md:grid-cols-3">
              <div>
                <h3 className="mb-3 text-sm font-medium">
                  Contas por instituição
                </h3>
                <Distribution
                  hidden={hidden}
                  items={data.institutions.map((row) => ({
                    name: row.name,
                    amount: row.bank,
                  }))}
                  empty="Saldos indisponíveis."
                />
              </div>
              <div>
                <h3 className="mb-3 text-sm font-medium">
                  Investimentos por instituição
                </h3>
                <Distribution
                  hidden={hidden}
                  items={data.institutions.map((row) => ({
                    name: row.name,
                    amount: row.investments,
                  }))}
                  empty="Posições indisponíveis."
                />
              </div>
              <div>
                <h3 className="mb-3 text-sm font-medium">
                  Investimentos por tipo
                </h3>
                <Distribution
                  hidden={hidden}
                  items={data.assetTypes}
                  empty="Posições indisponíveis."
                />
              </div>
            </div>
          </section>

          <div className="grid gap-5 xl:grid-cols-2">
            <section aria-labelledby="movimentos-titulo" className={panel}>
              <SectionHeader
                id="movimentos-titulo"
                title="Movimentações recentes"
                href="/app/transacoes"
                link="Ver extrato completo"
              />
              {data.recent.length ? (
                <ul className="divide-y divide-border">
                  {data.recent.map((row) => (
                    <li key={row.id}>
                      <Link
                        href={`/app/transacoes/${row.id}`}
                        className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-2 rounded-md py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <div className="min-w-0 max-w-full">
                          <p className="truncate text-sm font-medium">
                            {row.description || "Movimentação sem descrição"}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {civilDateLabel(row.movementDate)} ·{" "}
                            {row.outgoingLinks.length ||
                            row.incomingLinks.length
                              ? classifications.INTERNAL_TRANSFER
                              : classifications[row.classification]}
                          </p>
                        </div>
                        <span className="text-sm font-semibold tabular-nums">
                          <DisplayAmount
                            value={row.amount}
                            currency={row.currency}
                            hidden={hidden}
                          />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Nenhuma movimentação no período.
                </p>
              )}
            </section>
            <section aria-labelledby="vencimentos-titulo" className={panel}>
              <SectionHeader
                id="vencimentos-titulo"
                title="Próximos vencimentos"
                href="/app/cartoes"
                link="Ver cartões e faturas"
              />
              <p className="mb-2 text-xs text-muted-foreground">
                Datas informadas para os próximos 30 dias. Valores de fatura são
                os totais originais.
              </p>
              {data.bills.length || data.pendingObligations.length ? (
                <ul className="divide-y divide-border">
                  {data.bills.map((bill) => (
                    <li key={bill.id}>
                      <Link
                        href={`/app/cartoes/${bill.accountId}/faturas/${bill.id}`}
                        className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-md py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            {bill.account.name || "Fatura de cartão"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {civilDateLabel(bill.dueDate)} · Fatura
                          </p>
                        </div>
                        <span className="text-sm font-semibold tabular-nums">
                          <DisplayAmount
                            value={bill.totalAmount}
                            currency={bill.currency}
                            hidden={hidden}
                          />
                        </span>
                      </Link>
                    </li>
                  ))}
                  {data.pendingObligations.map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{row.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {civilDateLabel(row.dueDate)} · Obrigação
                        </p>
                      </div>
                      <span className="text-sm font-semibold tabular-nums">
                        <DisplayAmount
                          value={row.balance}
                          currency={row.currency}
                          hidden={hidden}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Nenhum vencimento informado.
                </p>
              )}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
