import { Decimal } from "decimal.js";
import { currentBrazilianMonth } from "./presentation.mts";
import { isoDay, movementDate } from "./values.mts";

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
  const civil = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return {
    period,
    from: start(months - 1),
    to: movementDate(civil),
    historyFrom: start(Math.max(5, months - 1)),
    months: Array.from({ length: Math.max(6, months) }, (_, index) =>
      isoDay(start(Math.max(5, months - 1) - index)).slice(0, 7),
    ),
  };
}

export type DashboardRange = ReturnType<typeof dashboardRange>;
type Amount = string | { toString(): string };

type EconomicRecord = {
  id: string;
  accountId: string;
  accountType: string;
  amount: Amount;
  currency: string | null;
  status: string | null;
  classification: string;
  category: string;
  movementDate: Date;
  transfer: boolean;
  operationType: string | null;
};
export type DashboardRecord = EconomicRecord & {
  original: EconomicRecord | null;
};

function economicEntry(row: EconomicRecord) {
  if (
    row.currency !== "BRL" ||
    row.status !== "POSTED" ||
    row.transfer ||
    row.operationType === "PAGAMENTO_FATURA" ||
    row.operationType === "RESGATE_APLIC_FINANCEIRA" ||
    row.operationType === "APLIC_FINANCEIRA" ||
    row.operationType === "ESTORNO"
  )
    return null;

  const amount = new Total(row.amount.toString());
  if (
    row.accountType === "BANK" &&
    row.classification === "INCOME" &&
    amount.gt(0)
  )
    return { kind: "income" as const, amount };
  if (
    row.classification === "EXPENSE" &&
    ((row.accountType === "BANK" && amount.lt(0)) ||
      (row.accountType === "CREDIT" && amount.gt(0)))
  )
    return { kind: "expense" as const, amount: amount.abs() };
  return null;
}

type Group = { income: Decimal | null; expense: Decimal | null };
const emptyGroup = (): Group => ({ income: null, expense: null });
function formatGroup({ income, expense }: Group) {
  return {
    income: income?.toFixed() ?? null,
    expense: expense?.toFixed() ?? null,
    result:
      income || expense
        ? (income ?? new Total(0)).minus(expense ?? 0).toFixed()
        : null,
  };
}

export function summarizeDashboardFlow(
  rows: DashboardRecord[],
  range: DashboardRange,
) {
  const period = emptyGroup();
  const byMonth = new Map(range.months.map((month) => [month, emptyGroup()]));
  const categories = new Map<string, Decimal>();
  const refunded = new Map<string, Decimal>();
  let excluded = 0;
  let unresolvedRefunds = 0;

  for (const row of rows) {
    let entry = economicEntry(row);
    let category = row.category;
    const selected =
      row.movementDate >= range.from && row.movementDate <= range.to;
    if (row.classification === "REVERSAL" && row.status === "POSTED") {
      const original = row.original;
      const originalEntry = original ? economicEntry(original) : null;
      const amount = new Total(row.amount.toString());
      if (
        !row.transfer &&
        row.currency === "BRL" &&
        original &&
        original.id !== row.id &&
        original.accountId === row.accountId &&
        original.movementDate <= row.movementDate &&
        originalEntry?.kind === "expense" &&
        ((row.accountType === "BANK" && amount.gt(0)) ||
          (row.accountType === "CREDIT" && amount.lt(0)))
      ) {
        const already = refunded.get(original.id) ?? new Total(0);
        const remaining = originalEntry.amount.minus(already);
        if (amount.abs().lte(remaining)) {
          refunded.set(original.id, already.plus(amount.abs()));
          entry = { kind: "expense", amount: amount.abs().neg() };
          category = original.category;
        }
      }
      if (!entry && selected) unresolvedRefunds++;
    }
    if (!entry) {
      if (selected) excluded++;
      continue;
    }
    const { kind, amount } = entry;
    const month = byMonth.get(isoDay(row.movementDate).slice(0, 7));
    if (month) month[kind] = (month[kind] ?? new Total(0)).plus(amount);
    if (!selected) continue;
    period[kind] = (period[kind] ?? new Total(0)).plus(amount);
    if (kind === "expense")
      categories.set(
        category,
        (categories.get(category) ?? new Total(0)).plus(amount),
      );
  }

  return {
    period: formatGroup(period),
    months: Array.from(byMonth, ([month, totals]) => ({
      month,
      ...formatGroup(totals),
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
