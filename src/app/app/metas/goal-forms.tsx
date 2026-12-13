"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, fieldStyle } from "@/components/workspace/financial-ui";
import { goalKindLabels } from "@/domain/finance/goals.mts";
import type { GoalStatus } from "@/generated/prisma/enums.mts";
import {
  addGoalContributionAction,
  createGoalAction,
  updateGoalAction,
} from "../planning-actions";

type LinkableOption = { id: string; label: string; balance: string | null };

export function CreateGoalForm({
  accounts,
  investments,
}: {
  accounts: LinkableOption[];
  investments: LinkableOption[];
}) {
  const [feedback, action, pending] = useActionState(createGoalAction, {});
  return (
    <form action={action} aria-busy={pending} className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome da meta">
          <input
            name="name"
            type="text"
            required
            minLength={2}
            maxLength={80}
            placeholder="Ex.: Reserva de emergência, Viagem"
            className={fieldStyle}
          />
        </Field>
        <Field label="Tipo de objetivo">
          <select name="kind" defaultValue="emergency" className={fieldStyle}>
            {Object.entries(goalKindLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Valor objetivo (R$)">
          <input
            name="targetAmount"
            inputMode="decimal"
            required
            autoComplete="off"
            placeholder="Ex.: 15000,00"
            className={fieldStyle}
          />
        </Field>
        <Field label="Prazo opcional">
          <input name="targetDate" type="date" className={fieldStyle} />
        </Field>
        <Field label="Cor de destaque">
          <select name="color" defaultValue="blue" className={fieldStyle}>
            <option value="blue">Azul Code</option>
            <option value="emerald">Esmeralda</option>
            <option value="amber">Âmbar</option>
            <option value="violet">Violeta</option>
            <option value="rose">Rosa</option>
            <option value="slate">Neutro</option>
          </select>
        </Field>
        <Field label="Ícone">
          <select name="icon" defaultValue="shield" className={fieldStyle}>
            <option value="shield">Reserva / Segurança</option>
            <option value="shopping-bag">Compra</option>
            <option value="plane">Viagem</option>
            <option value="graduation-cap">Formação</option>
            <option value="trending-up">Patrimônio</option>
            <option value="flag">Objetivo geral</option>
          </select>
        </Field>
      </div>

      <Field label="Descrição opcional">
        <input
          name="description"
          type="text"
          maxLength={240}
          placeholder="Contexto ou critério para este objetivo"
          className={fieldStyle}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Vincular saldo ou investimento (opcional)">
          <select
            name="linkedResource"
            defaultValue="none"
            className={fieldStyle}
          >
            <option value="none">Nenhum recurso vinculado</option>
            {accounts.length > 0 && (
              <optgroup label="Contas bancárias (BRL)">
                {accounts.map((acc) => (
                  <option key={acc.id} value={`account:${acc.id}`}>
                    {acc.label}
                  </option>
                ))}
              </optgroup>
            )}
            {investments.length > 0 && (
              <optgroup label="Investimentos (BRL)">
                {investments.map((inv) => (
                  <option key={inv.id} value={`investment:${inv.id}`}>
                    {inv.label}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Field>
        <Field label="Parcela alocada do recurso (R$, opcional)">
          <input
            name="linkedAllocationAmount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Deixe vazio para usar o saldo atual"
            className={fieldStyle}
          />
        </Field>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Vincular uma conta ou investimento apenas acompanha o saldo para
        planejamento. Caso o mesmo recurso seja alocado acima do seu saldo entre
        várias metas, o sistema sinalizará a sobreposição automaticamente.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Criando…" : "Criar meta"}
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

export function GoalContributionForm({
  goalId,
  todayIso,
}: {
  goalId: string;
  todayIso: string;
}) {
  const [feedback, action, pending] = useActionState(
    addGoalContributionAction,
    {},
  );
  return (
    <form action={action} aria-busy={pending} className="space-y-2.5">
      <input type="hidden" name="goalId" value={goalId} />
      <div className="grid gap-2.5 sm:grid-cols-[10rem_10rem_minmax(0,1fr)_auto] sm:items-end">
        <Field label="Valor do aporte (R$)">
          <input
            name="amount"
            inputMode="decimal"
            required
            autoComplete="off"
            placeholder="Ex.: 500,00"
            className={fieldStyle}
          />
        </Field>
        <Field label="Data">
          <input
            name="contributionDate"
            type="date"
            required
            defaultValue={todayIso}
            className={fieldStyle}
          />
        </Field>
        <Field label="Observação">
          <input
            name="note"
            type="text"
            maxLength={180}
            placeholder="Ex.: Reserva mensal"
            className={fieldStyle}
          />
        </Field>
        <Button type="submit" variant="primary" size="sm" disabled={pending}>
          {pending ? "Registrando…" : "Registrar aporte"}
        </Button>
      </div>
      <p className="text-[0.72rem] text-muted-foreground">
        Alocação de planejamento: não cria movimentação nem transferência
        bancária real. Use valor negativo para ajustar uma retirada.
      </p>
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

export function EditGoalForm({
  goal,
}: {
  goal: {
    id: string;
    name: string;
    description: string | null;
    kind: string;
    icon: string;
    color: string;
    targetAmount: string;
    targetDate: string | null;
    status: GoalStatus;
  };
}) {
  const [feedback, action, pending] = useActionState(updateGoalAction, {});
  return (
    <form action={action} aria-busy={pending} className="space-y-3">
      <input type="hidden" name="id" value={goal.id} />
      <input type="hidden" name="kind" value={goal.kind} />
      <input type="hidden" name="icon" value={goal.icon} />
      <input type="hidden" name="color" value={goal.color} />
      <div className="grid gap-2.5 sm:grid-cols-3">
        <Field label="Nome">
          <input
            name="name"
            type="text"
            required
            defaultValue={goal.name}
            className={fieldStyle}
          />
        </Field>
        <Field label="Valor objetivo (R$)">
          <input
            name="targetAmount"
            inputMode="decimal"
            required
            defaultValue={goal.targetAmount}
            className={fieldStyle}
          />
        </Field>
        <Field label="Situação">
          <select
            name="status"
            defaultValue={goal.status}
            className={fieldStyle}
          >
            <option value="ACTIVE">Ativa</option>
            <option value="COMPLETED">Concluída</option>
            <option value="ARCHIVED">Arquivada</option>
          </select>
        </Field>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Field label="Prazo">
          <input
            name="targetDate"
            type="date"
            defaultValue={goal.targetDate ?? ""}
            className={fieldStyle}
          />
        </Field>
        <Field label="Descrição">
          <input
            name="description"
            type="text"
            maxLength={240}
            defaultValue={goal.description ?? ""}
            className={fieldStyle}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          {pending ? "Salvando…" : "Atualizar meta"}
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
