import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  CalendarDays,
  ChevronDown,
} from "lucide-react";
import Link from "next/link";
import { FinanceChart } from "@/components/workspace/finance-chart";
import { PageHeading } from "@/components/workspace/page-parts";
import {
  experiencePeriods,
  experienceRange,
  type ExperienceRange,
  type FlowKind,
  type FlowFilters,
  type ObservedMovement,
} from "@/domain/finance/experience-analytics.mts";
import { civilDateLabel } from "@/domain/finance/presentation.mts";
import {
  currentBrazilianDay,
  isoDay,
  movementDate,
} from "@/domain/finance/values.mts";
import { cn } from "@/lib/utils";
import { requireFinancialAccess } from "@/server/auth/access";
import { readExperienceFlow } from "@/server/data/experience-analytics.mts";
import {
  AnalysisAmount,
  AnalysisEmpty,
  AnalysisPanel,
  AnalysisUnavailable,
  analysisControl,
  analysisField,
  analysisLabel,
  analysisNumber,
} from "./experience-analysis-ui";
import { readExperiencePreferences } from "./experience-preferences";

type Parameters = Record<string, string | string[] | undefined>;
type Flow = Awaited<ReturnType<typeof readExperienceFlow>>;
type Group = Flow["categories"][number];
type GroupOption = Pick<Group, "key" | "label">;
type MovementListRow = Pick<
  ObservedMovement,
  "id" | "day" | "category" | "institution" | "description" | "party"
> & { amount: string };

const filterKeys = {
  category: "categoria",
  institution: "instituicao",
  payment: "pagamento",
  party: "origem",
} as const;
const pageSize = 16;
const shortDate = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});
const monthDate = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

function safely(value: Parameters[string]) {
  return typeof value === "string" && value.length <= 240
    ? value.trim() || undefined
    : undefined;
}

function amountForDisplay(value: string, hidden: boolean): string;
function amountForDisplay(value: string | null, hidden: boolean): string | null;
function amountForDisplay(value: string | null, hidden: boolean) {
  return hidden && value !== null ? "masked" : value;
}

function withPeriod(params: URLSearchParams, range: ExperienceRange) {
  if (range.period === "custom") {
    params.set("inicio", isoDay(range.from));
    params.set("fim", isoDay(range.to));
  } else {
    params.set("periodo", range.period);
  }
  return params;
}

function periodParams(filters: FlowFilters) {
  const query = new URLSearchParams();
  for (const key of Object.keys(filterKeys) as (keyof FlowFilters)[]) {
    const value = filters[key];
    if (value) query.set(filterKeys[key], value);
  }
  return query;
}

function flowHref(href: string, params: URLSearchParams, section?: string) {
  return `${href}${params.size > 0 ? "?" + params : ""}${section ? "#" + section : ""}`;
}

