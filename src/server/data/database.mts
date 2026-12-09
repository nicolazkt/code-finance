import { PrismaPg } from "@prisma/adapter-pg";
import type { Environment } from "../../config/database.mts";
import { PrismaClient } from "../../generated/prisma/client.mts";

export function createDatabase(url: string) {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url,
      max: 4,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 10000,
    }),
    log: [],
  });
}

export const profileName = {
  development: "DEVELOPMENT",
  test: "TEST",
  demo: "DEMO",
  personal: "PERSONAL",
} as const;

export async function assertDatabaseProfile(
  db: PrismaClient,
  environment: Environment,
) {
  const profile = await db.databaseProfile.findUnique({
    where: { id: 1 },
    select: { environment: true },
  });
  if (profile?.environment !== profileName[environment])
    throw new Error("db-profile-mismatch");
}
