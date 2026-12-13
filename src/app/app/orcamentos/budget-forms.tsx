"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, fieldStyle } from "@/components/workspace/financial-ui";
import {
  upsertCategoryBudgetAction,
  upsertOverallBudgetAction,
} from "../planning-actions";

export function OverallBudgetForm({
  month,
  currentLimit,
  currentNote,
}: {
  month: string;
  currentLimit: string | null;
  currentNote: string | null;
}) {
  const [feedback, action, pending] = useActionState(
    upsertOverallBudgetAction,
    {},
  );
  return (
    <form action={action} aria-busy={pending} className="space-y-3">
      <input type="hidden" name="month" value={month} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Limite mensal geral (R$)">
          <input
            name="overallLimit"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={currentLimit ?? ""}
            placeholder="Ex.: 3500,00"
            className={fieldStyle}
          />
        </Field>
        <Field label="Observação opcional">
          <input
            name="note"
            type="text"
            maxLength={240}
            defaultValue={currentNote ?? ""}
            placeholder="Ex.: Mês com revisão de despesas"
            className={fieldStyle}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" size="sm" disabled={pending}>
          {pending ? "Salvando…" : "Salvar orçamento geral"}
        </Button>
        {feedback.message && (
          <p
            role="status"
            className={
              feedback.ok
                ? "text-xs font-medium text-positive"
                : "text-xs text-negative"
            }
          >
            {feedback.message}
          </p>
        )}
      </div>
    </form>
  );
}

export function CategoryBudgetForm({
  month,
  categories,
}: {
  month: string;
  categories: { id: string; name: string; parentId: string | null }[];
}) {
  const [feedback, action, pending] = useActionState(
    upsertCategoryBudgetAction,
    {},
  );
  return (
    <form action={action} aria-busy={pending} className="space-y-3">
      <input type="hidden" name="month" value={month} />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end">
        <Field label="Categoria de despesa">
          <select
            name="categoryId"
            required
            className={fieldStyle}
            defaultValue=""
          >
            <option value="" disabled>
              Escolha uma categoria
            </option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.parentId ? `↳ ${cat.name}` : cat.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Limite mensal (R$)">
          <input
            name="limitAmount"
            inputMode="decimal"
            autoComplete="off"
            required
            placeholder="Ex.: 800,00"
            className={fieldStyle}
          />
        </Field>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Salvando…" : "Definir limite"}
        </Button>
      </div>
      {feedback.message && (
        <p
          role="status"
          className={
            feedback.ok
              ? "text-xs font-medium text-positive"
              : "text-xs text-negative"
          }
        >
          {feedback.message}
        </p>
      )}
    </form>
  );
}
