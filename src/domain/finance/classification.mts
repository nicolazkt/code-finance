import { decimal } from "./values.mts";

type Evidence = {
  amount: number | string;
  type?: string | null;
  operationType?: string | null;
  creditCardMetadata?: {
    installmentNumber?: number | null;
    paymentType?: string | null;
  } | null;
};

export function classifyTransaction(
  record: Evidence,
  accountType: string,
):
  | "BILL_PAYMENT"
  | "REVERSAL"
  | "EXPENSE"
  | "INCOME"
  | "INVESTMENT_REDEMPTION"
  | "UNCLASSIFIED" {
  const { operationType, type, creditCardMetadata } = record;
  const amount = decimal(record.amount);
  if (operationType === "PAGAMENTO_FATURA") return "BILL_PAYMENT";
  if (operationType === "ESTORNO") return "REVERSAL";
  if (!amount || amount.isZero()) return "UNCLASSIFIED";
  if (accountType === "CREDIT") {
    if (
      type === "DEBIT" &&
      amount.isPositive() &&
      (creditCardMetadata?.installmentNumber ||
        creditCardMetadata?.paymentType === "SINGLE" ||
        creditCardMetadata?.paymentType === "INSTALLMENT")
    )
      return "EXPENSE";
    return "UNCLASSIFIED";
  }
  if (accountType !== "BANK") return "UNCLASSIFIED";
  if (type === "CREDIT" && amount.isPositive()) {
    if (
      operationType === "FOLHA_PAGAMENTO" ||
      operationType === "PORTABILIDADE_SALARIO"
    )
      return "INCOME";
    if (operationType === "RESGATE_APLIC_FINANCEIRA")
      return "INVESTMENT_REDEMPTION";
  }
  if (
    type === "DEBIT" &&
    amount.isNegative() &&
    (operationType === "TARIFA_SERVICOS_AVULSOS" ||
      operationType === "PACOTE_TARIFA_SERVICOS" ||
      operationType === "CARTAO")
  )
    return "EXPENSE";
  return "UNCLASSIFIED";
}
