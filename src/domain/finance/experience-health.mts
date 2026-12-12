import { Decimal } from "decimal.js";
import { addDays } from "./values.mts";

const Total = Decimal.clone({ precision: 48 });

export type HealthAssessmentState =
  "insufficient" | "estimated" | "consolidated";

export type ObligationsForecastItem = {
  kind: "confirmed" | "estimated" | "projected";
  label: string;
  amount: string;
  origin: string;
  confidence: "alta" | "moderada" | "estimada";
};

export type ObligationsForecast = {
  total: string | null;
  confirmedTotal: string;
  estimatedTotal: string;
  projectedTotal: string;
  unconfirmedBillsTotal: string;
  unconfirmedBillsCount: number;
  unconfirmedLiabilitiesTotal: string;
  unconfirmedLiabilitiesCount: number;
  manualOverride: { amount: string; date: Date; outdated: boolean } | null;
  items: ObligationsForecastItem[];
};

export type ExpenseEstimate = {
  monthsUsed: number;
  windowMonths: number;
  method: "average" | "median";
  methodReason: string;
  netExpenseAverage: string | null;
  netExpenseMedian: string | null;
  netExpenseReference: string | null;
  expenseRange: { min: string; max: string } | null;
  cardCoverageGapMonthly: string | null;
  cardCoverageGapKind: "untracked-cards" | "possible-cycle-gap" | null;
  cardCoverageGapNote: string | null;
  complementaryExpenseEstimate: string | null;
  essentialMonthly: string | null;
  essentialSharePercent: number | null;
  recurringMonthly: string | null;
  variableMonthly: string | null;
  estimatedSavingsMonthly: string | null;
  habitualSavingsMonthly: string | null;
  immediateLiquidity: string | null;
  confirmedInvestmentLiquidity: string | null;
  potentiallyRedeemableLiquidity: string | null;
  zeroWithdrawalInvestmentsTotal: string | null;
  unknownLiquidityTotal: string | null;
  lockedInvestmentsTotal: string | null;
  reserveLiquidityTotal: string | null;
  provenInvestmentLiquidity: string | null;
  reserveDenominator: string | null;
  reserveDenominatorKind: "essential" | "habitual" | null;
  reserveDenominatorNote: string | null;
  reserveMonths: string | null;
  reserveMonthsWithRedeemable: string | null;
};

export type VariableCategoryProjection = {
  label: string;
  monthlyAverage: string;
  recentAmount: string;
  frequencyPerMonth: number;
};

export type SpendingForecast30Days = {
  totalExpected: string | null;
  consumptionForecastTotal: string | null;
  range: { min: string; max: string } | null;
  commitmentsTotal: string;
  hasConfirmedCommitments: boolean;
  includesCardBillDisbursement: boolean;
  projectedVariableTotal: string | null;
  projectedCashVariableTotal: string | null;
  projectedCardVariableTotal: string | null;
  upcomingInstallmentsTotal: string | null;
  upcomingInstallmentsCount: number;
  manualOverride: { amount: string; date: Date; outdated: boolean } | null;
  variableBreakdown: VariableCategoryProjection[];
  backtest: {
    month: string;
    predicted: string;
    actual: string;
    errorPercent: number;
    modelNote: string;
  } | null;
};

export type MonthlyComparisonPoint = {
  month: string;
  income: string;
  expense: string;
  savings: string;
};

export type ClarificationSummary = {
  unresolvedOutflowsCount: number;
  unresolvedOutflowsTotal: string;
  unresolvedInflowsCount: number;
  unresolvedInflowsTotal: string;
  unlinkedRefundsCount: number;
  unlinkedRefundsTotal: string;
  provisionalExpenseCount: number;
  provisionalExpenseTotal: string;
};

export type HealthInput = {
  income: string | null;
  expense: string | null;
  essential: string | null;
  reserveDenominator?: string | null;
  reserveDenominatorKind?: "essential" | "habitual" | null;
  liquidity: string | null;
  recurring: string | null;
  obligations: string | null;
  comparableMonths: number;
  coverageSufficient: boolean;
  liquiditySufficient?: boolean;
  obligationsConfirmed?: boolean;
  obligationsAutomatic?: boolean;
  monetaryCoveragePercent?: number;
  classifiedCountPercent?: number;
  unresolvedOutflowsMonthly?: string | null;
  unresolvedInflowsMonthly?: string | null;
  provisionalExpenseMonthly?: string | null;
  healthTarget: number;
};

