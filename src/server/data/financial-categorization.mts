import { Decimal } from "decimal.js";
import type { z } from "zod";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.mts";
import type { FinancialClass } from "../../generated/prisma/enums.mts";
import { findAutomaticRefundMatch } from "../../domain/finance/cash-flow.mts";
import {
  isPossibleBillPayment,
  normalizedRuleCriterion,
  selectCategoryRule,
  selectClassificationRule,
  type MovementRule,
} from "../../domain/finance/categorization.mts";
import {
  naturalToClassification,
  safeSimilarRuleSeed,
  type NaturalMovementChoice,
} from "../../domain/finance/classification-confidence.mts";
import { automaticCategorySuggestion } from "../../domain/finance/category-catalog.mts";
import {
  classificationReview,
  classifyTransaction,
  compatibleRuleClassification,
  isProviderBillPayment,
  movementDirection,
} from "../../domain/finance/classification.mts";
import { addDays } from "../../domain/finance/values.mts";
import {
  batchAssignmentInput,
  categoryRuleInput,
  type reclassifyHistoryInput,
} from "../../validation/financial-workspace.mts";
import {
  installCategoryCatalog,
  readCategoryEvidence,
} from "./category-catalog.mts";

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
      classification: true,
      priority: true,
      enabled: true,
      operationType: true,
      originalCategory: true,
      merchantName: true,
      description: true,
      accountType: true,
      amountSign: true,
    },
  });
}

