import { createHash, randomUUID } from "node:crypto";
import { Decimal } from "decimal.js";
import type { Prisma, PrismaClient } from "../src/generated/prisma/client.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
  movementDate,
} from "../src/domain/finance/values.mts";
import { ownerHandle } from "../src/server/auth/identity.mts";
import { hashPassword } from "../src/server/auth/password.mts";
import { installCategoryCatalog } from "../src/server/data/category-catalog.mts";
import { assertDatabaseProfile } from "../src/server/data/database.mts";
import { DEMO_SIMULATED_PROVIDER } from "../src/server/ai/nance-provider.mts";
import { consentKeyForProvider } from "../src/server/data/nance-chat.mts";

export const DEMO_OWNER_EMAIL = "demo@codefinance.app";
export const DEMO_OWNER_DISPLAY_NAME = "Nicolas Almeida";
export const DEMO_DEFAULT_PASSWORD = "CodeFinanceDemo2026!";

function sha256(parts: string[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function monthKeyOf(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function utcDay(year: number, monthIndex0: number, day: number): Date {
  const maxDay = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, monthIndex0, Math.min(day, maxDay)));
}

function shiftMonth(
  base: Date,
  offset: number,
): { year: number; month: number } {
  const d = new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + offset, 1),
  );
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

function brlStr(value: number): string {
  return new Decimal(value).toDecimalPlaces(2).toFixed(2);
}

/**
 * Cleanly wipes all demo records strictly when DatabaseProfile === DEMO.
 * Never permitted on `personal`, `development`, or `test`.
 */
export async function resetDemoShowcase(db: PrismaClient): Promise<void> {
  await assertDatabaseProfile(db, "demo");
  await db.$transaction(async (tx) => {
    await tx.notificationDelivery.deleteMany({});
    await tx.appNotification.deleteMany({});
    await tx.pushSubscriptionRecord.deleteMany({});
    await tx.nanceMessage.deleteMany({});
    await tx.nanceConversation.deleteMany({});
    await tx.nanceUsageQuota.deleteMany({});
    await tx.goalContribution.deleteMany({});
    await tx.financialGoal.deleteMany({});
    await tx.budgetCategoryLimit.deleteMany({});
    await tx.monthlyBudget.deleteMany({});
    await tx.subscriptionOverride.deleteMany({});
    await tx.wealthHistorySnapshot.deleteMany({});
    await tx.automationPreference.deleteMany({});
    await tx.dismissedInsight.deleteMany({});
    await tx.experiencePreference.deleteMany({});
    await tx.transactionLink.deleteMany({});
    await tx.billPayment.deleteMany({});
    await tx.transaction.deleteMany({});
    await tx.creditCardBill.deleteMany({});
    await tx.balanceSnapshot.deleteMany({});
    await tx.investmentTransaction.deleteMany({});
    await tx.investmentSnapshot.deleteMany({});
    await tx.dashboardCatalogObservation.deleteMany({});
    await tx.syncCheckpoint.deleteMany({});
    await tx.syncRun.deleteMany({});
    await tx.liability.deleteMany({});
    await tx.investment.deleteMany({});
    await tx.account.deleteMany({});
    await tx.categorizationRule.deleteMany({});
    await tx.category.deleteMany({});
    await tx.bankConnection.deleteMany({});
    await tx.loginAttempt.deleteMany({});
    await tx.user.deleteMany({});
  });
}

/**
 * Deterministically and idempotently populates the flagship Code Finance demo showcase
 * for fictional persona Nicolas Almeida (NA), with 13 full calendar months of
 * accounting-coherent financial history across 3 institutions, 3 cards, 5 investments,
 * budgets, goals, subscriptions, notifications, and a simulated Nance AI conversation.
 *
 * Strictly restricted to DatabaseProfile === DEMO.
 */
