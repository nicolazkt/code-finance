import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import {
  starterCategories,
  transferPair,
} from "../../domain/finance/presentation.mts";
import type { z } from "zod";
import type { reviewInput } from "../../validation/financial-workspace.mts";
import { selectCategoryRule } from "../../domain/finance/categorization.mts";
import { listCategoryRules } from "./financial-categorization.mts";

export function addCategory(db: PrismaClient, userId: string, name: string) {
  return db.category.upsert({
    where: { userId_name: { userId, name } },
    create: { userId, name },
    update: {},
    select: { id: true },
  });
}

export async function addStarterCategories(db: PrismaClient, userId: string) {
  await db.category.createMany({
    data: starterCategories.map((name) => ({ userId, name })),
    skipDuplicates: true,
  });
}

export async function renameCategory(
  db: PrismaClient,
  userId: string,
  id: string,
  name: string,
) {
  return (
    (await db.category.updateMany({ where: { userId, id }, data: { name } }))
      .count === 1
  );
}

async function lockMovements(
  tx: Prisma.TransactionClient,
  userId: string,
  ids: string[],
) {
  // Order row locks across candidates and review edits; the owner predicate precedes the lock.
  await tx.$queryRaw`SELECT "id" FROM "Transaction"
    WHERE "userId" = ${userId}::uuid AND "id" IN (${ids[0]}::uuid, ${ids.at(-1)}::uuid)
    ORDER BY "id" FOR UPDATE`;
}

export function saveReview(
  db: PrismaClient,
  userId: string,
  review: z.infer<typeof reviewInput>,
) {
  return db.$transaction(async (tx) => {
    await lockMovements(tx, userId, [review.id]);
    const row = await tx.transaction.findUnique({
      where: { userId_id: { userId, id: review.id } },
      select: {
        id: true,
        operationType: true,
        originalCategory: true,
        merchantName: true,
        description: true,
      },
    });
    if (!row) return false;
    if (
      row.operationType === "PAGAMENTO_FATURA" &&
      review.classification !== "BILL_PAYMENT"
    )
      return false;
    if (
      review.category &&
      review.category !== "automatic" &&
      !(await tx.category.findUnique({
        where: { userId_id: { userId, id: review.category } },
        select: { id: true },
      }))
    )
      return false;
    const automatic = review.category === "automatic";
    const effectiveCategoryId = automatic
      ? (selectCategoryRule(row, await listCategoryRules(tx, userId, true))
          ?.categoryId ?? null)
      : review.category || null;
    await tx.transaction.update({
      where: { userId_id: { userId, id: review.id } },
      data: {
        effectiveCategoryId,
        categoryOrigin: automatic
          ? effectiveCategoryId
            ? "RULE"
            : "NONE"
          : "MANUAL",
        classification: review.classification,
        classificationOrigin: "MANUAL",
        reviewState: review.review,
      },
      select: { id: true },
    });
    return true;
  });
}

export function linkTransfer(
  db: PrismaClient,
  userId: string,
  id: string,
  candidateId: string,
) {
  if (id === candidateId) return Promise.resolve(false);
  return db.$transaction(async (tx) => {
    await lockMovements(tx, userId, [id, candidateId]);
    const rows = await tx.transaction.findMany({
      where: { userId, id: { in: [id, candidateId] } },
      select: {
        id: true,
        accountId: true,
        amount: true,
        currency: true,
        classification: true,
        movementDate: true,
        operationType: true,
        account: { select: { type: true } },
      },
    });
    if (rows.length !== 2) return false;
    const pair = transferPair(rows[0], rows[1]);
    if (!pair) return false;
    const conflict = await tx.transactionLink.findFirst({
      where: {
        userId,
        OR: [
          { fromTransactionId: { in: [id, candidateId] } },
          { toTransactionId: { in: [id, candidateId] } },
        ],
      },
      select: { id: true },
    });
    if (conflict) return false;
    await tx.transactionLink.create({
      data: {
        userId,
        kind: "TRANSFER",
        fromTransactionId: pair.from,
        toTransactionId: pair.to,
      },
      select: { id: true },
    });
    return true;
  });
}

export async function unlinkTransfer(
  db: PrismaClient,
  userId: string,
  id: string,
  linkId: string,
) {
  return (
    (
      await db.transactionLink.deleteMany({
        where: {
          id: linkId,
          userId,
          kind: "TRANSFER",
          OR: [{ fromTransactionId: id }, { toTransactionId: id }],
        },
      })
    ).count === 1
  );
}
