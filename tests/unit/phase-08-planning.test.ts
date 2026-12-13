import { describe, expect, it } from "vitest";
import {
  evaluateMonthlyBudget,
  suggestMonthlyBudget,
  type BudgetCategoryNode,
} from "@/domain/finance/budgets.mts";
import { evaluateFinancialGoals } from "@/domain/finance/goals.mts";
import {
  buildMonthlyPlanningOverview,
  buildPlanningInsights,
} from "@/domain/finance/planning.mts";
import {
  buildFinancialReport,
  sanitizeCsvCell,
  serializeReportCsv,
} from "@/domain/finance/reports.mts";
import {
  nanceHealthVoice,
  resolveNanceState,
} from "@/components/workspace/nance";
import type { FinancialRecordWithOriginal } from "@/domain/finance/cash-flow.mts";

function day(iso: string) {
  return new Date(`${iso}T00:00:00Z`);
}

const categories: BudgetCategoryNode[] = [
  {
    id: "cat-food",
    name: "Alimentação",
    parentId: null,
    color: "blue",
    icon: "utensils",
  },
  {
    id: "cat-delivery",
    name: "Delivery",
    parentId: "cat-food",
    color: "blue",
    icon: "bag",
  },
  {
    id: "cat-transport",
    name: "Transporte",
    parentId: null,
    color: "emerald",
    icon: "car",
  },
];

