"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";
import { Pencil, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, fieldStyle } from "@/components/workspace/financial-ui";
import { renameAccount } from "@/app/app/finance-actions";

export function AccountRenameForm({
  accountId,
  currentDisplayName,
  originalName,
  kind = "card",
}: {
  accountId: string;
  currentDisplayName: string | null;
  originalName: string | null;
  kind?: "card" | "account";
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(currentDisplayName ?? originalName ?? "");
  const [feedback, action, pending] = useActionState(renameAccount, {});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const native = event.nativeEvent as SubmitEvent;
    const submitter =
      native.submitter instanceof HTMLElement ? native.submitter : undefined;
    const fd = new FormData(event.currentTarget, submitter);
    if (submitter?.getAttribute("value") === "restore") {
      setValue(originalName ?? "");
    }
    startTransition(() => {
      action(fd);
    });
  }

  const entityLabel = kind === "card" ? "cartão" : "conta";

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="gap-1.5"
        >
          <Pencil size={14} aria-hidden="true" />
          {open ? "Fechar edição" : `Renomear ${entityLabel}`}
        </Button>
        {currentDisplayName && originalName && (
          <p className="text-xs text-muted-foreground">
            Nome original da instituição:{" "}
            <span className="font-medium text-foreground">{originalName}</span>
          </p>
        )}
      </div>

      {open && (
        <form
          onSubmit={handleSubmit}
          aria-busy={pending}
          className="max-w-lg space-y-3 rounded-xl border border-border bg-surface p-4"
        >
          <input type="hidden" name="id" value={accountId} />
          <Field label={`Nome amigável do ${entityLabel}`}>
            <input
              name="name"
              type="text"
              maxLength={80}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={
                kind === "card"
                  ? "Ex.: Itaú Black, Nubank Ultravioleta"
                  : "Ex.: Conta corrente principal"
              }
              className={fieldStyle}
            />
          </Field>
          <p className="text-xs leading-relaxed text-muted-foreground">
            O nome original recebido do Open Finance é preservado separadamente
            e seu nome personalizado sobrevive às próximas sincronizações.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              name="intent"
              value="save"
              variant="primary"
              size="sm"
              disabled={pending || !value.trim()}
            >
              {pending ? "Salvando…" : "Salvar nome"}
            </Button>
            {currentDisplayName && (
              <Button
                type="submit"
                name="intent"
                value="restore"
                variant="secondary"
                size="sm"
                disabled={pending}
                className="gap-1.5"
              >
                <RotateCcw size={14} aria-hidden="true" />
                Restaurar nome original
              </Button>
            )}
          </div>
          {feedback.message && (
            <p
              role="status"
              className={
                feedback.ok
                  ? "text-xs font-medium text-positive"
                  : "text-xs text-muted-foreground"
              }
            >
              {feedback.message}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
