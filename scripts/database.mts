import process from "node:process";
import { z } from "zod";

import {
  assertReal,
  assertSynthetic,
  databaseConfig,
} from "../src/config/database.mts";
import { parsePluggyEnv } from "../src/config/pluggy-env.mts";
import { currentBrazilianDay, isoDay } from "../src/domain/finance/values.mts";
import {
  assertDatabaseProfile,
  createDatabase,
} from "../src/server/data/database.mts";
import {
  synchronizeConnection,
  type SyncSource,
} from "../src/server/data/synchronization.mts";
import { PluggyClient } from "../src/server/integrations/pluggy/client.mts";

import {
  assertMigrationTarget,
  applyMigrations,
  initializeDatabaseProfile,
} from "./migrate-database.mts";
import { adminEnvironment } from "./admin-environment.mts";
import {
  assertPersonalIsolation,
  bootstrapOwnerSettings,
} from "./owner-bootstrap.mts";
import { ownerHandle } from "../src/server/auth/identity.mts";

const allowedErrors = new Set([
  "invalid-local-env",
  "db-environment-required",
  "db-url-required",
  "test-db-url-required",
  "invalid-db-url",
  "isolated-test-db-required",
  "db-host-mismatch",
  "db-tls-required",
  "unexpected-development-database",
  "migration-target-mismatch",
  "direct-url-required",
  "synthetic-data-forbidden",
  "real-sync-disabled",
  "db-profile-mismatch",
  "unmanaged-database",
  "migration-error",
  "sync-date-in-future",
  "fixture-owner-missing",
  "credentials-not-configured",
  "connection-not-authorized",
  "no-authorized-connections",
  "invalid-personal-env-file",
  "invalid-admin-options",
  "explicit-personal-environment-required",
  "wrong-owner-environment",
  "personal-database-not-isolated",
  "owner-not-provisioned",
  "owner-email-not-authorized",
]);

async function main() {
  const command = z
    .enum(["migrate", "migrate-personal", "check", "seed", "fixtures", "real"])
    .parse(process.argv[2]);
  const env = adminEnvironment(process.argv.slice(3), {
    personal: command === "real" || command === "migrate-personal",
  });
  if (
    command === "real" &&
    (env.CODEFINANCE_DB_ENV !== "personal" ||
      env.CODEFINANCE_ALLOW_REAL_SYNC !== "true")
  ) {
    throw new Error("real-sync-disabled");
  }

  const config = databaseConfig(env);
  if (command === "seed" || command === "fixtures" || command === "migrate")
    assertSynthetic(config.environment);
  if (command === "real")
    assertReal(config.environment, env.CODEFINANCE_ALLOW_REAL_SYNC);

  const db = createDatabase(
    command === "migrate" || command === "migrate-personal"
      ? config.directUrl
      : config.url,
  );
  try {
    if (command === "migrate") {
      await assertMigrationTarget(db, config.environment);
      applyMigrations(config.directUrl);
      await initializeDatabaseProfile(db, config.environment);
      console.log(
        JSON.stringify({
          status: "migrations-applied",
          environment: config.environment,
        }),
      );
      return;
    }

    await assertDatabaseProfile(db, config.environment);
    if (command === "migrate-personal") {
      const email = bootstrapOwnerSettings(env);
      await assertMigrationTarget(db, "personal");
      await assertPersonalIsolation(db, email);
      applyMigrations(config.directUrl);
      console.log(
        JSON.stringify({
          status: "migrations-applied",
          environment: "personal",
        }),
      );
      return;
    }
    if (command === "check") {
      const [server] = await db.$queryRaw<
        { version: string }[]
      >`SELECT current_setting('server_version_num') AS version`;
      console.log(
        JSON.stringify({
          status: "ready",
          postgresMajor: Math.floor(Number(server.version) / 10000),
          environment: config.environment,
        }),
      );
      return;
    }

    let source: SyncSource;
    let allowedItems: string[];
    let userId: string;
    let through: string;
    if (command === "real") {
      const email = bootstrapOwnerSettings(env);
      await assertPersonalIsolation(db, email);
      const owner = await db.user.findFirst({
        where: {
          handle: ownerHandle,
          authEmail: email,
          passwordHash: { not: null },
        },
        select: { id: true },
      });
      if (!owner) throw new Error("owner-not-provisioned");
      const credentials = parsePluggyEnv(env);
      if (!credentials) throw new Error("credentials-not-configured");
      userId = owner.id;
      allowedItems = credentials.itemIds;
      source = { kind: "PLUGGY", client: new PluggyClient(credentials) };
      through = isoDay(currentBrazilianDay());
    } else {
      const { fixtureItems, fixtureSource, fixtureUser, fixtureThrough } =
        await import("../tests/fixtures/sync-source.mts");
      if (command === "seed") {
        const { prepareFixtureOwner } = await import("./fixture-seed.mts");
        userId = await prepareFixtureOwner(db, config.environment);
      } else {
        const user = await db.user.findUnique({
          where: { handle: fixtureUser },
          select: { id: true },
        });
        if (!user) throw new Error("fixture-owner-missing");
        userId = user.id;
      }
      source = fixtureSource();
      allowedItems = fixtureItems;
      through = fixtureThrough;
    }

    const requested = z
      .object({
        through: z.iso.date().default(through),
        initialDays: z.coerce.number().int().min(1).max(1096).default(90),
        overlapDays: z.coerce.number().int().min(1).max(30).default(7),
        maxCalls: z.coerce.number().int().min(1).max(2000).default(100),
        maxCatalogPages: z.coerce.number().int().min(1).max(500).default(100),
        budgetMs: z.coerce.number().int().min(100).max(300_000).default(55000),
      })
      .parse({
        through: env.CODEFINANCE_SYNC_THROUGH,
        initialDays: env.CODEFINANCE_HISTORY_DAYS,
        overlapDays: env.CODEFINANCE_OVERLAP_DAYS,
        maxCalls: env.CODEFINANCE_SYNC_MAX_CALLS,
        maxCatalogPages: env.CODEFINANCE_SYNC_MAX_CATALOG_PAGES,
        budgetMs: env.CODEFINANCE_SYNC_BUDGET_MS,
      });

    const connections = await db.bankConnection.findMany({
      where: { userId, source: source.kind, externalId: { in: allowedItems } },
      select: { id: true },
      orderBy: { externalId: "asc" },
    });
    if (connections.length === 0) throw new Error("no-authorized-connections");
    const results = [];
    for (const connection of connections) {
      results.push(
        await synchronizeConnection(
          db,
          { userId, connectionId: connection.id },
          source,
          config.environment,
          requested,
          env.CODEFINANCE_ALLOW_REAL_SYNC,
        ),
      );
    }
    if (
      source.kind === "FIXTURE" &&
      results.every((result) => result.state === "SUCCEEDED")
    ) {
      const { linkFixtureTransfer } = await import("./fixture-seed.mts");
      await linkFixtureTransfer(db, userId, config.environment);
    }
    console.log(
      JSON.stringify(
        { environment: config.environment, source: source.kind, results },
        null,
        2,
      ),
    );
    if (results.some((result) => result.state !== "SUCCEEDED"))
      process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

try {
  await main();
} catch (error) {
  const code =
    error instanceof Error &&
    (allowedErrors.has(error.message) || /^P\d{4}$/.test(error.message))
      ? error.message
      : "database-command-failed";
  console.error(JSON.stringify({ status: "failed", code }));
  process.exitCode = 1;
}
