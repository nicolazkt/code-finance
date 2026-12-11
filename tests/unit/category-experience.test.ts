import { expect, it } from "vitest";
import {
  categoryAnalysis,
  categoryAnalysisPeriod,
} from "@/domain/finance/category-analysis.mts";
import {
  automaticCategorySuggestion,
  categoryCatalog,
  reviewedCategoryPatterns,
} from "@/domain/finance/category-catalog.mts";
import {
  commonCategoryRuleSeed,
  selectCategoryRule,
} from "@/domain/finance/categorization.mts";
import { classifyTransaction } from "@/domain/finance/classification.mts";
import type { FinancialRecordWithOriginal } from "@/domain/finance/cash-flow.mts";

const catalog = new Map(categoryCatalog.map(({ key }) => [key, key]));
const emptyHistory = new Map<string, string>();
const purchase = {
  classification: "EXPENSE",
  operationType: null,
  category: null,
  merchantName: null,
  description: null,
};

it("mapeia taxonomia documentada, dá precedência a operações explícitas e mantém PIX ambíguo", () => {
  expect(
    automaticCategorySuggestion(
      { ...purchase, category: "Supermercados" },
      catalog,
      emptyHistory,
    ),
  ).toEqual({ id: "groceries", reason: "PROVIDER_CATEGORY" });
  expect(
    automaticCategorySuggestion(
      { ...purchase, category: "Transportation", description: "UBER*TRIP" },
      catalog,
      emptyHistory,
    ),
  ).toEqual({ id: "ride", reason: "MERCHANT" });
  expect(
    automaticCategorySuggestion(
      {
        ...purchase,
        classification: "INCOME",
        operationType: "RENDIMENTO_APLIC_FINANCEIRA",
      },
      catalog,
      emptyHistory,
    ),
  ).toEqual({ id: "investment-income", reason: "EXPLICIT_OPERATION" });
  const record = {
    amount: "-21.25",
    type: "DEBIT",
    category: "Transfer - PIX",
    operationType: "PIX",
    description: "PIX enviado",
  };
  expect(classifyTransaction(record, "BANK")).toBe("UNCLASSIFIED");
  expect(
    automaticCategorySuggestion(
      {
        ...purchase,
        ...record,
        classification: "UNCLASSIFIED",
        merchantName: "Netflix",
      },
      catalog,
      emptyHistory,
    ),
  ).toEqual({ reason: "AMBIGUOUS" });
  expect(
    automaticCategorySuggestion(
      { ...purchase, classification: "BILL_PAYMENT", category: "Shopping" },
      catalog,
      emptyHistory,
    ),
  ).toEqual({ reason: null });
});

it("agrupa variações controladas de estabelecimento e exclui padrões revisados conflitantes", () => {
  const first = { merchantName: "Café Exemplo Loja 01", categoryId: "manual" };
  const second = {
    merchantName: "Café Exemplo Filial 02",
    categoryId: "manual",
  };
  const reviewed = [first, second].map((row) => ({ ...purchase, ...row }));
  expect(
    automaticCategorySuggestion(
      { ...purchase, merchantName: "CAFE EXEMPLO TERMINAL 03" },
      catalog,
      reviewedCategoryPatterns(reviewed),
    ),
  ).toEqual({ id: "manual", reason: "REVIEWED_PATTERN" });
  expect(
    automaticCategorySuggestion(
      { ...purchase, merchantName: "CAFE EXEMPLO" },
      catalog,
      reviewedCategoryPatterns([
        ...reviewed,
        { ...reviewed[0], categoryId: null },
      ]),
    ),
  ).toEqual({ reason: "AMBIGUOUS" });
  const seed = commonCategoryRuleSeed([first, second]);
  expect(seed).toEqual({ merchantName: first.merchantName });
  expect(
    selectCategoryRule(second, [
      { ...seed, enabled: true, priority: 100, categoryId: "food" },
    ])?.categoryId,
  ).toBe("food");
  expect(
    commonCategoryRuleSeed([first, { merchantName: "Outro café" }]),
  ).toBeNull();
});

it("soma subcategorias, respeita moedas e reduz a despesa original por estorno confirmado", () => {
  const row: FinancialRecordWithOriginal = {
    id: "purchase",
    accountId: "bank",
    accountType: "BANK",
    amount: "-90",
    currency: "BRL",
    status: "POSTED",
    classification: "EXPENSE",
    category: "Mercado",
    categoryId: "groceries",
    merchantName: "Mercado Exemplo",
    movementDate: new Date("2026-12-01"),
    transfer: false,
    operationType: null,
    original: null,
  };
  const period = categoryAnalysisPeriod({
    inicio: "2026-12-01",
    fim: "2026-12-11",
  });
  expect(period?.priorTo.toISOString().slice(0, 10)).toBe("2026-11-11");
  expect(
    categoryAnalysisPeriod({ inicio: "2024-01-01", fim: "2026-12-11" }),
  ).toBeNull();
  const result = categoryAnalysis(
    [
      row,
      { ...row, id: "foreign", currency: "USD" },
      { ...row, id: "pending", status: "PENDING" },
      {
        ...row,
        id: "prior",
        amount: "-40",
        movementDate: new Date("2026-11-07"),
      },
      {
        ...row,
        id: "refund",
        classification: "REVERSAL",
        amount: "10",
        categoryId: null,
        original: row,
      },
      { ...row, id: "other", categoryId: null, amount: "-20" },
    ],
    [
      { id: "food", name: "Alimentação", parentId: null },
      { id: "groceries", name: "Mercado", parentId: "food" },
    ],
    period!,
  );
  expect(result.get("food")).toMatchObject({
    totals: [null, "80"],
    previous: [null, "40"],
    shares: [null, "80.0"],
    change: [null, "100.0"],
    merchants: [{ name: "Mercado Exemplo", value: "80" }],
  });
  expect(result.get("groceries")?.history.at(-1)?.values).toEqual([null, "80"]);
});
