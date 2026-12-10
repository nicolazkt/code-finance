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
import { installCategories, updateCategory } from "../../finance-actions";

export const metadata = { title: "Categorias | Code Finance" };

export default async function CategoriesPage() {
  const { db, id } = await requireFinancialAccess();
  const categories = await financialRead(listCategories(db, id));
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
    </>
  );
}
