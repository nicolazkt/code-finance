import { createHash } from "node:crypto";
import { normalizedEvidence } from "../../domain/finance/category-catalog.mts";
import {
  analyzeFlow,
  experienceRange,
  type ExperienceRange,
  type FlowFilters,
  type FlowKind,
} from "../../domain/finance/experience-analytics.mts";
import { summarizeIntelligence } from "../../domain/finance/experience-intelligence-summary.mts";
import {
  analyzeSubscriptions,
  type SubscriptionMovementMeta,
} from "../../domain/finance/subscriptions.mts";
import { addDays, isoDay } from "../../domain/finance/values.mts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import { readFlowRows } from "./financial-flow.mts";
import { accountDisplayName, institutionName } from "./financial-workspace.mts";

const institutionSelect = {
  id: true,
  source: true,
  displayName: true,
  institution: true,
} as const;

const dateFilter = (range: ExperienceRange) => ({
  movementDate: { gte: range.historyFrom, lte: range.to },
});

async function readExperienceMovements(
  db: Prisma.TransactionClient,
  userId: string,
  range: ExperienceRange,
) {
  const rows = await readFlowRows(db, userId, dateFilter(range), range.to);
  const originals = [
    ...new Set(
      rows.flatMap(({ original }) =>
        original && original.movementDate < range.historyFrom
          ? [original.id]
          : [],
      ),
    ),
  ];
  const details = await db.transaction.findMany({
    where: { userId, OR: [dateFilter(range), { id: { in: originals } }] },
    select: {
      id: true,
      description: true,
      merchantName: true,
      originalCategory: true,
      paymentMethod: true,
      installmentNumber: true,
      totalInstallments: true,
      billId: true,
      effectiveCategoryId: true,
      account: {
        select: {
          id: true,
          name: true,
          displayName: true,
          type: true,
          connectionId: true,
          connection: {
            select: { ...institutionSelect, availability: true },
          },
        },
      },
    },
  });
  const metadata = new Map(
    details.map(({ id, account, effectiveCategoryId, ...row }) => {
      const name = institutionName(account.connection);
      return [
        id,
        {
          ...row,
          categoryId: effectiveCategoryId,
          institution: name,
          institutionKey:
            account.connection.displayName ||
            (account.connection.source === "FIXTURE" &&
              account.connection.institution)
              ? (normalizedEvidence(name) ?? account.connection.id)
              : account.connection.id,
          accountName: accountDisplayName(account),
          accountType: account.type,
          connectionId: account.connectionId,
          connectionAvailable: account.connection.availability === "AVAILABLE",
        },
      ];
    }),
  );
  return { rows, metadata };
}

export async function readExperienceFlow(
  db: PrismaClient,
  userId: string,
  range: ExperienceRange,
  kind: FlowKind,
  filters: FlowFilters,
) {
  const { rows, metadata } = await db.$transaction(
    (tx) => readExperienceMovements(tx, userId, range),
    { isolationLevel: "RepeatableRead", timeout: 15_000 },
  );
  return analyzeFlow(rows, metadata, range, kind, filters);
}

const snapshotSelect = { observedOn: true, catalogToken: true } as const;
const checkpointSelect = {
  step: true,
  scope: true,
  availability: true,
  catalogToken: true,
  throughDate: true,
} as const;

