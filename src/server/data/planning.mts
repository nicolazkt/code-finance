import Decimal from "decimal.js";
import {
  evaluateMonthlyBudget,
  previousCivilMonth,
  suggestMonthlyBudget,
  type BudgetEvaluation,
  type BudgetSuggestion,
} from "../../domain/finance/budgets.mts";
import {
  evaluateFinancialGoals,
  type GoalsSummary,
  type StoredGoal,
} from "../../domain/finance/goals.mts";
import {
  buildMonthlyPlanningOverview,
  buildPlanningInsights,
  type MonthlyPlanningOverview,
} from "../../domain/finance/planning.mts";
import {
  buildFinancialReport,
  type FinancialReportSummary,
} from "../../domain/finance/reports.mts";
import { experienceRange } from "../../domain/finance/experience-analytics.mts";
import {
  currentBrazilianDay,
  isoDay,
  movementDate,
} from "../../domain/finance/values.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";
import type { GoalStatus } from "../../generated/prisma/enums.mts";
import { readFlowRows } from "./financial-flow.mts";
import { readExperienceIntelligence } from "./experience-analytics.mts";
import { accountDisplayName, institutionName } from "./financial-workspace.mts";

export async function readBudgetsWorkspace(
  db: PrismaClient,
  userId: string,
  {
    month,
    healthTarget = 3,
    now = new Date(),
  }: { month?: string; healthTarget?: number; now?: Date } = {},
) {
  const todayIso = isoDay(currentBrazilianDay(now));
  const selectedMonth = month ?? todayIso.slice(0, 7);
  const sixMonthsBack = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6, 1),
  );
  const [y, m] = selectedMonth.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 0));
  const queryThrough = monthEnd > now ? monthEnd : now;
  const queryFrom =
    new Date(Date.UTC(y, m - 1, 1)) < sixMonthsBack
      ? new Date(Date.UTC(y, m - 1, 1))
      : sixMonthsBack;

  const [budget, historyBudgets, categories, flowRows, intelligence] =
    await Promise.all([
      db.monthlyBudget.findUnique({
        where: { userId_month: { userId, month: selectedMonth } },
        select: {
          id: true,
          month: true,
          currency: true,
          overallLimit: true,
          note: true,
          items: {
            select: { id: true, categoryId: true, limitAmount: true },
            orderBy: { createdAt: "asc" },
          },
        },
      }),
      db.monthlyBudget.findMany({
        where: { userId },
        orderBy: { month: "desc" },
        take: 12,
        select: {
          id: true,
          month: true,
          overallLimit: true,
          _count: { select: { items: true } },
        },
      }),
      db.category.findMany({
        where: { userId },
        orderBy: [{ parentId: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          parentId: true,
          color: true,
          icon: true,
        },
      }),
      db.$transaction(
        (tx) =>
          readFlowRows(
            tx,
            userId,
            { movementDate: { gte: queryFrom, lte: queryThrough } },
            queryThrough,
          ),
        { isolationLevel: "RepeatableRead", timeout: 15_000 },
      ),
      readExperienceIntelligence(db, userId, { healthTarget, now }).catch(
        () => null,
      ),
    ]);

  const mappedBudget = budget
    ? {
        ...budget,
        overallLimit: budget.overallLimit?.toString() ?? null,
        items: budget.items.map((item) => ({
          ...item,
          limitAmount: item.limitAmount.toString(),
        })),
      }
    : null;

  const evaluation: BudgetEvaluation = evaluateMonthlyBudget({
    month: selectedMonth,
    budget: mappedBudget,
    rows: flowRows,
    categories,
    now,
  });

  const suggestion: BudgetSuggestion = suggestMonthlyBudget({
    rows: flowRows,
    categories,
    habitualExpense: intelligence?.expenseEstimate.netExpenseReference ?? null,
    knownIncome: intelligence?.history.income ?? null,
    coveragePercent: intelligence?.health.coverage.monetaryPercent ?? null,
    coveredClosedMonths: intelligence
      ? intelligence.monthlyHistory.map((point) => point.month)
      : null,
    coverageSufficient: intelligence
      ? intelligence.health.coverage.monetaryPercent >= 70 &&
        intelligence.monthlyHistory.length > 0
      : null,
    now,
  });

  const prevMonth = previousCivilMonth(selectedMonth);
  const hasPreviousBudget = historyBudgets.some((b) => b.month === prevMonth);

  return {
    selectedMonth,
    previousMonth: prevMonth,
    hasPreviousBudget,
    evaluation,
    suggestion,
    categories,
    history: historyBudgets.map((b) => ({
      id: b.id,
      month: b.month,
      overallLimit: b.overallLimit?.toString() ?? null,
      categoryCount: b._count.items,
    })),
    intelligence,
  };
}

