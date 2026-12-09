import type { PrismaClient } from "../../generated/prisma/client.mts";

export type OwnerOverview = Awaited<ReturnType<typeof readOwnerOverview>>;

export async function readOwnerOverview(db: PrismaClient, userId: string) {
  const [bankAccounts, groups] = await db.$transaction(
    [
      db.account.count({ where: { userId, type: "BANK" } }),
      db.bankConnection.groupBy({
        by: ["availability"],
        where: { userId },
        orderBy: { availability: "asc" },
        _count: { _all: true },
        _max: { lastSuccessfulSyncAt: true },
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );

  let connections = 0;
  let lastSuccessfulSync: Date | null = null;
  for (const group of groups) {
    connections += group._count._all;
    const latest = group._max.lastSuccessfulSyncAt;
    if (latest && (!lastSuccessfulSync || latest > lastSuccessfulSync)) {
      lastSuccessfulSync = latest;
    }
  }
  const states = groups.map((group) => ({
    availability: group.availability,
    count: group._count._all,
  }));

  return { bankAccounts, connections, lastSuccessfulSync, states };
}
