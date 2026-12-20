import { Decimal } from "decimal.js";
import {
  investmentClassLabel,
  isClosedInvestmentStatus,
  isIncludedPortfolioPosition,
} from "./investments.mts";
import { addDays, isoDay } from "./values.mts";

const Calc = Decimal.clone({ precision: 32 });

export type InvestmentMovementKind =
  | "contribution"
  | "redemption"
  | "income"
  | "fee_or_tax"
  | "transfer_or_reinvestment"
  | "unknown";

export type InvestmentMovementEvidence = {
  movementDate: Date;
  originalType: string | null;
  movementType: string | null;
  currency: string | null;
  amount: { toString(): string } | string | null;
  netAmount: { toString(): string } | string | null;
};

export type MovementsSyncWindow = {
  /** Whether the INVESTMENT_TRANSACTIONS checkpoint succeeded */
  available: boolean;
  /** Earliest date covered by the synced movement window (inclusive, ISO YYYY-MM-DD), if known */
  fromIso?: string | null;
  /** Latest date covered by the synced movement window (inclusive, ISO YYYY-MM-DD), if known */
  throughIso?: string | null;
};

export type InvestmentPositionAnalyticsInput = {
  id: string;
  connectionId?: string;
  name: string;
  institution: string;
  type: string | null;
  subtype: string | null;
  status?: string | null;
  availability?: string | null;
  catalogToken?: string | null;
  catalog?: { availability: string; catalogToken: string | null } | null;
  currency: string | null;
  balance: { toString(): string } | string | null;
  amountOriginal?: { toString(): string } | string | null;
  amountProfit?: { toString(): string } | string | null;
  amountWithdrawal?: { toString(): string } | string | null;
  liquidityCondition?: string | null;
  purchaseDate?: Date | null;
  dueDate?: Date | null;
  positionDate?: Date | null;
  indexer?: string | null;
  contractedRate?: { toString(): string } | string | null;
  fixedAnnualRate?: { toString(): string } | string | null;
  observedTwelveMonthRate?: { toString(): string } | string | null;
  /** Synced window metadata from INVESTMENT_TRANSACTIONS checkpoint (does NOT imply inception-to-date coverage) */
  movementsWindow?: MovementsSyncWindow;
  movements?: InvestmentMovementEvidence[];
};

export type ObservedHistoryPoint = {
  dateIso: string;
  totalBalance: string;
};

export type AllocationSlice = {
  key: string;
  label: string;
  amount: string;
  percent: number;
  count: number;
};

export type ForeignExposureItem = {
  currency: string;
  total: string;
  count: number;
};

export type MaturityBucketKey =
  "upTo90Days" | "upTo12Months" | "over12Months" | "noMaturity";

export type MaturityItem = {
  id: string;
  name: string;
  institution: string;
  dueDateIso: string;
  daysRemaining: number;
  balance: string;
  bucket: Exclude<MaturityBucketKey, "noMaturity">;
};

export type PortfolioEvolutionPoint = {
  dateIso: string;
  patrimony: string;
  /** Only populated when comparable snapshots + proven flow coverage exist for the full interval */
  cumulativeNetCapital: string | null;
  /** Only populated when cumulativeNetCapital is proven */
  cumulativeGain: string | null;
};

export type MonthlyGainPoint = {
  monthKey: string;
  label: string;
  startDateIso: string;
  endDateIso: string;
  gain: string;
  returnPercent: number | null;
  status: "closed" | "partial";
};

export type PositionPerformance = {
  gain: string | null;
  returnPercent: number | null;
  source:
    | "provider_profit"
    | "original_capital"
    | "provider_12m_rate"
    | "unavailable";
  originLabel: string | null;
  periodLabel: string | null;
};

export type CapitalSource = "movements" | "original_amount" | "unavailable";

export type InvestmentsAnalyticsSummary = {
  currency: "BRL";
  totalBalance: string | null;
  includedPositions: number;
  totalPositions: number;
  closedPositions: number;
  staleOrUnavailablePositions: number;
  foreignCurrencyPositions: number;
  foreignExposure: ForeignExposureItem[];
  /** Fluxos financeiros classificados no recorte */
  capitalSource: CapitalSource;
  movementsCoverSnapshotWindow: boolean;
  contributedTotal: string | null;
  redeemedTotal: string | null;
  netInvestedCapital: string | null;
  /** Patrimônio originalmente aplicado (soma de amountOriginal nas posições ativas em BRL) */
  originalCapitalTotal: string | null;
  originalCapitalCoverageCount: number;
  /** Fluxo líquido de aportes/resgates estritamente dentro da janela de snapshots observada */
  periodNetFlows: string | null;
  incomeDistributionsTotal: string | null;
  feesAndTaxesTotal: string | null;
  internalTransfersCount: number;
  capitalCoverageCount: number;
  /** Resultado financeiro e rentabilidade descontando aportes */
  nominalGain: string | null;
  returnPercent: number | null;
  returnWindow: { fromIso: string; toIso: string } | null;
  returnMethodology:
    "modified_dietz" | "original_capital" | "provider_profit" | "unavailable";
  returnLimitationNote: string;
  /** Evolução histórica baseada exclusivamente em snapshots observados */
  evolution: PortfolioEvolutionPoint[];
  /** Ganhos e perdas mês a mês (somente sobre meses consecutivos/delimitados e cobertura comprovada de fluxos) */
  monthlyGains: MonthlyGainPoint[];
  /** Meses sem observações (lacunas YYYY-MM) entre o primeiro e o último snapshot observado */
  monthlyGainsGaps: string[];
  /** Rendimento/rentabilidade individual por posição quando disponível */
  positionPerformance: Record<string, PositionPerformance>;
  /** Distribuição */
  byClass: AllocationSlice[];
  byInstitution: AllocationSlice[];
  /** Concentração e diversificação */
  concentration: {
    hhi: number | null;
    level: "diversified" | "moderate" | "concentrated" | "unavailable";
    topAsset: { name: string; amount: string; percent: number } | null;
    topInstitution: { name: string; amount: string; percent: number } | null;
  };
  /** Liquidez rigorosa: separa confirmada, potencialmente resgatável, no vencimento confirmada e não informada */
  liquidity: {
    confirmedImmediateAmount: string;
    potentiallyWithdrawableAmount: string;
    confirmedAtMaturityAmount: string;
    uninformedAmount: string;
    confirmedImmediatePercent: number;
  };
  /** Vencimentos (independente da liquidez confirmada) */
  maturities: {
    buckets: Record<MaturityBucketKey, { count: number; amount: string }>;
    upcoming: MaturityItem[];
  };
};

