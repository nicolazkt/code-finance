import type { z } from "zod";

import type { Prisma } from "../../generated/prisma/client.mts";
import { classifyTransaction } from "../../domain/finance/classification.mts";
import { selectCategoryRule } from "../../domain/finance/categorization.mts";
import {
  civilDate,
  decimal,
  forecastPeriod,
  instant,
  investmentPrincipal,
  movementDate,
} from "../../domain/finance/values.mts";
import type {
  accountSchema,
  billSchema,
  investmentSchema,
  investmentTransactionSchema,
  Transaction,
} from "../integrations/pluggy/schemas.mts";
import { listCategoryRules } from "./financial-categorization.mts";

type Tx = Prisma.TransactionClient;
export type ConnectionOwner = { userId: string; connectionId: string };
export type OwnedAccount = {
  id: string;
  userId: string;
  externalId: string;
  type: string;
  currency: string | null;
};
export type OwnedInvestment = {
  id: string;
  userId: string;
  externalId: string;
  type: string;
  currency: string | null;
};

const storedDecimal = (
  value: Parameters<typeof decimal>[0],
  kind?: Parameters<typeof decimal>[1],
) => decimal(value, kind)?.toFixed() ?? null;
const currency = (value: string | null | undefined) =>
  value?.match(/^[A-Z]{3}$/)?.[0] ?? null;
const installment = (value: number | null | undefined) => {
  if (value == null) return null;
  if (!Number.isInteger(value) || value < 0 || value > 2147483647)
    throw new Error("invalid-installment");
  return value;
};

export async function storeAccounts(
  tx: Tx,
  scope: ConnectionOwner,
  rows: z.infer<typeof accountSchema>[],
  observedOn: Date,
  catalogToken: string,
) {
  for (const row of rows) {
    const key = { ...scope, externalId: row.id };
    const data = {
      catalogToken,
      type: row.type,
      subtype: row.subtype ?? null,
      name: row.name ?? null,
      currency: currency(row.currencyCode),
      balance: storedDecimal(row.balance),
      creditLimit: storedDecimal(row.creditData?.creditLimit),
      availableCreditLimit: storedDecimal(row.creditData?.availableCreditLimit),
      automaticallyInvestedBalance: storedDecimal(
        row.bankData?.automaticallyInvestedBalance,
      ),
      overdraftContractedLimit: storedDecimal(
        row.bankData?.overdraftContractedLimit,
      ),
      overdraftUsedLimit: storedDecimal(row.bankData?.overdraftUsedLimit),
      unarrangedOverdraftAmount: storedDecimal(
        row.bankData?.unarrangedOverdraftAmount,
      ),
      cycleDueDate: civilDate(row.creditData?.balanceDueDate),
      cycleCloseDate: civilDate(row.creditData?.balanceCloseDate),
      availability:
        row.balance == null ? ("UNKNOWN" as const) : ("AVAILABLE" as const),
    };
    const account = await tx.account.upsert({
      where: { userId_connectionId_externalId: key },
      create: { ...key, ...data },
      update: data,
      select: { id: true },
    });
    if (data.balance !== null) {
      const snapshotKey = {
        userId: scope.userId,
        accountId: account.id,
        observedOn,
      };
      const snapshot = {
        balance: data.balance,
        automaticallyInvestedBalance: data.automaticallyInvestedBalance,
        currency: data.currency,
      };
      await tx.balanceSnapshot.upsert({
        where: { userId_accountId_observedOn: snapshotKey },
        create: { ...snapshotKey, ...snapshot },
        update: snapshot,
      });
    }
  }
}

export async function storeBills(
  tx: Tx,
  account: OwnedAccount,
  rows: z.infer<typeof billSchema>[],
) {
  for (const row of rows) {
    const key = {
      userId: account.userId,
      accountId: account.id,
      externalId: row.id,
    };
    const data = {
      dueDate: civilDate(row.dueDate),
      closeDate: civilDate(row.billClosingDate),
      currency: currency(row.totalAmountCurrencyCode),
      totalAmount: storedDecimal(row.totalAmount),
      minimumPayment: storedDecimal(row.minimumPaymentAmount),
      allowsInstallments: row.allowsInstallments ?? null,
    };
    const bill = await tx.creditCardBill.upsert({
      where: { userId_accountId_externalId: key },
      create: { ...key, ...data },
      update: data,
      select: { id: true },
    });
    for (const payment of row.payments ?? []) {
      const paymentKey = {
        userId: account.userId,
        billId: bill.id,
        externalId: payment.id,
      };
      const paymentData = {
        paymentDate: civilDate(payment.paymentDate),
        amount: storedDecimal(payment.amount),
        currency: currency(payment.currencyCode),
        valueType: payment.valueType ?? null,
        paymentMode: payment.paymentMode ?? null,
      };
      await tx.billPayment.upsert({
        where: { userId_billId_externalId: paymentKey },
        create: { ...paymentKey, ...paymentData },
        update: paymentData,
      });
    }
    await tx.transaction.updateMany({
      where: {
        userId: account.userId,
        accountId: account.id,
        billExternalId: row.id,
        billId: null,
      },
      data: { billId: bill.id },
    });
  }
}

