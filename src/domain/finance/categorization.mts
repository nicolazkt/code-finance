import { decimal } from "./values.mts";

export const ruleCriteria = [
  "originalCategory",
  "merchantName",
  "description",
  "operationType",
] as const;

type Evidence = Partial<Record<(typeof ruleCriteria)[number], string | null>>;
type CategoryRule = Evidence & {
  categoryId: string;
  priority: number;
  enabled: boolean;
};

function normalized(value: string | null | undefined) {
  return value
    ?.normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}

export function selectCategoryRule<Rule extends CategoryRule>(
  evidence: Evidence,
  rules: readonly Rule[],
): Rule | null {
  const matches = rules.filter((rule) => {
    if (!rule.enabled) return false;
    const criteria = ruleCriteria.filter((key) => normalized(rule[key]));
    return (
      criteria.length > 0 &&
      criteria.every(
        (key) => normalized(rule[key]) === normalized(evidence[key]),
      )
    );
  });
  matches.sort((left, right) => left.priority - right.priority);
  const best = matches[0];
  if (
    !best ||
    matches.some(
      (rule) =>
        rule.priority === best.priority && rule.categoryId !== best.categoryId,
    )
  )
    return null;
  return best;
}

type PaymentEvidence = {
  accountType: string;
  originalType: string | null;
  classification: string;
  amount: string;
  currency: string | null;
  description: string | null;
};

export function isPossibleBillPayment(row: PaymentEvidence) {
  return (
    row.accountType === "BANK" &&
    row.originalType === "DEBIT" &&
    row.classification === "UNCLASSIFIED" &&
    /^[A-Z]{3}$/.test(row.currency ?? "") &&
    decimal(row.amount)?.lt(0) === true &&
    /\b(?:pag(?:amento)?\.? (?:d[ae] )?fatura|fatura (?:d[eo] )?cartao)\b/.test(
      normalized(row.description) ?? "",
    )
  );
}

type ReferenceEvidence = {
  connectionId: string;
  paymentReference: string | null;
};

export function matchesTransferReference(
  left: ReferenceEvidence,
  right: ReferenceEvidence,
) {
  return (
    Boolean(left.paymentReference?.trim()) &&
    left.connectionId === right.connectionId &&
    left.paymentReference === right.paymentReference
  );
}
