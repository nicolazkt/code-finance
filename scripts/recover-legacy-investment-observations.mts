import process from "node:process";
import { databaseConfig } from "../src/config/database.mts";
import {
  evaluateLegacyInvestmentObservationRecovery,
  verifyPersistedLegacyObservations,
} from "../src/domain/finance/legacy-observation-recovery.mts";
import { movementDate } from "../src/domain/finance/values.mts";
import type { Prisma, PrismaClient } from "../src/generated/prisma/client.mts";
import {
  assertDatabaseProfile,
  createDatabase,
} from "../src/server/data/database.mts";
import { adminEnvironment } from "./admin-environment.mts";

/**
 * Dry-run (default) and atomic, idempotent recovery script for legacy 2026-12-10
 * `DashboardCatalogObservation` (`step = "INVESTMENTS"`) rows.
 *
 * - Dry-run (default): strictly read-only, zero writes.
 * - Apply (`--apply --confirm-apply`): runs read, 9 integrity checks, idempotent
 *   insert, and post-write row verification inside ONE `Serializable` transaction.
 * - Prints ONLY sanitized integrity booleans, counts, and percentage deltas.
 *   Never prints user emails, IDs, investment names, or monetary values.
 *
 * Usage:
 *   node scripts/recover-legacy-investment-observations.mts --personal --env-file .env.personal
 *   node scripts/recover-legacy-investment-observations.mts --personal --env-file .env.personal --apply --confirm-apply
 */

async function readAndEvaluate(
  client: PrismaClient | Prisma.TransactionClient,
  ownerId: string,
  targetDate: Date,
  referenceDate: Date,
) {
  const [
    investments,
    targetSnapshots,
    referenceSnapshots,
    referenceObservations,
    existingTargetObservations,
    movementsInWindowCount,
  ] = await Promise.all([
    client.investment.findMany({
      where: { userId: ownerId },
      select: { id: true, connectionId: true, status: true },
    }),
    client.investmentSnapshot.findMany({
      where: { userId: ownerId, observedOn: targetDate },
      select: {
        investmentId: true,
        currency: true,
        balance: true,
        positionDate: true,
        catalogToken: true,
      },
    }),
    client.investmentSnapshot.findMany({
      where: { userId: ownerId, observedOn: referenceDate },
      select: {
        investmentId: true,
        currency: true,
        balance: true,
        positionDate: true,
        catalogToken: true,
      },
    }),
    client.dashboardCatalogObservation.findMany({
      where: {
        userId: ownerId,
        step: "INVESTMENTS",
        observedOn: referenceDate,
      },
      select: { connectionId: true, cohort: true, value: true },
    }),
    client.dashboardCatalogObservation.findMany({
      where: {
        userId: ownerId,
        step: "INVESTMENTS",
        observedOn: targetDate,
      },
      select: { connectionId: true, cohort: true, value: true },
    }),
    client.investmentTransaction.count({
      where: {
        userId: ownerId,
        movementDate: {
          gte: targetDate,
          lte: referenceDate,
        },
      },
    }),
  ]);

  return evaluateLegacyInvestmentObservationRecovery({
    targetDate,
    referenceDate,
    investments,
    targetSnapshots,
    referenceSnapshots,
    referenceObservations,
    existingTargetObservations,
    movementsInWindowCount,
  });
}

