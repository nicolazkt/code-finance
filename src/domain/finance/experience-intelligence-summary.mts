import { Decimal } from "decimal.js";
import { observedCatalogSeries } from "./asset-observations.mts";
import {
  knownProviderCategory,
  normalizedEvidence,
} from "./category-catalog.mts";
import {
  change,
  median,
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
  storedCommitment,
  type ClarificationSummary,
  type ExpenseEstimate,
  type ObligationsForecast,
  type ObligationsForecastItem,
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
    amountWithdrawal?: Money | null;
    currency: string | null;
    status: string | null;
    type: string;
    subtype?: string | null;
    availability: string;
    positionDate: Date | null;
    dueDate?: Date | null;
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
    principal?: Money | null;
  }[];
  bills: {
    id: string;
    accountId: string;
    dueDate: Date | null;
    currency: string | null;
    totalAmount: Money | null;
    account: { name: string | null };
    payments?: { amount: Money | null; currency: string | null }[];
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
  const lastSixMonths = new Date(
    Date.UTC(range.from.getUTCFullYear(), range.from.getUTCMonth() - 6, 1),
  );
  const observed = observedMovements(flow.rows, flow.metadata);
  const observedIds = new Set(observed.map(({ id }) => id));
  const firstClosed = isoDay(lastThreeMonths);
  const firstClosedSix = isoDay(lastSixMonths);
  const lastClosed = isoDay(endPrevious);
  const months = new Map<string, ReturnType<typeof observedMovements>>();
  const monthsSix = new Map<string, ReturnType<typeof observedMovements>>();
  for (const row of observed) {
    if (row.day > lastClosed) continue;
    const key = row.day.slice(0, 7);
    if (row.day >= firstClosedSix) {
      const rows6 = monthsSix.get(key) ?? [];
      rows6.push(row);
      monthsSix.set(key, rows6);
    }
    if (row.day >= firstClosed) {
      const rows = months.get(key) ?? [];
      rows.push(row);
      months.set(key, rows);
    }
  }
  const comparable = [...months.values()].filter(
    (group) =>
      group.some(({ kind }) => kind === "income") &&
      group.some(({ kind }) => kind === "expense"),
  );
  const comparableSix = [...monthsSix.values()].filter(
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
  const expenseAvg = average(movementTotal(expenses));

  // Monthly average vs median over 3–6 comparable closed months to prevent
  // extraordinary one-off expenses from distorting the monthly baseline.
  const estimationWindow =
    comparableSix.length >= 4 ? comparableSix : comparable;
  const monthlyNetExpenseDecimals = estimationWindow
    .map((group) =>
      movementTotal(group.filter(({ kind }) => kind === "expense")),
    )
    .filter((v): v is string => v !== null)
    .map((v) => new Total(v));
  const netExpenseMedian = monthlyNetExpenseDecimals.length
    ? median(monthlyNetExpenseDecimals).toFixed()
    : null;
  const netExpenseAverage = monthlyNetExpenseDecimals.length
    ? monthlyNetExpenseDecimals
        .reduce((sum, val) => sum.plus(val), new Total(0))
        .div(monthlyNetExpenseDecimals.length)
        .toFixed()
    : null;
  const useMedian =
    monthlyNetExpenseDecimals.length >= 3 &&
    netExpenseMedian !== null &&
    netExpenseAverage !== null &&
    new Total(netExpenseMedian).gt(0) &&
    new Total(netExpenseAverage)
      .minus(netExpenseMedian)
      .abs()
      .div(netExpenseMedian)
      .gt(0.25);
  const expense = useMedian
    ? netExpenseMedian
    : (expenseAvg ?? netExpenseAverage);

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
  const recurring = recurringMovements(
    observed.filter(
      ({ kind, day }) =>
        kind === "expense" && day >= firstClosedSix && day <= lastClosed,
    ),
    lastClosed,
  );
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

  // Monetary & count coverage strictly over ECONOMIC + AMBIGUOUS cash flow.
  // Non-economic movements (internal transfers, bill payments, investment
  // applications/redemptions, adjustments) are excluded from both numerator and
  // denominator so large capital movements never inflate coverage artificially.
  const nonEconomicClasses = new Set([
    "INTERNAL_TRANSFER",
    "BILL_PAYMENT",
    "INVESTMENT_APPLICATION",
    "INVESTMENT_REDEMPTION",
    "ADJUSTMENT",
  ]);
  const windowRows = flow.rows.filter(
    (row) =>
      row.selected !== false &&
      row.status === "POSTED" &&
      row.currency === "BRL" &&
      row.movementDate >= lastThreeMonths &&
      row.movementDate <= endPrevious &&
      !row.transfer &&
      !nonEconomicClasses.has(row.classification),
  );
  let totalVolume = new Total(0);
  let classifiedVolume = new Total(0);
  let classifiedCount = 0;
  let unresolvedOutflowsCount = 0;
  let unresolvedOutflowsTotal = new Total(0);
  let unresolvedInflowsCount = 0;
  let unresolvedInflowsTotal = new Total(0);
  let unlinkedRefundsCount = 0;
  let unlinkedRefundsTotal = new Total(0);
  let provisionalExpenseCount = 0;
  let provisionalExpenseTotal = new Total(0);

  for (const row of windowRows) {
    const absAmt = new Total(row.amount.toString()).abs();
    totalVolume = totalVolume.plus(absAmt);
    const isUnresolvedReversal =
      row.classification === "REVERSAL" && !observedIds.has(row.id);
    if (row.classification === "UNCLASSIFIED") {
      const isOutflow =
        (row.accountType === "BANK" &&
          new Total(row.amount.toString()).lt(0)) ||
        (row.accountType === "CREDIT" &&
          new Total(row.amount.toString()).gt(0));
      if (isOutflow) {
        unresolvedOutflowsCount += 1;
        unresolvedOutflowsTotal = unresolvedOutflowsTotal.plus(absAmt);
      } else {
        unresolvedInflowsCount += 1;
        unresolvedInflowsTotal = unresolvedInflowsTotal.plus(absAmt);
      }
    } else if (isUnresolvedReversal) {
      unlinkedRefundsCount += 1;
      unlinkedRefundsTotal = unlinkedRefundsTotal.plus(absAmt);
    } else {
      classifiedVolume = classifiedVolume.plus(absAmt);
      classifiedCount += 1;
      if (
        row.classification === "EXPENSE" &&
        (row.categoryReason === "PROVISIONAL_PIX" ||
          row.categoryReason === "PROVISIONAL_GENERIC")
      ) {
        provisionalExpenseCount += 1;
        provisionalExpenseTotal = provisionalExpenseTotal.plus(absAmt);
      }
    }
  }

  const monetaryCoveragePercent = totalVolume.gt(0)
    ? classifiedVolume.div(totalVolume).times(100).toNumber()
    : 0;
  const classifiedCountPercent = windowRows.length
    ? (classifiedCount / windowRows.length) * 100
    : 0;

  const clarification: ClarificationSummary = {
    unresolvedOutflowsCount,
    unresolvedOutflowsTotal: unresolvedOutflowsTotal.toFixed(),
    unresolvedInflowsCount,
    unresolvedInflowsTotal: unresolvedInflowsTotal.toFixed(),
    unlinkedRefundsCount,
    unlinkedRefundsTotal: unlinkedRefundsTotal.toFixed(),
    provisionalExpenseCount,
    provisionalExpenseTotal: provisionalExpenseTotal.toFixed(),
  };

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
  const bankLiquidityTotal = cashRows.length
    ? cashRows.reduce(
        (total, { balance }) => total.plus(balance!.toString()),
        new Total(0),
      )
    : null;

  // Differentiate IMMEDIATE liquidity (recent non-overlapping bank balances)
  // from POTENTIALLY REDEEMABLE investments (fresh positionDate, active,
  // amountWithdrawal > 0, no overlap with bank accounts, no future maturity/lock-up)
  // and LOCKED investments (future dueDate).
  // Pluggy's amountWithdrawal alone does NOT prove immediate D+0 liquidity.
  const excludedBankConnections = new Set(
    currentConnections
      .filter((conn) => {
        const banks = conn.accounts.filter((a) => a.type === "BANK");
        return (
          banks.length === 0 ||
          banks.every((b) => b.balanceInvestmentTreatment === "EXCLUDES")
        );
      })
      .map((conn) => conn.id),
  );
  let redeemableInvTotal = new Total(0);
  let hasRedeemableInv = false;
  let lockedInvTotal = new Total(0);
  let hasLockedInv = false;
  for (const conn of currentConnections) {
    if (!excludedBankConnections.has(conn.id)) continue;
    const invCatalog = conn.checkpoints.find(
      ({ step }) => step === "INVESTMENTS",
    );
    for (const inv of conn.investments) {
      const isFresh =
        inv.positionDate !== null &&
        inv.positionDate >= freshness &&
        inv.positionDate <= range.to;
      if (
        inv.availability === "AVAILABLE" &&
        inv.currency === "BRL" &&
        inv.status !== "PENDING" &&
        inv.status !== "TOTAL_WITHDRAWAL" &&
        inv.amountWithdrawal != null &&
        isFresh &&
        (!invCatalog?.catalogToken ||
          inv.catalogToken === invCatalog.catalogToken)
      ) {
        const wd = new Total(inv.amountWithdrawal.toString());
        if (wd.gt(0)) {
          const hasFutureMaturity =
            inv.dueDate != null && inv.dueDate > range.to;
          if (hasFutureMaturity) {
            lockedInvTotal = lockedInvTotal.plus(wd);
            hasLockedInv = true;
          } else {
            redeemableInvTotal = redeemableInvTotal.plus(wd);
            hasRedeemableInv = true;
          }
        }
      }
    }
  }
  const immediateLiquidity = bankLiquidityTotal?.toFixed() ?? null;
  const potentiallyRedeemableLiquidity = hasRedeemableInv
    ? redeemableInvTotal.toFixed()
    : null;
  const lockedInvestmentsTotal = hasLockedInv ? lockedInvTotal.toFixed() : null;
  // Immediate liquidity ONLY feeds the reserve & liquidity health score.
  const liquidity = immediateLiquidity;
  const coveredLiquidity =
    cashRows.length > 0 && cashRows.length === currentBanks.length;

  // Automatic 30-day obligations forecast (no weekly manual lockout, no double
  // counting, never assuming absence of records equals proven zero, and never
  // confusing total loan balance with a 30-day installment).
  const isMultiInstallmentLoanBalance = (item: {
    title: string;
    principal?: Money | null;
  }) => {
    const normTitle = normalizedEvidence(item.title) ?? "";
    return (
      item.principal != null &&
      /\b(?:emprestimo|financiamento|consignado|credito pessoal|hipoteca)\b/.test(
        normTitle,
      ) &&
      !/\bparcela\b/.test(normTitle)
    );
  };

  const availableObligations = obligations.filter(
    ({ availability, balance, currency }) =>
      availability === "AVAILABLE" &&
      currency === "BRL" &&
      balance !== null &&
      new Total(balance.toString()).gte(0),
  );
  const knownObligations = availableObligations.filter(
    (item) => !isMultiInstallmentLoanBalance(item),
  );
  const unconfirmedLoanBalances = availableObligations.filter((item) =>
    isMultiInstallmentLoanBalance(item),
  );
  const obligationAmount = knownObligations.length
    ? knownObligations
        .reduce(
          (total, { balance }) => total.plus(balance!.toString()),
          new Total(0),
        )
        .toFixed()
    : null;

  const forecastItems: ObligationsForecastItem[] = [];
  let confirmedTotalDec = new Total(0);
  let estimatedTotalDec = new Total(0);
  let projectedTotalDec = new Total(0);
  let unconfirmedBillsTotalDec = new Total(0);
  let unconfirmedBillsCount = 0;
  let unconfirmedLiabilitiesTotalDec = new Total(0);
  const unconfirmedLiabilitiesCount = unconfirmedLoanBalances.length;

  for (const item of unconfirmedLoanBalances) {
    unconfirmedLiabilitiesTotalDec = unconfirmedLiabilitiesTotalDec.plus(
      item.balance!.toString(),
    );
  }

  for (const item of knownObligations) {
    const val = new Total(item.balance!.toString());
    confirmedTotalDec = confirmedTotalDec.plus(val);
    forecastItems.push({
      kind: "confirmed",
      label: item.title,
      amount: val.toFixed(),
      origin: "Obrigação registrada",
      confidence: "alta",
    });
  }

  // Credit card bills in next 30 days:
  // If payments exist on the bill, compute unpaid remainder; otherwise list
  // transparently as unconfirmed bill total (NEVER assuming original total is unpaid debt).
  const cardAccountsWithUpcomingBill = new Set<string>();
  for (const bill of bills) {
    if (!bill.dueDate || bill.currency !== "BRL" || bill.totalAmount === null)
      continue;
    const totalBill = new Total(bill.totalAmount.toString());
    if (totalBill.lte(0)) continue;
    cardAccountsWithUpcomingBill.add(bill.accountId);
    const paidSum = (bill.payments ?? [])
      .filter((p) => p.currency === "BRL" && p.amount !== null)
      .reduce(
        (sum, p) => sum.plus(new Total(p.amount!.toString()).abs()),
        new Total(0),
      );
    if ((bill.payments ?? []).length > 0) {
      const remaining = Total.max(0, totalBill.minus(paidSum));
      if (remaining.gt(0)) {
        estimatedTotalDec = estimatedTotalDec.plus(remaining);
        forecastItems.push({
          kind: "estimated",
          label: `Saldo remanescente · ${bill.account.name ?? "Cartão"}`,
          amount: remaining.toFixed(),
          origin: "Fatura com pagamentos parciais registrados",
          confidence: "moderada",
        });
      }
    } else {
      unconfirmedBillsTotalDec = unconfirmedBillsTotalDec.plus(totalBill);
      unconfirmedBillsCount += 1;
    }
  }

  // Recurring fixed bills/subscriptions projected for the next 30 days.
  // Exclude card-based recurrences on cards that already have an upcoming bill
  // to avoid double-counting.
  const bankAccountIds = new Set(currentBanks.map((a) => a.id));
  for (const rec of recurring) {
    const isOnCountedCard =
      !bankAccountIds.has(rec.accountId) &&
      cardAccountsWithUpcomingBill.has(rec.accountId);
    if (isOnCountedCard) continue;
    const val = new Total(rec.amount);
    projectedTotalDec = projectedTotalDec.plus(val);
    forecastItems.push({
      kind: "projected",
      label: rec.label,
      amount: val.toFixed(),
      origin: bankAccountIds.has(rec.accountId)
        ? "Despesa recorrente em conta"
        : "Assinatura ou cobrança recorrente",
      confidence: "estimada",
    });
  }

  const confirmation = recentCommitment(preferences, range.to, 30);
  const manualStored = storedCommitment(preferences, range.to);
  const automaticObligationsDec = confirmedTotalDec
    .plus(estimatedTotalDec)
    .plus(projectedTotalDec);
  // Absence of recorded obligations MUST NOT be treated as proven zero.
  // Only positive observed evidence (forecastItems.length > 0) or an explicit
  // manual confirmation yields an obligations value.
  const hasAutomaticObligations = forecastItems.length > 0;
  const automaticObligationsAmount = hasAutomaticObligations
    ? automaticObligationsDec.toFixed()
    : null;

  const commitmentAmount =
    confirmation?.amount ?? automaticObligationsAmount ?? obligationAmount;

  const obligationsForecast: ObligationsForecast = {
    total: commitmentAmount,
    confirmedTotal: confirmedTotalDec.toFixed(),
    estimatedTotal: estimatedTotalDec.toFixed(),
    projectedTotal: projectedTotalDec.toFixed(),
    unconfirmedBillsTotal: unconfirmedBillsTotalDec.toFixed(),
    unconfirmedBillsCount,
    unconfirmedLiabilitiesTotal: unconfirmedLiabilitiesTotalDec.toFixed(),
    unconfirmedLiabilitiesCount,
    manualOverride: manualStored,
    items: forecastItems,
  };

  const variableMonthly =
    expense !== null
      ? Total.max(0, new Total(expense).minus(recurringAmount ?? 0)).toFixed()
      : null;
  const estimatedSavingsMonthly =
    income !== null && expense !== null
      ? new Total(income).minus(expense).toFixed()
      : null;
  const reserveMonths = ratio(
    immediateLiquidity === null
      ? null
      : Total.max(immediateLiquidity, 0).toFixed(),
    essential,
    1,
  );
  const combinedLiquidityWithRedeemable =
    bankLiquidityTotal !== null && hasRedeemableInv
      ? bankLiquidityTotal.plus(redeemableInvTotal).toFixed()
      : null;
  const reserveMonthsWithRedeemable = ratio(
    combinedLiquidityWithRedeemable === null
      ? null
      : Total.max(combinedLiquidityWithRedeemable, 0).toFixed(),
    essential,
    1,
  );

  const expenseEstimate: ExpenseEstimate = {
    monthsUsed: estimationWindow.length,
    windowMonths: comparableSix.length >= 4 ? 6 : 3,
    method: useMedian ? "median" : "average",
    methodReason: useMedian
      ? "Mediana adotada por haver variação acima de 25% entre meses, evitando distorção por gastos extraordinários."
      : `Média mensal sobre ${estimationWindow.length} ${estimationWindow.length === 1 ? "mês fechado comparável" : "meses fechados comparáveis"}.`,
    netExpenseAverage,
    netExpenseMedian,
    netExpenseReference: expense,
    essentialMonthly: essential,
    recurringMonthly: recurringAmount,
    variableMonthly,
    estimatedSavingsMonthly,
    immediateLiquidity,
    potentiallyRedeemableLiquidity,
    lockedInvestmentsTotal,
    reserveLiquidityTotal: immediateLiquidity,
    provenInvestmentLiquidity: potentiallyRedeemableLiquidity,
    reserveMonths,
    reserveMonthsWithRedeemable,
  };

  const unresolvedOutflowsMonthly = comparable.length
    ? unresolvedOutflowsTotal.div(comparable.length).toFixed()
    : null;
  const unresolvedInflowsMonthly = comparable.length
    ? unresolvedInflowsTotal.div(comparable.length).toFixed()
    : null;
  const provisionalExpenseMonthly = comparable.length
    ? provisionalExpenseTotal.div(comparable.length).toFixed()
    : null;

  const health = financialHealth({
    income,
    expense,
    essential,
    liquidity,
    obligations: commitmentAmount,
    recurring: recurringAmount ?? (coverageSufficient ? "0" : null),
    comparableMonths: comparable.length,
    coverageSufficient,
    liquiditySufficient: coveredLiquidity,
    obligationsConfirmed: confirmation !== null,
    obligationsAutomatic: hasAutomaticObligations,
    monetaryCoveragePercent,
    classifiedCountPercent,
    unresolvedOutflowsMonthly,
    unresolvedInflowsMonthly,
    provisionalExpenseMonthly,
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
    if (!bill.dueDate || bill.dueDate > addDays(range.to, 14)) continue;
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
    expenseEstimate,
    obligationsForecast,
    clarification,
    history: {
      from: firstClosed,
      through: lastClosed,
      income,
      expense,
      essential,
      liquidity,
      obligations: obligationAmount,
      confirmation,
      recurring: recurringAmount ?? (coverageSufficient ? "0" : null),
      observedAccounts: currentBanks.length,
      coveredAccounts: cashRows.length,
    },
  };
}
