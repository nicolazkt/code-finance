import Decimal from "decimal.js";
import { civilDateLabel } from "./presentation.mts";
import { currentBrazilianDay, isoDay } from "./values.mts";

export type CreditCardBillStatus =
  | "open"
  | "closed_awaiting_payment"
  | "paid"
  | "partially_paid"
  | "overdue"
  | "indeterminate";

export type CreditCardBillStatusTone =
  "neutral" | "warning" | "positive" | "negative";

export type CreditCardBillPaymentEvidence = {
  paymentDate: Date | null;
  amount: { toString(): string } | string | number | null;
  currency: string | null;
  valueType?: string | null;
  paymentMode?: string | null;
};

export type CreditCardBillStatusResolution = {
  status: CreditCardBillStatus;
  label: string;
  tone: CreditCardBillStatusTone;
  paidAmount: string;
  remainingAmount: string | null;
  explanation: string;
};

const ZERO = new Decimal(0);
const SETTLED_EPSILON = new Decimal("0.05");

export const creditCardBillStatusLabels: Record<CreditCardBillStatus, string> =
  {
    open: "Fatura aberta",
    closed_awaiting_payment: "Fatura fechada aguardando pagamento",
    paid: "Fatura paga",
    partially_paid: "Fatura parcialmente paga",
    overdue: "Fatura vencida",
    indeterminate: "Situação indeterminada",
  };

/**
 * Canonical credit card bill lifecycle resolver:
 * - Never confuses a pending balance with an open billing cycle.
 * - Never deduces cycle closure solely from `dueDate`.
 * - Distinguishes issuer-reported closing-date statement entries (when
 *   `totalAmount > 0` and `minimumPayment > 0` before `dueDate` with no
 *   confirmed bank ledger payment) from settled payments.
 */