export async function readGoalsWorkspace(
  db: PrismaClient,
  userId: string,
  {
    healthTarget = 3,
    now = new Date(),
  }: { healthTarget?: number; now?: Date } = {},
) {
  const [rawGoals, accounts, investments, intelligence] = await Promise.all([
    db.financialGoal.findMany({
      where: { userId },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        name: true,
        description: true,
        kind: true,
        icon: true,
        color: true,
        currency: true,
        targetAmount: true,
        targetDate: true,
        status: true,
        linkedAccountId: true,
        linkedInvestmentId: true,
        linkedAllocationAmount: true,
        linkedAccount: {
          select: {
            id: true,
            connectionId: true,
            name: true,
            displayName: true,
            balance: true,
            balanceInvestmentTreatment: true,
            currency: true,
            availability: true,
          },
        },
        linkedInvestment: {
          select: {
            id: true,
            connectionId: true,
            name: true,
            balance: true,
            currency: true,
            availability: true,
            status: true,
          },
        },
        contributions: {
          orderBy: [{ contributionDate: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            amount: true,
            contributionDate: true,
            note: true,
          },
        },
      },
    }),
    db.account.findMany({
      where: { userId, type: "BANK", currency: "BRL" },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        displayName: true,
        balance: true,
        availability: true,
        connection: {
          select: { institution: true, displayName: true, source: true },
        },
      },
    }),
    db.investment.findMany({
      where: { userId, currency: "BRL", status: { not: "TOTAL_WITHDRAWAL" } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        balance: true,
        availability: true,
        connection: {
          select: { institution: true, displayName: true, source: true },
        },
      },
    }),
    readExperienceIntelligence(db, userId, { healthTarget, now }).catch(
      () => null,
    ),
  ]);

  const storedGoals: StoredGoal[] = rawGoals.map((g) => ({
    id: g.id,
    name: g.name,
    description: g.description,
    kind: g.kind,
    icon: g.icon,
    color: g.color,
    currency: g.currency,
    targetAmount: g.targetAmount.toString(),
    targetDate: g.targetDate,
    status: g.status,
    linkedAccountId: g.linkedAccountId,
    linkedAccountName: g.linkedAccount
      ? accountDisplayName(g.linkedAccount)
      : null,
    linkedAccountBalance: g.linkedAccount?.balance?.toString() ?? null,
    linkedAccountAvailable:
      g.linkedAccount?.availability === "AVAILABLE" &&
      g.linkedAccount.currency === "BRL",
    linkedAccountConnectionId: g.linkedAccount?.connectionId ?? null,
    linkedAccountBalanceTreatment:
      g.linkedAccount?.balanceInvestmentTreatment ?? null,
    linkedInvestmentId: g.linkedInvestmentId,
    linkedInvestmentName: g.linkedInvestment?.name ?? null,
    linkedInvestmentBalance: g.linkedInvestment?.balance?.toString() ?? null,
    linkedInvestmentAvailable:
      g.linkedInvestment?.availability === "AVAILABLE" &&
      g.linkedInvestment.currency === "BRL" &&
      g.linkedInvestment.status !== "TOTAL_WITHDRAWAL",
    linkedInvestmentConnectionId: g.linkedInvestment?.connectionId ?? null,
    linkedAllocationAmount: g.linkedAllocationAmount?.toString() ?? null,
    contributions: g.contributions.map((c) => ({
      id: c.id,
      amount: c.amount.toString(),
      contributionDate: c.contributionDate,
      note: c.note,
    })),
  }));

  const summary: GoalsSummary = evaluateFinancialGoals({
    goals: storedGoals,
    estimatedSavingsMonthly:
      intelligence?.expenseEstimate.estimatedSavingsMonthly ?? null,
    now,
  });

  return {
    summary,
    linkableAccounts: accounts.map((a) => ({
      id: a.id,
      label: `${accountDisplayName(a)} · ${institutionName(a.connection)}`,
    })),
    linkableInvestments: investments.map((i) => ({
      id: i.id,
      label: `${i.name ?? "Investimento"} · ${institutionName(i.connection)}`,
    })),
    intelligence,
  };
}

