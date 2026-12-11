"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, fieldStyle } from "@/components/workspace/financial-ui";
import { saveHealthCommitment } from "../experience-actions";

export function HealthCommitmentForm({
  confirmed,
}: {
  confirmed: string | null;
}) {
  const [feedback, action, pending] = useActionState(saveHealthCommitment, {});
  return (
    <section id="obrigacoes" className="workspace-panel scroll-mt-20 space-y-3">
      <h2 className="text-xl font-semibold tracking-tight">
        Obrigações para os próximos 30 dias
      </h2>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Some as obrigações que ainda precisa pagar, incluindo faturas,
        financiamentos e parcelas. Confirme zero se não houver pagamentos. A
        análise aceita confirmações dos últimos sete dias.
      </p>
      {confirmed && (
        <p className="text-sm text-muted-foreground">
          Última confirmação em {confirmed}.
        </p>
      )}
      <form action={action} className="space-y-3">
        <Field label="Valor em reais">
          <input
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            maxLength={15}
            className={fieldStyle}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            disabled={pending}
            className="bg-primary px-4 text-primary-foreground"
          >
            Confirmar valor
          </Button>
          {confirmed && (
            <Button
              type="submit"
              name="clear"
              value="true"
              disabled={pending}
              className="border border-border px-4"
            >
              Remover confirmação
            </Button>
          )}
        </div>
        {feedback.message && (
          <p role="status" className="text-sm text-muted-foreground">
            {feedback.message}
          </p>
        )}
      </form>
    </section>
  );
}
