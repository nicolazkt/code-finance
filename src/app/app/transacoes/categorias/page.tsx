import {
  BackLink,
  Field,
  fieldStyle,
  surface,
} from "@/components/workspace/financial-ui";
import { FinancialForm } from "@/components/workspace/financial-form";
import { PageHeading } from "@/components/workspace/page-parts";
import { classifications } from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import { listCategories } from "@/server/data/financial-workspace.mts";
import { listCategoryRules } from "@/server/data/financial-categorization.mts";
import { installCategories, updateCategory } from "../../finance-actions";
import { CategoryRuleForm } from "../category-rule-form";
import { ReclassifyHistory } from "../reclassify-history";

export const metadata = { title: "Categorias | Code Finance" };

export default async function CategoriesPage() {
  const { db, id } = await requireFinancialAccess();
  const [categories, rules] = await financialRead(
    Promise.all([listCategories(db, id), listCategoryRules(db, id)]),
  );
  return (
    <>
      <BackLink href="/app/transacoes">Transações</BackLink>
      <PageHeading
        title="Categorias"
        description="Organize categorias e automatize decisões de revisão."
      />
      <section className={surface + " grid gap-4 p-4 sm:p-6 lg:grid-cols-2"}>
        <FinancialForm action={updateCategory} label="Criar categoria" primary>
          <Field label="Nome da nova categoria">
            <input className={fieldStyle} required maxLength={80} name="name" />
          </Field>
        </FinancialForm>
        <div className="self-end">
          <FinancialForm
            action={installCategories}
            label="Adicionar categorias iniciais"
          />
        </div>
      </section>
      {categories.length > 0 && (
        <section
          className={surface + " mt-5 divide-y divide-border"}
          aria-label="Categorias registradas"
        >
          {categories.map((category) => (
            <details className="px-4 sm:px-6" key={category.id}>
              <summary className="flex min-h-12 cursor-pointer items-center rounded-sm text-sm font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring">
                {category.name}
              </summary>
              <FinancialForm action={updateCategory} label="Renomear">
                <input type="hidden" name="id" value={category.id} />
                <Field label="Novo nome">
                  <input
                    defaultValue={category.name}
                    key={category.name}
                    name="name"
                    className={fieldStyle}
                    required
                    maxLength={80}
                  />
                </Field>
              </FinancialForm>
            </details>
          ))}
        </section>
      )}
      <section className={surface + " mt-5 p-4 sm:p-6"}>
        <h2 className="text-lg font-semibold">Regras personalizadas</h2>
        <p className="mt-2 mb-4 max-w-prose text-sm text-muted-foreground">
          Defina uma categoria, uma classificação ou ambas. Todos os critérios
          preenchidos precisam corresponder à movimentação importada. O menor
          número tem prioridade. Em caso de empate com decisões diferentes, vale
          a decisão automática do sistema para o campo em conflito.
        </p>
        <div className="mb-4 divide-y divide-border">
          <details>
            <summary className="flex min-h-12 cursor-pointer items-center rounded-sm text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">
              Nova regra
            </summary>
            <CategoryRuleForm categories={categories} />
          </details>
          {rules.map((rule) => (
            <details key={rule.id}>
              <summary className="flex min-h-12 cursor-pointer flex-wrap items-center gap-x-2 rounded-sm text-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring">
                <span className="font-semibold">{rule.name}</span>
                <span className="text-muted-foreground">
                  {[
                    rule.category?.name,
                    rule.classification && classifications[rule.classification],
                    rule.enabled ? "Ativa" : "Pausada",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </summary>
              <CategoryRuleForm categories={categories} rule={rule} />
            </details>
          ))}
        </div>
        <ReclassifyHistory />
      </section>
    </>
  );
}
