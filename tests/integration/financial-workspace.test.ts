import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { databaseConfig } from "../../src/config/database.mts";
import { dashboardRange } from "../../src/domain/finance/dashboard.mts";
import type { FinancialClass } from "../../src/generated/prisma/client.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import { updateBalanceInvestmentTreatment } from "../../src/server/data/account-wealth.mts";
import { saveCategoryDetails } from "../../src/server/data/category-management.mts";
import { readFinanceDashboard } from "../../src/server/data/finance-dashboard.mts";
import {
  assignTransactionsBatch,
  findBillPaymentEvidence,
  reclassifyHistoryPage,
  saveCategoryRule,
} from "../../src/server/data/financial-categorization.mts";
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
      status: "POSTED",
    },
  });
}

it("restringe o dashboard ao titular e aos dias realmente observados", async () => {
  const viewer = await createOwner();
  const outsider = await createOwner();
  await db.account.update({
    where: { id: viewer.bank.id },
    data: { availability: "AVAILABLE", balance: "90.12" },
  });
  await db.balanceSnapshot.create({
    data: {
      userId: viewer.userId,
      accountId: viewer.bank.id,
      currency: "BRL",
      observedOn: civil,
      balance: "90.12",
    },
  });
  const ours = await entry(
    viewer.bank,
    "Receita sintética própria",
    "12.34",
    "INCOME",
  );
  const theirs = await entry(
    outsider.bank,
    "Receita sintética de outro titular",
    "9999",
    "INCOME",
  );
  await db.transaction.updateMany({
    where: { id: { in: [ours.id, theirs.id] } },
    data: { status: "POSTED" },
  });
  const data = await readFinanceDashboard(
    db,
    viewer.userId,
    dashboardRange("month", new Date("2026-12-20T15:00:00Z")),
  );
  expect(data.balances).toEqual({ value: "90.12", known: 1, omitted: 1 });
  expect(data.flow.period.income).toBe("12.34");
  expect(data.recent.map((row) => row.id)).toEqual([ours.id]);
  expect(data.timeline).toEqual([]);
  expect(data.wealth).toMatchObject({ value: "90.12", dateFrom: civil });
});

it("persiste o tratamento apenas para a conta bancária do titular e permite remover a decisão", async () => {
  expect(
    await updateBalanceInvestmentTreatment(
      db,
      unrelated.userId,
      mine.bank.id,
      "INCLUDES",
    ),
  ).toBe(false);
  expect(
    await updateBalanceInvestmentTreatment(
      db,
      mine.userId,
      mine.card.id,
      "EXCLUDES",
    ),
  ).toBe(false);
  expect(
    await updateBalanceInvestmentTreatment(
      db,
      mine.userId,
      mine.bank.id,
      "INCLUDES",
    ),
  ).toBe(true);
  expect(await getAccount(db, mine.userId, mine.bank.id, false)).toMatchObject({
    balanceInvestmentTreatment: "INCLUDES",
  });
  expect(
    await updateBalanceInvestmentTreatment(db, mine.userId, mine.bank.id, null),
  ).toBe(true);
  expect(await getAccount(db, mine.userId, mine.bank.id, false)).toMatchObject({
    balanceInvestmentTreatment: null,
  });
});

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
    { currency: "USD", income: "30", expense: null, result: "30" },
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