export async function saveCategoryRule(
  db: PrismaClient,
  userId: string,
  input: z.input<typeof categoryRuleInput>,
) {
  const parsed = categoryRuleInput.safeParse(input);
  if (!parsed.success) return false;
  const { id, ...rule } = parsed.data;
  return db.$transaction(async (tx) => {
    if (rule.categoryId && !(await ownedCategory(tx, userId, rule.categoryId)))
      return false;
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

function ownedCategory(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
) {
  return tx.category.findUnique({
    where: { userId_id: { userId, id } },
    select: { id: true },
  });
}

const reversalLinks = {
  where: { kind: "REVERSAL" },
  select: { id: true },
  take: 1,
} as const;

export const automaticMovementSelect = {
  id: true,
  account: { select: { type: true } },
  amount: true,
  originalType: true,
  operationType: true,
  originalCategory: true,
  merchantName: true,
  description: true,
  installmentNumber: true,
  purchaseAt: true,
  cardPaymentType: true,
  effectiveCategoryId: true,
  categoryOrigin: true,
  categoryReason: true,
  classification: true,
  classificationOrigin: true,
  reviewState: true,
  outgoingLinks: reversalLinks,
  incomingLinks: reversalLinks,
} satisfies Prisma.TransactionSelect;

type Movement = Prisma.TransactionGetPayload<{
  select: typeof automaticMovementSelect;
}>;

export const manualMovementSelect = automaticMovementSelect;

type ManualMovement = Prisma.TransactionGetPayload<{
  select: typeof manualMovementSelect;
}>;

export function hasConfirmedReversal(row: ManualMovement) {
  return row.outgoingLinks.length > 0 || row.incomingLinks.length > 0;
}

function sourceEvidence(row: Movement) {
  return {
    amount: row.amount.toFixed(),
    type: row.originalType,
    category: row.originalCategory,
    merchantName: row.merchantName,
    description: row.description,
    operationType: row.operationType,
    creditCardMetadata: {
      installmentNumber: row.installmentNumber,
      purchaseDate: row.purchaseAt?.toISOString(),
      paymentType: row.cardPaymentType,
    },
  };
}

export function permitsManualClassification(
  row: ManualMovement,
  classification: FinancialClass,
) {
  if (hasConfirmedReversal(row) && row.classification !== classification)
    return false;
  return (
    classification === "BILL_PAYMENT" ||
    !isProviderBillPayment(
      row.operationType,
      classifyTransaction(sourceEvidence(row), row.account.type),
    )
  );
}

export function automaticMovementDecision(
  row: Movement,
  rules: readonly MovementRule[],
  categoryEvidence?: Awaited<ReturnType<typeof readCategoryEvidence>>,
) {
  const source = sourceEvidence(row);
  const accountType = row.account.type;
  const direction = movementDirection(source, accountType);
  const inferred = classifyTransaction(source, accountType);
  const evidence = { ...row, accountType, amountSign: direction.sign };
  const ruleCategory = selectCategoryRule(evidence, rules)?.categoryId;
  const ruleClass = selectClassificationRule(
    evidence,
    rules.filter(
      ({ classification }) =>
        classification &&
        compatibleRuleClassification(
          classification,
          inferred,
          direction,
          row.operationType,
        ),
    ),
  )?.classification;
  const classification = ruleClass ?? inferred;
  const suggestion =
    ruleCategory || !categoryEvidence
      ? null
      : automaticCategorySuggestion(
          {
            ...source,
            category: source.category,
            classification:
              row.classificationOrigin === "MANUAL"
                ? row.classification
                : classification,
          },
          categoryEvidence.catalog,
          categoryEvidence.reviewed,
        );
  const effectiveCategoryId = ruleCategory ?? suggestion?.id ?? null;
  return {
    category: {
      effectiveCategoryId,
      categoryReason: ruleCategory
        ? "OWNER_RULE"
        : (suggestion?.reason ?? null),
      categoryOrigin: ruleCategory
        ? ("RULE" as const)
        : effectiveCategoryId
          ? ("AUTOMATIC" as const)
          : ("NONE" as const),
    },
    financial: {
      classification,
      classificationOrigin: ruleClass
        ? ("RULE" as const)
        : inferred === "UNCLASSIFIED"
          ? ("NONE" as const)
          : ("AUTOMATIC" as const),
      reviewState:
        row.reviewState === "REVIEWED"
          ? ("REVIEWED" as const)
          : classification === "REVERSAL" && hasConfirmedReversal(row)
            ? ("CLASSIFIED" as const)
            : classificationReview(classification),
    },
  };
}

export function automaticMovementChanges(
  row: Movement,
  rules: readonly MovementRule[],
  evidence: Awaited<ReturnType<typeof readCategoryEvidence>>,
) {
  const { category, financial } = automaticMovementDecision(
    row,
    rules,
    evidence,
  );
  const categoriesChanged =
    row.categoryOrigin !== "MANUAL" &&
    (row.effectiveCategoryId !== category.effectiveCategoryId ||
      row.categoryOrigin !== category.categoryOrigin);
  const classificationsChanged =
    row.classificationOrigin !== "MANUAL" &&
    (row.classification !== financial.classification ||
      row.classificationOrigin !== financial.classificationOrigin ||
      row.reviewState !== financial.reviewState);
  return {
    categoriesChanged,
    classificationsChanged,
    data: {
      ...((categoriesChanged ||
        (row.categoryOrigin !== "MANUAL" &&
          row.categoryReason !== category.categoryReason)) &&
        category),
      ...(classificationsChanged && financial),
    },
  };
}

export async function applyAutomaticMovement(
  tx: Prisma.TransactionClient,
  userId: string,
  row: Movement,
  rules: readonly MovementRule[],
  evidence: Awaited<ReturnType<typeof readCategoryEvidence>>,
) {
  const changes = automaticMovementChanges(row, rules, evidence);
  if (Object.keys(changes.data).length) {
    await tx.transaction.update({
      where: { userId_id: { userId, id: row.id } },
      data: changes.data,
      select: { id: true },
    });
  }
}

export async function lockTransactionIds(
  tx: Prisma.TransactionClient,
  userId: string,
  ids: readonly string[],
) {
  if (!ids.length) return;
  await tx.$queryRaw`SELECT "id" FROM "Transaction"
    WHERE "userId" = ${userId}::uuid AND "id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY "id" FOR UPDATE`;
}

export async function reclassifyHistoryPage(
  db: PrismaClient,
  userId: string,
  { after }: z.infer<typeof reclassifyHistoryInput>,
) {
  if (!after) await db.$transaction((tx) => installCategoryCatalog(tx, userId));
  const pageSize = 100;
  return db.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT "id" FROM "Transaction"
      WHERE "userId" = ${userId}::uuid
      ${after ? Prisma.sql`AND "id" > ${after}::uuid` : Prisma.empty}
      ORDER BY "id" LIMIT ${pageSize + 1} FOR UPDATE`;
      const ids = rows.slice(0, pageSize).map(({ id }) => id);
      const movements = await tx.transaction.findMany({
        where: { userId, id: { in: ids } },
        select: automaticMovementSelect,
        orderBy: { id: "asc" },
      });
      const [rules, evidence] = await Promise.all([
        listCategoryRules(tx, userId, true),
        readCategoryEvidence(tx, userId),
      ]);
      const result = {
        next: rows.length > pageSize ? ids.at(-1)! : null,
        scanned: movements.length,
        categoriesChanged: 0,
        classificationsChanged: 0,
        refundsLinked: 0,
      };
      const updates = new Map<
        string,
        { ids: string[]; data: Prisma.TransactionUncheckedUpdateManyInput }
      >();
      const reversalIds: string[] = [];
      for (const row of movements) {
        const changes = automaticMovementChanges(row, rules, evidence);
        const effectiveClass =
          row.classificationOrigin === "MANUAL"
            ? row.classification
            : ((changes.data.classification as FinancialClass | undefined) ??
              row.classification);
        if (effectiveClass === "REVERSAL") reversalIds.push(row.id);
        if (!Object.keys(changes.data).length) continue;
        result.categoriesChanged += Number(changes.categoriesChanged);
        result.classificationsChanged += Number(changes.classificationsChanged);
        const key = JSON.stringify(changes.data);
        const group = updates.get(key);
        if (group) group.ids.push(row.id);
        else updates.set(key, { ids: [row.id], data: changes.data });
      }
      for (const { ids, data } of updates.values()) {
        await tx.transaction.updateMany({
          where: { userId, id: { in: ids } },
          data,
        });
      }
      if (reversalIds.length) {
        result.refundsLinked = (
          await linkAutomaticRefunds(tx, userId, reversalIds)
        ).linkedCount;
      }
      return result;
    },
    { timeout: 20_000 },
  );
}

export async function assignTransactionsBatch(
  db: PrismaClient,
  userId: string,
  input: z.infer<typeof batchAssignmentInput>,
) {
  const parsed = batchAssignmentInput.safeParse(input);
  if (!parsed.success) return null;
  const { ids, categoryId, classification, overwriteManual } = parsed.data;
  return db.$transaction(async (tx) => {
    if (categoryId && !(await ownedCategory(tx, userId, categoryId)))
      return null;
    await lockTransactionIds(tx, userId, ids);
    const movements = await tx.transaction.findMany({
      where: { userId, id: { in: ids } },
      select: manualMovementSelect,
    });
    if (movements.length !== ids.length) return null;
    const result = {
      selected: movements.length,
      categoriesChanged: 0,
      classificationsChanged: 0,
    };
    if (categoryId !== undefined) {
      const categoryIds = movements
        .filter(
          (row) =>
            row.categoryOrigin !== "MANUAL" ||
            (overwriteManual && row.effectiveCategoryId !== categoryId),
        )
        .map(({ id }) => id);
      if (categoryIds.length) {
        result.categoriesChanged = (
          await tx.transaction.updateMany({
            where: { userId, id: { in: categoryIds } },
            data: {
              effectiveCategoryId: categoryId,
              categoryOrigin: "MANUAL",
              categoryReason: null,
            },
          })
        ).count;
      }
    }
    if (classification !== undefined) {
      const classIds = movements
        .filter(
          (row) =>
            (row.classificationOrigin !== "MANUAL" ||
              (overwriteManual &&
                (row.classification !== classification ||
                  row.reviewState !== "REVIEWED"))) &&
            permitsManualClassification(row, classification),
        )
        .map(({ id }) => id);
      if (classIds.length) {
        result.classificationsChanged = (
          await tx.transaction.updateMany({
            where: { userId, id: { in: classIds } },
            data: {
              classification,
              classificationOrigin: "MANUAL",
              reviewState: "REVIEWED",
            },
          })
        ).count;
      }
    }
    return result;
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

const refundMatchSelect = {
  id: true,
  accountId: true,
  amount: true,
  currency: true,
  status: true,
  classification: true,
  movementDate: true,
  operationType: true,
  description: true,
  merchantName: true,
  reviewState: true,
  effectiveCategory: { select: { id: true, name: true } },
  account: { select: { type: true } },
  outgoingLinks: { select: { id: true, kind: true }, take: 1 },
  incomingLinks: { select: { id: true, kind: true }, take: 1 },
} satisfies Prisma.TransactionSelect;

type RefundMatchRow = Prisma.TransactionGetPayload<{
  select: typeof refundMatchSelect;
}>;

function toRefundEvidence(row: RefundMatchRow) {
  return {
    id: row.id,
    accountId: row.accountId,
    accountType: row.account.type,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    classification: row.classification,
    movementDate: row.movementDate,
    operationType: row.operationType,
    categoryId: row.effectiveCategory?.id ?? null,
    category: row.effectiveCategory?.name ?? "Sem categoria",
    description: row.description,
    merchantName: row.merchantName,
    transfer:
      row.outgoingLinks.some((l) => l.kind === "TRANSFER") ||
      row.incomingLinks.some((l) => l.kind === "TRANSFER"),
  };
}

/**
 * Automatically links unambiguous POSTED REVERSAL transactions to their original
 * POSTED EXPENSE on the same account/currency within 30 days.
 * Strictly preserves all existing manual/automatic links and enforces cumulative
 * refund caps to prevent double deduction.
 */
export async function linkAutomaticRefunds(
  tx: Prisma.TransactionClient,
  userId: string,
  candidateRefundIds: readonly string[],
  {
    dryRun = false,
    simulatedReversals,
  }: {
    dryRun?: boolean;
    simulatedReversals?: ReadonlySet<string>;
  } = {},
) {
  if (!candidateRefundIds.length)
    return {
      linkedCount: 0,
      links: [] as { refundId: string; originalId: string }[],
    };

  const refunds = await tx.transaction.findMany({
    where: {
      userId,
      id: { in: [...candidateRefundIds] },
      status: "POSTED",
      currency: { not: null },
      reviewState: { not: "REVIEWED" },
      outgoingLinks: { none: {} },
      incomingLinks: { none: {} },
      ...(simulatedReversals ? {} : { classification: "REVERSAL" }),
    },
    orderBy: [{ movementDate: "asc" }, { id: "asc" }],
    select: refundMatchSelect,
  });

  const eligibleRefunds = refunds.filter(
    (row) =>
      row.classification === "REVERSAL" ||
      (simulatedReversals?.has(row.id) ?? false),
  );
  if (!eligibleRefunds.length) {
    return {
      linkedCount: 0,
      links: [] as { refundId: string; originalId: string }[],
    };
  }

  const batchRefunded = new Map<string, Decimal>();
  const createdLinks: { refundId: string; originalId: string }[] = [];

  for (const refund of eligibleRefunds) {
    if (!refund.currency) continue;
    const windowStart = addDays(refund.movementDate, -30);
    const expenseCandidates = await tx.transaction.findMany({
      where: {
        userId,
        id: { not: refund.id },
        accountId: refund.accountId,
        currency: refund.currency,
        status: "POSTED",
        classification: "EXPENSE",
        movementDate: { gte: windowStart, lte: refund.movementDate },
        outgoingLinks: { none: { kind: "TRANSFER" } },
        incomingLinks: { none: { kind: "TRANSFER" } },
      },
      orderBy: [{ movementDate: "desc" }, { id: "asc" }],
      select: refundMatchSelect,
    });
    if (!expenseCandidates.length) continue;

    const candidateIds = expenseCandidates.map((c) => c.id);
    const existingLinks = await tx.transactionLink.findMany({
      where: {
        userId,
        kind: "REVERSAL",
        OR: [
          { fromTransactionId: { in: candidateIds } },
          { toTransactionId: { in: candidateIds } },
        ],
      },
      select: {
        fromTransactionId: true,
        toTransactionId: true,
        fromTransaction: {
          select: { id: true, amount: true, classification: true },
        },
        toTransaction: {
          select: { id: true, amount: true, classification: true },
        },
      },
    });

    const alreadyRefunded = new Map<string, Decimal>();
    for (const [origId, amount] of batchRefunded) {
      alreadyRefunded.set(origId, amount);
    }
    for (const link of existingLinks) {
      const fromIsRefund = link.fromTransaction.classification === "REVERSAL";
      const origId = fromIsRefund
        ? link.toTransactionId
        : link.fromTransactionId;
      const refundAmt = new Decimal(
        (fromIsRefund
          ? link.fromTransaction.amount
          : link.toTransaction.amount
        ).toString(),
      ).abs();
      alreadyRefunded.set(
        origId,
        (alreadyRefunded.get(origId) ?? new Decimal(0)).plus(refundAmt),
      );
    }

    const refundEvidence = {
      ...toRefundEvidence(refund),
      classification: "REVERSAL",
    };
    const match = findAutomaticRefundMatch(
      refundEvidence,
      expenseCandidates.map(toRefundEvidence),
      alreadyRefunded,
    );
    if (!match) continue;

    const refundAbs = new Decimal(refund.amount.toString()).abs();
    batchRefunded.set(
      match.id,
      (batchRefunded.get(match.id) ?? new Decimal(0)).plus(refundAbs),
    );
    createdLinks.push({ refundId: refund.id, originalId: match.id });

    if (!dryRun) {
      await tx.transactionLink.create({
        data: {
          userId,
          kind: "REVERSAL",
          fromTransactionId: refund.id,
          toTransactionId: match.id,
        },
        select: { id: true },
      });
      if (refund.reviewState === "PENDING") {
        await tx.transaction.update({
          where: { userId_id: { userId, id: refund.id } },
          data: { reviewState: "CLASSIFIED" },
          select: { id: true },
        });
      }
    }
  }

  return { linkedCount: createdLinks.length, links: createdLinks };
}

export async function countSimilarRuleMatches(
  db: PrismaClient,
  userId: string,
  row: {
    id: string;
    merchantName?: string | null;
    description?: string | null;
    amount: string | number | { toFixed(): string };
  },
) {
  const seed = safeSimilarRuleSeed(row);
  if (!seed) return null;
  const targetNormalized = normalizedRuleCriterion(seed.criterion, seed.value);
  if (!targetNormalized) return null;

  const candidates = await db.transaction.findMany({
    where: {
      userId,
      amount: seed.amountSign === "POSITIVE" ? { gt: 0 } : { lt: 0 },
      ...(seed.criterion === "merchantName"
        ? { merchantName: { not: null } }
        : { description: { not: null } }),
    },
    select: {
      id: true,
      merchantName: true,
      description: true,
      categoryOrigin: true,
      classificationOrigin: true,
    },
    take: 1500,
  });

  let total = 0;
  let eligibleOthers = 0;
  for (const candidate of candidates) {
    const value =
      seed.criterion === "merchantName"
        ? candidate.merchantName
        : candidate.description;
    if (normalizedRuleCriterion(seed.criterion, value) !== targetNormalized) {
      continue;
    }
    total += 1;
    if (
      candidate.id !== row.id &&
      candidate.categoryOrigin !== "MANUAL" &&
      candidate.classificationOrigin !== "MANUAL"
    ) {
      eligibleOthers += 1;
    }
  }

  return {
    seed,
    total,
    eligibleOthers,
  };
}

export async function saveNaturalDecision(
  db: PrismaClient,
  userId: string,
  input: {
    id: string;
    intent: "save" | "restore";
    choice?: NaturalMovementChoice;
    categoryId?: string | null;
    rememberSimilar?: boolean;
  },
) {
  return db.$transaction(
    async (tx) => {
      await lockTransactionIds(tx, userId, [input.id]);
      const row = await tx.transaction.findUnique({
        where: { userId_id: { userId, id: input.id } },
        select: manualMovementSelect,
      });
      if (!row) return null;

      if (input.intent === "restore") {
        if (hasConfirmedReversal(row)) return null;
        const [rules, evidence] = await Promise.all([
          listCategoryRules(tx, userId, true),
          readCategoryEvidence(tx, userId),
        ]);
        const automatic = automaticMovementDecision(
          {
            ...row,
            categoryOrigin: "NONE",
            classificationOrigin: "NONE",
            reviewState: "PENDING",
          },
          rules,
          evidence,
        );
        await tx.transaction.update({
          where: { userId_id: { userId, id: row.id } },
          data: {
            ...automatic.category,
            ...automatic.financial,
          },
          select: { id: true },
        });
        return { restored: true, ruleAppliedCount: 0, ruleCreated: false };
      }

      if (!input.choice) return null;
      const direction = movementDirection(
        sourceEvidence(row),
        row.account.type,
      );
      const isInflow = direction.bankCredit || direction.cardCredit;
      const classification = naturalToClassification(input.choice, isInflow);
      if (!permitsManualClassification(row, classification)) return null;

      const usesCategory =
        classification === "EXPENSE" ||
        classification === "INCOME" ||
        classification === "REVERSAL";
      const categoryId = usesCategory ? (input.categoryId ?? null) : null;
      if (categoryId && !(await ownedCategory(tx, userId, categoryId))) {
        return null;
      }

      const classificationChanged = classification !== row.classification;
      const categoryChanged = categoryId !== row.effectiveCategoryId;

      await tx.transaction.update({
        where: { userId_id: { userId, id: row.id } },
        data: {
          ...(categoryChanged
            ? {
                effectiveCategoryId: categoryId,
                categoryOrigin: "MANUAL",
                categoryReason: null,
              }
            : {}),
          ...(classificationChanged
            ? {
                classification,
                classificationOrigin: "MANUAL",
              }
            : {}),
          reviewState: "REVIEWED",
        },
        select: { id: true },
      });

      let ruleCreated = false;
      let ruleAppliedCount = 0;

      if (input.rememberSimilar) {
        const seed = safeSimilarRuleSeed(row);
        if (seed) {
          const baseName = `Auto · ${seed.label.slice(0, 64)}`;
          const existing = await tx.categorizationRule.findFirst({
            where: {
              userId,
              amountSign: seed.amountSign,
              ...(seed.criterion === "merchantName"
                ? { merchantName: seed.value, description: null }
                : { description: seed.value, merchantName: null }),
            },
            select: { id: true },
          });

          const rulePayload = {
            categoryId,
            classification:
              classification === "UNCLASSIFIED" ? null : classification,
            enabled: true,
            merchantName: seed.criterion === "merchantName" ? seed.value : null,
            description: seed.criterion === "description" ? seed.value : null,
            amountSign: seed.amountSign,
          };

          if (existing) {
            await tx.categorizationRule.update({
              where: { id: existing.id },
              data: rulePayload,
              select: { id: true },
            });
            ruleCreated = true;
          } else {
            const nameTaken = await tx.categorizationRule.findUnique({
              where: { userId_name: { userId, name: baseName } },
              select: { id: true },
            });
            const uniqueName = nameTaken
              ? `${baseName.slice(0, 68)} (${row.id.slice(0, 6)})`
              : baseName;
            await tx.categorizationRule.create({
              data: {
                userId,
                name: uniqueName,
                priority: 50,
                ...rulePayload,
              },
              select: { id: true },
            });
            ruleCreated = true;
          }

          // Immediately apply the newly saved rule to similar non-manual rows
          const targetNorm = normalizedRuleCriterion(
            seed.criterion,
            seed.value,
          );
          if (targetNorm) {
            const similarCandidates = await tx.transaction.findMany({
              where: {
                userId,
                id: { not: row.id },
                amount: seed.amountSign === "POSITIVE" ? { gt: 0 } : { lt: 0 },
              },
              select: automaticMovementSelect,
              take: 500,
            });
            const [rules, evidence] = await Promise.all([
              listCategoryRules(tx, userId, true),
              readCategoryEvidence(tx, userId),
            ]);
            for (const candidate of similarCandidates) {
              const candidateValue =
                seed.criterion === "merchantName"
                  ? candidate.merchantName
                  : candidate.description;
              if (
                normalizedRuleCriterion(seed.criterion, candidateValue) !==
                targetNorm
              ) {
                continue;
              }
              const changes = automaticMovementChanges(
                candidate,
                rules,
                evidence,
              );
              if (!Object.keys(changes.data).length) continue;
              await tx.transaction.update({
                where: { userId_id: { userId, id: candidate.id } },
                data: changes.data,
                select: { id: true },
              });
              ruleAppliedCount += 1;
            }
          }
        }
      }

      return { restored: false, ruleCreated, ruleAppliedCount };
    },
    { timeout: 15_000 },
  );
}
