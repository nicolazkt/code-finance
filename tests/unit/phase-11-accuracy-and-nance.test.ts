import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  officialPluggyLogoUrl,
  resolveInstitutionBrand,
} from "@/components/workspace/institution-badge";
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

  it("trata estornos internacionais (valores negativos) preservando sinal e conversão efetiva em BRL", () => {
    const refund = flowEvidence({
      id: "tx-usd-refund",
      accountId: "card-1",
      amount: new Decimal("-18.00"),
      currency: "USD",
      amountInAccountCurrency: new Decimal("-103.90"),
      status: "POSTED",
      classification: "EXPENSE",
      categoryOrigin: "AUTOMATIC",
      categoryReason: "test",
      movementDate: new Date("2026-12-01T00:00:00Z"),
      operationType: "ESTORNO",
      originalCategory: "Digital",
      description: "ESTORNO OPENAI *CHATGPT",
      merchantName: "OpenAI",
      effectiveCategory: { id: "cat-1", name: "Assinaturas" },
      account: { type: "CREDIT", currency: "BRL" },
      outgoingLinks: [],
      incomingLinks: [],
    });
    expect(refund.currency).toBe("BRL");
    expect(refund.amount.toFixed(2)).toBe("-103.90");
    expect(refund.originalCurrency).toBe("USD");
    expect(refund.originalAmount?.toFixed(2)).toBe("-18.00");
  });

  it("diferencia variação cambial pura (fx_variation) de reajuste real do fornecedor (price_change) e ignora moeda nula/desconhecida", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    // Mesmo preço em USD ($20.00), mas câmbio subiu de R$ 100 para R$ 120 (+20%)
    const fxRows = [
      { id: "fx-1", date: "2026-10-10", usd: "20.00", brl: "100.00" },
      { id: "fx-2", date: "2026-11-10", usd: "20.00", brl: "102.00" },
      { id: "fx-3", date: "2026-12-10", usd: "20.00", brl: "120.00" },
    ].map((c) => ({
      ...flowEvidence({
        id: c.id,
        accountId: "card-1",
        amount: new Decimal(c.usd),
        currency: "USD",
        amountInAccountCurrency: new Decimal(c.brl),
        status: "POSTED",
        classification: "EXPENSE",
        categoryOrigin: "AUTOMATIC",
        categoryReason: "test",
        movementDate: new Date(`${c.date}T00:00:00Z`),
        operationType: "CREDIT_CARD",
        originalCategory: "Digital",
        description: "CLOUD TOOL USD",
        merchantName: "Cloud Tool",
        effectiveCategory: { id: "cat-1", name: "Assinaturas" },
        account: { type: "CREDIT", currency: "BRL" },
        outgoingLinks: [],
        incomingLinks: [],
      }),
      original: null,
    }));

    const fxMeta = new Map<string, SubscriptionMovementMeta>();
    for (const r of fxRows) {
      fxMeta.set(r.id, {
        description: r.description,
        merchantName: r.merchantName,
        originalCategory: "Digital",
        accountName: "Cartão",
        accountType: "CREDIT",
        institution: "Banco",
        connectionId: "conn-1",
        connectionAvailable: true,
        accountCoverageThrough: "2026-12-14",
        installmentNumber: null,
        totalInstallments: null,
        billId: null,
        originalAmount: r.originalAmount?.toFixed(2) ?? null,
        originalCurrency: r.originalCurrency ?? null,
      });
    }

    const fxResult = analyzeSubscriptions({
      rows: fxRows,
      metadata: fxMeta,
      overrides: [],
      now,
    });
    expect(fxResult.active).toHaveLength(1);
    expect(fxResult.active[0]?.priceChange?.reason).toBe("fx_variation");

    // Agora com reajuste real em USD ($20 -> $25)
    const hikeRows = [
      { id: "hk-1", date: "2026-10-10", usd: "20.00", brl: "100.00" },
      { id: "hk-2", date: "2026-11-10", usd: "20.00", brl: "100.00" },
      { id: "hk-3", date: "2026-12-10", usd: "25.00", brl: "125.00" },
    ].map((c) => ({
      ...flowEvidence({
        id: c.id,
        accountId: "card-1",
        amount: new Decimal(c.usd),
        currency: "USD",
        amountInAccountCurrency: new Decimal(c.brl),
        status: "POSTED",
        classification: "EXPENSE",
        categoryOrigin: "AUTOMATIC",
        categoryReason: "test",
        movementDate: new Date(`${c.date}T00:00:00Z`),
        operationType: "CREDIT_CARD",
        originalCategory: "Digital",
        description: "STREAMING PLUS USD",
        merchantName: "Streaming Plus",
        effectiveCategory: { id: "cat-1", name: "Assinaturas" },
        account: { type: "CREDIT", currency: "BRL" },
        outgoingLinks: [],
        incomingLinks: [],
      }),
      original: null,
    }));
    const hikeMeta = new Map<string, SubscriptionMovementMeta>();
    for (const r of hikeRows) {
      hikeMeta.set(r.id, {
        description: r.description,
        merchantName: r.merchantName,
        originalCategory: "Digital",
        accountName: "Cartão",
        accountType: "CREDIT",
        institution: "Banco",
        connectionId: "conn-1",
        connectionAvailable: true,
        accountCoverageThrough: "2026-12-14",
        installmentNumber: null,
        totalInstallments: null,
        billId: null,
        originalAmount: r.originalAmount?.toFixed(2) ?? null,
        originalCurrency: r.originalCurrency ?? null,
      });
    }
    const hikeResult = analyzeSubscriptions({
      rows: hikeRows,
      metadata: hikeMeta,
      overrides: [],
      now,
    });
    expect(hikeResult.active).toHaveLength(1);
    expect(hikeResult.active[0]?.priceChange?.reason).toBe("price_change");

    // Moeda ausente nunca deve ser promovida a BRL
    const unknownCurrencyRows = [
      { ...fxRows[0]!, id: "unk-1", currency: "" },
      { ...fxRows[1]!, id: "unk-2", currency: "" },
    ];
    const unkResult = analyzeSubscriptions({
      rows: unknownCurrencyRows,
      metadata: fxMeta,
      overrides: [],
      now,
    });
    expect(unkResult.active).toHaveLength(0);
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

  it("mantém a fatura de R$ 579,52 sem virar 'paga' apenas pela passagem do tempo (antes, no dia e depois do vencimento)", () => {
    const fixedBill = {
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
    };

    // Antes do vencimento (14/12): fechada aguardando pagamento
    const before = resolveCreditCardBillStatus({
      ...fixedBill,
      today: new Date("2026-12-14T00:00:00Z"),
    });
    expect(before.status).toBe("closed_awaiting_payment");
    expect(before.remainingAmount).toBe("579.52");

    // No dia do vencimento (16/12): ainda fechada aguardando pagamento
    const onDue = resolveCreditCardBillStatus({
      ...fixedBill,
      today: new Date("2026-12-16T00:00:00Z"),
    });
    expect(onDue.status).toBe("closed_awaiting_payment");
    expect(onDue.remainingAmount).toBe("579.52");

    // Depois do vencimento (18/12) sem corroboração real: indeterminada, NUNCA "paid"!
    const after = resolveCreditCardBillStatus({
      ...fixedBill,
      today: new Date("2026-12-18T00:00:00Z"),
    });
    expect(after.status).toBe("indeterminate");
    expect(after.status).not.toBe("paid");
  });

  it("aceita pagamento vindo de outra instituição, deduplica com ledgerEvidence e trata pagamento parcial após vencimento", () => {
    // Pago por outro banco (sem débito em conta conectada, mas paymentDate > closeDate)
    const paidExternal = resolveCreditCardBillStatus({
      dueDate: new Date("2026-12-16T00:00:00Z"),
      closeDate: new Date("2026-12-09T00:00:00Z"),
      totalAmount: "579.52",
      minimumPayment: "86.92",
      currency: "BRL",
      payments: [
        {
          paymentDate: new Date("2026-12-15T00:00:00Z"),
          amount: "579.52",
          currency: "BRL",
          valueType: "FULL_PAYMENT",
        },
      ],
      today: new Date("2026-12-16T00:00:00Z"),
    });
    expect(paidExternal.status).toBe("paid");
    expect(paidExternal.remainingAmount).toBe("0.00");

    // Deduplicação: pagamento reportado pelo emissor + mesmo pagamento no extrato bancário não soma 2x
    const dedup = resolveCreditCardBillStatus({
      dueDate: new Date("2026-12-16T00:00:00Z"),
      closeDate: new Date("2026-12-09T00:00:00Z"),
      totalAmount: "600.00",
      minimumPayment: "90.00",
      currency: "BRL",
      payments: [
        {
          paymentDate: new Date("2026-12-12T00:00:00Z"),
          amount: "300.00",
          currency: "BRL",
          valueType: "OTHER_PAYMENT",
        },
      ],
      ledgerEvidence: { confirmedLedgerPaymentAmount: "300.00" },
      today: new Date("2026-12-14T00:00:00Z"),
    });
    expect(dedup.status).toBe("partially_paid");
    expect(dedup.paidAmount).toBe("300.00");
    expect(dedup.remainingAmount).toBe("300.00");

    // Pagamento parcial após vencimento mantém parcialmente paga com alerta negativo
    const partialOverdue = resolveCreditCardBillStatus({
      dueDate: new Date("2026-12-16T00:00:00Z"),
      closeDate: new Date("2026-12-09T00:00:00Z"),
      totalAmount: "600.00",
      minimumPayment: "90.00",
      currency: "BRL",
      payments: [
        {
          paymentDate: new Date("2026-12-12T00:00:00Z"),
          amount: "200.00",
          currency: "BRL",
          valueType: "OTHER_PAYMENT",
        },
      ],
      today: new Date("2026-12-18T00:00:00Z"),
    });
    expect(partialOverdue.status).toBe("partially_paid");
    expect(partialOverdue.tone).toBe("negative");
    expect(partialOverdue.remainingAmount).toBe("400.00");
  });

  it("resolve identidades institucionais oficiais via Pluggy CDN (Itaú 201 e Nubank 212) e fallback limpo", () => {
    expect(resolveInstitutionBrand("Itaú Unibanco")?.label).toBe("Itaú");
    expect(resolveInstitutionBrand("Nubank")?.label).toBe("Nubank");
    expect(resolveInstitutionBrand("Nu Pagamentos S.A.")?.label).toBe("Nubank");
    expect(resolveInstitutionBrand("Banco Desconhecido XYZ")).toBeNull();

    expect(
      officialPluggyLogoUrl(resolveInstitutionBrand("Itaú Unibanco")),
    ).toBe("https://cdn.pluggy.ai/assets/connector-icons/201.svg");
    expect(officialPluggyLogoUrl(resolveInstitutionBrand("Nubank"))).toBe(
      "https://cdn.pluggy.ai/assets/connector-icons/212.svg",
    );
    expect(
      officialPluggyLogoUrl(resolveInstitutionBrand("Banco Desconhecido XYZ")),
    ).toBeNull();
  });
});