describe("Fase 08 — Orçamentos inteligentes (cálculo, subcategorias, estornos, cobertura e exclusões)", () => {
  it("calcula consumo sem duplicar subcategorias, exclui faturas/transferências/aplicações, abate estorno confirmado e diferencia gastos provisórios", () => {
    const purchase: FinancialRecordWithOriginal = {
      id: "tx-food-1",
      accountId: "bank-1",
      accountType: "BANK",
      movementDate: day("2026-12-03"),
      amount: "-400.00",
      currency: "BRL",
      status: "POSTED",
      classification: "EXPENSE",
      category: "Alimentação",
      categoryId: "cat-food",
      categoryReason: "PROVIDER_CATEGORY",
      operationType: null,
      transfer: false,
      original: null,
    };

    const rows: FinancialRecordWithOriginal[] = [
      purchase,
      {
        id: "tx-del-1",
        accountId: "card-1",
        accountType: "CREDIT",
        movementDate: day("2026-12-05"),
        amount: "250.00",
        currency: "BRL",
        status: "POSTED",
        classification: "EXPENSE",
        category: "Delivery",
        categoryId: "cat-delivery",
        categoryReason: "MERCHANT",
        operationType: null,
        transfer: false,
        original: null,
      },
      {
        id: "tx-rev-1",
        accountId: "bank-1",
        accountType: "BANK",
        movementDate: day("2026-12-06"),
        amount: "100.00",
        currency: "BRL",
        status: "POSTED",
        classification: "REVERSAL",
        category: "Alimentação",
        categoryId: "cat-food",
        categoryReason: null,
        operationType: null,
        transfer: false,
        original: purchase,
      },
      {
        id: "tx-pix-1",
        accountId: "bank-1",
        accountType: "BANK",
        movementDate: day("2026-12-07"),
        amount: "-150.00",
        currency: "BRL",
        status: "POSTED",
        classification: "EXPENSE",
        category: "Transporte",
        categoryId: "cat-transport",
        categoryReason: "PROVISIONAL_PIX",
        operationType: "PIX",
        transfer: false,
        original: null,
      },
      {
        id: "tx-bill",
        accountId: "bank-1",
        accountType: "BANK",
        movementDate: day("2026-12-08"),
        amount: "-2000.00",
        currency: "BRL",
        status: "POSTED",
        classification: "BILL_PAYMENT",
        category: "Sem categoria",
        categoryId: null,
        categoryReason: null,
        operationType: null,
        transfer: false,
        original: null,
      },
      {
        id: "tx-transfer",
        accountId: "bank-1",
        accountType: "BANK",
        movementDate: day("2026-12-09"),
        amount: "-1500.00",
        currency: "BRL",
        status: "POSTED",
        classification: "INTERNAL_TRANSFER",
        category: "Sem categoria",
        categoryId: null,
        categoryReason: null,
        operationType: null,
        transfer: true,
        original: null,
      },
      {
        id: "tx-invest",
        accountId: "bank-1",
        accountType: "BANK",
        movementDate: day("2026-12-10"),
        amount: "-1000.00",
        currency: "BRL",
        status: "POSTED",
        classification: "INVESTMENT_APPLICATION",
        category: "Sem categoria",
        categoryId: null,
        categoryReason: null,
        operationType: null,
        transfer: false,
        original: null,
      },
    ];

    const result = evaluateMonthlyBudget({
      month: "2026-12",
      now: new Date("2026-12-15T15:00:00Z"),
      categories,
      rows,
      budget: {
        id: "bud-1",
        month: "2026-12",
        currency: "BRL",
        overallLimit: "1000.00",
        note: "Plano de dezembro",
        items: [
          { id: "lim-food", categoryId: "cat-food", limitAmount: "600.00" },
          {
            id: "lim-trans",
            categoryId: "cat-transport",
            limitAmount: "400.00",
          },
        ],
      },
    });

    expect(result.totalSpent).toBe("700");
    expect(result.confirmedSpent).toBe("550");
    expect(result.provisionalSpent).toBe("150");
    expect(result.unresolvedOutflowsInMonth).toBe("0");
    expect(result.monthCoveragePercent).toBe(100);
    expect(result.remaining).toBe("300");
    expect(result.percentUsed).toBe(70);
    expect(result.unbudgetedSpent).toBe("0");
    expect(result.subcategoryOverlapWarning).toBe(false);

    const food = result.categories.find((c) => c.categoryId === "cat-food")!;
    expect(food.spent).toBe("550");
    expect(food.includesSubcategories).toBe(true);
    expect(food.status).toBe("near-limit");
    expect(Number(result.projectedTotal)).toBeGreaterThan(1400);
    expect(result.overallStatus).toBe("pace-warning");
  });

  it("gera sugestões respeitando cobertura histórica efetiva e não trata meses sem cobertura como meses sem despesas", () => {
    const rows: FinancialRecordWithOriginal[] = [
      // Setembro: quase todo sem classificação (baixa cobertura -> deve ser ignorado!)
      {
        id: "h-sep-unclass",
        accountId: "bank-1",
        accountType: "BANK",
        movementDate: day("2026-09-10"),
        amount: "-900.00",
        currency: "BRL",
        status: "POSTED",
        classification: "UNCLASSIFIED",
        category: "Sem categoria",
        categoryId: null,
        categoryReason: null,
        operationType: null,
        transfer: false,
        original: null,
      },
      {
        id: "h-sep-small",
        accountId: "bank-1",
        accountType: "BANK",
        movementDate: day("2026-09-12"),
        amount: "-100.00",
        currency: "BRL",
        status: "POSTED",
        classification: "EXPENSE",
        category: "Alimentação",
        categoryId: "cat-food",
        categoryReason: null,
        operationType: null,
        transfer: false,
        original: null,
      },
      // Outubro e Novembro: 100% cobertos (500 + 700 -> média = 600, NÃO (100+500+700)/3!)
      {
        id: "h1",
        accountId: "bank-1",
        accountType: "BANK",
        movementDate: day("2026-10-10"),
        amount: "-500.00",
        currency: "BRL",
        status: "POSTED",
        classification: "EXPENSE",
        category: "Delivery",
        categoryId: "cat-delivery",
        categoryReason: null,
        operationType: null,
        transfer: false,
        original: null,
      },
      {
        id: "h2",
        accountId: "bank-1",
        accountType: "BANK",
        movementDate: day("2026-11-10"),
        amount: "-700.00",
        currency: "BRL",
        status: "POSTED",
        classification: "EXPENSE",
        category: "Alimentação",
        categoryId: "cat-food",
        categoryReason: null,
        operationType: null,
        transfer: false,
        original: null,
      },
    ];

    const suggestion = suggestMonthlyBudget({
      rows,
      categories,
      habitualExpense: "1200.00",
      knownIncome: "4000.00",
      coveragePercent: 90,
      now: new Date("2026-12-13T15:00:00Z"),
    });

    expect(suggestion.monthsBased).toBe(2);
    expect(suggestion.excludedUncoveredMonths).toBe(1);
    expect(suggestion.coverageSufficient).toBe(true);
    expect(suggestion.suggestedOverall).toBe("1260");
    expect(suggestion.suggestedCategories).toHaveLength(1);
    expect(suggestion.suggestedCategories[0].categoryId).toBe("cat-food");
    expect(suggestion.suggestedCategories[0].historicalAverage).toBe("600.00");

    // Quando a cobertura global for insuficiente, bloqueia sugestões em vez de inventar limites
    const blocked = suggestMonthlyBudget({
      rows,
      categories,
      habitualExpense: "1200.00",
      knownIncome: "4000.00",
      coveragePercent: 45,
      coveredClosedMonths: ["2026-10", "2026-11"],
      coverageSufficient: false,
      now: new Date("2026-12-13T15:00:00Z"),
    });
    expect(blocked.coverageSufficient).toBe(false);
    expect(blocked.suggestedOverall).toBeNull();
    expect(blocked.suggestedCategories).toHaveLength(0);
  });
});

