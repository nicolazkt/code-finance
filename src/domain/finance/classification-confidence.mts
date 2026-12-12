import type { FinancialClass } from "../../generated/prisma/enums.mts";
import {
  categoryCatalog,
  merchantEvidence,
  normalizedEvidence,
} from "./category-catalog.mts";
import { decimal } from "./values.mts";

export type ConfidenceLevel =
  "confirmed" | "automatic" | "provisional" | "attention";

export const confidenceMeta: Record<
  ConfidenceLevel,
  {
    label: string;
    tone: "positive" | "accent" | "neutral" | "warning";
    description: string;
  }
> = {
  confirmed: {
    label: "Confirmada",
    tone: "positive",
    description:
      "Definida por você, por regra personalizada ou vínculo confirmado.",
  },
  automatic: {
    label: "Automática",
    tone: "accent",
    description:
      "Reconhecida automaticamente por operação, estabelecimento ou padrão.",
  },
  provisional: {
    label: "Provisória",
    tone: "neutral",
    description:
      "Classificada em categoria genérica; pode ser refinada quando quiser.",
  },
  attention: {
    label: "Precisa de atenção",
    tone: "warning",
    description: "Natureza ainda ambígua ou reembolso aguardando confirmação.",
  },
};

export function movementConfidence({
  classification,
  classificationOrigin,
  categoryOrigin,
  categoryReason,
  reviewState,
  hasLink,
}: {
  classification: string;
  classificationOrigin: string;
  categoryOrigin: string;
  categoryReason: string | null;
  reviewState: string;
  hasLink?: boolean;
}): ConfidenceLevel {
  if (
    hasLink ||
    reviewState === "REVIEWED" ||
    classificationOrigin === "MANUAL" ||
    categoryOrigin === "MANUAL" ||
    classificationOrigin === "RULE" ||
    categoryOrigin === "RULE"
  ) {
    return "confirmed";
  }
  if (classification === "UNCLASSIFIED" || classification === "REVERSAL") {
    return "attention";
  }
  if (
    categoryReason === "PROVISIONAL_PIX" ||
    categoryReason === "PROVISIONAL_GENERIC"
  ) {
    return "provisional";
  }
  return "automatic";
}

export type NaturalMovementChoice =
  | "EXPENSE"
  | "INCOME"
  | "REVERSAL"
  | "INTERNAL_TRANSFER"
  | "BILL_PAYMENT"
  | "INVESTMENT"
  | "OTHER";

export const naturalMovementOptions: readonly {
  key: NaturalMovementChoice;
  label: string;
  hint: string;
  needsCategory: "EXPENSE" | "INCOME" | null;
}[] = [
  {
    key: "EXPENSE",
    label: "Gasto",
    hint: "Compra, conta, assinatura ou pagamento do dia a dia",
    needsCategory: "EXPENSE",
  },
  {
    key: "INCOME",
    label: "Recebimento",
    hint: "Salário, freela, rendimento ou outra entrada de renda",
    needsCategory: "INCOME",
  },
  {
    key: "REVERSAL",
    label: "Reembolso ou estorno",
    hint: "Devolução de compra ou estorno parcial/total",
    needsCategory: "EXPENSE",
  },
  {
    key: "INTERNAL_TRANSFER",
    label: "Transferência entre minhas contas",
    hint: "Movimentação entre seus próprios bancos",
    needsCategory: null,
  },
  {
    key: "BILL_PAYMENT",
    label: "Pagamento de fatura",
    hint: "Quitação de fatura de cartão de crédito",
    needsCategory: null,
  },
  {
    key: "INVESTMENT",
    label: "Aplicação ou resgate",
    hint: "Dinheiro guardado, CDB, RDB, fundos ou resgate",
    needsCategory: null,
  },
  {
    key: "OTHER",
    label: "Outro ou ainda não identificado",
    hint: "Manter separado até esclarecer a origem",
    needsCategory: null,
  },
];

export function classificationToNatural(
  classification: FinancialClass,
): NaturalMovementChoice {
  switch (classification) {
    case "EXPENSE":
      return "EXPENSE";
    case "INCOME":
      return "INCOME";
    case "REVERSAL":
      return "REVERSAL";
    case "INTERNAL_TRANSFER":
      return "INTERNAL_TRANSFER";
    case "BILL_PAYMENT":
      return "BILL_PAYMENT";
    case "INVESTMENT_APPLICATION":
    case "INVESTMENT_REDEMPTION":
      return "INVESTMENT";
    case "ADJUSTMENT":
    case "UNCLASSIFIED":
      return "OTHER";
  }
}

export function naturalToClassification(
  choice: NaturalMovementChoice,
  isInflow: boolean,
): FinancialClass {
  switch (choice) {
    case "EXPENSE":
      return "EXPENSE";
    case "INCOME":
      return "INCOME";
    case "REVERSAL":
      return "REVERSAL";
    case "INTERNAL_TRANSFER":
      return "INTERNAL_TRANSFER";
    case "BILL_PAYMENT":
      return "BILL_PAYMENT";
    case "INVESTMENT":
      return isInflow ? "INVESTMENT_REDEMPTION" : "INVESTMENT_APPLICATION";
    case "OTHER":
      return "UNCLASSIFIED";
  }
}