export async function readExperienceIntelligence(
  db: PrismaClient,
  userId: string,
  { healthTarget, now = new Date() }: { healthTarget: number; now?: Date },
) {
  const range = experienceRange({}, now);
  const lastThreeMonths = new Date(
    Date.UTC(range.from.getUTCFullYear(), range.from.getUTCMonth() - 3, 1),
  );
  const upcoming = addDays(range.to, 30);
  const [
    flow,
    connections,
    obligations,
    bills,
    observations,
    preferences,
    subscriptionOverrides,
  ] = await db.$transaction(
    (tx) =>
      Promise.all([
        readExperienceMovements(tx, userId, range),
        tx.bankConnection.findMany({
          where: { userId },
          select: {
            ...institutionSelect,
            availability: true,
            lastSuccessfulSyncAt: true,
            institutionUpdatedAt: true,
            consentExpiresAt: true,
            checkpoints: {
              where: {
                userId,
                step: { in: ["TRANSACTIONS", "ACCOUNTS", "INVESTMENTS"] },
              },
              select: checkpointSelect,
            },
            accounts: {
              where: { userId, type: { in: ["BANK", "CREDIT"] } },
              select: {
                id: true,
                type: true,
                availability: true,
                currency: true,
                balance: true,
                catalogToken: true,
                balanceInvestmentTreatment: true,
                snapshots: {
                  where: { userId, observedOn: { lte: range.to } },
                  orderBy: { observedOn: "desc" },
                  take: 1,
                  select: snapshotSelect,
                },
              },
            },
            investments: {
              where: { userId },
              select: {
                id: true,
                name: true,
                balance: true,
                amountWithdrawal: true,
                currency: true,
                status: true,
                type: true,
                subtype: true,
                availability: true,
                positionDate: true,
                dueDate: true,
                liquidityCondition: true,
                catalogToken: true,
              },
            },
          },
        }),
        tx.liability.findMany({
          where: { userId, dueDate: { gte: range.to, lte: upcoming } },
          orderBy: [{ dueDate: "asc" }, { id: "asc" }],
          select: {
            id: true,
            title: true,
            dueDate: true,
            currency: true,
            availability: true,
            balance: true,
            principal: true,
          },
        }),
        tx.creditCardBill.findMany({
          where: {
            userId,
            dueDate: { gte: range.to, lte: upcoming },
          },
          orderBy: [{ dueDate: "asc" }, { id: "asc" }],
          take: 8,
          select: {
            id: true,
            accountId: true,
            dueDate: true,
            currency: true,
            totalAmount: true,
            account: { select: { name: true, displayName: true } },
            payments: {
              where: { userId },
              select: { amount: true, currency: true },
            },
          },
        }),
        tx.dashboardCatalogObservation.findMany({
          where: {
            userId,
            step: "ACCOUNTS",
            observedOn: { gte: lastThreeMonths, lte: range.to },
          },
          select: {
            connectionId: true,
            observedOn: true,
            step: true,
            value: true,
            cohort: true,
          },
        }),
        tx.experiencePreference.findUnique({
          where: { userId },
          select: { healthCommitment: true, healthCommitmentDate: true },
        }),
        tx.subscriptionOverride.findMany({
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
      ]),
    { isolationLevel: "RepeatableRead", timeout: 15_000 },
  );

  // Build canonical SubscriptionsAnalysis integrated with overrides & checkpoint coverage
  const coverageByAccountId = new Map<string, string>();
  for (const conn of connections) {
    for (const ck of conn.checkpoints) {
      if (
        ck.step === "TRANSACTIONS" &&
        ck.availability === "AVAILABLE" &&
        ck.scope &&
        ck.throughDate
      ) {
        coverageByAccountId.set(ck.scope, isoDay(ck.throughDate));
      }
    }
  }
  const accountIdByTxId = new Map(flow.rows.map((r) => [r.id, r.accountId]));
  const subMeta = new Map<string, SubscriptionMovementMeta>();
  for (const [id, m] of flow.metadata.entries()) {
    const accId = accountIdByTxId.get(id);
    subMeta.set(id, {
      description: m.description,
      merchantName: m.merchantName,
      originalCategory: m.originalCategory,
      accountName: m.accountName,
      accountType: m.accountType,
      institution: m.institution,
      connectionId: m.connectionId,
      connectionAvailable: m.connectionAvailable,
      accountCoverageThrough: accId
        ? (coverageByAccountId.get(accId) ?? null)
        : null,
      installmentNumber: m.installmentNumber,
      totalInstallments: m.totalInstallments,
      billId: m.billId,
    });
  }
  const subscriptions = analyzeSubscriptions({
    rows: flow.rows,
    metadata: subMeta,
    overrides: subscriptionOverrides,
    cardAccountsWithUpcomingBill: new Set(bills.map((b) => b.accountId)),
    now,
  });

  const result = summarizeIntelligence({
    flow,
    connections: connections.map((connection) => ({
      ...connection,
      name: institutionName(connection),
    })),
    obligations,
    bills,
    observations,
    preferences,
    subscriptions,
    range,
    now,
    healthTarget,
  });
  return {
    ...result,
    insights: result.insights.map(({ key, ...insight }) => ({
      ...insight,
      key: createHash("sha256").update(key).digest("hex").slice(0, 32),
    })),
  };
}
