import { assertDatabaseProfile } from "./database.mts";
import { parsePluggyEnv } from "../../config/pluggy-env.mts";
import type { Environment } from "../../config/database.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";
import { PluggyClient } from "../integrations/pluggy/client.mts";
import { synchronizeConnection } from "./synchronization.mts";
import { isoDay } from "../../domain/finance/values.mts";

export function manualSyncConfig(
  environment: Environment,
  env: Record<string, string | undefined>,
) {
  if (environment !== "personal" || env.CODEFINANCE_ALLOW_REAL_SYNC !== "true")
    return null;
  try {
    return parsePluggyEnv(env);
  } catch {
    return null;
  }
}

export async function runManualSync(
  db: PrismaClient,
  userId: string,
  connectionId: string,
  environment: Environment,
  env: Record<string, string | undefined>,
) {
  const config = manualSyncConfig(environment, env);
  if (!config) return "DISABLED";
  await assertDatabaseProfile(db, environment);
  const connection = await db.bankConnection.findFirst({
    where: {
      id: connectionId,
      userId,
      source: "PLUGGY",
      externalId: { in: config.itemIds },
    },
    select: { id: true },
  });
  if (!connection) return "DISABLED";
  const result = await synchronizeConnection(
    db,
    { userId, connectionId },
    { kind: "PLUGGY", client: new PluggyClient(config) },
    environment,
    { through: isoDay(new Date()), budgetMs: 45_000, transactionMs: 20_000 },
    env.CODEFINANCE_ALLOW_REAL_SYNC,
  );
  return result.state;
}