function PeriodToolbar({
  range,
  filters,
  href,
  invalidDates,
}: {
  range: ExperienceRange;
  filters: FlowFilters;
  href: string;
  invalidDates: boolean;
}) {
  return (
    <section aria-label="Período de análise" className="mb-5 space-y-2 sm:mb-6">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
          {Object.entries(experiencePeriods).map(([period, label]) => (
            <Link
              key={period}
              href={flowHref(
                href,
                new URLSearchParams([
                  ...periodParams(filters),
                  ["periodo", period],
                ]),
              )}
              aria-current={range.period === period ? "page" : undefined}
              className={cn(
                analysisControl,
                range.period === period
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-accent/60",
              )}
            >
              {label}
            </Link>
          ))}
        </div>
        <details
          className="group w-full rounded-xl border border-border bg-surface open:p-3 sm:w-auto"
          open={range.period === "custom" || invalidDates ? true : undefined}
        >
          <summary
            className={cn(
              analysisControl,
              "cursor-pointer list-none hover:bg-accent/60 [&::-webkit-details-marker]:hidden",
            )}
          >
            <CalendarDays size={16} aria-hidden="true" />
            Datas personalizadas
            <ChevronDown
              size={14}
              className="motion-safe:transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <form
            method="get"
            action={href}
            className="mt-2 flex flex-wrap items-end gap-3 p-1"
          >
            {[...periodParams(filters)].map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
            <label className={analysisLabel}>
              Início
              <input
                className={analysisField}
                type="date"
                name="inicio"
                required
                min="1900-01-01"
                max={isoDay(currentBrazilianDay())}
                defaultValue={isoDay(range.from)}
              />
            </label>
            <label className={analysisLabel}>
              Fim
              <input
                className={analysisField}
                type="date"
                name="fim"
                required
                min="1900-01-01"
                max={isoDay(currentBrazilianDay())}
                defaultValue={isoDay(range.to)}
              />
            </label>
            <button
              type="submit"
              className={
                analysisControl + " bg-primary text-primary-foreground"
              }
            >
              Aplicar datas
            </button>
          </form>
        </details>
      </div>
      {invalidDates && (
        <p role="status" className="text-sm text-negative">
          Informe um intervalo de até 366 dias com datas até hoje.
        </p>
      )}
    </section>
  );
}

function Filters({
  range,
  filters,
  options,
  href,
  showPayments,
}: {
  range: ExperienceRange;
  filters: FlowFilters;
  options: Record<keyof Flow["options"], GroupOption[]>;
  href: string;
  showPayments: boolean;
}) {
  const controls = [
    { key: "category", label: "Categoria", options: options.category },
    { key: "institution", label: "Instituição", options: options.institution },
    ...(showPayments
      ? [
          {
            key: "payment" as const,
            label: "Meio de pagamento",
            options: options.payment,
          },
        ]
      : []),
  ] as const;
  return (
    <details
      className="group rounded-panel border border-border bg-surface"
      open={Object.values(filters).some(Boolean) ? true : undefined}
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-panel px-5 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        Filtros de análise
        <ChevronDown
          size={16}
          aria-hidden="true"
          className="motion-safe:transition-transform group-open:rotate-180"
        />
      </summary>
      <form
        method="get"
        action={href}
        className="flex flex-wrap items-end gap-3 border-t border-border p-5"
      >
        {[...withPeriod(new URLSearchParams(), range)].map(([key, value]) => (
          <input key={key} type="hidden" name={key} value={value} />
        ))}
        {filters.party && (
          <input type="hidden" name="origem" value={filters.party} />
        )}
        {controls.map(({ key, label, options }) => (
          <label
            key={key}
            className={cn(
              analysisLabel,
              "w-full sm:w-auto sm:min-w-40 sm:max-w-60",
            )}
          >
            {label}
            <select
              name={filterKeys[key]}
              className={analysisField}
              defaultValue={filters[key] ?? ""}
            >
              <option value="">Todos</option>
              {filters[key] &&
                !options.some((row) => row.key === filters[key]) && (
                  <option value={filters[key]}>Filtro atual</option>
                )}
              {options
                .toSorted((a, b) => a.label.localeCompare(b.label, "pt-BR"))
                .map(({ key, label }) => (
                  <option value={key} key={key}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
        ))}
        {filters.party && (
          <p className="self-center text-sm text-muted-foreground">
            Origem selecionada
          </p>
        )}
        <button
          type="submit"
          className={analysisControl + " bg-primary text-primary-foreground"}
        >
          Filtrar
        </button>
        {Object.values(filters).some(Boolean) && (
          <Link
            href={flowHref(href, withPeriod(new URLSearchParams(), range))}
            className={analysisControl + " hover:bg-accent"}
          >
            Limpar filtros
          </Link>
        )}
      </form>
    </details>
  );
}

function Ranking({
  title,
  rows,
  hidden,
  hrefFor,
  description,
}: {
  title: string;
  rows: Group[];
  hidden: boolean;
  hrefFor: (row: Group) => string;
  description?: string;
}) {
  return (
    <AnalysisPanel title={title} description={description}>
      {rows.length === 0 ? (
        <AnalysisEmpty>
          Nenhum lançamento elegível para este recorte.
        </AnalysisEmpty>
      ) : (
        <ol className="divide-y divide-border">
          {rows.slice(0, 7).map((row) => (
            <li key={row.key}>
              <Link
                href={hrefFor(row)}
                className="-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm hover:bg-accent/70 focus-visible:outline-2 focus-visible:outline-ring motion-safe:transition-colors"
              >
                <span className="min-w-0 wrap-anywhere font-medium">
                  {row.label}
                </span>
                <span className="flex shrink-0 items-center gap-2 tabular-nums">
                  <AnalysisAmount value={row.amount} hidden={hidden} />
                  <ArrowRight
                    size={14}
                    aria-hidden="true"
                    className="text-muted-foreground"
                  />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </AnalysisPanel>
  );
}

function MovementList({
  rows,
  hidden,
}: {
  rows: MovementListRow[];
  hidden: boolean;
}) {
  return rows.length === 0 ? (
    <AnalysisEmpty>Nenhum lançamento elegível para este recorte.</AnalysisEmpty>
  ) : (
    <ol className="divide-y divide-border">
      {rows.map((row) => (
        <li key={row.id}>
          <Link
            href={`/app/transacoes/${row.id}`}
            className="-mx-2 grid min-h-14 min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-2.5 text-sm hover:bg-accent/70 focus-visible:outline-2 focus-visible:outline-ring motion-safe:transition-colors"
          >
            <span className="min-w-0">
              <span className="block wrap-anywhere font-medium">
                {row.description ?? row.party ?? "Lançamento sem descrição"}
              </span>
              <span className="mt-0.5 block wrap-anywhere text-xs leading-relaxed text-muted-foreground">
                {civilDateLabel(movementDate(row.day))} · {row.category.label} ·{" "}
                {row.institution.label}
              </span>
            </span>
            <span className="text-right font-medium tabular-nums">
              <AnalysisAmount value={row.amount} hidden={hidden} />
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

export async function ExperienceFlowPage({
  kind,
  searchParams,
}: {
  kind: FlowKind;
  searchParams: Promise<Parameters>;
}) {
  const owner = await requireFinancialAccess();
  const params = await searchParams;
  const { hidden, period } = await readExperiencePreferences(owner.id);
  const range = experienceRange({
    ...params,
    periodo: params.periodo ?? period,
  });
  const filters = Object.fromEntries(
    (Object.keys(filterKeys) as (keyof FlowFilters)[]).map((key) => [
      key,
      safely(params[filterKeys[key]]),
    ]),
  ) as FlowFilters;
  const data = await readExperienceFlow(
    owner.db,
    owner.id,
    range,
    kind,
    filters,
  ).catch(() => null);
  const expense = kind === "expense";
  const title = expense ? "Despesas" : "Receitas";
  const href = expense ? "/app/despesas" : "/app/receitas";
  const Icon = expense ? ArrowUpRight : ArrowDownLeft;
  const from = civilDateLabel(range.from);
  const to = civilDateLabel(range.to);
  const nextHref = (filter: keyof FlowFilters, value: string) =>
    flowHref(
      href,
      withPeriod(periodParams({ ...filters, [filter]: value }), range),
      "lancamentos",
    );
  const pageCount = Math.max(
    1,
    Math.ceil((data?.movements.length ?? 0) / pageSize),
  );
  const requestedPage = Number(safely(params.pagina));
  const page = Number.isSafeInteger(requestedPage)
    ? Math.min(Math.max(requestedPage, 1), pageCount)
    : 1;
  const movementHref = (value: number) => {
    const query = withPeriod(periodParams(filters), range);
    query.set("pagina", String(value));
    return flowHref(href, query, "lancamentos");
  };
  const dateHref = (start: string, end: string) =>
    flowHref(
      href,
      new URLSearchParams([
        ...periodParams(filters),
        ["inicio", start],
        ["fim", end],
      ]),
      "lancamentos",
    );
  const metrics = data?.metrics;
  const displayGroups = (rows: Group[]) =>
    rows.map(({ key, label, amount }) => ({
      key,
      label,
      amount: amountForDisplay(amount, hidden),
    }));
  const displayMovements = (rows: ObservedMovement[]) =>
    rows.map(
      ({ id, day, category, institution, description, party, amount }) => ({
        id,
        day,
        category,
        institution,
        description,
        party,
        amount: amountForDisplay(amount.toFixed(), hidden),
      }),
    );
  const filterOptions = (rows: Group[]) =>
    rows.map(({ key, label }) => ({ key, label }));

  return (
    <>
      <PageHeading
        title={title}
        description={
          expense
            ? "Veja onde o dinheiro saiu, o que mudou e quais cobranças se repetem."
            : "Acompanhe as origens das entradas e entenda como sua renda mudou."
        }
      />
      <PeriodToolbar
        range={range}
        filters={filters}
        href={href}
        invalidDates={Boolean(
          (params.inicio || params.fim) && range.period !== "custom",
        )}
      />
      {data && metrics ? (
        <div className="space-y-5 sm:space-y-6">
          <section
            aria-label={`Resumo de ${title.toLowerCase()}`}
            className="grid gap-5 rounded-panel border border-overview-border bg-overview p-5 text-overview-text sm:grid-cols-2 sm:p-7 xl:grid-cols-[1fr_1fr_0.85fr]"
          >
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-sm font-medium text-overview-muted">
                <Icon size={17} aria-hidden="true" />
                {expense ? "Despesa líquida" : "Receita total"}
              </p>
              <p className="mt-2 wrap-anywhere text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
                <AnalysisAmount
                  value={amountForDisplay(metrics.total, hidden)}
                  hidden={hidden}
                />
              </p>
              <p className="mt-1 text-sm text-overview-muted">
                {from} a {to} · BRL
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-overview-muted">
                Variação em período equivalente
              </p>
              <p className="mt-2 wrap-anywhere text-2xl font-semibold tracking-tight tabular-nums">
                <AnalysisAmount
                  value={amountForDisplay(metrics.absolute, hidden)}
                  hidden={hidden}
                />
                {!hidden && metrics.percent !== null && (
                  <span className="ml-2 inline-block text-base font-medium text-overview-muted">
                    {analysisNumber(metrics.percent)}%
                  </span>
                )}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-overview-muted">
                {from} a {civilDateLabel(range.comparisonTo)} frente a{" "}
                {civilDateLabel(range.previousFrom)} a{" "}
                {civilDateLabel(range.previousTo)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-overview-muted">
                Média diária observada
              </p>
              <p className="mt-2 wrap-anywhere text-2xl font-semibold tracking-tight tabular-nums">
                <AnalysisAmount
                  value={amountForDisplay(metrics.average, hidden)}
                  hidden={hidden}
                />
              </p>
              <p className="mt-1 text-sm text-overview-muted">
                Sobre os dias corridos do recorte
              </p>
            </div>
          </section>
          <Filters
            range={range}
            filters={filters}
            options={{
              category: filterOptions(data.options.category),
              institution: filterOptions(data.options.institution),
              payment: filterOptions(data.options.payment),
            }}
            href={href}
            showPayments={expense}
          />
          {hidden ? (
            <AnalysisPanel title="Evolução do período">
              <AnalysisEmpty>
                Os gráficos estão ocultos pela preferência de privacidade.
              </AnalysisEmpty>
            </AnalysisPanel>
          ) : (
            <div className="grid min-w-0 gap-5 xl:grid-cols-2">
              <AnalysisPanel
                title="Evolução mensal"
                description="Histórico até o fim do período selecionado. Selecione um mês para abrir os lançamentos."
              >
                <FinanceChart
                  title={`${title} por mês`}
                  variant="bar"
                  rows={data.monthly.map(({ key, amount }) => {
                    const start = movementDate(key + "-01");
                    const end = new Date(
                      Date.UTC(
                        start.getUTCFullYear(),
                        start.getUTCMonth() + 1,
                        0,
                      ),
                    );
                    return {
                      label: monthDate.format(start),
                      values: [amount],
                      href:
                        amount === null
                          ? undefined
                          : dateHref(
                              isoDay(start),
                              isoDay(end > range.to ? range.to : end),
                            ),
                    };
                  })}
                  series={[{ label: title }]}
                />
              </AnalysisPanel>
              {expense && (
                <AnalysisPanel
                  title="Evolução diária"
                  description="Selecione um dia para ver os lançamentos correspondentes."
                >
                  {data.daily.length > 62 ? (
                    <AnalysisEmpty>
                      Selecione até 62 dias para visualizar os lançamentos dia a
                      dia.
                    </AnalysisEmpty>
                  ) : (
                    <FinanceChart
                      title="Despesas por dia"
                      rows={data.daily.map(({ key, amount }) => ({
                        label: shortDate.format(movementDate(key)),
                        values: [amount],
                        href: amount === null ? undefined : dateHref(key, key),
                      }))}
                      series={[{ label: title }]}
                    />
                  )}
                </AnalysisPanel>
              )}
              {!expense && (
                <AnalysisPanel title="Distribuição por categoria">
                  <FinanceChart
                    title="Principais categorias de receita"
                    variant="bar"
                    rows={data.categories
                      .slice(0, 6)
                      .map(({ key, label, amount }) => ({
                        label,
                        values: [amount],
                        href: nextHref("category", key),
                      }))}
                    series={[{ label: "Receitas" }]}
                  />
                </AnalysisPanel>
              )}
            </div>
          )}
          <div className="grid min-w-0 gap-5 xl:grid-cols-2">
            {expense && !hidden ? (
              <AnalysisPanel
                title="Distribuição por categoria"
                description="Totais líquidos. Estornos confirmados reduzem a categoria da despesa original."
              >
                <FinanceChart
                  title="Principais categorias de despesa"
                  variant="bar"
                  rows={data.categories
                    .slice(0, 6)
                    .map(({ key, label, amount }) => ({
                      label,
                      values: [amount],
                      href: nextHref("category", key),
                    }))}
                  series={[{ label: "Despesas" }]}
                />
              </AnalysisPanel>
            ) : (
              <Ranking
                title="Por categoria"
                rows={displayGroups(data.categories)}
                hidden={hidden}
                hrefFor={({ key }) => nextHref("category", key)}
                description={
                  expense
                    ? "Totais líquidos. Estornos confirmados reduzem a categoria da despesa original."
                    : undefined
                }
              />
            )}
            <Ranking
              title={expense ? "Estabelecimentos" : "Origens de receita"}
              rows={displayGroups(data.parties)}
              hidden={hidden}
              hrefFor={({ key }) => nextHref("party", key)}
            />
            <Ranking
              title="Por instituição"
              rows={displayGroups(data.institutions)}
              hidden={hidden}
              hrefFor={({ key }) => nextHref("institution", key)}
            />
            {expense && (
              <Ranking
                title="Por meio de pagamento"
                rows={displayGroups(data.payments)}
                hidden={hidden}
                hrefFor={({ key }) => nextHref("payment", key)}
              />
            )}
          </div>
          <AnalysisPanel
            title={expense ? "Despesas recorrentes" : "Receitas recorrentes"}
            id="recorrentes"
            description="Padrões mensais identificados a partir de três lançamentos da mesma origem na mesma conta."
          >
            {data.recurring.length === 0 ? (
              <AnalysisEmpty>
                Ainda não encontramos três ocorrências mensais com datas e
                valores próximos no histórico recente.
              </AnalysisEmpty>
            ) : (
              <ol className="divide-y divide-border">
                {data.recurring.slice(0, 8).map((row) => (
                  <li key={row.movementId}>
                    <Link
                      href={`/app/transacoes/${row.movementId}`}
                      className="-mx-2 flex min-h-12 justify-between gap-3 rounded-lg px-2 py-2 text-sm hover:bg-accent/70 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="min-w-0">
                        <span className="block wrap-anywhere font-medium">
                          {row.label}
                        </span>
                        <span className="block wrap-anywhere text-xs leading-relaxed text-muted-foreground">
                          {row.institution} ·{" "}
                          {row.dates
                            .map((day) => shortDate.format(movementDate(day)))
                            .join(", ")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        <AnalysisAmount
                          value={amountForDisplay(row.amount, hidden)}
                          hidden={hidden}
                        />
                        <span className="block text-xs text-muted-foreground">
                          valor típico
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </AnalysisPanel>
          {expense && (
            <AnalysisPanel title="Maiores despesas">
              <MovementList
                rows={displayMovements(data.largest)}
                hidden={hidden}
              />
            </AnalysisPanel>
          )}
          <AnalysisPanel
            title="Lançamentos"
            id="lancamentos"
            description={`${data.movements.length} lançamentos elegíveis em BRL filtrados no período.`}
          >
            <MovementList
              rows={displayMovements(
                data.movements.slice((page - 1) * pageSize, page * pageSize),
              )}
              hidden={hidden}
            />
            {pageCount > 1 && (
              <nav
                aria-label="Paginação dos lançamentos"
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                {page > 1 && (
                  <Link
                    href={movementHref(page - 1)}
                    className={analysisControl + " hover:bg-accent"}
                  >
                    Anterior
                  </Link>
                )}
                <span className="text-muted-foreground">
                  Página {page} de {pageCount}
                </span>
                {page < pageCount && (
                  <Link
                    href={movementHref(page + 1)}
                    className={analysisControl + " hover:bg-accent"}
                  >
                    Próxima
                  </Link>
                )}
              </nav>
            )}
          </AnalysisPanel>
          <p className="text-sm leading-relaxed text-muted-foreground">
            O fluxo considera lançamentos efetivados e classificados em BRL.
            Transferências, pagamentos de fatura, aplicações e resgates ficam
            fora dos totais.
          </p>
        </div>
      ) : (
        <AnalysisUnavailable />
      )}
    </>
  );
}
