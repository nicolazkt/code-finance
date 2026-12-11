import { Decimal } from "decimal.js";
import { observedCatalogSeries } from "./asset-observations.mts";
import {
  knownProviderCategory,
  normalizedEvidence,
} from "./category-catalog.mts";
import {
  change,
  movementTotal,
  observedMovements,
  recurringMovements,
  type ExperienceMovement,
  type ExperienceRange,
  type MovementMetadata,
} from "./experience-analytics.mts";
import {
  financialHealth,
  ratio,
  recentCommitment,
} from "./experience-health.mts";
import {
  flowInsights,
  type IntelligenceInsight,
} from "./experience-intelligence.mts";
import { investmentPortfolio } from "./investments.mts";
import { civilDateLabel } from "./presentation.mts";
import { addDays, isoDay, movementDate } from "./values.mts";

const Total = Decimal.clone({ precision: 48 });
type Money = { toString(): string };
type Checkpoint = {
  step: string;
  scope: string;
  availability: string;
  catalogToken: string | null;
  throughDate: Date | null;
};
type Connection = {
  id: string;
  name: string;
  source: string;
  availability: string;
  lastSuccessfulSyncAt: Date | null;
  institutionUpdatedAt: Date | null;
  consentExpiresAt: Date | null;
  checkpoints: Checkpoint[];
  accounts: {
    id: string;
    type: string;
    availability: string;
    currency: string | null;
    balance: Money | null;
    catalogToken: string | null;
    balanceInvestmentTreatment: string | null;
    snapshots: { observedOn: Date; catalogToken: string | null }[];
  }[];
  investments: {
    balance: Money | null;
    currency: string | null;
    status: string | null;
    type: string;
    availability: string;
    positionDate: Date | null;
    catalogToken: string | null;
  }[];
};

type IntelligenceSource = {
  flow: {
    rows: ExperienceMovement[];
    metadata: ReadonlyMap<string, MovementMetadata>;
  };
  connections: Connection[];
  obligations: {
    id: string;
    title: string;
    dueDate: Date | null;
    currency: string | null;
    availability: string;
    balance: Money | null;
  }[];
  bills: {
    id: string;
    accountId: string;
    dueDate: Date | null;
    currency: string | null;
    totalAmount: Money | null;
    account: { name: string | null };
  }[];
  observations: Parameters<typeof observedCatalogSeries>[0];
  preferences: Parameters<typeof recentCommitment>[0];
  range: ExperienceRange;
  now: Date;
  healthTarget: number;
};

const essentialCategories = new Set([
  "groceries",
  "housing",
  "utilities",
  "health",
  "pharmacy",
  "public-transport",
]);
const essentialLabels = new Set(
  [
    "moradia",
    "habitação",
    "aluguel",
    "saude",
    "saude e bem-estar",
    "supermercado",
    "supermercados",
    "mercado",
    "grocery",
    "groceries",
    "housing",
    "healthcare",
    "farmacia",
    "medicamentos",
    "condominio",
    "energia eletrica",
    "agua e esgoto",
  ].map(normalizedEvidence),
);

