"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, fieldStyle } from "@/components/workspace/financial-ui";
import { saveHealthCommitment } from "../experience-actions";

export function HealthCommitmentForm({
  confirmed,
  embedded = false,
}: {
  confirmed: string | null;
  embedded?: boolean;
}) {
  const [feedback, action, pending] = useActionState(saveHealthCommitment, {});
  const body = (
    <div className="space-y-3">
      {!embedded && (
        <h2 className="text-lg font-semibold tracking-tight">
          Ajustes da previsão financeira (opcional)
        </h2>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
        A previsão dos próximos 30 dias já funciona automaticamente com seus
        dados. Use este campo apenas se quiser complementar compromissos fora do
        Open Finance ou confirmar zero obrigações extras. Ajustes com mais de 30
        dias são sinalizados sem interromper a previsão automática.
      </p>
      {confirmed && (
        <p className="text-xs text-muted-foreground">
          Último ajuste registrado em{" "}
          <strong className="font-medium text-foreground">{confirmed}</strong>.
        </p>
      )}
      <form action={action} className="space-y-3">
        <Field label="Complemento ou obrigação em reais">
          <input
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            maxLength={15}
            placeholder="0,00"
            className={fieldStyle}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" size="sm" disabled={pending}>
            {pending ? "Salvando…" : "Salvar ajuste"}
          </Button>
          {confirmed && (
            <Button
              type="submit"
              name="clear"
              value="true"
              variant="outline"
              size="sm"
              disabled={pending}
            >
              Remover ajuste
            </Button>
          )}
        </div>
        {feedback.message && (
          <p role="status" className="text-xs text-muted-foreground">
            {feedback.message}
          </p>
        )}
      </form>
    </div>
  );

  if (embedded) return body;

  return (
    <section id="obrigacoes" className="workspace-panel scroll-mt-20">
      {body}
    </section>
  );
}
