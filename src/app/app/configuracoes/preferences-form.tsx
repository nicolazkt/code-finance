"use client";

import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  LayoutGrid,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useActionState, useState } from "react";
import { saveExperiencePreferences } from "../experience-actions";
import { computeBentoSpans } from "@/lib/bento";
import {
  allWidgets,
  defaultIndicators,
  defaultWidgets,
  indicatorLabels,
  widgetLabels,
  type Widget,
} from "@/lib/experience";
import { Button } from "@/components/ui/button";
import { fieldStyle } from "@/components/workspace/financial-ui";
import { cn } from "@/lib/utils";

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

function SettingsGroup({
  id,
  icon,
  title,
  description,
  children,
}: {
  id?: string;
  icon: React.ReactNode;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-20 overflow-hidden rounded-panel border border-border bg-surface shadow-xs"
    >
      <header className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
            {title}
          </h2>
          {description && (
            <p className="text-xs text-muted-foreground">{description}</p>
          )}
        </div>
      </header>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

function SettingRow({
  label,
  hint,
  htmlFor,
  control,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        {htmlFor ? (
          <label
            htmlFor={htmlFor}
            className="block text-sm font-medium text-foreground"
          >
            {label}
          </label>
        ) : (
          <p className="text-sm font-medium text-foreground">{label}</p>
        )}
        {hint && (
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      <div className="shrink-0 sm:min-w-48">{control}</div>
    </div>
  );
}

function ToggleSwitch({
  name,
  value,
  checked,
  label,
  onChange,
}: {
  name: string;
  value: string;
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 select-none">
      <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
        <input
          type="checkbox"
          name={name}
          value={value}
          checked={checked}
          aria-label={label}
          onChange={(event) => onChange(event.target.checked)}
          className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0"
        />
        <span
          aria-hidden="true"
          className="h-6 w-11 rounded-full bg-border peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring motion-safe:transition-colors motion-safe:duration-[var(--duration-fast)]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0.5 size-5 rounded-full bg-white shadow-xs peer-checked:translate-x-5 motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] motion-safe:ease-[var(--ease-standard)]"
        />
      </span>
    </label>
  );
}

export function PreferencesForm({ preferences }: { preferences: Preferences }) {
  const { setTheme } = useTheme();
  const [feedback, save, pending] = useActionState(
    saveExperiencePreferences,
    {},
  );
  const [selectedTheme, setSelectedTheme] = useState(preferences.theme);
  const [layout, updateLayout] = useState(() => ({
    order: [
      ...preferences.widgets,
      ...allWidgets.filter((widget) => !preferences.widgets.includes(widget)),
    ],
    selected: preferences.widgets,
  }));
  const [indicators, setIndicators] = useState(preferences.indicators);
  const [draggedWidget, setDraggedWidget] = useState<Widget | null>(null);

  const baseThemeOptions = [
    {
      value: "system" as const,
      label: "Sistema",
      hint: "Segue o dispositivo",
      Icon: Monitor,
    },
    {
      value: "light" as const,
      label: "Claro",
      hint: "Superfície clara",
      Icon: Sun,
    },
    {
      value: "dark" as const,
      label: "Escuro",
      hint: "Superfície escura",
      Icon: Moon,
    },
  ];
  const isDarkFamily = selectedTheme === "dark" || selectedTheme === "amoled";
  const isAmoled = selectedTheme === "amoled";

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

  function reorderTo(source: Widget, target: Widget) {
    if (source === target) return;
    updateLayout(({ order, selected }) => {
      const next = order.filter((item) => item !== source);
      const targetIndex = next.indexOf(target);
      next.splice(targetIndex, 0, source);
      return { order: next, selected };
    });
  }

  const activeOrderedWidgets = layout.order.filter((w) =>
    layout.selected.includes(w),
  );
  const previewSpans = computeBentoSpans(activeOrderedWidgets);

  return (
    <form action={save} className="space-y-5">
      <SettingsGroup
        id="aparencia"
        icon={<Palette size={16} aria-hidden="true" />}
        title="Aparência e tema"
        description="Escolha entre Sistema, Claro ou Escuro."
      >
        <input type="hidden" name="theme" value={selectedTheme} />
        <fieldset className="px-4 py-4 sm:px-5">
          <legend className="mb-3 text-sm font-medium text-foreground">
            Tema da interface
          </legend>
          <div className="grid grid-cols-3 gap-2">
            {baseThemeOptions.map(({ value, label, Icon }) => {
              const active =
                value === "dark" ? isDarkFamily : selectedTheme === value;
              return (
                <label
                  key={value}
                  className={cn(
                    "relative flex min-h-14 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center select-none motion-safe:transition-[border-color,background-color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:active:scale-[0.98]",
                    active
                      ? "border-primary bg-accent/55 text-accent-foreground ring-1 ring-primary/30"
                      : "border-border bg-background/60 text-foreground hover:bg-secondary/50",
                  )}
                >
                  <input
                    type="radio"
                    name="theme-base"
                    value={value}
                    checked={active}
                    onChange={() => {
                      const next =
                        value === "dark"
                          ? isAmoled
                            ? "amoled"
                            : "dark"
                          : value;
                      setSelectedTheme(next);
                      setTheme(next);
                    }}
                    className="sr-only"
                  />
                  <Icon
                    size={16}
                    aria-hidden="true"
                    className={
                      active ? "text-primary" : "text-muted-foreground"
                    }
                  />
                  <span className="text-xs font-semibold sm:text-sm">
                    {label}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {isDarkFamily && (
          <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">Preto puro</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Usa fundo preto real (#000000) para telas OLED.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isAmoled}
              aria-label="Preto puro"
              onClick={() => {
                const next = isAmoled ? "dark" : "amoled";
                setSelectedTheme(next);
                setTheme(next);
              }}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-colors motion-safe:duration-[var(--duration-fast)]",
                isAmoled ? "bg-primary" : "bg-border",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none block size-5 rounded-full bg-white shadow-xs motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] motion-safe:ease-[var(--ease-standard)]",
                  isAmoled ? "translate-x-5.5" : "translate-x-0.5",
                )}
              />
            </button>
          </div>
        )}
      </SettingsGroup>

      <SettingsGroup
        id="navegacao"
        icon={<SlidersHorizontal size={16} aria-hidden="true" />}
        title="Experiência e navegação"
        description="Controle o período inicial e o espaçamento das listagens."
      >
        <SettingRow
          htmlFor="pref-period"
          label="Período inicial"
          hint="Recorte padrão ao abrir Visão geral, Receitas e Despesas."
          control={
            <select
              id="pref-period"
              name="period"
              aria-label="Período inicial"
              defaultValue={preferences.period}
              className={fieldStyle}
            >
              <option value="month">Este mês</option>
              <option value="quarter">3 meses</option>
              <option value="year">12 meses</option>
            </select>
          }
        />
        <SettingRow
          htmlFor="pref-density"
          label="Densidade das transações"
          hint="Escolha entre linhas mais amplas ou mais compactas no extrato."
          control={
            <select
              id="pref-density"
              name="density"
              aria-label="Densidade das transações"
              defaultValue={preferences.density}
              className={fieldStyle}
            >
              <option value="comfortable">Confortável</option>
              <option value="compact">Compacta</option>
            </select>
          }
        />
      </SettingsGroup>

      <SettingsGroup
        id="dashboard"
        icon={<LayoutGrid size={16} aria-hidden="true" />}
        title="Personalização do dashboard"
        description="Ative, oculte ou arraste seções para ajustar a composição Bento Grid."
      >
        {/* Visual approximate Bento Grid preview */}
        {activeOrderedWidgets.length > 0 && (
          <div className="bg-background/70 px-5 py-4">
            <p className="mb-2 text-[0.7rem] font-semibold tracking-wide text-muted-foreground uppercase">
              Prévia aproximada no desktop
            </p>
            <div className="grid grid-cols-12 gap-1.5">
              {activeOrderedWidgets.map((widget) => {
                const spanClass = previewSpans[widget] ?? "xl:col-span-12";
                const cols = spanClass.includes("col-span-6")
                  ? "col-span-6"
                  : spanClass.includes("col-span-7")
                    ? "col-span-7"
                    : spanClass.includes("col-span-5")
                      ? "col-span-5"
                      : "col-span-12";
                return (
                  <div
                    key={widget}
                    className={cn(
                      "truncate rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[0.7rem] font-medium text-foreground",
                      cols,
                    )}
                  >
                    {widgetLabels[widget]}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <fieldset className="px-4 py-2 sm:px-5">
          <legend className="sr-only">Seções da Visão geral</legend>
          <ul className="divide-y divide-border/75">
            {layout.order.map((widget, index) => {
              const isVisible = layout.selected.includes(widget);
              return (
                <li
                  key={widget}
                  draggable
                  onDragStart={() => setDraggedWidget(widget)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => {
                    if (draggedWidget) reorderTo(draggedWidget, widget);
                    setDraggedWidget(null);
                  }}
                  onDragEnd={() => setDraggedWidget(null)}
                  className={cn(
                    "flex min-h-13 items-center justify-between gap-3 py-2.5",
                    draggedWidget === widget && "opacity-50",
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <GripVertical
                      size={15}
                      aria-hidden="true"
                      className="hidden shrink-0 cursor-grab text-muted-foreground sm:block"
                    />
                    <div className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block break-words text-sm leading-snug font-medium",
                          isVisible
                            ? "text-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {widgetLabels[widget]}
                      </span>
                      <span className="block text-[0.7rem] text-muted-foreground">
                        {isVisible ? "Visível" : "Oculto"}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="inline-flex shrink-0 items-center rounded-lg border border-border/70 bg-background/60 p-0.5">
                      <button
                        type="button"
                        aria-label={`Subir ${widgetLabels[widget]}`}
                        disabled={!index}
                        onClick={() => move(widget, -1)}
                        className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-35"
                      >
                        <ArrowUp size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Descer ${widgetLabels[widget]}`}
                        disabled={index === layout.order.length - 1}
                        onClick={() => move(widget, 1)}
                        className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-35"
                      >
                        <ArrowDown size={14} aria-hidden="true" />
                      </button>
                    </div>
                    <ToggleSwitch
                      name="widgets"
                      value={widget}
                      checked={isVisible}
                      label={widgetLabels[widget]}
                      onChange={(checked) => {
                        updateLayout(({ order, selected }) => {
                          const nextSelected = checked
                            ? order.filter(
                                (w) => selected.includes(w) || w === widget,
                              )
                            : selected.filter((item) => item !== widget);
                          return { order, selected: nextSelected };
                        });
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </fieldset>

        <fieldset className="px-4 py-3.5 sm:px-5">
          <legend className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Indicadores exibidos nos cards principais
          </legend>
          <div className="divide-y divide-border/60 sm:grid sm:grid-cols-2 sm:gap-2 sm:divide-y-0">
            {defaultIndicators.map((indicator) => {
              const checked = indicators.includes(indicator);
              return (
                <div
                  key={indicator}
                  className="flex min-h-12 items-center justify-between gap-3 py-1.5 sm:rounded-xl sm:px-2.5 sm:hover:bg-secondary/40"
                >
                  <span className="min-w-0 flex-1 break-words text-sm leading-snug font-medium text-foreground">
                    {indicatorLabels[indicator]}
                  </span>
                  <div className="shrink-0">
                    <ToggleSwitch
                      name="indicators"
                      value={indicator}
                      checked={checked}
                      label={indicatorLabels[indicator]}
                      onChange={(visible) => {
                        setIndicators((previous) =>
                          visible
                            ? [...previous, indicator]
                            : previous.filter((item) => item !== indicator),
                        );
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                updateLayout({
                  order: allWidgets,
                  selected: defaultWidgets,
                });
                setIndicators(defaultIndicators);
              }}
            >
              <RotateCcw size={14} /> Restaurar layout padrão
            </Button>
          </div>
        </fieldset>
      </SettingsGroup>

      <SettingsGroup
        id="financeiro"
        icon={<Shield size={16} aria-hidden="true" />}
        title="Preferências financeiras"
        description="Ajuste a referência da sua reserva financeira."
      >
        <SettingRow
          htmlFor="pref-health-target"
          label="Meta de reserva em meses"
          hint="Quantos meses de despesas você deseja manter como referência de segurança (1 a 12)."
          control={
            <input
              id="pref-health-target"
              name="healthTarget"
              type="number"
              min={1}
              max={12}
              required
              defaultValue={preferences.healthTarget}
              className={fieldStyle}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup
        id="insights"
        icon={<Sparkles size={16} aria-hidden="true" />}
        title="Insights e avisos"
        description="Defina quais tipos de observações aparecem no painel inicial."
      >
        <SettingRow
          htmlFor="pref-insights"
          label="Insights exibidos"
          hint="Você sempre pode consultar todos os avisos na central de Insights."
          control={
            <select
              id="pref-insights"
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
          }
        />
      </SettingsGroup>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-border bg-surface px-5 py-4 shadow-panel">
        <div className="min-w-0">
          {feedback.message ? (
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
          ) : (
            <p className="text-xs text-muted-foreground">
              Suas preferências são sincronizadas com sua conta.
            </p>
          )}
        </div>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Salvando…" : "Salvar preferências"}
        </Button>
      </div>
    </form>
  );
}
