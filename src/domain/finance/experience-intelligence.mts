import { Decimal } from "decimal.js";
import {
  change,
  median,
  movementTotal,
  rankedTotals,
  recurringMovements,
  type ExperienceRange,
  type ObservedMovement,
} from "./experience-analytics.mts";
import { ratio } from "./experience-health.mts";
import { civilDateLabel } from "./presentation.mts";
import { isoDay, movementDate } from "./values.mts";

export type InsightEvidence = {
  label: string;
  value: string;
  unit?: "money" | "percent" | "months";
};
export type IntelligenceInsight = {
  key: string;
  kind: "financial" | "quality";
  title: string;
  reason: string;
  comparison: string;
  reference: string;
  coverage: string;
  evidence: InsightEvidence[];
  href: string;
  action: string;
};

function dateLabel(day: string) {
  return civilDateLabel(movementDate(day));
}

function observed(
  row: ObservedMovement,
  kind: ObservedMovement["kind"],
  from: string,
  through: string,
) {
  return row.kind === kind && row.day >= from && row.day <= through;
}

function threshold(value: string | null, minimum: number) {
  return value !== null && new Decimal(value).abs().gte(minimum);
}

function moneyEvidence(label: string, value: string): InsightEvidence {
  return { label, value, unit: "money" };
}

const expenseHref = "/app/despesas";

