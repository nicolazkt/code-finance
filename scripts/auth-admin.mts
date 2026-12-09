import process from "node:process";
import { databaseConfig, loadLocalEnv } from "../src/config/database.mts";
import { createDatabase } from "../src/server/data/database.mts";
import { setOwnerPassword } from "../src/server/auth/native.mts";
import { promptForPassword } from "./hidden-password.mts";
import { applyMigrations, assertMigrationTarget } from "./migrate-database.mts";
import {
  bootstrapItemIds,
  bootstrapOwnerSettings,
  initializeDevelopmentOwner,
  initializePersonalOwner,
} from "./owner-bootstrap.mts";

const safeCodes = new Set([
  "db-environment-required",
  "db-url-required",
  "db-host-mismatch",
  "db-profile-mismatch",
  "db-tls-required",
  "invalid-db-url",
  "invalid-local-env",
  "migration-target-mismatch",
  "direct-url-required",
  "owner-email-not-authorized",
  "invalid-owner-item-ids",
  "owner-already-configured",
  "personal-database-not-isolated",
  "unmanaged-database",
  "migration-error",
  "explicit-owner-confirmation-required",
  "wrong-owner-environment",
  "interactive-terminal-required",
  "password-entry-cancelled",
  "invalid-password-length",
  "password-confirmation-mismatch",
  "owner-not-provisioned",
]);

async function main() {
  const [command, confirmation, ...extra] = process.argv.slice(2);
  if (
    extra.length ||
    (command === "personal"
      ? confirmation !== "--confirm-empty-personal"
      : command === "development"
        ? confirmation !== "--confirm-development-owner"
        : command === "password"
          ? confirmation !== "--confirm-password-change"
          : true)
  ) {
    throw new Error("explicit-owner-confirmation-required");
  }
  loadLocalEnv();
  const config = databaseConfig(process.env);
  if (
    process.env.VERCEL_ENV === "preview" ||
    (command === "password"
      ? config.environment !== "development" &&
        config.environment !== "personal"
      : config.environment !== command)
  ) {
    throw new Error("wrong-owner-environment");
  }
  const email = bootstrapOwnerSettings(process.env);
  const password = command === "personal" ? null : await promptForPassword();
  const itemIds =
    command === "personal" ? bootstrapItemIds(process.env.PLUGGY_ITEM_IDS) : [];
  const db = createDatabase(
    command === "personal" ? config.directUrl : config.url,
  );
  try {
    if (command === "password" && password !== null) {
      await setOwnerPassword(db, config.environment, email, password);
      console.log(JSON.stringify({ status: "owner-password-updated" }));
      return;
    }
    if (command === "personal") {
      await assertMigrationTarget(db, "personal");
      applyMigrations(config.directUrl);
    }
    if (command === "personal") {
      const ownerId = await initializePersonalOwner(db, email, itemIds);
      console.log(
        JSON.stringify({
          status: "personal-ready",
          ownerId,
          configuredConnections: itemIds.length,
        }),
      );
    } else {
      if (password === null) throw new Error("interactive-terminal-required");
      await initializeDevelopmentOwner(db, email, password);
      console.log(JSON.stringify({ status: "development-owner-ready" }));
    }
  } finally {
    await db.$disconnect();
  }
}

try {
  await main();
} catch (error) {
  const code =
    error instanceof Error &&
    (safeCodes.has(error.message) || /^P\d{4}$/.test(error.message))
      ? error.message
      : "owner-bootstrap-failed";
  console.error(JSON.stringify({ status: "failed", code }));
  process.exitCode = 1;
}
