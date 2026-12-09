import { afterAll, beforeEach, expect, it } from "vitest";
import { initializeDevelopmentOwner } from "../../scripts/owner-bootstrap.mts";
import { verifyBoundOwner } from "../../src/server/auth/identity.mts";
import { reserveLoginAttempt } from "../../src/server/auth/login-attempts.mts";
import {
  authenticateOwner,
  setOwnerPassword,
} from "../../src/server/auth/native.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import { authFixture, isolatedNativeTestUrl } from "../fixtures/auth.mts";

const db = createDatabase(
  isolatedNativeTestUrl(process.env.CODEFINANCE_TEST_NATIVE_DATABASE_URL),
);
const { email, secret } = authFixture;
const password = "confirmed synthetic phrase for integration";
const settings = {
  environment: "development" as const,
  secret,
  allowed: new Set([email]),
};

beforeEach(async () => {
  await db.loginAttempt.deleteMany();
});
afterAll(() => db.$disconnect());

it("autentica o proprietário provisionado e revoga as claims ao alterar a senha", async () => {
  const id = await initializeDevelopmentOwner(db, email, password);
  const login = (input: unknown) =>
    authenticateOwner(db, settings, input, null);
  const owner = await login({ email, password });
  expect(owner).toMatchObject({ id, email });
  if (!owner) throw new Error("owner login unavailable");
  const claims = {
    method: "credentials" as const,
    ownerId: id,
    email,
    sessionVersion: owner.sessionVersion,
    authenticatedAt: Date.now(),
  };
  expect(await verifyBoundOwner(db, "development", claims)).toEqual({ id });
  expect(await login({ email, password: password + "!" })).toBeNull();
  expect(await login({ email })).toBeNull();
  expect(await login({ email: "unlisted@example.test", password })).toBeNull();
  expect(
    await authenticateOwner(
      db,
      { ...settings, allowed: new Set(["missing@example.test"]) },
      { email: "missing@example.test", password },
      null,
    ),
  ).toBeNull();
  expect(
    await authenticateOwner(
      db,
      { ...settings, allowed: new Set() },
      { email, password },
      null,
    ),
  ).toBeNull();
  await setOwnerPassword(db, "development", email, password + " new");
  expect(await verifyBoundOwner(db, "development", claims)).toBeNull();
  expect(await login({ email, password })).toBeNull();
});

it("reserva concorrentemente só oito tentativas por identidade e reabre após expirar", async () => {
  const reserve = () => reserveLoginAttempt(db, secret, email, "192.0.2.10");
  const results = await Promise.all(Array.from({ length: 13 }, reserve));
  expect(results.filter(Boolean)).toHaveLength(8);
  expect(await reserve()).toBe(false);
  const counts = await db.loginAttempt.findMany({
    select: { bucket: true, attempts: true },
  });
  expect(counts).toHaveLength(3);
  expect(
    counts.every((row) => row.attempts === 8 && !row.bucket.includes(email)),
  ).toBe(true);
  await db.loginAttempt.updateMany({ data: { expiresAt: new Date(0) } });
  expect(await reserve()).toBe(true);
});
