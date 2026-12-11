"use client";

import {
  createContext,
  useActionState,
  useContext,
  useId,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import {
  Field,
  fieldStyle,
  surface,
  textLink,
} from "@/components/workspace/financial-ui";
import { classifications } from "@/domain/finance/presentation.mts";
import type { FinancialFeedback } from "../finance-actions";
import { applyBatchReview } from "./categorization-actions";

const SelectionContext = createContext<{
  active: boolean;
  pending: boolean;
  ids: readonly string[];
  formId: string;
  toggle: (id: string) => void;
} | null>(null);

const selectionStyle =
  "size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const initialAssignment = {
  categoryId: "",
  classification: "",
  overwriteManual: false,
};

export function TransactionSelection({
  id,
  description,
}: {
  id: string;
  description: string;
}) {
  const selection = useContext(SelectionContext);
  if (!selection?.active) return null;
  return (
    <label className="grid min-h-11 min-w-11 cursor-pointer place-items-center self-stretch hover:bg-secondary">
      <input
        aria-label={`Selecionar ${description}`}
        className={selectionStyle}
        type="checkbox"
        form={selection.formId}
        name="ids"
        value={id}
        checked={selection.ids.includes(id)}
        disabled={selection.pending}
        onChange={() => selection.toggle(id)}
      />
    </label>
  );
}

export function BatchReview({
  categories,
  visibleIds,
  children,
}: {
  categories: readonly { id: string; name: string }[];
  visibleIds: readonly string[];
  children: ReactNode;
}) {
  const [active, setActive] = useState(false);
  const formId = useId();
  const [selected, setSelected] = useState<string[]>([]);
  const [assignment, setAssignment] = useState(initialAssignment);
  const [feedback, submit, pending] = useActionState(
    async (state: FinancialFeedback, form: FormData) => {
      const result = await applyBatchReview(state, form);
      if (result.ok) {
        setSelected([]);
        setAssignment(initialAssignment);
      }
      return result;
    },
    {},
  );
  const ids = visibleIds.filter((id) => selected.includes(id));

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id],
    );
  }

  return (
    <SelectionContext.Provider value={{ active, pending, ids, toggle, formId }}>
      {(active || visibleIds.length > 0) && (
        <Button
          aria-expanded={active}
          aria-controls="batch-review-controls"
          disabled={pending}
          className="mb-3 w-fit border border-border px-4 hover:bg-secondary"
          onClick={() => {
            setActive(!active);
            setSelected([]);
            setAssignment(initialAssignment);
          }}
        >
          {active ? "Encerrar seleção" : "Revisar em lote"}
        </Button>
      )}
      <form id={formId} action={submit} aria-busy={pending}>
        <fieldset
          id="batch-review-controls"
          hidden={!active}
          disabled={pending}
          className={surface + " mb-4 p-4 sm:p-5"}
        >
          <legend className="sr-only">Revisão em lote</legend>
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <p role="status" className="text-sm font-medium">
              {ids.length}{" "}
              {ids.length === 1
                ? "movimentação selecionada"
                : "movimentações selecionadas"}
            </p>
            {visibleIds.length > 0 && (
              <Button
                className="w-fit text-accent-foreground hover:bg-accent"
                onClick={() =>
                  setSelected(
                    ids.length === visibleIds.length ? [] : [...visibleIds],
                  )
                }
              >
                {ids.length === visibleIds.length
                  ? "Limpar seleção"
                  : "Selecionar toda a página"}
              </Button>
            )}
          </div>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <Field label="Categoria para a seleção">
              <select
                name="categoryId"
                className={fieldStyle}
                value={assignment.categoryId}
                onChange={(event) =>
                  setAssignment({
                    ...assignment,
                    categoryId: event.target.value,
                  })
                }
              >
                <option value="">Manter categoria</option>
                <option value="none">Sem categoria</option>
                {categories.map((category) => (
                  <option value={category.id} key={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Classificação para a seleção">
              <select
                name="classification"
                className={fieldStyle}
                value={assignment.classification}
                onChange={(event) =>
                  setAssignment({
                    ...assignment,
                    classification: event.target.value,
                  })
                }
              >
                <option value="">Manter classificação</option>
                {Object.entries(classifications).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <label className="mt-2 flex min-h-11 w-fit items-center gap-2 text-sm">
            <input
              className={selectionStyle}
              name="overwriteManual"
              type="checkbox"
              checked={assignment.overwriteManual}
              onChange={(event) =>
                setAssignment({
                  ...assignment,
                  overwriteManual: event.target.checked,
                })
              }
            />
            Substituir decisões manuais da seleção
          </label>
          <Button
            className="mt-2 w-fit bg-primary px-4 text-primary-foreground hover:enabled:brightness-90 disabled:opacity-60"
            type="submit"
            disabled={
              pending ||
              ids.length === 0 ||
              !(assignment.categoryId || assignment.classification)
            }
          >
            {pending ? "Aplicando…" : "Aplicar à seleção"}
          </Button>
          {ids.length > 0 && (
            <Link
              className={textLink + " mt-2 ml-2"}
              href={`/app/transacoes/categorias?selecao=${ids.join(",")}#regras`}
            >
              Criar regra da seleção
            </Link>
          )}
          <p
            role="status"
            className={
              feedback.ok
                ? "text-sm text-positive"
                : "text-sm text-muted-foreground"
            }
          >
            {pending ? "" : feedback.message}
          </p>
        </fieldset>
      </form>
      {children}
    </SelectionContext.Provider>
  );
}
