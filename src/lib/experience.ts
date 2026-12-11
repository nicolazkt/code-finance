import { z } from "zod";

export const widgetLabels = {
  wealth: "Patrimônio",
  cash: "Fluxo do período",
  history: "Evolução observada",
  categories: "Despesas por categoria",
  attention: "O que merece atenção",
  recent: "Movimentações recentes",
} as const;

export type Widget = keyof typeof widgetLabels;
export const defaultWidgets = Object.keys(widgetLabels) as Widget[];
export const widgetSchema = z.enum(defaultWidgets);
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
export const themeSchema = z.enum(["light", "dark", "system"]);
export const periodSchema = z.enum(["month", "quarter", "year"]);
export const densitySchema = z.enum(["comfortable", "compact"]);
export const insightDisplaySchema = z.enum([
  "all",
  "financial",
  "quality",
  "off",
]);
