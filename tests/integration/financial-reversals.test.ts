import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { databaseConfig } from "../../src/config/database.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import {
  linkRefund,
  readRefundReview,
  unlinkRefund,
} from "../../src/server/data/financial-reversals.mts";
import { listTransactions } from "../../src/server/data/financial-workspace.mts";

const db = createDatabase(
  databaseConfig({ ...process.env, CODEFINANCE_DB_ENV: "test" }).url,
);
afterAll(() => db.$disconnect());

it("liga estorno parcial, rejeita excesso e titular alheio e atualiza o fluxo do extrato", async () => {
  const owner = await db.user.create({ data: { handle: randomUUID() } });
  const other = await db.user.create({ data: { handle: randomUUID() } });
  const connection = await db.bankConnection.create({
    data: { userId: owner.id, source: "FIXTURE", externalId: randomUUID() },
  });
  const account = await db.account.create({
    data: {
      userId: owner.id,
      connectionId: connection.id,
      type: "CREDIT",
      externalId: randomUUID(),
    },
  });
  const add = (
    day: string,
    classification: "EXPENSE" | "REVERSAL",
    amount: string,
    status = "POSTED",
  ) =>
    db.transaction.create({
      data: {
        userId: owner.id,
        accountId: account.id,
        externalId: randomUUID(),
        movementDate: new Date(day),
        classification,
        amount,
        status,
        currency: "BRL",
      },
    });
  const original = await add("2026-04-02", "EXPENSE", "100");
  const refund = await add("2026-04-03", "REVERSAL", "-40");
  const extra = await add("2026-04-04", "REVERSAL", "-65");
  await add("2026-04-04", "EXPENSE", "500", "PENDING");
  expect(await linkRefund(db, other.id, refund.id, original.id)).toBe(false);
  expect(
    (await readRefundReview(db, owner.id, refund.id))?.candidates.map(
      (row) => row.id,
    ),
  ).toEqual([original.id]);
  expect(await linkRefund(db, owner.id, refund.id, original.id)).toBe(true);
  expect(await linkRefund(db, owner.id, extra.id, original.id)).toBe(false);

  const filters = {
    from: "2026-04-01",
    to: "2026-04-30",
    order: "newest" as const,
  };
  expect((await listTransactions(db, owner.id, filters)).totals).toEqual([
    { currency: "BRL", income: null, expense: "60", result: "-60" },
  ]);
  const link = (await readRefundReview(db, owner.id, refund.id))?.link;
  expect(link?.original.id).toBe(original.id);
  expect(await unlinkRefund(db, other.id, refund.id, link!.id)).toBe(false);
  expect(await unlinkRefund(db, owner.id, refund.id, link!.id)).toBe(true);
  expect(
    (await listTransactions(db, owner.id, filters)).totals[0]?.expense,
  ).toBe("100");
});