export function flowInsights(
  rows: ObservedMovement[],
  range: ExperienceRange,
  coverage: string,
  hasMatchedCoverage: boolean,
) {
  const insights: IntelligenceInsight[] = [];
  const from = isoDay(range.from);
  const reference = isoDay(range.to);
  const comparisonTo = isoDay(range.comparisonTo);
  const previousFrom = isoDay(range.previousFrom);
  const previousTo = isoDay(range.previousTo);
  const scope = from.slice(0, 7);
  const comparison = `${dateLabel(from)} a ${dateLabel(comparisonTo)} versus ${dateLabel(previousFrom)} a ${dateLabel(previousTo)}.`;
  const current = rows.filter((row) =>
    observed(row, "expense", from, comparisonTo),
  );
  const previous = rows.filter((row) =>
    observed(row, "expense", previousFrom, previousTo),
  );
  const currentExpense = movementTotal(current);
  const previousExpense = movementTotal(previous);
  const expenses = change(currentExpense, previousExpense);
  if (
    hasMatchedCoverage &&
    currentExpense !== null &&
    previousExpense !== null &&
    threshold(expenses.percent, 10) &&
    threshold(expenses.absolute, 50)
  ) {
    insights.push({
      key: `expenses:${scope}`,
      kind: "financial",
      title: new Decimal(expenses.absolute!).gt(0)
        ? "Os gastos subiram no período"
        : "Os gastos diminuíram no período",
      reason:
        "A diferença nas despesas líquidas observadas atingiu pelo menos 10% e R$ 50.",
      comparison,
      reference,
      coverage,
      evidence: [
        moneyEvidence("Gastos atuais", currentExpense),
        moneyEvidence("Gastos anteriores", previousExpense),
        { label: "Variação", value: expenses.percent!, unit: "percent" },
      ],
      href: expenseHref,
      action: "Ver comparação de despesas",
    });
  }

  const priorCategories = new Map(
    rankedTotals(previous, ({ category }) => category).map(
      ({ key, amount }) => [key, amount],
    ),
  );
  const rising = rankedTotals(current, ({ category }) => category)
    .flatMap(({ key, label, amount }) => {
      const baseline = priorCategories.get(key);
      if (!baseline) return [];
      const delta = change(amount, baseline);
      return delta.absolute &&
        delta.percent &&
        new Decimal(delta.absolute).gte(75) &&
        new Decimal(delta.percent).gte(20)
        ? [
            {
              key,
              label,
              amount,
              baseline,
              increase: delta.absolute,
              percent: delta.percent,
            },
          ]
        : [];
    })
    .sort((a, b) => new Decimal(b.increase).cmp(a.increase))[0];
  if (hasMatchedCoverage && rising) {
    insights.push({
      key: `category:${scope}:${rising.key}`,
      kind: "financial",
      title: `Os gastos em ${rising.label} cresceram`,
      reason:
        "Entre as categorias com pelo menos 20% de aumento, esta teve a maior alta em reais.",
      comparison,
      reference,
      coverage,
      evidence: [
        moneyEvidence("Gastos atuais", rising.amount),
        moneyEvidence("Gastos anteriores", rising.baseline),
        { label: "Variação", value: rising.percent, unit: "percent" },
      ],
      href: `/app/despesas?categoria=${encodeURIComponent(rising.key)}`,
      action: "Analisar essa categoria",
    });
  }

  const currentIncome = movementTotal(
    rows.filter((row) => observed(row, "income", from, comparisonTo)),
  );
  const previousIncome = movementTotal(
    rows.filter((row) => observed(row, "income", previousFrom, previousTo)),
  );
  const savingRate = (income: string | null, expense: string | null) =>
    income !== null && expense !== null
      ? ratio(new Decimal(income).minus(expense).toFixed(), income)
      : null;
  const saving = savingRate(currentIncome, currentExpense);
  const priorSaving = savingRate(previousIncome, previousExpense);
  const savingChange = change(saving, priorSaving).absolute;
  if (
    hasMatchedCoverage &&
    saving !== null &&
    priorSaving !== null &&
    threshold(savingChange, 5)
  ) {
    insights.push({
      key: `saving:${scope}`,
      kind: "financial",
      title: new Decimal(savingChange!).gt(0)
        ? "A margem para poupar aumentou"
        : "A margem para poupar diminuiu",
      reason:
        "A parcela da renda que restou após as despesas variou pelo menos cinco pontos percentuais.",
      comparison,
      reference,
      coverage,
      evidence: [
        { label: "Margem atual", value: saving, unit: "percent" },
        { label: "Margem anterior", value: priorSaving, unit: "percent" },
      ],
      href: "/app/saude",
      action: "Ver capacidade de poupança",
    });
  }

  const history = rows.filter(
    (row) =>
      observed(
        row,
        "expense",
        isoDay(range.recurringFrom),
        isoDay(range.previousTo),
      ) && row.amount.gt(0),
  );
  const historyByCategory = new Map<string, Decimal[]>();
  for (const row of history) {
    const amounts = historyByCategory.get(row.category.key) ?? [];
    amounts.push(row.amount);
    historyByCategory.set(row.category.key, amounts);
  }
  const unusual = [...current]
    .sort((a, b) => b.amount.cmp(a.amount))
    .flatMap((row) => {
      const past = historyByCategory.get(row.category.key) ?? [];
      if (past.length < 5) return [];
      const typical = median(past);
      return row.amount.gte(typical.times(2)) &&
        row.amount.minus(typical).gte(80)
        ? [{ row, typical, past }]
        : [];
    })[0];
  if (unusual) {
    insights.push({
      key: `unusual:${unusual.row.id}`,
      kind: "financial",
      title: "Uma despesa ficou acima do padrão",
      reason: `Uma compra em ${unusual.row.category.label} custou pelo menos o dobro do valor habitual dessa categoria.`,
      comparison: `Mediana de ${unusual.past.length} despesas anteriores da mesma categoria.`,
      reference: unusual.row.day,
      coverage,
      evidence: [
        moneyEvidence("Compra observada", unusual.row.amount.toFixed()),
        moneyEvidence("Mediana anterior", unusual.typical.toFixed()),
      ],
      href: `/app/transacoes/${unusual.row.id}`,
      action: "Conferir lançamento",
    });
  }

  const recurring = recurringMovements(
    rows.filter(({ kind }) => kind === "expense"),
    reference,
  );
  const subscription = recurring.find(({ category }) =>
    /assinatura/i.test(category),
  );
  const regular = subscription ?? recurring[0];
  if (regular) {
    insights.push({
      key: `recurring:${scope}:${regular.movementId}`,
      kind: "financial",
      title: subscription
        ? `Possível assinatura em ${regular.label}`
        : `Cobrança recorrente em ${regular.label}`,
      reason:
        "Três lançamentos da mesma origem e conta apareceram com datas e valores próximos.",
      comparison: `Ocorrências em ${regular.dates.map(dateLabel).join(", ")}.`,
      reference,
      coverage,
      evidence: [moneyEvidence("Valor mensal típico", regular.amount)],
      href: "/app/despesas#recorrentes",
      action: "Conferir recorrências",
    });
  }

  const creditShare = (group: ObservedMovement[]) => {
    const purchases = group.filter(({ amount }) => amount.gt(0));
    const total = movementTotal(purchases);
    const unknown = movementTotal(
      purchases.filter(({ payment }) => payment === "Meio não informado"),
    );
    const unknownShare = ratio(unknown ?? "0", total);
    if (unknownShare === null || new Decimal(unknownShare).gt(10)) return null;
    const credit = movementTotal(
      purchases.filter(
        ({ payment }) =>
          payment === "Cartão de crédito" || payment === "Crédito",
      ),
    );
    return ratio(credit ?? "0", total);
  };
  const currentCredit = creditShare(current);
  const previousCredit = creditShare(previous);
  const creditChange = change(currentCredit, previousCredit).absolute;
  if (
    hasMatchedCoverage &&
    currentCredit !== null &&
    previousCredit !== null &&
    threshold(creditChange, 20)
  ) {
    const rising = new Decimal(creditChange!).gt(0);
    insights.push({
      key: `payment-mix:${scope}`,
      kind: "financial",
      title: rising
        ? "O cartão ganhou participação nos gastos"
        : "O cartão perdeu participação nos gastos",
      reason:
        "A participação do crédito nas compras observadas variou pelo menos 20 pontos percentuais.",
      comparison,
      reference,
      coverage,
      evidence: [
        { label: "Participação atual", value: currentCredit, unit: "percent" },
        {
          label: "Participação anterior",
          value: previousCredit,
          unit: "percent",
        },
      ],
      href: expenseHref,
      action: "Ver meios de pagamento",
    });
  }
  return insights;
}
