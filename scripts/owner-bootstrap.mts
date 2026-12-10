import { z } from "zod";
import { parseAllowedEmails } from "../src/config/auth.mts";
import { emailAddress } from "../src/validation/credentials.mts";
import type { Prisma, PrismaClient } from "../src/generated/prisma/client.mts";
import { ownerHandle } from "../src/server/auth/identity.mts";
import { hashPassword } from "../src/server/auth/password.mts";
import { assertDatabaseProfile } from "../src/server/data/database.mts";

export function bootstrapOwnerSettings(
  env: Readonly<Record<string, string | undefined>>,
) {
  const email = emailAddress.safeParse(env.CODEFINANCE_OWNER_EMAIL);
  const allowed = parseAllowedEmails(env.CODEFINANCE_ALLOWED_EMAILS);
  if (!email.success || !allowed?.has(email.data))
    throw new Error("owner-email-not-authorized");
  return email.data;
}

export function bootstrapItemIds(raw: string | undefined) {
  if (!raw?.trim()) return [];
  const ids = [...new Set(raw.split(",").map((id) => id.trim().toLowerCase()))];
  if (!z.array(z.guid()).min(1).max(5).safeParse(ids).success)
    throw new Error("invalid-owner-item-ids");
  return ids;
}

async function provisionOwner(tx: Prisma.TransactionClient, email: string) {
  const owner = await tx.user.upsert({
    where: { handle: ownerHandle },
    create: { handle: ownerHandle, authEmail: email },
    update: {},
    select: { id: true, authEmail: true },
  });
  if (owner.authEmail !== email) throw new Error("owner-already-configured");
  return owner.id;
}

export async function initializeDevelopmentOwner(
  db: PrismaClient,
  email: string,
  password?: string,
) {
  await assertDatabaseProfile(db, "development");
  const passwordHash =
    password === undefined ? null : await hashPassword(password);
  return db.$transaction(async (tx) => {
    const id = await provisionOwner(tx, email);
    if (passwordHash !== null) {
      await tx.user.update({
        where: { id },
        data: { passwordHash, sessionVersion: { increment: 1 } },
        select: { id: true },
      });
    }
    return id;
  });
}

export async function initializePersonalOwner(
  db: PrismaClient,
  email: string,
  itemIds: string[],
) {
  return db.$transaction(async (tx) => {
    const profile = await tx.databaseProfile.findUnique({ where: { id: 1 } });
    if (profile && profile.environment !== "PERSONAL")
      throw new Error("db-profile-mismatch");

    await assertPersonalIsolation(tx, email, !profile);
    const registered = await tx.databaseProfile.upsert({
      where: { id: 1 },
      create: { id: 1, environment: "PERSONAL" },
      update: {},
    });
    if (registered.environment !== "PERSONAL")
      throw new Error("db-profile-mismatch");
    const userId = await provisionOwner(tx, email);
    for (const externalId of itemIds) {
      const key = { userId, source: "PLUGGY" as const, externalId };
      await tx.bankConnection.upsert({
        where: { userId_source_externalId: key },
        create: key,
        update: {},
      });
    }
    return userId;
  });
}

export async function assertPersonalIsolation(
  tx: Prisma.TransactionClient,
  email: string,
  requireEmpty = false,
) {
  const [unexpected, fixtures, liabilities] = await Promise.all([
    tx.user.count({
      where: requireEmpty
        ? {}
        : {
            OR: [
              { handle: { not: ownerHandle } },
              { authEmail: { not: email } },
              { authEmail: null },
            ],
          },
    }),
    tx.bankConnection.count({ where: { source: "FIXTURE" } }),
    tx.liability.count({ where: { source: "FIXTURE" } }),
  ]);
  if (unexpected || fixtures || liabilities)
    throw new Error("personal-database-not-isolated");
}
