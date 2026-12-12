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
        Ajuste opcional de obrigações (próximos 30 dias)
      </h2>
      <p className="text-sm leading-relaxed text-muted-foreground">
        O Code Finance já estima automaticamente suas obrigações dos próximos 30
        dias com base em faturas com saldo confirmado, empréstimos e despesas
        fixas recorrentes. Use este ajuste apenas se quiser complementar ou
        substituir a previsão automática (por exemplo, para incluir compromissos
        fora das contas conectadas). Valores informados há mais de 30 dias são
        sinalizados como desatualizados, mas a estimativa automática continua
        funcionando normalmente.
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
