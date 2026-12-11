import Link from "next/link";
import { ChevronRight, Plus, Settings2 } from "lucide-react";
import { readExperiencePreferences } from "@/app/app/experience-preferences";
import { FinancialForm } from "@/components/workspace/financial-form";
import { Notice, surface } from "@/components/workspace/financial-ui";
import { PageHeading } from "@/components/workspace/page-parts";
import { categoryAnalysisPeriod } from "@/domain/finance/category-analysis.mts";
import { classifications, money } from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import { readCategoryAnalysis } from "@/server/data/category-analysis.mts";
import { listCategoryRules } from "@/server/data/financial-categorization.mts";
import { listCategories } from "@/server/data/financial-workspace.mts";
import { resourceId } from "@/validation/financial-workspace.mts";
import { selectionRuleSeed } from "@/server/data/category-management.mts";
import { installCategories } from "../../finance-actions";
import { valueVisibility } from "../../money-visibility";
import { CategoryRuleForm } from "../category-rule-form";
import { ReclassifyHistory } from "../reclassify-history";
import { CategoryIcon } from "./category-appearance";
import { CategoryFields } from "./category-fields";
import { CategoryPeriodFilter, categoryPeriodQuery } from "./category-period";

export const metadata = { title: "Categorias | Code Finance" };
const path = "/app/transacoes/categorias";
const disclosure =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db, id } = await requireFinancialAccess();
  const params = await searchParams;
  const period = categoryAnalysisPeriod(params);
  const selected =
    typeof params.selecao === "string"
      ? params.selecao.split(",").slice(0, 26)
      : [];
  const validSelection =
    selected.length > 0 &&
    selected.length <= 25 &&
    new Set(selected).size === selected.length &&
    selected.every((candidate) => resourceId.safeParse(candidate).success);
  const [{ hidden }, categories, rules, seed] = await financialRead(
    Promise.all([
      readExperiencePreferences(id),
      listCategories(db, id),
      listCategoryRules(db, id),
      validSelection ? selectionRuleSeed(db, id, selected) : null,
    ]),
  );
  const analysis =
    period && !hidden
      ? await financialRead(readCategoryAnalysis(db, id, period, categories))
      : null;
  const groups = categories.filter(({ parentId }) => !parentId);
  const suffix = period ? "?" + categoryPeriodQuery(period) : "";

  function categoryRow(category: (typeof categories)[number], nested: boolean) {
    const amount = analysis?.get(category.id)?.totals;
    return (
      <div key={category.id} className={nested ? "pl-5 sm:pl-10" : ""}>
        <div className="flex min-w-0 items-center justify-between gap-1">
          <Link
            href={`${path}/${category.id}${suffix}`}
            className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring"
          >
            <CategoryIcon icon={category.icon} color={category.color} />
            <span className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere">
              {category.name}
            </span>
            {hidden ? (
              <span className="text-sm text-muted-foreground">
                {valueVisibility(hidden, null)}
              </span>
            ) : amount?.some((value) => value != null) ? (
              <span className="text-right text-xs tabular-nums sm:text-sm">
                {amount[0] != null && (
                  <span className="block text-positive">
                    {money(amount[0], "BRL")}
                  </span>
                )}
                {amount[1] != null && (
                  <span className="block">{money(amount[1], "BRL")}</span>
                )}
              </span>
            ) : null}
            <ChevronRight
              aria-hidden="true"
              size={16}
              className="shrink-0 text-muted-foreground"
            />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHeading
        title="Categorias"
        description="Veja para onde vai o dinheiro, organize seus lançamentos e personalize as regras de categorização."
      />
      <CategoryPeriodFilter path={path} period={period} />
      {!period && (
        <p role="alert" className="mb-4 text-sm text-negative">
          Escolha um intervalo válido de até 366 dias.
        </p>
      )}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
        <section
          className={surface + " p-4 sm:p-5"}
          aria-labelledby="category-list-title"
        >
          <div className="mb-3">
            <h2
              className="text-lg font-semibold tracking-tight"
              id="category-list-title"
            >
              Por categoria
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Receitas e despesas efetivadas em reais. O total da categoria
              principal inclui as subcategorias.
            </p>
          </div>
          {groups.length ? (
            <div className="divide-y divide-border">
              {groups.map((group) => (
                <div key={group.id} className="py-1.5">
                  {categoryRow(group, false)}
                  {categories
                    .filter((category) => category.parentId === group.id)
                    .map((category) => categoryRow(category, true))}
                </div>
              ))}
            </div>
          ) : (
            <Notice title="Nenhuma categoria criada">
              Comece com o catálogo sugerido ou crie categorias próprias.
            </Notice>
          )}
        </section>
        <div className="grid content-start gap-5">
          <section
            className={surface + " p-4 sm:p-5"}
            aria-labelledby="category-management-title"
          >
            <h2
              id="category-management-title"
              className="text-lg font-semibold tracking-tight"
            >
              Organização
            </h2>
            <details className="mt-2">
              <summary className={disclosure}>
                <Plus size={17} aria-hidden="true" /> Nova categoria
              </summary>
              <CategoryFields categories={categories} />
            </details>
            {categories.every(({ starterKey }) => !starterKey) && (
              <FinancialForm
                action={installCategories}
                label="Adicionar categorias iniciais"
              />
            )}
          </section>
          <section id="regras" className={surface + " scroll-mt-5 p-4 sm:p-5"}>
            <h2 className="text-lg font-semibold tracking-tight">
              Regras personalizadas
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Todos os critérios preenchidos precisam corresponder ao
              lançamento. Quanto menor o número de prioridade, mais cedo a regra
              é aplicada.
            </p>
            {selected.length > 0 && !seed && (
              <p className="mt-3 text-sm text-muted-foreground">
                A seleção não tem um estabelecimento, descrição ou categoria
                original em comum. Você pode preencher os critérios da nova
                regra.
              </p>
            )}
            <div className="mt-2 divide-y divide-border">
              <details open={selected.length > 0 || undefined}>
                <summary className={disclosure}>
                  <Plus size={17} aria-hidden="true" /> Nova regra
                </summary>
                <CategoryRuleForm
                  categories={categories}
                  seed={seed ?? undefined}
                />
              </details>
              {rules.map((rule) => (
                <details key={rule.id}>
                  <summary className={disclosure + " min-w-0 py-2"}>
                    <Settings2
                      size={16}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span className="min-w-0 wrap-anywhere">
                      {rule.name}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {[
                          rule.category?.name,
                          rule.classification &&
                            classifications[rule.classification],
                          rule.enabled ? "Ativa" : "Pausada",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </summary>
                  <CategoryRuleForm categories={categories} rule={rule} />
                </details>
              ))}
            </div>
            <ReclassifyHistory />
          </section>
        </div>
      </div>
    </>
  );
}
