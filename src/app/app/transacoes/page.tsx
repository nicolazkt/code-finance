import Link from "next/link";
import { Search, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Field,
  Notice,
  fieldStyle,
  surface,
  textLink,
} from "@/components/workspace/financial-ui";
import { PageHeading, StatusLabel } from "@/components/workspace/page-parts";
import { PeriodToolbar } from "@/components/workspace/period-toolbar";
import {
  classificationToNatural,
  confidenceMeta,
  movementConfidence,
} from "@/domain/finance/classification-confidence.mts";
import {
  classifications,
  civilDateLabel,
  reviews,
} from "@/domain/finance/presentation.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
  movementDate,
} from "@/domain/finance/values.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  accountDisplayName,
  effectiveDecision,
  institutionName,
  listFilterOptions,
  listTransactions,
  type ListedTransaction,
} from "@/server/data/financial-workspace.mts";
import {
  parseTransactionFilters,
  type TransactionFilters,
} from "@/validation/financial-workspace.mts";
import { BatchReview, TransactionSelection } from "./batch-review";
import { readExperiencePreferences } from "../experience-preferences";
import { moneyVisibility } from "../money-visibility";
import { CategoryIcon } from "./categorias/category-appearance";
import { NaturalTransactionEditor } from "./natural-transaction-editor";
import { TransactionPreview } from "./transaction-preview";

export const metadata = { title: "Transações | Code Finance" };

const quickFilters = [
  [undefined, "Todas"],
  ["EXPENSE", "Despesas"],
  ["INCOME", "Receitas"],
  ["INTERNAL_TRANSFER", "Transferências"],
  ["BILL_PAYMENT", "Faturas"],
  ["INVESTMENT_APPLICATION", "Aplicações"],
  ["INVESTMENT_REDEMPTION", "Resgates"],
  ["REVERSAL", "Estornos"],
] as const;

function buildExtratoPresets(today: Date) {
  const todayIso = isoDay(today);
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  const currentMonthStart = new Date(Date.UTC(year, month, 1));
  const currentMonthEnd = new Date(Date.UTC(year, month + 1, 0));
  const prevMonthEnd = new Date(Date.UTC(year, month, 0));
  const prevMonthStart = new Date(
    Date.UTC(prevMonthEnd.getUTCFullYear(), prevMonthEnd.getUTCMonth(), 1),
  );
  return [
    {
      key: "month",
      label: "Este mês",
      from: isoDay(currentMonthStart),
      to: isoDay(currentMonthEnd),
    },
    {
      key: "prev_month",
      label: "Mês anterior",
      from: isoDay(prevMonthStart),
      to: isoDay(prevMonthEnd),
    },
    {
      key: "3m",
      label: "3 meses",
      from: isoDay(addDays(today, -89)),
      to: todayIso,
    },
    {
      key: "12m",
      label: "12 meses",
      from: isoDay(addDays(today, -364)),
      to: todayIso,
    },
    {
      key: "all",
      label: "Tudo",
      from: "2000-01-01",
      to: todayIso,
    },
  ] as const;
}

