import type { Prisma, PrismaClient } from "../../generated/prisma/client.mts";
import type { Environment } from "../../config/database.mts";
import { assertDatabaseProfile } from "../data/database.mts";
import type { GoogleIdentity, OwnerClaims } from "./policy.mts";

export const ownerHandle = "codefinance-owner";

export async function bindVerifiedGoogle(
  db: PrismaClient,
  environment: Environment,
  identity: GoogleIdentity,
) {
  await assertDatabaseProfile(db, environment);
  const owner = { handle: ownerHandle, authEmail: identity.email };
  await db.user.updateMany({
    where: { ...owner, googleSubject: null },
    data: { googleSubject: identity.subject },
  });
  return db.user.findFirst({
    where: { ...owner, googleSubject: identity.subject },
    select: { id: true, authEmail: true },
  });
}

export async function verifyBoundOwner(
  db: PrismaClient,
  environment: Environment,
  identity: OwnerClaims,
) {
  await assertDatabaseProfile(db, environment);
  return db.user.findFirst({
    where: {
      id: identity.ownerId,
      handle: ownerHandle,
      authEmail: identity.email,
      sessionVersion: identity.sessionVersion,
      ...(identity.method === "google"
        ? { googleSubject: identity.googleSubject }
        : { passwordHash: { not: null } }),
    },
    select: { id: true },
  });
}

export async function findAuthorizedAccount(
  db: Prisma.TransactionClient,
  ownerId: string,
  accountId: string,
) {
  return db.account.findUnique({
    where: { userId_id: { userId: ownerId, id: accountId } },
  });
}
