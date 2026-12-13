import Decimal from "decimal.js";

const Total = Decimal.clone({ precision: 48 });

export type SimulationModuleLink = {
  label: string;
  href: string;
};

export type SimulationResult = {
  kind:
    | "large_purchase"
    | "recurring_expense"
    | "goal_contribution"
    | "subscription_cut"
    | "category_reduction";
  observed: Record<string, string | number | null>;
  projected: Record<string, string | number | null>;
  assumptions: string[];
  summary: string;
  moduleLinks: SimulationModuleLink[];
};

function round2(d: Decimal): string {
  return d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

function round1(d: Decimal): number {
  return d.toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Simulates the impact of a one-time or installment purchase on immediate liquidity,
 * reserve coverage (months), and monthly savings margin.
 */
export function simulateLargePurchase({
  purchaseAmount,
  installments = 1,
  immediateLiquidity,
  reserveDenominator,
  monthlySavingsCapacity,
}: {
  purchaseAmount: number;
  installments?: number;
  immediateLiquidity: string | null;
  reserveDenominator: string | null;
  monthlySavingsCapacity: string | null;
}): SimulationResult {
  const amount = new Total(Math.max(0, purchaseAmount));
  const parts = Math.max(1, Math.min(60, Math.round(installments)));
  const monthlyInstallment = amount.div(parts);

  const liq =
    immediateLiquidity !== null ? new Total(immediateLiquidity) : null;
  const denom =
    reserveDenominator !== null && new Total(reserveDenominator).gt(0)
      ? new Total(reserveDenominator)
      : null;
  const savings =
    monthlySavingsCapacity !== null ? new Total(monthlySavingsCapacity) : null;

  const currentReserveMonths =
    liq !== null && denom !== null
      ? round1(Total.max(0, liq).div(denom))
      : null;

  const projectedLiquidityCash = liq !== null ? liq.minus(amount) : null;
  const projectedReserveCash =
    projectedLiquidityCash !== null && denom !== null
      ? round1(Total.max(0, projectedLiquidityCash).div(denom))
      : null;

  const projectedSavingsDuringInstallments =
    savings !== null && parts > 1 ? savings.minus(monthlyInstallment) : null;

  const assumptions = [
    parts === 1
      ? `Compra à vista de R$ ${round2(amount)} debitada integralmente da liquidez imediata observada.`
      : `Compra parcelada em ${parts}x de R$ ${round2(monthlyInstallment)} sem juros adicionais informados.`,
    "Mantém constantes a renda, os gastos mensais e a liquidez imediata observados no histórico recente.",
    "Não considera rendimentos futuros nem uso de investimentos sem liquidez imediata confirmada.",
  ];

  return {
    kind: "large_purchase",
    observed: {
      immediateLiquidity: liq ? round2(liq) : null,
      reserveMonths: currentReserveMonths,
      monthlyExpenseBase: denom ? round2(denom) : null,
      monthlySavingsCapacity: savings ? round2(savings) : null,
    },
    projected: {
      purchaseAmount: round2(amount),
      installments: parts,
      monthlyInstallment: round2(monthlyInstallment),
      liquidityAfterCashPurchase: projectedLiquidityCash
        ? round2(projectedLiquidityCash)
        : null,
      reserveMonthsAfterCashPurchase: projectedReserveCash,
      reserveMonthsDelta:
        currentReserveMonths !== null && projectedReserveCash !== null
          ? round1(new Total(projectedReserveCash).minus(currentReserveMonths))
          : null,
      monthlySavingsDuringInstallments: projectedSavingsDuringInstallments
        ? round2(projectedSavingsDuringInstallments)
        : null,
    },
    assumptions,
    summary:
      parts === 1
        ? "Simulação de compra à vista sobre a liquidez imediata e a reserva observada."
        : `Simulação de compra parcelada em ${parts} vezes sobre a margem mensal observada.`,
    moduleLinks: [
      { label: "Abrir Saúde financeira", href: "/app/saude" },
      { label: "Abrir Contas", href: "/app/contas" },
    ],
  };
}

/**
 * Simulates the effect of adding a new recurring monthly expense on savings capacity
 * and recurring commitment share.
 */
export function simulateRecurringExpense({
  monthlyCost,
  monthlyIncome,
  monthlyExpenseReference,
  currentRecurringMonthly,
}: {
  monthlyCost: number;
  monthlyIncome: string | null;
  monthlyExpenseReference: string | null;
  currentRecurringMonthly: string | null;
}): SimulationResult {
  const added = new Total(Math.max(0, monthlyCost));
  const inc =
    monthlyIncome !== null && new Total(monthlyIncome).gt(0)
      ? new Total(monthlyIncome)
      : null;
  const exp =
    monthlyExpenseReference !== null
      ? new Total(monthlyExpenseReference)
      : null;
  const curRec =
    currentRecurringMonthly !== null
      ? new Total(currentRecurringMonthly)
      : new Total(0);

  const curSavings = inc !== null && exp !== null ? inc.minus(exp) : null;
  const newExpense = exp !== null ? exp.plus(added) : null;
  const newSavings = curSavings !== null ? curSavings.minus(added) : null;
  const newRecurring = curRec.plus(added);

  return {
    kind: "recurring_expense",
    observed: {
      monthlyIncome: inc ? round2(inc) : null,
      monthlyExpenseReference: exp ? round2(exp) : null,
      currentRecurringMonthly: round2(curRec),
      currentSavingsMonthly: curSavings ? round2(curSavings) : null,
    },
    projected: {
      addedMonthlyCost: round2(added),
      addedAnnualCost: round2(added.times(12)),
      projectedExpenseMonthly: newExpense ? round2(newExpense) : null,
      projectedSavingsMonthly: newSavings ? round2(newSavings) : null,
      projectedRecurringMonthly: round2(newRecurring),
      projectedRecurringSharePercent: inc
        ? round1(newRecurring.div(inc).times(100))
        : null,
    },
    assumptions: [
      `Novo custo recorrente fixo de R$ ${round2(added)}/mês (R$ ${round2(added.times(12))}/ano).`,
      "Presume manutenção da renda média e das demais despesas observadas nos meses fechados.",
    ],
    summary:
      "Simulação do impacto de um novo gasto recorrente sobre a margem mensal e a participação de despesas fixas.",
    moduleLinks: [
      { label: "Abrir Assinaturas", href: "/app/assinaturas" },
      { label: "Abrir Orçamentos", href: "/app/orcamentos" },
    ],
  };
}

/**
 * Simulates months required to reach a financial goal with a given monthly contribution.
 */
export function simulateGoalContribution({
  goalName,
  targetAmount,
  currentAccumulated = 0,
  monthlyContribution,
  observedSavingsCapacity,
}: {
  goalName: string;
  targetAmount: number;
  currentAccumulated?: number;
  monthlyContribution: number;
  observedSavingsCapacity: string | null;
}): SimulationResult {
  const target = new Total(Math.max(0, targetAmount));
  const current = new Total(Math.max(0, currentAccumulated));
  const remaining = Total.max(0, target.minus(current));
  const monthly = new Total(Math.max(0, monthlyContribution));
  const savings =
    observedSavingsCapacity !== null
      ? new Total(observedSavingsCapacity)
      : null;

  const rawMonths = remaining.eq(0)
    ? 0
    : monthly.gt(0)
      ? Math.ceil(remaining.div(monthly).toNumber())
      : null;
  const exceedsHorizon = rawMonths !== null && rawMonths > 600;

  return {
    kind: "goal_contribution",
    observed: {
      goalName,
      targetAmount: round2(target),
      currentAccumulated: round2(current),
      remainingAmount: round2(remaining),
      observedSavingsCapacity: savings ? round2(savings) : null,
    },
    projected: {
      plannedMonthlyContribution: round2(monthly),
      estimatedMonthsToComplete: exceedsHorizon ? null : rawMonths,
      exceeds50YearHorizon: exceedsHorizon ? "sim" : "não",
      annualAccumulation: round2(monthly.times(12)),
      fitsObservedSavings:
        savings !== null ? (savings.gte(monthly) ? "sim" : "não") : null,
    },
    assumptions: [
      `Aporte mensal constante de R$ ${round2(monthly)} sem considerar rentabilidade futura nem inflação.`,
      "Aportes em metas são alocações de planejamento, não transferências bancárias automáticas.",
    ],
    summary: remaining.eq(0)
      ? `A meta "${goalName}" já atingiu o valor objetivo.`
      : exceedsHorizon
        ? `Com aporte de R$ ${round2(monthly)}/mês, o prazo estimado ultrapassa 600 meses (50 anos).`
        : rawMonths !== null
          ? `Com aporte de R$ ${round2(monthly)}/mês, o saldo restante levaria cerca de ${rawMonths} meses.`
          : "Informe um aporte mensal positivo para projetar o prazo de conclusão.",
    moduleLinks: [{ label: "Abrir Metas", href: "/app/metas" }],
  };
}

/**
 * Simulates monthly and annual savings unlocked by cancelling or pausing selected subscriptions.
 */
export function simulateSubscriptionCut({
  cutItems,
  currentRecurringMonthly,
  observedSavingsCapacity,
}: {
  cutItems: { name: string; monthlyEquivalent: string }[];
  currentRecurringMonthly: string;
  observedSavingsCapacity: string | null;
}): SimulationResult {
  const cutMonthly = cutItems.reduce(
    (sum, item) => sum.plus(item.monthlyEquivalent),
    new Total(0),
  );
  const curRec = new Total(currentRecurringMonthly);
  const savings =
    observedSavingsCapacity !== null
      ? new Total(observedSavingsCapacity)
      : null;

  return {
    kind: "subscription_cut",
    observed: {
      currentRecurringMonthly: round2(curRec),
      observedSavingsCapacity: savings ? round2(savings) : null,
      evaluatedSubscriptionsCount: cutItems.length,
    },
    projected: {
      monthlySavingsUnlocked: round2(cutMonthly),
      annualSavingsUnlocked: round2(cutMonthly.times(12)),
      projectedRecurringMonthly: round2(Total.max(0, curRec.minus(cutMonthly))),
      projectedSavingsCapacity: savings
        ? round2(savings.plus(cutMonthly))
        : null,
    },
    assumptions: [
      "Simulação apenas informativa: o Code Finance não cancela assinaturas automaticamente.",
      "Considera o equivalente mensal dos serviços selecionados sem multas ou fidelidade.",
    ],
    summary: `Revisar ${cutItems.length} assinatura(s) pode liberar cerca de R$ ${round2(cutMonthly)}/mês (R$ ${round2(cutMonthly.times(12))}/ano).`,
    moduleLinks: [{ label: "Abrir Assinaturas", href: "/app/assinaturas" }],
  };
}

/**
 * Simulates the effect of reducing monthly expenses in a specific category.
 */
export function simulateCategoryReduction({
  categoryLabel,
  currentMonthlySpend,
  reductionPercent,
  reductionAmount,
  observedSavingsCapacity,
}: {
  categoryLabel: string;
  currentMonthlySpend: string;
  reductionPercent?: number;
  reductionAmount?: number;
  observedSavingsCapacity: string | null;
}): SimulationResult {
  const current = new Total(currentMonthlySpend);
  const savings =
    observedSavingsCapacity !== null
      ? new Total(observedSavingsCapacity)
      : null;

  let monthlyReduction = new Total(0);
  if (reductionAmount !== undefined && reductionAmount > 0) {
    monthlyReduction = Total.min(current, new Total(reductionAmount));
  } else if (reductionPercent !== undefined && reductionPercent > 0) {
    const pct = Math.min(100, Math.max(0, reductionPercent));
    monthlyReduction = current.times(pct).div(100);
  }

  const effectivePercent = current.gt(0)
    ? round1(monthlyReduction.div(current).times(100))
    : 0;

  return {
    kind: "category_reduction",
    observed: {
      category: categoryLabel,
      currentMonthlySpend: round2(current),
      observedSavingsCapacity: savings ? round2(savings) : null,
    },
    projected: {
      monthlyReduction: round2(monthlyReduction),
      effectiveReductionPercent: effectivePercent,
      projectedCategorySpend: round2(
        Total.max(0, current.minus(monthlyReduction)),
      ),
      annualSavingsUnlocked: round2(monthlyReduction.times(12)),
      projectedSavingsCapacity: savings
        ? round2(savings.plus(monthlyReduction))
        : null,
    },
    assumptions: [
      `Redução recorrente de ${effectivePercent}% (R$ ${round2(monthlyReduction)}/mês) em "${categoryLabel}".`,
      "Presume que a economia obtida não seja redirecionada para outras despesas.",
    ],
    summary: `Reduzir "${categoryLabel}" em ${effectivePercent}% liberaria R$ ${round2(monthlyReduction)}/mês (R$ ${round2(monthlyReduction.times(12))}/ano).`,
    moduleLinks: [
      { label: "Abrir Despesas", href: "/app/despesas" },
      { label: "Abrir Orçamentos", href: "/app/orcamentos" },
    ],
  };
}
