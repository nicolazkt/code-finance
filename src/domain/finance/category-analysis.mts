import { Decimal } from "decimal.js";
import { z } from "zod";
import { merchantEvidence } from "./category-catalog.mts";
import {
  resolveCashFlow,
  type FinancialRecordWithOriginal,
} from "./cash-flow.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
  movementDate,
} from "./values.mts";

const dayMilliseconds = 86_400_000;
const Money = Decimal.clone({ precision: 48 });
const emptyTotals = () => ({
  income: null as Decimal | null,
  expense: null as Decimal | null,
});
type Totals = ReturnType<typeof emptyTotals>;
type Kind = keyof Totals;

function shiftMonth(day: Date, months: number) {
  const result = new Date(day);
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

export function categoryAnalysisPeriod(
  raw: Record<string, string | string[] | undefined>,
  now = currentBrazilianDay(),
) {
  const input = z.object({ from: z.iso.date(), to: z.iso.date() }).safeParse({
    from: raw.inicio ?? raw.from ?? isoDay(shiftMonth(now, 0)),
    to: raw.fim ?? raw.to ?? isoDay(now),
  });
  if (!input.success) return null;
  const from = movementDate(input.data.from);
  const to = movementDate(input.data.to);
  const days = (to.valueOf() - from.valueOf()) / dayMilliseconds + 1;
  if (days < 1 || days > 366) return null;
  const currentMonth = isoDay(from).slice(0, 7);
  const alignsWithMonth =
    from.getUTCDate() === 1 && isoDay(to).startsWith(currentMonth);
  const completeMonth =
    alignsWithMonth &&
    to.valueOf() === addDays(shiftMonth(from, 1), -1).valueOf();
  const priorFrom = alignsWithMonth
    ? shiftMonth(from, -1)
    : addDays(from, -days);
  const priorTo = alignsWithMonth
    ? new Date(
        Math.min(
          completeMonth
            ? from.valueOf()
            : addDays(priorFrom, days - 1).valueOf(),
          addDays(from, -1).valueOf(),
        ),
      )
    : addDays(from, -1);
  const historyFrom = shiftMonth(to, -11);
  return { from, to, priorFrom, priorTo, historyFrom };
}

export type CategoryPeriod = NonNullable<
  ReturnType<typeof categoryAnalysisPeriod>
>;

function add(group: Totals, kind: Kind, amount: Decimal) {
  group[kind] = (group[kind] ?? new Money(0)).plus(amount);
}

function stringify(group: Totals) {
  return [
    group.income?.toFixed() ?? null,
    group.expense?.toFixed() ?? null,
  ] as const;
}

function percentage(
  value: Decimal | null,
  reference: Decimal | null,
  variation = false,
) {
  if (!value || !reference?.gt(0)) return null;
  const relevant = variation ? value.minus(reference) : value;
  return relevant.div(reference).mul(100).toFixed(1);
}

export function categoryAnalysis(
  rows: readonly FinancialRecordWithOriginal[],
  categories: readonly { id: string; parentId: string | null; name: string }[],
  period: CategoryPeriod,
) {
  const selected = emptyTotals();
  const byCategory = new Map(
    categories.map(({ id, parentId, name }) => [
      id,
      {
        parentId,
        name,
        selected: emptyTotals(),
        prior: emptyTotals(),
        history: new Map<string, Totals>(),
        merchants: new Map<string, { name: string; expense: Decimal }>(),
        count: 0,
      },
    ]),
  );
  for (const { row, entry } of resolveCashFlow(rows)) {
    if (!entry || row.selected === false || row.currency !== "BRL") continue;
    const original = row.classification === "REVERSAL" ? row.original : row;
    const category = original?.categoryId
      ? byCategory.get(original.categoryId)
      : null;
    const parent = category?.parentId
      ? byCategory.get(category.parentId)
      : null;
    const current =
      row.movementDate >= period.from && row.movementDate <= period.to;
    const previous =
      row.movementDate >= period.priorFrom &&
      row.movementDate <= period.priorTo;
    if (current) add(selected, entry.kind, entry.amount);
    for (const group of [category, parent]) {
      if (!group) continue;
      if (current) {
        add(group.selected, entry.kind, entry.amount);
        group.count += 1;
        if (entry.kind === "expense") {
          const name = original?.merchantName?.trim();
          const merchant =
            merchantEvidence(name) ?? merchantEvidence(original?.description);
          if (merchant && (name || merchant.category)) {
            const previous = group.merchants.get(merchant.key);
            group.merchants.set(merchant.key, {
              name: previous?.name ?? name ?? merchant.key,
              expense: (previous?.expense ?? new Money(0)).plus(entry.amount),
            });
          }
        }
      }
      if (previous) add(group.prior, entry.kind, entry.amount);
      if (row.movementDate >= period.historyFrom) {
        const month = isoDay(row.movementDate).slice(0, 7);
        const totals = group.history.get(month) ?? emptyTotals();
        add(totals, entry.kind, entry.amount);
        group.history.set(month, totals);
      }
    }
  }
  return new Map(
    [...byCategory].map(
      ([id, group]) =>
        [
          id,
          {
            totals: stringify(group.selected),
            previous: stringify(group.prior),
            shares: [
              percentage(group.selected.income, selected.income),
              percentage(group.selected.expense, selected.expense),
            ],
            change: [
              percentage(group.selected.income, group.prior.income, true),
              percentage(group.selected.expense, group.prior.expense, true),
            ],
            count: group.count,
            history: Array.from({ length: 12 }, (_, index) => {
              const month = shiftMonth(period.historyFrom, index);
              return {
                label: new Intl.DateTimeFormat("pt-BR", {
                  month: "short",
                  year: "2-digit",
                  timeZone: "UTC",
                }).format(month),
                values: [
                  ...stringify(
                    group.history.get(isoDay(month).slice(0, 7)) ??
                      emptyTotals(),
                  ),
                ],
              };
            }),
            merchants: [...group.merchants.values()]
              .sort(
                (left, right) =>
                  right.expense.comparedTo(left.expense) ||
                  left.name.localeCompare(right.name, "pt-BR"),
              )
              .slice(0, 5)
              .map(({ name, expense }) => ({ name, value: expense.toFixed() })),
          },
        ] as const,
    ),
  );
}
