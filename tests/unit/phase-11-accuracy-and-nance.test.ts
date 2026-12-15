import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { resolveInstitutionBrand } from "@/components/workspace/institution-badge";
import { resolveCreditCardBillStatus } from "@/domain/finance/credit-card-bills.mts";
import {
  analyzeSubscriptions,
  type SubscriptionMovementMeta,
} from "@/domain/finance/subscriptions.mts";
import { flowEvidence } from "@/server/data/financial-flow.mts";

describe("Fase 11 — Confiabilidade financeira: conversão cambial efetiva (BRL) e assinaturas", () => {
  it("prioriza amountInAccountCurrency (BRL) em compras internacionais no cartão, evitando apresentar USD como R$", () => {
    const converted = flowEvidence({
      id: "tx-usd-1",
      accountId: "card-1",
      amount: new Decimal("18.00"),
      currency: "USD",
      amountInAccountCurrency: new Decimal("103.90"),
      status: "POSTED",
      classification: "EXPENSE",
      categoryOrigin: "AUTOMATIC",
      categoryReason: "test",
      movementDate: new Date("2026-11-30T00:00:00Z"),
      operationType: "CREDIT_CARD",
      originalCategory: "Digital",
      description: "OPENAI *CHATGPT SUBSCR",
      merchantName: "OpenAI",
      effectiveCategory: { id: "cat-1", name: "Assinaturas" },
      account: { type: "CREDIT", currency: "BRL" },
      outgoingLinks: [],
      incomingLinks: [],
    });

    expect(converted.currency).toBe("BRL");
    expect(converted.amount.toFixed(2)).toBe("103.90");
    expect(converted.originalCurrency).toBe("USD");
    expect(converted.originalAmount?.toFixed(2)).toBe("18.00");

    // Sem amountInAccountCurrency: preserva moeda original sem inventar taxa cambial!
    const unconverted = flowEvidence({
      id: "tx-usd-2",
      accountId: "card-1",
      amount: new Decimal("18.00"),
      currency: "USD",
      amountInAccountCurrency: null,
      status: "POSTED",
      classification: "EXPENSE",
      categoryOrigin: "AUTOMATIC",
      categoryReason: "test",
      movementDate: new Date("2026-11-30T00:00:00Z"),
      operationType: "CREDIT_CARD",
      originalCategory: "Digital",
      description: "FOREIGN SERVICE",
      merchantName: "Foreign",
      effectiveCategory: { id: "cat-1", name: "Assinaturas" },
      account: { type: "CREDIT", currency: "BRL" },
      outgoingLinks: [],
      incomingLinks: [],
    });
    expect(unconverted.currency).toBe("USD");
    expect(unconverted.amount.toFixed(2)).toBe("18.00");
    expect(unconverted.originalCurrency).toBeNull();
  });

  it("reflete alteração recente de preço e custo efetivo em BRL nas assinaturas recorrentes", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    const rows = [
      { id: "c1", date: "2026-09-30", brl: "103.45" },
      { id: "c2", date: "2026-10-30", brl: "103.90" },
      { id: "c3", date: "2026-11-30", brl: "107.00" },
    ].map((c) => ({
      ...flowEvidence({
        id: c.id,
        accountId: "card-1",
        amount: new Decimal("18.00"),
        currency: "USD",
        amountInAccountCurrency: new Decimal(c.brl),
        status: "POSTED",
        classification: "EXPENSE",
        categoryOrigin: "AUTOMATIC",
        categoryReason: "test",
        movementDate: new Date(`${c.date}T00:00:00Z`),
        operationType: "CREDIT_CARD",
        originalCategory: "Digital",
        description: "SERVICO DIGITAL GLOBAL",
        merchantName: "Servico Global",
        effectiveCategory: { id: "cat-1", name: "Assinaturas" },
        account: { type: "CREDIT", currency: "BRL" },
        outgoingLinks: [],
        incomingLinks: [],
      }),
      original: null,
    }));

    const meta = new Map<string, SubscriptionMovementMeta>();
    for (const r of rows) {
      meta.set(r.id, {
        description: r.description,
        merchantName: r.merchantName,
        originalCategory: "Digital",
        accountName: "Cartão Principal",
        accountType: "CREDIT",
        institution: "Banco Sintético",
        connectionId: "conn-1",
        connectionAvailable: true,
        accountCoverageThrough: "2026-12-14",
        installmentNumber: null,
        totalInstallments: null,
        billId: null,
      });
    }

    const result = analyzeSubscriptions({
      rows,
      metadata: meta,
      overrides: [],
      now,
    });

    expect(result.active).toHaveLength(1);
    expect(result.active[0]?.currency).toBe("BRL");
    expect(result.active[0]?.lastAmount).toBe("107.00");
    expect(result.active[0]?.monthlyEquivalent).toBe("107.00");
    expect(result.active[0]?.annualEquivalent).toBe("1284.00");
  });
});