export async function storeTransactions(
  tx: Tx,
  account: OwnedAccount,
  rows: Transaction[],
) {
  const references = [
    ...new Set(
      rows
        .map((row) => row.creditCardMetadata?.billId)
        .filter((id): id is string => !!id),
    ),
  ];
  const bills = references.length
    ? await tx.creditCardBill.findMany({
        where: {
          userId: account.userId,
          accountId: account.id,
          externalId: { in: references },
        },
        select: { id: true, externalId: true },
      })
    : [];
  const byReference = new Map(bills.map((bill) => [bill.externalId, bill.id]));
  const rules = rows.length
    ? await listCategoryRules(tx, account.userId, true)
    : [];

  for (const row of rows) {
    if (row.accountId && row.accountId !== account.externalId)
      throw new Error("unexpected-account");
    const key = {
      userId: account.userId,
      accountId: account.id,
      externalId: row.id,
    };
    const card = row.creditCardMetadata;
    const billExternalId = card?.billId;
    const data = {
      movementDate: movementDate(row.date),
      movementAt: instant(row.date),
      amount: decimal(row.amount)!.toFixed(),
      currency: currency(row.currencyCode),
      amountInAccountCurrency: storedDecimal(row.amountInAccountCurrency),
      balance: storedDecimal(row.balance),
      originalType: row.type ?? null,
      status: row.status ?? null,
      description: row.description ?? null,
      ...(row.merchant !== undefined && {
        merchantName: row.merchant?.name ?? null,
      }),
      originalCategory: row.category ?? null,
      originalCategoryId: row.categoryId ?? null,
      operationType: row.operationType ?? null,
      paymentMethod: row.paymentData?.paymentMethod ?? null,
      paymentReference: row.paymentData?.referenceNumber ?? null,
      providerId: row.providerId ?? null,
      providerCode: row.providerCode ?? null,
      providerCreatedAt: instant(row.createdAt),
      providerUpdatedAt: instant(row.updatedAt),
      installmentNumber: installment(card?.installmentNumber),
      totalInstallments: installment(card?.totalInstallments),
      installmentTotalAmount: storedDecimal(card?.totalAmount),
      billForecastDate: forecastPeriod(card?.billForecastDate),
      billPostDate: civilDate(card?.billPostDate),
      purchaseAt: instant(card?.purchaseDate),
      ...(billExternalId !== undefined && {
        billExternalId,
        billId: billExternalId
          ? (byReference.get(billExternalId) ?? null)
          : null,
      }),
    };
    const classification = classifyTransaction(row, account.type);
    const decision = {
      classification,
      classificationOrigin:
        classification === "UNCLASSIFIED"
          ? ("NONE" as const)
          : ("AUTOMATIC" as const),
      reviewState:
        classification === "UNCLASSIFIED"
          ? ("PENDING" as const)
          : ("CLASSIFIED" as const),
    };
    const imported = await tx.transaction.upsert({
      where: { userId_accountId_externalId: key },
      create: { ...key, ...data, ...decision },
      update: data,
      select: {
        id: true,
        classificationOrigin: true,
        classification: true,
        reviewState: true,
        originalCategory: true,
        merchantName: true,
        description: true,
        operationType: true,
        categoryOrigin: true,
        effectiveCategoryId: true,
      },
    });
    if (
      imported.categoryOrigin === "NONE" ||
      imported.categoryOrigin === "RULE"
    ) {
      const effectiveCategoryId =
        selectCategoryRule(imported, rules)?.categoryId ?? null;
      const categoryOrigin = effectiveCategoryId ? "RULE" : "NONE";
      if (
        imported.effectiveCategoryId !== effectiveCategoryId ||
        imported.categoryOrigin !== categoryOrigin
      ) {
        await tx.transaction.updateMany({
          where: {
            userId: account.userId,
            id: imported.id,
            categoryOrigin: { in: ["NONE", "RULE"] },
          },
          data: { effectiveCategoryId, categoryOrigin },
        });
      }
    }
    if (
      imported.classificationOrigin !== "MANUAL" &&
      imported.reviewState !== "REVIEWED" &&
      (imported.classification !== decision.classification ||
        imported.reviewState !== decision.reviewState)
    ) {
      await tx.transaction.updateMany({
        where: {
          userId: account.userId,
          id: imported.id,
          classificationOrigin: { not: "MANUAL" },
          reviewState: { not: "REVIEWED" },
        },
        data: decision,
      });
    }
  }
}

