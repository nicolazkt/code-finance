import process from "node:process";
import { databaseConfig } from "../src/config/database.mts";
import { categoryCatalog } from "../src/domain/finance/category-catalog.mts";
import {
  confidenceMeta,
  movementConfidence,
  type ConfidenceLevel,
} from "../src/domain/finance/classification-confidence.mts";
import {
  assertDatabaseProfile,
  createDatabase,
} from "../src/server/data/database.mts";
import {
  automaticMovementDecision,
  automaticMovementSelect,
  listCategoryRules,
  reclassifyHistoryPage,
} from "../src/server/data/financial-categorization.mts";
import { readCategoryEvidence } from "../src/server/data/category-catalog.mts";
import { adminEnvironment } from "./admin-environment.mts";

/**
 * Idempotent dry-run (default) and optional apply script for Financial Intelligence 2.0.
 * Prints ONLY sanitized aggregate metrics (counts, percentages, coverage, states).
 * Never prints descriptions, merchant names, amounts, account names, or user IDs.
 *
 * Usage:
 *   npm run intelligence:simulate                       (development dry-run)
 *   npm run intelligence:simulate -- --personal         (personal dry-run, read-only)
 *   npm run intelligence:simulate -- --personal --apply --confirm-apply  (authorized apply)
 */
