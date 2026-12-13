import Decimal from "decimal.js";
import type { BudgetEvaluation } from "./budgets.mts";
import type { IntelligenceInsight } from "./experience-intelligence.mts";
import type { GoalsSummary } from "./goals.mts";

const Total = Decimal.clone({ precision: 48 });

export type PlanningCompatibility =
  "compatible" | "tight" | "over-budget-risk" | "deficit" | "insufficient-data";

export type MonthlyPlanningOverview = {
  month: string;
  observedMonthlyIncome: string | null;
  knownCommitments: string | null;
  overallBudgetLimit: string | null;
  realizedSpending: string;
  /** Realistic end-of-month consumption projection (from current-month spending pace). */
  projectedSpending: string;
  /** Projected 30-day cash disbursements (Smart Experience 3.0), kept distinct from consumption. */
  projectedDisbursements: string | null;
  estimatedSavingsCapacity: string | null;
  plannedGoalContributions: string;
  /** Plan compatibility margin: income - max(realized, budgetLimit) - plannedGoals (null when no budget limit or no income). */
  plannedMargin: string | null;
  /** Realistic margin: income - max(realized, projectedConsumption) - plannedGoals. */
  realisticMargin: string | null;
  /** Disbursement margin: income - projectedDisbursements - plannedGoals (kept separate from consumption). */
  disbursementMargin: string | null;
  /** Backwards-compatible alias pointing to the realistic margin (never hides a budget overrun). */
  remainingMargin: string | null;
  /** Excess of realistic consumption projection over overall budget limit, if any. */
  projectedBudgetOverrun: string | null;
  budgetOverrunRisk: boolean;
  planDeficitRisk: boolean;
  realisticDeficitRisk: boolean;
  disbursementDeficitRisk: boolean;
  compatibility: PlanningCompatibility;
  planCompatibilityText: string;
  realisticForecastText: string;
  summaryText: string;
};