it("aplica regras do titular na importação e preserva categoria manual vazia", async () => {
  const category = await addCategory(db, mine.userId, "Padaria de teste");
  const rule = {
    name: "Padaria por origem",
    categoryId: category.id,
    priority: 100,
    enabled: true,
    merchantName: "Padaria União",
    originalCategory: "Mercados",
    description: null,
    operationType: null,
  };
  expect(await saveCategoryRule(db, unrelated.userId, rule)).toBe(false);
  expect(await saveCategoryRule(db, mine.userId, rule)).toBe(true);
  const imported = {
    id: "categorized-fixture",
    date: "2026-11-09",
    amount: -10,
    type: "DEBIT",
    currencyCode: "BRL",
    merchant: { name: "PADARIA UNIAO" },
    category: "Mercados",
  };
  const synchronize = (account: typeof mine.bank) =>
    db.$transaction((tx) => storeTransactions(tx, account, [imported]));
  await synchronize(mine.bank);
  await synchronize(unrelated.bank);
  const getImported = (account: typeof mine.bank) =>
    db.transaction.findUniqueOrThrow({
      where: {
        userId_accountId_externalId: {
          userId: account.userId,
          accountId: account.id,
          externalId: imported.id,
        },
      },
      select: {
        id: true,
        categoryOrigin: true,
        effectiveCategoryId: true,
        merchantName: true,
        originalCategory: true,
        classification: true,
      },
    });
  const row = await getImported(mine.bank);
  expect(row).toMatchObject({
    categoryOrigin: "RULE",
    effectiveCategoryId: category.id,
    merchantName: imported.merchant.name,
    originalCategory: imported.category,
    classification: "EXPENSE",
  });
  expect(await getImported(unrelated.bank)).toMatchObject({
    categoryOrigin: "NONE",
    effectiveCategoryId: null,
  });
  const manual = {
    id: row.id,
    classification: "EXPENSE" as const,
    review: "REVIEWED" as const,
  };
  expect(await saveReview(db, mine.userId, { ...manual, category: "" })).toBe(
    true,
  );
  await synchronize(mine.bank);
  expect(await getImported(mine.bank)).toMatchObject({
    categoryOrigin: "MANUAL",
    effectiveCategoryId: null,
    classification: "EXPENSE",
  });
  expect(
    await saveReview(db, mine.userId, { ...manual, category: "automatic" }),
  ).toBe(true);
  expect(await getImported(mine.bank)).toMatchObject({
    categoryOrigin: "RULE",
    effectiveCategoryId: category.id,
    classification: "EXPENSE",
  });
});

it("protege a hierarquia do titular e conserva sugestões explicáveis na importação", async () => {
  const owner = await createOwner();
  await addStarterCategories(db, owner.userId);
  const [food, groceries] = await Promise.all([
    db.category.findUniqueOrThrow({
      where: {
        userId_starterKey: { userId: owner.userId, starterKey: "food" },
      },
    }),
    db.category.findUniqueOrThrow({
      where: {
        userId_starterKey: { userId: owner.userId, starterKey: "groceries" },
      },
    }),
  ]);
  const style = { color: "teal" as const, icon: "cart" as const };
  expect(groceries.parentId).toBe(food.id);
  expect(
    await saveCategoryDetails(db, unrelated.userId, {
      id: groceries.id,
      name: "Mercado sintético",
      parentId: food.id,
      ...style,
    }),
  ).toBe(false);
  expect(
    await saveCategoryDetails(db, owner.userId, {
      id: food.id,
      name: "Sem ciclo",
      parentId: groceries.id,
      ...style,
    }),
  ).toBe(false);
  expect(
    await saveCategoryDetails(db, owner.userId, {
      id: groceries.id,
      name: "Mercado sintético",
      parentId: food.id,
      ...style,
    }),
  ).toBe(true);
  await addStarterCategories(db, owner.userId);
  await db.$transaction((tx) =>
    storeTransactions(tx, owner.bank, [
      {
        id: "category-test-fixture-01",
        amount: -12.5,
        currencyCode: "BRL",
        date: "2026-12-09",
        type: "DEBIT",
        category: "Groceries",
        status: "POSTED",
        description: "Compra sintética",
      },
    ]),
  );
  const result = await db.transaction.findFirstOrThrow({
    where: { userId: owner.userId, externalId: "category-test-fixture-01" },
    select: {
      effectiveCategoryId: true,
      categoryOrigin: true,
      categoryReason: true,
      originalCategory: true,
    },
  });
  expect(result).toEqual({
    effectiveCategoryId: groceries.id,
    categoryOrigin: "AUTOMATIC",
    categoryReason: "PROVIDER_CATEGORY",
    originalCategory: "Groceries",
  });
  const parentList = await listTransactions(db, owner.userId, {
    ...settings,
    category: food.id,
    q: "Mercado sintético",
  });
  expect(parentList.items.map(({ description }) => description)).toEqual([
    "Compra sintética",
  ]);
});

