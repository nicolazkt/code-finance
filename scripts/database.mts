import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import {
  assertReal,
  assertSynthetic,
  databaseConfig,
  loadLocalEnv,
} from "../src/config/database.mts";
import { parsePluggyEnv } from "../src/config/pluggy-env.mts";
import {
  assertDatabaseProfile,
  createDatabase,
  profileName,
} from "../src/server/data/database.mts";
import {
  synchronizeConnection,
  type SyncSource,
} from "../src/server/data/synchronization.mts";
import { PluggyClient } from "../src/server/integrations/pluggy/client.mts";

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
  "sync-date-in-future",
  "use-explicit-owner",
  "fixture-owner-missing",
  "credentials-not-configured",
  "connection-not-authorized",
  "no-authorized-connections",
]);

async function main() {
  const command = z
    .enum(["migrate", "check", "seed", "fixtures", "real"])
    .parse(process.argv[2]);
  if (process.env.CODEFINANCE_DB_ENV !== "test") loadLocalEnv();
  if (
    command === "real" &&
    (process.env.CODEFINANCE_DB_ENV !== "personal" ||
      process.env.CODEFINANCE_ALLOW_REAL_SYNC !== "true")
  ) {
    throw new Error("real-sync-disabled");
  }

  const config = databaseConfig(process.env);
  if (command === "seed" || command === "fixtures" || command === "migrate")
    assertSynthetic(config.environment);
  if (command === "real")
    assertReal(config.environment, process.env.CODEFINANCE_ALLOW_REAL_SYNC);

  const db = createDatabase(
    command === "migrate" ? config.directUrl : config.url,
  );
  try {
    if (command === "migrate") {
      const tables = await db.$queryRaw<{ table_name: string }[]>`
        SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      `;
      const names = new Set(tables.map(({ table_name }) => table_name));
      if (names.has("DatabaseProfile")) {
        const profile = await db.databaseProfile.findUnique({
          where: { id: 1 },
        });
        if (profile) await assertDatabaseProfile(db, config.environment);
        else if (
          !names.has("_prisma_migrations") ||
          !names.has("User") ||
          (await db.user.count()) !== 0
        ) {
          throw new Error("unmanaged-database");
        }
      } else if ([...names].some((name) => name !== "_prisma_migrations")) {
        throw new Error("unmanaged-database");
      }

      const cli = fileURLToPath(
        new URL("../node_modules/prisma/build/index.js", import.meta.url),
      );
      const migration = spawnSync(
        process.execPath,
        [cli, "migrate", "deploy"],
        {
          env: { ...process.env, CODEFINANCE_MIGRATION_URL: config.directUrl },
          encoding: "utf8",
        },
      );
      if (migration.status !== 0) {
        const code =
          (migration.stdout + migration.stderr).match(/\bP\d{4}\b/)?.[0] ??
          "migration-error";
        console.error(JSON.stringify({ status: "failed", code }));
        process.exitCode = 1;
        return;
      }
      await db.databaseProfile.upsert({
        where: { id: 1 },
        create: { id: 1, environment: profileName[config.environment] },
        update: {},
      });
      await assertDatabaseProfile(db, config.environment);
      console.log(
        JSON.stringify({
          status: "migrations-applied",
          environment: config.environment,
        }),
      );
      return;
    }

    await assertDatabaseProfile(db, config.environment);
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
      const identity = z.uuid().safeParse(process.env.CODEFINANCE_SYNC_USER_ID);
      if (!identity.success) throw new Error("use-explicit-owner");
      const credentials = parsePluggyEnv(process.env);
      if (!credentials) throw new Error("credentials-not-configured");
      userId = identity.data;
      allowedItems = credentials.itemIds;
      source = { kind: "PLUGGY", client: new PluggyClient(credentials) };
      through = new Date().toISOString().slice(0, 10);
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
        through: process.env.CODEFINANCE_SYNC_THROUGH,
        initialDays: process.env.CODEFINANCE_HISTORY_DAYS,
        overlapDays: process.env.CODEFINANCE_OVERLAP_DAYS,
        maxCalls: process.env.CODEFINANCE_SYNC_MAX_CALLS,
        maxCatalogPages: process.env.CODEFINANCE_SYNC_MAX_CATALOG_PAGES,
        budgetMs: process.env.CODEFINANCE_SYNC_BUDGET_MS,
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
          process.env.CODEFINANCE_ALLOW_REAL_SYNC,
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
    error instanceof Error && allowedErrors.has(error.message)
      ? error.message
      : "database-command-failed";
  console.error(JSON.stringify({ status: "failed", code }));
  process.exitCode = 1;
}
