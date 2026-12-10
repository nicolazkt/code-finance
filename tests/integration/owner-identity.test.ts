import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { initializePersonalOwner } from "../../scripts/owner-bootstrap.mts";
import { prepareFixtureOwner } from "../../scripts/fixture-seed.mts";
import {
  bindVerifiedGoogle,
  findAuthorizedAccount,
  ownerHandle,
  verifyBoundOwner,
} from "../../src/server/auth/identity.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import { readOwnerOverview } from "../../src/server/data/owner-overview.mts";
import { runManualSync } from "../../src/server/data/manual-sync.mts";
import { databaseConfig } from "../../src/config/database.mts";
import { authFixture, isolatedPersonalTestUrl } from "../fixtures/auth.mts";

const db = createDatabase(
  isolatedPersonalTestUrl(process.env.CODEFINANCE_TEST_PERSONAL_DATABASE_URL),
);
const synthetic = createDatabase(
  databaseConfig({
    CODEFINANCE_DB_ENV: "test",
    CODEFINANCE_TEST_DATABASE_URL: process.env.CODEFINANCE_TEST_DATABASE_URL,
  }).url,
);

afterAll(async () => {
  await Promise.all([db.$disconnect(), synthetic.$disconnect()]);
});

it("inicializa o perfil pessoal e registra conexões sem promover dados fictícios", async () => {
  const { email, itemId } = authFixture;
  const id = await initializePersonalOwner(db, email, [itemId]);
  expect(await initializePersonalOwner(db, email, [itemId])).toBe(id);
  expect(
    await db.databaseProfile.findUnique({ where: { id: 1 } }),
  ).toMatchObject({ environment: "PERSONAL" });
  expect(await db.user.findUniqueOrThrow({ where: { id } })).toMatchObject({
    authEmail: email,
    googleSubject: null,
  });
  expect(
    await db.bankConnection.findMany({
      where: { userId: id },
      select: { source: true, externalId: true },
    }),
  ).toEqual([{ source: "PLUGGY", externalId: itemId }]);
  await expect(
    initializePersonalOwner(db, "other@example.test", [itemId]),
  ).rejects.toThrow("personal-database-not-isolated");
  await expect(initializePersonalOwner(synthetic, email, [])).rejects.toThrow(
    "db-profile-mismatch",
  );
  await expect(prepareFixtureOwner(db, "personal")).rejects.toThrow(
    "synthetic-data-forbidden",
  );
  await expect(prepareFixtureOwner(db, "development")).rejects.toThrow(
    "db-profile-mismatch",
  );
  expect(await db.user.count()).toBe(1);
});

it("preserva registros anteriores à migration e recusa fixtures no banco pessoal", async () => {
  const { email, itemId } = authFixture;
  const userId = await initializePersonalOwner(db, email, [itemId]);
  expect(
    await db.category.findFirst({
      where: { userId, name: "Categoria anterior à migration" },
    }),
  ).not.toBeNull();
  await expect(db.syncCheckpoint.count()).resolves.toBe(0);
  const fixture = await db.bankConnection.create({
    data: { userId, externalId: "blocking-fixture", source: "FIXTURE" },
  });
  try {
    await expect(initializePersonalOwner(db, email, [itemId])).rejects.toThrow(
      "personal-database-not-isolated",
    );
  } finally {
    await db.bankConnection.delete({ where: { id: fixture.id } });
  }
});

it("bloqueia a sincronização pessoal por padrão e para outro UUID", async () => {
  const { email, itemId } = authFixture;
  const userId = await initializePersonalOwner(db, email, [itemId]);
  const { id } = await db.bankConnection.findFirstOrThrow({
    where: { userId, externalId: itemId },
  });
  const env = {
    PLUGGY_CLIENT_ID: randomUUID(),
    PLUGGY_CLIENT_SECRET: randomUUID(),
    PLUGGY_ITEM_IDS: itemId,
  };
  await expect(runManualSync(db, userId, id, "personal", env)).resolves.toBe(
    "DISABLED",
  );
  await expect(
    runManualSync(db, randomUUID(), id, "personal", {
      ...env,
      CODEFINANCE_ALLOW_REAL_SYNC: "true",
    }),
  ).resolves.toBe("DISABLED");
  expect(await db.syncRun.count({ where: { connectionId: id } })).toBe(0);
});

it("vincula o sub ao proprietário explícito de forma estável, sem cadastrar ou revincular", async () => {
  const { email, subject } = authFixture;
  const owner = await db.user.findUniqueOrThrow({
    where: { handle: ownerHandle },
  });
  expect(
    await bindVerifiedGoogle(db, "personal", {
      email: "other@example.test",
      subject,
    }),
  ).toBeNull();
  expect(
    await bindVerifiedGoogle(db, "personal", { email, subject }),
  ).toMatchObject({ id: owner.id });
  expect(
    await bindVerifiedGoogle(db, "personal", {
      email,
      subject: "different-google-subject",
    }),
  ).toBeNull();
  expect(
    await bindVerifiedGoogle(db, "personal", { email, subject }),
  ).toMatchObject({ id: owner.id });
  const claims = {
    method: "google" as const,
    sessionVersion: 0,
    email,
    ownerId: owner.id,
    googleSubject: subject,
    authenticatedAt: Date.now(),
  };
  expect(await verifyBoundOwner(db, "personal", claims)).toEqual({
    id: owner.id,
  });
  expect(
    await verifyBoundOwner(db, "personal", {
      ...claims,
      ownerId: randomUUID(),
    }),
  ).toBeNull();
  expect(await db.user.count()).toBe(1);
});

it("busca uma conta pelo identificador composto e bloqueia a de outro titular", async () => {
  const user = await synthetic.user.create({
    data: { handle: "auth-account-" + randomUUID() },
  });
  const other = await synthetic.user.create({
    data: { handle: "auth-other-" + randomUUID() },
  });
  const connection = await synthetic.bankConnection.create({
    data: { userId: user.id, externalId: "auth-fixture", source: "FIXTURE" },
  });
  const account = await synthetic.account.create({
    data: {
      userId: user.id,
      connectionId: connection.id,
      type: "BANK",
      externalId: "auth-fixture-account",
    },
  });
  expect(
    await findAuthorizedAccount(synthetic, user.id, account.id),
  ).toMatchObject({ id: account.id });
  expect(
    await findAuthorizedAccount(synthetic, other.id, account.id),
  ).toBeNull();
  const mine = await readOwnerOverview(synthetic, user.id);
  expect(mine).toEqual({
    bankAccounts: 1,
    connections: 1,
    lastSuccessfulSync: null,
    states: [{ availability: "UNKNOWN", count: 1 }],
  });
  const theirs = await readOwnerOverview(synthetic, other.id);
  expect(theirs).toEqual({
    bankAccounts: 0,
    connections: 0,
    lastSuccessfulSync: null,
    states: [],
  });
});
