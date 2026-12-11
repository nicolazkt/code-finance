import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { databaseConfig } from "../../src/config/database.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import { listManualSyncConnections } from "../../src/server/data/manual-sync.mts";

const db = createDatabase(
  databaseConfig({ ...process.env, CODEFINANCE_DB_ENV: "test" }).url,
);
afterAll(() => db.$disconnect());

it("seleciona para o lote somente UUIDs do titular, da Pluggy e da lista privada", async () => {
  const owner = await db.user.create({
    data: { handle: `sync-owner-${randomUUID()}` },
  });
  const other = await db.user.create({
    data: { handle: `sync-owner-${randomUUID()}` },
  });
  const approvedItem = randomUUID();
  const approvedSecondItem = randomUUID();
  const fixtureItem = randomUUID();
  const connections = await db.bankConnection.createManyAndReturn({
    data: [
      { userId: owner.id, source: "PLUGGY", externalId: approvedItem },
      { userId: owner.id, source: "PLUGGY", externalId: approvedSecondItem },
      { userId: owner.id, source: "PLUGGY", externalId: randomUUID() },
      { userId: owner.id, source: "FIXTURE", externalId: fixtureItem },
      { userId: other.id, source: "PLUGGY", externalId: approvedItem },
    ],
  });
  const env = {
    CODEFINANCE_ALLOW_REAL_SYNC: "true",
    PLUGGY_CLIENT_ID: "synthetic",
    PLUGGY_CLIENT_SECRET: "synthetic",
    PLUGGY_ITEM_IDS: [approvedItem, approvedSecondItem, fixtureItem].join(","),
  };

  const expected = connections
    .filter(
      (row) =>
        row.userId === owner.id &&
        (row.externalId === approvedItem ||
          row.externalId === approvedSecondItem),
    )
    .map((row) => row.id)
    .sort();

  const selected = await listManualSyncConnections(
    db,
    owner.id,
    "personal",
    env,
  );
  expect(selected).toEqual(expected.map((id) => ({ id })));
  expect(await listManualSyncConnections(db, owner.id, "test", env)).toEqual(
    [],
  );
  expect(
    await listManualSyncConnections(db, owner.id, "personal", {
      ...env,
      CODEFINANCE_ALLOW_REAL_SYNC: "false",
    }),
  ).toEqual([]);
});
