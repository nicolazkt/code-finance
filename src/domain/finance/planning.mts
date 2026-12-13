import Decimal from "decimal.js";
import type { BudgetEvaluation } from "./budgets.mts";
import type { IntelligenceInsight } from "./experience-intelligence.mts";
import type { GoalsSummary } from "./goals.mts";

const Total = Decimal.clone({ precision: 48 });

export type PlanningCompatibility =
  "compatible" | "tight" | "deficit" | "insufficient-data";

export type MonthlyPlanningOverview = {
  month: string;
  observedMonthlyIncome: string | null;
  knownCommitments: string | null;
  overallBudgetLimit: string | null;
  realizedSpending: string;
  projectedSpending: string;
  estimatedSavingsCapacity: string | null;
  plannedGoalContributions: string;
  remainingMargin: string | null;
  compatibility: PlanningCompatibility;
  summaryText: string;
};

/**
 * Integrates monthly income, Smart Experience 3.0 commitments/forecast, active
 * monthly budget, and planned goal contributions WITHOUT double-counting the
 * budget limit and projected spending as separate independent obligations.
 */
export function buildMonthlyPlanningOverview({
  month,
  observedMonthlyIncome,
  knownCommitments,
  projectedDisbursements,
  estimatedSavingsCapacity,
  budget,
  goals,
}: {
  month: string;
  observedMonthlyIncome: string | null;
  knownCommitments: string | null;
  projectedDisbursements: string | null;
  estimatedSavingsCapacity: string | null;
  budget: BudgetEvaluation;
  goals: GoalsSummary;
}): MonthlyPlanningOverview {
  const incomeDec =
    observedMonthlyIncome !== null ? new Total(observedMonthlyIncome) : null;
  const realizedDec = new Total(budget.totalSpent);
  const budgetLimitDec =
    budget.overallLimit !== null ? new Total(budget.overallLimit) : null;
  const forecastDec =
    projectedDisbursements !== null
      ? new Total(projectedDisbursements)
      : new Total(budget.projectedTotal);

  // Reference spending ceiling for planning compatibility: NEVER add budget + forecast!
  // Use the higher of realized spending vs planned budget (or projected spending if no budget set).
  const spendingReferenceDec = budgetLimitDec
    ? Total.max(realizedDec, budgetLimitDec)
    : Total.max(realizedDec, forecastDec);

  const plannedGoalsDec = new Total(goals.totalPlannedMonthlyContribution);
  const remainingMarginDec =
    incomeDec !== null
      ? incomeDec.minus(spendingReferenceDec).minus(plannedGoalsDec)
      : null;

  let compatibility: PlanningCompatibility = "insufficient-data";
  let summaryText =
    "Complete ao menos dois meses fechados de histórico para Nance avaliar a folga do seu planejamento mensal.";

  if (incomeDec !== null && incomeDec.gt(0) && remainingMarginDec !== null) {
    const marginRatio = remainingMarginDec.div(incomeDec).toNumber();
    if (remainingMarginDec.lt(0)) {
      compatibility = "deficit";
      summaryText =
        "O planejamento atual (orçamento/gastos + aportes planejados para metas) supera a renda mensal observada.";
    } else if (marginRatio < 0.1) {
      compatibility = "tight";
      summaryText =
        "O planejamento cabe na renda observada, mas com margem mensal inferior a 10%.";
    } else {
      compatibility = "compatible";
      summaryText =
        "Seu orçamento e seus aportes planejados estão compatíveis com a renda mensal observada.";
    }
  }

  return {
    month,
    observedMonthlyIncome,
    knownCommitments,
    overallBudgetLimit: budget.overallLimit,
    realizedSpending: budget.totalSpent,
    projectedSpending: forecastDec.toFixed(),
    estimatedSavingsCapacity,
    plannedGoalContributions: goals.totalPlannedMonthlyContribution,
    remainingMargin: remainingMarginDec?.toFixed() ?? null,
    compatibility,
    summaryText,
  };
}