export function movementPriorityScore({
  amountAbs,
  classification,
  hasTransferCandidate,
  hasRefundCandidate,
  monthlyExpenseBaseline,
}: {
  amountAbs: number;
  classification: string;
  hasTransferCandidate?: boolean;
  hasRefundCandidate?: boolean;
  monthlyExpenseBaseline?: number | null;
}) {
  let score = 0;
  const threshold = Math.max(150, (monthlyExpenseBaseline ?? 3000) * 0.05);
  if (amountAbs >= threshold) score += 50;
  else if (amountAbs >= 50) score += 20;
  if (hasTransferCandidate) score += 40;
  if (classification === "REVERSAL" && hasRefundCandidate) score += 35;
  if (classification === "UNCLASSIFIED") score += 25;
  return score;
}

const catalogKindByKey = new Map(
  categoryCatalog.map((entry) => [entry.key, entry.kind] as const),
);

export function categoryKindFor(
  category: {
    id: string;
    parentId?: string | null;
    starterKey?: string | null;
  },
  allCategories: readonly {
    id: string;
    parentId?: string | null;
    starterKey?: string | null;
  }[],
): "EXPENSE" | "INCOME" | "BOTH" {
  if (category.starterKey) {
    const kind = catalogKindByKey.get(category.starterKey);
    if (kind) return kind;
  }
  if (category.parentId) {
    const parent = allCategories.find((item) => item.id === category.parentId);
    if (parent?.starterKey) {
      const kind = catalogKindByKey.get(parent.starterKey);
      if (kind) return kind;
    }
  }
  return "BOTH";
}

const tooGenericDescriptions = new Set([
  "pix",
  "pix enviado",
  "pix recebido",
  "transferencia",
  "transferencia pix",
  "transferencia enviada",
  "transferencia recebida",
  "transferencia enviada pelo pix",
  "transferencia recebida pelo pix",
  "pagamento",
  "pagamento efetuado",
  "pagamento de boleto",
  "pagamento de fatura",
  "boleto",
  "compra",
  "compra no debito",
  "compra no credito",
  "ted",
  "doc",
  "saque",
  "deposito",
  "aplicacao",
  "resgate",
]);

export type SafeSimilarRuleSeed = {
  criterion: "merchantName" | "description";
  value: string;
  label: string;
  amountSign: "POSITIVE" | "NEGATIVE";
};

/**
 * Builds a narrow, safe rule seed from a single transaction so "remember for similar"
 * never creates overly broad rules (like matching all PIX or an entire bank category).
 */
export type HealthAttentionScope =
  "health" | "health-all" | "unlinked-refunds" | "provisional";

/**
 * Shared URL builder ensuring the count shown on Health cards matches the exact
 * period and filter predicate applied by /app/transacoes.
 */
export function buildHealthAttentionUrl(
  from: string,
  to: string,
  scope: HealthAttentionScope = "health",
) {
  const params = new URLSearchParams({
    from,
    to,
    attention: scope,
  });
  return `/app/transacoes?${params.toString()}`;
}

export function isHealthUnresolvedRow(row: {
  selected?: boolean;
  status: string | null;
  currency: string | null;
  classification: string;
  transfer: boolean;
}) {
  return (
    row.selected !== false &&
    row.status === "POSTED" &&
    row.currency === "BRL" &&
    !row.transfer &&
    row.classification === "UNCLASSIFIED"
  );
}

export function isHealthUnlinkedRefundRow(
  row: {
    id: string;
    selected?: boolean;
    status: string | null;
    currency: string | null;
    classification: string;
    transfer: boolean;
  },
  reconciledIds: ReadonlySet<string>,
) {
  return (
    row.selected !== false &&
    row.status === "POSTED" &&
    row.currency === "BRL" &&
    !row.transfer &&
    row.classification === "REVERSAL" &&
    !reconciledIds.has(row.id)
  );
}

export function isHealthProvisionalRow(row: {
  selected?: boolean;
  status: string | null;
  currency: string | null;
  classification: string;
  categoryReason?: string | null;
  transfer: boolean;
}) {
  return (
    row.selected !== false &&
    row.status === "POSTED" &&
    row.currency === "BRL" &&
    !row.transfer &&
    row.classification === "EXPENSE" &&
    (row.categoryReason === "PROVISIONAL_PIX" ||
      row.categoryReason === "PROVISIONAL_GENERIC")
  );
}

export function safeSimilarRuleSeed(row: {
  merchantName?: string | null;
  description?: string | null;
  amount: string | number | { toFixed(): string };
}): SafeSimilarRuleSeed | null {
  const numeric = decimal(
    typeof row.amount === "object" && row.amount !== null
      ? row.amount.toFixed()
      : row.amount,
  );
  if (!numeric || numeric.isZero()) return null;
  const amountSign = numeric.isPositive() ? "POSITIVE" : "NEGATIVE";

  const merchant = row.merchantName?.trim();
  if (merchant && merchant.length <= 200 && merchantEvidence(merchant)) {
    return {
      criterion: "merchantName",
      value: merchant,
      label: merchant,
      amountSign,
    };
  }

  const description = row.description?.trim();
  const normalized = normalizedEvidence(description);
  if (
    description &&
    normalized &&
    description.length <= 200 &&
    normalized.length >= 4 &&
    !tooGenericDescriptions.has(normalized)
  ) {
    return {
      criterion: "description",
      value: description,
      label: description,
      amountSign,
    };
  }

  return null;
}