describe("Fase 08 — Metas financeiras (sem dupla contagem, deduplicação de sobreposição e projeções)", () => {
  it("diferencia saldo vinculado de aportes registrados sem dupla contagem e deduplica sobreposições de mesmo recurso no total consolidado", () => {
    const goalsSummary = evaluateFinancialGoals({
      now: new Date("2026-12-13T15:00:00Z"),
      estimatedSavingsMonthly: "800.00",
      goals: [
        {
          id: "g-1",
          name: "Reserva de emergência",
          description: null,
          kind: "emergency",
          icon: "shield",
          color: "blue",
          currency: "BRL",
          targetAmount: "15000.00",
          targetDate: day("2027-06-13"),
          status: "ACTIVE",
          linkedAccountId: null,
          linkedAccountName: null,
          linkedAccountBalance: null,
          linkedAccountAvailable: false,
          linkedInvestmentId: "inv-cdb",
          linkedInvestmentName: "CDB Liquidez",
          linkedInvestmentBalance: "5000.00",
          linkedInvestmentAvailable: true,
          linkedInvestmentConnectionId: "conn-1",
          linkedAllocationAmount: "4000.00",
          contributions: [
            {
              id: "c1",
              amount: "1000.00",
              contributionDate: day("2026-11-15"),
              note: "Aporte já depositado no CDB",
            },
          ],
        },
        {
          id: "g-2",
          name: "Viagem",
          description: null,
          kind: "travel",
          icon: "plane",
          color: "emerald",
          currency: "BRL",
          targetAmount: "6000.00",
          targetDate: day("2027-12-13"),
          status: "ACTIVE",
          linkedAccountId: null,
          linkedAccountName: null,
          linkedAccountBalance: null,
          linkedAccountAvailable: false,
          linkedInvestmentId: "inv-cdb",
          linkedInvestmentName: "CDB Liquidez",
          linkedInvestmentBalance: "5000.00",
          linkedInvestmentAvailable: true,
          linkedInvestmentConnectionId: "conn-1",
          linkedAllocationAmount: "3000.00",
          contributions: [],
        },
      ],
    });

    // 4000 + 3000 = 7000 alocados no mesmo CDB de 5000 -> sobreposição de R$ 2000 detectada e deduplicada!
    expect(goalsSummary.overlaps).toHaveLength(1);
    expect(goalsSummary.overlaps[0].kind).toBe("same-resource");
    expect(goalsSummary.overlaps[0].excessAmount).toBe("2000");

    // Reserva: progresso = R$ 4000 do CDB vinculado (NÃO soma os R$ 1000 já registrados por cima!)
    expect(goalsSummary.goals[0].progressSource).toBe("linked-resource");
    expect(goalsSummary.goals[0].accumulatedAmount).toBe("4000");
    expect(goalsSummary.goals[0].contributionsExcludedToAvoidDoubleCount).toBe(
      true,
    );
    expect(goalsSummary.goals[0].exceedsSavingsCapacity).toBe(true);

    // Total consolidado deduplicado = R$ 5000 (NÃO R$ 7000!)
    expect(goalsSummary.rawAccumulatedActive).toBe("7000");
    expect(goalsSummary.totalAccumulatedActive).toBe("5000");
    expect(goalsSummary.deduplicatedOverlapAmount).toBe("2000");

    // Ambas as metas compartilham a mesma capacidade de poupança de R$ 800 -> excede no consolidado!
    expect(goalsSummary.sharedCapacityExceeded).toBe(true);
    expect(goalsSummary.activeGoalsSharingSavingsCapacity).toBe(2);
    expect(goalsSummary.goals[0].sharesSavingsCapacity).toBe(true);
    expect(goalsSummary.goals[1].sharesSavingsCapacity).toBe(true);
  });

  it("detecta e deduplica sobreposição entre conta bancária que inclui investimentos e posição de investimento da mesma instituição", () => {
    const withOverlap = evaluateFinancialGoals({
      now: new Date("2026-12-13T15:00:00Z"),
      estimatedSavingsMonthly: "1000.00",
      goals: [
        {
          id: "g-bank",
          name: "Reserva em conta",
          description: null,
          kind: "emergency",
          icon: "shield",
          color: "blue",
          currency: "BRL",
          targetAmount: "10000.00",
          targetDate: null,
          status: "ACTIVE",
          linkedAccountId: "acc-1",
          linkedAccountName: "Conta Aurora",
          linkedAccountBalance: "8000.00",
          linkedAccountAvailable: true,
          linkedAccountConnectionId: "conn-aurora",
          linkedAccountBalanceTreatment: "INCLUDES",
          linkedInvestmentId: null,
          linkedInvestmentName: null,
          linkedInvestmentBalance: null,
          linkedInvestmentAvailable: false,
          linkedAllocationAmount: null,
          contributions: [],
        },
        {
          id: "g-inv",
          name: "CDB Aurora",
          description: null,
          kind: "wealth",
          icon: "trending-up",
          color: "emerald",
          currency: "BRL",
          targetAmount: "10000.00",
          targetDate: null,
          status: "ACTIVE",
          linkedAccountId: null,
          linkedAccountName: null,
          linkedAccountBalance: null,
          linkedAccountAvailable: false,
          linkedInvestmentId: "inv-1",
          linkedInvestmentName: "CDB Aurora",
          linkedInvestmentBalance: "3000.00",
          linkedInvestmentAvailable: true,
          linkedInvestmentConnectionId: "conn-aurora",
          linkedAllocationAmount: null,
          contributions: [],
        },
      ],
    });

    expect(withOverlap.overlaps).toHaveLength(1);
    expect(withOverlap.overlaps[0].kind).toBe("bank-includes-investments");
    expect(withOverlap.overlaps[0].excessAmount).toBe("3000");
    // Consolidado deduplicado = 8000 (NÃO 8000 + 3000 = 11000!)
    expect(withOverlap.totalAccumulatedActive).toBe("8000");
    expect(withOverlap.deduplicatedOverlapAmount).toBe("3000");

    // Quando a conta confirma EXCLUDES, não há sobreposição e soma 11000
    const separated = evaluateFinancialGoals({
      now: new Date("2026-12-13T15:00:00Z"),
      estimatedSavingsMonthly: "1000.00",
      goals: [
        {
          id: "g-bank",
          name: "Reserva em conta",
          description: null,
          kind: "emergency",
          icon: "shield",
          color: "blue",
          currency: "BRL",
          targetAmount: "10000.00",
          targetDate: null,
          status: "ACTIVE",
          linkedAccountId: "acc-1",
          linkedAccountName: "Conta Aurora",
          linkedAccountBalance: "8000.00",
          linkedAccountAvailable: true,
          linkedAccountConnectionId: "conn-aurora",
          linkedAccountBalanceTreatment: "EXCLUDES",
          linkedInvestmentId: null,
          linkedInvestmentName: null,
          linkedInvestmentBalance: null,
          linkedInvestmentAvailable: false,
          linkedAllocationAmount: null,
          contributions: [],
        },
        {
          id: "g-inv",
          name: "CDB Aurora",
          description: null,
          kind: "wealth",
          icon: "trending-up",
          color: "emerald",
          currency: "BRL",
          targetAmount: "10000.00",
          targetDate: null,
          status: "ACTIVE",
          linkedAccountId: null,
          linkedAccountName: null,
          linkedAccountBalance: null,
          linkedAccountAvailable: false,
          linkedInvestmentId: "inv-1",
          linkedInvestmentName: "CDB Aurora",
          linkedInvestmentBalance: "3000.00",
          linkedInvestmentAvailable: true,
          linkedInvestmentConnectionId: "conn-aurora",
          linkedAllocationAmount: null,
          contributions: [],
        },
      ],
    });
    expect(separated.overlaps).toHaveLength(0);
    expect(separated.totalAccumulatedActive).toBe("11000");
  });

  it("trata projeções acima de 600 meses sem data artificial, metas vencidas e aportes futuros separados", () => {
    const summary = evaluateFinancialGoals({
      now: new Date("2026-12-13T15:00:00Z"),
      estimatedSavingsMonthly: "100.00",
      goals: [
        // Projeção > 600 meses: faltam R$ 100.000 a R$ 100/mês = 1000 meses -> beyond-horizon (sem data fake!)
        {
          id: "g-long",
          name: "Aposentadoria longa",
          description: null,
          kind: "wealth",
          icon: "trending-up",
          color: "blue",
          currency: "BRL",
          targetAmount: "100000.00",
          targetDate: null,
          status: "ACTIVE",
          linkedAccountId: null,
          linkedAccountName: null,
          linkedAccountBalance: null,
          linkedAccountAvailable: false,
          linkedInvestmentId: null,
          linkedInvestmentName: null,
          linkedInvestmentBalance: null,
          linkedInvestmentAvailable: false,
          linkedAllocationAmount: null,
          contributions: [
            // Aporte futuro em 2027 NÃO entra no acumulado atual nem no ritmo passado!
            {
              id: "c-future",
              amount: "5000.00",
              contributionDate: day("2027-01-15"),
              note: "Aporte agendado",
            },
          ],
        },
        // Meta vencida (prazo no passado com saldo faltante)
        {
          id: "g-overdue",
          name: "Curso vencido",
          description: null,
          kind: "education",
          icon: "graduation-cap",
          color: "amber",
          currency: "BRL",
          targetAmount: "2000.00",
          targetDate: day("2026-10-01"),
          status: "ACTIVE",
          linkedAccountId: null,
          linkedAccountName: null,
          linkedAccountBalance: null,
          linkedAccountAvailable: false,
          linkedInvestmentId: null,
          linkedInvestmentName: null,
          linkedInvestmentBalance: null,
          linkedInvestmentAvailable: false,
          linkedAllocationAmount: null,
          contributions: [
            {
              id: "c-real",
              amount: "500.00",
              contributionDate: day("2026-09-01"),
              note: "Entrada",
            },
          ],
        },
      ],
    });

    const longGoal = summary.goals.find((g) => g.id === "g-long")!;
    expect(longGoal.accumulatedAmount).toBe("0");
    expect(longGoal.scheduledContributionsTotal).toBe("5000");
    expect(longGoal.projectionStatus).toBe("beyond-horizon");
    expect(longGoal.projectedCompletionMonths).toBeNull();
    expect(longGoal.projectedCompletionDate).toBeNull();

    const overdueGoal = summary.goals.find((g) => g.id === "g-overdue")!;
    expect(overdueGoal.isOverdue).toBe(true);
    expect(overdueGoal.monthsRemaining).toBe(0);
    expect(overdueGoal.suggestedMonthlyContribution).toBeNull();
    expect(overdueGoal.onTrack).toBe(false);
    expect(overdueGoal.accumulatedAmount).toBe("500");
  });
});

