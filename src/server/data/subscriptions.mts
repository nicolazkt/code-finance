import {
  analyzeSubscriptions,
  buildSubscriptionInsights,
  type SubscriptionMovementMeta,
  type SubscriptionOverrideInput,
  type SubscriptionsAnalysis,
} from "../../domain/finance/subscriptions.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
} from "../../domain/finance/values.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";
import { readFlowRows } from "./financial-flow.mts";
import { accountDisplayName, institutionName } from "./financial-workspace.mts";

export async function readSubscriptionsWorkspace(
  db: PrismaClient,
  userId: string,
  {
    now = new Date(),
    observedMonthlyExpense = null,
  }: { now?: Date; observedMonthlyExpense?: string | null } = {},
) {
  const today = currentBrazilianDay(now);
  // Look back 14 months so annual subscriptions can be identified with real history
  const fromDate = addDays(today, -430);
  const upcomingHorizon = addDays(today, 30);

  const [flowRows, rawMeta, overrides, upcomingBills, txCheckpoints] =
    await Promise.all([
      db.$transaction(
        (tx) =>
          readFlowRows(
            tx,
            userId,
            { movementDate: { gte: fromDate, lte: today } },
            today,
          ),
        { isolationLevel: "RepeatableRead", timeout: 15_000 },
      ),
      db.transaction.findMany({
        where: {
          userId,
          movementDate: { gte: fromDate, lte: today },
          status: "POSTED",
        },
        select: {
          id: true,
          amount: true,
          currency: true,
          amountInAccountCurrency: true,
          description: true,
          merchantName: true,
          originalCategory: true,
          installmentNumber: true,
          totalInstallments: true,
          billId: true,
          account: {
            select: {
              id: true,
              name: true,
              displayName: true,
              type: true,
              currency: true,
              connectionId: true,
              connection: {
                select: {
                  institution: true,
                  displayName: true,
                  source: true,
                  availability: true,
                },
              },
            },
          },
        },
      }),
      db.subscriptionOverride.findMany({
        where: { userId },
        select: {
          signature: true,
          customName: true,
          categoryKind: true,
          cadenceOverride: true,
          statusOverride: true,
          note: true,
        },
      }),
      db.creditCardBill.findMany({
        where: {
          userId,
          dueDate: { gte: today, lte: upcomingHorizon },
        },
        select: { accountId: true },
      }),
      db.syncCheckpoint.findMany({
        where: {
          userId,
          step: "TRANSACTIONS",
          availability: "AVAILABLE",
        },
        select: { scope: true, throughDate: true },
      }),
    ]);

  const coverageByAccountId = new Map<string, string>();
  for (const ck of txCheckpoints) {
    if (ck.scope && ck.throughDate) {
      coverageByAccountId.set(ck.scope, isoDay(ck.throughDate));
    }
  }

  const metadata = new Map<string, SubscriptionMovementMeta>();
  for (const row of rawMeta) {
    const hasConversion =
      Boolean(row.currency) &&
      Boolean(row.account.currency) &&
      row.currency !== row.account.currency &&
      row.amountInAccountCurrency !== null;
    metadata.set(row.id, {
      description: row.description,
      merchantName: row.merchantName,
      originalCategory: row.originalCategory,
      accountName: accountDisplayName(row.account),
      accountType: row.account.type,
      institution: institutionName(row.account.connection),
      connectionId: row.account.connectionId,
      connectionAvailable: row.account.connection.availability === "AVAILABLE",
      accountCoverageThrough: coverageByAccountId.get(row.account.id) ?? null,
      installmentNumber: row.installmentNumber,
      totalInstallments: row.totalInstallments,
      billId: row.billId,
      originalAmount: hasConversion ? row.amount.abs().toString() : null,
      originalCurrency: hasConversion ? row.currency : null,
    });
  }

  const mappedOverrides: SubscriptionOverrideInput[] = overrides.map((o) => ({
    signature: o.signature,
    customName: o.customName,
    categoryKind: o.categoryKind,
    cadenceOverride: o.cadenceOverride,
    statusOverride: o.statusOverride,
    note: o.note,
  }));

  const cardAccountsWithUpcomingBill = new Set(
    upcomingBills.map((b) => b.accountId),
  );

  const analysis: SubscriptionsAnalysis = analyzeSubscriptions({
    rows: flowRows,
    metadata,
    overrides: mappedOverrides,
    cardAccountsWithUpcomingBill,
    now,
  });

  const insights = buildSubscriptionInsights(analysis, observedMonthlyExpense);

  return { analysis, insights };
}

export async function saveSubscriptionOverride(
  db: PrismaClient,
  userId: string,
  input: {
    signature: string;
    customName?: string | null;
    categoryKind?: string | null;
    cadenceOverride?: string | null;
    statusOverride?: string | null;
    note?: string | null;
  },
) {
  return db.subscriptionOverride.upsert({
    where: { userId_signature: { userId, signature: input.signature } },
    create: {
      userId,
      signature: input.signature,
      customName: input.customName ?? null,
      categoryKind: input.categoryKind ?? null,
      cadenceOverride: input.cadenceOverride ?? null,
      statusOverride: input.statusOverride ?? null,
      note: input.note ?? null,
    },
    update: {
      ...(input.customName !== undefined && { customName: input.customName }),
      ...(input.categoryKind !== undefined && {
        categoryKind: input.categoryKind,
      }),
      ...(input.cadenceOverride !== undefined && {
        cadenceOverride: input.cadenceOverride,
      }),
      ...(input.statusOverride !== undefined && {
        statusOverride: input.statusOverride,
      }),
      ...(input.note !== undefined && { note: input.note }),
    },
    select: { id: true },
  });
}

export async function clearSubscriptionOverride(
  db: PrismaClient,
  userId: string,
  signature: string,
) {
  return db.subscriptionOverride.deleteMany({
    where: { userId, signature },
  });
}
