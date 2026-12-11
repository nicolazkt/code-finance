import { expect, it } from "vitest";
import {
  dashboardRange,
  partialBrl,
  summarizeDashboardFlow,
  type DashboardRecord,
} from "@/domain/finance/dashboard.mts";
import { movementDate } from "@/domain/finance/values.mts";

const range = dashboardRange("month", new Date("2026-04-08T15:00:00Z"));
const sample: DashboardRecord = {
  id: "synthetic-card-charge",
  accountId: "synthetic-card",
  accountType: "CREDIT",
  amount: "0.3",
  currency: "BRL",
  status: "POSTED",
  classification: "EXPENSE",
  category: "Categoria sintética",
  movementDate: movementDate("2026-04-05"),
  transfer: false,
  operationType: null,
  original: null,
};

it("fecha o período pela data civil de São Paulo", () => {
  const previous = dashboardRange("quarter", new Date("2026-04-01T02:30:00Z"));
  expect(previous.from).toEqual(movementDate("2026-01-01"));
  expect(previous.to).toEqual(movementDate("2026-03-31"));
  expect(previous.months).toHaveLength(6);
});

it("aplica estornos confirmados sem duplicar um pagamento, transferência ou resgate", () => {
  const reversal = {
    ...sample,
    id: "refund",
    amount: "-0.1",
    classification: "REVERSAL",
    original: sample,
  };
  const result = summarizeDashboardFlow(
    [
      sample,
      reversal,
      { ...reversal, id: "unlinked", original: null },
      {
        ...reversal,
        id: "excess",
        amount: "-0.25",
        movementDate: movementDate("2026-04-06"),
      },
      { ...sample, id: "internal", transfer: true },
      { ...sample, id: "pending", status: "PENDING" },
      { ...sample, id: "bill", operationType: "PAGAMENTO_FATURA" },
      {
        ...sample,
        id: "redemption",
        operationType: "RESGATE_APLIC_FINANCEIRA",
        accountType: "BANK",
        classification: "INCOME",
      },
      {
        ...sample,
        id: "income",
        accountType: "BANK",
        amount: "12.34567891",
        classification: "INCOME",
      },
    ],
    range,
  );
  expect(result.period).toEqual({
    income: "12.34567891",
    expense: "0.2",
    result: "12.14567891",
  });
  expect(result.unresolvedRefunds).toBe(2);
  expect(result.categories).toEqual([
    { name: "Categoria sintética", total: "0.2" },
  ]);
});

it("exibe ausência e moedas não comparáveis sem tratar como zero", () => {
  expect(summarizeDashboardFlow([], range).period).toEqual({
    income: null,
    expense: null,
    result: null,
  });
  expect(
    partialBrl([
      { currency: "USD", amount: "3" },
      { currency: "BRL", amount: null },
    ]),
  ).toEqual({ value: null, known: 0, omitted: 2 });
  expect(partialBrl([{ currency: "BRL", amount: "0" }]).value).toBe("0");
});
