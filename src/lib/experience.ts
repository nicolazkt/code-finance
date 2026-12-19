import { z } from "zod";

export const widgetLabels = {
  wealth: "Patrimônio",
  health: "Saúde financeira",
  cash: "Fluxo do período",
  history: "Evolução observada",
  categories: "Despesas por categoria",
  attention: "O que merece atenção",
  recent: "Movimentações recentes",
  budgets: "Orçamentos do mês",
  goals: "Metas financeiras",
} as const;

export type Widget = keyof typeof widgetLabels;
export const allWidgets = Object.keys(widgetLabels) as Widget[];
// Keep new planning widgets opt-in by default so the home dashboard stays focused
// and existing user layouts remain untouched.
export const defaultWidgets: Widget[] = [
  "wealth",
  "health",
  "cash",
  "history",
  "categories",
  "attention",
  "recent",
];
export const widgetSchema = z.enum(allWidgets);

export const HIDDEN_HEALTH_WIDGET_MARKER = "-health";

export function resolveExperienceWidgets(stored: unknown): Widget[] {
  if (!Array.isArray(stored)) return [...defaultWidgets];
  const valid: Widget[] = [];
  for (const item of stored) {
    const parsed = widgetSchema.safeParse(item);
    if (parsed.success && !valid.includes(parsed.data)) {
      valid.push(parsed.data);
    }
  }
  const explicitlyHidden = stored.includes(HIDDEN_HEALTH_WIDGET_MARKER);
  if (!valid.includes("health") && !explicitlyHidden) {
    const wealthIndex = valid.indexOf("wealth");
    if (wealthIndex >= 0) {
      valid.splice(wealthIndex + 1, 0, "health");
    } else {
      valid.unshift("health");
    }
  }
  return valid;
}

export function serializeExperienceWidgets(
  selected: readonly Widget[],
): string[] {
  const unique = [...new Set(selected)];
  if (!unique.includes("health")) {
    return [...unique, HIDDEN_HEALTH_WIDGET_MARKER];
  }
  return unique;
}

export const indicatorLabels = {
  bank: "Saldo em contas",
  portfolio: "Total investido",
  liabilities: "Obrigações registradas",
  income: "Receitas",
  expense: "Despesas líquidas",
  result: "Resultado do período",
} as const;
export type Indicator = keyof typeof indicatorLabels;
export const defaultIndicators = Object.keys(indicatorLabels) as Indicator[];
export const indicatorSchema = z.enum(defaultIndicators);
export const themeSchema = z.enum(["light", "dark", "amoled", "system"]);
export const periodSchema = z.enum(["month", "quarter", "year"]);
export const densitySchema = z.enum(["comfortable", "compact"]);
export const insightDisplaySchema = z.enum([
  "all",
  "financial",
  "quality",
  "off",
]);
