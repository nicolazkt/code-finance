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

export type CreditCardBillLedgerEvidence = {
  /** Sum of reconciled `BILL_PAYMENT` transactions matched to this bill/card cycle (optional; payments may happen from external unconnected banks). */
  confirmedLedgerPaymentAmount?:
    { toString(): string } | string | number | null;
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
 * Canonical, time-independent credit card bill lifecycle resolver:
 * - Follows Pluggy API `CreditCardBill` semantics (`billClosingDate`/`closeDate`,
 *   `dueDate`, `totalAmount`, `minimumPaymentAmount`, `payments`).
 * - Passing of time (`today > dueDate`) NEVER validates a doubtful payment entry!
 * - Accepts payments made from unconnected external banks (`payments` after
 *   `closeDate`, or when `minimumPayment === 0`, or non-closing-day payments),
 *   and deduplicates against corroborated ledger payments via `Decimal.max`.
 * - Separates cycle closure (`closeDate <= today`) from financial settlement.
 * - Reports `indeterminate` when issuer signals are contradictory (e.g. a
 *   closing-day `FULL_PAYMENT` entry alongside a still-positive `minimumPayment`
 *   with no corroborated payment after due date).
 */
export function resolveCreditCardBillStatus(input: {
  dueDate: Date | null;
  closeDate: Date | null;
  totalAmount: { toString(): string } | string | number | null;
  minimumPayment?: { toString(): string } | string | number | null;
  currency: string | null;
  payments: CreditCardBillPaymentEvidence[];
  ledgerEvidence?: CreditCardBillLedgerEvidence;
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

  const ledgerPaid =
    input.ledgerEvidence?.confirmedLedgerPaymentAmount !== null &&
    input.ledgerEvidence?.confirmedLedgerPaymentAmount !== undefined
      ? new Decimal(
          input.ledgerEvidence.confirmedLedgerPaymentAmount.toString(),
        ).abs()
      : ZERO;

  const sameCurrencyPayments = input.payments.filter(
    (p) =>
      p.amount !== null &&
      p.amount !== undefined &&
      (!input.currency || !p.currency || p.currency === input.currency),
  );

  // Time-independent contradiction check: an issuer `FULL_PAYMENT` recorded on
  // the exact `closeDate` while `totalAmount > 0` AND `minimumPayment > 0` and
  // with NO independent ledger payment is ambiguous (many issuers emit a
  // closing-day statement entry before actual debit). Never depends on `today`!
  const isContradictoryClosingEntry = (p: CreditCardBillPaymentEvidence) => {
    if (ledgerPaid.gt(SETTLED_EPSILON)) return false;
    if (!closeIso) return false;
    const payIso = p.paymentDate ? isoDay(p.paymentDate) : null;
    const hasUnpaidMinimumSignal =
      total !== null &&
      total.gt(SETTLED_EPSILON) &&
      minPay !== null &&
      minPay.gt(ZERO);
    return (
      hasUnpaidMinimumSignal &&
      payIso === closeIso &&
      p.valueType === "FULL_PAYMENT"
    );
  };

  const hasContradictoryPayment = sameCurrencyPayments.some(
    isContradictoryClosingEntry,
  );
  const confirmedIssuerPayments = sameCurrencyPayments.filter(
    (p) => !isContradictoryClosingEntry(p),
  );
  const issuerPaidTotal = confirmedIssuerPayments.reduce(
    (sum, p) => sum.plus(new Decimal(p.amount!.toString()).abs()),
    ZERO,
  );

  // Deduplicate issuer-reported payments and ledger `BILL_PAYMENT` records
  const paidTotal = Decimal.max(issuerPaidTotal, ledgerPaid);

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
    if ((closeIso && closeIso <= todayIso) || (dueIso && dueIso < todayIso)) {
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
  }

  // 3. Confirmed full payment covering totalAmount (either via issuer or external/connected bank)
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

  // 4. Confirmed partial payment (both before and after due date)
  if (
    total !== null &&
    total.gt(SETTLED_EPSILON) &&
    paidTotal.gt(SETTLED_EPSILON) &&
    paidTotal.lt(total.minus(SETTLED_EPSILON))
  ) {
    const remaining = total.minus(paidTotal).toFixed(2);
    if (dueIso && dueIso < todayIso) {
      return {
        status: "partially_paid",
        label: creditCardBillStatusLabels.partially_paid,
        tone: "negative",
        paidAmount: paidTotal.toFixed(2),
        remainingAmount: remaining,
        explanation: `Pagamento parcial registrado após o vencimento de ${civilDateLabel(input.dueDate)}; resta saldo pendente.`,
      };
    }
    return {
      status: "partially_paid",
      label: creditCardBillStatusLabels.partially_paid,
      tone: "warning",
      paidAmount: paidTotal.toFixed(2),
      remainingAmount: remaining,
      explanation: `Pagamento parcial identificado; resta saldo em aberto${dueIso ? ` com vencimento em ${civilDateLabel(input.dueDate)}` : ""}.`,
    };
  }

  // 5. Cycle explicitly closed (`closeDate <= today`) and not confirmed paid
  if (closeIso && closeIso <= todayIso) {
    if (dueIso && dueIso < todayIso) {
      if (hasContradictoryPayment) {
        return {
          status: "indeterminate",
          label: creditCardBillStatusLabels.indeterminate,
          tone: "warning",
          paidAmount: "0.00",
          remainingAmount: total !== null ? total.toFixed(2) : null,
          explanation: `Fatura fechada em ${civilDateLabel(input.closeDate)} e vencida em ${civilDateLabel(input.dueDate)} com sinais divergentes na instituição (lançamento no fechamento junto a saldo mínimo). Confirme a liquidação no banco.`,
        };
      }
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
      explanation: hasContradictoryPayment
        ? `Ciclo encerrado em ${civilDateLabel(input.closeDate)}${dueIso ? `; vence em ${civilDateLabel(input.dueDate)}` : ""}. A instituição informa saldo mínimo em aberto; confirme se o pagamento já foi liquidado.`
        : `Ciclo encerrado em ${civilDateLabel(input.closeDate)}${dueIso ? `; vence em ${civilDateLabel(input.dueDate)}` : ""}.`,
    };
  }

  // 6. No `closeDate` provided by institution — never deduce "open" solely from `dueDate`!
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
