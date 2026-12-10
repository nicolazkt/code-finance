import { expect, it } from "vitest";
import {
  creditUsage,
  currentBrazilianMonth,
  money,
  transferPair,
} from "@/domain/finance/presentation.mts";
import { parseTransactionFilters } from "@/validation/financial-workspace.mts";

it("formata nulos, zero, saldos negativos e moedas com precisão decimal", () => {
  const clean = (value: string) => value.replace(/\s/g, " ");
  expect(money(null, "BRL")).toBe("Indisponível");
  expect(clean(money("0", "BRL"))).toBe("R$ 0,00");
  expect(clean(money("-289.30", "BRL"))).toBe("-R$ 289,30");
  expect(clean(money("9999999999999999.42", "USD"))).toBe(
    "USD 9.999.999.999.999.999,42",
  );
  expect(money("1", null)).toContain("moeda não informada");
});

it("usa o calendário civil de São Paulo e valida os filtros", () => {
  expect(currentBrazilianMonth(new Date("2026-12-01T01:00:00Z"))).toEqual({
    from: "2026-11-01",
    to: "2026-11-30",
  });
  expect(
    parseTransactionFilters({ from: "2026-12-30", to: "2026-12-01" }).success,
  ).toBe(false);
  expect(parseTransactionFilters({ account: "not-an-id" }).success).toBe(false);
  expect(parseTransactionFilters({ q: ["a", "b"] }).success).toBe(false);
});

it("calcula utilização apenas quando os limites são coerentes", () => {
  expect(creditUsage("1000", "750", "BRL")).toEqual({
    used: "250",
    percent: "25,0",
  });
  expect(creditUsage("1000", null, "BRL")).toBeNull();
  expect(creditUsage("1000", "1100", "BRL")).toBeNull();
  expect(creditUsage("0", "0", "BRL")).toBeNull();
  expect(creditUsage("1000", "750", null)).toBeNull();
});

it("requer moeda, duas contas e sinais compatíveis para sugerir uma transferência", () => {
  const left = {
    id: "left",
    accountId: "first",
    account: { type: "BANK" },
    currency: "BRL",
    amount: "-0.10",
    movementDate: new Date("2026-12-01"),
    classification: "UNCLASSIFIED" as const,
    operationType: null,
  };
  const right = { ...left, id: "right", accountId: "second", amount: "0.10" };
  expect(transferPair(right, left)).toEqual({ from: left.id, to: right.id });
  expect(transferPair(left, { ...right, currency: "USD" })).toBeNull();
  expect(
    transferPair(left, { ...right, accountId: left.accountId }),
  ).toBeNull();
  expect(transferPair(left, { ...right, amount: "-0.10" })).toBeNull();
  expect(
    transferPair(left, { ...right, operationType: "PAGAMENTO_FATURA" }),
  ).toBeNull();
});
