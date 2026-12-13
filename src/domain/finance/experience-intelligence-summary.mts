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
  type MonthlyComparisonPoint,
  type ObligationsForecast,
  type ObligationsForecastItem,
  type SpendingForecast30Days,
  type VariableCategoryProjection,
} from "./experience-health.mts";
import {
  flowInsights,
  type IntelligenceInsight,
} from "./experience-intelligence.mts";
import { investmentPortfolio } from "./investments.mts";
import { civilDateLabel } from "./presentation.mts";
import type { SubscriptionsAnalysis } from "./subscriptions.mts";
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
    id?: string;
    name?: string | null;
    balance: Money | null;
    amountWithdrawal?: Money | null;
    currency: string | null;
    status: string | null;
    type: string;
    subtype?: string | null;
    availability: string;
    positionDate: Date | null;
    dueDate?: Date | null;
    liquidityCondition?: string | null;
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
    account: { name: string | null; displayName?: string | null };
    payments?: { amount: Money | null; currency: string | null }[];
  }[];
  observations: Parameters<typeof observedCatalogSeries>[0];
  preferences: Parameters<typeof recentCommitment>[0];
  subscriptions?: SubscriptionsAnalysis | null;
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
  subscriptions = null,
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
  const comparableThreeEntries = [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(
      ([, group]) =>
        group.some(({ kind }) => kind === "income") &&
        group.some(({ kind }) => kind === "expense"),
    );
  const comparableSixEntries = [...monthsSix.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(
      ([, group]) =>
        group.some(({ kind }) => kind === "income") &&
        group.some(({ kind }) => kind === "expense"),
    );

  // Use ONE coherent closed-month window across ALL monthly indicators
  // (income, observed expense, median, essential, savings, and health)
  // so 3-month and 6-month statistics are never silently mixed.
  const useSixMonthWindow = comparableSixEntries.length >= 4;
  const activeWindowEntries = useSixMonthWindow
    ? comparableSixEntries
    : comparableThreeEntries;
  const activeWindowStartDate = useSixMonthWindow
    ? lastSixMonths
    : lastThreeMonths;
  const activeWindowStartIso = useSixMonthWindow ? firstClosedSix : firstClosed;
  const comparable = activeWindowEntries.map(([, group]) => group);
  const comparedRows = comparable.flat();
  const average = (value: string | null) =>
    value === null || !comparable.length
      ? null
      : new Total(value).div(comparable.length).toFixed();

  const income = average(
    movementTotal(comparedRows.filter(({ kind }) => kind === "income")),
  );
  const expenses = comparedRows.filter(({ kind }) => kind === "expense");

  const monthlyHistory: MonthlyComparisonPoint[] = activeWindowEntries.map(
    ([month, group]) => {
      const inc =
        movementTotal(group.filter(({ kind }) => kind === "income")) ?? "0";
      const exp =
        movementTotal(group.filter(({ kind }) => kind === "expense")) ?? "0";
      return {
        month,
        income: inc,
        expense: exp,
        savings: new Total(inc).minus(exp).toFixed(),
      };
    },
  );

  const monthlyNetExpenseDecimals = monthlyHistory.map(
    (point) => new Total(point.expense),
  );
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
  // Observed average is kept separate from habitual baseline so median never
  // hides real spending or artificially inflates savings capacity.
  const habitualExpense = useMedian ? netExpenseMedian : netExpenseAverage;

  // Cycle-aware card coverage audit: credit-card bill payments in month M
  // typically settle purchases from billing cycle M-1 -> M. To avoid false
  // positives from closing/due-date boundaries, align window bill payments
  // against cumulative card expenses across the window plus the immediately
  // preceding cycle month, and never present an unverified difference as proven
  // additional spending.
  const activeMonthKeys = new Set(activeWindowEntries.map(([m]) => m));
  const sortedActiveMonths = [...activeMonthKeys].sort();
  const priorCycleMonthKey = sortedActiveMonths.length
    ? (() => {
        const [y, m] = sortedActiveMonths[0].split("-").map(Number);
        const prev = new Date(Date.UTC(y, m - 2, 1));
        return isoDay(prev).slice(0, 7);
      })()
    : null;
  const cardCycleMonths = new Set(activeMonthKeys);
  if (priorCycleMonthKey) cardCycleMonths.add(priorCycleMonthKey);

  let totalWindowBillPay = new Total(0);
  let totalWindowCardExp = new Total(0);
  let totalCycleAlignedCardExp = new Total(0);
  const billPayByMonth = new Map<string, Decimal>();
  const cardExpByMonth = new Map<string, Decimal>();
  for (const row of flow.rows) {
    if (
      row.selected === false ||
      row.status !== "POSTED" ||
      row.currency !== "BRL"
    )
      continue;
    const ym = isoDay(row.movementDate).slice(0, 7);
    const absAmt = new Total(row.amount.toString()).abs();
    if (
      row.accountType === "CREDIT" &&
      row.classification === "EXPENSE" &&
      cardCycleMonths.has(ym)
    ) {
      totalCycleAlignedCardExp = totalCycleAlignedCardExp.plus(absAmt);
      if (activeMonthKeys.has(ym)) {
        totalWindowCardExp = totalWindowCardExp.plus(absAmt);
        cardExpByMonth.set(
          ym,
          (cardExpByMonth.get(ym) ?? new Total(0)).plus(absAmt),
        );
      }
    } else if (
      row.accountType === "BANK" &&
      row.classification === "BILL_PAYMENT" &&
      activeMonthKeys.has(ym)
    ) {
      totalWindowBillPay = totalWindowBillPay.plus(absAmt);
      billPayByMonth.set(
        ym,
        (billPayByMonth.get(ym) ?? new Total(0)).plus(absAmt),
      );
    }
  }
  const hasAnyCardTransactionsInCycle = totalCycleAlignedCardExp.gt(0);
  // Compare total bill payments against cycle-aligned card spending (or
  // strictly same-window card spending when no prior cycle history exists).
  const cycleBaselineCardExp =
    priorCycleMonthKey && hasAnyCardTransactionsInCycle
      ? Total.max(totalWindowCardExp, totalCycleAlignedCardExp)
      : totalWindowCardExp;
  const rawWindowCardGap = totalWindowBillPay.minus(cycleBaselineCardExp);
  const monthlyCardGap =
    activeMonthKeys.size > 0 && rawWindowCardGap.gt(0)
      ? rawWindowCardGap.div(activeMonthKeys.size)
      : new Total(0);
  const hasMaterialCardGap =
    totalWindowBillPay.gt(cycleBaselineCardExp.times(1.15)) &&
    monthlyCardGap.gte(50);
  const cardCoverageGapMonthly = hasMaterialCardGap
    ? monthlyCardGap.toFixed()
    : null;
  const cardCoverageGapKind: "untracked-cards" | "possible-cycle-gap" | null =
    !hasMaterialCardGap
      ? null
      : !hasAnyCardTransactionsInCycle
        ? "untracked-cards"
        : "possible-cycle-gap";
  const cardCoverageGapNote =
    cardCoverageGapKind === "untracked-cards"
      ? "Há pagamentos de fatura registrados em conta bancária sem compras de cartão importadas nesta janela."
      : cardCoverageGapKind === "possible-cycle-gap"
        ? "Possível lacuna de cobertura de cartões: pagamentos de fatura superam as compras de cartão importadas no ciclo. Parte da diferença pode refletir datas de fechamento e vencimento; não representa despesa adicional comprovada."
        : null;
  const complementaryExpenseEstimate =
    netExpenseAverage !== null && cardCoverageGapMonthly !== null
      ? new Total(netExpenseAverage).plus(cardCoverageGapMonthly).toFixed()
      : null;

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
  const essentialSharePercent =
    essential !== null &&
    netExpenseAverage !== null &&
    new Total(netExpenseAverage).gt(0)
      ? Math.round(
          new Total(essential).div(netExpenseAverage).times(100).toNumber(),
        )
      : null;

  const recurring = subscriptions
    ? []
    : recurringMovements(
        observed.filter(
          ({ kind, day }) =>
            kind === "expense" && day >= firstClosedSix && day <= lastClosed,
        ),
        lastClosed,
      );
  // Monthlyized recurring equivalent respects user overrides (cadence, ended, ignored)
  // and keeps annualized cost strictly separate from 30-day cash disbursements!
  const recurringAmount = subscriptions
    ? new Total(subscriptions.totalRecurringMonthlyEquivalent).gt(0)
      ? subscriptions.totalRecurringMonthlyEquivalent
      : null
    : recurring.length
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
      row.movementDate >= activeWindowStartDate &&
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
    unresolvedIn(activeWindowStartDate, endPrevious) === 0;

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

  // Differentiate explicit liquidity tiers and NEVER replace an explicit
  // amountWithdrawal === 0 with the total investment balance:
  //  1. immediateLiquidity = recent non-overlapping BRL bank balances + owner-confirmed IMMEDIATE investments
  //     (using amountWithdrawal when provided and > 0, or balance only when amountWithdrawal is absent)
  //  2. potentiallyRedeemableLiquidity = fresh non-overlapping BRL investments with
  //     (owner-confirmed REDEEMABLE OR unconfirmed with amountWithdrawal > 0), capped at amountWithdrawal when present
  //  3. zeroWithdrawalInvestmentsTotal = active non-overlapping BRL positions where provider explicitly reports amountWithdrawal === 0
  //  4. unknownLiquidityTotal = active non-overlapping BRL investments without confirmation or amountWithdrawal (plus non-withdrawable remainder)
  //  5. lockedInvestmentsTotal = owner-confirmed LOCKED or PENDING investments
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
  let confirmedImmediateInvTotal = new Total(0);
  let hasConfirmedImmediateInv = false;
  let redeemableInvTotal = new Total(0);
  let hasRedeemableInv = false;
  let zeroWithdrawalInvTotal = new Total(0);
  let hasZeroWithdrawalInv = false;
  let unknownLiqTotal = new Total(0);
  let hasUnknownLiq = false;
  let lockedInvTotal = new Total(0);
  let hasLockedInv = false;

  for (const conn of currentConnections) {
    if (!excludedBankConnections.has(conn.id)) continue;
    const invCatalog = conn.checkpoints.find(
      ({ step }) => step === "INVESTMENTS",
    );
    for (const inv of conn.investments) {
      if (
        inv.availability !== "AVAILABLE" ||
        inv.currency !== "BRL" ||
        inv.status === "TOTAL_WITHDRAWAL" ||
        (invCatalog?.catalogToken &&
          inv.catalogToken !== invCatalog.catalogToken)
      ) {
        continue;
      }
      const isFresh =
        inv.positionDate !== null &&
        inv.positionDate >= freshness &&
        inv.positionDate <= range.to;
      const wdVal =
        inv.amountWithdrawal != null
          ? new Total(inv.amountWithdrawal.toString())
          : null;
      const balVal =
        inv.balance != null ? new Total(inv.balance.toString()) : null;
      const hasPositiveBalance = balVal !== null && balVal.gt(0);
      const hasPositiveWithdrawal = wdVal !== null && wdVal.gt(0);
      const hasExplicitZeroWithdrawal = wdVal !== null && wdVal.lte(0);

      if (!hasPositiveBalance && !hasPositiveWithdrawal) continue;

      if (inv.liquidityCondition === "LOCKED" || inv.status === "PENDING") {
        lockedInvTotal = lockedInvTotal.plus(
          hasPositiveBalance ? balVal : wdVal!,
        );
        hasLockedInv = true;
      } else if (hasExplicitZeroWithdrawal) {
        // Explicit amountWithdrawal === 0 from the institution MUST NOT be
        // silently substituted by total balance, even if contractual liquidity
        // was marked IMMEDIATE or REDEEMABLE.
        if (hasPositiveBalance) {
          zeroWithdrawalInvTotal = zeroWithdrawalInvTotal.plus(balVal);
          hasZeroWithdrawalInv = true;
        }
      } else if (inv.liquidityCondition === "IMMEDIATE" && isFresh) {
        const availableNow = hasPositiveWithdrawal ? wdVal : balVal!;
        confirmedImmediateInvTotal =
          confirmedImmediateInvTotal.plus(availableNow);
        hasConfirmedImmediateInv = true;
        if (hasPositiveWithdrawal && hasPositiveBalance && balVal.gt(wdVal)) {
          unknownLiqTotal = unknownLiqTotal.plus(balVal.minus(wdVal));
          hasUnknownLiq = true;
        }
      } else if (
        inv.liquidityCondition === "REDEEMABLE" ||
        (isFresh && hasPositiveWithdrawal)
      ) {
        const redeemableNow = hasPositiveWithdrawal ? wdVal : balVal!;
        redeemableInvTotal = redeemableInvTotal.plus(redeemableNow);
        hasRedeemableInv = true;
        if (hasPositiveWithdrawal && hasPositiveBalance && balVal.gt(wdVal)) {
          unknownLiqTotal = unknownLiqTotal.plus(balVal.minus(wdVal));
          hasUnknownLiq = true;
        }
      } else if (hasPositiveBalance) {
        unknownLiqTotal = unknownLiqTotal.plus(balVal);
        hasUnknownLiq = true;
      }
    }
  }

  const confirmedInvestmentLiquidity = hasConfirmedImmediateInv
    ? confirmedImmediateInvTotal.toFixed()
    : null;
  const immediateLiquidityDec =
    bankLiquidityTotal !== null
      ? bankLiquidityTotal.plus(
          hasConfirmedImmediateInv ? confirmedImmediateInvTotal : 0,
        )
      : hasConfirmedImmediateInv
        ? confirmedImmediateInvTotal
        : null;
  const immediateLiquidity = immediateLiquidityDec?.toFixed() ?? null;
  const potentiallyRedeemableLiquidity = hasRedeemableInv
    ? redeemableInvTotal.toFixed()
    : null;
  const zeroWithdrawalInvestmentsTotal = hasZeroWithdrawalInv
    ? zeroWithdrawalInvTotal.toFixed()
    : null;
  const unknownLiquidityTotal = hasUnknownLiq
    ? unknownLiqTotal.toFixed()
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
          label: `Saldo remanescente · ${bill.account.displayName ?? bill.account.name ?? "Cartão"}`,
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

  // Recurring fixed bills/subscriptions projected for actual disbursement in the next 30 days.
  // When SubscriptionsAnalysis is provided, uses actual upcoming charges (honoring user
  // overrides of cadence, ignored, ended_by_user, and real disbursement amounts rather than
  // monthlyized annual averages) and skips credit cards that already have a counted upcoming bill.
  const bankAccountIds = new Set(currentBanks.map((a) => a.id));
  if (subscriptions) {
    for (const upcoming of subscriptions.upcomingCharges) {
      if (upcoming.currency !== "BRL") continue;
      const isOnCountedCard =
        upcoming.alreadyBilledOnCard ||
        (!bankAccountIds.has(upcoming.accountId) &&
          cardAccountsWithUpcomingBill.has(upcoming.accountId));
      if (isOnCountedCard) continue;
      const val = new Total(upcoming.estimatedAmount);
      if (val.lte(0)) continue;
      projectedTotalDec = projectedTotalDec.plus(val);
      forecastItems.push({
        kind: "projected",
        label: upcoming.displayName,
        amount: val.toFixed(),
        origin:
          upcoming.accountType === "BANK"
            ? "Recorrência ou conta fixa em conta"
            : "Assinatura prevista",
        confidence: "estimada",
      });
    }
  } else {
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
  }

  // Known temporary installments with remaining payments (installmentNumber < totalInstallments)
  // observed in the last 45 days. Excluded from variable spending and skipped on
  // cards that already have a counted upcoming bill to avoid double-counting.
  const installmentLookback = isoDay(addDays(range.to, -45));
  const activeInstallmentPlans = new Map<
    string,
    {
      accountId: string;
      label: string;
      amount: Decimal;
      nextNumber: number;
      total: number;
      day: string;
    }
  >();
  const installmentTransactionIds = new Set<string>();
  for (const item of observed) {
    if (item.kind !== "expense") continue;
    const meta = flow.metadata.get(item.id);
    if (!meta?.totalInstallments || meta.totalInstallments <= 1) continue;
    installmentTransactionIds.add(item.id);
    const num = meta.installmentNumber ?? null;
    if (
      num === null ||
      num >= meta.totalInstallments ||
      item.day < installmentLookback
    ) {
      continue;
    }
    const label = (
      item.party ??
      meta.description ??
      item.category.label
    ).trim();
    const key = `${item.accountId}|${normalizedEvidence(label) ?? label}|${meta.totalInstallments}`;
    const existing = activeInstallmentPlans.get(key);
    if (!existing || num > existing.nextNumber - 1 || item.day > existing.day) {
      activeInstallmentPlans.set(key, {
        accountId: item.accountId,
        label,
        amount: new Total(item.amount),
        nextNumber: num + 1,
        total: meta.totalInstallments,
        day: item.day,
      });
    }
  }
  let upcomingInstallmentsAllDec = new Total(0);
  let upcomingInstallmentsCount = 0;
  for (const plan of activeInstallmentPlans.values()) {
    upcomingInstallmentsAllDec = upcomingInstallmentsAllDec.plus(plan.amount);
    upcomingInstallmentsCount += 1;
    const isOnCountedCard =
      !bankAccountIds.has(plan.accountId) &&
      cardAccountsWithUpcomingBill.has(plan.accountId);
    if (isOnCountedCard) continue;
    projectedTotalDec = projectedTotalDec.plus(plan.amount);
    forecastItems.push({
      kind: "estimated",
      label: `${plan.label} (parcela ${plan.nextNumber}/${plan.total})`,
      amount: plan.amount.toFixed(),
      origin: "Parcela futura conhecida",
      confidence: "moderada",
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

  // Unified manual override semantics: an active manual confirmation (<= 30 days)
  // overrides the 30-day commitments total consistently across Health, Obligations,
  // and 30-day Forecast, preserving legacy manual confirmation semantics without
  // silently converting old total confirmations into additive complements.
  const commitmentAmount =
    confirmation?.amount ?? automaticObligationsAmount ?? obligationAmount;
  const effectiveCommitmentsDec =
    commitmentAmount !== null ? new Total(commitmentAmount) : new Total(0);
  const hasCountedCardBill = estimatedTotalDec.gt(0);

  const obligationsForecast: ObligationsForecast = {
    total: commitmentAmount !== null ? effectiveCommitmentsDec.toFixed() : null,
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

  const unresolvedOutflowsMonthly = comparable.length
    ? unresolvedOutflowsTotal.div(comparable.length).toFixed()
    : null;
  const unresolvedInflowsMonthly = comparable.length
    ? unresolvedInflowsTotal.div(comparable.length).toFixed()
    : null;
  const provisionalExpenseMonthly = comparable.length
    ? provisionalExpenseTotal.div(comparable.length).toFixed()
    : null;

  // Reserve denominator guard: never divide liquidity by a tiny fraction of
  // spending (<30% essential coverage) without falling back to habitual monthly
  // expenses so reserve months are never artificially inflated.
  const essentialCoverageAdequate =
    essential !== null &&
    essentialSharePercent !== null &&
    essentialSharePercent >= 30;
  const reserveDenominator = essentialCoverageAdequate
    ? essential
    : (habitualExpense ?? netExpenseAverage ?? essential);
  const reserveDenominatorKind: "essential" | "habitual" | null =
    reserveDenominator === null
      ? null
      : essentialCoverageAdequate
        ? "essential"
        : "habitual";
  const reserveDenominatorNote =
    reserveDenominatorKind === "habitual"
      ? essentialSharePercent !== null
        ? `Usando gasto mensal habitual como base da reserva, pois apenas ${essentialSharePercent}% das despesas estão em categorias essenciais.`
        : "Usando gasto mensal habitual como base da reserva enquanto não há cobertura suficiente de categorias essenciais."
      : null;

  const variableMonthly =
    habitualExpense !== null
      ? Total.max(
          0,
          new Total(habitualExpense).minus(recurringAmount ?? 0),
        ).toFixed()
      : null;
  const estimatedSavingsMonthly =
    income !== null && netExpenseAverage !== null
      ? new Total(income).minus(netExpenseAverage).toFixed()
      : null;
  const habitualSavingsMonthly =
    income !== null && habitualExpense !== null
      ? new Total(income).minus(habitualExpense).toFixed()
      : null;

  const expenseRange =
    netExpenseAverage !== null
      ? {
          min: Total.max(
            0,
            new Total(netExpenseAverage).minus(provisionalExpenseMonthly ?? 0),
          ).toFixed(),
          max: new Total(netExpenseAverage)
            .plus(unresolvedOutflowsMonthly ?? 0)
            .toFixed(),
        }
      : null;

  const reserveMonths = ratio(
    immediateLiquidity === null
      ? null
      : Total.max(immediateLiquidity, 0).toFixed(),
    reserveDenominator,
    1,
  );
  const combinedLiquidityWithRedeemable =
    immediateLiquidityDec !== null && hasRedeemableInv
      ? immediateLiquidityDec.plus(redeemableInvTotal).toFixed()
      : null;
  const reserveMonthsWithRedeemable = ratio(
    combinedLiquidityWithRedeemable === null
      ? null
      : Total.max(combinedLiquidityWithRedeemable, 0).toFixed(),
    reserveDenominator,
    1,
  );

  // Next 30-day forecast: separates CASH DISBURSEMENTS (commitments + direct
  // bank/PIX variable outflow, avoiding double-counting an already counted card
  // bill with new credit-card purchases) from CONSUMPTION FORECAST (recurring +
  // known installments + all variable spending across bank and card).
  const recurringPartyKeys = new Set(
    recurring.map((r) => normalizedEvidence(r.label)),
  );
  const activeSubscriptionTxIds = new Set(
    subscriptions?.activeTransactionIds ?? [],
  );
  const variableByCategory = new Map<
    string,
    { label: string; total: Decimal; recent: Decimal; count: number }
  >();
  const mostRecentMonthKey = activeWindowEntries.at(-1)?.[0] ?? null;
  const monthlyVariableTotals: Decimal[] = [];
  const monthlyCashVariableTotals: Decimal[] = [];
  const monthlyCardVariableTotals: Decimal[] = [];
  for (const [monthKey, group] of activeWindowEntries) {
    let monthVar = new Total(0);
    let monthCashVar = new Total(0);
    let monthCardVar = new Total(0);
    for (const item of group) {
      if (item.kind !== "expense") continue;
      if (installmentTransactionIds.has(item.id)) continue;
      if (subscriptions) {
        if (activeSubscriptionTxIds.has(item.id)) continue;
      } else {
        const partyNorm = item.party ? normalizedEvidence(item.party) : null;
        if (partyNorm && recurringPartyKeys.has(partyNorm)) continue;
      }
      monthVar = monthVar.plus(item.amount);
      if (bankAccountIds.has(item.accountId)) {
        monthCashVar = monthCashVar.plus(item.amount);
      } else {
        monthCardVar = monthCardVar.plus(item.amount);
      }
      const catKey = item.category.key;
      const catEntry = variableByCategory.get(catKey) ?? {
        label: item.category.label,
        total: new Total(0),
        recent: new Total(0),
        count: 0,
      };
      catEntry.total = catEntry.total.plus(item.amount);
      catEntry.count += 1;
      if (monthKey === mostRecentMonthKey) {
        catEntry.recent = catEntry.recent.plus(item.amount);
      }
      variableByCategory.set(catKey, catEntry);
    }
    monthlyVariableTotals.push(monthVar);
    monthlyCashVariableTotals.push(monthCashVar);
    monthlyCardVariableTotals.push(monthCardVar);
  }

  const variableBreakdown: VariableCategoryProjection[] = [
    ...variableByCategory.values(),
  ]
    .filter((entry) => entry.total.gt(0))
    .sort((a, b) => b.total.cmp(a.total))
    .slice(0, 6)
    .map((entry) => ({
      label: entry.label,
      monthlyAverage: comparable.length
        ? entry.total.div(comparable.length).toFixed()
        : entry.total.toFixed(),
      recentAmount: entry.recent.toFixed(),
      frequencyPerMonth: comparable.length
        ? Math.round((entry.count / comparable.length) * 10) / 10
        : entry.count,
    }));

  const weightedProjection = (series: Decimal[]) => {
    if (!series.length) return null;
    const avg = series
      .reduce((sum, val) => sum.plus(val), new Total(0))
      .div(series.length);
    const recent = series.at(-1)!;
    return series.length >= 2 ? recent.times(0.55).plus(avg.times(0.45)) : avg;
  };
  const projectedVariableDec = weightedProjection(monthlyVariableTotals);
  const projectedCashVariableDec = weightedProjection(
    monthlyCashVariableTotals,
  );
  const projectedCardVariableDec = weightedProjection(
    monthlyCardVariableTotals,
  );

  // Disbursements forecast (30 days):
  // - Uses the exact same unified commitments total (manual override OR automatic)
  // - When upcoming card bills or manual total override are active, adds ONLY
  //   direct bank/PIX variable cash outflow so card bills + card purchases are
  //   NEVER double-counted.
  const variableForDisbursementDec =
    hasCountedCardBill || confirmation !== null
      ? projectedCashVariableDec
      : projectedVariableDec;
  const hasAnyCommitments = commitmentAmount !== null;
  const forecastTotalDec =
    variableForDisbursementDec !== null
      ? effectiveCommitmentsDec.plus(variableForDisbursementDec)
      : hasAnyCommitments
        ? effectiveCommitmentsDec
        : null;

  // Consumption forecast (30 days): all recurring + known upcoming installments
  // + all variable spending (bank + card), independent of bill settlement timing.
  const recurringAllDec = recurringAmount
    ? new Total(recurringAmount)
    : new Total(0);
  const consumptionForecastDec =
    projectedVariableDec !== null ||
    recurringAllDec.gt(0) ||
    upcomingInstallmentsAllDec.gt(0)
      ? recurringAllDec
          .plus(upcomingInstallmentsAllDec)
          .plus(projectedVariableDec ?? 0)
      : null;

  // Empirical volatility band derived from observed closed-month spending
  const minObservedMonth = monthlyNetExpenseDecimals.length
    ? monthlyNetExpenseDecimals.reduce((m, v) => (v.lt(m) ? v : m))
    : null;
  const maxObservedMonth = monthlyNetExpenseDecimals.length
    ? monthlyNetExpenseDecimals.reduce((m, v) => (v.gt(m) ? v : m))
    : null;
  const spendingForecastRange =
    forecastTotalDec !== null &&
    minObservedMonth !== null &&
    maxObservedMonth !== null
      ? {
          min: Total.max(
            effectiveCommitmentsDec,
            Total.min(forecastTotalDec, minObservedMonth).minus(
              provisionalExpenseMonthly ?? 0,
            ),
          ).toFixed(),
          max: Total.max(forecastTotalDec, maxObservedMonth)
            .plus(unresolvedOutflowsMonthly ?? 0)
            .toFixed(),
        }
      : null;

  // Simplified retrospective reference model (when >= 4 closed months exist):
  // compares a weighted baseline (55% prior month + 45% prior average) against
  // the latest closed month. Explicitly labeled as simplified baseline, NOT a
  // full replay of bills/obligations/commitments.
  let backtest: SpendingForecast30Days["backtest"] = null;
  if (monthlyHistory.length >= 4) {
    const priorMonths = monthlyHistory.slice(0, -1);
    const targetMonth = monthlyHistory.at(-1)!;
    const priorAvg = priorMonths
      .reduce((sum, m) => sum.plus(m.expense), new Total(0))
      .div(priorMonths.length);
    const prevMonth = new Total(priorMonths.at(-1)!.expense);
    const predicted = prevMonth.times(0.55).plus(priorAvg.times(0.45));
    const actual = new Total(targetMonth.expense);
    if (actual.gt(0)) {
      backtest = {
        month: targetMonth.month,
        predicted: predicted.toFixed(),
        actual: actual.toFixed(),
        errorPercent: Math.round(
          predicted.minus(actual).abs().div(actual).times(100).toNumber(),
        ),
        modelNote:
          "Modelo simplificado de referência (55% mês anterior + 45% média histórica de despesas fechadas; não simula faturas nem compromissos pontuais).",
      };
    }
  }

  const spendingForecast: SpendingForecast30Days = {
    totalExpected: forecastTotalDec?.toFixed() ?? null,
    consumptionForecastTotal: consumptionForecastDec?.toFixed() ?? null,
    range: spendingForecastRange,
    commitmentsTotal: effectiveCommitmentsDec.toFixed(),
    hasConfirmedCommitments: hasAnyCommitments,
    includesCardBillDisbursement: hasCountedCardBill,
    projectedVariableTotal: projectedVariableDec?.toFixed() ?? null,
    projectedCashVariableTotal: projectedCashVariableDec?.toFixed() ?? null,
    projectedCardVariableTotal: projectedCardVariableDec?.toFixed() ?? null,
    upcomingInstallmentsTotal: upcomingInstallmentsAllDec.gt(0)
      ? upcomingInstallmentsAllDec.toFixed()
      : null,
    upcomingInstallmentsCount,
    manualOverride: manualStored,
    variableBreakdown,
    backtest,
  };

  const expenseEstimate: ExpenseEstimate = {
    monthsUsed: comparable.length,
    windowMonths: useSixMonthWindow ? 6 : 3,
    method: useMedian ? "median" : "average",
    methodReason: useMedian
      ? `Mediana sobre ${comparable.length} meses fechados adotada como gasto habitual por haver variação acima de 25% frente à média observada.`
      : `Média mensal consistente sobre ${comparable.length} ${comparable.length === 1 ? "mês fechado comparável" : "meses fechados comparáveis"}.`,
    netExpenseAverage,
    netExpenseMedian,
    netExpenseReference: habitualExpense,
    expenseRange,
    cardCoverageGapMonthly,
    cardCoverageGapKind,
    cardCoverageGapNote,
    complementaryExpenseEstimate,
    essentialMonthly: essential,
    essentialSharePercent,
    recurringMonthly: recurringAmount,
    variableMonthly,
    estimatedSavingsMonthly,
    habitualSavingsMonthly,
    immediateLiquidity,
    confirmedInvestmentLiquidity,
    potentiallyRedeemableLiquidity,
    zeroWithdrawalInvestmentsTotal,
    unknownLiquidityTotal,
    lockedInvestmentsTotal,
    reserveLiquidityTotal: immediateLiquidity,
    provenInvestmentLiquidity: potentiallyRedeemableLiquidity,
    reserveDenominator,
    reserveDenominatorKind,
    reserveDenominatorNote,
    reserveMonths,
    reserveMonthsWithRedeemable,
  };

  const health = financialHealth({
    income,
    expense: netExpenseAverage,
    essential,
    reserveDenominator,
    reserveDenominatorKind,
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
    // Skip pending-bill insight when full payment evidence already covers the bill
    if (
      bill.currency === "BRL" &&
      bill.totalAmount !== null &&
      (bill.payments ?? []).length > 0
    ) {
      const totalBill = new Total(bill.totalAmount.toString());
      const paidSum = (bill.payments ?? [])
        .filter((p) => p.currency === "BRL" && p.amount !== null)
        .reduce(
          (sum, p) => sum.plus(new Total(p.amount!.toString()).abs()),
          new Total(0),
        );
      if (totalBill.gt(0) && paidSum.gte(totalBill.minus("0.01"))) continue;
    }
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
      title: `Há uma fatura a vencer${bill.account.displayName || bill.account.name ? ` em ${bill.account.displayName ?? bill.account.name}` : ""}`,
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
    spendingForecast,
    monthlyHistory,
    clarification,
    history: {
      from: activeWindowStartIso,
      through: lastClosed,
      income,
      expense: netExpenseAverage,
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