function isConcurrencyConflict(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = error instanceof Error ? error.message : String(error);
  return (
    code === "P2034" ||
    code === "P2002" ||
    code === "40001" ||
    message.includes("could not serialize access") ||
    message.includes("deadlock detected")
  );
}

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

    if (!apply) {
      const evaluation = await readAndEvaluate(
        db,
        owner.id,
        targetDate,
        referenceDate,
      );
      const toCreate = evaluation.plannedRows.filter(
        (r) => r.action === "create",
      );
      const alreadyPresent = evaluation.plannedRows.filter(
        (r) => r.action === "already-present",
      );
      console.log(
        JSON.stringify(
          {
            mode: "dry-run",
            environment: config.environment,
            targetDay: evaluation.targetDay,
            referenceDay: evaluation.referenceDay,
            ok: evaluation.ok,
            reasons: evaluation.reasons,
            checks: evaluation.checks,
            connectionsEvaluated: evaluation.plannedRows.length,
            toCreateCount: toCreate.length,
            alreadyPresentCount: alreadyPresent.length,
            createdCount: 0,
            verifiedPersistedCount: 0,
            perConnectionSummary: evaluation.plannedRows.map((row, idx) => ({
              connection: `conn_${idx + 1}`,
              action: row.action,
              activePositionCount: row.activePositionCount,
              totalPctDeltaToReference: row.totalPctDeltaToReference,
              maxPositionPctDeltaToReference:
                row.maxPositionPctDeltaToReference,
            })),
          },
          null,
          2,
        ),
      );
      return;
    }

    // Apply mode: read, validate integrity, insert idempotently, and verify persisted rows
    // inside ONE Serializable transaction so concurrent writes cannot invalidate checks.
    const outcome = await db
      .$transaction(
        async (tx) => {
          const evaluation = await readAndEvaluate(
            tx,
            owner.id,
            targetDate,
            referenceDate,
          );
          if (!evaluation.ok) {
            throw new Error(
              `recovery-integrity-check-failed:${evaluation.reasons.join(",")}`,
            );
          }

          const toCreate = evaluation.plannedRows.filter(
            (r) => r.action === "create",
          );
          const alreadyPresent = evaluation.plannedRows.filter(
            (r) => r.action === "already-present",
          );

          let createdCount = 0;
          if (toCreate.length > 0) {
            const result = await tx.dashboardCatalogObservation.createMany({
              data: toCreate.map((row) => ({
                userId: owner.id,
                connectionId: row.connectionId,
                step: "INVESTMENTS",
                observedOn: row.observedOn,
                cohort: row.cohort,
                value: row.value,
              })),
              skipDuplicates: true,
            });
            createdCount = result.count;
          }

          const persisted = await tx.dashboardCatalogObservation.findMany({
            where: {
              userId: owner.id,
              step: "INVESTMENTS",
              observedOn: targetDate,
            },
            select: { connectionId: true, cohort: true, value: true },
          });
          const verification = verifyPersistedLegacyObservations(
            evaluation.plannedRows,
            persisted,
          );
          if (!verification.ok) {
            throw new Error(
              `recovery-post-write-verification-failed:mismatches=${verification.mismatches}`,
            );
          }

          return {
            evaluation,
            toCreateCount: toCreate.length,
            alreadyPresentCount: alreadyPresent.length,
            createdCount,
            verifiedPersistedCount: verification.verifiedCount,
          };
        },
        { isolationLevel: "Serializable", timeout: 15_000 },
      )
      .catch((error) => {
        if (isConcurrencyConflict(error)) {
          throw new Error("recovery-concurrency-conflict-retry-safe");
        }
        throw error;
      });

    console.log(
      JSON.stringify(
        {
          mode: "apply",
          environment: config.environment,
          targetDay: outcome.evaluation.targetDay,
          referenceDay: outcome.evaluation.referenceDay,
          ok: outcome.evaluation.ok,
          reasons: outcome.evaluation.reasons,
          checks: outcome.evaluation.checks,
          connectionsEvaluated: outcome.evaluation.plannedRows.length,
          toCreateCount: outcome.toCreateCount,
          alreadyPresentCount: outcome.alreadyPresentCount,
          createdCount: outcome.createdCount,
          verifiedPersistedCount: outcome.verifiedPersistedCount,
          perConnectionSummary: outcome.evaluation.plannedRows.map(
            (row, idx) => ({
              connection: `conn_${idx + 1}`,
              action: row.action,
              activePositionCount: row.activePositionCount,
              totalPctDeltaToReference: row.totalPctDeltaToReference,
              maxPositionPctDeltaToReference:
                row.maxPositionPctDeltaToReference,
            }),
          ),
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
