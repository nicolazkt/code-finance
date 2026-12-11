import { expect, it } from "vitest";
import {
  decimal,
  investmentPrincipal,
  movementDate,
  forecastPeriod,
} from "@/domain/finance/values.mts";
import { classifyTransaction } from "@/domain/finance/classification.mts";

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