export function summarizeIntelligence({
  flow,
  connections,
  obligations,
  bills,
  observations,
  preferences,
  range,
  now,
  healthTarget,
}: IntelligenceSource) {
  const endPrevious = addDays(range.from, -1);
  const lastThreeMonths = new Date(
    Date.UTC(range.from.getUTCFullYear(), range.from.getUTCMonth() - 3, 1),
  );
  const observed = observedMovements(flow.rows, flow.metadata);
  const observedIds = new Set(observed.map(({ id }) => id));
  const firstClosed = isoDay(lastThreeMonths);
  const lastClosed = isoDay(endPrevious);
  const months = new Map<string, ReturnType<typeof observedMovements>>();
  for (const row of observed) {
    if (row.day < firstClosed || row.day > lastClosed) continue;
    const key = row.day.slice(0, 7);
    const rows = months.get(key) ?? [];
    rows.push(row);
    months.set(key, rows);
  }
  const comparable = [...months.values()].filter(
    (group) =>
      group.some(({ kind }) => kind === "income") &&
      group.some(({ kind }) => kind === "expense"),
  );
  const comparedRows = comparable.flat();
  const average = (value: string | null) =>
    value === null || !comparable.length
      ? null
      : new Total(value).div(comparable.length).toFixed();
  const income = average(
    movementTotal(comparedRows.filter(({ kind }) => kind === "income")),
  );
  const expenses = comparedRows.filter(({ kind }) => kind === "expense");
  const expense = average(movementTotal(expenses));
  const essentialTotal = average(
    movementTotal(
      expenses.filter(({ category }) => {
        const known = knownProviderCategory(category.label);
        return (
          essentialLabels.has(normalizedEvidence(category.label)) ||
          (known && essentialCategories.has(known.key))
        );
      }),
    ),
  );
  const essential =
    essentialTotal !== null && new Total(essentialTotal).gt(0)
      ? essentialTotal
      : null;
  const recurring = recurringMovements(expenses, lastClosed);
  const recurringAmount = recurring.length
    ? recurring
        .reduce((sum, row) => sum.plus(row.amount), new Total(0))
        .toFixed()
    : null;

  const imported = connections.filter(
    ({ source }) => source === "PLUGGY" || source === "FIXTURE",
  );
  const currentConnections = imported.filter(
    ({ availability, consentExpiresAt }) =>
      availability === "AVAILABLE" &&
      (!consentExpiresAt || consentExpiresAt >= now),
  );
  const trackedAccounts = currentConnections.flatMap(
    ({ accounts, checkpoints }) => {
      const catalog = checkpoints.find(({ step }) => step === "ACCOUNTS");
      return accounts
        .filter(
          ({ catalogToken }) =>
            !catalog ||
            !catalog.catalogToken ||
            catalogToken === catalog.catalogToken,
        )
        .map((account) => ({
          ...account,
          checkpoint: checkpoints.find(
            ({ step, scope }) =>
              step === "TRANSACTIONS" && scope === account.id,
          ),
        }));
    },
  );
  const coveredThrough = (date: Date) =>
    trackedAccounts.filter(
      ({ checkpoint }) =>
        checkpoint?.availability === "AVAILABLE" &&
        checkpoint.throughDate !== null &&
        checkpoint.throughDate >= date,
    ).length;
  const hasCoverage = (date: Date) =>
    imported.length > 0 &&
    currentConnections.length === imported.length &&
    trackedAccounts.length > 0 &&
    currentConnections.every(({ checkpoints }) =>
      checkpoints.some(
        ({ step, availability, catalogToken }) =>
          step === "ACCOUNTS" &&
          availability === "AVAILABLE" &&
          catalogToken !== null,
      ),
    ) &&
    coveredThrough(date) === trackedAccounts.length;
  const unresolvedIn = (from: Date, to: Date) =>
    flow.rows.filter(
      (row) =>
        row.selected !== false &&
        row.movementDate >= from &&
        row.movementDate <= to &&
        (row.status !== "POSTED" ||
          !row.currency ||
          row.classification === "UNCLASSIFIED" ||
          (row.currency === "BRL" &&
            row.classification === "REVERSAL" &&
            !observedIds.has(row.id))),
    ).length;
  const coverageSufficient =
    hasCoverage(endPrevious) &&
    unresolvedIn(lastThreeMonths, endPrevious) === 0;

  const freshness = addDays(range.to, -7);
  const currentBanks = trackedAccounts.filter(({ type }) => type === "BANK");
  const cashRows = currentBanks.filter(
    ({
      balance,
      currency,
      availability,
      balanceInvestmentTreatment,
      catalogToken,
      snapshots,
    }) =>
      balance !== null &&
      currency === "BRL" &&
      availability === "AVAILABLE" &&
      balanceInvestmentTreatment === "EXCLUDES" &&
      snapshots.some(
        ({ observedOn, catalogToken: token }) =>
          observedOn >= freshness && token === catalogToken,
      ),
  );
  const liquidity = cashRows.length
    ? cashRows
        .reduce(
          (total, { balance }) => total.plus(balance!.toString()),
          new Total(0),
        )
        .toFixed()
    : null;
  const coveredLiquidity =
    cashRows.length > 0 && cashRows.length === currentBanks.length;

  const knownObligations = obligations.filter(
    ({ availability, balance, currency }) =>
      availability === "AVAILABLE" &&
      currency === "BRL" &&
      balance !== null &&
      new Total(balance.toString()).gte(0),
  );
  const obligationAmount = knownObligations.length
    ? knownObligations
        .reduce(
          (total, { balance }) => total.plus(balance!.toString()),
          new Total(0),
        )
        .toFixed()
    : null;
  const confirmation = recentCommitment(preferences, range.to);
  const commitmentAmount = confirmation?.amount ?? obligationAmount;
  const health = financialHealth({
    income,
    expense,
    essential,
    liquidity,
    obligations: commitmentAmount,
    recurring:
      recurringAmount ??
      (coverageSufficient && comparable.length === 3 ? "0" : null),
    comparableMonths: comparable.length,
    coverageSufficient,
    liquiditySufficient: coveredLiquidity,
    obligationsConfirmed: confirmation !== null,
    healthTarget,
  });
  const coverage = `${coveredThrough(range.comparisonTo)} de ${trackedAccounts.length} contas com checkpoint até o fim da comparação. ${unresolvedIn(range.from, range.to)} lançamentos com evidência incompleta no período.`;
  const insights = flowInsights(
    observed,
    range,
    coverage,
    hasCoverage(range.comparisonTo) &&
      unresolvedIn(range.previousFrom, range.comparisonTo) === 0,
  );
  const reference = isoDay(range.to);
  const scope = reference.slice(0, 7);

  for (const bill of bills) {
    if (!bill.dueDate) continue;
    const evidence: IntelligenceInsight["evidence"] = [
      { label: "Vencimento", value: civilDateLabel(bill.dueDate) },
    ];
    if (bill.currency === "BRL" && bill.totalAmount !== null)
      evidence.push({
        label: "Total informado",
        value: bill.totalAmount.toString(),
        unit: "money",
      });
    insights.push({
      key: `bill:${bill.id}:${isoDay(bill.dueDate)}`,
      kind: "financial",
      title: `Há uma fatura a vencer${bill.account.name ? ` em ${bill.account.name}` : ""}`,
      reason:
        "A data de vencimento informada está no calendário dos próximos 14 dias.",
      comparison:
        "Calendário de faturas disponíveis. O total informado pode incluir pagamentos já realizados.",
      reference,
      coverage:
        "Fatura registrada pela instituição. O saldo ainda em aberto não foi confirmado.",
      evidence,
      href: `/app/cartoes/${bill.accountId}/faturas/${bill.id}`,
      action: "Conferir fatura",
    });
  }

  const due = knownObligations.find(
    ({ dueDate }) => dueDate && dueDate <= addDays(range.to, 14),
  );
  if (due?.dueDate && due.balance !== null) {
    insights.push({
      key: `due:${due.id}:${isoDay(due.dueDate)}`,
      kind: "financial",
      title: "Há uma obrigação próxima do vencimento",
      reason:
        "A obrigação registrada tem vencimento dentro dos próximos 14 dias.",
      comparison: "Calendário de obrigações conhecidas nos próximos 14 dias.",
      reference,
      coverage:
        "Saldo registrado em BRL. Outras obrigações podem estar fora da cobertura.",
      evidence: [
        { label: due.title, value: due.balance.toString(), unit: "money" },
        { label: "Vencimento", value: civilDateLabel(due.dueDate) },
      ],
      href: "/app/saude",
      action: "Ver comprometimento observado",
    });
  }

  const commitments = health.metrics.find(
    ({ key }) => key === "obligations",
  )?.value;
  if (
    commitments != null &&
    new Total(commitments).gte(30) &&
    commitmentAmount !== null
  ) {
    insights.push({
      key: `obligations:${scope}`,
      kind: "financial",
      title: "Os vencimentos conhecidos ocupam parte relevante da renda",
      reason:
        "O total de obrigações conhecido para os próximos 30 dias representa ao menos 30% da renda mensal observada.",
      comparison: `Obrigações dos próximos 30 dias sobre a média de ${comparable.length} meses fechados observados.`,
      reference,
      coverage: confirmation
        ? `Estimativa em BRL informada em ${civilDateLabel(confirmation.date)} pelo titular.`
        : `${knownObligations.length} de ${obligations.length} obrigações registradas com valor disponível em BRL.`,
      evidence: [
        { label: "Comprometimento", value: commitments, unit: "percent" },
        {
          label: confirmation
            ? "Estimativa confirmada"
            : "Obrigações conhecidas",
          value: commitmentAmount,
          unit: "money",
        },
      ],
      href: "/app/saude",
      action: "Ver comprometimento observado",
    });
  }

  const bankSeries = coveredLiquidity
    ? observedCatalogSeries(
        observations,
        currentConnections.map(({ id }) => id),
        "ACCOUNTS",
      ).points
    : [];
  const reserveNow = bankSeries.at(-1);
  const reserveBefore =
    reserveNow &&
    bankSeries.findLast(
      ({ day }) => day <= isoDay(addDays(movementDate(reserveNow.day), -28)),
    );
  if (
    reserveNow &&
    reserveBefore &&
    essential !== null &&
    reserveNow.day >= isoDay(freshness)
  ) {
    const newer = ratio(
      Total.max(0, reserveNow.value).toFixed(),
      essential,
      1,
    )!;
    const older = ratio(
      Total.max(0, reserveBefore.value).toFixed(),
      essential,
      1,
    )!;
    const delta = change(newer, older).absolute!;
    if (new Total(delta).abs().gte(0.5))
      insights.push({
        key: `reserve:${scope}`,
        kind: "financial",
        title: new Total(delta).gt(0)
          ? "A cobertura da reserva estimada aumentou"
          : "A cobertura da reserva estimada diminuiu",
        reason:
          "O mesmo conjunto de contas observado passou a cobrir uma quantidade diferente de meses de gasto essencial.",
        comparison: `${civilDateLabel(movementDate(reserveBefore.day))} versus ${civilDateLabel(movementDate(reserveNow.day))}, com a mesma média de gastos essenciais.`,
        reference: reserveNow.day,
        coverage: `${currentBanks.length} contas com liquidez conhecida e duas observações comparáveis.`,
        evidence: [
          { label: "Cobertura anterior", value: older, unit: "months" },
          { label: "Cobertura mais recente", value: newer, unit: "months" },
        ],
        href: "/app/saude",
        action: "Ver reserva estimada",
      });
  }

  const positions = currentConnections.flatMap((connection) => {
    const catalog =
      connection.checkpoints.find(({ step }) => step === "INVESTMENTS") ?? null;
    return connection.investments.flatMap((position) =>
      position.positionDate &&
      position.positionDate <= range.to &&
      position.positionDate >= freshness &&
      catalog?.availability === "AVAILABLE" &&
      catalog.catalogToken === position.catalogToken
        ? [{ ...position, institution: connection.name, catalog }]
        : [],
    );
  });
  const portfolio = investmentPortfolio(positions);
  const concentration = portfolio.byClass[0];
  const share = concentration
    ? ratio(concentration.total, portfolio.total)
    : null;
  if (
    portfolio.included >= 2 &&
    concentration &&
    share !== null &&
    new Total(share).gte(65)
  ) {
    insights.push({
      key: `concentration:${scope}:${concentration.name}`,
      kind: "financial",
      title: `A carteira observada está concentrada em ${concentration.name}`,
      reason:
        "Uma classe reúne pelo menos 65% do saldo das posições conhecidas em BRL.",
      comparison:
        "Saldo da classe sobre o total de posições recentes do catálogo atual.",
      reference,
      coverage: `${portfolio.included} posições incluídas de ${connections.reduce((sum, connection) => sum + connection.investments.length, 0)} registradas.`,
      evidence: [
        { label: "Participação da classe", value: share, unit: "percent" },
        {
          label: "Saldo observado da classe",
          value: concentration.total,
          unit: "money",
        },
      ],
      href: "/app/investimentos",
      action: "Ver distribuição da carteira",
    });
  }

  for (const connection of imported) {
    const sourceDate =
      connection.institutionUpdatedAt ?? connection.lastSuccessfulSyncAt;
    const day = sourceDate && isoDay(sourceDate);
    if (
      currentConnections.includes(connection) &&
      day &&
      day >= isoDay(freshness)
    )
      continue;
    const name = connection.name;
    insights.push({
      key: `stale:${connection.id}:${day ?? "unknown"}:${connection.availability}`,
      kind: "quality",
      title: `Os dados de ${name} precisam de atualização`,
      reason: currentConnections.includes(connection)
        ? "A fonte está sem informação recente de atualização."
        : "A disponibilidade da fonte ou a validade do consentimento requer conferência.",
      comparison: "Referência de atualização dos últimos sete dias.",
      reference,
      coverage:
        "Aviso sobre a conexão. Os últimos dados válidos podem continuar visíveis.",
      evidence: [
        {
          label: "Última atualização conhecida",
          value: day ? civilDateLabel(movementDate(day)) : "Indisponível",
        },
      ],
      href: "/app/contas",
      action: "Conferir conexão",
    });
  }

  return {
    health,
    insights,
    reference,
    history: {
      from: firstClosed,
      through: lastClosed,
      income,
      expense,
      essential,
      liquidity,
      obligations: obligationAmount,
      confirmation,
      recurring:
        recurringAmount ??
        (coverageSufficient && comparable.length === 3 ? "0" : null),
      observedAccounts: currentBanks.length,
      coveredAccounts: cashRows.length,
    },
  };
}