/**
 * Generates deterministic Nance planning insights for Budgets and Goals.
 * Zero external AI, grounded strictly in server-side verified metrics.
 */
export function buildPlanningInsights({
  budget,
  goals,
  estimatedSavingsCapacity,
  referenceDate,
}: {
  budget: BudgetEvaluation;
  goals: GoalsSummary;
  estimatedSavingsCapacity: string | null;
  referenceDate: string;
}): IntelligenceInsight[] {
  const insights: IntelligenceInsight[] = [];
  const monthScope = budget.month;
  const baseCoverage = `Baseado no mês ${budget.month} (${budget.daysElapsed} de ${budget.daysInMonth} dias) e nas metas ativas.`;

  // 1. Category exceeded or approaching limit
  for (const cat of budget.categories.slice(0, 2)) {
    if (cat.status === "exceeded") {
      insights.push({
        key: `budget-exceeded:${monthScope}:${cat.categoryId}`,
        kind: "financial",
        title: `Orçamento de ${cat.categoryName} ultrapassado`,
        reason: `Nance observou que os gastos efetivados em ${cat.categoryName} já atingiram ${cat.percentUsed}% do limite definido para ${monthScope}.`,
        evidence: [
          { label: "Gasto no mês", value: cat.spent, unit: "money" },
          { label: "Limite definido", value: cat.limit, unit: "money" },
        ],
        comparison: `Ritmo esperado até hoje: ${budget.expectedPacePercent}% do mês.`,
        coverage: baseCoverage,
        reference: referenceDate,
        href: "/app/orcamentos",
        action: "Revisar orçamentos",
      });
    } else if (cat.status === "near-limit") {
      insights.push({
        key: `budget-near:${monthScope}:${cat.categoryId}`,
        kind: "financial",
        title: `${cat.categoryName} está perto do limite do orçamento`,
        reason: `Você já utilizou ${cat.percentUsed}% do limite mensal de ${cat.categoryName}, restando menos de 15% até o fim do mês.`,
        evidence: [
          { label: "Consumido", value: cat.spent, unit: "money" },
          { label: "Disponível", value: cat.remaining, unit: "money" },
        ],
        comparison: `Ritmo esperado até hoje: ${budget.expectedPacePercent}% do mês.`,
        coverage: baseCoverage,
        reference: referenceDate,
        href: "/app/orcamentos",
        action: "Acompanhar orçamento",
      });
    } else if (
      cat.status === "pace-warning" &&
      new Total(cat.projectedOverrun).gte(50)
    ) {
      insights.push({
        key: `budget-pace:${monthScope}:${cat.categoryId}`,
        kind: "financial",
        title: `Ritmo de ${cat.categoryName} indica possível excesso`,
        reason: `Mantendo o ritmo atual de ${cat.categoryName}, Nance estima encerrar o mês acima do limite configurado.`,
        evidence: [
          {
            label: "Projeção do mês",
            value: cat.projectedTotal,
            unit: "money",
          },
          { label: "Limite definido", value: cat.limit, unit: "money" },
        ],
        comparison: `Ritmo observado em ${budget.daysElapsed} dias versus limite mensal.`,
        coverage: baseCoverage,
        reference: referenceDate,
        href: "/app/orcamentos",
        action: "Ajustar ritmo",
      });
    }
  }

  // 2. Overall budget projected overrun
  if (
    budget.overallLimit !== null &&
    budget.projectedOverrun !== null &&
    new Total(budget.projectedOverrun).gte(80) &&
    budget.isCurrentMonth
  ) {
    insights.push({
      key: `budget-overall-pace:${monthScope}`,
      kind: "financial",
      title: "Ritmo mensal aponta excesso no orçamento geral",
      reason:
        "No ritmo atual do mês, o total de gastos projetado pode superar o seu orçamento mensal geral.",
      evidence: [
        {
          label: "Projeção de encerramento",
          value: budget.projectedTotal,
          unit: "money",
        },
        { label: "Orçamento geral", value: budget.overallLimit, unit: "money" },
      ],
      comparison: `${budget.daysElapsed} de ${budget.daysInMonth} dias decorridos (${budget.expectedPacePercent}%).`,
      coverage: baseCoverage,
      reference: referenceDate,
      href: "/app/orcamentos",
      action: "Abrir orçamento mensal",
    });
  }

  // 3. Goal overlap warning (quality/planning)
  if (goals.overlaps.length > 0) {
    const first = goals.overlaps[0];
    insights.push({
      key: `goal-overlap:${first.resourceKey}`,
      kind: "quality",
      title: `Recurso alocado em excesso entre metas (${first.resourceLabel})`,
      reason: `As metas ${first.goalNames.join(" e ")} somam alocações acima do saldo atual de ${first.resourceLabel}.`,
      evidence: [
        {
          label: "Saldo do recurso",
          value: first.resourceBalance,
          unit: "money",
        },
        { label: "Total alocado", value: first.totalAllocated, unit: "money" },
      ],
      comparison: "Alocação de planejamento entre metas ativas.",
      coverage:
        "Considera apenas metas ativas vinculadas a contas ou investimentos.",
      reference: referenceDate,
      href: "/app/metas",
      action: "Ajustar alocações",
    });
  }

  // 4. Goal contribution exceeds observed savings capacity (plus expense reduction hint)
  const stretchedGoal = goals.goals.find(
    (g) => g.status === "ACTIVE" && g.exceedsSavingsCapacity,
  );
  if (
    stretchedGoal &&
    stretchedGoal.suggestedMonthlyContribution &&
    estimatedSavingsCapacity
  ) {
    const gap = new Total(stretchedGoal.suggestedMonthlyContribution).minus(
      estimatedSavingsCapacity,
    );
    insights.push({
      key: `goal-capacity:${stretchedGoal.id}`,
      kind: "financial",
      title: `Aporte necessário para "${stretchedGoal.name}" supera a economia observada`,
      reason:
        "O ritmo mensal estimado para cumprir o prazo está acima da sua capacidade média de poupança. Reduzir gastos variáveis ou ampliar o prazo pode equilibrar o plano.",
      evidence: [
        {
          label: "Aporte mensal estimado",
          value: stretchedGoal.suggestedMonthlyContribution,
          unit: "money",
        },
        {
          label: "Capacidade de poupança",
          value: estimatedSavingsCapacity,
          unit: "money",
        },
        {
          label: "Margem adicional necessária",
          value: Total.max(0, gap).toFixed(2),
          unit: "money",
        },
      ],
      comparison: "Aporte estimado pelo prazo versus economia média observada.",
      coverage: "Estimativa sem projeção de rentabilidade futura.",
      reference: referenceDate,
      href: "/app/metas",
      action: "Revisar prazo da meta",
    });
  }

  // 5. Positive reinforcement: goal evolving on track
  const onTrackGoal = goals.goals.find(
    (g) =>
      g.status === "ACTIVE" && g.onTrack === true && g.progressPercent >= 25,
  );
  if (onTrackGoal) {
    insights.push({
      key: `goal-ontrack:${monthScope}:${onTrackGoal.id}`,
      kind: "financial",
      title: `Meta "${onTrackGoal.name}" evolui conforme o planejado`,
      reason: `Nance acompanha ${onTrackGoal.progressPercent}% concluídos em "${onTrackGoal.name}" dentro do ritmo esperado para o objetivo.`,
      evidence: [
        {
          label: "Acumulado",
          value: onTrackGoal.accumulatedAmount,
          unit: "money",
        },
        { label: "Objetivo", value: onTrackGoal.targetAmount, unit: "money" },
      ],
      comparison: onTrackGoal.targetDate
        ? `Prazo definido: ${onTrackGoal.targetDate}.`
        : "Progresso acumulado sobre o objetivo.",
      coverage:
        "Inclui aportes registrados e recursos vinculados pelo titular.",
      reference: referenceDate,
      href: "/app/metas",
      action: "Ver progresso das metas",
    });
  }

  return insights;
}