export function recentCommitment(
  stored: {
    healthCommitment: { toString(): string } | null;
    healthCommitmentDate: Date | null;
  } | null,
  today: Date,
  maxAgeDays = 6,
) {
  const amount = stored?.healthCommitment;
  const date = stored?.healthCommitmentDate;
  return amount != null &&
    date &&
    date >= addDays(today, -maxAgeDays) &&
    date <= today
    ? { amount: amount.toString(), date }
    : null;
}

export function storedCommitment(
  stored: {
    healthCommitment: { toString(): string } | null;
    healthCommitmentDate: Date | null;
  } | null,
  today: Date,
) {
  const amount = stored?.healthCommitment;
  const date = stored?.healthCommitmentDate;
  if (amount == null || !date || date > today) return null;
  const outdated = date < addDays(today, -30);
  return { amount: amount.toString(), date, outdated };
}

export function ratio(
  numerator: string | null,
  denominator: string | null,
  multiplier = 100,
) {
  return numerator !== null &&
    denominator !== null &&
    new Total(denominator).gt(0)
    ? new Total(numerator).div(denominator).times(multiplier).toFixed()
    : null;
}

function clamp(value: Decimal) {
  return Decimal.max(0, Decimal.min(100, value));
}

function scoreLabel(score: number | null) {
  if (score === null) return "Cobertura insuficiente";
  if (score < 45) return "Atenção";
  if (score < 70) return "Em construção";
  if (score < 85) return "Equilibrada";
  return "Sólida";
}

