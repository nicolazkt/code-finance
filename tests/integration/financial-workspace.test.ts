import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { databaseConfig } from "../../src/config/database.mts";
import type { FinancialClass } from "../../src/generated/prisma/client.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import {
  addCategory,
  addStarterCategories,
  linkTransfer,
  renameCategory,
  saveReview,
  unlinkTransfer,
} from "../../src/server/data/financial-decisions.mts";
import {
  effectiveDecision,
  getAccount,
  getTransaction,
  listTransactions,
  readBill,
} from "../../src/server/data/financial-workspace.mts";
import { runManualSync } from "../../src/server/data/manual-sync.mts";
import { storeTransactions } from "../../src/server/data/financial-records.mts";
import { seedDevelopmentWorkspace } from "../../scripts/financial-workspace-fixtures.mts";
import type { TransactionFilters } from "../../src/validation/financial-workspace.mts";

const db = createDatabase(
  databaseConfig({ ...process.env, CODEFINANCE_DB_ENV: "test" }).url,
);
async function createOwner() {
  const owner = await db.user.create({
    data: { handle: "financial-fixture-" + randomUUID() },
  });
  const connection = await db.bankConnection.create({
    data: { userId: owner.id, source: "FIXTURE", externalId: "workspace" },
  });
  const account = (type: string, externalId: string) =>
    db.account.create({
      data: {
        userId: owner.id,
        connectionId: connection.id,
        externalId,
        type,
        currency: "BRL",
        balance: type === "BANK" ? "-130.05" : null,
      },
    });
  return {
    userId: owner.id,
    connection,
    bank: await account("BANK", "bank"),
    other: await account("BANK", "other"),
    card: await account("CREDIT", "card"),
  };
}
let mine: Awaited<ReturnType<typeof createOwner>>;
let unrelated: Awaited<ReturnType<typeof createOwner>>;
const settings: TransactionFilters = {
  from: "2026-12-01",
  to: "2026-12-31",
  order: "newest",
};
const civil = new Date("2026-12-09");
beforeAll(async () => {
  [mine, unrelated] = await Promise.all([createOwner(), createOwner()]);
});
afterAll(() => db.$disconnect());

function entry(
  account: { id: string; userId: string },
  description: string,
  amount: string,
  classification: FinancialClass,
  currency = "BRL",
) {
  return db.transaction.create({
    data: {
      userId: account.userId,
      accountId: account.id,
      externalId: randomUUID(),
      movementDate: civil,
      description,
      amount,
      classification,
      currency,
    },
  });
}

it("isola contas e filtra com paginação por data e UUID, mantendo totais por moeda e sem duplicar a fatura", async () => {
  expect(
    await getAccount(db, unrelated.userId, mine.bank.id, false),
  ).toBeNull();
  expect(
    (
      await getAccount(db, mine.userId, mine.bank.id, false)
    )?.balance?.toFixed(),
  ).toBe("-130.05");
  await entry(mine.bank, "Salário dezembro", "500", "INCOME");
  await entry(mine.bank, "Câmbio recebido", "30", "INCOME", "USD");
  const market = await entry(mine.bank, "Mercado local", "-40", "EXPENSE");
  await entry(mine.card, "Compra parcelada", "105", "EXPENSE");
  await entry(mine.bank, "Pagamento do cartão", "-105", "BILL_PAYMENT");
  await entry(unrelated.bank, "Movimento de outro titular", "999", "INCOME");
  const result = await listTransactions(db, mine.userId, settings, 2);
  expect(result.items).toHaveLength(2);
  expect(result.totals).toEqual([
    { currency: "BRL", income: "500", expense: "145", result: "355" },
    { currency: "USD", income: "30", expense: "0", result: "30" },
  ]);
  const later = await listTransactions(
    db,
    mine.userId,
    { ...settings, after: result.next! },
    2,
  );
  expect(later.items).toHaveLength(2);
  expect(
    later.items.some(({ id }) => result.items.some((row) => row.id === id)),
  ).toBe(false);
  const filtered = await listTransactions(db, mine.userId, {
    ...settings,
    q: "mercado",
    account: mine.bank.id,
    classification: "EXPENSE",
    review: "PENDING",
    institution: mine.connection.id,
  });
  expect(filtered.items.map(({ id }) => id)).toEqual([market.id]);
});

