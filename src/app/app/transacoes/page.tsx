import Link from "next/link";
import { Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Field,
  Notice,
  fieldStyle,
  surface,
  textLink,
} from "@/components/workspace/financial-ui";
import { PageHeading, StatusLabel } from "@/components/workspace/page-parts";
import {
  classifications,
  civilDateLabel,
  money,
  reviews,
} from "@/domain/finance/presentation.mts";
import { isoDay, movementDate } from "@/domain/finance/values.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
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

export const metadata = { title: "Transações | Code Finance" };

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
  const parsed = parseTransactionFilters(await searchParams);
  const filters = parsed.success ? parsed.data : null;
  const [options, data] = filters
    ? await financialRead(
        Promise.all([
          listFilterOptions(db, id),
          listTransactions(db, id, filters),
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
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <PageHeading
          title="Transações"
          description="Extrato das contas e cartões com filtros e revisão de lançamentos."
        />
        <Link href="/app/transacoes/categorias" className={textLink}>
          Gerenciar categorias e regras
        </Link>
      </div>
      {filters && options ? (
        <form action="/app/transacoes" className={surface + " mb-5 p-4 sm:p-5"}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <div className="min-w-0">
              <Field label="Pesquisar por descrição">
                <input
                  type="search"
                  className={fieldStyle}
                  name="q"
                  defaultValue={filters.q}
                  maxLength={100}
                  placeholder="Ex.: supermercado"
                />
              </Field>
            </div>
            <Button
              className="gap-2 bg-primary px-4 text-primary-foreground hover:enabled:brightness-90"
              type="submit"
            >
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
              filters.review
                ? true
                : undefined
            }
          >
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-sm text-sm font-medium text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring">
              <SlidersHorizontal size={16} aria-hidden="true" /> Período e
              outros filtros
            </summary>
            <div className="grid gap-3 pt-2 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="De">
                <input
                  type="date"
                  name="from"
                  required
                  className={fieldStyle}
                  defaultValue={filters.from}
                />
              </Field>
              <Field label="Até">
                <input
                  type="date"
                  name="to"
                  required
                  className={fieldStyle}
                  defaultValue={filters.to}
                />
              </Field>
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
                      {row.name ?? "Conta sem nome"}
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
            {data.totals.length ? (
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
                          {money(value, row.currency)}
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
                className={surface + " divide-y divide-border"}
                aria-label="Extrato"
              >
                {[...byDay].map(([day, rows]) => (
                  <section
                    key={day}
                    aria-label={civilDateLabel(rows[0].movementDate)}
                  >
                    <h2 className="bg-secondary/55 px-4 py-2.5 font-mono text-xs font-medium text-muted-foreground">
                      <time dateTime={day}>
                        {civilDateLabel(rows[0].movementDate)}
                      </time>
                    </h2>
                    <ul className="divide-y divide-border">
                      {rows.map((row) => {
                        const decision = effectiveDecision(row);
                        const description =
                          row.description ?? "Lançamento sem descrição";
                        return (
                          <li key={row.id} className="flex items-stretch">
                            <TransactionSelection
                              id={row.id}
                              description={description}
                            />
                            <Link
                              href={`/app/transacoes/${row.id}`}
                              className="grid min-h-16 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,auto)] gap-x-3 gap-y-2 px-4 py-3 hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_minmax(0,1fr)]"
                            >
                              <span className="min-w-0">
                                <span className="block text-sm font-semibold wrap-anywhere">
                                  {description}
                                </span>
                                <span className="mt-1 block text-xs leading-relaxed text-muted-foreground wrap-anywhere">
                                  {institutionName(row.account.connection)} ·{" "}
                                  {row.account.name ?? "Conta sem nome"}
                                </span>
                              </span>
                              <span className="row-start-2 col-span-2 min-w-0 text-xs leading-relaxed text-muted-foreground wrap-anywhere lg:col-span-1 lg:col-start-2 lg:row-start-1">
                                <span className="block font-medium text-foreground">
                                  {row.effectiveCategory?.name ??
                                    "Sem categoria efetiva"}
                                </span>
                                {classifications[decision.classification]} ·{" "}
                                {reviews[decision.review]}
                              </span>
                              <span className="col-start-2 row-start-1 max-w-[9rem] justify-self-end text-end font-mono text-xs font-medium wrap-anywhere sm:max-w-none sm:text-sm lg:col-start-3">
                                {money(row.amount, row.currency)}
                              </span>
                            </Link>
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
