import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import type { ConnectionOwner } from "./financial-records.mts";

const transactionOptions = { maxWait: 10000, timeout: 90000 };

export async function beginSync(
  db: PrismaClient,
  scope: ConnectionOwner,
  options = transactionOptions,
) {
  const { userId, connectionId } = scope;
  const token = randomUUID();
  const run = await db.$transaction(async (tx) => {
    const acquired = await tx.$executeRaw`
      UPDATE "BankConnection"
      SET "syncLeaseToken" = ${token}::uuid, "syncLeaseUntil" = clock_timestamp() + interval '5 minutes',
          "updatedAt" = clock_timestamp()
      WHERE "id" = ${connectionId}::uuid AND "userId" = ${userId}::uuid
        AND ("syncLeaseUntil" IS NULL OR "syncLeaseUntil" <= clock_timestamp())
    `;
    if (!acquired) return null;
    await tx.syncRun.updateMany({
      where: { ...scope, state: "RUNNING" },
      data: {
        state: "FAILED",
        finishedAt: new Date(),
        issues: [{ resource: "connection", code: "lease-expired" }],
      },
    });
    const previous = await tx.syncRun.findFirst({
      where: scope,
      orderBy: { startedAt: "desc" },
      select: { state: true },
    });
    const current = await tx.syncRun.create({
      data: scope,
      select: { id: true },
    });
    return {
      id: current.id,
      resume: previous?.state === "PARTIAL" || previous?.state === "FAILED",
    };
  }, options);
  if (!run) return null;

  const write = <T,>(apply: (tx: Prisma.TransactionClient) => Promise<T>) =>
    db.$transaction(async (tx) => {
      const fenced = await tx.$executeRaw`
        UPDATE "BankConnection"
        SET "syncLeaseUntil" = clock_timestamp() + interval '5 minutes',
            "updatedAt" = clock_timestamp()
        WHERE "id" = ${connectionId}::uuid AND "userId" = ${userId}::uuid
          AND "syncLeaseToken" = ${token}::uuid AND "syncLeaseUntil" > clock_timestamp()
      `;
      if (!fenced) throw new Error("sync-lease-lost");
      return apply(tx);
    }, options);

  return { ...run, write };
}