async function main() {
  const args = process.argv.slice(2);
  const personal = args.includes("--personal");
  const apply = args.includes("--apply") && args.includes("--confirm-apply");
  const envArgs = args.filter(
    (arg) =>
      arg !== "--personal" && arg !== "--apply" && arg !== "--confirm-apply",
  );

  const env = adminEnvironment(envArgs, { personal });
  const config = databaseConfig(env);
  const db = createDatabase(config.url);

  try {
    await assertDatabaseProfile(db, config.environment);
    const owner = await db.user.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (!owner) {
      console.log(
        JSON.stringify(
          { environment: config.environment, status: "no-owner" },
          null,
          2,
        ),
      );
      return;
    }

    const [rows, rules, dbEvidence, links] = await Promise.all([
      db.transaction.findMany({
        where: { userId: owner.id },
        select: automaticMovementSelect,
        orderBy: { id: "asc" },
      }),
      listCategoryRules(db, owner.id, true),
      readCategoryEvidence(db, owner.id),
      db.transactionLink.findMany({
        where: { userId: owner.id },
        select: { fromTransactionId: true, toTransactionId: true },
      }),
    ]);

    const linkedIds = new Set<string>();
    for (const link of links) {
      linkedIds.add(link.fromTransactionId);
      linkedIds.add(link.toTransactionId);
    }

    // Build an in-memory catalog containing any new starter keys (such as
    // other-expenses and third-party-payments) so dry-run accurately reflects
    // post-catalog-install results without writing to the database.
    const simulatedCatalog = new Map(dbEvidence.catalog);
    for (const entry of categoryCatalog) {
      if (!simulatedCatalog.has(entry.key)) {
        simulatedCatalog.set(entry.key, `starter:${entry.key}`);
      }
    }
    const simulatedEvidence = {
      catalog: simulatedCatalog,
      reviewed: dbEvidence.reviewed,
    };

    const countBy = (items: readonly string[]) => {
      const out: Record<string, number> = {};
      for (const item of items) out[item] = (out[item] ?? 0) + 1;
      return out;
    };

    const beforeClassifications: string[] = [];
    const afterClassifications: string[] = [];
    const beforeReviews: string[] = [];
    const afterReviews: string[] = [];
    const beforeConfidence: ConfidenceLevel[] = [];
    const afterConfidence: ConfidenceLevel[] = [];
    const afterCategoryReasons: string[] = [];

    let manualPreserved = 0;
    let classificationsChanged = 0;
    let categoriesChanged = 0;
    let beforeCategorized = 0;
    let afterCategorized = 0;

    for (const row of rows) {
      const hasLink = linkedIds.has(row.id);
      const isManualClass = row.classificationOrigin === "MANUAL";
      const isManualCat = row.categoryOrigin === "MANUAL";
      if (isManualClass || isManualCat) manualPreserved += 1;

      beforeClassifications.push(row.classification);
      beforeReviews.push(row.reviewState);
      if (row.effectiveCategoryId) beforeCategorized += 1;
      beforeConfidence.push(
        movementConfidence({
          classification: row.classification,
          classificationOrigin: row.classificationOrigin,
          categoryOrigin: row.categoryOrigin,
          categoryReason: row.categoryReason,
          reviewState: row.reviewState,
          hasLink,
        }),
      );

      const decision = automaticMovementDecision(row, rules, simulatedEvidence);

      const nextClass = isManualClass
        ? row.classification
        : decision.financial.classification;
      const nextClassOrigin = isManualClass
        ? row.classificationOrigin
        : decision.financial.classificationOrigin;
      const nextReview = isManualClass
        ? row.reviewState
        : decision.financial.reviewState;

      const nextCatId = isManualCat
        ? row.effectiveCategoryId
        : decision.category.effectiveCategoryId;
      const nextCatOrigin = isManualCat
        ? row.categoryOrigin
        : decision.category.categoryOrigin;
      const nextCatReason = isManualCat
        ? row.categoryReason
        : decision.category.categoryReason;

      if (
        !isManualClass &&
        (nextClass !== row.classification || nextReview !== row.reviewState)
      ) {
        classificationsChanged += 1;
      }
      if (!isManualCat && nextCatId !== row.effectiveCategoryId) {
        categoriesChanged += 1;
      }

      afterClassifications.push(nextClass);
      afterReviews.push(nextReview);
      if (nextCatId) afterCategorized += 1;
      afterCategoryReasons.push(nextCatReason ?? "NONE");
      afterConfidence.push(
        movementConfidence({
          classification: nextClass,
          classificationOrigin: nextClassOrigin,
          categoryOrigin: nextCatOrigin,
          categoryReason: nextCatReason,
          reviewState: nextReview,
          hasLink,
        }),
      );
    }

    const total = rows.length;
    const beforeUnclassified = beforeClassifications.filter(
      (c) => c === "UNCLASSIFIED",
    ).length;
    const afterUnclassified = afterClassifications.filter(
      (c) => c === "UNCLASSIFIED",
    ).length;
    const beforePending = beforeReviews.filter((r) => r === "PENDING").length;
    const afterPending = afterReviews.filter((r) => r === "PENDING").length;

    const mapConfidence = (list: ConfidenceLevel[]) => {
      const counts = countBy(list);
      return Object.fromEntries(
        (Object.keys(confidenceMeta) as ConfidenceLevel[]).map((key) => [
          key,
          counts[key] ?? 0,
        ]),
      );
    };

    const report: Record<string, unknown> = {
      mode: apply ? "apply" : "dry-run",
      environment: config.environment,
      totalTransactions: total,
      existingRules: rules.length,
      existingLinks: links.length,
      manualDecisionsPreserved: manualPreserved,
      simulatedChanges: {
        classificationsChanged,
        categoriesChanged,
      },
      before: {
        classifications: countBy(beforeClassifications),
        reviews: countBy(beforeReviews),
        confidence: mapConfidence(beforeConfidence),
        categorizedCount: beforeCategorized,
        classifiedPercent:
          total > 0
            ? Math.round(((total - beforeUnclassified) / total) * 100)
            : 0,
        pendingPercent:
          total > 0 ? Math.round((beforePending / total) * 100) : 0,
      },
      after: {
        classifications: countBy(afterClassifications),
        reviews: countBy(afterReviews),
        confidence: mapConfidence(afterConfidence),
        categoryReasons: countBy(afterCategoryReasons),
        categorizedCount: afterCategorized,
        classifiedPercent:
          total > 0
            ? Math.round(((total - afterUnclassified) / total) * 100)
            : 0,
        pendingPercent:
          total > 0 ? Math.round((afterPending / total) * 100) : 0,
      },
    };

    if (apply) {
      let after: string | undefined;
      let scanned = 0;
      let appliedCategories = 0;
      let appliedClassifications = 0;
      do {
        const page = await reclassifyHistoryPage(db, owner.id, { after });
        scanned += page.scanned;
        appliedCategories += page.categoriesChanged;
        appliedClassifications += page.classificationsChanged;
        after = page.next ?? undefined;
      } while (after);
      report.applied = {
        scanned,
        categoriesChanged: appliedCategories,
        classificationsChanged: appliedClassifications,
      };
    }

    console.log(JSON.stringify(report, null, 2));
  } finally {
    await db.$disconnect();
  }
}

await main();
