import { Decimal } from "decimal.js";
import { merchantEvidence } from "./category-catalog.mts";
import { addDays } from "./values.mts";

const Total = Decimal.clone({ precision: 48 });

export type FinancialRecord = {
  id: string;
  accountId: string;
  accountType: string;
  amount: { toString(): string } | string;
  currency: string | null;
  status: string | null;
  classification: string;
  category: string;
  categoryId?: string | null;
  categoryReason?: string | null;
  description?: string | null;
  merchantName?: string | null;
  movementDate: Date;
  transfer: boolean;
  operationType: string | null;
};

export type FinancialRecordWithOriginal = FinancialRecord & {
  original: FinancialRecord | null;
  selected?: boolean;
};

const noneconomicOperations = new Set([
  "PAGAMENTO_FATURA",
  "RESGATE_APLIC_FINANCEIRA",
  "APLIC_FINANCEIRA",
  "ESTORNO",
]);

function economicEntry(row: FinancialRecord) {
  if (
    !row.currency ||
    !/^[A-Z]{3}$/.test(row.currency) ||
    row.status !== "POSTED" ||
    row.transfer ||
    noneconomicOperations.has(row.operationType ?? "")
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

export function refundMatchesExpense(
  refund: FinancialRecord,
  original: FinancialRecord,
) {
  if (
    refund.classification !== "REVERSAL" ||
    refund.status !== "POSTED" ||
    refund.transfer ||
    !refund.currency ||
    refund.currency !== original.currency ||
    refund.id === original.id ||
    refund.accountId !== original.accountId ||
    refund.accountType !== original.accountType ||
    original.movementDate > refund.movementDate
  )
    return null;

  const originalEntry = economicEntry(original);
  if (originalEntry?.kind !== "expense") return null;
  const credit = new Total(refund.amount.toString());
  if (
    !(
      (refund.accountType === "BANK" && credit.gt(0)) ||
      (refund.accountType === "CREDIT" && credit.lt(0))
    ) ||
    credit.abs().gt(originalEntry.amount)
  )
    return null;
  return { refunded: credit.abs(), expense: originalEntry.amount };
}

export function resolveCashFlow(rows: readonly FinancialRecordWithOriginal[]) {
  const input = [...rows].sort(
    (left, right) =>
      left.movementDate.getTime() - right.movementDate.getTime() ||
      left.id.localeCompare(right.id),
  );
  const applied = new Map<string, Decimal>();
  return input.map((row) => {
    if (row.classification !== "REVERSAL") {
      return { row, entry: economicEntry(row), category: row.category };
    }
    const original = row.original;
    const amounts = original && refundMatchesExpense(row, original);
    if (!original || !amounts)
      return { row, entry: null, category: row.category };
    const accumulated = (applied.get(original.id) ?? new Total(0)).plus(
      amounts.refunded,
    );
    if (accumulated.gt(amounts.expense))
      return { row, entry: null, category: row.category };
    applied.set(original.id, accumulated);
    return {
      row,
      entry: { kind: "expense" as const, amount: amounts.refunded.neg() },
      category: original.category,
    };
  });
}

export type FlowTotals = { income: Decimal | null; expense: Decimal | null };
export const emptyFlowTotals = (): FlowTotals => ({
  income: null,
  expense: null,
});

export function addFlow(
  totals: FlowTotals,
  { kind, amount }: NonNullable<ReturnType<typeof economicEntry>>,
) {
  totals[kind] = (totals[kind] ?? new Total(0)).plus(amount);
}

export function formatFlow({ income, expense }: FlowTotals) {
  return {
    income: income?.toFixed() ?? null,
    expense: expense?.toFixed() ?? null,
    result:
      income || expense
        ? (income ?? new Total(0)).minus(expense ?? 0).toFixed()
        : null,
  };
}

export function cashFlowByCurrency(
  rows: readonly FinancialRecordWithOriginal[],
) {
  const totals = new Map<string, FlowTotals>();
  for (const { row, entry } of resolveCashFlow(rows)) {
    if (row.selected === false || !row.currency || !entry) continue;
    const group = totals.get(row.currency) ?? emptyFlowTotals();
    addFlow(group, entry);
    totals.set(row.currency, group);
  }
  return Array.from(totals, ([currency, values]) => ({
    currency,
    ...formatFlow(values),
  })).sort((left, right) => left.currency.localeCompare(right.currency));
}

export function findAutomaticRefundMatch(
  refund: FinancialRecord,
  candidates: readonly FinancialRecord[],
  alreadyRefundedByOriginal: ReadonlyMap<string, Decimal> = new Map(),
): FinancialRecord | null {
  const windowStart = addDays(refund.movementDate, -30);
  const refundMerchant =
    merchantEvidence(refund.merchantName)?.key ??
    merchantEvidence(refund.description)?.key ??
    null;

  const strongMatches: FinancialRecord[] = [];
  for (const candidate of candidates) {
    if (candidate.movementDate < windowStart) continue;
    const match = refundMatchesExpense(refund, candidate);
    if (!match) continue;
    const prior = alreadyRefundedByOriginal.get(candidate.id) ?? new Total(0);
    if (prior.plus(match.refunded).gt(match.expense)) continue;

    const candidateMerchant =
      merchantEvidence(candidate.merchantName)?.key ??
      merchantEvidence(candidate.description)?.key ??
      null;
    const sameMerchant =
      refundMerchant !== null &&
      candidateMerchant !== null &&
      refundMerchant === candidateMerchant;
    const exactAmount = match.refunded.eq(match.expense);

    // Require strong unambiguous evidence: same recognized merchant (allowing partial refunds)
    // OR exact amount within 7 days on same account when only one expense matches.
    const withinSevenDays =
      candidate.movementDate >= addDays(refund.movementDate, -7);
    if (sameMerchant || (exactAmount && withinSevenDays)) {
      strongMatches.push(candidate);
    }
  }

  return strongMatches.length === 1 ? strongMatches[0] : null;
}

export function summarizeRefundBreakdown(
  rows: readonly FinancialRecordWithOriginal[],
  currency = "BRL",
) {
  let grossExpense = new Total(0);
  let reconciledRefunds = new Total(0);
  let unlinkedRefunds = new Total(0);
  let unlinkedRefundCount = 0;

  for (const { row, entry } of resolveCashFlow(rows)) {
    if (row.selected === false || row.currency !== currency) continue;
    if (entry?.kind === "expense") {
      if (entry.amount.gt(0)) grossExpense = grossExpense.plus(entry.amount);
      else reconciledRefunds = reconciledRefunds.plus(entry.amount.abs());
    } else if (
      row.classification === "REVERSAL" &&
      row.status === "POSTED" &&
      !row.transfer
    ) {
      unlinkedRefunds = unlinkedRefunds.plus(
        new Total(row.amount.toString()).abs(),
      );
      unlinkedRefundCount += 1;
    }
  }

  return {
    grossExpense: grossExpense.toFixed(),
    reconciledRefunds: reconciledRefunds.toFixed(),
    unlinkedRefunds: unlinkedRefunds.toFixed(),
    unlinkedRefundCount,
    netExpense: grossExpense.minus(reconciledRefunds).toFixed(),
  };
}
