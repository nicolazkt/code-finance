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

describe("Fase 08 — Orçamentos inteligentes (cálculo, subcategorias, estornos e exclusões)", () => {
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
      // Subcategoria Delivery -> entra em Alimentação sem duplicar o total do mês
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
      // Estorno confirmado de R$ 100 vinculado à compra de Alimentação -> reduz Alimentação para 400 + 250 - 100 = 550!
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
      // PIX provisório em Transporte (R$ 150) -> contabilizado em provisionalSpent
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
      // Fluxos excluídos: pagamento de fatura, transferência interna e aplicação -> NUNCA entram no orçamento!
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

    // Total do mês = (400 + 250 - 100) + 150 = 700 (fatura, transferência e investimento ignorados!)
    expect(result.totalSpent).toBe("700");
    expect(result.confirmedSpent).toBe("550");
    expect(result.provisionalSpent).toBe("150");
    expect(result.remaining).toBe("300");
    expect(result.percentUsed).toBe(70);
    expect(result.unbudgetedSpent).toBe("0");
    expect(result.subcategoryOverlapWarning).toBe(false);

    // Alimentação inclui subcategoria Delivery e abate o estorno de R$ 100 -> 550 / 600 = 92% (near-limit)
    const food = result.categories.find((c) => c.categoryId === "cat-food")!;
    expect(food.spent).toBe("550");
    expect(food.includesSubcategories).toBe(true);
    expect(food.status).toBe("near-limit");
    // Projeção no dia 15/31 de 700 -> ~1446.67 (ultrapassa 1000 -> pace-warning!)
    expect(Number(result.projectedTotal)).toBeGreaterThan(1400);
    expect(result.overallStatus).toBe("pace-warning");
  });

  it("gera sugestões não vinculantes a partir de meses fechados agrupando subcategorias na raiz", () => {
    const rows: FinancialRecordWithOriginal[] = [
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
    expect(suggestion.suggestedOverall).toBe("1260");
    expect(suggestion.suggestedCategories).toHaveLength(1);
    expect(suggestion.suggestedCategories[0].categoryId).toBe("cat-food");
    expect(suggestion.suggestedCategories[0].historicalAverage).toBe("600.00");
  });
});

describe("Fase 08 — Metas financeiras, sobreposição de recursos e planejamento integrado", () => {
  it("calcula progresso, detecta sobreposição entre metas sobre o mesmo recurso, verifica capacidade de poupança e integra planejamento sem dupla contagem", () => {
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
          linkedAllocationAmount: "4000.00",
          contributions: [
            {
              id: "c1",
              amount: "1000.00",
              contributionDate: day("2026-11-15"),
              note: "Aporte inicial",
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
          linkedAllocationAmount: "3000.00",
          contributions: [],
        },
      ],
    });

    // 4000 + 3000 = 7000 alocados no mesmo CDB de 5000 -> sobreposição de R$ 2000 detectada!
    expect(goalsSummary.overlaps).toHaveLength(1);
    expect(goalsSummary.overlaps[0].excessAmount).toBe("2000");
    expect(goalsSummary.goals[0].hasResourceOverlap).toBe(true);
    expect(goalsSummary.goals[1].hasResourceOverlap).toBe(true);

    // Reserva: 4000 (CDB) + 1000 (aporte) = 5000 / 15000 = 33%, faltam 10000 em 6 meses = ~1666.67/mês (> 800 poupança!)
    expect(goalsSummary.goals[0].accumulatedAmount).toBe("5000");
    expect(goalsSummary.goals[0].exceedsSavingsCapacity).toBe(true);

    // Planejamento mensal integrado: não soma orçamento + projeção em dobro!
    const budgetEval = evaluateMonthlyBudget({
      month: "2026-12",
      now: new Date("2026-12-13T15:00:00Z"),
      categories,
      rows: [],
      budget: {
        id: "b1",
        month: "2026-12",
        currency: "BRL",
        overallLimit: "3000.00",
        note: null,
        items: [],
      },
    });
    const overview = buildMonthlyPlanningOverview({
      month: "2026-12",
      observedMonthlyIncome: "5000.00",
      knownCommitments: "1200.00",
      projectedDisbursements: "2800.00",
      estimatedSavingsCapacity: "800.00",
      budget: budgetEval,
      goals: goalsSummary,
    });
    // Renda 5000 - max(0, 3000) - aportes (~1916.67) = ~83.33 -> tight (NUNCA somou 3000 + 2800!)
    expect(overview.compatibility).toBe("tight");
    expect(Number(overview.remainingMargin)).toBeGreaterThan(0);

    // Insights determinísticos do Nance detectam sobreposição e aporte acima da poupança
    const insights = buildPlanningInsights({
      budget: budgetEval,
      goals: goalsSummary,
      estimatedSavingsCapacity: "800.00",
      referenceDate: "2026-12-13",
    });
    expect(insights.some((i) => i.key.startsWith("goal-overlap:"))).toBe(true);
    expect(insights.some((i) => i.key.startsWith("goal-capacity:"))).toBe(true);
  });
});

describe("Fase 08 — Relatórios, proteção contra CSV injection e privacidade do Nance", () => {
  it("neutraliza fórmulas perigosas na exportação CSV mantendo números decimais negativos íntegros", () => {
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

    const csv = serializeReportCsv({
      section: "categories",
      report,
      budget: evaluateMonthlyBudget({
        month: "2026-11",
        budget: null,
        rows: [],
        categories: [],
      }),
      goals: evaluateFinancialGoals({
        goals: [],
        estimatedSavingsMonthly: null,
      }),
    });
    expect(csv.content.startsWith("\uFEFF")).toBe(true);
    expect(csv.content).toContain("'=FormulaCategoria,1500.00,100,1");
  });

  it("mantém o Nance em estado estritamente neutro quando os valores estão ocultos", () => {
    expect(resolveNanceState(95, true)).toBe("private");
    expect(resolveNanceState(20, true)).toBe("private");
    const voice = nanceHealthVoice(null, true, 6);
    expect(voice).toContain("privacidade");
    expect(voice).not.toMatch(/\d/);
  });
});