export async function readIntegratedPlanning(
  db: PrismaClient,
  userId: string,
  {
    month,
    healthTarget = 3,
    now = new Date(),
  }: { month?: string; healthTarget?: number; now?: Date } = {},
) {
  const [budgetsData, goalsData] = await Promise.all([
    readBudgetsWorkspace(db, userId, { month, healthTarget, now }),
    readGoalsWorkspace(db, userId, { healthTarget, now }),
  ]);

  const intelligence = budgetsData.intelligence ?? goalsData.intelligence;
  const overview: MonthlyPlanningOverview = buildMonthlyPlanningOverview({
    month: budgetsData.selectedMonth,
    observedMonthlyIncome: intelligence?.history.income ?? null,
    knownCommitments: intelligence?.obligationsForecast.total ?? null,
    projectedDisbursements:
      intelligence?.spendingForecast.totalExpected ?? null,
    estimatedSavingsCapacity:
      intelligence?.expenseEstimate.estimatedSavingsMonthly ?? null,
    budget: budgetsData.evaluation,
    goals: goalsData.summary,
  });

  const referenceDate = isoDay(currentBrazilianDay(now));
  const insights = buildPlanningInsights({
    budget: budgetsData.evaluation,
    goals: goalsData.summary,
    estimatedSavingsCapacity:
      intelligence?.expenseEstimate.estimatedSavingsMonthly ?? null,
    referenceDate,
  });

  return {
    budgets: budgetsData,
    goals: goalsData,
    overview,
    insights,
    intelligence,
  };
}

export async function readReportScopeMetadata(
  db: PrismaClient,
  userId: string,
  {
    periodo,
    inicio,
    fim,
    instituicao,
    now = new Date(),
  }: {
    periodo?: string;
    inicio?: string;
    fim?: string;
    instituicao?: string;
    now?: Date;
  } = {},
) {
  const range = experienceRange(
    { periodo: periodo ?? "year", inicio, fim },
    now,
  );
  const connections = await db.bankConnection.findMany({
    where: { userId },
    select: { id: true, institution: true, displayName: true, source: true },
  });
  const institutionMap = new Map(
    connections.map((c) => [c.id, institutionName(c)]),
  );
  const selectedInstitution =
    instituicao && institutionMap.has(instituicao) ? instituicao : null;
  return {
    range,
    from: isoDay(range.from),
    to: isoDay(range.to),
    selectedInstitution,
    selectedInstitutionLabel: selectedInstitution
      ? (institutionMap.get(selectedInstitution) ?? null)
      : null,
  };
}

