import { Decimal } from "decimal.js";
import { z } from "zod";
import {
  resolveCashFlow,
  type FinancialRecordWithOriginal,
} from "./cash-flow.mts";
import { merchantEvidence, normalizedEvidence } from "./category-catalog.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
  movementDate,
} from "./values.mts";

const Total = Decimal.clone({ precision: 48 });
const dayMs = 86_400_000;

function monthStart(date: Date, offset = 0) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1),
  );
}

export const experiencePeriods = {
  month: "Este mês",
  quarter: "3 meses",
  year: "12 meses",
} as const;

export type ExperienceRangeParams = {
  periodo?: unknown;
  inicio?: unknown;
  fim?: unknown;
};

function dateParam(value: unknown) {
  const parsed = z.iso.date().safeParse(value);
  return parsed.success && parsed.data >= "1900-01-01"
    ? movementDate(parsed.data)
    : null;
}

export function inclusiveDays(from: Date, to: Date) {
  return (to.getTime() - from.getTime()) / dayMs + 1;
}

export function experienceRange(
  params: ExperienceRangeParams,
  now = new Date(),
) {
  const today = currentBrazilianDay(now);
  const customStart = dateParam(params.inicio);
  const customEnd = dateParam(params.fim);
  const custom =
    customStart &&
    customEnd &&
    customEnd <= today &&
    customEnd >= customStart &&
    inclusiveDays(customStart, customEnd) <= 366;
  const preset =
    params.periodo === "quarter" || params.periodo === "year"
      ? params.periodo
      : "month";
  const period: keyof typeof experiencePeriods | "custom" = custom
    ? "custom"
    : preset;
  const from = custom
    ? customStart
    : monthStart(today, { month: 0, quarter: -2, year: -11 }[preset]);
  const to = custom ? customEnd : today;
  const previousFrom =
    period === "month"
      ? monthStart(today, -1)
      : addDays(from, -inclusiveDays(from, to));
  const previousTo =
    period === "month"
      ? addDays(
          previousFrom,
          Math.min(today.getUTCDate(), addDays(from, -1).getUTCDate()) - 1,
        )
      : addDays(from, -1);
  const comparisonTo =
    period === "month"
      ? addDays(from, inclusiveDays(previousFrom, previousTo) - 1)
      : to;
  const trendFrom = monthStart(
    from < monthStart(to, -5) ? from : monthStart(to, -5),
  );
  const recurringFrom = monthStart(to, -5);
  const historyFrom = previousFrom < trendFrom ? previousFrom : trendFrom;
  const months: string[] = [];
  for (let date = trendFrom; date <= to; date = monthStart(date, 1))
    months.push(isoDay(date).slice(0, 7));
  return {
    period,
    from,
    to,
    comparisonTo,
    previousFrom,
    previousTo,
    historyFrom,
    recurringFrom,
    months,
  };
}

export type ExperienceRange = ReturnType<typeof experienceRange>;
export type FlowKind = "income" | "expense";
export type ExperienceMovement = FinancialRecordWithOriginal;
export type MovementMetadata = {
  categoryId: string | null;
  description: string | null;
  merchantName: string | null;
  paymentMethod: string | null;
  installmentNumber?: number | null;
  totalInstallments: number | null;
  institution: string;
  institutionKey: string;
};

const paymentLabels: Record<string, string> = {
  PIX: "PIX",
  TED: "TED",
  DOC: "DOC",
  BOLETO: "Boleto",
  DEBIT: "Débito",
  CREDIT: "Crédito",
  CASH: "Dinheiro",
};

export function observedMovements(
  rows: ExperienceMovement[],
  metadata: ReadonlyMap<string, MovementMetadata>,
) {
  return resolveCashFlow(rows).flatMap(({ row, entry, category }) => {
    if (row.selected === false || row.currency !== "BRL" || !entry) return [];
    const detail = metadata.get(row.id);
    const source = metadata.get(row.original?.id ?? row.id);
    const method = source?.paymentMethod;
    const categoryGroup = {
      key: source?.categoryId ?? category,
      label: category,
    };
    const institution = {
      key: detail?.institutionKey ?? "unknown",
      label: detail?.institution ?? "Instituição não informada",
    };
    const party = source?.merchantName ?? source?.description ?? null;
    const payment = method
      ? (paymentLabels[method] ?? method)
      : row.accountType === "CREDIT"
        ? "Cartão de crédito"
        : "Meio não informado";
    return [
      {
        id: row.id,
        accountId: row.accountId,
        day: isoDay(row.movementDate),
        kind: entry.kind,
        amount: entry.amount,
        category: categoryGroup,
        institution,
        party,
        payment,
        description: detail?.description ?? null,
        installment: (source?.totalInstallments ?? 0) > 1,
      },
    ];
  });
}

export type ObservedMovement = ReturnType<typeof observedMovements>[number];
type Group = { key: string; label: string };

export function movementTotal(rows: ReadonlyArray<ObservedMovement>) {
  return rows.length
    ? rows.reduce((sum, { amount }) => sum.plus(amount), new Total(0)).toFixed()
    : null;
}

export function rankedTotals(
  rows: ReadonlyArray<ObservedMovement>,
  group: (row: ObservedMovement) => Group,
) {
  const totals = new Map<string, Group & { total: Decimal }>();
  for (const row of rows) {
    const { key, label } = group(row);
    totals.set(key, {
      key,
      label,
      total: (totals.get(key)?.total ?? new Total(0)).plus(row.amount),
    });
  }
  return Array.from(totals.values())
    .sort(
      (a, b) => b.total.cmp(a.total) || a.label.localeCompare(b.label, "pt-BR"),
    )
    .map(({ key, label, total }) => ({ key, label, amount: total.toFixed() }));
}