export function financialHealth(input: HealthInput) {
  const {
    income,
    expense,
    essential,
    reserveDenominator = essential,
    reserveDenominatorKind = essential !== null ? "essential" : null,
    liquidity,
    recurring,
    obligations,
    comparableMonths,
    coverageSufficient,
    liquiditySufficient = liquidity !== null,
    obligationsConfirmed = obligations !== null,
    obligationsAutomatic = false,
    monetaryCoveragePercent,
    classifiedCountPercent,
    unresolvedOutflowsMonthly = null,
    unresolvedInflowsMonthly = null,
    provisionalExpenseMonthly = null,
    healthTarget,
  } = input;

  const net =
    income !== null && expense !== null
      ? new Total(income).minus(expense).toFixed()
      : null;
  const savingRate = ratio(net, income);
  const expenseRate = ratio(expense, income);
  const reserve = ratio(
    liquidity === null ? null : Total.max(liquidity, 0).toFixed(),
    reserveDenominator,
    1,
  );
  const obligationsRate = ratio(obligations, income);
  const recurringRate = ratio(recurring, income);

  const metrics = [
    {
      key: "saving",
      label: "Capacidade de poupança",
      value: savingRate,
      unit: "%",
      weight: 25,
      formula:
        "Diferença entre receita e despesa líquida, dividida pela receita do período.",
      target: "20% da renda observada",
      scoring:
        "A nota soma cinco pontos a cada ponto percentual de poupança positiva, até 100.",
      recommendation:
        savingRate !== null && new Total(savingRate).lt(20)
          ? "Confira as despesas que mais cresceram e escolha onde recuperar margem."
          : null,
      href: "/app/despesas",
    },
    {
      key: "balance",
      label: "Equilíbrio do fluxo",
      value: expenseRate,
      unit: "%",
      weight: 15,
      formula: "Despesa líquida dividida pela receita do período.",
      target: "Despesas abaixo da renda observada",
      scoring:
        "A nota vai de 100 com despesas de até 80% da renda a zero com despesas de 120% ou mais.",
      recommendation:
        expenseRate !== null && new Total(expenseRate).gt(100)
          ? "Revise se a diferença veio de um gasto pontual ou se aparece em vários meses."
          : null,
      href: "/app/despesas",
    },
    {
      key: "reserve",
      label: "Reserva estimada",
      value: reserve,
      unit: "meses",
      weight: 30,
      formula:
        reserveDenominatorKind === "habitual"
          ? "Liquidez imediata dividida pelo gasto mensal habitual (usado porque gastos essenciais classificados cobrem menos de 30% das despesas)."
          : "Liquidez imediata (saldos bancários recentes sem sobreposição e posições confirmadas como liquidez imediata) dividida pelos gastos essenciais mensais.",
      target:
        reserveDenominatorKind === "habitual"
          ? `${healthTarget} meses de gasto habitual`
          : `${healthTarget} meses de gastos essenciais`,
      scoring:
        "A nota cresce na proporção dos meses cobertos até atingir a meta.",
      recommendation:
        reserve !== null && new Total(reserve).lt(healthTarget)
          ? "Use a média de gastos essenciais como referência para definir um aporte para a reserva."
          : null,
      href: "/app/contas",
    },
    {
      key: "obligations",
      label: "Comprometimento observado",
      value: obligationsRate,
      unit: "%",
      weight: 15,
      formula:
        "Previsão de obrigações para os próximos 30 dias (confirmadas, estimadas e contas fixas projetadas sem dupla contagem), dividida pela renda média mensal.",
      target: "Até 30% da renda observada",
      scoring:
        "A nota começa em 100 e perde dois pontos por ponto percentual acima de 30%.",
      recommendation:
        obligationsRate !== null && new Total(obligationsRate).gt(30)
          ? "Confira os vencimentos conhecidos antes de assumir novas obrigações."
          : null,
      href: "/app/insights",
    },
    {
      key: "recurring",
      label: "Despesas recorrentes",
      value: recurringRate,
      unit: "%",
      weight: 10,
      formula:
        "Mediana mensal dos gastos recorrentes detectados (excluindo parcelamentos temporários), dividida pela renda média mensal.",
      target: "Até 25% da renda observada",
      scoring:
        "A nota começa em 100 e perde dois pontos por ponto percentual acima de 25%.",
      recommendation:
        recurringRate !== null && new Total(recurringRate).gt(25)
          ? "Revise cobranças mensais e verifique se ainda usa cada serviço contratado."
          : null,
      href: "/app/despesas#recorrentes",
    },
    {
      key: "liquidity",
      label: "Liquidez conhecida",
      value: liquidity,
      unit: "BRL",
      weight: 5,
      formula:
        "Soma dos saldos bancários recentes em BRL sem sobreposição com investimentos (liquidez imediata). Investimentos potencialmente resgatáveis são exibidos separadamente.",
      target: "Saldo disponível positivo",
      scoring:
        "Saldo positivo vale 100 pontos. Saldo zero ou negativo vale zero.",
      recommendation:
        liquidity !== null && new Total(liquidity).lt(0)
          ? "Confira as contas com saldo negativo e as condições de uso do limite."
          : null,
      href: "/app/contas",
    },
  ] as const;

  const scoreCashFlowComponents = (
    inc: string | null,
    exp: string | null,
    ess: string | null,
    liq: string | null,
    obl: string | null,
    rec: string | null,
  ): (Decimal | null)[] => {
    const netVal =
      inc !== null && exp !== null ? new Total(inc).minus(exp).toFixed() : null;
    const sRate = ratio(netVal, inc);
    const eRate = ratio(exp, inc);
    const resVal = ratio(
      liq === null ? null : Total.max(liq, 0).toFixed(),
      ess,
      1,
    );
    const oRate = ratio(obl, inc);
    const rRate = ratio(rec, inc);
    return [
      sRate === null ? null : clamp(new Total(sRate).times(5)),
      eRate === null ? null : clamp(new Total(120).minus(eRate).times(2.5)),
      resVal === null
        ? null
        : clamp(new Total(resVal).div(healthTarget).times(100)),
      oRate === null
        ? null
        : clamp(
            new Total(100).minus(
              Total.max(0, new Total(oRate).minus(30)).times(2),
            ),
          ),
      rRate === null
        ? null
        : clamp(
            new Total(100).minus(
              Total.max(0, new Total(rRate).minus(25)).times(2),
            ),
          ),
      liq === null ? null : new Total(new Total(liq).gt(0) ? 100 : 0),
    ];
  };

  const scores = scoreCashFlowComponents(
    income,
    expense,
    reserveDenominator,
    liquidity,
    obligations,
    recurring,
  );

  let coveredWeight = 0;
  let weightedSum = 0;
  let availableMetricsCount = 0;
  for (let i = 0; i < metrics.length; i++) {
    const s = scores[i];
    if (s !== null) {
      coveredWeight += metrics[i].weight;
      weightedSum += (s.toNumber() * metrics[i].weight) / 100;
      availableMetricsCount += 1;
    }
  }

  const effectiveMonetaryCoverage =
    monetaryCoveragePercent ?? (coverageSufficient ? 100 : 0);
  const effectiveCountCoverage =
    classifiedCountPercent ?? (coverageSufficient ? 100 : 0);

  const hasMaterialProvisional =
    provisionalExpenseMonthly !== null &&
    expense !== null &&
    new Total(expense).gt(0) &&
    new Total(provisionalExpenseMonthly).div(expense).gt(0.05);

  const canConsolidate =
    coverageSufficient &&
    !hasMaterialProvisional &&
    liquiditySufficient &&
    obligationsConfirmed &&
    comparableMonths >= 3 &&
    scores.every((value) => value !== null);

  const canEstimate =
    !canConsolidate &&
    comparableMonths >= 2 &&
    effectiveMonetaryCoverage >= 70 &&
    coveredWeight >= 55 &&
    availableMetricsCount >= 3;

  const assessmentState: HealthAssessmentState = canConsolidate
    ? "consolidated"
    : canEstimate
      ? "estimated"
      : "insufficient";

  let score: number | null = null;
  let scoreRange: { min: number; max: number } | null = null;

  if (canConsolidate) {
    score = Math.round(weightedSum);
  } else if (canEstimate) {
    // Transparent evaluation of KNOWN components only (no invented grades for
    // unavailable metrics). Exact algebraic bounds [min, max] reflect:
    //  - min: missing weights = 0 and unresolved outflows treated as expenses
    //  - max: missing weights = 100, unresolved inflows treated as income, and
    //         provisional PIX expenses treated as non-economic outflows.
    const observedKnownScore = Math.round((weightedSum / coveredWeight) * 100);

    const lowExpense =
      expense !== null && unresolvedOutflowsMonthly !== null
        ? new Total(expense).plus(unresolvedOutflowsMonthly).toFixed()
        : expense;
    const lowScores = scoreCashFlowComponents(
      income,
      lowExpense,
      reserveDenominator,
      liquidity,
      obligations,
      recurring,
    );
    let lowWeightedSum = 0;
    for (let i = 0; i < metrics.length; i++) {
      const s = lowScores[i];
      if (s !== null) {
        lowWeightedSum += (s.toNumber() * metrics[i].weight) / 100;
      }
      // Unavailable component contributes 0 (exact algebraic lower bound)
    }

    const highIncome =
      income !== null && unresolvedInflowsMonthly !== null
        ? new Total(income).plus(unresolvedInflowsMonthly).toFixed()
        : income;
    const highExpense =
      expense !== null && provisionalExpenseMonthly !== null
        ? Total.max(
            0,
            new Total(expense).minus(provisionalExpenseMonthly),
          ).toFixed()
        : expense;
    const highScores = scoreCashFlowComponents(
      highIncome,
      highExpense,
      reserveDenominator,
      liquidity,
      obligations,
      recurring,
    );
    let highWeightedSum = 0;
    for (let i = 0; i < metrics.length; i++) {
      const s = highScores[i];
      if (s !== null) {
        highWeightedSum += (s.toNumber() * metrics[i].weight) / 100;
      } else {
        // Unavailable component contributes 100 (exact algebraic upper bound)
        highWeightedSum += metrics[i].weight;
      }
    }

    score = Math.max(0, Math.min(100, observedKnownScore));
    const minVal = Math.max(0, Math.min(score, Math.floor(lowWeightedSum)));
    const maxVal = Math.min(100, Math.max(score, Math.ceil(highWeightedSum)));
    scoreRange = { min: minVal, max: maxVal };
  }

  const label = scoreLabel(score);
  const rangeMinLabel = scoreRange ? scoreLabel(scoreRange.min) : null;
  const rangeMaxLabel = scoreRange ? scoreLabel(scoreRange.max) : null;
  const scoreBandCrossesTier =
    scoreRange !== null &&
    rangeMinLabel !== null &&
    rangeMaxLabel !== null &&
    rangeMinLabel !== rangeMaxLabel;

  const missing: string[] = [];
  if (
    comparableMonths < 3 ||
    (!coverageSufficient && effectiveMonetaryCoverage < 95)
  )
    missing.push(
      "Três meses fechados com receitas, despesas e sincronização concluída nas contas acompanhadas.",
    );
  if (reserve === null && reserveDenominator === null)
    missing.push("Base suficiente de despesas para estimar a reserva.");
  if (!liquiditySufficient)
    missing.push(
      "Saldo bancário disponível com a relação entre saldo e investimentos resolvida.",
    );
  if (!obligationsConfirmed && !obligationsAutomatic)
    missing.push(
      "Evidência de obrigações para os próximos 30 dias ou confirmação opcional do titular.",
    );
  if (recurring === null)
    missing.push("Evidência suficiente de gastos mensais recorrentes.");

  return {
    score,
    scoreRange,
    scoreBandCrossesTier,
    rangeMinLabel,
    rangeMaxLabel,
    assessmentState,
    label,
    metrics,
    missing,
    comparableMonths,
    coverageSufficient,
    coverage: {
      weightPercent: coveredWeight,
      monetaryPercent: Math.round(effectiveMonetaryCoverage),
      classifiedPercent: Math.round(effectiveCountCoverage),
      availableMetrics: availableMetricsCount,
      totalMetrics: metrics.length,
    },
  };
}