it("reprocessa o histórico paginado e preserva decisões manuais por dimensão", async () => {
  const owner = await createOwner();
  const category = await addCategory(
    db,
    owner.userId,
    "Categoria histórica sintética",
  );
  const rows = await Promise.all([
    entry(owner.bank, "Novo critério sintético", "-31", "UNCLASSIFIED"),
    entry(owner.bank, "Novo critério sintético", "-12", "UNCLASSIFIED"),
    entry(unrelated.bank, "Novo critério sintético", "-17", "UNCLASSIFIED"),
  ]);
  await db.transaction.updateMany({
    where: { userId: owner.userId },
    data: { originalType: "DEBIT" },
  });
  expect(
    await saveReview(db, owner.userId, {
      id: rows[0].id,
      category: "",
      classification: "automatic",
      review: "PENDING",
    }),
  ).toBe(true);
  expect(
    await saveReview(db, owner.userId, {
      id: rows[1].id,
      category: "automatic",
      classification: "ADJUSTMENT",
      review: "REVIEWED",
    }),
  ).toBe(true);
  const common = {
    enabled: true,
    priority: 40,
    description: "Novo critério sintético",
    accountType: "BANK" as const,
    amountSign: "NEGATIVE" as const,
  };
  expect(
    await saveCategoryRule(db, owner.userId, {
      ...common,
      name: "Minha categoria de histórico",
      categoryId: category.id,
    }),
  ).toBe(true);
  expect(
    await saveCategoryRule(db, owner.userId, {
      ...common,
      name: "Minha classe de histórico",
      classification: "EXPENSE",
    }),
  ).toBe(true);
  await db.transaction.createMany({
    data: Array.from({ length: 100 }, () => ({
      userId: owner.userId,
      accountId: owner.bank.id,
      externalId: randomUUID(),
      movementDate: civil,
      amount: "1",
      currency: "BRL",
    })),
  });
  const first = await reclassifyHistoryPage(db, owner.userId, {});
  expect(first.scanned).toBe(100);
  expect(first.next).toBeTruthy();
  const second = await reclassifyHistoryPage(db, owner.userId, {
    after: first.next!,
  });
  expect(second).toMatchObject({ scanned: 2, next: null });
  expect(first.categoriesChanged + second.categoriesChanged).toBe(1);
  expect(first.classificationsChanged + second.classificationsChanged).toBe(1);
  expect(
    await db.transaction.findUnique({ where: { id: rows[0].id } }),
  ).toMatchObject({
    categoryOrigin: "MANUAL",
    effectiveCategoryId: null,
    classification: "EXPENSE",
    classificationOrigin: "RULE",
    reviewState: "CLASSIFIED",
  });
  expect(
    await db.transaction.findUnique({ where: { id: rows[1].id } }),
  ).toMatchObject({
    categoryOrigin: "RULE",
    effectiveCategoryId: category.id,
    classification: "ADJUSTMENT",
    classificationOrigin: "MANUAL",
    reviewState: "REVIEWED",
  });
  expect(
    await db.transaction.findUnique({ where: { id: rows[2].id } }),
  ).toMatchObject({
    categoryOrigin: "NONE",
    classification: "UNCLASSIFIED",
  });
});

