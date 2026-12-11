import type { Prisma } from "../../generated/prisma/client.mts";
import {
  categoryCatalog,
  reviewedCategoryPatterns,
} from "../../domain/finance/category-catalog.mts";

export async function lockCategoryCatalog(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR NO KEY UPDATE`;
}

export async function installCategoryCatalog(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  await lockCategoryCatalog(tx, userId);
  const existing = await tx.category.findMany({
    where: { userId },
    select: { id: true, name: true, starterKey: true },
  });
  const byKey = new Map(
    existing.map((category) => [category.starterKey, category]),
  );
  const byName = new Map(existing.map((category) => [category.name, category]));
  for (const entry of categoryCatalog) {
    if (byKey.has(entry.key)) continue;
    const matching = byName.get(entry.name);
    const data = { starterKey: entry.key };
    const row = matching
      ? await tx.category.update({
          where: { userId_id: { userId, id: matching.id } },
          data,
          select: { id: true, name: true, starterKey: true },
        })
      : await tx.category.create({
          data: {
            ...data,
            userId,
            name: entry.name,
            color: entry.color,
            icon: entry.icon,
            parentId: entry.parent ? byKey.get(entry.parent)?.id : undefined,
          },
          select: { id: true, name: true, starterKey: true },
        });
    byKey.set(entry.key, row);
  }
}

export async function readCategoryEvidence(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const [catalog, reviewed] = await Promise.all([
    tx.category.findMany({
      where: { userId, starterKey: { not: null } },
      select: { id: true, starterKey: true },
    }),
    tx.transaction.findMany({
      where: {
        userId,
        categoryOrigin: "MANUAL",
        reviewState: "REVIEWED",
        classification: { in: ["INCOME", "EXPENSE"] },
        status: "POSTED",
        outgoingLinks: { none: { kind: "TRANSFER" } },
        incomingLinks: { none: { kind: "TRANSFER" } },
      },
      orderBy: [{ movementDate: "desc" }, { id: "asc" }],
      take: 1000,
      select: {
        merchantName: true,
        description: true,
        classification: true,
        effectiveCategoryId: true,
      },
    }),
  ]);
  return {
    catalog: new Map(
      catalog.flatMap(({ starterKey, id }) =>
        starterKey ? [[starterKey, id] as const] : [],
      ),
    ),
    reviewed: reviewedCategoryPatterns(
      reviewed.map(({ effectiveCategoryId, ...row }) => ({
        ...row,
        categoryId: effectiveCategoryId,
      })),
    ),
  };
}
