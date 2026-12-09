import type { Environment } from "../../config/database.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";
import { credentialsInput } from "../../validation/credentials.mts";
import { assertDatabaseProfile } from "../data/database.mts";
import { ownerHandle } from "./identity.mts";
import { reserveLoginAttempt } from "./login-attempts.mts";
import { hashPassword, verifyPassword } from "./password.mts";

export async function authenticateOwner(
  db: PrismaClient,
  settings: {
    environment: Environment;
    allowed: ReadonlySet<string>;
    secret: string;
  },
  input: unknown,
  origin: string | null,
) {
  const credentials = credentialsInput.safeParse(input);
  if (!credentials.success) return null;
  const { email, password } = credentials.data;
  await assertDatabaseProfile(db, settings.environment);
  if (!(await reserveLoginAttempt(db, settings.secret, email, origin)))
    return null;

  const owner = await db.user.findFirst({
    where: { handle: ownerHandle, authEmail: email },
    select: { id: true, passwordHash: true, sessionVersion: true },
  });
  const allowed = settings.allowed.has(email);
  const valid = await verifyPassword(
    password,
    allowed ? (owner?.passwordHash ?? null) : null,
  );
  return valid && allowed && owner
    ? { id: owner.id, email, sessionVersion: owner.sessionVersion }
    : null;
}

export async function setOwnerPassword(
  db: PrismaClient,
  environment: Environment,
  email: string,
  password: string,
) {
  await assertDatabaseProfile(db, environment);
  const passwordHash = await hashPassword(password);
  const result = await db.user.updateMany({
    where: { handle: ownerHandle, authEmail: email },
    data: { passwordHash, sessionVersion: { increment: 1 } },
  });
  if (result.count !== 1) throw new Error("owner-not-provisioned");
}
