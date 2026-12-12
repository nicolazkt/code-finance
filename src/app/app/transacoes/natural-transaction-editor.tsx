"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, fieldStyle } from "@/components/workspace/financial-ui";
import {
  categoryKindFor,
  naturalMovementOptions,
  type NaturalMovementChoice,
} from "@/domain/finance/classification-confidence.mts";
import { cn } from "@/lib/utils";
import { saveNaturalTransactionDecision } from "./categorization-actions";

export type EditorCategory = {
  id: string;
  name: string;
  parentId?: string | null;
  starterKey?: string | null;
};

export type SimilarMatchInfo = {
  label: string;
  total: number;
  eligibleOthers: number;
};

export function NaturalTransactionEditor({
  transactionId,
  initialChoice,
  initialCategoryId,
  categories,
  lockedToBillPayment = false,
  isManual = false,
  hasConfirmedLink = false,
  similarMatch = null,
  mode = "full",
}: {
  transactionId: string;
  initialChoice: NaturalMovementChoice;
  initialCategoryId: string | null;
  categories: readonly EditorCategory[];
  lockedToBillPayment?: boolean;
  isManual?: boolean;
  hasConfirmedLink?: boolean;
  similarMatch?: SimilarMatchInfo | null;
  mode?: "full" | "quick";
}) {
  const resolvedInitialChoice = lockedToBillPayment
    ? "BILL_PAYMENT"
    : initialChoice;
  const resolvedInitialCategory = initialCategoryId ?? "none";

  const [choice, setChoice] = useState<NaturalMovementChoice>(
    resolvedInitialChoice,
  );
  const [categoryId, setCategoryId] = useState<string>(resolvedInitialCategory);
  const [prevInitial, setPrevInitial] = useState({
    choice: resolvedInitialChoice,
    category: resolvedInitialCategory,
  });
  if (
    prevInitial.choice !== resolvedInitialChoice ||
    prevInitial.category !== resolvedInitialCategory
  ) {
    setPrevInitial({
      choice: resolvedInitialChoice,
      category: resolvedInitialCategory,
    });
    setChoice(resolvedInitialChoice);
    setCategoryId(resolvedInitialCategory);
  }
  const [rememberSimilar, setRememberSimilar] = useState(false);

  const [feedback, formAction, pending] = useActionState(
    saveNaturalTransactionDecision,
    {},
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const native = event.nativeEvent as SubmitEvent;
    const submitter =
      native.submitter instanceof HTMLElement ? native.submitter : undefined;
    const formData = new FormData(event.currentTarget, submitter);
    startTransition(() => {
      formAction(formData);
    });
  }

  const selectedOption =
    naturalMovementOptions.find((opt) => opt.key === choice) ??
    naturalMovementOptions[0];
  const needsCategory = selectedOption.needsCategory;

  const compatibleCategories = needsCategory
    ? categories.filter((cat) => {
        const kind = categoryKindFor(cat, categories);
        return kind === "BOTH" || kind === needsCategory;
      })
    : [];

  // Ensure the currently selected category stays selectable even if its kind differs
  const effectiveCategoryValue =
    categoryId === "none" ||
    compatibleCategories.some((cat) => cat.id === categoryId)
      ? categoryId
      : "none";

  const availableOptions = lockedToBillPayment
    ? naturalMovementOptions.filter((opt) => opt.key === "BILL_PAYMENT")
    : naturalMovementOptions;

  return (
    <div className="space-y-4">
      {hasConfirmedLink && (
        <p className="rounded-lg bg-secondary/70 px-3 py-2.5 text-sm text-muted-foreground">
          Esta movimentação possui um vínculo confirmado. A escolha abaixo vale
          caso o vínculo seja desfeito.
        </p>
      )}

      <form onSubmit={handleSubmit} aria-busy={pending} className="space-y-4">
        <input type="hidden" name="id" value={transactionId} />
        <input type="hidden" name="choice" value={choice} />
        {mode === "quick" && <input type="hidden" name="quickMode" value="1" />}

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-foreground">
            {mode === "full"
              ? "1. Que tipo de movimentação é esta?"
              : "Que tipo de movimentação é esta?"}
          </legend>
          {mode === "full" ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {availableOptions.map((option) => {
                const active = choice === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={active}
                    disabled={pending}
                    onClick={() => {
                      setChoice(option.key);
                      if (!option.needsCategory) {
                        setCategoryId("none");
                      }
                    }}
                    className={cn(
                      "flex min-h-12 flex-col items-start rounded-xl border px-3.5 py-2.5 text-left touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,border-color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.99]",
                      active
                        ? "border-primary bg-primary/8 text-foreground shadow-xs"
                        : "border-border bg-background text-foreground hover:bg-secondary/60",
                    )}
                  >
                    <span className="text-sm font-semibold leading-snug">
                      {option.label}
                    </span>
                    <span className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {option.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <select
              aria-label="Tipo de movimentação"
              className={fieldStyle}
              value={choice}
              disabled={pending}
              onChange={(event) => {
                const next = event.target.value as NaturalMovementChoice;
                setChoice(next);
                const opt = naturalMovementOptions.find((o) => o.key === next);
                if (!opt?.needsCategory) {
                  setCategoryId("none");
                }
              }}
            >
              {availableOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </fieldset>

        {needsCategory && (
          <Field
            label={
              mode === "full"
                ? "2. Em qual categoria ela se encaixa?"
                : "Categoria"
            }
          >
            <select
              name="categoryId"
              aria-label={
                mode === "full"
                  ? "Em qual categoria ela se encaixa?"
                  : "Categoria"
              }
              className={fieldStyle}
              value={effectiveCategoryValue}
              disabled={pending}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="none">Sem categoria específica</option>
              {compatibleCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        {!needsCategory && (
          <input type="hidden" name="categoryId" value="none" />
        )}

        {similarMatch && (
          <div className="rounded-xl border border-border bg-background px-3.5 py-3">
            <label className="flex min-h-10 cursor-pointer items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                name="rememberSimilar"
                checked={rememberSimilar}
                disabled={pending}
                onChange={(event) => setRememberSimilar(event.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
              <span className="min-w-0 space-y-1">
                <span className="flex items-center gap-1.5 font-medium text-foreground">
                  <Sparkles
                    size={14}
                    className="shrink-0 text-accent-foreground"
                    aria-hidden="true"
                  />
                  {mode === "full"
                    ? "3. Deseja lembrar essa escolha para movimentações semelhantes?"
                    : "Lembrar para movimentações semelhantes"}
                </span>
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  Aplica-se a{" "}
                  <strong className="font-semibold text-foreground">
                    {similarMatch.total}{" "}
                    {similarMatch.total === 1
                      ? "movimentação"
                      : "movimentações"}
                  </strong>{" "}
                  com &ldquo;{similarMatch.label}&rdquo; no mesmo sentido
                  {similarMatch.eligibleOthers > 0
                    ? ` (atualiza automaticamente mais ${similarMatch.eligibleOthers} agora, sem sobrescrever escolhas manuais).`
                    : " e às próximas que chegarem."}
                </span>
              </span>
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="submit"
            name="intent"
            value="save"
            variant="primary"
            disabled={pending}
          >
            {pending
              ? "Salvando…"
              : mode === "quick"
                ? "Atualizar categoria"
                : "Salvar escolha"}
          </Button>
          {isManual && (
            <Button
              type="submit"
              name="intent"
              value="restore"
              variant="secondary"
              disabled={pending}
            >
              <RotateCcw size={15} aria-hidden="true" />
              Restaurar automático
            </Button>
          )}
        </div>

        {feedback.message && (
          <p
            role="status"
            className={
              feedback.ok
                ? "text-sm font-medium text-positive"
                : "text-sm text-muted-foreground"
            }
          >
            {feedback.message}
          </p>
        )}
      </form>
    </div>
  );
}
