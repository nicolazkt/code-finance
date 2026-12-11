import { Decimal } from "decimal.js";
import {
  addFlow,
  emptyFlowTotals,
  formatFlow,
  resolveCashFlow,
  type FinancialRecordWithOriginal,
} from "./cash-flow.mts";
import { currentBrazilianMonth } from "./presentation.mts";
import { currentBrazilianDay, isoDay, movementDate } from "./values.mts";

const Total = Decimal.clone({ precision: 48 });

export const dashboardPeriods = {
  month: "Este mês",
  quarter: "3 meses",
  year: "12 meses",
} as const;
export type DashboardPeriod = keyof typeof dashboardPeriods;

export function dashboardRange(value: unknown, now = new Date()) {
  const period: DashboardPeriod =
    value === "quarter" || value === "year" ? value : "month";
  const current = movementDate(currentBrazilianMonth(now).from);
  const months = { month: 1, quarter: 3, year: 12 }[period];
  const start = (offset: number) =>
    new Date(
      Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - offset, 1),
    );
  return {
    period,
    from: start(months - 1),
    to: currentBrazilianDay(now),
    historyFrom: start(Math.max(5, months - 1)),
    months: Array.from({ length: Math.max(6, months) }, (_, index) =>
      isoDay(start(Math.max(5, months - 1) - index)).slice(0, 7),
    ),
  };
}

export type DashboardRange = ReturnType<typeof dashboardRange>;
type Amount = string | { toString(): string };

export type DashboardRecord = FinancialRecordWithOriginal;

export function summarizeDashboardFlow(
  rows: DashboardRecord[],
  range: DashboardRange,
) {
  const period = emptyFlowTotals();
  const byMonth = new Map(
    range.months.map((month) => [month, emptyFlowTotals()]),
  );
  const categories = new Map<string, Decimal>();
  let excluded = 0;
  let unresolvedRefunds = 0;
  for (const { row, entry, category } of resolveCashFlow(rows)) {
    if (row.selected === false) continue;
    const selected =
      row.movementDate >= range.from && row.movementDate <= range.to;
    if (row.currency !== "BRL" || !entry) {
      if (selected) {
        excluded++;
        if (row.classification === "REVERSAL" && row.status === "POSTED")
          unresolvedRefunds++;
      }
      continue;
    }
    const month = byMonth.get(isoDay(row.movementDate).slice(0, 7));
    if (month) addFlow(month, entry);
    if (!selected) continue;
    addFlow(period, entry);
    const { kind, amount } = entry;
    if (kind === "expense")
      categories.set(
        category,
        (categories.get(category) ?? new Total(0)).plus(amount),
      );
  }

  return {
    period: formatFlow(period),
    months: Array.from(byMonth, ([month, totals]) => ({
      month,
      ...formatFlow(totals),
    })),
    categories: Array.from(categories, ([name, total]) => ({ name, total }))
      .filter(({ total }) => !total.isZero())
      .sort((left, right) => right.total.abs().cmp(left.total.abs()))
      .map(({ name, total }) => ({ name, total: total.toFixed() })),
    excluded,
    unresolvedRefunds,
  };
}

export function partialBrl(
  rows: { currency: string | null; amount: Amount | null }[],
) {
  let total: Decimal | null = null;
  let known = 0;
  for (const row of rows) {
    if (row.currency !== "BRL" || row.amount === null) continue;
    total = (total ?? new Total(0)).plus(row.amount.toString());
    known++;
  }
  return {
    value: total?.toFixed() ?? null,
    known,
    omitted: rows.length - known,
  };
}

export function shareOf(value: string, scale: string) {
  const maximum = new Total(scale).abs();
  return maximum.isZero()
    ? 0
    : Math.min(100, new Total(value).abs().div(maximum).times(100).toNumber());
}

export function biggestAmount(values: (string | null)[]) {
  return values
    .reduce(
      (highest: Decimal, value) =>
        value && new Total(value).abs().gt(highest)
          ? new Total(value).abs()
          : highest,
      new Total(0),
    )
    .toFixed();
}
