import { Decimal } from "decimal.js";
import { addDays } from "./values.mts";

const Total = Decimal.clone({ precision: 48 });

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
  healthTarget: number;
};

export function recentCommitment(
  stored: {
    healthCommitment: { toString(): string } | null;
    healthCommitmentDate: Date | null;
  } | null,
  today: Date,
) {
  const amount = stored?.healthCommitment;
  const date = stored?.healthCommitmentDate;
  return amount != null && date && date >= addDays(today, -6) && date <= today
    ? { amount: amount.toString(), date }
    : null;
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
        "Saldo líquido conhecido dividido pela média mensal de gastos essenciais.",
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
        "Total de obrigações dos próximos 30 dias, dividido pela renda média mensal. A estimativa confirmada pelo titular tem prioridade sobre o subtotal de registros disponíveis.",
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
        "Mediana mensal dos gastos recorrentes detectados, dividida pela renda média mensal.",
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
        "Soma dos saldos bancários em BRL com disponibilidade verificada e sem sobreposição com posições de investimento.",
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
    savingRate === null ? null : new Total(savingRate).times(5),
    expenseRate === null ? null : new Total(120).minus(expenseRate).times(2.5),
    reserve === null ? null : new Total(reserve).div(healthTarget).times(100),
    obligationsRate === null
      ? null
      : new Total(100).minus(
          Total.max(0, new Total(obligationsRate).minus(30)).times(2),
        ),
    recurringRate === null
      ? null
      : new Total(100).minus(
          Total.max(0, new Total(recurringRate).minus(25)).times(2),
        ),
    liquidity === null ? null : new Total(new Total(liquidity).gt(0) ? 100 : 0),
  ];
  const canScore =
    coverageSufficient &&
    liquiditySufficient &&
    obligationsConfirmed &&
    comparableMonths >= 3 &&
    scores.every((value) => value !== null);
  const score = canScore
    ? Math.round(
        scores.reduce(
          (sum: number, value, index) =>
            sum +
            (value
              ? (clamp(value).toNumber() * metrics[index].weight) / 100
              : 0),
          0,
        ),
      )
    : null;
  const label =
    score === null
      ? "Cobertura insuficiente"
      : score < 45
        ? "Atenção"
        : score < 70
          ? "Em construção"
          : score < 85
            ? "Equilibrada"
            : "Sólida";
  const missing = [];
  if (comparableMonths < 3 || !coverageSufficient)
    missing.push(
      "Três meses fechados com receitas, despesas e sincronização concluída nas contas acompanhadas.",
    );
  if (reserve === null && essential === null)
    missing.push("Classificação dos gastos essenciais no período observado.");
  if (!liquiditySufficient)
    missing.push(
      "Saldo bancário disponível com a relação entre saldo e investimentos resolvida.",
    );
  if (!obligationsConfirmed)
    missing.push(
      "Estimativa recente das obrigações dos próximos 30 dias. Informe zero se você confirmou que não há valores a vencer.",
    );
  if (recurring === null)
    missing.push("Evidência suficiente de gastos mensais recorrentes.");

  return {
    score,
    label,
    metrics,
    missing,
    comparableMonths,
    coverageSufficient,
  };
}
