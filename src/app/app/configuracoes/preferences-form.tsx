"use client";

import { ArrowDown, ArrowUp, RotateCcw } from "lucide-react";
import { useActionState, useState } from "react";
import { saveExperiencePreferences } from "../experience-actions";
import {
  defaultIndicators,
  defaultWidgets,
  indicatorLabels,
  widgetLabels,
  type Widget,
} from "@/lib/experience";
import { Button } from "@/components/ui/button";
import { Field, fieldStyle } from "@/components/workspace/financial-ui";

type Preferences = Pick<
  Awaited<
    ReturnType<
      typeof import("../experience-preferences").readExperiencePreferences
    >
  >,
  | "theme"
  | "healthTarget"
  | "period"
  | "density"
  | "insightDisplay"
  | "widgets"
  | "indicators"
>;

export function PreferencesForm({ preferences }: { preferences: Preferences }) {
  const [feedback, save, pending] = useActionState(
    saveExperiencePreferences,
    {},
  );
  const [layout, updateLayout] = useState(() => ({
    order: [
      ...preferences.widgets,
      ...defaultWidgets.filter(
        (widget) => !preferences.widgets.includes(widget),
      ),
    ],
    selected: preferences.widgets,
  }));
  const [indicators, setIndicators] = useState(preferences.indicators);
  function move(widget: Widget, offset: number) {
    updateLayout(({ order, selected }) => {
      const index = order.indexOf(widget);
      const other = order[index + offset];
      if (!other) return { order, selected };
      const next = [...order];
      next[index] = other;
      next[index + offset] = widget;
      return { order: next, selected };
    });
  }
  return (
    <form action={save} className="workspace-panel space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Personalização</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Estas preferências acompanham sua conta.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tema">
          <select
            key={preferences.theme}
            name="theme"
            aria-label="Tema"
            defaultValue={preferences.theme}
            className={fieldStyle}
          >
            <option value="light">Claro</option>
            <option value="dark">Escuro</option>
            <option value="system">Sistema</option>
          </select>
        </Field>
        <Field label="Período inicial">
          <select
            name="period"
            aria-label="Período inicial"
            defaultValue={preferences.period}
            className={fieldStyle}
          >
            <option value="month">Este mês</option>
            <option value="quarter">3 meses</option>
            <option value="year">12 meses</option>
          </select>
        </Field>
        <Field label="Densidade das transações">
          <select
            name="density"
            aria-label="Densidade das transações"
            defaultValue={preferences.density}
            className={fieldStyle}
          >
            <option value="comfortable">Confortável</option>
            <option value="compact">Compacta</option>
          </select>
        </Field>
        <Field label="Insights exibidos">
          <select
            name="insightDisplay"
            aria-label="Insights exibidos"
            defaultValue={preferences.insightDisplay}
            className={fieldStyle}
          >
            <option value="all">Todos</option>
            <option value="financial">Financeiros</option>
            <option value="quality">Qualidade dos dados</option>
            <option value="off">Ocultar</option>
          </select>
        </Field>
        <Field label="Meta de reserva em meses">
          <input
            name="healthTarget"
            type="number"
            min={1}
            max={12}
            required
            defaultValue={preferences.healthTarget}
            className={fieldStyle}
          />
        </Field>
      </div>
      <fieldset>
        <legend className="font-semibold">Indicadores da Visão geral</legend>
        <div className="mt-2 grid gap-x-4 sm:grid-cols-2">
          {defaultIndicators.map((indicator) => (
            <label
              key={indicator}
              className="flex min-h-11 items-center gap-3 text-sm font-medium"
            >
              <input
                type="checkbox"
                name="indicators"
                value={indicator}
                checked={indicators.includes(indicator)}
                onChange={(event) => {
                  const visible = event.target.checked;
                  setIndicators((previous) =>
                    visible
                      ? [...previous, indicator]
                      : previous.filter((item) => item !== indicator),
                  );
                }}
                className="size-4 accent-(--primary)"
              />
              {indicatorLabels[indicator]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-semibold">Seções da Visão geral</legend>
        <p className="mt-1 text-sm text-muted-foreground">
          Marque as seções que deseja ver e use as setas para mudar a ordem.
        </p>
        <ul className="mt-3 divide-y divide-border">
          {layout.order.map((widget, index) => (
            <li
              key={widget}
              className="flex min-h-12 items-center justify-between gap-2 py-1"
            >
              <label className="flex flex-1 items-center gap-3 text-sm font-medium">
                <input
                  type="checkbox"
                  name="widgets"
                  value={widget}
                  checked={layout.selected.includes(widget)}
                  className="size-4 accent-(--primary)"
                  onChange={(event) => {
                    const checked = event.target.checked;
                    updateLayout(({ order, selected }) => ({
                      order,
                      selected: checked
                        ? [...selected, widget]
                        : selected.filter((item) => item !== widget),
                    }));
                  }}
                />
                {widgetLabels[widget]}
              </label>
              <div className="flex shrink-0 gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Subir ${widgetLabels[widget]}`}
                  disabled={!index}
                  onClick={() => move(widget, -1)}
                >
                  <ArrowUp size={16} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Descer ${widgetLabels[widget]}`}
                  disabled={index === layout.order.length - 1}
                  onClick={() => move(widget, 1)}
                >
                  <ArrowDown size={16} />
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="ghost"
          className="mt-2 gap-2"
          onClick={() => {
            updateLayout({ order: defaultWidgets, selected: defaultWidgets });
            setIndicators(defaultIndicators);
          }}
        >
          <RotateCcw size={16} /> Restaurar layout padrão
        </Button>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Salvando…" : "Salvar preferências"}
        </Button>
        {feedback.message && (
          <p role="status" className="text-sm text-muted-foreground">
            {feedback.message}
          </p>
        )}
      </div>
    </form>
  );
}