function toDecimal(
  value: { toString(): string } | string | null | undefined,
): Decimal | null {
  if (value === null || value === undefined) return null;
  const s = value.toString().trim();
  if (!s) return null;
  try {
    const d = new Calc(s);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

/**
 * Classifies an investment movement strictly, separating external cash flows
 * (contributions / redemptions) from income distributions, taxes/fees, and
 * internal transfers or reinvestments.
 */
export function classifyInvestmentMovement(
  m: InvestmentMovementEvidence,
): InvestmentMovementKind {
  const orig = (m.originalType ?? "").toUpperCase().trim();
  const dir = (m.movementType ?? "").toUpperCase().trim();

  if (
    orig === "TRANSFER" ||
    orig === "REINVESTMENT" ||
    orig === "REINVEST" ||
    orig === "SPLIT" ||
    orig === "BONIFICACAO" ||
    orig === "BONUS"
  ) {
    return "transfer_or_reinvestment";
  }
  if (
    orig === "TAX" ||
    orig === "IOF" ||
    orig === "IR" ||
    orig === "FEE" ||
    orig === "BROKERAGE" ||
    orig === "COME_COTAS"
  ) {
    return "fee_or_tax";
  }
  if (
    orig === "INTEREST" ||
    orig === "DIVIDEND" ||
    orig === "DIVIDENDS" ||
    orig === "JCP" ||
    orig === "YIELD" ||
    orig === "COUPON" ||
    orig === "RENT"
  ) {
    return "income";
  }
  if (
    orig === "BUY" ||
    orig === "APPLICATION" ||
    orig === "DEPOSIT" ||
    orig === "CONTRIBUTION" ||
    orig === "PURCHASE"
  ) {
    return "contribution";
  }
  if (
    orig === "SELL" ||
    orig === "WITHDRAWAL" ||
    orig === "REDEMPTION" ||
    orig === "AMORTIZATION"
  ) {
    return "redemption";
  }
  if (!orig && dir === "CREDIT") return "contribution";
  if (!orig && dir === "DEBIT") return "redemption";
  return "unknown";
}

/**
 * Composes IPCA + real annual rate using exact compound multiplication:
 * (1 + ipca/100) * (1 + real/100) - 1.
 */
export function composeIpcaPlusRate(
  ipcaAnnualPercent: number,
  realAnnualPercent: number,
): number {
  const compounded = new Calc(1)
    .plus(new Calc(ipcaAnnualPercent).div(100))
    .times(new Calc(1).plus(new Calc(realAnnualPercent).div(100)))
    .minus(1)
    .times(100);
  return Number(compounded.toDecimalPlaces(2).toString());
}

function windowCoversInterval(
  win: MovementsSyncWindow | undefined,
  startIso: string,
  endIso: string,
): boolean {
  if (!win || !win.available) return false;
  if (!win.throughIso || win.throughIso < endIso) return false;
  if (win.fromIso && win.fromIso > startIso) return false;
  return true;
}

/**
 * Pure domain analytics engine for Investments 2.0.
 *
 * Financial integrity guarantees:
 * - Uses the exact same canonical inclusion predicate as `investmentPortfolio`.
 * - INVESTMENT_TRANSACTIONS = AVAILABLE proves only a synced window, never inception-to-date history.
 * - Modified Dietz is computed ONLY when there are >= 2 comparable observed snapshots AND proven flow coverage
 *   over [startSnap, endSnap] (including closed positions redeemed in the window and income distributions,
 *   and rejecting intervals with unreconciled internal transfers).
 * - Never invents historical values or retrofitted snapshots.
 * - Never assumes immediate liquidity solely from `amountWithdrawal`, nor lockup solely from `dueDate`.
 */
export function analyzeInvestmentsPortfolio(input: {
  positions: InvestmentPositionAnalyticsInput[];
  today: Date;
  /** Observed portfolio snapshots (must represent the exact same institution/asset universe as `positions`) */
  historyPoints?: ObservedHistoryPoint[];
  /** When true (non-"all" universal period), unavailable historical returns must never fall back to current cumulative position totals */
  isPeriodScoped?: boolean;
}): InvestmentsAnalyticsSummary {
  const {
    positions,
    today,
    historyPoints = [],
    isPeriodScoped = false,
  } = input;
  const todayIso = isoDay(today);
  const in90DaysIso = isoDay(addDays(today, 90));
  const in365DaysIso = isoDay(addDays(today, 365));

  const brlPositions: Array<
    InvestmentPositionAnalyticsInput & { decBalance: Decimal }
  > = [];
  const closedBrlPositions: InvestmentPositionAnalyticsInput[] = [];
  let staleOrUnavailablePositions = 0;
  let foreignCurrencyPositions = 0;
  const foreignMap = new Map<string, { total: Decimal; count: number }>();

  for (const pos of positions) {
    const cur = (pos.currency ?? "").toUpperCase();
    if (isClosedInvestmentStatus(pos.status)) {
      if (cur === "BRL" || !cur) {
        closedBrlPositions.push(pos);
      }
      continue;
    }

    const bal = toDecimal(pos.balance);

    if (cur && cur !== "BRL") {
      foreignCurrencyPositions += 1;
      if (bal && (pos.availability ?? "AVAILABLE") === "AVAILABLE") {
        const prev = foreignMap.get(cur) ?? { total: new Calc(0), count: 0 };
        prev.total = prev.total.plus(bal);
        prev.count += 1;
        foreignMap.set(cur, prev);
      }
      continue;
    }

    const included = isIncludedPortfolioPosition(
      {
        currency: pos.currency,
        balance: pos.balance,
        availability: pos.availability ?? "AVAILABLE",
        status: pos.status ?? "ACTIVE",
        catalog: pos.catalog ?? null,
        catalogToken: pos.catalogToken ?? null,
        positionDate: pos.positionDate ?? null,
      },
      today,
    );

    if (!included || !bal) {
      staleOrUnavailablePositions += 1;
      continue;
    }

    brlPositions.push({ ...pos, decBalance: bal });
  }

  let totalBalanceDec = new Calc(0);
  for (const p of brlPositions) {
    totalBalanceDec = totalBalanceDec.plus(p.decBalance);
  }
  const hasTotal = brlPositions.length > 0;
  const totalBalance = hasTotal ? totalBalanceDec.toFixed(2) : null;

  const foreignExposure: ForeignExposureItem[] = [...foreignMap.entries()]
    .map(([currency, v]) => ({
      currency,
      total: v.total.toFixed(2),
      count: v.count,
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));

  // Sort observed snapshots ascending
  const sortedSnapshots = [...historyPoints]
    .filter((pt) => toDecimal(pt.totalBalance) !== null)
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  const hasComparableSnapshots = sortedSnapshots.length >= 2;
  const snapStartIso = hasComparableSnapshots
    ? sortedSnapshots[0]!.dateIso
    : null;
  const snapEndIso = hasComparableSnapshots
    ? sortedSnapshots[sortedSnapshots.length - 1]!.dateIso
    : null;

  // Positions relevant to the snapshot window include active BRL positions AND closed BRL positions
  const windowRelevantPositions: InvestmentPositionAnalyticsInput[] = [
    ...brlPositions,
    ...closedBrlPositions,
  ];

  // Check whether EVERY relevant position has proven movement coverage across [snapStartIso, snapEndIso]
  const movementsCoverSnapshotWindow =
    hasComparableSnapshots &&
    windowRelevantPositions.length > 0 &&
    windowRelevantPositions.every((p) =>
      windowCoversInterval(p.movementsWindow, snapStartIso!, snapEndIso!),
    );

  // 1. Classify movements across relevant BRL positions
  let movContributed = new Calc(0);
  let movRedeemed = new Calc(0);
  let movIncome = new Calc(0);
  let movFeesTaxes = new Calc(0);
  let internalTransfersCount = 0;
  let unreconciledTransfersInWindow = 0;

  const externalFlowsInWindow: Array<{
    date: Date;
    dateIso: string;
    signed: Decimal;
  }> = [];
  const incomeFlowsInWindow: Array<{ dateIso: string; amount: Decimal }> = [];
  let incomeInWindow = new Calc(0);

  for (const p of windowRelevantPositions) {
    const movs = (p.movements ?? []).filter(
      (m) => !m.currency || m.currency.toUpperCase() === "BRL",
    );
    for (const m of movs) {
      const mIso = isoDay(m.movementDate);
      const inSnapWindow =
        hasComparableSnapshots && mIso > snapStartIso! && mIso <= snapEndIso!;
      const kind = classifyInvestmentMovement(m);

      if (kind === "transfer_or_reinvestment") {
        internalTransfersCount += 1;
        if (inSnapWindow) {
          unreconciledTransfersInWindow += 1;
        }
        continue;
      }

      const val = toDecimal(m.netAmount) ?? toDecimal(m.amount);
      if (!val || val.isZero()) continue;
      const absVal = val.abs();

      if (kind === "contribution") {
        movContributed = movContributed.plus(absVal);
        if (inSnapWindow) {
          externalFlowsInWindow.push({
            date: m.movementDate,
            dateIso: mIso,
            signed: absVal,
          });
        }
      } else if (kind === "redemption") {
        movRedeemed = movRedeemed.plus(absVal);
        if (inSnapWindow) {
          externalFlowsInWindow.push({
            date: m.movementDate,
            dateIso: mIso,
            signed: absVal.negated(),
          });
        }
      } else if (kind === "income") {
        movIncome = movIncome.plus(absVal);
        if (inSnapWindow) {
          incomeInWindow = incomeInWindow.plus(absVal);
          incomeFlowsInWindow.push({ dateIso: mIso, amount: absVal });
        }
      } else if (kind === "fee_or_tax") {
        movFeesTaxes = movFeesTaxes.plus(absVal);
      }
    }
  }

  let origCapital = new Calc(0);
  let positionsWithOriginal = 0;
  let providerProfit = new Calc(0);
  let positionsWithProfit = 0;

  for (const p of brlPositions) {
    const orig = toDecimal(p.amountOriginal);
    if (orig && orig.gt(0)) {
      origCapital = origCapital.plus(orig);
      positionsWithOriginal += 1;
    }
    const prof = toDecimal(p.amountProfit);
    if (prof) {
      providerProfit = providerProfit.plus(prof);
      positionsWithProfit += 1;
    }
  }

  let capitalSource: CapitalSource = "unavailable";
  let contributedTotal: string | null = null;
  let redeemedTotal: string | null = null;
  let netInvestedCapital: string | null = null;
  let periodNetFlows: string | null = null;
  let capitalCoverageCount = 0;
  const originalCapitalTotal =
    hasTotal && positionsWithOriginal > 0 ? origCapital.toFixed(2) : null;
  const originalCapitalCoverageCount = positionsWithOriginal;

  let nominalGain: string | null = null;
  let returnPercent: number | null = null;
  let returnWindow: { fromIso: string; toIso: string } | null = null;
  let returnMethodology: InvestmentsAnalyticsSummary["returnMethodology"] =
    "unavailable";
  let returnLimitationNote =
    "Rentabilidade histórica indisponível: exige snapshots comparáveis e cobertura comprovada dos fluxos no intervalo.";

  if (movementsCoverSnapshotWindow && unreconciledTransfersInWindow === 0) {
    const startSnap = sortedSnapshots[0]!;
    const endSnap = sortedSnapshots[sortedSnapshots.length - 1]!;
    const vStart = toDecimal(startSnap.totalBalance)!;
    const vEnd = toDecimal(endSnap.totalBalance)!;
    const startMs = new Date(`${startSnap.dateIso}T00:00:00Z`).getTime();
    const endMs = new Date(`${endSnap.dateIso}T00:00:00Z`).getTime();
    const spanMs = endMs - startMs;

    if (spanMs > 0) {
      let windowContributed = new Calc(0);
      let windowRedeemed = new Calc(0);
      let netWindowFlow = new Calc(0);
      let weightedWindowFlow = new Calc(0);

      for (const f of externalFlowsInWindow) {
        if (f.signed.gt(0)) {
          windowContributed = windowContributed.plus(f.signed);
        } else {
          windowRedeemed = windowRedeemed.plus(f.signed.abs());
        }
        netWindowFlow = netWindowFlow.plus(f.signed);
        const weight = Math.max(
          0,
          Math.min(1, (endMs - f.date.getTime()) / spanMs),
        );
        weightedWindowFlow = weightedWindowFlow.plus(f.signed.times(weight));
      }

      capitalSource = "movements";
      capitalCoverageCount = windowRelevantPositions.length;
      contributedTotal = windowContributed.toFixed(2);
      redeemedTotal = windowRedeemed.toFixed(2);
      netInvestedCapital = netWindowFlow.toFixed(2);
      periodNetFlows = netWindowFlow.toFixed(2);

      // Gain = (V_end - V_start - NetExternalFlows) + IncomeDistributions paid out in the interval
      const gainDec = vEnd
        .minus(vStart)
        .minus(netWindowFlow)
        .plus(incomeInWindow);
      const denom = vStart.plus(weightedWindowFlow);

      if (denom.gt(0)) {
        nominalGain = gainDec.toFixed(2);
        returnWindow = { fromIso: startSnap.dateIso, toIso: endSnap.dateIso };
        returnPercent = Number(
          gainDec.div(denom).times(100).toDecimalPlaces(2).toString(),
        );
        returnMethodology = "modified_dietz";
        returnLimitationNote = `Rentabilidade Modified Dietz calculada entre snapshots comparáveis (${startSnap.dateIso} a ${endSnap.dateIso}), descontando aportes e resgates externos${closedBrlPositions.length > 0 ? " (incluindo posições encerradas no intervalo)" : ""}${incomeInWindow.gt(0) ? " e somando proventos distribuídos" : ""}.`;
      }
    }
  } else if (
    movementsCoverSnapshotWindow &&
    unreconciledTransfersInWindow > 0
  ) {
    returnLimitationNote =
      "Há transferências internas ou reinvestimentos não conciliados no intervalo dos snapshots; a rentabilidade percentual é mantida indisponível para evitar distorção.";
  } else if (isPeriodScoped) {
    returnLimitationNote = !hasComparableSnapshots
      ? "Rendimentos históricos indisponíveis para o período selecionado: não há snapshots comparáveis suficientes neste recorte (rendimentos acumulados atuais das posições não substituem o resultado do período)."
      : "Cobertura de movimentações incompleta no intervalo dos snapshots deste período; mantendo os rendimentos do período indisponíveis sem substituir por valores acumulados atuais.";
  } else if (hasTotal && positionsWithOriginal > 0) {
    capitalSource = "original_amount";
    capitalCoverageCount = positionsWithOriginal;
    contributedTotal = origCapital.toFixed(2);
    netInvestedCapital = origCapital.toFixed(2);

    const anyMovementsPresent =
      movContributed.gt(0) ||
      movRedeemed.gt(0) ||
      closedBrlPositions.length > 0;
    if (
      positionsWithOriginal === brlPositions.length &&
      origCapital.gt(0) &&
      !anyMovementsPresent &&
      !hasComparableSnapshots
    ) {
      const gainDec = totalBalanceDec.minus(origCapital);
      nominalGain = gainDec.toFixed(2);
      returnPercent = Number(
        gainDec.div(origCapital).times(100).toDecimalPlaces(2).toString(),
      );
      returnMethodology = "original_capital";
      returnLimitationNote =
        "Referência estática pela diferença entre saldo atual e valor original aplicado (amountOriginal), sem histórico comprovado de fluxos intermediários.";
    } else {
      returnLimitationNote = !hasComparableSnapshots
        ? "O checkpoint de movimentações cobre apenas a janela sincronizada e ainda não há snapshots comparáveis suficientes para calcular rentabilidade histórica."
        : "Cobertura de movimentações incompleta no intervalo dos snapshots comparáveis; mantendo apenas a evolução patrimonial observada.";
    }
  } else if (
    hasTotal &&
    positionsWithProfit === brlPositions.length &&
    movContributed.isZero() &&
    movRedeemed.isZero() &&
    closedBrlPositions.length === 0
  ) {
    nominalGain = providerProfit.toFixed(2);
    const impliedBase = totalBalanceDec.minus(providerProfit);
    if (impliedBase.gt(0)) {
      returnPercent = Number(
        providerProfit
          .div(impliedBase)
          .times(100)
          .toDecimalPlaces(2)
          .toString(),
      );
    }
    returnMethodology = "provider_profit";
    returnLimitationNote =
      "Baseado no rendimento acumulado informado pela instituição (amountProfit), sem histórico comprovado de fluxos no intervalo.";
  }

  // 2. Evolution series built strictly from real observed snapshots (never fabricated)
  const canPlotNetCapital =
    movementsCoverSnapshotWindow &&
    unreconciledTransfersInWindow === 0 &&
    sortedSnapshots.length >= 2;

  const baseSnapshotBalance = canPlotNetCapital
    ? toDecimal(sortedSnapshots[0]!.totalBalance)!
    : null;

  const evolution: PortfolioEvolutionPoint[] = sortedSnapshots.map((pt) => {
    const pat = toDecimal(pt.totalBalance)!;
    if (!canPlotNetCapital || !baseSnapshotBalance) {
      return {
        dateIso: pt.dateIso,
        patrimony: pat.toFixed(2),
        cumulativeNetCapital: null,
        cumulativeGain: null,
      };
    }
    let cumFlow = new Calc(0);
    for (const f of externalFlowsInWindow) {
      if (f.dateIso <= pt.dateIso) {
        cumFlow = cumFlow.plus(f.signed);
      }
    }
    const netCapAtPoint = baseSnapshotBalance.plus(cumFlow);
    return {
      dateIso: pt.dateIso,
      patrimony: pat.toFixed(2),
      cumulativeNetCapital: netCapAtPoint.toFixed(2),
      cumulativeGain: pat.minus(netCapAtPoint).toFixed(2),
    };
  });

  // 2b. Month-by-month gains/losses with strict calendar consecutiveness,
  // closed vs partial classification, and true time-weighted Modified Dietz
  const MONTH_SHORT = [
    "jan",
    "fev",
    "mar",
    "abr",
    "mai",
    "jun",
    "jul",
    "ago",
    "set",
    "out",
    "nov",
    "dez",
  ];
  const parseIsoParts = (iso: string) => {
    const [yStr, mStr, dStr] = iso.split("-");
    return { y: Number(yStr), m: Number(mStr), d: Number(dStr) };
  };
  const isoToUtcMs = (iso: string) => {
    const { y, m, d } = parseIsoParts(iso);
    return Date.UTC(y, m - 1, d);
  };
  const daysInCalendarMonth = (y: number, m: number) =>
    new Date(Date.UTC(y, m, 0)).getUTCDate();
  const nextCalendarMonth = (ym: string) => {
    const [yStr, mStr] = ym.split("-");
    const y = Number(yStr);
    const m = Number(mStr);
    return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  };
  const isNearMonthEnd = (iso: string) => {
    const { y, m, d } = parseIsoParts(iso);
    const dim = daysInCalendarMonth(y, m);
    // Tolerates weekend/holiday last business day (up to 3 calendar days before month end)
    return d >= dim - 3;
  };
  const isNearMonthStart = (iso: string) => {
    const { d } = parseIsoParts(iso);
    return d <= 3;
  };
  const formatBrDayShort = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return d && m && y ? `${d}/${m}/${y}` : iso;
  };

  const monthlyGains: MonthlyGainPoint[] = [];
  const monthlyGainsGaps: string[] = [];

  if (canPlotNetCapital) {
    const byMonth = new Map<
      string,
      {
        first: { dateIso: string; val: Decimal };
        last: { dateIso: string; val: Decimal };
      }
    >();
    for (const pt of sortedSnapshots) {
      const mKey = pt.dateIso.slice(0, 7);
      const val = toDecimal(pt.totalBalance);
      if (!val) continue;
      const existing = byMonth.get(mKey);
      if (!existing) {
        byMonth.set(mKey, {
          first: { dateIso: pt.dateIso, val },
          last: { dateIso: pt.dateIso, val },
        });
      } else {
        if (pt.dateIso < existing.first.dateIso) {
          existing.first = { dateIso: pt.dateIso, val };
        }
        if (pt.dateIso >= existing.last.dateIso) {
          existing.last = { dateIso: pt.dateIso, val };
        }
      }
    }

    const orderedMonths = [...byMonth.entries()].sort((a, b) =>
      a[0].localeCompare(b[0]),
    );

    // Record missing calendar months (gaps) between first and last observed month
    if (orderedMonths.length >= 2) {
      let cursor = nextCalendarMonth(orderedMonths[0]![0]);
      const lastYm = orderedMonths[orderedMonths.length - 1]![0];
      while (cursor < lastYm) {
        if (!byMonth.has(cursor)) {
          monthlyGainsGaps.push(cursor);
        }
        cursor = nextCalendarMonth(cursor);
      }
    }

    const computeMonthlyDietz = (
      monthKey: string,
      startSnap: { dateIso: string; val: Decimal },
      endSnap: { dateIso: string; val: Decimal },
      status: "closed" | "partial",
    ) => {
      const startMs = isoToUtcMs(startSnap.dateIso);
      const endMs = isoToUtcMs(endSnap.dateIso);
      const spanMs = endMs - startMs;
      if (spanMs <= 0) return;

      let netFlowMonth = new Calc(0);
      let weightedFlowMonth = new Calc(0);
      for (const f of externalFlowsInWindow) {
        if (f.dateIso > startSnap.dateIso && f.dateIso <= endSnap.dateIso) {
          netFlowMonth = netFlowMonth.plus(f.signed);
          const flowMs = isoToUtcMs(f.dateIso);
          const weight = Math.max(0, Math.min(1, (endMs - flowMs) / spanMs));
          weightedFlowMonth = weightedFlowMonth.plus(f.signed.times(weight));
        }
      }

      let incMonth = new Calc(0);
      for (const inc of incomeFlowsInWindow) {
        if (inc.dateIso > startSnap.dateIso && inc.dateIso <= endSnap.dateIso) {
          incMonth = incMonth.plus(inc.amount);
        }
      }

      const gainMonth = endSnap.val
        .minus(startSnap.val)
        .minus(netFlowMonth)
        .plus(incMonth);
      const denom = startSnap.val.plus(weightedFlowMonth);
      const retPct = denom.gt(0)
        ? Number(gainMonth.div(denom).times(100).toDecimalPlaces(2).toString())
        : null;
      const [yy, mm] = monthKey.split("-");
      const mIdx = Math.max(0, Math.min(11, Number(mm) - 1));
      monthlyGains.push({
        monthKey,
        label: `${MONTH_SHORT[mIdx]}/${(yy ?? "").slice(2)}`,
        startDateIso: startSnap.dateIso,
        endDateIso: endSnap.dateIso,
        gain: gainMonth.toFixed(2),
        returnPercent: retPct,
        status,
      });
    };

    const todayYm = todayIso.slice(0, 7);

    for (let i = 0; i < orderedMonths.length; i += 1) {
      const [currKey, currMonth] = orderedMonths[i]!;
      const prevEntry = i > 0 ? orderedMonths[i - 1] : null;
      const hasConsecutivePrev =
        prevEntry !== null && nextCalendarMonth(prevEntry[0]) === currKey;
      const prevEndsMonth =
        hasConsecutivePrev && isNearMonthEnd(prevEntry[1].last.dateIso);

      // Case 1: consecutive prior month ended near month-end -> clean boundary for currKey
      if (hasConsecutivePrev && prevEndsMonth) {
        const startSnap = prevEntry[1].last;
        const endSnap = currMonth.last;
        const isClosed =
          isNearMonthEnd(endSnap.dateIso) &&
          (currKey < todayYm ||
            (currKey === todayYm && isNearMonthEnd(todayIso)));
        computeMonthlyDietz(
          currKey,
          startSnap,
          endSnap,
          isClosed ? "closed" : "partial",
        );
        continue;
      }

      // Case 2: gap before currKey, first month, or prior snapshot was mid-month
      // NEVER attribute multi-month gains across a gap; only compute strictly intra-month if >= 2 points exist
      if (currMonth.first.dateIso < currMonth.last.dateIso) {
        const isClosed =
          isNearMonthStart(currMonth.first.dateIso) &&
          isNearMonthEnd(currMonth.last.dateIso) &&
          (currKey < todayYm ||
            (currKey === todayYm && isNearMonthEnd(todayIso)));
        computeMonthlyDietz(
          currKey,
          currMonth.first,
          currMonth.last,
          isClosed ? "closed" : "partial",
        );
      }
    }
  }

  // 2c. Per-position performance with explicit origin & period metadata
  const positionPerformance: Record<string, PositionPerformance> = {};
  for (const p of brlPositions) {
    const prof = toDecimal(p.amountProfit);
    const orig = toDecimal(p.amountOriginal);
    const rate12m = toDecimal(p.observedTwelveMonthRate);
    const hasMovs = (p.movements ?? []).length > 0;
    const posDateLabel = p.positionDate
      ? formatBrDayShort(isoDay(p.positionDate))
      : null;
    const purchDateLabel = p.purchaseDate
      ? formatBrDayShort(isoDay(p.purchaseDate))
      : null;

    if (prof !== null) {
      const base = orig && orig.gt(0) ? orig : p.decBalance.minus(prof);
      positionPerformance[p.id] = {
        gain: prof.toFixed(2),
        returnPercent: base.gt(0)
          ? Number(prof.div(base).times(100).toDecimalPlaces(2).toString())
          : null,
        source: "provider_profit",
        originLabel: "Acumulado · instituição",
        periodLabel: purchDateLabel
          ? `Desde ${purchDateLabel}${posDateLabel ? ` até ${posDateLabel}` : ""}`
          : posDateLabel
            ? `Posição em ${posDateLabel}`
            : "Acumulado informado pela instituição",
      };
    } else if (orig && orig.gt(0) && !hasMovs) {
      const g = p.decBalance.minus(orig);
      positionPerformance[p.id] = {
        gain: g.toFixed(2),
        returnPercent: Number(
          g.div(orig).times(100).toDecimalPlaces(2).toString(),
        ),
        source: "original_capital",
        originLabel: "vs. valor original",
        periodLabel: purchDateLabel
          ? `Aplicação em ${purchDateLabel}${posDateLabel ? ` · ref. ${posDateLabel}` : ""}`
          : posDateLabel
            ? `Referência em ${posDateLabel}`
            : "Diferença frente ao valor original",
      };
    } else if (rate12m !== null) {
      positionPerformance[p.id] = {
        gain: null,
        returnPercent: Number(rate12m.toDecimalPlaces(2).toString()),
        source: "provider_12m_rate",
        originLabel: "12 meses · instituição",
        periodLabel: posDateLabel
          ? `Janela de 12 meses até ${posDateLabel}`
          : "Rentabilidade de 12 meses informada pela instituição",
      };
    } else {
      positionPerformance[p.id] = {
        gain: null,
        returnPercent: null,
        source: "unavailable",
        originLabel: null,
        periodLabel: null,
      };
    }
  }

  // 3. Distribution by canonical class & institution
  const classMap = new Map<
    string,
    { label: string; amount: Decimal; count: number }
  >();
  const instMap = new Map<string, { amount: Decimal; count: number }>();

  for (const p of brlPositions) {
    const classKey = (p.type ?? "OTHER").toUpperCase();
    const label = investmentClassLabel(p.type ?? "");
    const curCls = classMap.get(classKey) ?? {
      label,
      amount: new Calc(0),
      count: 0,
    };
    curCls.amount = curCls.amount.plus(p.decBalance);
    curCls.count += 1;
    classMap.set(classKey, curCls);

    const instKey = p.institution || "Instituição não informada";
    const curInst = instMap.get(instKey) ?? { amount: new Calc(0), count: 0 };
    curInst.amount = curInst.amount.plus(p.decBalance);
    curInst.count += 1;
    instMap.set(instKey, curInst);
  }

  const byClass: AllocationSlice[] = [...classMap.entries()]
    .map(([key, v]) => ({
      key,
      label: v.label,
      amount: v.amount.toFixed(2),
      percent: totalBalanceDec.gt(0)
        ? Number(
            v.amount
              .div(totalBalanceDec)
              .times(100)
              .toDecimalPlaces(1)
              .toString(),
          )
        : 0,
      count: v.count,
    }))
    .sort((a, b) => Number(b.amount) - Number(a.amount));

  const byInstitution: AllocationSlice[] = [...instMap.entries()]
    .map(([inst, v]) => ({
      key: inst,
      label: inst,
      amount: v.amount.toFixed(2),
      percent: totalBalanceDec.gt(0)
        ? Number(
            v.amount
              .div(totalBalanceDec)
              .times(100)
              .toDecimalPlaces(1)
              .toString(),
          )
        : 0,
      count: v.count,
    }))
    .sort((a, b) => Number(b.amount) - Number(a.amount));

  // 4. Concentration (HHI)
  let hhi: number | null = null;
  let concentrationLevel: InvestmentsAnalyticsSummary["concentration"]["level"] =
    "unavailable";
  let topAsset: InvestmentsAnalyticsSummary["concentration"]["topAsset"] = null;
  let topInstitution: InvestmentsAnalyticsSummary["concentration"]["topInstitution"] =
    null;

  if (totalBalanceDec.gt(0) && brlPositions.length > 0) {
    let hhiSum = new Calc(0);
    const sortedPos = [...brlPositions].sort((a, b) =>
      b.decBalance.comparedTo(a.decBalance),
    );
    for (const p of sortedPos) {
      const sharePct = p.decBalance.div(totalBalanceDec).times(100);
      hhiSum = hhiSum.plus(sharePct.times(sharePct));
    }
    hhi = Math.round(Number(hhiSum.toFixed(0)));
    concentrationLevel =
      hhi >= 4000 ? "concentrated" : hhi >= 2000 ? "moderate" : "diversified";

    const firstPos = sortedPos[0]!;
    topAsset = {
      name: firstPos.name,
      amount: firstPos.decBalance.toFixed(2),
      percent: Number(
        firstPos.decBalance
          .div(totalBalanceDec)
          .times(100)
          .toDecimalPlaces(1)
          .toString(),
      ),
    };
    const firstInst = byInstitution[0];
    if (firstInst) {
      topInstitution = {
        name: firstInst.label,
        amount: firstInst.amount,
        percent: firstInst.percent,
      };
    }
  }

  // 5. Strict liquidity classification
  let confirmedImmediateDec = new Calc(0);
  let potentiallyWithdrawableDec = new Calc(0);
  let confirmedAtMaturityDec = new Calc(0);
  let uninformedDec = new Calc(0);

  const buckets: Record<MaturityBucketKey, { count: number; amount: Decimal }> =
    {
      upTo90Days: { count: 0, amount: new Calc(0) },
      upTo12Months: { count: 0, amount: new Calc(0) },
      over12Months: { count: 0, amount: new Calc(0) },
      noMaturity: { count: 0, amount: new Calc(0) },
    };
  const upcoming: MaturityItem[] = [];

  for (const p of brlPositions) {
    const cond = (p.liquidityCondition ?? "").toUpperCase().trim();
    const withdrawal = toDecimal(p.amountWithdrawal);
    const dueIso = p.dueDate ? isoDay(p.dueDate) : null;

    if (
      cond === "IMMEDIATE" ||
      cond === "DAILY" ||
      cond === "D0" ||
      cond === "D1"
    ) {
      const imm =
        withdrawal !== null && withdrawal.gte(0)
          ? Decimal.min(withdrawal, p.decBalance)
          : p.decBalance;
      confirmedImmediateDec = confirmedImmediateDec.plus(imm);
      const remainder = p.decBalance.minus(imm);
      if (remainder.gt(0)) {
        uninformedDec = uninformedDec.plus(remainder);
      }
    } else if (cond === "AT_MATURITY" || cond === "LOCKED") {
      confirmedAtMaturityDec = confirmedAtMaturityDec.plus(p.decBalance);
    } else if (withdrawal !== null && withdrawal.gt(0)) {
      const pot = Decimal.min(withdrawal, p.decBalance);
      potentiallyWithdrawableDec = potentiallyWithdrawableDec.plus(pot);
      const remainder = p.decBalance.minus(pot);
      if (remainder.gt(0)) {
        uninformedDec = uninformedDec.plus(remainder);
      }
    } else {
      uninformedDec = uninformedDec.plus(p.decBalance);
    }

    if (dueIso && dueIso >= todayIso) {
      const daysRemaining = Math.max(
        0,
        Math.round(
          (p.dueDate!.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
        ),
      );
      const bucket: Exclude<MaturityBucketKey, "noMaturity"> =
        dueIso <= in90DaysIso
          ? "upTo90Days"
          : dueIso <= in365DaysIso
            ? "upTo12Months"
            : "over12Months";
      buckets[bucket].count += 1;
      buckets[bucket].amount = buckets[bucket].amount.plus(p.decBalance);
      upcoming.push({
        id: p.id,
        name: p.name,
        institution: p.institution,
        dueDateIso: dueIso,
        daysRemaining,
        balance: p.decBalance.toFixed(2),
        bucket,
      });
    } else {
      buckets.noMaturity.count += 1;
      buckets.noMaturity.amount = buckets.noMaturity.amount.plus(p.decBalance);
    }
  }

  upcoming.sort((a, b) => a.dueDateIso.localeCompare(b.dueDateIso));

  return {
    currency: "BRL",
    totalBalance,
    includedPositions: brlPositions.length,
    totalPositions: positions.length,
    closedPositions: closedBrlPositions.length,
    staleOrUnavailablePositions,
    foreignCurrencyPositions,
    foreignExposure,
    capitalSource,
    movementsCoverSnapshotWindow,
    contributedTotal,
    redeemedTotal,
    netInvestedCapital,
    originalCapitalTotal,
    originalCapitalCoverageCount,
    periodNetFlows,
    incomeDistributionsTotal: movIncome.gt(0) ? movIncome.toFixed(2) : null,
    feesAndTaxesTotal: movFeesTaxes.gt(0) ? movFeesTaxes.toFixed(2) : null,
    internalTransfersCount,
    capitalCoverageCount,
    nominalGain,
    returnPercent,
    returnWindow,
    returnMethodology,
    returnLimitationNote,
    evolution,
    monthlyGains,
    monthlyGainsGaps,
    positionPerformance,
    byClass,
    byInstitution,
    concentration: {
      hhi,
      level: concentrationLevel,
      topAsset,
      topInstitution,
    },
    liquidity: {
      confirmedImmediateAmount: confirmedImmediateDec.toFixed(2),
      potentiallyWithdrawableAmount: potentiallyWithdrawableDec.toFixed(2),
      confirmedAtMaturityAmount: confirmedAtMaturityDec.toFixed(2),
      uninformedAmount: uninformedDec.toFixed(2),
      confirmedImmediatePercent: totalBalanceDec.gt(0)
        ? Number(
            confirmedImmediateDec
              .div(totalBalanceDec)
              .times(100)
              .toDecimalPlaces(1)
              .toString(),
          )
        : 0,
    },
    maturities: {
      buckets: {
        upTo90Days: {
          count: buckets.upTo90Days.count,
          amount: buckets.upTo90Days.amount.toFixed(2),
        },
        upTo12Months: {
          count: buckets.upTo12Months.count,
          amount: buckets.upTo12Months.amount.toFixed(2),
        },
        over12Months: {
          count: buckets.over12Months.count,
          amount: buckets.over12Months.amount.toFixed(2),
        },
        noMaturity: {
          count: buckets.noMaturity.count,
          amount: buckets.noMaturity.amount.toFixed(2),
        },
      },
      upcoming: upcoming.slice(0, 8),
    },
  };
}
