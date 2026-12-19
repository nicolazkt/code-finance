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

export type InvestmentPositionAnalyticsInput = {
  id: string;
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
  dueDate?: Date | null;
  positionDate?: Date | null;
  indexer?: string | null;
  contractedRate?: { toString(): string } | string | null;
  fixedAnnualRate?: { toString(): string } | string | null;
  observedTwelveMonthRate?: { toString(): string } | string | null;
  /** True only when the INVESTMENT_TRANSACTIONS checkpoint is explicitly AVAILABLE and complete for this position */
  movementsHistoryComplete?: boolean;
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
  /** Only populated when movements history is proven complete */
  cumulativeNetCapital: string | null;
  /** Only populated when cumulativeNetCapital is proven */
  cumulativeGain: string | null;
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
  /** Fluxos financeiros classificados */
  capitalSource: CapitalSource;
  movementsCoverageComplete: boolean;
  contributedTotal: string | null;
  redeemedTotal: string | null;
  netInvestedCapital: string | null;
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

/**
 * Pure domain analytics engine for Investments 2.0.
 *
 * Financial integrity guarantees:
 * - Uses the exact same canonical inclusion predicate as `investmentPortfolio`.
 * - Never treats the mere existence of movements as proof of complete history.
 * - Never counts contributions or internal transfers as profit.
 * - Never invents historical values or retrofitted snapshots.
 * - Never assumes immediate liquidity solely from `amountWithdrawal`, nor lockup solely from `dueDate`.
 */
export function analyzeInvestmentsPortfolio(input: {
  positions: InvestmentPositionAnalyticsInput[];
  today: Date;
  /** Observed portfolio snapshots (ordered ascending or unordered) */
  historyPoints?: ObservedHistoryPoint[];
}): InvestmentsAnalyticsSummary {
  const { positions, today, historyPoints = [] } = input;
  const todayIso = isoDay(today);
  const in90DaysIso = isoDay(addDays(today, 90));
  const in365DaysIso = isoDay(addDays(today, 365));

  const brlPositions: Array<
    InvestmentPositionAnalyticsInput & { decBalance: Decimal }
  > = [];
  let closedPositions = 0;
  let staleOrUnavailablePositions = 0;
  let foreignCurrencyPositions = 0;
  const foreignMap = new Map<string, { total: Decimal; count: number }>();

  for (const pos of positions) {
    if (isClosedInvestmentStatus(pos.status)) {
      closedPositions += 1;
      continue;
    }

    const cur = (pos.currency ?? "").toUpperCase();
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

  // 1. Classify movements across included BRL positions
  let movContributed = new Calc(0);
  let movRedeemed = new Calc(0);
  let movIncome = new Calc(0);
  let movFeesTaxes = new Calc(0);
  let internalTransfersCount = 0;
  let positionsWithCompleteMovements = 0;
  const externalFlows: Array<{
    date: Date;
    dateIso: string;
    signed: Decimal;
  }> = [];

  let origCapital = new Calc(0);
  let positionsWithOriginal = 0;

  let providerProfit = new Calc(0);
  let positionsWithProfit = 0;

  for (const p of brlPositions) {
    if (p.movementsHistoryComplete === true) {
      positionsWithCompleteMovements += 1;
    }

    const movs = (p.movements ?? []).filter(
      (m) => !m.currency || m.currency.toUpperCase() === "BRL",
    );
    for (const m of movs) {
      const kind = classifyInvestmentMovement(m);
      if (kind === "transfer_or_reinvestment") {
        internalTransfersCount += 1;
        continue;
      }
      const val = toDecimal(m.netAmount) ?? toDecimal(m.amount);
      if (!val || val.isZero()) continue;
      const absVal = val.abs();

      if (kind === "contribution") {
        movContributed = movContributed.plus(absVal);
        externalFlows.push({
          date: m.movementDate,
          dateIso: isoDay(m.movementDate),
          signed: absVal,
        });
      } else if (kind === "redemption") {
        movRedeemed = movRedeemed.plus(absVal);
        externalFlows.push({
          date: m.movementDate,
          dateIso: isoDay(m.movementDate),
          signed: absVal.negated(),
        });
      } else if (kind === "income") {
        movIncome = movIncome.plus(absVal);
      } else if (kind === "fee_or_tax") {
        movFeesTaxes = movFeesTaxes.plus(absVal);
      }
    }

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

  const movementsCoverageComplete =
    hasTotal && positionsWithCompleteMovements === brlPositions.length;

  // Sort observed snapshots ascending
  const sortedSnapshots = [...historyPoints]
    .filter((pt) => toDecimal(pt.totalBalance) !== null)
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  let capitalSource: CapitalSource = "unavailable";
  let contributedTotal: string | null = null;
  let redeemedTotal: string | null = null;
  let netInvestedCapital: string | null = null;
  let capitalCoverageCount = 0;

  let nominalGain: string | null = null;
  let returnPercent: number | null = null;
  let returnWindow: { fromIso: string; toIso: string } | null = null;
  let returnMethodology: InvestmentsAnalyticsSummary["returnMethodology"] =
    "unavailable";
  let returnLimitationNote =
    "Histórico de movimentações e snapshots ainda incompleto para calcular rentabilidade descontando aportes com rigor.";

  if (movementsCoverageComplete && externalFlows.length > 0) {
    capitalSource = "movements";
    capitalCoverageCount = brlPositions.length;
    contributedTotal = movContributed.toFixed(2);
    redeemedTotal = movRedeemed.toFixed(2);
    const netFlowsTotal = movContributed.minus(movRedeemed);
    netInvestedCapital = netFlowsTotal.toFixed(2);

    // Modified Dietz requires proven start & end valuation + dated external flows
    if (sortedSnapshots.length >= 2) {
      const startSnap = sortedSnapshots[0]!;
      const endSnap = sortedSnapshots[sortedSnapshots.length - 1]!;
      const vStart = toDecimal(startSnap.totalBalance)!;
      const vEnd = toDecimal(endSnap.totalBalance)!;
      const startMs = new Date(`${startSnap.dateIso}T00:00:00Z`).getTime();
      const endMs = new Date(`${endSnap.dateIso}T00:00:00Z`).getTime();
      const spanMs = endMs - startMs;

      if (spanMs > 0) {
        const windowFlows = externalFlows.filter(
          (f) => f.dateIso > startSnap.dateIso && f.dateIso <= endSnap.dateIso,
        );
        let netWindowFlow = new Calc(0);
        let weightedWindowFlow = new Calc(0);
        for (const f of windowFlows) {
          netWindowFlow = netWindowFlow.plus(f.signed);
          const weight = Math.max(
            0,
            Math.min(1, (endMs - f.date.getTime()) / spanMs),
          );
          weightedWindowFlow = weightedWindowFlow.plus(f.signed.times(weight));
        }

        const gainDec = vEnd.minus(vStart).minus(netWindowFlow);
        const denom = vStart.plus(weightedWindowFlow);
        nominalGain = gainDec.toFixed(2);
        returnWindow = { fromIso: startSnap.dateIso, toIso: endSnap.dateIso };

        if (denom.gt(0)) {
          returnPercent = Number(
            gainDec.div(denom).times(100).toDecimalPlaces(2).toString(),
          );
          returnMethodology = "modified_dietz";
          returnLimitationNote = `Rentabilidade Modified Dietz calculada entre snapshots comprovados (${startSnap.dateIso} a ${endSnap.dateIso}), descontando aportes e resgates externos e excluindo transferências internas.`;
        }
      }
    } else if (movContributed.gt(0) && closedPositions === 0) {
      // No multi-day snapshots yet, but movements history is proven complete from inception
      const sortedFlows = [...externalFlows].sort(
        (a, b) => a.date.getTime() - b.date.getTime(),
      );
      const firstFlow = sortedFlows[0]!;
      const firstMs = firstFlow.date.getTime();
      const endMs = Math.max(today.getTime(), firstMs + 86_400_000);
      const spanMs = Math.max(86_400_000, endMs - firstMs);

      let weightedCapital = new Calc(0);
      for (const f of sortedFlows) {
        const weight = Math.max(
          0,
          Math.min(1, (endMs - f.date.getTime()) / spanMs),
        );
        weightedCapital = weightedCapital.plus(f.signed.times(weight));
      }

      const gainDec = totalBalanceDec.minus(netFlowsTotal);
      nominalGain = gainDec.toFixed(2);
      returnWindow = { fromIso: firstFlow.dateIso, toIso: todayIso };
      const denom = weightedCapital.gt(0) ? weightedCapital : netFlowsTotal;
      if (denom.gt(0)) {
        returnPercent = Number(
          gainDec.div(denom).times(100).toDecimalPlaces(2).toString(),
        );
        returnMethodology = "modified_dietz";
        returnLimitationNote = `Rentabilidade Modified Dietz desde o primeiro aporte comprovado (${firstFlow.dateIso} a ${todayIso}), descontando aportes/resgates e excluindo transferências internas.`;
      }
    }
  } else if (hasTotal && positionsWithOriginal > 0) {
    capitalSource = "original_amount";
    capitalCoverageCount = positionsWithOriginal;
    contributedTotal = origCapital.toFixed(2);
    netInvestedCapital = origCapital.toFixed(2);

    if (
      positionsWithOriginal === brlPositions.length &&
      origCapital.gt(0) &&
      externalFlows.length === 0
    ) {
      const gainDec = totalBalanceDec.minus(origCapital);
      nominalGain = gainDec.toFixed(2);
      returnPercent = Number(
        gainDec.div(origCapital).times(100).toDecimalPlaces(2).toString(),
      );
      returnMethodology = "original_capital";
      returnLimitationNote =
        "Calculado pela diferença entre saldo atual e valor original aplicado (amountOriginal), sem histórico completo de movimentações intermediárias.";
    } else {
      returnLimitationNote =
        externalFlows.length > 0
          ? "Há movimentações parciais sem cobertura completa de histórico; a rentabilidade percentual é omitida para evitar confundir aportes com rendimento."
          : `Apenas ${positionsWithOriginal} de ${brlPositions.length} posições em reais informam valor original aplicado; a rentabilidade consolidada exige cobertura completa.`;
    }
  } else if (
    hasTotal &&
    positionsWithProfit === brlPositions.length &&
    externalFlows.length === 0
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
      "Baseado no rendimento acumulado informado pela instituição (amountProfit), sem histórico detalhado de aportes.";
  }

  // 2. Evolution series built strictly from real observed snapshots (never fabricated)
  const evolution: PortfolioEvolutionPoint[] = sortedSnapshots.map((pt) => {
    if (!movementsCoverageComplete || externalFlows.length === 0) {
      return {
        dateIso: pt.dateIso,
        patrimony: toDecimal(pt.totalBalance)!.toFixed(2),
        cumulativeNetCapital: null,
        cumulativeGain: null,
      };
    }
    let cumCapital = new Calc(0);
    for (const f of externalFlows) {
      if (f.dateIso <= pt.dateIso) {
        cumCapital = cumCapital.plus(f.signed);
      }
    }
    const pat = toDecimal(pt.totalBalance)!;
    return {
      dateIso: pt.dateIso,
      patrimony: pat.toFixed(2),
      cumulativeNetCapital: cumCapital.toFixed(2),
      cumulativeGain: pat.minus(cumCapital).toFixed(2),
    };
  });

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

  // 5. Strict liquidity classification (never infer immediate from amountWithdrawal alone, nor lockup from dueDate alone)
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
      // Even if dueDate exists, without explicit liquidityCondition we classify as uninformed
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
    closedPositions,
    staleOrUnavailablePositions,
    foreignCurrencyPositions,
    foreignExposure,
    capitalSource,
    movementsCoverageComplete,
    contributedTotal,
    redeemedTotal,
    netInvestedCapital,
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
