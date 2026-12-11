import type { PrismaClient } from "../../generated/prisma/client.mts";
import { transferPair } from "../../domain/finance/presentation.mts";
import type { z } from "zod";
import type { reviewInput } from "../../validation/financial-workspace.mts";
import {
  automaticMovementDecision,
  hasConfirmedReversal,
  listCategoryRules,
  lockTransactionIds,
  manualMovementSelect,
  permitsManualClassification,
} from "./financial-categorization.mts";
import {
  installCategoryCatalog,
  readCategoryEvidence,
} from "./category-catalog.mts";

export function addCategory(db: PrismaClient, userId: string, name: string) {
  return db.category.upsert({
    where: { userId_name: { userId, name } },
    create: { userId, name },
    update: {},
    select: { id: true },
  });
}

export async function addStarterCategories(db: PrismaClient, userId: string) {
  await db.$transaction((tx) => installCategoryCatalog(tx, userId));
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

export function saveReview(
  db: PrismaClient,
  userId: string,
  review: z.infer<typeof reviewInput>,
) {
  return db.$transaction(async (tx) => {
    await lockTransactionIds(tx, userId, [review.id]);
    const row = await tx.transaction.findUnique({
      where: { userId_id: { userId, id: review.id } },
      select: manualMovementSelect,
    });
    if (!row) return false;
    const automaticClassification = review.classification === "automatic";
    if (
      review.classification === "automatic"
        ? hasConfirmedReversal(row)
        : review.classification !== "keep" &&
          !permitsManualClassification(row, review.classification)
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
    const automaticCategory = review.category === "automatic";
    const automatic = automaticMovementDecision(
      review.classification === "automatic"
        ? { ...row, classificationOrigin: "NONE" }
        : review.classification === "keep"
          ? row
          : {
              ...row,
              classification: review.classification,
              classificationOrigin: "MANUAL",
            },
      automaticCategory || automaticClassification
        ? await listCategoryRules(tx, userId, true)
        : [],
      automaticCategory ? await readCategoryEvidence(tx, userId) : undefined,
    );
    await tx.transaction.update({
      where: { userId_id: { userId, id: review.id } },
      data: {
        ...(automaticCategory
          ? automatic.category
          : {
              effectiveCategoryId: review.category || null,
              categoryOrigin: "MANUAL",
              categoryReason: null,
            }),
        ...(review.classification !== "keep" &&
          (review.classification === "automatic"
            ? automatic.financial
            : {
                classification: review.classification,
                classificationOrigin: "MANUAL",
              })),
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
    await lockTransactionIds(tx, userId, [id, candidateId]);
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