it("cria e renomeia categorias, protege a revisão e preserva a decisão na reimportação", async () => {
  await addStarterCategories(db, mine.userId);
  await addStarterCategories(db, mine.userId);
  expect(
    await db.category.count({
      where: { userId: mine.userId, name: "Alimentação" },
    }),
  ).toBe(1);
  const category = await addCategory(db, mine.userId, "Categoria de teste");
  expect(
    await renameCategory(db, unrelated.userId, category.id, "Bloqueada"),
  ).toBe(false);
  expect(await renameCategory(db, mine.userId, category.id, "Mercado")).toBe(
    true,
  );
  const row = await entry(
    mine.bank,
    "Revisão importada",
    "-10",
    "UNCLASSIFIED",
  );
  const input = {
    id: row.id,
    category: category.id,
    classification: "EXPENSE" as const,
    review: "REVIEWED" as const,
  };
  expect(await saveReview(db, unrelated.userId, input)).toBe(false);
  expect(await saveReview(db, mine.userId, input)).toBe(true);
  await db.$transaction((tx) =>
    storeTransactions(tx, mine.bank, [
      {
        id: row.externalId,
        date: "2026-12-09",
        amount: -10,
        currencyCode: "BRL",
        description: "Origem atualizada",
        category: "Mercado original",
      },
    ]),
  );
  expect(await getTransaction(db, mine.userId, row.id)).toMatchObject({
    effectiveCategory: { name: "Mercado" },
    originalCategory: "Mercado original",
    classification: "EXPENSE",
    reviewState: "REVIEWED",
  });
  const filtered = await listTransactions(db, mine.userId, {
    ...settings,
    category: category.id,
  });
  expect(filtered.items.map(({ id }) => id)).toEqual([row.id]);
  expect(await saveReview(db, mine.userId, { ...input, category: "" })).toBe(
    true,
  );
  expect(
    (await getTransaction(db, mine.userId, row.id))?.effectiveCategory,
  ).toBeNull();
});

it("impede transferências simultâneas conflitantes e desfaz sem apagar movimentos", async () => {
  const payer = await entry(
    mine.bank,
    "Transferência saída",
    "-200",
    "UNCLASSIFIED",
  );
  const other = await entry(
    mine.other,
    "Transferência entrada",
    "200",
    "UNCLASSIFIED",
  );
  const candidate = await entry(
    mine.other,
    "Candidato alternativo",
    "200",
    "UNCLASSIFIED",
  );
  const foreign = await entry(
    unrelated.other,
    "Outro titular",
    "200",
    "UNCLASSIFIED",
  );
  expect(await linkTransfer(db, mine.userId, payer.id, foreign.id)).toBe(false);
  const results = await Promise.all([
    linkTransfer(db, mine.userId, payer.id, other.id),
    linkTransfer(db, mine.userId, payer.id, candidate.id),
  ]);
  expect(results.filter(Boolean)).toHaveLength(1);
  const active = await getTransaction(db, mine.userId, payer.id);
  if (!active) throw new Error("fixture missing");
  expect(effectiveDecision(active)).toEqual({
    classification: "INTERNAL_TRANSFER",
    review: "REVIEWED",
  });
  const link = active.outgoingLinks[0];
  expect(await unlinkTransfer(db, unrelated.userId, payer.id, link.id)).toBe(
    false,
  );
  expect(await unlinkTransfer(db, mine.userId, payer.id, link.id)).toBe(true);
  expect(await getTransaction(db, mine.userId, payer.id)).toMatchObject({
    classification: "UNCLASSIFIED",
  });
});

it("lê somente a fatura do cartão titular e preserva dados ausentes e parcelamento", async () => {
  const bill = await db.creditCardBill.create({
    data: {
      userId: mine.userId,
      accountId: mine.card.id,
      externalId: "partially-known",
      currency: "BRL",
    },
  });
  const installment = await entry(
    mine.card,
    "Parcela associada",
    "120",
    "EXPENSE",
  );
  await db.transaction.update({
    where: { id: installment.id },
    data: {
      billId: bill.id,
      installmentNumber: 2,
      totalInstallments: 3,
      billForecastDate: "2026-12",
    },
  });
  expect(
    await readBill(db, unrelated.userId, mine.card.id, bill.id),
  ).toBeNull();
  expect(await readBill(db, mine.userId, mine.bank.id, bill.id)).toBeNull();
  expect(await readBill(db, mine.userId, mine.card.id, bill.id)).toMatchObject({
    bill: { totalAmount: null, minimumPayment: null, payments: [] },
    rows: [
      {
        installmentNumber: 2,
        totalInstallments: 3,
        billForecastDate: "2026-12",
      },
    ],
  });
});

it("bloqueia sincronização no desenvolvimento e seed no pessoal ou em perfil incompatível", async () => {
  const env = {
    CODEFINANCE_ALLOW_REAL_SYNC: "true",
    PLUGGY_CLIENT_ID: "synthetic",
    PLUGGY_CLIENT_SECRET: "synthetic",
    PLUGGY_ITEM_IDS: "10000000-0000-4000-8000-000000000001",
  };
  expect(
    await runManualSync(
      db,
      mine.userId,
      mine.connection.id,
      "development",
      env,
    ),
  ).toBe("DISABLED");
  expect(
    await runManualSync(db, mine.userId, mine.connection.id, "personal", {}),
  ).toBe("DISABLED");
  await expect(
    runManualSync(db, mine.userId, mine.connection.id, "personal", env),
  ).rejects.toThrow("db-profile-mismatch");
  await expect(seedDevelopmentWorkspace(db, "personal")).rejects.toThrow(
    "development-fixtures-only",
  );
  await expect(seedDevelopmentWorkspace(db, "development")).rejects.toThrow(
    "db-profile-mismatch",
  );
});
