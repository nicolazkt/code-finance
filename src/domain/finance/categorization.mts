import { decimal } from "./values.mts";
import type { FinancialClass } from "../../generated/prisma/enums.mts";

export const ruleCriteria = [
  "originalCategory",
  "merchantName",
  "description",
  "operationType",
  "accountType",
  "amountSign",
] as const;

type Evidence = Partial<Record<(typeof ruleCriteria)[number], string | null>>;
export type MovementRule = Evidence & {
  categoryId?: string | null;
  classification?: FinancialClass | null;
  priority: number;
  enabled: boolean;
};

export function normalizedEvidence(value: string | null | undefined) {
  return value
    ?.normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}

function selectRule<Rule extends MovementRule>(
  evidence: Evidence,
  rules: readonly Rule[],
  target: "categoryId" | "classification",
): Rule | null {
  const matches = rules.filter((rule) => {
    if (!rule.enabled || !rule[target]) return false;
    const criteria = ruleCriteria.filter((key) =>
      normalizedEvidence(rule[key]),
    );
    return (
      criteria.length > 0 &&
      criteria.every(
        (key) =>
          normalizedEvidence(rule[key]) === normalizedEvidence(evidence[key]),
      )
    );
  });
  matches.sort((left, right) => left.priority - right.priority);
  const best = matches[0];
  if (
    !best ||
    matches.some(
      (rule) =>
        rule.priority === best.priority && rule[target] !== best[target],
    )
  )
    return null;
  return best;
}

export function selectCategoryRule<Rule extends MovementRule>(
  evidence: Evidence,
  rules: readonly Rule[],
) {
  return selectRule(evidence, rules, "categoryId");
}

export function selectClassificationRule<Rule extends MovementRule>(
  evidence: Evidence,
  rules: readonly Rule[],
) {
  return selectRule(evidence, rules, "classification");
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
    (row.classification === "UNCLASSIFIED" ||
      row.classification === "BILL_PAYMENT") &&
    /^[A-Z]{3}$/.test(row.currency ?? "") &&
    decimal(row.amount)?.lt(0) === true &&
    /\b(?:pag(?:amento)?\.? (?:d[ae] )?fatura|fatura (?:d[eo] )?cartao)\b/.test(
      normalizedEvidence(row.description) ?? "",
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
