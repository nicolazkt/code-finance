import { createHash } from "node:crypto";
import { z } from "zod";

import {
  assertReal,
  assertSynthetic,
  type Environment,
} from "../../config/database.mts";
import {
  addDays,
  instant,
  isoDay,
  movementDate,
} from "../../domain/finance/values.mts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import {
  PluggyError,
  type PluggyClient,
  type DateRange,
  type Sample,
} from "../integrations/pluggy/client.mts";
import { assertDatabaseProfile } from "./database.mts";
import {
  storeAccounts,
  storeBills,
  storeInvestments,
  storeTransactions,
  storeInvestmentMovements,
  type ConnectionOwner,
} from "./financial-records.mts";
import { beginSync } from "./sync-lease.mts";

type FinancialClient = Pick<
  PluggyClient,
  | "withSignal"
  | "getItem"
  | "getAccounts"
  | "getBills"
  | "getInvestments"
  | "getTransactionPage"
  | "getInvestmentTransactionPage"
>;
export type SyncSource = {
  kind: "FIXTURE" | "PLUGGY";
  client: FinancialClient;
};
type Step =
  | "ACCOUNTS"
  | "BILLS"
  | "TRANSACTIONS"
  | "INVESTMENTS"
  | "INVESTMENT_TRANSACTIONS";
type Resource = Step | "connection";
type State =
  | "SUCCEEDED"
  | "PARTIAL"
  | "FAILED"
  | "CONSENT_EXPIRED"
  | "AUTH_FAILED"
  | "IN_PROGRESS";
type Issue = { resource: Resource; code: string };
type Summary = { state: State; processed: number; issues: Issue[] };
type Page<T> = { records: T[]; next: string | null };

const settings = z.object({
  through: z.iso.date(),
  initialDays: z.int().min(1).max(1096).default(90),
  overlapDays: z.int().min(1).max(30).default(7),
  maxCalls: z.int().min(1).max(2000).default(100),
  maxCatalogPages: z.int().min(1).max(500).default(100),
  budgetMs: z.int().min(100).max(300_000).default(55000),
});

function failureCode(error: unknown) {
  if (error instanceof PluggyError) {
    if (error.kind === "deadline") return "budget-exhausted";
    if (error.status === 403 || error.status === 404) return "unavailable";
    return error.kind;
  }
  if (
    error instanceof Error &&
    new Set([
      "budget-exhausted",
      "catalog-limit",
      "invalid-decimal",
      "invalid-date",
      "invalid-period",
      "invalid-installment",
      "unexpected-account",
      "unexpected-item",
      "invalid-cursor",
      "sync-lease-lost",
    ]).has(error.message)
  )
    return error.message;
  return "persistence-error";
}