describe("Fase 08 — Planejamento mensal integrado (compatibilidade do plano vs projeção realista)", () => {
  it("separa margem do plano e margem realista sem ignorar projeção superior ao orçamento e sem somar consumo com desembolso", () => {
    // Gasto até dia 10/31 = R$ 1500 -> projeção realista do mês = ~R$ 4650 (> limite de R$ 3000!)
    const budgetEval = evaluateMonthlyBudget({
      month: "2026-12",
      now: new Date("2026-12-10T15:00:00Z"),
      categories,
      rows: [
        {
          id: "tx-fast",
          accountId: "bank-1",
          accountType: "BANK",
          movementDate: day("2026-12-05"),
          amount: "-1500.00",
          currency: "BRL",
          status: "POSTED",
          classification: "EXPENSE",
          category: "Alimentação",
          categoryId: "cat-food",
          categoryReason: null,
          operationType: null,
          transfer: false,
          original: null,
        },
      ],
      budget: {
        id: "b1",
        month: "2026-12",
        currency: "BRL",
        overallLimit: "3000.00",
        note: null,
        items: [],
      },
    });

    const goalsSummary = evaluateFinancialGoals({
      now: new Date("2026-12-10T15:00:00Z"),
      estimatedSavingsMonthly: "1000.00",
      goals: [
        {
          id: "g-plan",
          name: "Viagem",
          description: null,
          kind: "travel",
          icon: "plane",
          color: "blue",
          currency: "BRL",
          targetAmount: "8000.00",
          targetDate: day("2027-10-10"),
          status: "ACTIVE",
          linkedAccountId: null,
          linkedAccountName: null,
          linkedAccountBalance: null,
          linkedAccountAvailable: false,
          linkedInvestmentId: null,
          linkedInvestmentName: null,
          linkedInvestmentBalance: null,
          linkedInvestmentAvailable: false,
          linkedAllocationAmount: null,
          contributions: [],
        },
      ],
    });

    // Renda 5000, orçamento 3000, aportes 800 -> plano dá +1200, mas projeção realista (4650 + 800 = 5450) dá déficit de -450!
    const overview = buildMonthlyPlanningOverview({
      month: "2026-12",
      observedMonthlyIncome: "5000.00",
      knownCommitments: "1200.00",
      projectedDisbursements: "2800.00",
      estimatedSavingsCapacity: "1000.00",
      budget: budgetEval,
      goals: goalsSummary,
    });

    expect(overview.plannedMargin).toBe("1200");
    expect(overview.planDeficitRisk).toBe(false);
    expect(overview.budgetOverrunRisk).toBe(true);
    expect(overview.projectedBudgetOverrun).toBe("1650");
    expect(overview.realisticDeficitRisk).toBe(true);
    expect(overview.realisticMargin).toBe("-450");
    expect(overview.compatibility).toBe("deficit");
    // Desembolsos 30d (2800) permanecem separados (5000 - 2800 - 800 = 1400), NUNCA somados ao consumo!
    expect(overview.disbursementMargin).toBe("1400");

    const insights = buildPlanningInsights({
      budget: budgetEval,
      goals: goalsSummary,
      estimatedSavingsCapacity: "1000.00",
      referenceDate: "2026-12-10",
    });
    expect(insights.some((i) => i.key.startsWith("budget-overall-pace:"))).toBe(
      true,
    );
  });
});

