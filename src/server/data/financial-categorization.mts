import type { z } from "zod";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import { isPossibleBillPayment } from "../../domain/finance/categorization.mts";
import { addDays } from "../../domain/finance/values.mts";
import type { categoryRuleInput } from "../../validation/financial-workspace.mts";

export function listCategoryRules(
  db: Prisma.TransactionClient,
  userId: string,
  activeOnly = false,
) {
  return db.categorizationRule.findMany({
    where: { userId, ...(activeOnly && { enabled: true }) },
    orderBy: [{ priority: "asc" }, { name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      categoryId: true,
      category: { select: { name: true } },
      priority: true,
      enabled: true,
      operationType: true,
      originalCategory: true,
      merchantName: true,
      description: true,
    },
  });
}

export async function saveCategoryRule(
  db: PrismaClient,
  userId: string,
  { id, ...rule }: z.infer<typeof categoryRuleInput>,
) {
  return db.$transaction(async (tx) => {
    const category = await tx.category.findUnique({
      where: { userId_id: { userId, id: rule.categoryId } },
      select: { id: true },
    });
    if (!category) return false;
    if (id) {
      const result = await tx.categorizationRule.updateMany({
        where: { userId, id },
        data: rule,
      });
      return result.count === 1;
    }
    await tx.categorizationRule.create({
      data: { userId, ...rule },
      select: { id: true },
    });
    return true;
  });
}

export async function findBillPaymentEvidence(
  db: PrismaClient,
  userId: string,
  row: Parameters<typeof isPossibleBillPayment>[0] & { movementDate: Date },
) {
  if (!isPossibleBillPayment(row)) return null;
  const matches = await db.billPayment.findMany({
    where: {
      userId,
      currency: row.currency,
      amount: row.amount.replace(/^-/, ""),
      paymentDate: {
        gte: addDays(row.movementDate, -3),
        lte: addDays(row.movementDate, 3),
      },
    },
    take: 2,
    select: {
      paymentDate: true,
      bill: { select: { id: true, accountId: true } },
    },
  });
  return {
    single: matches.length === 1 ? matches[0] : null,
    ambiguous: matches.length > 1,
  };
}