export async function synchronizeConnection(
  db: PrismaClient,
  scope: ConnectionOwner,
  source: SyncSource,
  environment: Environment,
  options: z.input<typeof settings>,
  realEnabled?: string,
): Promise<Summary> {
  if (source.kind === "FIXTURE") assertSynthetic(environment);
  else assertReal(environment, realEnabled);
  await assertDatabaseProfile(db, environment);
  const target = settings.parse(options);
  const through = movementDate(target.through);
  const observedOn = movementDate(isoDay(new Date()));
  if (through > observedOn) throw new Error("sync-date-in-future");

  const connection = await db.bankConnection.findUnique({
    where: { userId_id: { userId: scope.userId, id: scope.connectionId } },
    select: { externalId: true, source: true, consentExpiresAt: true },
  });
  if (!connection || connection.source !== source.kind)
    throw new Error("connection-not-authorized");
  const lock = await beginSync(db, scope);
  if (!lock) return { state: "IN_PROGRESS", processed: 0, issues: [] };

  const { write, resume, id: runId } = lock;
  const client = source.client.withSignal(AbortSignal.timeout(target.budgetMs));
  const deadline = performance.now() + target.budgetMs;
  const issues: Issue[] = [];
  let processed = 0;
  let calls = 0;
  let exhausted = false;

  function take() {
    if (calls >= target.maxCalls || performance.now() >= deadline) {
      exhausted = true;
      throw new Error("budget-exhausted");
    }
    calls++;
  }

  const checkpointKey = (step: Step, entity: string) => ({
    ...scope,
    step,
    scope: entity,
  });

  async function saveCheckpoint(
    tx: Prisma.TransactionClient,
    step: Step,
    entity: string,
    data: Prisma.SyncCheckpointUncheckedUpdateInput,
    create: Omit<
      Prisma.SyncCheckpointUncheckedCreateInput,
      "userId" | "connectionId" | "step" | "scope"
    >,
  ) {
    const key = checkpointKey(step, entity);
    await tx.syncCheckpoint.upsert({
      where: { userId_connectionId_step_scope: key },
      create: { ...key, ...create },
      update: data,
    });
  }

  async function recordIssue(
    step: Step,
    entity: string,
    error: unknown,
    restartCursor = false,
  ) {
    const code = failureCode(error);
    if (code === "sync-lease-lost") throw error;
    issues.push({ resource: step, code });
    if (code === "budget-exhausted") {
      exhausted = true;
      return;
    }
    const state = {
      availability:
        code === "unavailable" ? ("UNAVAILABLE" as const) : ("ERROR" as const),
      issue: code,
      ...(restartCursor && { cursor: null, cursorHashes: [] }),
    };
    await write((tx) => saveCheckpoint(tx, step, entity, state, state));
  }

  async function catalog<T>(
    step: Step,
    entity: string,
    read: () => Promise<Sample<T>>,
    store: (tx: Prisma.TransactionClient, rows: T[]) => Promise<void>,
  ) {
    if (exhausted) return null;
    try {
      const page = await read();
      if (!page.complete) throw new Error("catalog-limit");
      await write(async (tx) => {
        await store(tx, page.records);
        const state = {
          availability: "AVAILABLE" as const,
          issue: null,
          lastSuccessAt: new Date(),
        };
        await saveCheckpoint(tx, step, entity, state, state);
      });
      processed += page.records.length;
      return page.records;
    } catch (error) {
      await recordIssue(step, entity, error);
      return null;
    }
  }

  async function stream<T>(
    step: Step,
    entity: string,
    read: (range: DateRange, cursor: string | null) => Promise<Page<T>>,
    store: (tx: Prisma.TransactionClient, rows: T[]) => Promise<void>,
  ) {
    if (exhausted) return;
    const key = checkpointKey(step, entity);
    const checkpoint = await db.syncCheckpoint.findUnique({
      where: { userId_connectionId_step_scope: key },
    });
    if (checkpoint?.throughDate && checkpoint.throughDate > through) return;
    if (
      resume &&
      !checkpoint?.windowFrom &&
      checkpoint?.throughDate &&
      checkpoint.throughDate >= through &&
      checkpoint.availability === "AVAILABLE"
    )
      return;

    const from =
      checkpoint?.windowFrom ??
      (checkpoint?.throughDate
        ? addDays(checkpoint.throughDate, 1 - target.overlapDays)
        : addDays(through, 1 - target.initialDays));
    const end = checkpoint?.windowTo ?? through;
    const range = { from: isoDay(from), to: isoDay(end) };
    let cursor = checkpoint?.cursor ?? null;
    const seen = new Set(checkpoint?.cursorHashes ?? []);
    try {
      for (;;) {
        take();
        const page = await read(range, cursor);
        if (page.next !== null) {
          const digest = createHash("sha256").update(page.next).digest("hex");
          if (seen.has(digest) || seen.size >= 5000)
            throw new Error("invalid-cursor");
          seen.add(digest);
        }
        await write(async (tx) => {
          await store(tx, page.records);
          const progress =
            page.next === null
              ? {
                  throughDate: end,
                  windowFrom: null,
                  windowTo: null,
                  cursor: null,
                  cursorHashes: [],
                  availability: "AVAILABLE" as const,
                  issue: null,
                  lastSuccessAt: new Date(),
                }
              : {
                  windowFrom: from,
                  windowTo: end,
                  cursor: page.next,
                  cursorHashes: [...seen],
                  availability: "UNKNOWN" as const,
                  issue: null,
                };
          await saveCheckpoint(tx, step, entity, progress, progress);
        });
        processed += page.records.length;
        if (page.next === null) {
          if (end < through)
            issues.push({ resource: step, code: "next-window-pending" });
          return;
        }
        cursor = page.next;
      }
    } catch (error) {
      const restart =
        cursor !== null &&
        (failureCode(error) === "invalid-cursor" ||
          (error instanceof PluggyError &&
            (error.status === 400 ||
              error.validation?.stage === "pagination")));
      await recordIssue(step, entity, error, restart);
    }
  }

  async function finish(
    state: Exclude<State, "IN_PROGRESS">,
    availability?: "ERROR" | "UNAVAILABLE" | "EXPIRED",
  ): Promise<Summary> {
    await write(async (tx) => {
      await tx.syncRun.updateMany({
        where: { ...scope, id: runId },
        data: { state, processed, issues, finishedAt: new Date() },
      });
      await tx.bankConnection.update({
        where: { userId_id: { userId: scope.userId, id: scope.connectionId } },
        data: {
          syncLeaseToken: null,
          syncLeaseUntil: null,
          availability,
          ...(state === "SUCCEEDED" && { lastSuccessfulSyncAt: new Date() }),
        },
      });
    });
    return { state, processed, issues };
  }

  try {
    take();
    const item = await client.getItem(connection.externalId);
    if (item.id !== connection.externalId) throw new Error("unexpected-item");
    const expiry =
      instant(item.consentExpiresAt) ??
      civilExpiry(item.consentExpiresAt) ??
      connection.consentExpiresAt;
    const expired =
      item.error?.code === "USER_AUTHORIZATION_EXPIRED" ||
      item.executionStatus === "USER_AUTHORIZATION_EXPIRED" ||
      (expiry !== null && expiry.getTime() <= Date.now());
    const lastUpdated = instant(item.lastUpdatedAt);
    await write(async (tx) => {
      await tx.bankConnection.update({
        where: { userId_id: { userId: scope.userId, id: scope.connectionId } },
        data: {
          providerStatus: item.status,
          institution: item.connector?.name ?? undefined,
          consentExpiresAt: expiry ?? undefined,
          institutionUpdatedAt: lastUpdated ?? undefined,
          availability: !lastUpdated
            ? "UNKNOWN"
            : item.status === "UPDATED" &&
                Date.now() - lastUpdated.getTime() <= 86_400_000
              ? "AVAILABLE"
              : "STALE",
        },
      });
    });
    if (expired) return await finish("CONSENT_EXPIRED", "EXPIRED");
    if (item.status === "LOGIN_ERROR")
      return await finish("AUTH_FAILED", "ERROR");

    const accounts = await catalog(
      "ACCOUNTS",
      "",
      () =>
        client.getAccounts(connection.externalId, target.maxCatalogPages, take),
      (tx, rows) => {
        if (
          rows.some((row) => row.itemId && row.itemId !== connection.externalId)
        )
          throw new Error("unexpected-item");
        return storeAccounts(tx, scope, rows, observedOn);
      },
    );
    if (accounts?.length) {
      const owned = await db.account.findMany({
        where: { ...scope, externalId: { in: accounts.map(({ id }) => id) } },
        orderBy: { externalId: "asc" },
      });
      for (const account of owned) {
        if (exhausted) break;
        if (account.type === "CREDIT") {
          await catalog(
            "BILLS",
            account.id,
            () =>
              client.getBills(account.externalId, target.maxCatalogPages, take),
            (tx, rows) => storeBills(tx, account, rows),
          );
        }
        await stream(
          "TRANSACTIONS",
          account.id,
          (range, cursor) =>
            client.getTransactionPage(account.externalId, range, cursor),
          (tx, rows) => storeTransactions(tx, account, rows),
        );
      }
    }

    const investments = await catalog(
      "INVESTMENTS",
      "",
      () =>
        client.getInvestments(
          connection.externalId,
          target.maxCatalogPages,
          take,
        ),
      (tx, rows) => {
        if (
          rows.some((row) => row.itemId && row.itemId !== connection.externalId)
        )
          throw new Error("unexpected-item");
        return storeInvestments(tx, scope, rows, observedOn);
      },
    );
    if (investments?.length) {
      const owned = await db.investment.findMany({
        where: {
          ...scope,
          externalId: { in: investments.map(({ id }) => id) },
        },
        orderBy: { externalId: "asc" },
      });
      for (const investment of owned) {
        if (exhausted) break;
        await stream(
          "INVESTMENT_TRANSACTIONS",
          investment.id,
          (range, cursor) =>
            client.getInvestmentTransactionPage(
              investment.externalId,
              range,
              cursor,
            ),
          (tx, rows) => storeInvestmentMovements(tx, investment, rows),
        );
      }
    }
    return await finish(issues.length ? "PARTIAL" : "SUCCEEDED");
  } catch (error) {
    const code = failureCode(error);
    issues.push({ resource: "connection", code });
    if (code === "sync-lease-lost")
      return { state: "PARTIAL", processed, issues };
    return finish(
      code === "authentication"
        ? "AUTH_FAILED"
        : code === "budget-exhausted"
          ? "PARTIAL"
          : "FAILED",
      code === "budget-exhausted"
        ? undefined
        : code === "unavailable"
          ? "UNAVAILABLE"
          : "ERROR",
    );
  }
}

function civilExpiry(value: string | null | undefined) {
  return value && z.iso.date().safeParse(value).success
    ? addDays(movementDate(value), 1)
    : null;
}
