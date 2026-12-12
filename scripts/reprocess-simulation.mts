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
import { readExperienceIntelligence } from "../src/server/data/experience-analytics.mts";
import {
  automaticMovementChanges,
  automaticMovementSelect,
  linkAutomaticRefunds,
  listCategoryRules,
  reclassifyHistoryPage,
} from "../src/server/data/financial-categorization.mts";
import { readCategoryEvidence } from "../src/server/data/category-catalog.mts";
import { adminEnvironment } from "./admin-environment.mts";

/**
 * Idempotent dry-run (default) and optional apply script for Financial Intelligence 2.0.
 * Uses the exact same automaticMovementChanges and linkAutomaticRefunds functions
 * as reclassifyHistoryPage to guarantee parity between simulation and apply.
 * Prints ONLY sanitized aggregate metrics (counts, percentages, coverage, states).
 * Never prints descriptions, merchant names, amounts, account names, or user IDs.
 *
 * Usage:
 *   npm run intelligence:simulate
 *   npm run intelligence:simulate -- --personal --env-file .env.personal
 *   npm run intelligence:simulate -- --personal --env-file .env.personal --apply --confirm-apply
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
      select: {
        id: true,
        experiencePreference: { select: { healthTarget: true } },
      },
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
        select: { fromTransactionId: true, toTransactionId: true, kind: true },
      }),
    ]);

    const linkedIds = new Set<string>();
    for (const link of links) {
      linkedIds.add(link.fromTransactionId);
      linkedIds.add(link.toTransactionId);
    }

    // Build an in-memory catalog containing any new starter keys so dry-run
    // matches post-installCategoryCatalog results without writing to the DB.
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

    let manualCategoryPreserved = 0;
    let manualClassificationPreserved = 0;
    let classificationsChanged = 0;
    let categoriesChanged = 0;
    let beforeCategorized = 0;
    let afterCategorized = 0;
    const simulatedReversalIds = new Set<string>();

    const nextMeta = new Map<
      string,
      {
        classification: string;
        classificationOrigin: string;
        categoryOrigin: string;
        categoryReason: string | null;
        reviewState: string;
      }
    >();

    for (const row of rows) {
      const hasLink = linkedIds.has(row.id);
      if (row.categoryOrigin === "MANUAL") manualCategoryPreserved += 1;
      if (row.classificationOrigin === "MANUAL")
        manualClassificationPreserved += 1;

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

      // Uses the EXACT same function as reclassifyHistoryPage for 100% parity
      const changes = automaticMovementChanges(row, rules, simulatedEvidence);
      classificationsChanged += Number(changes.classificationsChanged);
      categoriesChanged += Number(changes.categoriesChanged);

      const nextClass =
        (changes.data.classification as string | undefined) ??
        row.classification;
      const nextClassOrigin =
        (changes.data.classificationOrigin as string | undefined) ??
        row.classificationOrigin;
      const nextReview =
        (changes.data.reviewState as string | undefined) ?? row.reviewState;

      const nextCatId =
        "effectiveCategoryId" in changes.data
          ? (changes.data.effectiveCategoryId as string | null)
          : row.effectiveCategoryId;
      const nextCatOrigin =
        (changes.data.categoryOrigin as string | undefined) ??
        row.categoryOrigin;
      const nextCatReason =
        "categoryReason" in changes.data
          ? (changes.data.categoryReason as string | null)
          : row.categoryReason;

      if (nextClass === "REVERSAL") simulatedReversalIds.add(row.id);

      afterClassifications.push(nextClass);
      if (nextCatId) afterCategorized += 1;
      afterCategoryReasons.push(nextCatReason ?? "NONE");
      nextMeta.set(row.id, {
        classification: nextClass,
        classificationOrigin: nextClassOrigin,
        categoryOrigin: nextCatOrigin,
        categoryReason: nextCatReason,
        reviewState: nextReview,
      });
    }

    // Simulate automatic refund matching using the exact same DB logic (read-only)
    const simulatedRefundLinks = await linkAutomaticRefunds(
      db,
      owner.id,
      [...simulatedReversalIds],
      { dryRun: true, simulatedReversals: simulatedReversalIds },
    );
    const simulatedAutoLinkedRefundIds = new Set(
      simulatedRefundLinks.links.map((l) => l.refundId),
    );

    for (const row of rows) {
      const meta = nextMeta.get(row.id)!;
      const autoLinked = simulatedAutoLinkedRefundIds.has(row.id);
      const finalReview =
        autoLinked && meta.reviewState === "PENDING"
          ? "CLASSIFIED"
          : meta.reviewState;
      afterReviews.push(finalReview);
      afterConfidence.push(
        movementConfidence({
          classification: meta.classification,
          classificationOrigin: meta.classificationOrigin,
          categoryOrigin: meta.categoryOrigin,
          categoryReason: meta.categoryReason,
          reviewState: finalReview,
          hasLink: linkedIds.has(row.id) || autoLinked,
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
      manualPreserved: {
        categories: manualCategoryPreserved,
        classifications: manualClassificationPreserved,
      },
      simulatedChanges: {
        classificationsChanged,
        categoriesChanged,
        refundsLinked: simulatedRefundLinks.linkedCount,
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
      let appliedRefundsLinked = 0;
      do {
        const page = await reclassifyHistoryPage(db, owner.id, { after });
        scanned += page.scanned;
        appliedCategories += page.categoriesChanged;
        appliedClassifications += page.classificationsChanged;
        appliedRefundsLinked += page.refundsLinked;
        after = page.next ?? undefined;
      } while (after);
      report.applied = {
        scanned,
        categoriesChanged: appliedCategories,
        classificationsChanged: appliedClassifications,
        refundsLinked: appliedRefundsLinked,
      };
    }

    // Sanitized health status check (NO monetary values, NO descriptions).
    // Gracefully handles pre-migration read-only dry-runs when additive columns
    // have not yet been applied to the target environment.
    try {
      const intelligence = await readExperienceIntelligence(db, owner.id, {
        healthTarget: owner.experiencePreference?.healthTarget ?? 3,
      });
      report.currentHealthStatus = {
        assessmentState: intelligence.health.assessmentState,
        hasScore: intelligence.health.score !== null,
        hasRange: intelligence.health.scoreRange !== null,
        label: intelligence.health.label,
        comparableMonths: intelligence.health.comparableMonths,
        coverage: intelligence.health.coverage,
        metricsAvailable: intelligence.health.metrics
          .filter((m) => m.value !== null)
          .map((m) => m.key),
        metricsUnavailable: intelligence.health.metrics
          .filter((m) => m.value === null)
          .map((m) => m.key),
        expenseEstimateMethod: intelligence.expenseEstimate.method,
        expenseWindowMonths: intelligence.expenseEstimate.windowMonths,
        hasCardCoverageGap:
          intelligence.expenseEstimate.cardCoverageGapMonthly !== null,
        reserveDenominatorKind:
          intelligence.expenseEstimate.reserveDenominatorKind,
        hasImmediateLiquidity:
          intelligence.expenseEstimate.immediateLiquidity !== null,
        hasConfirmedInvestmentLiquidity:
          intelligence.expenseEstimate.confirmedInvestmentLiquidity !== null,
        hasPotentiallyRedeemable:
          intelligence.expenseEstimate.potentiallyRedeemableLiquidity !== null,
        hasUnknownLiquidity:
          intelligence.expenseEstimate.unknownLiquidityTotal !== null,
        hasLockedInvestments:
          intelligence.expenseEstimate.lockedInvestmentsTotal !== null,
        hasSpendingForecast:
          intelligence.spendingForecast.totalExpected !== null,
        spendingForecastVariableCategories:
          intelligence.spendingForecast.variableBreakdown.length,
        hasSpendingBacktest: intelligence.spendingForecast.backtest !== null,
        obligationsForecastItemsCount:
          intelligence.obligationsForecast.items.length,
        unconfirmedBillsCount:
          intelligence.obligationsForecast.unconfirmedBillsCount,
        unconfirmedLiabilitiesCount:
          intelligence.obligationsForecast.unconfirmedLiabilitiesCount,
        clarificationCounts: {
          unresolvedOutflows:
            intelligence.clarification.unresolvedOutflowsCount,
          unresolvedInflows: intelligence.clarification.unresolvedInflowsCount,
          unlinkedRefunds: intelligence.clarification.unlinkedRefundsCount,
          provisionalExpenses:
            intelligence.clarification.provisionalExpenseCount,
        },
        missingReasonsCount: intelligence.health.missing.length,
      };
    } catch (error) {
      report.currentHealthStatus = {
        schemaPendingMigration: true,
        reason:
          error instanceof Error ? error.name : "pre-migration-schema-mismatch",
      };
    }

    console.log(JSON.stringify(report, null, 2));
  } finally {
    await db.$disconnect();
  }
}

await main();
