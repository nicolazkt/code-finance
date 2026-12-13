"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, fieldStyle } from "@/components/workspace/financial-ui";
import {
  subscriptionCadenceLabels,
  subscriptionCategoryLabels,
  type SubscriptionCadence,
  type SubscriptionCategoryKind,
} from "@/domain/finance/subscriptions.mts";
import { saveSubscriptionOverrideAction } from "../always-on-actions";

export function SubscriptionOverrideForm({
  signature,
  displayName,
  categoryKind,
  cadence,
  note,
}: {
  signature: string;
  displayName: string;
  categoryKind: SubscriptionCategoryKind;
  cadence: SubscriptionCadence;
  note: string | null;
}) {
  const [feedback, action, pending] = useActionState(
    saveSubscriptionOverrideAction,
    {},
  );

  return (
    <form action={action} aria-busy={pending} className="space-y-3">
      <input type="hidden" name="signature" value={signature} />
      <div className="grid gap-2.5 sm:grid-cols-3">
        <Field label="Nome amigável">
          <input
            name="customName"
            type="text"
            maxLength={80}
            defaultValue={displayName}
            className={fieldStyle}
          />
        </Field>
        <Field label="Classificação">
          <select
            name="categoryKind"
            defaultValue={categoryKind}
            className={fieldStyle}
          >
            <option value="auto">Automática</option>
            {(
              [
                "digital_subscription",
                "recurring_service",
                "fixed_bill",
                "membership",
                "other_recurring",
              ] as const
            ).map((key) => (
              <option key={key} value={key}>
                {subscriptionCategoryLabels[key]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Periodicidade">
          <select
            name="cadenceOverride"
            defaultValue={cadence}
            className={fieldStyle}
          >
            <option value="auto">Automática</option>
            {Object.entries(subscriptionCadenceLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <Field label="Observação complementar (opcional)">
          <input
            name="note"
            type="text"
            maxLength={240}
            defaultValue={note ?? ""}
            placeholder="Ex.: Plano familiar compartilhado"
            className={fieldStyle}
          />
        </Field>
        <Field label="Estado manual">
          <select
            name="statusOverride"
            defaultValue="auto"
            className={fieldStyle}
          >
            <option value="auto">Automático</option>
            <option value="confirmed">Confirmada</option>
            <option value="ended">Encerrada localmente</option>
            <option value="ignored">Ignorar recorrência</option>
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" size="sm" disabled={pending}>
          {pending ? "Salvando…" : "Salvar ajustes"}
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