export async function readFinancialReportWorkspace(
  db: PrismaClient,
  userId: string,
  {
    periodo,
    inicio,
    fim,
    instituicao,
    healthTarget = 3,
    now = new Date(),
  }: {
    periodo?: string;
    inicio?: string;
    fim?: string;
    instituicao?: string;
    healthTarget?: number;
    now?: Date;
  } = {},
) {
  const range = experienceRange(
    { periodo: periodo ?? "year", inicio, fim },
    now,
  );
  const fromIso = isoDay(range.from);
  const toIso = isoDay(range.to);
  const fromMonth = fromIso.slice(0, 7);
  const toMonth = toIso.slice(0, 7);

  const [accounts, investments, periodStoredBudgets, flowRows, planning] =
    await Promise.all([
      db.account.findMany({
        where: { userId },
        select: {
          id: true,
          type: true,
          currency: true,
          balance: true,
          availability: true,
          connectionId: true,
          connection: {
            select: {
              id: true,
              institution: true,
              displayName: true,
              source: true,
            },
          },
        },
      }),
      db.investment.findMany({
        where: { userId, currency: "BRL", status: { not: "TOTAL_WITHDRAWAL" } },
        select: {
          id: true,
          connectionId: true,
          balance: true,
          availability: true,
        },
      }),
      db.monthlyBudget.findMany({
        where: { userId, month: { gte: fromMonth, lte: toMonth } },
        orderBy: { month: "asc" },
        select: {
          id: true,
          month: true,
          currency: true,
          overallLimit: true,
          note: true,
          items: {
            select: { id: true, categoryId: true, limitAmount: true },
            orderBy: { createdAt: "asc" },
          },
        },
      }),
      db.$transaction(
        (tx) =>
          readFlowRows(
            tx,
            userId,
            { movementDate: { gte: range.from, lte: range.to } },
            range.to,
          ),
        { isolationLevel: "RepeatableRead", timeout: 15_000 },
      ),
      readIntegratedPlanning(db, userId, {
        month: toMonth,
        healthTarget,
        now,
      }),
    ]);

  const institutionByAccountId = new Map<string, string>();
  const institutionOptionsMap = new Map<string, string>();
  for (const acc of accounts) {
    const label = institutionName(acc.connection);
    institutionByAccountId.set(acc.id, acc.connectionId);
    institutionOptionsMap.set(acc.connectionId, label);
  }

  const validInstitution =
    instituicao && institutionOptionsMap.has(instituicao) ? instituicao : null;
  const selectedInstitutionLabel = validInstitution
    ? (institutionOptionsMap.get(validInstitution) ?? null)
    : null;

  const report: FinancialReportSummary = buildFinancialReport({
    rows: flowRows,
    from: fromIso,
    to: toIso,
    institutionByAccountId,
    institutionFilter: validInstitution,
  });

  // Evaluate all budgets falling within [fromMonth..toMonth] for period consistency
  const periodBudgets: BudgetEvaluation[] = periodStoredBudgets.map((b) =>
    evaluateMonthlyBudget({
      month: b.month,
      budget: {
        ...b,
        overallLimit: b.overallLimit?.toString() ?? null,
        items: b.items.map((item) => ({
          ...item,
          limitAmount: item.limitAmount.toString(),
        })),
      },
      rows: flowRows,
      categories: planning.budgets.categories,
      now,
    }),
  );

  // Observed BRL account balances & investments scoped to selectedInstitution when active
  const scopedBankAccounts = accounts.filter(
    (a) =>
      a.type === "BANK" &&
      a.currency === "BRL" &&
      a.availability === "AVAILABLE" &&
      a.balance !== null &&
      (!validInstitution || a.connectionId === validInstitution),
  );
  const scopedInvestments = investments.filter(
    (i) =>
      i.availability === "AVAILABLE" &&
      i.balance !== null &&
      (!validInstitution || i.connectionId === validInstitution),
  );

  const observedAccountsBalance = scopedBankAccounts.length
    ? scopedBankAccounts
        .reduce((sum, a) => sum.plus(a.balance!.toString()), new Decimal(0))
        .toFixed()
    : null;
  const observedInvestmentsBalance = scopedInvestments.length
    ? scopedInvestments
        .reduce((sum, i) => sum.plus(i.balance!.toString()), new Decimal(0))
        .toFixed()
    : null;

  return {
    range,
    from: fromIso,
    to: toIso,
    report,
    periodBudgets,
    observedAccountsBalance,
    observedInvestmentsBalance,
    institutions: [...institutionOptionsMap.entries()].map(([id, label]) => ({
      id,
      label,
    })),
    selectedInstitution: validInstitution,
    selectedInstitutionLabel,
    planning,
  };
}

