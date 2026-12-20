import process from "node:process";
import { databaseConfig } from "../src/config/database.mts";
import { evaluateLegacyInvestmentObservationRecovery } from "../src/domain/finance/legacy-observation-recovery.mts";
import { movementDate } from "../src/domain/finance/values.mts";
import {
  assertDatabaseProfile,
  createDatabase,
} from "../src/server/data/database.mts";
import { adminEnvironment } from "./admin-environment.mts";

/**
 * Dry-run (default) and idempotent recovery script for legacy 2026-12-10
 * `DashboardCatalogObservation` (`step = "INVESTMENTS"`) rows.
 *
 * Strictly prints ONLY sanitized integrity booleans, counts, and percentage deltas.
 * Never prints user emails, IDs, investment names, or monetary values.
 * Never writes unless BOTH `--apply` and `--confirm-apply` are passed explicitly.
 *
 * Usage:
 *   node scripts/recover-legacy-investment-observations.mts --personal --env-file .env.personal
 *   node scripts/recover-legacy-investment-observations.mts --personal --env-file .env.personal --apply --confirm-apply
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

  const targetDate = movementDate("2026-12-10");
  const referenceDate = movementDate("2026-12-11");

  try {
    await assertDatabaseProfile(db, config.environment);
    const owner = await db.user.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (!owner) {
      console.log(
        JSON.stringify(
          { status: "no-owner", environment: config.environment },
          null,
          2,
        ),
      );
      return;
    }

    const [
      investments,
      targetSnapshots,
      referenceSnapshots,
      referenceObservations,
      existingTargetObservations,
      movementsInWindowCount,
    ] = await Promise.all([
      db.investment.findMany({
        where: { userId: owner.id },
        select: { id: true, connectionId: true, status: true },
      }),
      db.investmentSnapshot.findMany({
        where: { userId: owner.id, observedOn: targetDate },
        select: {
          investmentId: true,
          currency: true,
          balance: true,
          positionDate: true,
          catalogToken: true,
        },
      }),
      db.investmentSnapshot.findMany({
        where: { userId: owner.id, observedOn: referenceDate },
        select: {
          investmentId: true,
          currency: true,
          balance: true,
          positionDate: true,
          catalogToken: true,
        },
      }),
      db.dashboardCatalogObservation.findMany({
        where: {
          userId: owner.id,
          step: "INVESTMENTS",
          observedOn: referenceDate,
        },
        select: { connectionId: true, cohort: true, value: true },
      }),
      db.dashboardCatalogObservation.findMany({
        where: {
          userId: owner.id,
          step: "INVESTMENTS",
          observedOn: targetDate,
        },
        select: { connectionId: true, cohort: true, value: true },
      }),
      db.investmentTransaction.count({
        where: {
          userId: owner.id,
          movementDate: {
            gte: targetDate,
            lte: referenceDate,
          },
        },
      }),
    ]);

    const evaluation = evaluateLegacyInvestmentObservationRecovery({
      targetDate,
      referenceDate,
      investments,
      targetSnapshots,
      referenceSnapshots,
      referenceObservations,
      existingTargetObservations,
      movementsInWindowCount,
    });

    const toCreate = evaluation.plannedRows.filter(
      (r) => r.action === "create",
    );
    const alreadyPresent = evaluation.plannedRows.filter(
      (r) => r.action === "already-present",
    );

    let createdCount = 0;
    if (apply) {
      if (!evaluation.ok) {
        throw new Error(
          `recovery-integrity-check-failed:${evaluation.reasons.join(",")}`,
        );
      }
      if (toCreate.length > 0) {
        const result = await db.$transaction(
          async (tx) =>
            tx.dashboardCatalogObservation.createMany({
              data: toCreate.map((row) => ({
                userId: owner.id,
                connectionId: row.connectionId,
                step: "INVESTMENTS",
                observedOn: row.observedOn,
                cohort: row.cohort,
                value: row.value,
              })),
              skipDuplicates: true,
            }),
          { isolationLevel: "RepeatableRead", timeout: 15_000 },
        );
        createdCount = result.count;
      }
    }

    console.log(
      JSON.stringify(
        {
          mode: apply ? "apply" : "dry-run",
          environment: config.environment,
          targetDay: evaluation.targetDay,
          referenceDay: evaluation.referenceDay,
          ok: evaluation.ok,
          reasons: evaluation.reasons,
          checks: evaluation.checks,
          connectionsEvaluated: evaluation.plannedRows.length,
          toCreateCount: toCreate.length,
          alreadyPresentCount: alreadyPresent.length,
          createdCount,
          perConnectionSummary: evaluation.plannedRows.map((row, idx) => ({
            connection: `conn_${idx + 1}`,
            action: row.action,
            activePositionCount: row.activePositionCount,
            totalPctDeltaToReference: row.totalPctDeltaToReference,
            maxPositionPctDeltaToReference: row.maxPositionPctDeltaToReference,
          })),
        },
        null,
        2,
      ),
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
