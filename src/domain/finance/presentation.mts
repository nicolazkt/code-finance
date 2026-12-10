import { Decimal } from "decimal.js";
import type {
  FinancialClass,
  ReviewState,
} from "../../generated/prisma/enums.mts";

export const classifications = {
  INCOME: "Receita",
  EXPENSE: "Despesa",
  INTERNAL_TRANSFER: "Transferência interna",
  BILL_PAYMENT: "Pagamento de fatura",
  INVESTMENT_APPLICATION: "Aplicação financeira",
  INVESTMENT_REDEMPTION: "Resgate",
  REVERSAL: "Estorno",
  ADJUSTMENT: "Ajuste",
  UNCLASSIFIED: "Não classificada",
} satisfies Record<FinancialClass, string>;

export const reviews = {
  PENDING: "Pendente",
  CLASSIFIED: "Classificada",
  REVIEWED: "Revisada",
} satisfies Record<ReviewState, string>;

export const starterCategories = [
  "Alimentação",
  "Transporte",
  "Moradia",
  "Saúde",
  "Educação",
  "Compras",
  "Lazer",
  "Assinaturas",
  "Serviços",
  "Salário",
  "Outros",
];

export function accountTypeLabel(type: string) {
  if (type === "BANK") return "Conta bancária";
  if (type === "CREDIT") return "Cartão de crédito";
  return type;
}

export function accountSubtypeLabel(subtype: string | null) {
  if (subtype === "CHECKING_ACCOUNT") return "Conta corrente";
  if (subtype === "SAVINGS_ACCOUNT") return "Poupança";
  if (subtype === "CREDIT_CARD") return "Cartão de crédito";
  return subtype;
}

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  dateStyle: "short",
});
const localTimestamp = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});

export function civilDateLabel(value: Date | null) {
  return value ? dateFormatter.format(value) : "Indisponível";
}

export function timestampLabel(value: Date | null) {
  return value ? localTimestamp.format(value) : "Indisponível";
}

export function currentBrazilianMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find(({ type }) => type === "year")?.value);
  const month = Number(parts.find(({ type }) => type === "month")?.value);
  return {
    from: new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10),
    to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
  };
}

export function money(
  amount: { toString(): string } | string | null,
  currency: string | null,
) {
  if (amount === null) return "Indisponível";
  const code = currency && /^[A-Z]{3}$/.test(currency) ? currency : null;
  const format = new Intl.NumberFormat(
    "pt-BR",
    code
      ? {
          style: "currency",
          currency: code,
          currencyDisplay: code === "BRL" ? "symbol" : "code",
        }
      : { minimumFractionDigits: 2, maximumFractionDigits: 8 },
  );
  // Intl formats decimal strings without rounding them through a JavaScript number.
  const formatted = format.format(amount.toString() as unknown as number);
  return code ? formatted : formatted + " (moeda não informada)";
}

export function creditUsage(
  total: string | null,
  available: string | null,
  currency: string | null,
) {
  if (!currency || total === null || available === null) return null;
  const limit = new Decimal(total);
  const remaining = new Decimal(available);
  if (limit.lte(0) || remaining.lt(0) || remaining.gt(limit)) return null;
  const used = limit.minus(remaining);
  return {
    used: used.toFixed(),
    percent: used.div(limit).times(100).toFixed(1).replace(".", ","),
  };
}

type TransferSide = {
  id: string;
  accountId: string;
  account: { type: string };
  currency: string | null;
  amount: { toString(): string };
  movementDate: Date;
  classification: FinancialClass;
  operationType: string | null;
};
const incompatible = new Set<FinancialClass>([
  "BILL_PAYMENT",
  "INVESTMENT_APPLICATION",
  "INVESTMENT_REDEMPTION",
  "REVERSAL",
]);

export function transferPair(left: TransferSide, right: TransferSide) {
  if (
    left.id === right.id ||
    left.accountId === right.accountId ||
    !left.currency ||
    left.currency !== right.currency ||
    left.account.type !== "BANK" ||
    right.account.type !== "BANK" ||
    Math.abs(left.movementDate.getTime() - right.movementDate.getTime()) >
      3 * 86400000 ||
    [left, right].some(
      ({ classification, operationType }) =>
        incompatible.has(classification) ||
        operationType === "PAGAMENTO_FATURA" ||
        operationType === "ESTORNO",
    )
  )
    return null;
  const amount = new Decimal(left.amount.toString());
  if (amount.isZero() || !amount.neg().eq(right.amount.toString())) return null;
  return amount.isNegative()
    ? { from: left.id, to: right.id }
    : { from: right.id, to: left.id };
}
