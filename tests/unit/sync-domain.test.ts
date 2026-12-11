import { expect, it } from "vitest";
import {
  decimal,
  investmentPrincipal,
  movementDate,
  forecastPeriod,
} from "@/domain/finance/values.mts";
import {
  classificationReview,
  classifyTransaction,
  compatibleRuleClassification,
  movementDirection,
} from "@/domain/finance/classification.mts";

it("preserva precisão decimal, sinal e distinção entre ausência e zero", () => {
  expect(decimal("9007199254740991.12345678")?.toFixed()).toBe(
    "9007199254740991.12345678",
  );
  expect(decimal(-125.25)?.toFixed()).toBe("-125.25");
  expect(decimal(0)?.toFixed()).toBe("0");
  expect(decimal(null)).toBeNull();
  expect(decimal(undefined)).toBeNull();
  expect(decimal("0.000000000001", "quantity")?.toFixed()).toBe(
    "0.000000000001",
  );
});

it("normaliza somente o resíduo binário do principal de uma posição", () => {
  expect(investmentPrincipal(1234.5600000000002)?.toFixed()).toBe("1234.56");
  expect(investmentPrincipal("1234.56789123")?.toFixed()).toBe("1234.56789123");
  expect(() => investmentPrincipal("1234.5600000000002")).toThrow(
    "invalid-decimal",
  );
  expect(() => investmentPrincipal(1.123456789)).toThrow("invalid-decimal");
  expect(() => investmentPrincipal(9007199254740992)).toThrow(
    "invalid-decimal",
  );
});

it("rejeita números fora da faixa segura e escala excedente", () => {
  expect(() => decimal(9007199254740992)).toThrow("invalid-decimal");
  expect(() => decimal(0.1 + 0.2)).toThrow("invalid-decimal");
  expect(() => decimal("1.234567891")).toThrow("invalid-decimal");
  expect(() => decimal("10000000000000000")).toThrow("invalid-decimal");
});

it("mantém o dia do fornecedor, o instante e o período mensal separados", () => {
  expect(movementDate("2025-02-28T23:00:00-03:00").toISOString()).toBe(
    "2025-02-28T00:00:00.000Z",
  );
  expect(forecastPeriod("2025-02")).toBe("2025-02");
  expect(forecastPeriod(null)).toBeNull();
  expect(() => forecastPeriod("2025-13")).toThrow("invalid-period");
  expect(() => forecastPeriod("2025-02-01")).toThrow("invalid-period");
});

it("classifica sinais de cartão e banco por tipo e evidência", () => {
  const base = { id: "synthetic", amount: 40, date: "2025-02-08" };
  expect(
    classifyTransaction(
      { ...base, type: "CREDIT", operationType: "FOLHA_PAGAMENTO" },
      "BANK",
    ),
  ).toBe("INCOME");
  expect(
    classifyTransaction(
      { ...base, type: "DEBIT", creditCardMetadata: { installmentNumber: 1 } },
      "CREDIT",
    ),
  ).toBe("EXPENSE");
  expect(
    classifyTransaction(
      {
        ...base,
        amount: -40,
        type: "CREDIT",
        operationType: "PAGAMENTO_FATURA",
      },
      "CREDIT",
    ),
  ).toBe("BILL_PAYMENT");
  expect(classifyTransaction({ ...base, type: "CREDIT" }, "BANK")).toBe(
    "UNCLASSIFIED",
  );
  expect(
    classifyTransaction(
      {
        ...base,
        amount: -40,
        type: "DEBIT",
        operationType: "TRANSFERENCIA_MESMA_INSTITUICAO",
      },
      "BANK",
    ),
  ).toBe("UNCLASSIFIED");
});

it.each([
  [{ category: "Pharmacy", operationType: "PIX" }, "EXPENSE"],
  [
    { category: "Transfer - PIX", merchantName: "Empório Exemplo" },
    "UNCLASSIFIED",
  ],
  [
    {
      category: "Transfer - PIX",
      description: "Pagamento da fatura do cartão",
    },
    "BILL_PAYMENT",
  ],
  [{ category: "Same person transfer - PIX" }, "INTERNAL_TRANSFER"],
  [
    { category: "Investments", description: "Aplicação CDB" },
    "INVESTMENT_APPLICATION",
  ],
  [
    { category: "Shopping", operationType: "RESGATE_APLIC_FINANCEIRA" },
    "UNCLASSIFIED",
  ],
  [
    {
      category: "Shopping",
      merchantName: "Pix exemplo",
      description: "Transferência mesma titularidade",
    },
    "UNCLASSIFIED",
  ],
])(
  "interpreta lançamentos bancários de saída com evidência explícita (%j)",
  (signals, expected) => {
    expect(
      classifyTransaction({ amount: "-40", type: "DEBIT", ...signals }, "BANK"),
    ).toBe(expected);
  },
);

it.each([
  [{ category: "Salary" }, "INCOME"],
  [
    { category: "Transfer - PIX", description: "Estorno PIX enviado" },
    "REVERSAL",
  ],
  [
    { category: "Transfer - PIX", description: "Resgate de CDB" },
    "INVESTMENT_REDEMPTION",
  ],
  [{ category: "Transfer - PIX", description: "Pix recebido" }, "UNCLASSIFIED"],
  [{ category: "Pharmacy" }, "UNCLASSIFIED"],
])(
  "interpreta lançamentos bancários de entrada com evidência explícita (%j)",
  (signals, expected) => {
    expect(
      classifyTransaction({ amount: "40", type: "CREDIT", ...signals }, "BANK"),
    ).toBe(expected);
  },
);

it("usa estabelecimento em compra de cartão compatível com o sinal e mantém crédito de cartão pendente", () => {
  const signals = { amount: "40", type: "DEBIT", merchantName: "Loja Exemplo" };
  expect(classifyTransaction(signals, "CREDIT")).toBe("EXPENSE");
  expect(
    classifyTransaction(
      { ...signals, amount: "-40", type: "CREDIT" },
      "CREDIT",
    ),
  ).toBe("UNCLASSIFIED");
});

it("limita regras personalizadas ao sentido da movimentação e preserva exclusões conhecidas", () => {
  const direction = movementDirection({ amount: "-40", type: "DEBIT" }, "BANK");
  expect(
    compatibleRuleClassification("EXPENSE", "UNCLASSIFIED", direction, "PIX"),
  ).toBe(true);
  expect(
    compatibleRuleClassification("INCOME", "UNCLASSIFIED", direction, "PIX"),
  ).toBe(false);
  expect(
    compatibleRuleClassification(
      "EXPENSE",
      "INVESTMENT_APPLICATION",
      direction,
      "PIX",
    ),
  ).toBe(false);
  expect(
    compatibleRuleClassification(
      "EXPENSE",
      "UNCLASSIFIED",
      direction,
      "PAGAMENTO_FATURA",
    ),
  ).toBe(false);
  expect(classificationReview("INTERNAL_TRANSFER")).toBe("PENDING");
  expect(classificationReview("REVERSAL")).toBe("PENDING");
});