/**
 * Integrates monthly income, Smart Experience 3.0 commitments/disbursements,
 * active monthly budget, and planned goal contributions while separating:
 *   1. Plan compatibility (budget limit + planned goal contributions vs income)
 *   2. Realistic end-of-month consumption forecast (never ignoring a projection > budget)
 *   3. Projected 30-day disbursements (never summed with consumption or budget)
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
  const realisticConsumptionDec = Total.max(
    realizedDec,
    new Total(budget.projectedTotal),
  );
  const disbursementsDec =
    projectedDisbursements !== null ? new Total(projectedDisbursements) : null;

  const plannedGoalsDec = new Total(goals.totalPlannedMonthlyContribution);

  // 1. Plan compatibility (when a budget limit is set):
  const plannedCeilingDec = budgetLimitDec
    ? Total.max(realizedDec, budgetLimitDec)
    : null;
  const plannedMarginDec =
    incomeDec !== null && plannedCeilingDec !== null
      ? incomeDec.minus(plannedCeilingDec).minus(plannedGoalsDec)
      : null;

  // 2. Realistic consumption forecast (NEVER ignores a projection above budget!):
  const realisticMarginDec =
    incomeDec !== null
      ? incomeDec.minus(realisticConsumptionDec).minus(plannedGoalsDec)
      : null;

  // 3. Disbursement forecast (kept strictly separate from consumption):
  const disbursementMarginDec =
    incomeDec !== null && disbursementsDec !== null
      ? incomeDec.minus(disbursementsDec).minus(plannedGoalsDec)
      : null;

  const projectedBudgetOverrunDec =
    budgetLimitDec !== null && realisticConsumptionDec.gt(budgetLimitDec)
      ? realisticConsumptionDec.minus(budgetLimitDec)
      : null;

  const budgetOverrunRisk = projectedBudgetOverrunDec !== null;
  const planDeficitRisk = plannedMarginDec !== null && plannedMarginDec.lt(0);
  const realisticDeficitRisk =
    realisticMarginDec !== null && realisticMarginDec.lt(0);
  const disbursementDeficitRisk =
    disbursementMarginDec !== null && disbursementMarginDec.lt(0);

  let compatibility: PlanningCompatibility = "insufficient-data";
  let planCompatibilityText =
    "Defina um orçamento mensal geral e complete ao menos dois meses fechados de histórico para validar a compatibilidade do plano.";
  let realisticForecastText =
    "Complete ao menos dois meses fechados de histórico para comparar o ritmo projetado com a renda observada.";

  if (incomeDec !== null && incomeDec.gt(0) && realisticMarginDec !== null) {
    // Plan compatibility text
    if (plannedMarginDec === null) {
      planCompatibilityText =
        "Nenhum teto mensal geral definido; a folga abaixo considera apenas a projeção realista e os aportes das metas.";
    } else if (planDeficitRisk) {
      planCompatibilityText =
        "O plano definido (orçamento geral + aportes planejados para metas) já ultrapassa a renda mensal observada.";
    } else if (plannedMarginDec.div(incomeDec).toNumber() < 0.1) {
      planCompatibilityText =
        "O plano cabe na renda observada, mas com folga planejada inferior a 10%.";
    } else {
      planCompatibilityText =
        "O plano definido (orçamento geral + aportes de metas) é compatível com a renda mensal observada.";
    }

    // Realistic forecast text
    if (realisticDeficitRisk) {
      realisticForecastText = budgetOverrunRisk
        ? "A projeção realista ultrapassa o orçamento definido e indica risco de déficit frente à renda observada."
        : "No ritmo atual de consumo (somado aos aportes planejados), há risco de déficit frente à renda mensal observada.";
    } else if (budgetOverrunRisk) {
      realisticForecastText =
        "A projeção realista ainda cabe na renda, mas sinaliza risco de ultrapassar o orçamento definido para o mês.";
    } else if (disbursementDeficitRisk) {
      realisticForecastText =
        "O ritmo de consumo cabe na renda, mas o desembolso previsto de 30 dias (faturas/compromissos) + aportes pressiona o caixa do mês.";
    } else if (realisticMarginDec.div(incomeDec).toNumber() < 0.1) {
      realisticForecastText =
        "A projeção realista cabe na renda, mas com margem mensal apertada (inferior a 10%).";
    } else {
      realisticForecastText =
        "O ritmo realista de consumo e os aportes planejados seguem compatíveis com a renda mensal observada.";
    }

    // Overall compatibility status
    if (realisticDeficitRisk || planDeficitRisk) {
      compatibility = "deficit";
    } else if (budgetOverrunRisk) {
      compatibility = "over-budget-risk";
    } else if (
      disbursementDeficitRisk ||
      realisticMarginDec.div(incomeDec).toNumber() < 0.1 ||
      (plannedMarginDec !== null &&
        plannedMarginDec.div(incomeDec).toNumber() < 0.1)
    ) {
      compatibility = "tight";
    } else {
      compatibility = "compatible";
    }
  } else if (budgetOverrunRisk) {
    realisticForecastText =
      "A projeção de consumo do mês indica risco de ultrapassar o orçamento geral definido.";
  }

  const summaryText =
    compatibility === "insufficient-data"
      ? realisticForecastText
      : `${planCompatibilityText} ${realisticForecastText}`;

  return {
    month,
    observedMonthlyIncome,
    knownCommitments,
    overallBudgetLimit: budget.overallLimit,
    realizedSpending: budget.totalSpent,
    projectedSpending: realisticConsumptionDec.toFixed(),
    projectedDisbursements: disbursementsDec?.toFixed() ?? null,
    estimatedSavingsCapacity,
    plannedGoalContributions: goals.totalPlannedMonthlyContribution,
    plannedMargin: plannedMarginDec?.toFixed() ?? null,
    realisticMargin: realisticMarginDec?.toFixed() ?? null,
    disbursementMargin: disbursementMarginDec?.toFixed() ?? null,
    remainingMargin: realisticMarginDec?.toFixed() ?? null,
    projectedBudgetOverrun: projectedBudgetOverrunDec?.toFixed() ?? null,
    budgetOverrunRisk,
    planDeficitRisk,
    realisticDeficitRisk,
    disbursementDeficitRisk,
    compatibility,
    planCompatibilityText,
    realisticForecastText,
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

  // 3. Goal overlap warning (same-resource or bank-includes-investments)
  if (goals.overlaps.length > 0) {
    const first = goals.overlaps[0];
    const isCross = first.kind === "bank-includes-investments";
    insights.push({
      key: `goal-overlap:${first.resourceKey}`,
      kind: "quality",
      title: isCross
        ? `Possível sobreposição entre saldo bancário e investimento nas metas`
        : `Recurso alocado em excesso entre metas (${first.resourceLabel})`,
      reason: isCross
        ? `As metas ${first.goalNames.join(" e ")} vinculam conta e investimento da mesma instituição sem confirmação de separação de saldos. O total consolidado foi deduplicado.`
        : `As metas ${first.goalNames.join(" e ")} somam alocações acima do saldo atual de ${first.resourceLabel}. O progresso consolidado foi deduplicado.`,
      evidence: [
        {
          label: "Sobreposição deduplicada",
          value: first.excessAmount,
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

  // 4. Shared or individual goal contribution exceeds observed savings capacity
  const stretchedGoal = goals.goals.find(
    (g) => g.status === "ACTIVE" && g.exceedsSavingsCapacity,
  );
  if (
    goals.sharedCapacityExceeded &&
    goals.sharedCapacityShortfall &&
    estimatedSavingsCapacity &&
    goals.activeGoalsSharingSavingsCapacity > 1
  ) {
    insights.push({
      key: `goal-shared-capacity:${monthScope}`,
      kind: "financial",
      title:
        "Soma dos aportes planejados das metas supera a economia observada",
      reason: `Você possui ${goals.activeGoalsSharingSavingsCapacity} metas ativas competindo pela mesma capacidade mensal de poupança. Priorizar prazos ou reduzir gastos variáveis evita sobrecarga do plano.`,
      evidence: [
        {
          label: "Soma dos aportes sugeridos",
          value: goals.totalPlannedMonthlyContribution,
          unit: "money",
        },
        {
          label: "Capacidade de poupança",
          value: estimatedSavingsCapacity,
          unit: "money",
        },
        {
          label: "Margem adicional necessária",
          value: goals.sharedCapacityShortfall,
          unit: "money",
        },
      ],
      comparison:
        "Soma consolidada dos aportes sugeridos versus economia média observada.",
      coverage: "Estimativa linear sem projeção de rentabilidade futura.",
      reference: referenceDate,
      href: "/app/metas",
      action: "Equilibrar prazos das metas",
    });
  } else if (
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
      g.status === "ACTIVE" &&
      !g.isOverdue &&
      g.onTrack === true &&
      g.progressPercent >= 25,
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
        onTrackGoal.progressSource === "linked-resource"
          ? "Baseado no saldo alocado do recurso vinculado (sem dupla contagem com aportes)."
          : "Baseado em aportes independentes realizados até hoje.",
      reference: referenceDate,
      href: "/app/metas",
      action: "Ver progresso das metas",
    });
  }

  return insights;
}