it("aplica lote manual titular por dimensão e protege faturas e escolhas existentes", async () => {
  const owner = await createOwner();
  const initial = await addCategory(
    db,
    owner.userId,
    "Categoria anterior sintética",
  );
  const next = await addCategory(db, owner.userId, "Categoria nova sintética");
  const row = await entry(
    owner.bank,
    "Movimento sintético",
    "-32",
    "UNCLASSIFIED",
  );
  const bill = await entry(
    owner.bank,
    "Fatura sintética",
    "-40",
    "BILL_PAYMENT",
  );
  const foreign = await entry(
    unrelated.bank,
    "Outro titular sintético",
    "-10",
    "UNCLASSIFIED",
  );
  await db.transaction.update({
    where: { id: bill.id },
    data: {
      operationType: "PAGAMENTO_FATURA",
      originalType: "DEBIT",
      classificationOrigin: "AUTOMATIC",
    },
  });
  expect(
    await saveReview(db, owner.userId, {
      id: row.id,
      category: initial.id,
      classification: "automatic",
      review: "PENDING",
    }),
  ).toBe(true);
  expect(
    await assignTransactionsBatch(db, owner.userId, {
      ids: [row.id, foreign.id],
      categoryId: next.id,
    }),
  ).toBeNull();
  expect(
    await assignTransactionsBatch(db, owner.userId, {
      ids: [row.id, bill.id],
      categoryId: next.id,
      classification: "EXPENSE",
    }),
  ).toEqual({
    selected: 2,
    categoriesChanged: 1,
    classificationsChanged: 1,
  });
  expect(
    await db.transaction.findUnique({ where: { id: row.id } }),
  ).toMatchObject({
    effectiveCategoryId: initial.id,
    classification: "EXPENSE",
    classificationOrigin: "MANUAL",
    reviewState: "REVIEWED",
  });
  expect(
    await db.transaction.findUnique({ where: { id: bill.id } }),
  ).toMatchObject({
    effectiveCategoryId: next.id,
    classification: "BILL_PAYMENT",
    classificationOrigin: "AUTOMATIC",
  });
  expect(
    await assignTransactionsBatch(db, owner.userId, {
      ids: [row.id],
      categoryId: null,
      classification: "ADJUSTMENT",
      overwriteManual: true,
    }),
  ).toEqual({
    selected: 1,
    categoriesChanged: 1,
    classificationsChanged: 1,
  });
  expect(
    await db.transaction.findUnique({ where: { id: row.id } }),
  ).toMatchObject({
    effectiveCategoryId: null,
    categoryOrigin: "MANUAL",
    classification: "ADJUSTMENT",
  });
});

it("sugere faturas com coincidência na moeda, valor e janela apenas do titular", async () => {
  const addPayment = async (
    owner: typeof mine,
    suffix: string,
    currency: string,
  ) => {
    const bill = await db.creditCardBill.create({
      data: {
        userId: owner.userId,
        accountId: owner.card.id,
        externalId: `payment-suggestion-${suffix}`,
      },
    });
    await db.billPayment.create({
      data: {
        userId: owner.userId,
        billId: bill.id,
        externalId: "synthetic-payment",
        paymentDate: civil,
        amount: "444.50",
        currency,
      },
    });
    return bill;
  };
  await addPayment(unrelated, "unrelated", "BRL");
  await addPayment(mine, "foreign-currency", "USD");
  const evidence = {
    accountType: "BANK",
    originalType: "DEBIT",
    classification: "UNCLASSIFIED",
    amount: "-444.50",
    currency: "BRL",
    description: "Pagamento da fatura",
    movementDate: civil,
  };
  expect(await findBillPaymentEvidence(db, mine.userId, evidence)).toEqual({
    single: null,
    ambiguous: false,
  });
  const bill = await addPayment(mine, "match", "BRL");
  expect(
    await findBillPaymentEvidence(db, mine.userId, evidence),
  ).toMatchObject({ single: { bill: { id: bill.id } }, ambiguous: false });
  await addPayment(mine, "ambiguous", "BRL");
  expect(await findBillPaymentEvidence(db, mine.userId, evidence)).toEqual({
    single: null,
    ambiguous: true,
  });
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
