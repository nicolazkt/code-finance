import { Decimal } from "decimal.js";
import { refundMatchesExpense } from "../../domain/finance/cash-flow.mts";
import { addDays } from "../../domain/finance/values.mts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import { lockTransactionIds } from "./financial-categorization.mts";
import {
  financialEvidenceSelect,
  flowEvidence,
  reversalEvidenceSelect,
  reversalPair,
} from "./financial-flow.mts";

const candidateWindowDays = 180;
const selection = { ...financialEvidenceSelect, description: true } as const;

function linkedTo(id: string) {
  return {
    OR: [{ fromTransactionId: id }, { toTransactionId: id }],
  } satisfies Prisma.TransactionLinkWhereInput;
}

export async function readRefundReview(
  db: PrismaClient,
  userId: string,
  id: string,
) {
  const refund = await db.transaction.findFirst({
    where: { userId, id, classification: "REVERSAL" },
    select: selection,
  });
  if (!refund) return null;
  const linked = await db.transactionLink.findFirst({
    where: { userId, kind: "REVERSAL", ...linkedTo(id) },
    select: {
      id: true,
      fromTransactionId: true,
      fromTransaction: { select: { id: true, description: true } },
      toTransaction: { select: { id: true, description: true } },
    },
  });
  if (linked)
    return {
      link: {
        id: linked.id,
        original:
          linked.fromTransactionId === id
            ? linked.toTransaction
            : linked.fromTransaction,
      },
      candidates: [],
    };
  if (refund.status !== "POSTED" || !refund.currency) return null;

  const value = new Decimal(refund.amount.toString()).abs().toFixed();
  const candidates = await db.transaction.findMany({
    where: {
      userId,
      accountId: refund.accountId,
      currency: refund.currency,
      status: "POSTED",
      classification: "EXPENSE",
      movementDate: {
        gte: addDays(refund.movementDate, -candidateWindowDays),
        lte: refund.movementDate,
      },
      amount:
        refund.account.type === "CREDIT"
          ? { gte: value }
          : { lte: "-" + value },
    },
    orderBy: [{ movementDate: "desc" }, { id: "asc" }],
    take: 12,
    select: selection,
  });
  return {
    link: null,
    candidates: candidates.filter((row) =>
      refundMatchesExpense(flowEvidence(refund), flowEvidence(row)),
    ),
  };
}

export function linkRefund(
  db: PrismaClient,
  userId: string,
  refundId: string,
  originalId: string,
) {
  if (refundId === originalId) return Promise.resolve(false);
  return db.$transaction(async (tx) => {
    await lockTransactionIds(tx, userId, [refundId, originalId]);
    const rows = await tx.transaction.findMany({
      where: { userId, id: { in: [refundId, originalId] } },
      select: financialEvidenceSelect,
    });
    const refund = rows.find((row) => row.id === refundId);
    const original = rows.find((row) => row.id === originalId);
    if (
      !refund ||
      !original ||
      original.movementDate < addDays(refund.movementDate, -candidateWindowDays)
    )
      return false;
    const evidence = refundMatchesExpense(
      flowEvidence(refund),
      flowEvidence(original),
    );
    if (!evidence) return false;
    if (
      await tx.transactionLink.findFirst({
        where: { userId, ...linkedTo(refundId) },
        select: { id: true },
      })
    )
      return false;

    const prior = await tx.transactionLink.findMany({
      where: { userId, kind: "REVERSAL", ...linkedTo(originalId) },
      select: reversalEvidenceSelect,
    });
    let combined = evidence.refunded;
    for (const link of prior) {
      const pair = reversalPair(link);
      if (!pair || pair.original.id !== originalId) return false;
      combined = combined.plus(
        new Decimal(pair.refund.amount.toString()).abs(),
      );
    }
    if (combined.gt(evidence.expense)) return false;

    await tx.transactionLink.create({
      data: {
        userId,
        kind: "REVERSAL",
        fromTransactionId: refundId,
        toTransactionId: originalId,
      },
      select: { id: true },
    });
    await tx.transaction.updateMany({
      where: { userId, id: { in: [refundId, originalId] } },
      data: { classificationOrigin: "MANUAL", reviewState: "REVIEWED" },
    });
    return true;
  });
}

export async function unlinkRefund(
  db: PrismaClient,
  userId: string,
  id: string,
  linkId: string,
) {
  return (
    (
      await db.transactionLink.deleteMany({
        where: { userId, kind: "REVERSAL", id: linkId, ...linkedTo(id) },
      })
    ).count === 1
  );
}