describe("Fase 11 — Estados canônicos de faturas de cartão de crédito", () => {
  const today = new Date("2026-12-14T00:00:00Z");

  it("identifica fatura fechada aguardando pagamento (reproduzindo fechamento 09/12, vencimento 16/12, ~R$ 579,52)", () => {
    const res = resolveCreditCardBillStatus({
      dueDate: new Date("2026-12-16T00:00:00Z"),
      closeDate: new Date("2026-12-09T00:00:00Z"),
      totalAmount: "579.5214",
      minimumPayment: "86.9282",
      currency: "BRL",
      payments: [
        {
          paymentDate: new Date("2026-12-09T00:00:00Z"),
          amount: "579.52",
          currency: "BRL",
          valueType: "FULL_PAYMENT",
          paymentMode: "DEBIT_ACCOUNT",
        },
      ],
      today,
    });
    expect(res.status).toBe("closed_awaiting_payment");
    expect(res.label).toBe("Fatura fechada aguardando pagamento");
    expect(res.remainingAmount).toBe("579.52");
  });

  it("diferencia corretamente fatura aberta, paga, parcialmente paga, vencida e indeterminada", () => {
    expect(
      resolveCreditCardBillStatus({
        dueDate: new Date("2027-01-16T00:00:00Z"),
        closeDate: new Date("2027-01-09T00:00:00Z"),
        totalAmount: "210.37",
        minimumPayment: null,
        currency: "BRL",
        payments: [],
        today,
      }).status,
    ).toBe("open");

    expect(
      resolveCreditCardBillStatus({
        dueDate: new Date("2026-11-16T00:00:00Z"),
        closeDate: new Date("2026-11-09T00:00:00Z"),
        totalAmount: "0.0028",
        minimumPayment: "0",
        currency: "BRL",
        payments: [],
        today,
      }).status,
    ).toBe("paid");

    expect(
      resolveCreditCardBillStatus({
        dueDate: new Date("2026-12-16T00:00:00Z"),
        closeDate: new Date("2026-12-09T00:00:00Z"),
        totalAmount: "500.00",
        minimumPayment: "75.00",
        currency: "BRL",
        payments: [
          {
            paymentDate: new Date("2026-12-12T00:00:00Z"),
            amount: "200.00",
            currency: "BRL",
            valueType: "OTHER_PAYMENT",
          },
        ],
        today,
      }).status,
    ).toBe("partially_paid");

    expect(
      resolveCreditCardBillStatus({
        dueDate: new Date("2026-12-10T00:00:00Z"),
        closeDate: new Date("2026-12-03T00:00:00Z"),
        totalAmount: "320.00",
        minimumPayment: "48.00",
        currency: "BRL",
        payments: [],
        today,
      }).status,
    ).toBe("overdue");

    // Sem closeDate: nunca deduz "aberta" somente pela data de vencimento!
    expect(
      resolveCreditCardBillStatus({
        dueDate: new Date("2026-12-20T00:00:00Z"),
        closeDate: null,
        totalAmount: "400.00",
        minimumPayment: null,
        currency: "BRL",
        payments: [],
        today,
      }).status,
    ).toBe("indeterminate");
  });

  it("resolve identidades institucionais (Itaú e Nubank) e retorna fallback limpo para desconhecidas", () => {
    expect(resolveInstitutionBrand("Itaú Unibanco")?.label).toBe("Itaú");
    expect(resolveInstitutionBrand("Nubank")?.label).toBe("Nubank");
    expect(resolveInstitutionBrand("Nu Pagamentos S.A.")?.label).toBe("Nubank");
    expect(resolveInstitutionBrand("Banco Desconhecido XYZ")).toBeNull();
  });
});