function pageUrl(filters: TransactionFilters, after?: string) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value && key !== "after") params.set(key, value);
  }
  if (after) params.set("after", after);
  return "/app/transacoes?" + params.toString();
}

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db, id } = await requireFinancialAccess();
  const [{ hidden, density, period }, query] = await Promise.all([
    readExperiencePreferences(id),
    searchParams,
  ]);
  const today = currentBrazilianDay();
  const preset =
    period === "month" || query.from || query.to || query.attention
      ? {}
      : {
          from: isoDay(addDays(today, period === "quarter" ? -89 : -364)),
          to: isoDay(today),
        };
  const parsed = parseTransactionFilters({ ...preset, ...query });
  const formatMoney = moneyVisibility(hidden);
  const filters = parsed.success ? parsed.data : null;
  const [options, data] = filters
    ? await financialRead(
        Promise.all([
          listFilterOptions(db, id),
          listTransactions(db, id, filters, 25, !hidden),
        ]),
      )
    : [null, null];
  const byDay = new Map<string, ListedTransaction[]>();
  for (const item of data?.items ?? []) {
    const key = isoDay(item.movementDate);
    const existing = byDay.get(key);
    if (existing) existing.push(item);
    else byDay.set(key, [item]);
  }
  const extratoPresets = buildExtratoPresets(today);
  const activeExtratoPeriod = filters
    ? (extratoPresets.find(
        (item) => item.from === filters.from && item.to === filters.to,
      )?.key ?? "custom")
    : "month";
  const periodHiddenParams: [string, string][] = filters
    ? Object.entries(filters).flatMap(([key, value]) =>
        value &&
        key !== "from" &&
        key !== "to" &&
        key !== "after" &&
        key !== "attention"
          ? [[key, value]]
          : [],
      )
    : [];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <PageHeading
          title="Transações"
          description="Encontre movimentações das suas contas e cartões, organize categorias e revise o que precisa de atenção."
        />
        <Link href="/app/transacoes/categorias" className={textLink}>
          Gerenciar categorias e regras
        </Link>
      </div>
      {filters && (
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <PeriodToolbar
            ariaLabel="Período do extrato"
            size="sm"
            scrollable
            items={extratoPresets.map((item) => ({
              key: item.key,
              label: item.label,
              href: pageUrl({
                ...filters,
                from: item.from,
                to: item.to,
                attention: undefined,
              }),
              scroll: false,
            }))}
            activePeriod={activeExtratoPeriod}
            action="/app/transacoes"
            from={filters.from}
            to={filters.to}
            fromParam="from"
            toParam="to"
            hiddenParams={periodHiddenParams}
          />
          <p className="text-xs font-medium text-muted-foreground">
            {civilDateLabel(movementDate(filters.from))} a{" "}
            {civilDateLabel(movementDate(filters.to))}
            {data ? ` · ${data.totalCount} lançamentos` : ""}
          </p>
        </div>
      )}
      {filters?.attention && data && (
        <section
          aria-label="Contexto da Saúde financeira"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-primary/25 bg-accent/50 px-4 py-3 text-sm"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-foreground">
              {filters.attention === "provisional"
                ? `Gastos provisórios no período da Saúde financeira (${data.totalCount})`
                : filters.attention === "unlinked-refunds"
                  ? `Reembolsos sem vínculo no período da Saúde financeira (${data.totalCount})`
                  : filters.attention === "health-all"
                    ? `Lançamentos que afetam a cobertura da Saúde financeira (${data.totalCount})`
                    : `Lançamentos a esclarecer na Saúde financeira (${data.totalCount})`}
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Período de {civilDateLabel(movementDate(filters.from))} a{" "}
              {civilDateLabel(movementDate(filters.to))} · somente movimentações
              efetivadas em BRL usadas no cálculo da cobertura econômica.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/app/saude" className={textLink}>
              Voltar para Saúde financeira
            </Link>
            <Link
              href={pageUrl({ ...filters, attention: undefined })}
              className={textLink}
            >
              Limpar recorte
            </Link>
          </div>
        </section>
      )}
      {filters && (
        <div className="mb-4">
          <SegmentedControl
            ariaLabel="Filtros rápidos por classificação"
            size="sm"
            scrollable
            ariaCurrent="true"
            activeKey={filters.classification ?? "ALL"}
            items={quickFilters.map(([classification, label]) => ({
              key: classification ?? "ALL",
              label,
              href: pageUrl({
                ...filters,
                classification,
                attention: undefined,
              }),
              scroll: false,
            }))}
          />
        </div>
      )}
      {filters && options ? (
        <form action="/app/transacoes" className={surface + " mb-5 p-4 sm:p-5"}>
          <input type="hidden" name="from" value={filters.from} />
          <input type="hidden" name="to" value={filters.to} />
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <div className="min-w-0">
              <Field label="Buscar movimentações">
                <input
                  type="search"
                  className={fieldStyle}
                  name="q"
                  defaultValue={filters.q}
                  maxLength={100}
                  placeholder="Descrição, estabelecimento ou categoria"
                />
              </Field>
            </div>
            <Button variant="primary" className="gap-2 px-4" type="submit">
              <Search size={17} aria-hidden="true" /> Filtrar
            </Button>
          </div>
          <details
            className="mt-3 border-t border-border"
            open={
              filters.institution ||
              filters.account ||
              filters.category ||
              filters.classification ||
              filters.review ||
              filters.status ||
              filters.payment
                ? true
                : undefined
            }
          >
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-sm text-sm font-medium text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring">
              <SlidersHorizontal size={16} aria-hidden="true" /> Outros filtros
            </summary>
            <div className="grid gap-3 pt-2 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="Instituição">
                <select
                  name="institution"
                  className={fieldStyle}
                  defaultValue={filters.institution ?? ""}
                >
                  <option value="">Todas</option>
                  {options.institutions.map((row) => (
                    <option key={row.id} value={row.id}>
                      {institutionName(row)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Conta ou cartão">
                <select
                  name="account"
                  className={fieldStyle}
                  defaultValue={filters.account ?? ""}
                >
                  <option value="">Todos</option>
                  {options.accounts.map((row) => (
                    <option key={row.id} value={row.id}>
                      {accountDisplayName(row)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Categoria">
                <select
                  name="category"
                  className={fieldStyle}
                  defaultValue={filters.category ?? ""}
                >
                  <option value="">Todas</option>
                  {options.categories.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Classificação">
                <select
                  name="classification"
                  className={fieldStyle}
                  defaultValue={filters.classification ?? ""}
                >
                  <option value="">Todas</option>
                  {Object.entries(classifications).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Revisão">
                <select
                  name="review"
                  className={fieldStyle}
                  defaultValue={filters.review ?? ""}
                >
                  <option value="">Todas</option>
                  {Object.entries(reviews).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ordenação">
                <select
                  name="order"
                  className={fieldStyle}
                  defaultValue={filters.order}
                >
                  <option value="newest">Mais recentes</option>
                  <option value="oldest">Mais antigas</option>
                </select>
              </Field>
              <Field label="Situação bancária">
                <select
                  name="status"
                  className={fieldStyle}
                  defaultValue={filters.status ?? ""}
                >
                  <option value="">Todas</option>
                  <option value="POSTED">Efetivadas</option>
                  <option value="PENDING">Pendentes no banco</option>
                </select>
              </Field>
              <Field label="Meio de pagamento">
                <select
                  name="payment"
                  className={fieldStyle}
                  defaultValue={filters.payment ?? ""}
                >
                  <option value="">Todos</option>
                  {options.payments.map((payment) => (
                    <option key={payment} value={payment}>
                      {payment}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap gap-3">
              <Button
                type="submit"
                className="border border-border px-4 hover:bg-secondary"
              >
                Aplicar filtros
              </Button>
              <Link href="/app/transacoes" className={textLink}>
                Limpar filtros
              </Link>
            </div>
          </details>
        </form>
      ) : (
        <Notice title="Filtros inválidos">
          <p role="alert">Confira o intervalo e os filtros selecionados.</p>
          <Link href="/app/transacoes" className={textLink}>
            Voltar ao mês atual
          </Link>
        </Notice>
      )}
      {data && filters && options && (
        <>
          <section
            className={surface + " mb-5 p-4 sm:p-5"}
            aria-label="Indicadores do extrato"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Movimentações do período</h2>
              <StatusLabel>Totais parciais</StatusLabel>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {civilDateLabel(movementDate(filters.from))} a{" "}
              {civilDateLabel(movementDate(filters.to))} · Receitas e despesas
              classificadas por data do lançamento.
            </p>
            <p className="mt-3 text-sm font-medium">
              {data.pending} pendentes de revisão
            </p>
            {hidden ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Valores ocultos
              </p>
            ) : data.totals.length ? (
              <ul className="mt-3 divide-y divide-border border-t border-border">
                {data.totals.map((row) => (
                  <li
                    key={row.currency}
                    className="grid grid-cols-3 gap-2 py-3 sm:grid-cols-[minmax(3rem,auto)_repeat(3,minmax(0,1fr))]"
                  >
                    <p className="col-span-3 font-mono text-xs font-semibold sm:col-span-1">
                      {row.currency}
                    </p>
                    {(
                      [
                        ["Receitas", row.income],
                        ["Despesas", row.expense],
                        ["Resultado", row.result],
                      ] as const
                    ).map(([name, value]) => (
                      <div key={name} className="min-w-0">
                        <p className="text-xs text-muted-foreground">{name}</p>
                        <p className="font-mono text-sm font-medium wrap-anywhere">
                          {formatMoney(value, row.currency)}
                        </p>
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                Sem receitas ou despesas elegíveis nos registros filtrados.
              </p>
            )}
          </section>
          <BatchReview
            key={pageUrl(filters, filters.after)}
            categories={options.categories.map(({ id, name }) => ({
              id,
              name,
            }))}
            visibleIds={data.items.map((row) => row.id)}
          >
            {byDay.size ? (
              <div
                className={surface + " divide-y divide-border overflow-hidden"}
                aria-label="Extrato"
              >
                {[...byDay].map(([day, rows]) => (
                  <section
                    key={day}
                    aria-label={civilDateLabel(rows[0].movementDate)}
                  >
                    <h2 className="bg-secondary/55 px-4 py-3 text-xs font-semibold text-muted-foreground">
                      <time dateTime={day}>
                        {civilDateLabel(rows[0].movementDate)}
                      </time>
                    </h2>
                    <ul className="divide-y divide-border">
                      {rows.map((row) => {
                        const decision = effectiveDecision(row);
                        const description =
                          row.description ?? "Lançamento sem descrição";
                        const hasLink = Boolean(
                          row.outgoingLinks.length || row.incomingLinks.length,
                        );
                        const confidence = movementConfidence({
                          classification: decision.classification,
                          classificationOrigin: row.classificationOrigin,
                          categoryOrigin: row.categoryOrigin,
                          categoryReason: row.categoryReason,
                          reviewState: decision.review,
                          hasLink,
                        });
                        const confidenceInfo = confidenceMeta[confidence];
                        const isManual =
                          row.categoryOrigin === "MANUAL" ||
                          row.classificationOrigin === "MANUAL";
                        return (
                          <li
                            key={row.id}
                            className="flex min-w-0 items-stretch px-1 sm:px-2"
                          >
                            <TransactionSelection
                              id={row.id}
                              description={description}
                            />
                            <Link
                              href={`/app/transacoes/${row.id}`}
                              className={`grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded-lg px-2 transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:gap-x-3 sm:px-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,auto)] ${density === "compact" ? "min-h-14 py-1.5" : "min-h-18 py-3"}`}
                            >
                              <span className="flex min-w-0 items-center gap-2 sm:gap-3">
                                <span className="hidden min-[400px]:block lg:block">
                                  <CategoryIcon
                                    icon={row.effectiveCategory?.icon}
                                    color={row.effectiveCategory?.color}
                                  />
                                </span>
                                <span className="min-w-0">
                                  <span className="block text-sm font-semibold wrap-anywhere">
                                    {description}
                                  </span>
                                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground wrap-anywhere">
                                    {institutionName(row.account.connection)} ·{" "}
                                    {accountDisplayName(row.account)}
                                  </span>
                                </span>
                              </span>
                              <span className="row-start-2 col-span-2 min-w-0 text-xs leading-relaxed text-muted-foreground wrap-anywhere min-[400px]:pl-11 sm:pl-12 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:pl-0">
                                <span className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-foreground">
                                    {row.effectiveCategory?.name ??
                                      classifications[decision.classification]}
                                  </span>
                                  <Badge tone={confidenceInfo.tone}>
                                    {confidenceInfo.label}
                                  </Badge>
                                </span>
                                {row.effectiveCategory && (
                                  <span className="block text-[0.72rem] text-muted-foreground">
                                    {classifications[decision.classification]}
                                  </span>
                                )}
                                {row.status === "PENDING" && (
                                  <span className="block font-medium text-accent-foreground">
                                    Pendente no banco
                                  </span>
                                )}
                              </span>
                              <span
                                className={`col-start-2 row-start-1 max-w-[7.5rem] justify-self-end text-end text-xs font-semibold wrap-anywhere tabular-nums sm:max-w-none sm:text-sm lg:col-start-3 ${decision.classification === "INCOME" ? "text-positive" : ""}`}
                              >
                                {formatMoney(row.amount, row.currency)}
                              </span>
                            </Link>
                            <TransactionPreview label={description}>
                              <p className="text-sm text-muted-foreground">
                                {civilDateLabel(row.movementDate)} ·{" "}
                                {institutionName(row.account.connection)} ·{" "}
                                {accountDisplayName(row.account)}
                              </p>
                              <p className="mt-3 text-2xl font-semibold tabular-nums">
                                {formatMoney(row.amount, row.currency)}
                              </p>
                              <div className="mt-1.5 mb-5 flex flex-wrap items-center gap-2">
                                <Badge tone={confidenceInfo.tone} dot>
                                  {confidenceInfo.label}
                                </Badge>
                                <span className="text-xs text-muted-foreground">
                                  {classifications[decision.classification]}
                                </span>
                              </div>
                              <NaturalTransactionEditor
                                transactionId={row.id}
                                initialChoice={classificationToNatural(
                                  decision.classification,
                                )}
                                initialCategoryId={
                                  row.effectiveCategory?.id ?? null
                                }
                                categories={options.categories}
                                lockedToBillPayment={
                                  row.operationType === "PAGAMENTO_FATURA"
                                }
                                isManual={isManual}
                                hasConfirmedLink={hasLink}
                                mode="quick"
                              />
                              <Link
                                href={`/app/transacoes/${row.id}`}
                                className={textLink + " mt-3"}
                              >
                                Abrir detalhes e opções avançadas
                              </Link>
                            </TransactionPreview>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            ) : (
              <Notice title="Nenhuma movimentação encontrada">
                Altere os filtros ou consulte um período anterior. A cobertura
                depende das conexões registradas.
              </Notice>
            )}
          </BatchReview>
          <nav
            className="mt-3 flex flex-wrap gap-2"
            aria-label="Paginação do extrato"
          >
            {filters.after && (
              <Link href={pageUrl(filters)} className={textLink}>
                Início dos resultados
              </Link>
            )}
            {data.next && (
              <Link href={pageUrl(filters, data.next)} className={textLink}>
                Próxima página
              </Link>
            )}
          </nav>
        </>
      )}
    </>
  );
}
