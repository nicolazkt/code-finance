import Link from "next/link";
import { notFound } from "next/navigation";
import { readExperiencePreferences } from "@/app/app/experience-preferences";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { FinanceChart } from "@/components/workspace/finance-chart";
import {
  BackLink,
  FinanceLink,
  Notice,
  surface,
  textLink,
} from "@/components/workspace/financial-ui";
import { PageHeading } from "@/components/workspace/page-parts";
import { categoryAnalysisPeriod } from "@/domain/finance/category-analysis.mts";
import { civilDateLabel, money } from "@/domain/finance/presentation.mts";
import { isoDay } from "@/domain/finance/values.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import { readCategoryAnalysis } from "@/server/data/category-analysis.mts";
import { listCategoryRules } from "@/server/data/financial-categorization.mts";
import {
  institutionName,
  listCategories,
  listTransactions,
} from "@/server/data/financial-workspace.mts";
import { resourceId } from "@/validation/financial-workspace.mts";
import { CategoryRuleForm } from "../../category-rule-form";
import { moneyVisibility } from "../../../money-visibility";
import { CategoryIcon } from "../category-appearance";
import { CategoryFields } from "../category-fields";
import { CategoryPeriodFilter, categoryPeriodQuery } from "../category-period";

export const metadata = { title: "Análise de categoria | Code Finance" };
const basePath = "/app/transacoes/categorias";
const series = [{ label: "Receitas" }, { label: "Despesas" }];
const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db, id } = await requireFinancialAccess();
  const resource = resourceId.safeParse((await params).id);
  if (!resource.success) notFound();
  const period = categoryAnalysisPeriod(await searchParams);
  const [{ hidden }, categories, rules] = await financialRead(
    Promise.all([
      readExperiencePreferences(id),
      listCategories(db, id),
      listCategoryRules(db, id),
    ]),
  );
  const category = categories.find((item) => item.id === resource.data);
  if (!category) notFound();
  const path = `${basePath}/${category.id}`;
  const suffix = period ? "?" + categoryPeriodQuery(period) : "";
  const movements = period
    ? {
        from: isoDay(period.from),
        to: isoDay(period.to),
        order: "newest" as const,
        category: category.id,
      }
    : null;
  const [analysis, transactions] = await financialRead(
    Promise.all([
      period && !hidden
        ? readCategoryAnalysis(db, id, period, categories)
        : null,
      movements ? listTransactions(db, id, movements, 6, false) : null,
    ]),
  );
  const summary = analysis?.get(category.id);
  const subcategories = categories.filter(
    ({ parentId }) => parentId === category.id,
  );
  const parent = categories.find(({ id }) => id === category.parentId);
  const associatedRules = rules.filter(
    ({ categoryId }) => categoryId === category.id,
  );
  const formatMoney = moneyVisibility(hidden);

  return (
    <>
      <BackLink href={basePath + suffix}>Categorias</BackLink>
      <div className="flex items-start gap-3">
        <CategoryIcon icon={category.icon} color={category.color} />
        <PageHeading
          title={category.name}
          description={
            parent
              ? `Subcategoria de ${parent.name}`
              : "Receitas e despesas efetivadas em reais no período selecionado."
          }
        />
      </div>
      <CategoryPeriodFilter path={path} period={period} />
      {!period ? (
        <Notice title="Período inválido">
          Escolha um intervalo de até 366 dias.
        </Notice>
      ) : hidden ? (
        <Notice title="Valores ocultos">
          Desative a ocultação de valores para consultar totais, variações e
          gráficos.
        </Notice>
      ) : (
        summary && (
          <>
            <section
              className="grid gap-3 sm:grid-cols-2"
              aria-label="Totais da categoria"
            >
              {series.map(({ label }, index) => (
                <div key={label} className={surface + " p-5"}>
                  <p className="text-sm font-medium text-muted-foreground">
                    {label}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                    <AnimatedNumber
                      value={summary.totals[index]}
                      currency="BRL"
                      format="currency"
                      unavailable="text"
                    />
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {summary.shares[index] == null
                      ? "Participação indisponível"
                      : `${percent.format(Number(summary.shares[index]))}% do total de ${label.toLowerCase()}`}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {summary.change[index] == null
                      ? "Variação indisponível"
                      : `${Number(summary.change[index]) > 0 ? "+" : ""}${percent.format(Number(summary.change[index]))}%`}
                    {" · "}
                    {civilDateLabel(period.priorFrom)} a{" "}
                    {civilDateLabel(period.priorTo)}
                  </p>
                </div>
              ))}
            </section>
            <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
              {summary.history.some(({ values }) =>
                values.some((value) => value != null),
              ) ? (
                <FinanceChart
                  title="Histórico mensal"
                  rows={summary.history}
                  series={series}
                  currency="BRL"
                />
              ) : (
                <Notice title="Sem histórico nesta categoria">
                  Receitas e despesas efetivadas aparecem aqui quando houver
                  movimentações elegíveis.
                </Notice>
              )}
              <section
                className={surface + " p-5"}
                aria-label="Estabelecimentos"
              >
                <h2 className="text-lg font-semibold tracking-tight">
                  Onde você mais gastou
                </h2>
                {summary.merchants.length ? (
                  <ol className="mt-2 divide-y divide-border">
                    {summary.merchants.map(({ name, value }, index) => (
                      <li
                        key={index}
                        className="flex items-center justify-between gap-3 py-2.5 text-sm"
                      >
                        <span className="min-w-0 wrap-anywhere">{name}</span>
                        <span className="shrink-0 tabular-nums">
                          {money(value, "BRL")}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Sem despesas com estabelecimento identificado no período.
                  </p>
                )}
              </section>
            </div>
          </>
        )
      )}
      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
        <section
          className={surface + " p-4 sm:p-5"}
          aria-label="Movimentações relacionadas"
        >
          <h2 className="mb-2 text-lg font-semibold tracking-tight">
            Movimentações relacionadas
          </h2>
          {transactions?.items.length && movements ? (
            <>
              <div className="divide-y divide-border">
                {transactions.items.map((row) => (
                  <FinanceLink
                    key={row.id}
                    href={`/app/transacoes/${row.id}`}
                    label={row.description ?? "Movimentação sem descrição"}
                    detail={`${civilDateLabel(row.movementDate)} · ${institutionName(row.account.connection)}`}
                    measure={formatMoney(row.amount, row.currency)}
                  />
                ))}
              </div>
              <Link
                className={textLink + " mt-2"}
                href={`/app/transacoes?from=${movements.from}&to=${movements.to}&category=${category.id}`}
              >
                Abrir extrato desta categoria
              </Link>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nenhuma movimentação relacionada no período.
            </p>
          )}
        </section>
        <section
          className={surface + " p-4 sm:p-5"}
          aria-label="Configuração da categoria"
        >
          <h2 className="text-lg font-semibold tracking-tight">
            Organização e regras
          </h2>
          <details className="border-b border-border py-2">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">
              Editar categoria
            </summary>
            <CategoryFields
              key={`${category.name}/${category.parentId}/${category.color}/${category.icon}`}
              categories={categories}
              category={category}
            />
          </details>
          {!parent && (
            <details className="border-b border-border py-2">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">
                Criar subcategoria
              </summary>
              <CategoryFields categories={categories} parentId={category.id} />
            </details>
          )}
          {subcategories.length > 0 && (
            <ul
              className="divide-y divide-border border-b border-border"
              aria-label="Subcategorias"
            >
              {subcategories.map(({ id, name }) => (
                <li key={id}>
                  <Link
                    className={textLink}
                    href={`${basePath}/${id}${suffix}`}
                  >
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="pt-3">
            <h3 className="text-sm font-semibold">Regras associadas</h3>
            {associatedRules.length ? (
              associatedRules.map((rule) => (
                <details key={rule.id} className="border-b border-border py-1">
                  <summary className="min-h-11 cursor-pointer py-3 text-sm focus-visible:outline-2 focus-visible:outline-ring">
                    {rule.name} · {rule.enabled ? "Ativa" : "Pausada"}
                  </summary>
                  <CategoryRuleForm categories={categories} rule={rule} />
                </details>
              ))
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                Nenhuma regra personalizada nesta categoria.
              </p>
            )}
            <Link
              href={basePath + suffix + "#regras"}
              className={textLink + " mt-1"}
            >
              Gerenciar regras
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}
