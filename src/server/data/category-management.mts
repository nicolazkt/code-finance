import type { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.mts";
import { commonCategoryRuleSeed } from "../../domain/finance/categorization.mts";
import type { categoryInput } from "../../validation/financial-workspace.mts";
import { lockCategoryCatalog } from "./category-catalog.mts";

export function saveCategoryDetails(
  db: PrismaClient,
  userId: string,
  { id, ...data }: z.infer<typeof categoryInput>,
) {
  return db.$transaction(async (tx) => {
    await lockCategoryCatalog(tx, userId);
    if (data.parentId) {
      if (data.parentId === id) return false;
      const [parent, children] = await Promise.all([
        tx.category.findFirst({
          where: { userId, id: data.parentId, parentId: null },
          select: { id: true },
        }),
        id ? tx.category.count({ where: { userId, parentId: id } }) : 0,
      ]);
      if (!parent || children) return false;
    }
    if (id) {
      const result = await tx.category.updateMany({
        where: { userId, id },
        data,
      });
      return result.count === 1;
    }
    await tx.category.create({
      data: { userId, ...data },
      select: { id: true },
    });
    return true;
  });
}

export async function selectionRuleSeed(
  db: PrismaClient,
  userId: string,
  ids: readonly string[],
) {
  const rows = await db.transaction.findMany({
    where: { userId, id: { in: [...ids] } },
    orderBy: { id: "asc" },
    select: { originalCategory: true, description: true, merchantName: true },
  });
  if (rows.length !== ids.length) return null;
  return commonCategoryRuleSeed(rows);
}