function partyGroup(row: ObservedMovement) {
  const label = row.party ?? "Origem não informada";
  return {
    key: merchantEvidence(label)?.key ?? normalizedEvidence(label) ?? label,
    label,
  };
}

const genericOrigins = new Set([
  "credito em conta",
  "debito automatico",
  "debito em conta",
  "pagamento recebido",
  "pix enviado",
  "pix recebido",
  "transferencia enviada",
  "transferencia recebida",
]);

export function median(values: Decimal[]) {
  const sorted = [...values].sort((a, b) => a.cmp(b));
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : sorted[middle - 1].plus(sorted[middle]).div(2);
}

export function recurringMovements(rows: ObservedMovement[], through: string) {
  const groups = new Map<string, ObservedMovement[]>();
  for (const row of rows) {
    if (!row.party || !row.amount.gt(0) || row.installment || row.day > through)
      continue;
    const party = merchantEvidence(row.party)?.key;
    if (!party || genericOrigins.has(party)) continue;
    const key = JSON.stringify([row.kind, row.accountId, party]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups.values()]
    .flatMap((group) => {
      const recentRows = group.slice(-3);
      if (recentRows.length < 3) return [];
      const [first, middle, latest] = recentRows;
      const dates = [first, middle, latest].map(({ day }) => movementDate(day));
      const gaps = [
        inclusiveDays(dates[0], dates[1]) - 1,
        inclusiveDays(dates[1], dates[2]) - 1,
      ];
      if (
        new Set(recentRows.map(({ day }) => day.slice(0, 7))).size < 3 ||
        gaps.some((gap) => gap < 22 || gap > 38) ||
        inclusiveDays(dates[2], movementDate(through)) > 46
      )
        return [];
      const base = median(recentRows.map(({ amount }) => amount));
      if (
        recentRows.some(({ amount }) =>
          amount.minus(base).abs().gt(base.times(0.25)),
        )
      )
        return [];
      return [
        {
          label: latest.party!,
          amount: base.toFixed(),
          dates: recentRows.map(({ day }) => day),
          institution: latest.institution.label,
          movementId: latest.id,
          accountId: latest.accountId,
          kind: latest.kind,
          category: latest.category.label,
        },
      ];
    })
    .sort((a, b) => new Total(b.amount).cmp(a.amount));
}

export function change(current: string | null, previous: string | null) {
  if (current === null || previous === null)
    return { absolute: null, percent: null };
  const reference = new Total(previous);
  const absolute = new Total(current).minus(reference);
  return {
    absolute: absolute.toFixed(),
    percent: reference.gt(0)
      ? absolute.div(reference).times(100).toFixed()
      : null,
  };
}

export type FlowFilters = {
  category?: string;
  institution?: string;
  payment?: string;
  party?: string;
};

export function analyzeFlow(
  rows: ExperienceMovement[],
  metadata: ReadonlyMap<string, MovementMetadata>,
  range: ExperienceRange,
  kind: FlowKind,
  filters: FlowFilters,
) {
  const from = isoDay(range.from);
  const to = isoDay(range.to);
  const observed = observedMovements(rows, metadata).filter(
    (row) => row.kind === kind,
  );
  const filtered = observed.filter(
    (row) =>
      (!filters.category || row.category.key === filters.category) &&
      (!filters.institution || row.institution.key === filters.institution) &&
      (!filters.payment || row.payment === filters.payment) &&
      (!filters.party || partyGroup(row).key === filters.party),
  );
  const select = (start: string, end: string) =>
    filtered.filter(({ day }) => day >= start && day <= end);
  const selected = select(from, to);
  const metrics = {
    total: movementTotal(selected),
    comparison: movementTotal(select(from, isoDay(range.comparisonTo))),
    previous: movementTotal(
      select(isoDay(range.previousFrom), isoDay(range.previousTo)),
    ),
  };
  const daily = rankedTotals(selected, ({ day }) => ({ key: day, label: day }));
  const monthly = rankedTotals(filtered, ({ day }) => ({
    key: day.slice(0, 7),
    label: day.slice(0, 7),
  }));
  const valuesByDay = new Map(daily.map(({ key, amount }) => [key, amount]));
  const valuesByMonth = new Map(
    monthly.map(({ key, amount }) => [key, amount]),
  );
  const payments = (row: ObservedMovement) => ({
    key: row.payment,
    label: row.payment,
  });
  return {
    metrics: {
      ...metrics,
      average:
        metrics.total === null
          ? null
          : new Total(metrics.total)
              .div(inclusiveDays(range.from, range.to))
              .toFixed(),
      ...change(metrics.comparison, metrics.previous),
    },
    daily: Array.from(
      { length: inclusiveDays(range.from, range.to) },
      (_, index) => {
        const key = isoDay(addDays(range.from, index));
        return { key, amount: valuesByDay.get(key) ?? null };
      },
    ),
    monthly: range.months.map((key) => ({
      key,
      amount: valuesByMonth.get(key) ?? null,
    })),
    categories: rankedTotals(selected, ({ category }) => category),
    institutions: rankedTotals(selected, ({ institution }) => institution),
    payments: rankedTotals(selected, payments),
    parties: rankedTotals(selected, partyGroup),
    recurring: recurringMovements(select(isoDay(range.recurringFrom), to), to),
    largest: [...selected]
      .filter(({ amount }) => amount.gt(0))
      .sort((a, b) => b.amount.cmp(a.amount))
      .slice(0, 5),
    movements: selected.toReversed(),
    options: {
      category: rankedTotals(observed, ({ category }) => category),
      institution: rankedTotals(observed, ({ institution }) => institution),
      payment: rankedTotals(observed, payments),
    },
  };
}
