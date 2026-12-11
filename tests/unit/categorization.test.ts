import { describe, expect, it } from "vitest";
import {
  isPossibleBillPayment,
  matchesTransferReference,
  selectCategoryRule,
  selectClassificationRule,
} from "@/domain/finance/categorization.mts";

const rule = {
  name: "Padaria",
  categoryId: "food",
  classification: null,
  priority: 10,
  enabled: true,
  operationType: null,
  originalCategory: null,
  description: null,
  merchantName: "Padaria União",
};

describe("regras de categoria", () => {
  it("combina todos os critérios preenchidos por igualdade normalizada", () => {
    const rules = [{ ...rule, originalCategory: "Alimentação" }];
    expect(
      selectCategoryRule(
        { merchantName: " PADARIA  UNIAO ", originalCategory: "alimentação" },
        rules,
      ),
    ).toMatchObject({ categoryId: "food" });
    expect(
      selectCategoryRule({ merchantName: rule.merchantName }, rules),
    ).toBeNull();
    expect(
      selectCategoryRule({ merchantName: "Padaria União Centro" }, [rule]),
    ).toBeNull();
  });

  it("ignora regras desativadas ou vazias e deixa empates conflitantes sem categoria", () => {
    const evidence = { merchantName: rule.merchantName };
    expect(
      selectCategoryRule(evidence, [
        { ...rule, categoryId: "disabled", priority: 1, enabled: false },
        { ...rule, categoryId: "blank", priority: 1, merchantName: " " },
        { ...rule, categoryId: "lower", priority: 11 },
        rule,
      ]),
    ).toMatchObject({ categoryId: "food" });
    expect(
      selectCategoryRule(evidence, [rule, { ...rule, categoryId: "other" }]),
    ).toBeNull();
  });
});

it("resolve alvos e empates por dimensão e aplica critérios estruturados", () => {
  const evidence = {
    merchantName: rule.merchantName,
    accountType: "BANK",
    amountSign: "NEGATIVE",
  };
  const expense = {
    ...rule,
    categoryId: null,
    classification: "EXPENSE" as const,
    accountType: "BANK",
    amountSign: "NEGATIVE",
  };
  const conflict = { ...expense, classification: "ADJUSTMENT" as const };
  expect(selectCategoryRule(evidence, [expense, rule])?.categoryId).toBe(
    "food",
  );
  expect(
    selectClassificationRule(evidence, [expense, rule])?.classification,
  ).toBe("EXPENSE");
  expect(selectClassificationRule(evidence, [expense, conflict])).toBeNull();
  expect(
    selectClassificationRule({ ...evidence, accountType: "CREDIT" }, [expense]),
  ).toBeNull();
});

const bankDebit = {
  accountType: "BANK",
  originalType: "DEBIT",
  classification: "UNCLASSIFIED",
  amount: "-125.40",
  currency: "BRL",
  description: "PAGAMENTO DA FATURA do cartão",
};

it("reconhece um sinal textual de fatura em saídas bancárias pendentes ou classificadas como pagamento", () => {
  expect(isPossibleBillPayment(bankDebit)).toBe(true);
  expect(
    isPossibleBillPayment({ ...bankDebit, classification: "BILL_PAYMENT" }),
  ).toBe(true);
  expect(isPossibleBillPayment({ ...bankDebit, amount: "125.40" })).toBe(false);
  expect(isPossibleBillPayment({ ...bankDebit, currency: null })).toBe(false);
  expect(
    isPossibleBillPayment({ ...bankDebit, description: "Compra com cartão" }),
  ).toBe(false);
  expect(
    isPossibleBillPayment({ ...bankDebit, classification: "EXPENSE" }),
  ).toBe(false);
});

it("usa uma referência de pagamento somente no escopo da mesma conexão", () => {
  const side = { connectionId: "synthetic", paymentReference: "transfer-001" };
  expect(matchesTransferReference(side, side)).toBe(true);
  expect(
    matchesTransferReference(side, { ...side, connectionId: "other" }),
  ).toBe(false);
  expect(
    matchesTransferReference(
      { ...side, paymentReference: "" },
      { ...side, paymentReference: "" },
    ),
  ).toBe(false);
});