// --- Authorized owner-scoped mutations ---

export async function saveOverallBudget(
  db: PrismaClient,
  userId: string,
  {
    month,
    overallLimit,
    note,
  }: { month: string; overallLimit: string | null; note?: string },
) {
  return db.monthlyBudget.upsert({
    where: { userId_month: { userId, month } },
    create: {
      userId,
      month,
      currency: "BRL",
      overallLimit,
      note: note || null,
    },
    update: {
      overallLimit,
      note: note || null,
    },
    select: { id: true },
  });
}

export async function saveCategoryBudgetLimit(
  db: PrismaClient,
  userId: string,
  {
    month,
    categoryId,
    limitAmount,
  }: { month: string; categoryId: string; limitAmount: string },
) {
  return db.$transaction(async (tx) => {
    const ownedCategory = await tx.category.findUnique({
      where: { userId_id: { userId, id: categoryId } },
      select: { id: true },
    });
    if (!ownedCategory) throw new Error("category-not-found");

    const budget = await tx.monthlyBudget.upsert({
      where: { userId_month: { userId, month } },
      create: { userId, month, currency: "BRL" },
      update: {},
      select: { id: true },
    });

    return tx.budgetCategoryLimit.upsert({
      where: {
        userId_budgetId_categoryId: {
          userId,
          budgetId: budget.id,
          categoryId,
        },
      },
      create: {
        userId,
        budgetId: budget.id,
        categoryId,
        limitAmount,
      },
      update: { limitAmount },
      select: { id: true },
    });
  });
}

export async function removeCategoryBudgetLimit(
  db: PrismaClient,
  userId: string,
  limitId: string,
) {
  return db.budgetCategoryLimit.deleteMany({
    where: { userId, id: limitId },
  });
}

export async function reuseMonthlyBudget(
  db: PrismaClient,
  userId: string,
  fromMonth: string,
  toMonth: string,
) {
  return db.$transaction(async (tx) => {
    const source = await tx.monthlyBudget.findUnique({
      where: { userId_month: { userId, month: fromMonth } },
      include: { items: true },
    });
    if (!source) return false;

    const target = await tx.monthlyBudget.upsert({
      where: { userId_month: { userId, month: toMonth } },
      create: {
        userId,
        month: toMonth,
        currency: source.currency,
        overallLimit: source.overallLimit,
        note: source.note,
      },
      update: {
        overallLimit: source.overallLimit,
        note: source.note,
      },
      select: { id: true },
    });

    for (const item of source.items) {
      await tx.budgetCategoryLimit.upsert({
        where: {
          userId_budgetId_categoryId: {
            userId,
            budgetId: target.id,
            categoryId: item.categoryId,
          },
        },
        create: {
          userId,
          budgetId: target.id,
          categoryId: item.categoryId,
          limitAmount: item.limitAmount,
        },
        update: { limitAmount: item.limitAmount },
      });
    }
    return true;
  });
}

