import process from "node:process";
import { databaseConfig } from "../src/config/database.mts";
import { adminEnvironment } from "./admin-environment.mts";
import { createDatabase } from "../src/server/data/database.mts";
import { setOwnerPassword } from "../src/server/auth/native.mts";
import { promptForPassword } from "./hidden-password.mts";
import { applyMigrations, assertMigrationTarget } from "./migrate-database.mts";
import {
  bootstrapItemIds,
  bootstrapOwnerSettings,
  assertPersonalIsolation,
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
  "invalid-personal-env-file",
  "invalid-admin-options",
  "explicit-personal-environment-required",
]);

async function main() {
  const [command, confirmation, ...extra] = process.argv.slice(2);
  if (
    command === "personal"
      ? confirmation !== "--confirm-empty-personal"
      : command === "development"
        ? confirmation !== "--confirm-development-owner"
        : command === "password"
          ? confirmation !== "--confirm-password-change"
          : true
  ) {
    throw new Error("explicit-owner-confirmation-required");
  }
  const env = adminEnvironment(extra, { personal: command === "personal" });
  const config = databaseConfig(env);
  if (
    command === "password"
      ? config.environment !== "development" &&
        config.environment !== "personal"
      : config.environment !== command
  ) {
    throw new Error("wrong-owner-environment");
  }
  const email = bootstrapOwnerSettings(env);
  const password = command === "personal" ? null : await promptForPassword();
  const itemIds =
    command === "personal" ? bootstrapItemIds(env.PLUGGY_ITEM_IDS) : [];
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
      const initialized = await assertMigrationTarget(db, "personal");
      if (initialized) await assertPersonalIsolation(db, email);
      applyMigrations(config.directUrl);
    }
    if (command === "personal") {
      await initializePersonalOwner(db, email, itemIds);
      console.log(
        JSON.stringify({
          status: "personal-ready",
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
