import {
  BackLink,
  Field,
  fieldStyle,
  surface,
} from "@/components/workspace/financial-ui";
import { FinancialForm } from "@/components/workspace/financial-form";
import { PageHeading } from "@/components/workspace/page-parts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import { listCategories } from "@/server/data/financial-workspace.mts";
import { listCategoryRules } from "@/server/data/financial-categorization.mts";
import { ruleCriteria } from "@/domain/finance/categorization.mts";
import { installCategories, updateCategory } from "../../finance-actions";
import { updateCategoryRule } from "../categorization-actions";

export const metadata = { title: "Categorias | Code Finance" };

const criteriaLabels = {
  originalCategory: "Categoria original",
  merchantName: "Estabelecimento informado",
  description: "Descrição original",
  operationType: "Tipo de operação",
} satisfies Record<(typeof ruleCriteria)[number], string>;

function RuleForm({
  categories,
  rule,
}: {
  categories: Awaited<ReturnType<typeof listCategories>>;
  rule?: Awaited<ReturnType<typeof listCategoryRules>>[number];
}) {
  return (
    <FinancialForm
      action={updateCategoryRule}
      label={rule ? "Salvar regra" : "Criar regra"}
    >
      {rule && <input type="hidden" name="id" value={rule.id} />}
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field label="Nome da regra">
          <input
            className={fieldStyle}
            name="name"
            maxLength={80}
            required
            defaultValue={rule?.name}
          />
        </Field>
        <Field label="Categoria aplicada">
          <select
            className={fieldStyle}
            name="categoryId"
            required
            defaultValue={rule?.categoryId ?? ""}
          >
            <option value="">Selecione uma categoria</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        {ruleCriteria.map((key) => (
          <Field key={key} label={criteriaLabels[key]}>
            <input
              className={fieldStyle}
              name={key}
              maxLength={250}
              defaultValue={rule?.[key] ?? ""}
            />
          </Field>
        ))}
        <Field label="Prioridade">
          <input
            className={fieldStyle}
            name="priority"
            type="number"
            min={1}
            max={1000}
            required
            defaultValue={rule?.priority ?? 100}
          />
        </Field>
        <label className="flex min-h-11 items-center gap-2 self-end text-sm">
          <input
            className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
            name="enabled"
            type="checkbox"
            defaultChecked={rule?.enabled ?? true}
          />
          Regra ativa
        </label>
      </div>
    </FinancialForm>
  );
}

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
        description="Organize os lançamentos sem alterar sua classificação financeira."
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
        <h2 className="text-lg font-semibold">Regras de categorização</h2>
        <p className="mt-2 mb-4 max-w-prose text-sm text-muted-foreground">
          As regras valem para lançamentos importados ou sincronizados
          novamente. Preencha ao menos um critério. Todos os campos preenchidos
          precisam corresponder ao texto original. O menor número tem
          prioridade. Se regras de mesma prioridade indicarem categorias
          diferentes, o lançamento fica sem categoria por regra.
        </p>
        {categories.length > 0 ? (
          <>
            <details className="border-b border-border">
              <summary className="flex min-h-12 cursor-pointer items-center rounded-sm text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">
                Nova regra
              </summary>
              <RuleForm categories={categories} />
            </details>
            {rules.map((rule) => (
              <details
                key={rule.id}
                className="border-b border-border last:border-0"
              >
                <summary className="flex min-h-12 cursor-pointer flex-wrap items-center gap-x-2 rounded-sm text-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring">
                  <span className="font-semibold">{rule.name}</span>
                  <span className="text-muted-foreground">
                    {rule.category.name} · {rule.enabled ? "Ativa" : "Pausada"}
                  </span>
                </summary>
                <RuleForm categories={categories} rule={rule} />
              </details>
            ))}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Crie uma categoria para cadastrar a primeira regra.
          </p>
        )}
      </section>
    </>
  );
}