export async function createFinancialGoal(
  db: PrismaClient,
  userId: string,
  input: {
    name: string;
    description?: string;
    kind: string;
    icon: string;
    color: string;
    targetAmount: string;
    targetDate: string | null;
    linkedAccountId: string | null;
    linkedInvestmentId: string | null;
    linkedAllocationAmount: string | null;
  },
) {
  return db.$transaction(async (tx) => {
    if (input.linkedAccountId) {
      const acc = await tx.account.findUnique({
        where: { userId_id: { userId, id: input.linkedAccountId } },
        select: { id: true },
      });
      if (!acc) throw new Error("account-not-found");
    }
    if (input.linkedInvestmentId) {
      const inv = await tx.investment.findUnique({
        where: { userId_id: { userId, id: input.linkedInvestmentId } },
        select: { id: true },
      });
      if (!inv) throw new Error("investment-not-found");
    }
    return tx.financialGoal.create({
      data: {
        userId,
        name: input.name,
        description: input.description || null,
        kind: input.kind,
        icon: input.icon,
        color: input.color,
        currency: "BRL",
        targetAmount: input.targetAmount,
        targetDate: input.targetDate ? movementDate(input.targetDate) : null,
        linkedAccountId: input.linkedAccountId,
        linkedInvestmentId: input.linkedInvestmentId,
        linkedAllocationAmount: input.linkedAllocationAmount,
      },
      select: { id: true },
    });
  });
}

export async function updateFinancialGoal(
  db: PrismaClient,
  userId: string,
  input: {
    id: string;
    name: string;
    description?: string;
    kind: string;
    icon: string;
    color: string;
    targetAmount: string;
    targetDate: string | null;
    status: GoalStatus;
    linkedAccountId: string | null;
    linkedInvestmentId: string | null;
    linkedAllocationAmount: string | null;
  },
) {
  return db.$transaction(async (tx) => {
    const existing = await tx.financialGoal.findUnique({
      where: { userId_id: { userId, id: input.id } },
      select: { id: true },
    });
    if (!existing) throw new Error("goal-not-found");

    if (input.linkedAccountId) {
      const acc = await tx.account.findUnique({
        where: { userId_id: { userId, id: input.linkedAccountId } },
        select: { id: true },
      });
      if (!acc) throw new Error("account-not-found");
    }
    if (input.linkedInvestmentId) {
      const inv = await tx.investment.findUnique({
        where: { userId_id: { userId, id: input.linkedInvestmentId } },
        select: { id: true },
      });
      if (!inv) throw new Error("investment-not-found");
    }

    return tx.financialGoal.update({
      where: { userId_id: { userId, id: input.id } },
      data: {
        name: input.name,
        description: input.description || null,
        kind: input.kind,
        icon: input.icon,
        color: input.color,
        targetAmount: input.targetAmount,
        targetDate: input.targetDate ? movementDate(input.targetDate) : null,
        status: input.status,
        linkedAccountId: input.linkedAccountId,
        linkedInvestmentId: input.linkedInvestmentId,
        linkedAllocationAmount: input.linkedAllocationAmount,
      },
      select: { id: true },
    });
  });
}

export async function addGoalContribution(
  db: PrismaClient,
  userId: string,
  {
    goalId,
    amount,
    contributionDate,
    note,
  }: {
    goalId: string;
    amount: string;
    contributionDate: string;
    note?: string;
  },
) {
  return db.$transaction(async (tx) => {
    const goal = await tx.financialGoal.findUnique({
      where: { userId_id: { userId, id: goalId } },
      select: { id: true },
    });
    if (!goal) throw new Error("goal-not-found");
    return tx.goalContribution.create({
      data: {
        userId,
        goalId,
        amount,
        contributionDate: movementDate(contributionDate),
        note: note || null,
      },
      select: { id: true },
    });
  });
}

export async function removeGoalContribution(
  db: PrismaClient,
  userId: string,
  contributionId: string,
) {
  return db.goalContribution.deleteMany({
    where: { userId, id: contributionId },
  });
}

export async function deleteFinancialGoal(
  db: PrismaClient,
  userId: string,
  goalId: string,
) {
  return db.financialGoal.deleteMany({
    where: { userId, id: goalId },
  });
}
