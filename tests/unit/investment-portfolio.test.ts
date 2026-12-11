import { expect, it } from "vitest";
import { investmentPortfolio } from "@/domain/finance/investments.mts";

const catalog = { availability: "AVAILABLE", catalogToken: "current" };
const position = {
  availability: "AVAILABLE",
  catalogToken: "current",
  status: "ACTIVE",
  type: "FIXED_INCOME",
  institution: "Instituição sintética",
  positionDate: new Date("2025-02-15T00:00:00Z"),
  currency: "BRL",
  balance: "0.10",
  catalog,
};

it("soma só os saldos líquidos disponíveis em BRL e preserva precisão e datas", () => {
  const summary = investmentPortfolio([
    position,
    {
      ...position,
      balance: "0.20",
      type: "EQUITY",
      positionDate: new Date("2025-02-20T00:00:00Z"),
    },
    { ...position, currency: "USD", balance: "500" },
    { ...position, currency: null, balance: "10" },
    { ...position, balance: null },
    { ...position, catalogToken: "old", balance: "123" },
    { ...position, status: "PENDING", balance: "333" },
    { ...position, status: "TOTAL_WITHDRAWAL", balance: "222" },
    {
      ...position,
      catalog: { ...catalog, availability: "ERROR" },
      balance: "444",
    },
  ]);
  expect(summary.total).toBe("0.3");
  expect(summary.included).toBe(2);
  expect(summary.dateFrom).toEqual(position.positionDate);
  expect(summary.dateTo).toEqual(new Date("2025-02-20T00:00:00Z"));
  expect(summary.byInstitution).toEqual([
    { name: position.institution, total: "0.3" },
  ]);
  expect(summary.byClass).toEqual([
    { name: "Renda variável", total: "0.2" },
    { name: "Renda fixa", total: "0.1" },
  ]);
});

it("preserva o zero informado e distingue um conjunto sem saldo elegível", () => {
  expect(investmentPortfolio([{ ...position, balance: "0" }]).total).toBe("0");
  expect(
    investmentPortfolio([{ ...position, balance: null }]).total,
  ).toBeNull();
  expect(investmentPortfolio([]).total).toBeNull();
});