describe("Fase 08 — Relatórios, escopo explícito no CSV, proteção contra CSV injection e privacidade do Nance", () => {
  it("neutraliza fórmulas perigosas e registra o escopo temporal/institucional explícito em todas as seções CSV", () => {
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(sanitizeCsvCell("-1+1")).toBe("'-1+1");
    expect(sanitizeCsvCell("@SUM(1,2)")).toBe('"\'@SUM(1,2)"');
    expect(sanitizeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(sanitizeCsvCell("-125.41", { numeric: true })).toBe("-125.41");
    expect(sanitizeCsvCell("=1+1", { numeric: true })).toBe("'=1+1");

    const report = buildFinancialReport({
      rows: [
        {
          id: "r1",
          accountId: "acc-1",
          accountType: "BANK",
          movementDate: day("2026-11-05"),
          amount: "5000.00",
          currency: "BRL",
          status: "POSTED",
          classification: "INCOME",
          category: "Salário",
          categoryId: null,
          categoryReason: null,
          operationType: null,
          transfer: false,
          original: null,
        },
        {
          id: "r2",
          accountId: "acc-1",
          accountType: "BANK",
          movementDate: day("2026-11-12"),
          amount: "-1500.00",
          currency: "BRL",
          status: "POSTED",
          classification: "EXPENSE",
          category: "=FormulaCategoria",
          categoryId: null,
          categoryReason: null,
          operationType: null,
          transfer: false,
          original: null,
        },
      ],
      from: "2026-11-01",
      to: "2026-11-30",
      institutionByAccountId: new Map([["acc-1", "conn-1"]]),
      institutionFilter: "conn-1",
    });

    expect(report.totalIncome).toBe("5000.00");
    expect(report.totalExpense).toBe("1500.00");
    expect(report.savingsRatePercent).toBe(70);

    const budgetNov = evaluateMonthlyBudget({
      month: "2026-11",
      budget: {
        id: "b-nov",
        month: "2026-11",
        currency: "BRL",
        overallLimit: "2000.00",
        note: null,
        items: [],
      },
      rows: [],
      categories: [],
    });

    const catCsv = serializeReportCsv({
      section: "categories",
      report,
      budget: budgetNov,
      goals: evaluateFinancialGoals({
        goals: [],
        estimatedSavingsMonthly: null,
      }),
      institutionLabel: "Banco Aurora",
    });
    expect(catCsv.content.startsWith("\uFEFF")).toBe(true);
    expect(catCsv.content).toContain(
      "'=FormulaCategoria,1500.00,100,1,2026-11-01 a 2026-11-30,Banco Aurora,periodo_e_instituicao",
    );

    const budCsv = serializeReportCsv({
      section: "budgets",
      report,
      budget: budgetNov,
      budgetsInPeriod: [budgetNov],
      goals: evaluateFinancialGoals({
        goals: [],
        estimatedSavingsMonthly: null,
      }),
      institutionLabel: "Banco Aurora",
    });
    expect(budCsv.content).toContain("periodo_consolidado_todas_instituicoes");
  });

  it("mantém o Nance em estado estritamente neutro quando os valores estão ocultos", () => {
    expect(resolveNanceState(95, true)).toBe("private");
    expect(resolveNanceState(20, true)).toBe("private");
    const voice = nanceHealthVoice(null, true, 6);
    expect(voice).toContain("privacidade");
    expect(voice).not.toMatch(/\d/);
  });
});
