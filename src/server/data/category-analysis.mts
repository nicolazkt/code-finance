import type { PrismaClient } from "../../generated/prisma/client.mts";
import {
  categoryAnalysis,
  type CategoryPeriod,
} from "../../domain/finance/category-analysis.mts";
import { readFlowRows } from "./financial-flow.mts";
import { listCategories } from "./financial-workspace.mts";

export async function readCategoryAnalysis(
  db: PrismaClient,
  userId: string,
  period: CategoryPeriod,
  categories: Awaited<ReturnType<typeof listCategories>>,
) {
  const historyStart = new Date(
    Math.min(period.priorFrom.valueOf(), period.historyFrom.valueOf()),
  );
  const rows = await db.$transaction(
    (tx) =>
      readFlowRows(
        tx,
        userId,
        { currency: "BRL", movementDate: { gte: historyStart } },
        period.to,
      ),
    { isolationLevel: "RepeatableRead", timeout: 10000 },
  );
  return categoryAnalysis(rows, categories, period);
}