export function resolveCreditCardBillStatus(input: {
  dueDate: Date | null;
  closeDate: Date | null;
  totalAmount: { toString(): string } | string | number | null;
  minimumPayment?: { toString(): string } | string | number | null;
  currency: string | null;
  payments: CreditCardBillPaymentEvidence[];
  hasConfirmedLedgerPayment?: boolean;
  today?: Date;
}): CreditCardBillStatusResolution {
  const today = input.today ?? currentBrazilianDay();
  const todayIso = isoDay(today);
  const dueIso = input.dueDate ? isoDay(input.dueDate) : null;
  const closeIso = input.closeDate ? isoDay(input.closeDate) : null;

  const total =
    input.totalAmount !== null && input.totalAmount !== undefined
      ? new Decimal(input.totalAmount.toString())
      : null;
  const minPay =
    input.minimumPayment !== null && input.minimumPayment !== undefined
      ? new Decimal(input.minimumPayment.toString())
      : null;

  const sameCurrencyPayments = input.payments.filter(
    (p) =>
      p.amount !== null &&
      p.amount !== undefined &&
      (!input.currency || !p.currency || p.currency === input.currency),
  );

  // Separate payments with strong settlement evidence from issuer closing-day
  // statement entries (where minimumPayment > 0 and dueDate is still in the future
  // with no confirmed bank ledger debit yet).
  const isIssuerStatementOnlyEntry = (p: CreditCardBillPaymentEvidence) => {
    if (input.hasConfirmedLedgerPayment) return false;
    if (!closeIso || !dueIso) return false;
    const payIso = p.paymentDate ? isoDay(p.paymentDate) : null;
    const unpaidSignal =
      total !== null &&
      total.gt(SETTLED_EPSILON) &&
      minPay !== null &&
      minPay.gt(ZERO) &&
      dueIso >= todayIso;
    return (
      unpaidSignal && payIso === closeIso && p.valueType === "FULL_PAYMENT"
    );
  };

  const confirmedPayments = sameCurrencyPayments.filter(
    (p) => !isIssuerStatementOnlyEntry(p),
  );
  const paidTotal = confirmedPayments.reduce(
    (sum, p) => sum.plus(new Decimal(p.amount!.toString()).abs()),
    ZERO,
  );

  // 1. Cycle explicitly still open (`closeDate > today`)
  if (closeIso && closeIso > todayIso) {
    return {
      status: "open",
      label: creditCardBillStatusLabels.open,
      tone: "neutral",
      paidAmount: paidTotal.toFixed(2),
      remainingAmount:
        total !== null
          ? Decimal.max(ZERO, total.minus(paidTotal)).toFixed(2)
          : null,
      explanation: `Ciclo em aberto com fechamento previsto em ${civilDateLabel(input.closeDate)}.`,
    };
  }

  // 2. Zero / settled balance reported by issuer on a closed or past bill
  if (total !== null && total.lte(SETTLED_EPSILON)) {
    if (closeIso && closeIso <= todayIso) {
      return {
        status: "paid",
        label: creditCardBillStatusLabels.paid,
        tone: "positive",
        paidAmount: paidTotal.toFixed(2),
        remainingAmount: "0.00",
        explanation:
          "Fatura fechada sem saldo devedor informado pela instituição.",
      };
    }
    if (dueIso && dueIso < todayIso) {
      return {
        status: "paid",
        label: creditCardBillStatusLabels.paid,
        tone: "positive",
        paidAmount: paidTotal.toFixed(2),
        remainingAmount: "0.00",
        explanation: "Fatura encerrada sem saldo devedor informado.",
      };
    }
  }

  // 3. Confirmed full payment covering totalAmount
  if (
    total !== null &&
    total.gt(SETTLED_EPSILON) &&
    paidTotal.gte(total.minus(SETTLED_EPSILON))
  ) {
    return {
      status: "paid",
      label: creditCardBillStatusLabels.paid,
      tone: "positive",
      paidAmount: paidTotal.toFixed(2),
      remainingAmount: "0.00",
      explanation: "Pagamento integral registrado para esta fatura.",
    };
  }

  // 4. Confirmed partial payment
  if (
    total !== null &&
    total.gt(SETTLED_EPSILON) &&
    paidTotal.gt(SETTLED_EPSILON) &&
    paidTotal.lt(total.minus(SETTLED_EPSILON))
  ) {
    const remaining = total.minus(paidTotal).toFixed(2);
    return {
      status: "partially_paid",
      label: creditCardBillStatusLabels.partially_paid,
      tone: "warning",
      paidAmount: paidTotal.toFixed(2),
      remainingAmount: remaining,
      explanation: `Pagamento parcial identificado; resta saldo em aberto${dueIso ? ` com vencimento em ${civilDateLabel(input.dueDate)}` : ""}.`,
    };
  }

  // 5. Cycle explicitly closed (`closeDate <= today`) and unpaid
  if (closeIso && closeIso <= todayIso) {
    if (dueIso && dueIso < todayIso) {
      return {
        status: "overdue",
        label: creditCardBillStatusLabels.overdue,
        tone: "negative",
        paidAmount: paidTotal.toFixed(2),
        remainingAmount: total !== null ? total.toFixed(2) : null,
        explanation: `Fatura fechada em ${civilDateLabel(input.closeDate)} e vencida em ${civilDateLabel(input.dueDate)} sem pagamento integral confirmado.`,
      };
    }
    return {
      status: "closed_awaiting_payment",
      label: creditCardBillStatusLabels.closed_awaiting_payment,
      tone: "warning",
      paidAmount: paidTotal.toFixed(2),
      remainingAmount: total !== null ? total.toFixed(2) : null,
      explanation: `Ciclo encerrado em ${civilDateLabel(input.closeDate)}${dueIso ? `; vence em ${civilDateLabel(input.dueDate)}` : ""}.`,
    };
  }

  // 6. No `closeDate` provided by institution — never assume "open" solely from `dueDate`!
  return {
    status: "indeterminate",
    label: creditCardBillStatusLabels.indeterminate,
    tone: "neutral",
    paidAmount: paidTotal.toFixed(2),
    remainingAmount:
      total !== null
        ? Decimal.max(ZERO, total.minus(paidTotal)).toFixed(2)
        : null,
    explanation:
      "A instituição não informou a data de fechamento desta fatura para confirmar se o ciclo está aberto ou fechado.",
  };
}
