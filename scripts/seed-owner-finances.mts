import { databaseConfig, loadLocalEnv } from "../src/config/database.mts";
import { createDatabase } from "../src/server/data/database.mts";
import { seedDevelopmentWorkspace } from "./financial-workspace-fixtures.mts";

try {
  if (
    process.argv.length !== 3 ||
    process.argv[2] !== "--confirm-development-fixtures"
  )
    throw new Error("explicit-fixtures-confirmation-required");
  loadLocalEnv();
  const config = databaseConfig(process.env);
  if (config.environment !== "development")
    throw new Error("development-fixtures-only");
  const db = createDatabase(config.url);
  try {
    await seedDevelopmentWorkspace(db, config.environment);
    console.log(JSON.stringify({ status: "development-owner-fixtures-ready" }));
  } finally {
    await db.$disconnect();
  }
} catch (error) {
  const expected = new Set([
    "explicit-fixtures-confirmation-required",
    "development-fixtures-only",
    "fixture-owner-not-provisioned",
    "db-profile-mismatch",
  ]);
  console.error(
    JSON.stringify({
      status: "failed",
      code:
        error instanceof Error && expected.has(error.message)
          ? error.message
          : "workspace-fixtures-failed",
    }),
  );
  process.exitCode = 1;
}
