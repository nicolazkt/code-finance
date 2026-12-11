import { FinancialForm } from "@/components/workspace/financial-form";
import { Field, fieldStyle } from "@/components/workspace/financial-ui";
import { classifications } from "@/domain/finance/presentation.mts";
import type { listCategoryRules } from "@/server/data/financial-categorization.mts";
import { updateCategoryRule } from "./categorization-actions";

const textCriteria = [
  ["originalCategory", "Categoria original"],
  ["merchantName", "Estabelecimento informado"],
  ["description", "Descrição original"],
  ["operationType", "Tipo de operação"],
] as const;

type Rule = Awaited<ReturnType<typeof listCategoryRules>>[number];
export type RuleSeed = Partial<Pick<Rule, (typeof textCriteria)[number][0]>>;

export function CategoryRuleForm({
  categories,
  rule,
  seed,
}: {
  categories: readonly { id: string; name: string }[];
  rule?: Rule;
  seed?: RuleSeed;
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
        <Field label="Categoria aplicada">
          <select
            className={fieldStyle}
            name="categoryId"
            defaultValue={rule?.categoryId ?? ""}
          >
            <option value="">Sem ação na categoria</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Classificação aplicada">
          <select
            className={fieldStyle}
            name="classification"
            defaultValue={rule?.classification ?? ""}
          >
            <option value="">Sem ação na classificação</option>
            {Object.entries(classifications).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {textCriteria.map(([key, label]) => (
          <Field key={key} label={label}>
            <input
              className={fieldStyle}
              name={key}
              maxLength={250}
              defaultValue={rule?.[key] ?? seed?.[key] ?? ""}
            />
          </Field>
        ))}
        <Field label="Tipo de conta">
          <select
            className={fieldStyle}
            name="accountType"
            defaultValue={rule?.accountType ?? ""}
          >
            <option value="">Todos</option>
            <option value="BANK">Conta bancária</option>
            <option value="CREDIT">Cartão de crédito</option>
          </select>
        </Field>
        <Field label="Sinal do valor importado">
          <select
            className={fieldStyle}
            name="amountSign"
            defaultValue={rule?.amountSign ?? ""}
          >
            <option value="">Qualquer sinal</option>
            <option value="POSITIVE">Positivo</option>
            <option value="NEGATIVE">Negativo</option>
          </select>
        </Field>
        <label className="flex min-h-11 w-fit items-center gap-2 text-sm">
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
