import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Environment } from "../src/config/database.mts";
import type { PrismaClient } from "../src/generated/prisma/client.mts";
import {
  assertDatabaseProfile,
  profileName,
} from "../src/server/data/database.mts";

const managedTables = new Set([
  "_prisma_migrations",
  "DatabaseProfile",
  "User",
  "ExperiencePreference",
  "DismissedInsight",
  "LoginAttempt",
  "BankConnection",
  "Account",
  "Transaction",
  "Category",
  "CategorizationRule",
  "TransactionLink",
  "CreditCardBill",
  "BillPayment",
  "Investment",
  "InvestmentTransaction",
  "Liability",
  "BalanceSnapshot",
  "InvestmentSnapshot",
  "DashboardCatalogObservation",
  "SyncRun",
  "SyncCheckpoint",
  "MonthlyBudget",
  "BudgetCategoryLimit",
  "FinancialGoal",
  "GoalContribution",
  "AutomationPreference",
  "WealthHistorySnapshot",
  "SubscriptionOverride",
  "AppNotification",
  "PushSubscriptionRecord",
  "NotificationDelivery",
  "NanceConversation",
  "NanceMessage",
  "NanceUsageQuota",
]);

export async function assertMigrationTarget(
  db: PrismaClient,
  environment: Environment,
) {
  const rows = await db.$queryRaw<{ table_name: string }[]>`
    SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  `;
  const tables = new Set(rows.map(({ table_name }) => table_name));
  if ([...tables].some((table) => !managedTables.has(table)))
    throw new Error("unmanaged-database");
  if (tables.has("DatabaseProfile")) {
    const profile = await db.databaseProfile.findUnique({ where: { id: 1 } });
    if (profile) {
      await assertDatabaseProfile(db, environment);
      return true;
    }
    if (
      tables.has("_prisma_migrations") &&
      tables.has("User") &&
      [...tables].every((table) => managedTables.has(table)) &&
      (await db.user.count()) === 0
    )
      return false;
  }
  if ([...tables].some((table) => table !== "_prisma_migrations"))
    throw new Error("unmanaged-database");
  return false;
}

export function applyMigrations(directUrl: string) {
  const cli = fileURLToPath(
    new URL("../node_modules/prisma/build/index.js", import.meta.url),
  );
  const migration = spawnSync(process.execPath, [cli, "migrate", "deploy"], {
    env: { ...process.env, CODEFINANCE_MIGRATION_URL: directUrl },
    encoding: "utf8",
  });
  if (migration.status !== 0) {
    const code =
      ((migration.stdout ?? "") + (migration.stderr ?? "")).match(
        /\bP\d{4}\b/,
      )?.[0] ?? "migration-error";
    throw new Error(code);
  }
}

export async function initializeDatabaseProfile(
  db: PrismaClient,
  environment: Environment,
) {
  await db.databaseProfile.upsert({
    where: { id: 1 },
    create: { id: 1, environment: profileName[environment] },
    update: {},
  });
  await assertDatabaseProfile(db, environment);
}