export async function seedDemoShowcase(
  db: PrismaClient,
  options?: {
    email?: string;
    password?: string;
    referenceDate?: Date;
  },
): Promise<{
  userId: string;
  email: string;
  displayName: string;
  referenceDayIso: string;
}> {
  await assertDatabaseProfile(db, "demo");

  // Always reset cleanly inside DEMO so repeated runs are 100% deterministic & idempotent
  await resetDemoShowcase(db);

  const email = options?.email ?? DEMO_OWNER_EMAIL;
  const password = options?.password ?? DEMO_DEFAULT_PASSWORD;
  const today = options?.referenceDate ?? currentBrazilianDay();
  const todayIso = isoDay(today);
  const nowTs = new Date(
    Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate(),
      14,
      30,
      0,
    ),
  );
  const passwordHash = await hashPassword(password);

  const owner = await db.user.create({
    data: {
      handle: ownerHandle,
      authEmail: email,
      displayName: DEMO_OWNER_DISPLAY_NAME,
      passwordHash,
      sessionVersion: 1,
    },
    select: { id: true },
  });
  const userId = owner.id;

  // 1. Official starter category catalog
  await installCategoryCatalog(db, userId);
  const allCats = await db.category.findMany({
    where: { userId },
    select: { id: true, starterKey: true },
  });
  const catId = (key: string) => {
    const found = allCats.find((c) => c.starterKey === key);
    if (!found) throw new Error(`missing-starter-category:${key}`);
    return found.id;
  };

  // 2. Three fictional Brazilian financial institutions
  const tokenNu = randomUUID();
  const tokenItau = randomUUID();
  const tokenBtg = randomUUID();
  const consentExpiry = addDays(today, 270);

  const [connNu, connItau, connBtg] = await Promise.all([
    db.bankConnection.create({
      data: {
        userId,
        source: "FIXTURE",
        externalId: "demo-conn-nubank",
        institution: "Nubank",
        displayName: "Nubank",
        providerStatus: "UPDATED",
        availability: "AVAILABLE",
        consentExpiresAt: consentExpiry,
        institutionUpdatedAt: nowTs,
        lastSuccessfulSyncAt: nowTs,
      },
    }),
    db.bankConnection.create({
      data: {
        userId,
        source: "FIXTURE",
        externalId: "demo-conn-itau",
        institution: "Itaú",
        displayName: "Itaú",
        providerStatus: "UPDATED",
        availability: "AVAILABLE",
        consentExpiresAt: consentExpiry,
        institutionUpdatedAt: nowTs,
        lastSuccessfulSyncAt: nowTs,
      },
    }),
    db.bankConnection.create({
      data: {
        userId,
        source: "FIXTURE",
        externalId: "demo-conn-btg",
        institution: "BTG Pactual",
        displayName: "BTG Pactual",
        providerStatus: "UPDATED",
        availability: "AVAILABLE",
        consentExpiresAt: consentExpiry,
        institutionUpdatedAt: nowTs,
        lastSuccessfulSyncAt: nowTs,
      },
    }),
  ]);

  // 3. Checking accounts (R$ 6.250,00 total) + 3 Credit Cards
  const nextMonthInfo = shiftMonth(today, 1);
  const [accNuChecking, accItauChecking, cardNu, cardItau, cardBtg] =
    await Promise.all([
      db.account.create({
        data: {
          userId,
          connectionId: connNu.id,
          externalId: "demo-acc-nu-checking",
          catalogToken: tokenNu,
          type: "BANK",
          subtype: "CHECKING_ACCOUNT",
          name: "Conta Nubank",
          displayName: "Conta Principal",
          currency: "BRL",
          balance: "3850.00",
          balanceInvestmentTreatment: "EXCLUDES",
          availability: "AVAILABLE",
        },
      }),
      db.account.create({
        data: {
          userId,
          connectionId: connItau.id,
          externalId: "demo-acc-itau-checking",
          catalogToken: tokenItau,
          type: "BANK",
          subtype: "CHECKING_ACCOUNT",
          name: "Conta Corrente Itaú",
          displayName: "Conta Itaú",
          currency: "BRL",
          balance: "2400.00",
          balanceInvestmentTreatment: "EXCLUDES",
          availability: "AVAILABLE",
        },
      }),
      db.account.create({
        data: {
          userId,
          connectionId: connNu.id,
          externalId: "demo-card-nu",
          catalogToken: tokenNu,
          type: "CREDIT",
          subtype: "CREDIT_CARD",
          name: "Cartão Nubank",
          displayName: "Nubank Ultravioleta",
          currency: "BRL",
          balance: "1240.50",
          creditLimit: "14000.00",
          availableCreditLimit: "12759.50",
          cycleCloseDate: utcDay(nextMonthInfo.year, nextMonthInfo.month, 3),
          cycleDueDate: utcDay(nextMonthInfo.year, nextMonthInfo.month, 10),
          availability: "AVAILABLE",
        },
      }),
      db.account.create({
        data: {
          userId,
          connectionId: connItau.id,
          externalId: "demo-card-itau",
          catalogToken: tokenItau,
          type: "CREDIT",
          subtype: "CREDIT_CARD",
          name: "Cartão Itaú",
          displayName: "Itaú Click",
          currency: "BRL",
          balance: "685.00",
          creditLimit: "8500.00",
          availableCreditLimit: "7815.00",
          cycleCloseDate: addDays(today, -3),
          cycleDueDate: addDays(today, 6),
          availability: "AVAILABLE",
        },
      }),
      db.account.create({
        data: {
          userId,
          connectionId: connBtg.id,
          externalId: "demo-card-btg",
          catalogToken: tokenBtg,
          type: "CREDIT",
          subtype: "CREDIT_CARD",
          name: "Cartão BTG",
          displayName: "BTG Black",
          currency: "BRL",
          balance: "220.00",
          creditLimit: "10000.00",
          availableCreditLimit: "9780.00",
          cycleCloseDate: addDays(today, -5),
          cycleDueDate: addDays(today, 4),
          availability: "AVAILABLE",
        },
      }),
    ]);

  // 4. Five diversified investments totaling exactly R$ 42.500,00
  const invStart13m = utcDay(
    shiftMonth(today, -12).year,
    shiftMonth(today, -12).month,
    5,
  );
  const invStart9m = utcDay(
    shiftMonth(today, -9).year,
    shiftMonth(today, -9).month,
    10,
  );
  const invStart6m = utcDay(
    shiftMonth(today, -6).year,
    shiftMonth(today, -6).month,
    12,
  );

  const [invCdbItau, invTesouro, invFii, invCdbBtg, invEtf] = await Promise.all(
    [
      db.investment.create({
        data: {
          userId,
          connectionId: connItau.id,
          externalId: "demo-inv-cdb-itau",
          catalogToken: tokenItau,
          type: "FIXED_INCOME",
          subtype: "CDB",
          name: "CDB Liquidez Diária 100% CDI",
          issuer: "Itaú Unibanco",
          status: "ACTIVE",
          currency: "BRL",
          amountOriginal: "16800.00",
          amount: "18420.00",
          balance: "18420.00",
          amountWithdrawal: "18420.00",
          amountProfit: "1620.00",
          indexer: "CDI",
          contractedRate: "100",
          observedTwelveMonthRate: "11.45",
          purchaseDate: invStart13m,
          issueDate: invStart13m,
          positionDate: today,
          dueDate: addDays(today, 540),
          liquidityCondition: "IMMEDIATE",
          availability: "AVAILABLE",
        },
      }),
      db.investment.create({
        data: {
          userId,
          connectionId: connItau.id,
          externalId: "demo-inv-tesouro-ipca",
          catalogToken: tokenItau,
          type: "FIXED_INCOME",
          subtype: "TREASURY",
          name: "Tesouro IPCA+ 2029",
          issuer: "Tesouro Nacional",
          status: "ACTIVE",
          currency: "BRL",
          amountOriginal: "8800.00",
          amount: "9640.00",
          balance: "9640.00",
          amountWithdrawal: "9640.00",
          amountProfit: "840.00",
          indexer: "IPCA",
          fixedAnnualRate: "6.15",
          observedTwelveMonthRate: "10.80",
          purchaseDate: invStart13m,
          issueDate: invStart13m,
          positionDate: today,
          dueDate: movementDate("2029-05-15"),
          liquidityCondition: "AT_MATURITY",
          availability: "AVAILABLE",
        },
      }),
      db.investment.create({
        data: {
          userId,
          connectionId: connItau.id,
          externalId: "demo-inv-fii-log",
          catalogToken: tokenItau,
          type: "EQUITY",
          subtype: "REAL_ESTATE_FUND",
          name: "HGLG11 — Logística Brasil",
          issuer: "FII Logística",
          status: "ACTIVE",
          currency: "BRL",
          amountOriginal: "4500.00",
          amount: "4820.00",
          balance: "4820.00",
          amountWithdrawal: "4820.00",
          amountProfit: "320.00",
          quantity: "30",
          unitPrice: "160.666667",
          purchaseDate: invStart9m,
          positionDate: today,
          liquidityCondition: "IMMEDIATE",
          availability: "AVAILABLE",
        },
      }),
      db.investment.create({
        data: {
          userId,
          connectionId: connBtg.id,
          externalId: "demo-inv-cdb-btg",
          catalogToken: tokenBtg,
          type: "FIXED_INCOME",
          subtype: "CDB",
          name: "CDB Pós-Fixado 110% CDI",
          issuer: "BTG Pactual",
          status: "ACTIVE",
          currency: "BRL",
          amountOriginal: "5800.00",
          amount: "6380.00",
          balance: "6380.00",
          amountWithdrawal: "6380.00",
          amountProfit: "580.00",
          indexer: "CDI",
          contractedRate: "110",
          observedTwelveMonthRate: "12.55",
          purchaseDate: invStart9m,
          issueDate: invStart9m,
          positionDate: today,
          dueDate: addDays(today, 365),
          liquidityCondition: "IMMEDIATE",
          availability: "AVAILABLE",
        },
      }),
      db.investment.create({
        data: {
          userId,
          connectionId: connBtg.id,
          externalId: "demo-inv-etf-ivvb11",
          catalogToken: tokenBtg,
          type: "ETF",
          subtype: "ETF",
          name: "IVVB11 — S&P 500 BRL",
          issuer: "iShares",
          status: "ACTIVE",
          currency: "BRL",
          amountOriginal: "2900.00",
          amount: "3240.00",
          balance: "3240.00",
          amountWithdrawal: "3240.00",
          amountProfit: "340.00",
          quantity: "10",
          unitPrice: "324.00",
          purchaseDate: invStart6m,
          positionDate: today,
          liquidityCondition: "IMMEDIATE",
          availability: "AVAILABLE",
        },
      }),
    ],
  );

  // 5. Sync checkpoints for complete verified coverage on all 3 institutions
  const windowFrom12m = addDays(today, -365);
  const checkpointData = [
    ...[
      { conn: connNu, token: tokenNu },
      { conn: connItau, token: tokenItau },
      { conn: connBtg, token: tokenBtg },
    ].flatMap(({ conn, token }) => [
      {
        userId,
        connectionId: conn.id,
        step: "ACCOUNTS" as const,
        scope: "",
        availability: "AVAILABLE" as const,
        catalogToken: token,
        throughDate: today,
        lastSuccessAt: nowTs,
      },
      {
        userId,
        connectionId: conn.id,
        step: "INVESTMENTS" as const,
        scope: "",
        availability: "AVAILABLE" as const,
        catalogToken: token,
        throughDate: today,
        lastSuccessAt: nowTs,
      },
    ]),
    ...[
      { conn: connNu, acc: accNuChecking },
      { conn: connItau, acc: accItauChecking },
      { conn: connNu, acc: cardNu },
      { conn: connItau, acc: cardItau },
      { conn: connBtg, acc: cardBtg },
    ].map(({ conn, acc }) => ({
      userId,
      connectionId: conn.id,
      step: "TRANSACTIONS" as const,
      scope: acc.id,
      availability: "AVAILABLE" as const,
      throughDate: today,
      windowFrom: windowFrom12m,
      windowTo: today,
      lastSuccessAt: nowTs,
    })),
    ...[
      { conn: connNu, card: cardNu },
      { conn: connItau, card: cardItau },
      { conn: connBtg, card: cardBtg },
    ].map(({ conn, card }) => ({
      userId,
      connectionId: conn.id,
      step: "BILLS" as const,
      scope: card.id,
      availability: "AVAILABLE" as const,
      throughDate: today,
      lastSuccessAt: nowTs,
    })),
    ...[
      { conn: connItau, inv: invCdbItau },
      { conn: connItau, inv: invTesouro },
      { conn: connItau, inv: invFii },
      { conn: connBtg, inv: invCdbBtg },
      { conn: connBtg, inv: invEtf },
    ].map(({ conn, inv }) => ({
      userId,
      connectionId: conn.id,
      step: "INVESTMENT_TRANSACTIONS" as const,
      scope: inv.id,
      availability: "AVAILABLE" as const,
      throughDate: today,
      windowFrom: windowFrom12m,
      windowTo: today,
      lastSuccessAt: nowTs,
    })),
  ];
  await db.syncCheckpoint.createMany({ data: checkpointData });

  // 6. Generate 13 full calendar months of transactions, bills, payments & links
  const txRows: Prisma.TransactionCreateManyInput[] = [];
  const transferPairs: { outKey: string; inKey: string }[] = [];
  let refundOrigKey = "";
  let refundCreditKey = "";

  // Deterministic monthly variation factors so charts look natural & realistic
  const spendFactors = [
    0.94, 0.98, 1.03, 0.96, 1.05, 0.99, 1.02, 0.95, 1.04, 0.97, 1.01, 0.98, 1.0,
  ];

  for (let offset = -12; offset <= 0; offset++) {
    const { year, month } = shiftMonth(today, offset);
    const ym = `${year}-${String(month + 1).padStart(2, "0")}`;
    const factor = spendFactors[offset + 12]!;
    const isCurrentMonth = offset === 0;
    const capDate = (day: number) => {
      const d = utcDay(year, month, day);
      return d > today ? today : d;
    };

    // --- Income (R$ 7.850,00/month) ---
    txRows.push({
      userId,
      accountId: accItauChecking.id,
      externalId: `demo-sal-${ym}`,
      movementDate: capDate(5),
      amount: "7200.00",
      currency: "BRL",
      originalType: "CREDIT",
      status: "POSTED",
      description: "Salário Mensal — Engenharia de Software",
      merchantName: "Tech Studio Brasil",
      operationType: "TRANSFER",
      effectiveCategoryId: catId("salary"),
      categoryOrigin: "MANUAL",
      classification: "INCOME",
      classificationOrigin: "MANUAL",
      reviewState: "REVIEWED",
    });
    txRows.push({
      userId,
      accountId: accNuChecking.id,
      externalId: `demo-div-${ym}`,
      movementDate: capDate(15),
      amount: brlStr(650 * (offset % 3 === 0 ? 1.04 : 0.98)),
      currency: "BRL",
      originalType: "CREDIT",
      status: "POSTED",
      description: "Rendimentos FII e Consultoria Técnica",
      merchantName: "Proventos e Projetos",
      operationType: "PIX",
      effectiveCategoryId: catId("investment-income"),
      categoryOrigin: "MANUAL",
      classification: "INCOME",
      classificationOrigin: "MANUAL",
      reviewState: "REVIEWED",
    });

    // --- Reconciled Internal Transfer (Itaú -> Nubank, R$ 1.200,00) ---
    const outKey = `demo-tr-out-${ym}`;
    const inKey = `demo-tr-in-${ym}`;
    transferPairs.push({ outKey, inKey });
    txRows.push(
      {
        userId,
        accountId: accItauChecking.id,
        externalId: outKey,
        movementDate: capDate(6),
        amount: "-1200.00",
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "PIX enviado para conta própria Nubank",
        operationType: "PIX",
        classification: "INTERNAL_TRANSFER",
        classificationOrigin: "MANUAL",
        reviewState: "REVIEWED",
      },
      {
        userId,
        accountId: accNuChecking.id,
        externalId: inKey,
        movementDate: capDate(6),
        amount: "1200.00",
        currency: "BRL",
        originalType: "CREDIT",
        status: "POSTED",
        description: "PIX recebido de conta própria Itaú",
        operationType: "PIX",
        classification: "INTERNAL_TRANSFER",
        classificationOrigin: "MANUAL",
        reviewState: "REVIEWED",
      },
    );

    // --- Fixed Housing & Utilities on Checking (R$ 1.650,00) ---
    txRows.push(
      {
        userId,
        accountId: accItauChecking.id,
        externalId: `demo-rent-${ym}`,
        movementDate: capDate(8),
        amount: "-1420.00",
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Aluguel e Condomínio Residencial",
        merchantName: "Administradora Central",
        operationType: "BOLETO",
        effectiveCategoryId: catId("housing"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      {
        userId,
        accountId: accItauChecking.id,
        externalId: `demo-util-${ym}`,
        movementDate: capDate(12),
        amount: brlStr(-230 * factor),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Energia Elétrica e Fibra Ótica",
        merchantName: "Enel / Vivo Fibra",
        operationType: "BOLETO",
        effectiveCategoryId: catId("utilities"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
    );

    // --- Credit Card Bills (Nubank, Itaú, BTG) ---
    // Nubank card items
    const nuGroceries = Number(brlStr(640 * factor));
    const nuRestaurants = Number(brlStr(320 * factor));
    const nuDelivery = Number(brlStr(220 * factor));
    const nuRide = Number(brlStr(195 * factor));
    const nuNetflix = 59.9;
    const nuSpotify = 27.9;
    const nuIcloud = 49.9;
    const nuChatGptBrl = 107.0;
    const nuInstallment = offset >= -5 ? 450.0 : 0; // Notebook 6x
    const nuBillTotal = Number(
      brlStr(
        nuGroceries +
          nuRestaurants +
          nuDelivery +
          nuRide +
          nuNetflix +
          nuSpotify +
          nuIcloud +
          nuChatGptBrl +
          nuInstallment,
      ),
    );

    const nuBillClose = isCurrentMonth
      ? utcDay(nextMonthInfo.year, nextMonthInfo.month, 3)
      : utcDay(year, month, 25);
    const nuBillDue = isCurrentMonth
      ? utcDay(nextMonthInfo.year, nextMonthInfo.month, 10)
      : utcDay(
          shiftMonth(utcDay(year, month, 1), 1).year,
          shiftMonth(utcDay(year, month, 1), 1).month,
          5,
        );

    const nuBill = await db.creditCardBill.create({
      data: {
        userId,
        accountId: cardNu.id,
        externalId: `demo-bill-nu-${ym}`,
        closeDate: nuBillClose,
        dueDate: nuBillDue,
        currency: "BRL",
        totalAmount: isCurrentMonth ? "1240.50" : brlStr(nuBillTotal),
        minimumPayment: isCurrentMonth ? "186.08" : brlStr(nuBillTotal * 0.15),
        allowsInstallments: true,
      },
    });

    if (!isCurrentMonth) {
      await db.billPayment.create({
        data: {
          userId,
          billId: nuBill.id,
          externalId: `demo-billpay-nu-${ym}`,
          paymentDate: nuBillDue,
          amount: brlStr(nuBillTotal),
          currency: "BRL",
          valueType: "TOTAL",
          paymentMode: "BANK_TRANSFER",
        },
      });
      txRows.push({
        userId,
        accountId: accNuChecking.id,
        externalId: `demo-paycard-nu-${ym}`,
        movementDate: nuBillDue > today ? today : nuBillDue,
        amount: brlStr(-nuBillTotal),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Pagamento de fatura Nubank",
        operationType: "PAYMENT",
        classification: "BILL_PAYMENT",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      });
    }

    // Nubank card expense items
    txRows.push(
      {
        userId,
        accountId: cardNu.id,
        billId: nuBill.id,
        billExternalId: nuBill.externalId,
        externalId: `demo-nu-groc-${ym}`,
        movementDate: capDate(7),
        amount: brlStr(nuGroceries),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Pão de Açúcar Supermercado",
        merchantName: "Pão de Açúcar",
        effectiveCategoryId: catId("groceries"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      {
        userId,
        accountId: cardNu.id,
        billId: nuBill.id,
        billExternalId: nuBill.externalId,
        externalId: `demo-nu-rest-${ym}`,
        movementDate: capDate(11),
        amount: brlStr(nuRestaurants),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Bistrô Paulista",
        merchantName: "Bistrô Paulista",
        effectiveCategoryId: catId("restaurants"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      {
        userId,
        accountId: cardNu.id,
        billId: nuBill.id,
        billExternalId: nuBill.externalId,
        externalId: `demo-nu-ifood-${ym}`,
        movementDate: capDate(14),
        amount: brlStr(nuDelivery),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "iFood *Restaurantes",
        merchantName: "iFood",
        effectiveCategoryId: catId("delivery"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      {
        userId,
        accountId: cardNu.id,
        billId: nuBill.id,
        billExternalId: nuBill.externalId,
        externalId: `demo-nu-uber-${ym}`,
        movementDate: capDate(16),
        amount: brlStr(nuRide),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Uber *Trip",
        merchantName: "Uber",
        effectiveCategoryId: catId("ride"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      // Recurring subscriptions on Nubank
      {
        userId,
        accountId: cardNu.id,
        billId: nuBill.id,
        billExternalId: nuBill.externalId,
        externalId: `demo-sub-netflix-${ym}`,
        movementDate: capDate(4),
        amount: brlStr(nuNetflix),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Netflix.com",
        merchantName: "Netflix",
        effectiveCategoryId: catId("subscriptions"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      {
        userId,
        accountId: cardNu.id,
        billId: nuBill.id,
        billExternalId: nuBill.externalId,
        externalId: `demo-sub-spotify-${ym}`,
        movementDate: capDate(9),
        amount: brlStr(nuSpotify),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Spotify Duo",
        merchantName: "Spotify",
        effectiveCategoryId: catId("subscriptions"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      {
        userId,
        accountId: cardNu.id,
        billId: nuBill.id,
        billExternalId: nuBill.externalId,
        externalId: `demo-sub-icloud-${ym}`,
        movementDate: capDate(13),
        amount: brlStr(nuIcloud),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Apple.com/bill iCloud+",
        merchantName: "Apple iCloud+",
        effectiveCategoryId: catId("subscriptions"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      // International USD subscription with exact BRL account currency (Phase 11 accuracy showcase!)
      {
        userId,
        accountId: cardNu.id,
        billId: nuBill.id,
        billExternalId: nuBill.externalId,
        externalId: `demo-sub-chatgpt-${ym}`,
        movementDate: capDate(18),
        amount: "20.00",
        currency: "USD",
        amountInAccountCurrency: brlStr(nuChatGptBrl),
        originalType: "DEBIT",
        status: "POSTED",
        description: "OPENAI *CHATGPT SUBSCR",
        merchantName: "ChatGPT",
        effectiveCategoryId: catId("subscriptions"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
    );

    if (nuInstallment > 0) {
      txRows.push({
        userId,
        accountId: cardNu.id,
        billId: nuBill.id,
        billExternalId: nuBill.externalId,
        externalId: `demo-nu-inst-${ym}`,
        movementDate: capDate(10),
        amount: brlStr(nuInstallment),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Apple Store — MacBook Trabalho",
        merchantName: "Apple Store",
        installmentNumber: offset + 6,
        totalInstallments: 6,
        installmentTotalAmount: "2700.00",
        effectiveCategoryId: catId("shopping"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      });
    }

    // Reconciled Refund in previous month (shows refund linking cleanly)
    if (offset === -1) {
      refundOrigKey = `demo-refund-orig-${ym}`;
      refundCreditKey = `demo-refund-cred-${ym}`;
      txRows.push(
        {
          userId,
          accountId: cardNu.id,
          billId: nuBill.id,
          billExternalId: nuBill.externalId,
          externalId: refundOrigKey,
          movementDate: capDate(17),
          amount: "89.90",
          currency: "BRL",
          originalType: "DEBIT",
          status: "POSTED",
          description: "iFood *Pedido Cancelado",
          merchantName: "iFood",
          effectiveCategoryId: catId("delivery"),
          categoryOrigin: "AUTOMATIC",
          classification: "EXPENSE",
          classificationOrigin: "AUTOMATIC",
          reviewState: "REVIEWED",
        },
        {
          userId,
          accountId: cardNu.id,
          billId: nuBill.id,
          billExternalId: nuBill.externalId,
          externalId: refundCreditKey,
          movementDate: capDate(19),
          amount: "-89.90",
          currency: "BRL",
          originalType: "CREDIT",
          status: "POSTED",
          description: "Estorno iFood *Pedido Cancelado",
          merchantName: "iFood",
          effectiveCategoryId: catId("delivery"),
          categoryOrigin: "AUTOMATIC",
          classification: "REVERSAL",
          classificationOrigin: "AUTOMATIC",
          reviewState: "REVIEWED",
        },
      );
    }

    // Itaú Click Card (closed bill due in 6 days in current month; paid in prior months)
    const itauHealth = Number(brlStr(240 * factor));
    const itauGym = 129.9;
    const itauLeisure = Number(brlStr(315.1 * factor));
    const itauBillTotal = isCurrentMonth
      ? 685.0
      : Number(brlStr(itauHealth + itauGym + itauLeisure));
    const itauBillClose = isCurrentMonth
      ? addDays(today, -3)
      : utcDay(year, month, 18);
    const itauBillDue = isCurrentMonth
      ? addDays(today, 6)
      : utcDay(year, month, 26);

    const itauBill = await db.creditCardBill.create({
      data: {
        userId,
        accountId: cardItau.id,
        externalId: `demo-bill-itau-${ym}`,
        closeDate: itauBillClose,
        dueDate: itauBillDue,
        currency: "BRL",
        totalAmount: brlStr(itauBillTotal),
        minimumPayment: brlStr(itauBillTotal * 0.15),
        allowsInstallments: true,
      },
    });
    if (!isCurrentMonth) {
      await db.billPayment.create({
        data: {
          userId,
          billId: itauBill.id,
          externalId: `demo-billpay-itau-${ym}`,
          paymentDate: itauBillDue,
          amount: brlStr(itauBillTotal),
          currency: "BRL",
          valueType: "TOTAL",
          paymentMode: "BANK_TRANSFER",
        },
      });
      txRows.push({
        userId,
        accountId: accItauChecking.id,
        externalId: `demo-paycard-itau-${ym}`,
        movementDate: itauBillDue > today ? today : itauBillDue,
        amount: brlStr(-itauBillTotal),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Pagamento de fatura Itaú Click",
        operationType: "PAYMENT",
        classification: "BILL_PAYMENT",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      });
    }
    txRows.push(
      {
        userId,
        accountId: cardItau.id,
        billId: itauBill.id,
        billExternalId: itauBill.externalId,
        externalId: `demo-itau-health-${ym}`,
        movementDate: capDate(10),
        amount: brlStr(itauHealth),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Drogasil Farmácia e Consultas",
        merchantName: "Drogasil",
        effectiveCategoryId: catId("health"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      {
        userId,
        accountId: cardItau.id,
        billId: itauBill.id,
        billExternalId: itauBill.externalId,
        externalId: `demo-sub-gym-${ym}`,
        movementDate: capDate(5),
        amount: brlStr(itauGym),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Smart Fit Academia",
        merchantName: "Smart Fit",
        effectiveCategoryId: catId("health"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      {
        userId,
        accountId: cardItau.id,
        billId: itauBill.id,
        billExternalId: itauBill.externalId,
        externalId: `demo-itau-leisure-${ym}`,
        movementDate: capDate(15),
        amount: brlStr(itauLeisure),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Cinema e Livraria Cultura",
        merchantName: "Livraria Cultura",
        effectiveCategoryId: catId("leisure"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
    );

    // BTG Black Card (partially paid closed bill in current month; paid in prior months)
    const btgEdu = 180.0;
    const btgFuel = Number(brlStr(240 * factor));
    const btgBillTotal = isCurrentMonth
      ? 420.0
      : Number(brlStr(btgEdu + btgFuel));
    const btgBillClose = isCurrentMonth
      ? addDays(today, -5)
      : utcDay(year, month, 16);
    const btgBillDue = isCurrentMonth
      ? addDays(today, 4)
      : utcDay(year, month, 24);

    const btgBill = await db.creditCardBill.create({
      data: {
        userId,
        accountId: cardBtg.id,
        externalId: `demo-bill-btg-${ym}`,
        closeDate: btgBillClose,
        dueDate: btgBillDue,
        currency: "BRL",
        totalAmount: brlStr(btgBillTotal),
        minimumPayment: brlStr(btgBillTotal * 0.15),
        allowsInstallments: true,
      },
    });
    if (isCurrentMonth) {
      // Partial payment of R$ 200,00 on R$ 420,00 closed bill -> demonstrates partial payment state!
      await db.billPayment.create({
        data: {
          userId,
          billId: btgBill.id,
          externalId: `demo-billpay-btg-partial-${ym}`,
          paymentDate: addDays(today, -1),
          amount: "200.00",
          currency: "BRL",
          valueType: "PARTIAL",
          paymentMode: "PIX",
        },
      });
    } else {
      await db.billPayment.create({
        data: {
          userId,
          billId: btgBill.id,
          externalId: `demo-billpay-btg-${ym}`,
          paymentDate: btgBillDue,
          amount: brlStr(btgBillTotal),
          currency: "BRL",
          valueType: "TOTAL",
          paymentMode: "BANK_TRANSFER",
        },
      });
      txRows.push({
        userId,
        accountId: accNuChecking.id,
        externalId: `demo-paycard-btg-${ym}`,
        movementDate: btgBillDue > today ? today : btgBillDue,
        amount: brlStr(-btgBillTotal),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Pagamento de fatura BTG Black",
        operationType: "PAYMENT",
        classification: "BILL_PAYMENT",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      });
    }
    txRows.push(
      {
        userId,
        accountId: cardBtg.id,
        billId: btgBill.id,
        billExternalId: btgBill.externalId,
        externalId: `demo-btg-edu-${ym}`,
        movementDate: capDate(8),
        amount: brlStr(btgEdu),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Alura / Livros Técnicos",
        merchantName: "Alura",
        effectiveCategoryId: catId("education"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
      {
        userId,
        accountId: cardBtg.id,
        billId: btgBill.id,
        billExternalId: btgBill.externalId,
        externalId: `demo-btg-fuel-${ym}`,
        movementDate: capDate(12),
        amount: brlStr(btgFuel),
        currency: "BRL",
        originalType: "DEBIT",
        status: "POSTED",
        description: "Posto Shell Combustível",
        merchantName: "Shell",
        effectiveCategoryId: catId("fuel"),
        categoryOrigin: "AUTOMATIC",
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        reviewState: "REVIEWED",
      },
    );
  }

  await db.transaction.createMany({ data: txRows });

  // Link all internal transfers and the refund cleanly so ZERO double-counting occurs
  const allSavedTx = await db.transaction.findMany({
    where: { userId },
    select: { id: true, externalId: true },
  });
  const txIdByExt = new Map(allSavedTx.map((t) => [t.externalId, t.id]));
  const linkRows: Prisma.TransactionLinkCreateManyInput[] = [];
  for (const pair of transferPairs) {
    const fromId = txIdByExt.get(pair.outKey);
    const toId = txIdByExt.get(pair.inKey);
    if (fromId && toId) {
      linkRows.push({
        userId,
        kind: "TRANSFER",
        fromTransactionId: fromId,
        toTransactionId: toId,
      });
    }
  }
  if (refundOrigKey && refundCreditKey) {
    const origId = txIdByExt.get(refundOrigKey);
    const credId = txIdByExt.get(refundCreditKey);
    if (origId && credId) {
      linkRows.push({
        userId,
        kind: "REVERSAL",
        fromTransactionId: credId,
        toTransactionId: origId,
      });
    }
  }
  if (linkRows.length > 0) {
    await db.transactionLink.createMany({ data: linkRows });
  }

  // 7. 13-month Observed Investment & Balance History (with contributions, 1 partial redemption, and 1 realistic negative month!)
  // Monthly total investment trajectory ending at exact R$ 42.500,00 (Itaú R$ 32.880 + BTG R$ 9.620)
  // Monthly returns include realistic +0.8%..+1.6% months AND a -1.15% pullback in month -5 (so Monthly Gains shows green & red bars!)
  const monthlyInvPlan = [
    { offset: -12, itau: 21000, btg: 4500, flowItau: 0, flowBtg: 0 },
    { offset: -11, itau: 22050, btg: 4780, flowItau: 800, flowBtg: 200 },
    { offset: -10, itau: 23120, btg: 5060, flowItau: 800, flowBtg: 200 },
    { offset: -9, itau: 24210, btg: 5450, flowItau: 800, flowBtg: 300 },
    { offset: -8, itau: 25360, btg: 5870, flowItau: 850, flowBtg: 300 },
    { offset: -7, itau: 26540, btg: 6290, flowItau: 850, flowBtg: 300 },
    { offset: -6, itau: 27720, btg: 6810, flowItau: 850, flowBtg: 400 },
    // Month -5: realistic FII/ETF market pullback (-R$ 390 net return, red bar!)
    { offset: -5, itau: 28160, btg: 6990, flowItau: 700, flowBtg: 300 },
    { offset: -4, itau: 29480, btg: 7520, flowItau: 900, flowBtg: 350 },
    // Month -3: partial redemption of -R$ 1.200 on CDB Itaú (shows redemptions cleanly without fake loss!)
    { offset: -3, itau: 28640, btg: 7980, flowItau: -1200, flowBtg: 350 },
    { offset: -2, itau: 30110, btg: 8540, flowItau: 1100, flowBtg: 400 },
    { offset: -1, itau: 31520, btg: 9090, flowItau: 1000, flowBtg: 400 },
    { offset: 0, itau: 32880, btg: 9620, flowItau: 1000, flowBtg: 350 },
  ];

  const itauInvCohort = sha256(
    [invCdbItau.id, invTesouro.id, invFii.id].sort(),
  );
  const btgInvCohort = sha256([invCdbBtg.id, invEtf.id].sort());
  const nuAccCohort = sha256([accNuChecking.id, cardNu.id].sort());
  const itauAccCohort = sha256([accItauChecking.id, cardItau.id].sort());
  const btgAccCohort = sha256([cardBtg.id].sort());

  const invMovRows: Prisma.InvestmentTransactionCreateManyInput[] = [];
  const invSnapRows: Prisma.InvestmentSnapshotCreateManyInput[] = [];
  const obsRows: Prisma.DashboardCatalogObservationCreateManyInput[] = [];
  const balSnapRows: Prisma.BalanceSnapshotCreateManyInput[] = [];
  const wealthSnapRows: Prisma.WealthHistorySnapshotCreateManyInput[] = [];

  for (const pt of monthlyInvPlan) {
    const { year, month } = shiftMonth(today, pt.offset);
    const obsDate = pt.offset === 0 ? today : utcDay(year, month, 31);
    const midDate =
      pt.offset === 0 ? addDays(today, -6) : utcDay(year, month, 10);
    const ym = `${year}-${String(month + 1).padStart(2, "0")}`;

    if (pt.flowItau > 0) {
      invMovRows.push({
        userId,
        investmentId: invCdbItau.id,
        externalId: `demo-buy-itau-${ym}`,
        movementDate: midDate > obsDate ? obsDate : midDate,
        originalType: "BUY",
        movementType: "CREDIT",
        currency: "BRL",
        amount: brlStr(pt.flowItau),
        netAmount: brlStr(pt.flowItau),
        classification: "INVESTMENT_APPLICATION",
        reviewState: "REVIEWED",
      });
    } else if (pt.flowItau < 0) {
      invMovRows.push({
        userId,
        investmentId: invCdbItau.id,
        externalId: `demo-sell-itau-${ym}`,
        movementDate: midDate > obsDate ? obsDate : midDate,
        originalType: "SELL",
        movementType: "DEBIT",
        currency: "BRL",
        amount: brlStr(Math.abs(pt.flowItau)),
        netAmount: brlStr(Math.abs(pt.flowItau)),
        classification: "INVESTMENT_REDEMPTION",
        reviewState: "REVIEWED",
      });
    }
    if (pt.flowBtg > 0) {
      invMovRows.push({
        userId,
        investmentId: invCdbBtg.id,
        externalId: `demo-buy-btg-${ym}`,
        movementDate: midDate > obsDate ? obsDate : midDate,
        originalType: "BUY",
        movementType: "CREDIT",
        currency: "BRL",
        amount: brlStr(pt.flowBtg),
        netAmount: brlStr(pt.flowBtg),
        classification: "INVESTMENT_APPLICATION",
        reviewState: "REVIEWED",
      });
    }

    // Proportional split of observed snapshots across the 5 positions
    const itauCdbVal = Number(brlStr(pt.itau * (18420 / 32880)));
    const itauTesVal = Number(brlStr(pt.itau * (9640 / 32880)));
    const itauFiiVal = Number(brlStr(pt.itau - itauCdbVal - itauTesVal));
    const btgCdbVal = Number(brlStr(pt.btg * (6380 / 9620)));
    const btgEtfVal = Number(brlStr(pt.btg - btgCdbVal));

    invSnapRows.push(
      {
        userId,
        investmentId: invCdbItau.id,
        observedOn: obsDate,
        catalogToken: tokenItau,
        positionDate: obsDate,
        currency: "BRL",
        balance: brlStr(itauCdbVal),
      },
      {
        userId,
        investmentId: invTesouro.id,
        observedOn: obsDate,
        catalogToken: tokenItau,
        positionDate: obsDate,
        currency: "BRL",
        balance: brlStr(itauTesVal),
      },
      {
        userId,
        investmentId: invFii.id,
        observedOn: obsDate,
        catalogToken: tokenItau,
        positionDate: obsDate,
        currency: "BRL",
        balance: brlStr(itauFiiVal),
      },
      {
        userId,
        investmentId: invCdbBtg.id,
        observedOn: obsDate,
        catalogToken: tokenBtg,
        positionDate: obsDate,
        currency: "BRL",
        balance: brlStr(btgCdbVal),
      },
      {
        userId,
        investmentId: invEtf.id,
        observedOn: obsDate,
        catalogToken: tokenBtg,
        positionDate: obsDate,
        currency: "BRL",
        balance: brlStr(btgEtfVal),
      },
    );

    const bankNu = pt.offset === 0 ? 3850 : 3100 + (pt.offset + 12) * 55;
    const bankItau = pt.offset === 0 ? 2400 : 1950 + (pt.offset + 12) * 35;
    const bankTot = bankNu + bankItau;
    const invTot = pt.itau + pt.btg;

    balSnapRows.push(
      {
        userId,
        accountId: accNuChecking.id,
        observedOn: obsDate,
        catalogToken: tokenNu,
        currency: "BRL",
        balance: brlStr(bankNu),
      },
      {
        userId,
        accountId: accItauChecking.id,
        observedOn: obsDate,
        catalogToken: tokenItau,
        currency: "BRL",
        balance: brlStr(bankItau),
      },
    );

    obsRows.push(
      {
        userId,
        connectionId: connNu.id,
        step: "INVESTMENTS",
        observedOn: obsDate,
        cohort: sha256([]),
        value: "0.00",
      },
      {
        userId,
        connectionId: connItau.id,
        step: "INVESTMENTS",
        observedOn: obsDate,
        cohort: itauInvCohort,
        value: brlStr(pt.itau),
      },
      {
        userId,
        connectionId: connBtg.id,
        step: "INVESTMENTS",
        observedOn: obsDate,
        cohort: btgInvCohort,
        value: brlStr(pt.btg),
      },
      {
        userId,
        connectionId: connNu.id,
        step: "ACCOUNTS",
        observedOn: obsDate,
        cohort: nuAccCohort,
        value: brlStr(bankNu),
      },
      {
        userId,
        connectionId: connItau.id,
        step: "ACCOUNTS",
        observedOn: obsDate,
        cohort: itauAccCohort,
        value: brlStr(bankItau),
      },
      {
        userId,
        connectionId: connBtg.id,
        step: "ACCOUNTS",
        observedOn: obsDate,
        cohort: btgAccCohort,
        value: "0.00",
      },
    );

    wealthSnapRows.push({
      userId,
      observedOn: obsDate,
      currency: "BRL",
      bankBalanceTotal: brlStr(bankTot),
      investmentsTotal: brlStr(invTot),
      knownLiabilitiesTotal: "0.00",
      knownAssetsTotal: brlStr(bankTot + invTot),
      estimatedNetWealth: brlStr(bankTot + invTot),
      coveredConnections: 3,
      totalConnections: 3,
      cohort: sha256([connNu.id, connItau.id, connBtg.id].sort()),
      hasOverlap: false,
      isStale: false,
      sourceObservedAt: nowTs,
      liabilitiesComplete: true,
    });
  }

  await db.investmentTransaction.createMany({ data: invMovRows });
  await db.investmentSnapshot.createMany({ data: invSnapRows });
  await db.balanceSnapshot.createMany({ data: balSnapRows });
  await db.dashboardCatalogObservation.createMany({ data: obsRows });
  await db.wealthHistorySnapshot.createMany({ data: wealthSnapRows });

  // 8. Monthly Budgets (current month + 2 previous months)
  for (const offset of [-2, -1, 0]) {
    const { year, month } = shiftMonth(today, offset);
    const ym = `${year}-${String(month + 1).padStart(2, "0")}`;
    const budget = await db.monthlyBudget.create({
      data: {
        userId,
        month: ym,
        currency: "BRL",
        overallLimit: "5400.00",
        note: "Planejamento mensal equilibrado com meta de poupança acima de 35%.",
      },
    });
    await db.budgetCategoryLimit.createMany({
      data: [
        {
          userId,
          budgetId: budget.id,
          categoryId: catId("housing"),
          limitAmount: "2600.00",
        },
        {
          userId,
          budgetId: budget.id,
          categoryId: catId("groceries"),
          limitAmount: "950.00",
        },
        {
          userId,
          budgetId: budget.id,
          categoryId: catId("restaurants"),
          limitAmount: "450.00",
        },
        {
          userId,
          budgetId: budget.id,
          categoryId: catId("delivery"),
          limitAmount: "300.00",
        },
        {
          userId,
          budgetId: budget.id,
          categoryId: catId("subscriptions"),
          limitAmount: "300.00",
        },
        {
          userId,
          budgetId: budget.id,
          categoryId: catId("leisure"),
          limitAmount: "450.00",
        },
      ],
    });
  }

  // 9. Financial Goals (3 stages: linked reserve 74%, independent travel 45%, completed 100%)
  await db.financialGoal.create({
    data: {
      userId,
      name: "Reserva de emergência",
      description: "6 meses de despesas essenciais em CDB de liquidez diária.",
      kind: "emergency_reserve",
      icon: "shield",
      color: "green",
      currency: "BRL",
      targetAmount: "25000.00",
      targetDate: addDays(today, 360),
      status: "ACTIVE",
      linkedInvestmentId: invCdbItau.id,
      linkedAllocationAmount: "18420.00",
    },
  });

  const goalTravel = await db.financialGoal.create({
    data: {
      userId,
      name: "Viagem Europa 2027",
      description: "Passagens, hospedagem e reserva cambial planejada.",
      kind: "travel",
      icon: "plane",
      color: "blue",
      currency: "BRL",
      targetAmount: "15000.00",
      targetDate: addDays(today, 540),
      status: "ACTIVE",
    },
  });
  await db.goalContribution.createMany({
    data: [
      {
        userId,
        goalId: goalTravel.id,
        amount: "2250.00",
        contributionDate: utcDay(
          shiftMonth(today, -4).year,
          shiftMonth(today, -4).month,
          15,
        ),
        note: "Aporte inicial de planejamento",
      },
      {
        userId,
        goalId: goalTravel.id,
        amount: "2250.00",
        contributionDate: utcDay(
          shiftMonth(today, -2).year,
          shiftMonth(today, -2).month,
          15,
        ),
        note: "Aporte bimestral",
      },
      {
        userId,
        goalId: goalTravel.id,
        amount: "2250.00",
        contributionDate: addDays(today, -12),
        note: "Reforço da meta",
      },
    ],
  });

  const goalCourse = await db.financialGoal.create({
    data: {
      userId,
      name: "Certificação Arquitetura Cloud",
      description: "Formação concluída com recursos próprios sem parcelamento.",
      kind: "education",
      icon: "school",
      color: "purple",
      currency: "BRL",
      targetAmount: "4800.00",
      targetDate: addDays(today, -15),
      status: "COMPLETED",
    },
  });
  await db.goalContribution.create({
    data: {
      userId,
      goalId: goalCourse.id,
      amount: "4800.00",
      contributionDate: addDays(today, -30),
      note: "Meta concluída integralmente",
    },
  });

  // 10. Preferences, Automation & Notifications
  await db.experiencePreference.create({
    data: {
      userId,
      hidden: false,
      collapsed: false,
      theme: "dark",
      period: "month",
      density: "comfortable",
      insightDisplay: "all",
      healthTarget: 6,
      widgets: [
        "wealth",
        "health",
        "cash",
        "history",
        "categories",
        "budgets",
        "goals",
        "attention",
        "recent",
      ],
      indicators: [
        "bank",
        "portfolio",
        "liabilities",
        "income",
        "expense",
        "result",
      ],
    },
  });

  await db.automationPreference.create({
    data: {
      userId,
      autoSyncEnabled: true,
      lastAutoSyncRunAt: nowTs,
      lastAutoSyncStatus: "SUCCEEDED",
      pushEnabled: false,
      notifySubscriptions: true,
      notifyBills: true,
      notifyBudgets: true,
      notifyGoals: true,
      notifySync: true,
      notifyIntelligence: true,
      quietHoursEnabled: true,
      quietHoursStart: 22,
      quietHoursEnd: 8,
    },
  });

  await db.nanceUsageQuota.create({
    data: {
      userId,
      dailyDay: todayIso,
      externalAiConsent: true,
      externalAiConsentAt: nowTs,
      externalAiConsentProvider: consentKeyForProvider(DEMO_SIMULATED_PROVIDER),
    },
  });

  await db.appNotification.createMany({
    data: [
      {
        userId,
        dedupeKey: `demo-notif-bill-${monthKeyOf(today)}`,
        category: "bills",
        severity: "info",
        title: "Fatura Itaú Click vence em 6 dias",
        body: "Sua fatura fechada de R$ 685,00 está dentro do orçamento previsto para o mês.",
        privateTitle: "Lembrete de vencimento de fatura",
        privateBody:
          "Há uma fatura de cartão com vencimento nos próximos dias.",
        href: "/app/cartoes",
        readAt: null,
        createdAt: addDays(nowTs, -1),
      },
      {
        userId,
        dedupeKey: `demo-notif-goal-${monthKeyOf(today)}`,
        category: "goals",
        severity: "info",
        title: "Reserva de emergência passou de 73%",
        body: "O CDB Liquidez Diária vinculado já acumula R$ 18.420,00 de R$ 25.000,00.",
        privateTitle: "Progresso atualizado em suas metas",
        privateBody: "Uma de suas metas financeiras avançou esta semana.",
        href: "/app/metas",
        readAt: addDays(nowTs, -2),
        createdAt: addDays(nowTs, -3),
      },
      {
        userId,
        dedupeKey: `demo-notif-sub-${monthKeyOf(today)}`,
        category: "subscriptions",
        severity: "info",
        title: "5 assinaturas recorrentes acompanhadas",
        body: "Total recorrente mensal consolidado em R$ 374,60 sem cobranças duplicadas.",
        privateTitle: "Resumo de assinaturas atualizado",
        privateBody: "Suas cobranças recorrentes foram consolidadas.",
        href: "/app/assinaturas",
        readAt: addDays(nowTs, -4),
        createdAt: addDays(nowTs, -5),
      },
    ],
  });

  // 11. Pre-seeded realistic Nance AI conversation (explicitly labeled as simulated demo!)
  const conv = await db.nanceConversation.create({
    data: {
      userId,
      title: "Resumo do mês, reserva e ritmo do orçamento",
      createdAt: addDays(nowTs, -1),
      updatedAt: nowTs,
    },
  });
  await db.nanceMessage.createMany({
    data: [
      {
        userId,
        conversationId: conv.id,
        role: "user",
        content:
          "Como está meu patrimônio hoje, minha reserva de emergência e o ritmo do orçamento deste mês?",
        createdAt: new Date(nowTs.getTime() - 120_000),
      },
      {
        userId,
        conversationId: conv.id,
        role: "assistant",
        content: [
          "Seu cenário financeiro deste mês está equilibrado e com margem saudável de poupança:",
          "• Patrimônio consolidado: R$ 48.750,00, compostos por R$ 6.250,00 disponíveis em contas (Nubank e Itaú) e R$ 42.500,00 investidos em 5 ativos.",
          "• Reserva imediata: R$ 31.050,00 em liquidez imediata confirmada (contas + CDBs 100% e 110% CDI), cobrindo com folga a meta de 6 meses de gastos essenciais.",
          "• Orçamento e fluxo: o teto mensal de R$ 5.400,00 segue compatível com a renda e as metas, mantendo taxa de poupança próxima de 39%.",
          "Resposta simulada no ambiente de demonstração a partir dos dados fictícios locais (sem chamada externa de IA).",
        ].join("\n\n"),
        toolsUsed: [
          "get_accounts_and_wealth",
          "get_financial_health",
          "get_budgets_status",
        ],
        moduleLinks: [
          { label: "Abrir Saúde financeira", href: "/app/saude" },
          { label: "Abrir Orçamentos", href: "/app/orcamentos" },
          { label: "Abrir Investimentos", href: "/app/investimentos" },
        ],
        createdAt: new Date(nowTs.getTime() - 110_000),
      },
      {
        userId,
        conversationId: conv.id,
        role: "user",
        content:
          "E como estão minhas faturas de cartão e assinaturas recorrentes?",
        createdAt: new Date(nowTs.getTime() - 60_000),
      },
      {
        userId,
        conversationId: conv.id,
        role: "assistant",
        content: [
          "Consolidando os 3 cartões e as cobranças recorrentes:",
          "• Nubank Ultravioleta: fatura aberta em R$ 1.240,50 (vencimento no próximo mês).",
          "• Itaú Click: fatura fechada de R$ 685,00 com vencimento em 6 dias.",
          "• BTG Black: fatura fechada de R$ 420,00 com R$ 200,00 já pagos (restam R$ 220,00).",
          "• Assinaturas ativas: 4 serviços digitais e contas fixas acompanhadas (incluindo ChatGPT Plus já convertido para R$ 107,00 em BRL), sem dupla contabilização nos pagamentos de fatura.",
          "Resposta simulada no ambiente de demonstração a partir dos dados fictícios locais (sem chamada externa de IA).",
        ].join("\n\n"),
        toolsUsed: ["get_cards_and_bills", "get_subscriptions_summary"],
        moduleLinks: [
          { label: "Abrir Cartões", href: "/app/cartoes" },
          { label: "Abrir Assinaturas", href: "/app/assinaturas" },
        ],
        createdAt: new Date(nowTs.getTime() - 50_000),
      },
    ],
  });

  return {
    userId,
    email,
    displayName: DEMO_OWNER_DISPLAY_NAME,
    referenceDayIso: todayIso,
  };
}
