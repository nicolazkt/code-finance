import { assertSynthetic, type Environment } from "../src/config/database.mts";
import type { PrismaClient } from "../src/generated/prisma/client.mts";
import { fixtureItems, fixtureUser } from "../tests/fixtures/sync-source.mts";
import { assertDatabaseProfile } from "../src/server/data/database.mts";

export async function prepareFixtureOwner(
  db: PrismaClient,
  environment: Environment,
) {
  assertSynthetic(environment);
  await assertDatabaseProfile(db, environment);
  return db.$transaction(async (tx) => {
    const user = await tx.user.upsert({
      where: { handle: fixtureUser },
      create: { handle: fixtureUser },
      update: {},
    });
    const scope = { userId: user.id };
    for (const externalId of fixtureItems) {
      const key = { ...scope, source: "FIXTURE" as const, externalId };
      await tx.bankConnection.upsert({
        where: { userId_source_externalId: key },
        create: key,
        update: {},
      });
    }
    for (const name of ["Renda fictícia", "Despesas fictícias"]) {
      const key = { ...scope, name };
      await tx.category.upsert({
        where: { userId_name: key },
        create: key,
        update: {},
      });
    }
    const liability = {
      ...scope,
      source: "FIXTURE" as const,
      reference: "fixture-liability",
    };
    await tx.liability.upsert({
      where: { userId_source_reference: liability },
      create: {
        ...liability,
        title: "Obrigação sintética",
        currency: "BRL",
        balance: "320.25",
        principal: "400",
        availability: "AVAILABLE",
      },
      update: {},
    });
    return user.id;
  });
}

export async function linkFixtureTransfer(
  db: PrismaClient,
  userId: string,
  environment: Environment,
) {
  assertSynthetic(environment);
  await assertDatabaseProfile(db, environment);
  await db.$transaction(async (tx) => {
    const candidates = await tx.transaction.findMany({
      where: {
        userId,
        paymentReference: "fixture-transfer",
        account: { connection: { source: "FIXTURE" } },
      },
      select: {
        id: true,
        accountId: true,
        amount: true,
        currency: true,
        originalType: true,
      },
    });
    if (candidates.length !== 2) return;
    const from = candidates.find(
      ({ originalType }) => originalType === "DEBIT",
    );
    const to = candidates.find(({ originalType }) => originalType === "CREDIT");
    if (
      !from ||
      !to ||
      from.accountId === to.accountId ||
      !from.currency ||
      from.currency !== to.currency ||
      !from.amount.isNegative() ||
      !to.amount.isPositive() ||
      !from.amount.negated().equals(to.amount)
    )
      return;
    const key = {
      userId,
      kind: "TRANSFER" as const,
      fromTransactionId: from.id,
      toTransactionId: to.id,
    };
    await tx.transactionLink.upsert({
      where: { userId_kind_fromTransactionId_toTransactionId: key },
      create: key,
      update: {},
    });
    await tx.transaction.updateMany({
      where: {
        userId,
        id: { in: [from.id, to.id] },
        classificationOrigin: { not: "MANUAL" },
      },
      data: {
        classification: "INTERNAL_TRANSFER",
        classificationOrigin: "RULE",
        reviewState: "REVIEWED",
      },
    });
  });
}
