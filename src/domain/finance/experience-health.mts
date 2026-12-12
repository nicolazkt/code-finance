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
  essentialMonthly: string | null;
  recurringMonthly: string | null;
  variableMonthly: string | null;
  estimatedSavingsMonthly: string | null;
  reserveLiquidityTotal: string | null;
  provenInvestmentLiquidity: string | null;
  reserveMonths: string | null;
};

export type ClarificationSummary = {
  unresolvedOutflowsCount: number;
  unresolvedOutflowsTotal: string;
  unresolvedInflowsCount: number;
  unresolvedInflowsTotal: string;
  unlinkedRefundsCount: number;
  unlinkedRefundsTotal: string;
};

export type HealthInput = {
  income: string | null;
  expense: string | null;
  essential: string | null;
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
    essential,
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
        "Liquidez conhecida (saldos bancários sem sobreposição e investimentos com resgate comprovado) dividida pelos gastos essenciais mensais.",
      target: `${healthTarget} meses de gastos essenciais`,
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
        "Soma dos saldos bancários em BRL sem sobreposição com investimentos, acrescida de posições com liquidez de resgate comprovada.",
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

  const scores = [
    savingRate === null ? null : clamp(new Total(savingRate).times(5)),
    expenseRate === null
      ? null
      : clamp(new Total(120).minus(expenseRate).times(2.5)),
    reserve === null
      ? null
      : clamp(new Total(reserve).div(healthTarget).times(100)),
    obligationsRate === null
      ? null
      : clamp(
          new Total(100).minus(
            Total.max(0, new Total(obligationsRate).minus(30)).times(2),
          ),
        ),
    recurringRate === null
      ? null
      : clamp(
          new Total(100).minus(
            Total.max(0, new Total(recurringRate).minus(25)).times(2),
          ),
        ),
    liquidity === null ? null : new Total(new Total(liquidity).gt(0) ? 100 : 0),
  ];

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

  const canConsolidate =
    coverageSufficient &&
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
    const missingWeight = 100 - coveredWeight;
    const observedNormalized = (weightedSum / coveredWeight) * 100;

    // Conservative uncertainty band: unavailable weights are bounded (35..80)
    // instead of assigned 0 or renormalized to 100, and adjusted for material
    // unresolved flows in the window.
    const unresolvedOutImpact =
      unresolvedOutflowsMonthly && income && new Total(income).gt(0)
        ? Math.min(
            15,
            Math.round(
              new Total(unresolvedOutflowsMonthly)
                .div(income)
                .times(35)
                .toNumber(),
            ),
          )
        : 0;
    const unresolvedInImpact =
      unresolvedInflowsMonthly && income && new Total(income).gt(0)
        ? Math.min(
            10,
            Math.round(
              new Total(unresolvedInflowsMonthly)
                .div(income)
                .times(25)
                .toNumber(),
            ),
          )
        : 0;

    const blendedPoint = Math.round(
      weightedSum + (55 * missingWeight) / 100 - unresolvedOutImpact * 0.35,
    );
    const minVal = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          weightedSum + (35 * missingWeight) / 100 - unresolvedOutImpact,
        ),
      ),
    );
    const maxVal = Math.max(
      minVal,
      Math.min(
        100,
        Math.round(
          weightedSum +
            (Math.min(80, observedNormalized) * missingWeight) / 100 +
            unresolvedInImpact,
        ),
      ),
    );
    score = Math.max(minVal, Math.min(maxVal, blendedPoint));
    scoreRange = { min: minVal, max: maxVal };
  }

  const label = scoreLabel(score);

  const missing: string[] = [];
  if (
    comparableMonths < 3 ||
    (!coverageSufficient && effectiveMonetaryCoverage < 95)
  )
    missing.push(
      "Três meses fechados com receitas, despesas e sincronização concluída nas contas acompanhadas.",
    );
  if (reserve === null && essential === null)
    missing.push("Classificação dos gastos essenciais no período observado.");
  if (!liquiditySufficient)
    missing.push(
      "Saldo bancário disponível com a relação entre saldo e investimentos resolvida.",
    );
  if (!obligationsConfirmed && !obligationsAutomatic)
    missing.push(
      "Estimativa recente das obrigações dos próximos 30 dias. Informe zero se você confirmou que não há valores a vencer.",
    );
  if (recurring === null)
    missing.push("Evidência suficiente de gastos mensais recorrentes.");

  return {
    score,
    scoreRange,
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