export async function storeInvestments(
  tx: Tx,
  scope: ConnectionOwner,
  rows: z.infer<typeof investmentSchema>[],
  observedOn: Date,
  catalogToken: string,
) {
  for (const row of rows) {
    const key = { ...scope, externalId: row.id };
    const data = {
      catalogToken,
      type: row.type,
      subtype: row.subtype ?? null,
      name: row.name ?? null,
      issuer: row.issuer ?? row.institution?.name ?? null,
      currency: currency(row.currencyCode),
      status: row.status ?? null,
      amountOriginal:
        investmentPrincipal(row.amountOriginal)?.toFixed() ?? null,
      amount: storedDecimal(row.amount),
      balance: storedDecimal(row.balance),
      amountWithdrawal: storedDecimal(row.amountWithdrawal),
      amountProfit: storedDecimal(row.amountProfit),
      quantity: storedDecimal(row.quantity, "quantity"),
      unitPrice: storedDecimal(row.value, "quantity"),
      contractedRate: storedDecimal(row.rate, "rate"),
      fixedAnnualRate: storedDecimal(row.fixedAnnualRate, "rate"),
      observedAnnualRate: storedDecimal(row.annualRate, "rate"),
      observedMonthlyRate: storedDecimal(row.lastMonthRate, "rate"),
      observedTwelveMonthRate: storedDecimal(row.lastTwelveMonthsRate, "rate"),
      indexer: row.rateType ?? null,
      positionDate: civilDate(row.date),
      purchaseDate: civilDate(row.purchaseDate),
      issueDate: civilDate(row.issueDate),
      dueDate: civilDate(row.dueDate),
      availability:
        row.balance == null && row.amount == null && row.quantity == null
          ? ("UNKNOWN" as const)
          : ("AVAILABLE" as const),
    };
    const investment = await tx.investment.upsert({
      where: { userId_connectionId_externalId: key },
      create: { ...key, ...data },
      update: data,
      select: { id: true },
    });
    if (data.availability === "AVAILABLE") {
      const snapshotKey = {
        userId: scope.userId,
        investmentId: investment.id,
        observedOn,
      };
      const snapshot = {
        balance: data.balance,
        amount: data.amount,
        amountWithdrawal: data.amountWithdrawal,
        quantity: data.quantity,
        unitPrice: data.unitPrice,
        currency: data.currency,
        positionDate: data.positionDate,
      };
      await tx.investmentSnapshot.upsert({
        where: { userId_investmentId_observedOn: snapshotKey },
        create: { ...snapshotKey, ...snapshot },
        update: snapshot,
      });
    }
  }
}

export async function storeInvestmentMovements(
  tx: Tx,
  investment: OwnedInvestment,
  rows: z.infer<typeof investmentTransactionSchema>[],
) {
  for (const row of rows) {
    const key = {
      userId: investment.userId,
      investmentId: investment.id,
      externalId: row.id,
    };
    const data = {
      movementDate: movementDate(row.date),
      movementAt: instant(row.date),
      tradeDate: civilDate(row.tradeDate),
      originalType: row.type,
      movementType: row.movementType ?? null,
      amount: storedDecimal(row.amount),
      netAmount: storedDecimal(row.netAmount),
      quantity: storedDecimal(row.quantity, "quantity"),
      unitPrice: storedDecimal(row.value, "quantity"),
      agreedRate: storedDecimal(row.agreedRate, "rate"),
      indexerPercentage: storedDecimal(row.indexerPercentage, "rate"),
      currency: investment.currency,
    };
    let classification:
      "UNCLASSIFIED" | "INVESTMENT_APPLICATION" | "INVESTMENT_REDEMPTION" =
      "UNCLASSIFIED";
    if (investment.type === "FIXED_INCOME") {
      if (row.type === "BUY" && row.movementType === "CREDIT")
        classification = "INVESTMENT_APPLICATION";
      if (row.type === "SELL" && row.movementType === "DEBIT")
        classification = "INVESTMENT_REDEMPTION";
    }
    await tx.investmentTransaction.upsert({
      where: { userId_investmentId_externalId: key },
      create: {
        ...key,
        ...data,
        classification,
        reviewState:
          classification === "UNCLASSIFIED" ? "PENDING" : "CLASSIFIED",
      },
      update: data,
    });
  }
}
