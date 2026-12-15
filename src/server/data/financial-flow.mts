import {
  refundMatchesExpense,
  type FinancialRecordWithOriginal,
} from "../../domain/finance/cash-flow.mts";
import type { Prisma } from "../../generated/prisma/client.mts";

export const flowTransferSelect = {
  where: { kind: "TRANSFER" as const },
  take: 1,
  select: { id: true },
} as const;

export const financialEvidenceSelect = {
  id: true,
  accountId: true,
  amount: true,
  currency: true,
  amountInAccountCurrency: true,
  status: true,
  classification: true,
  categoryOrigin: true,
  categoryReason: true,
  movementDate: true,
  operationType: true,
  originalCategory: true,
  description: true,
  merchantName: true,
  effectiveCategory: { select: { id: true, name: true } },
  account: { select: { type: true, currency: true } },
  outgoingLinks: flowTransferSelect,
  incomingLinks: flowTransferSelect,
} as const;
type Evidence = Prisma.TransactionGetPayload<{
  select: typeof financialEvidenceSelect;
}>;

/**
 * Resolves the effective monetary amount and currency for a transaction:
 * - When a foreign-currency purchase (e.g. USD on a BRL credit card) includes
 *   `amountInAccountCurrency` from the institution, prioritizes the real
 *   account-currency impact (BRL) while preserving original sign, amount, and currency.
 * - Never invents exchange rates when `amountInAccountCurrency` is absent.
 */
export function flowEvidence(row: Evidence) {
  const hasAccountConversion =
    Boolean(row.currency) &&
    Boolean(row.account.currency) &&
    row.currency !== row.account.currency &&
    row.amountInAccountCurrency !== null;

  const effectiveAmount = hasAccountConversion
    ? row.amount.isNegative()
      ? row.amountInAccountCurrency!.abs().neg()
      : row.amountInAccountCurrency!.abs()
    : row.amount;
  const effectiveCurrency = hasAccountConversion
    ? row.account.currency
    : row.currency;

  return {
    id: row.id,
    accountId: row.accountId,
    accountType: row.account.type,
    amount: effectiveAmount,
    currency: effectiveCurrency,
    originalAmount: hasAccountConversion ? row.amount : null,
    originalCurrency: hasAccountConversion ? row.currency : null,
    status: row.status,
    classification: row.classification,
    movementDate: row.movementDate,
    operationType: row.operationType,
    categoryReason: row.categoryReason,
    categoryId: row.effectiveCategory?.id ?? null,
    description: row.description,
    merchantName: row.merchantName,
    category:
      row.effectiveCategory?.name ??
      (row.categoryOrigin === "MANUAL" ? null : row.originalCategory) ??
      "Sem categoria",
    transfer: Boolean(row.outgoingLinks.length || row.incomingLinks.length),
  };
}

export const reversalEvidenceSelect = {
  id: true,
  fromTransaction: { select: financialEvidenceSelect },
  toTransaction: { select: financialEvidenceSelect },
} as const;

export function reversalPair(
  link: Prisma.TransactionLinkGetPayload<{
    select: typeof reversalEvidenceSelect;
  }>,
) {
  const left = flowEvidence(link.fromTransaction);
  const right = flowEvidence(link.toTransaction);
  if (refundMatchesExpense(left, right))
    return { refund: left, original: right };
  if (refundMatchesExpense(right, left))
    return { refund: right, original: left };
  return null;
}

export async function readFlowRows(
  db: Prisma.TransactionClient,
  userId: string,
  where: Prisma.TransactionWhereInput,
  through: Date,
): Promise<FinancialRecordWithOriginal[]> {
  const rows = await db.transaction.findMany({
    where: { AND: [{ userId, movementDate: { lte: through } }, where] },
    select: financialEvidenceSelect,
  });
  const selected = new Map(rows.map((row) => [row.id, flowEvidence(row)]));
  const refundIds = rows
    .filter(
      (row) => row.classification === "REVERSAL" && row.status === "POSTED",
    )
    .map((row) => row.id);
  const originals = new Map<
    string,
    Map<string, ReturnType<typeof flowEvidence>>
  >();
  const related = new Map<string, ReturnType<typeof flowEvidence>>();
  if (refundIds.length) {
    const readLinks = (ids: string[]) =>
      db.transactionLink.findMany({
        where: {
          userId,
          kind: "REVERSAL",
          OR: [
            { fromTransactionId: { in: ids } },
            { toTransactionId: { in: ids } },
          ],
        },
        select: reversalEvidenceSelect,
      });
    const targets = new Set<string>();
    for (const link of await readLinks(refundIds)) {
      const pair = reversalPair(link);
      if (pair) targets.add(pair.original.id);
    }
    if (targets.size) {
      for (const link of await readLinks([...targets])) {
        const pair = reversalPair(link);
        if (!pair || pair.refund.movementDate > through) continue;
        const choices = originals.get(pair.refund.id) ?? new Map();
        choices.set(pair.original.id, pair.original);
        originals.set(pair.refund.id, choices);
        if (!selected.has(pair.refund.id))
          related.set(pair.refund.id, pair.refund);
      }
    }
  }
  return [...selected.values(), ...related.values()].map((row) => {
    const candidates = originals.get(row.id);
    return {
      ...row,
      original:
        candidates?.size === 1
          ? (candidates.values().next().value ?? null)
          : null,
      selected: selected.has(row.id),
    };
  });
}
