import { Decimal } from "decimal.js";
import { classifyInvestmentMovement } from "./investments-analytics.mts";
import { addDays, isoDay, movementDate } from "./values.mts";

export type DailyCdiRateInput = {
  dateIso: string;
  /** Daily percentage rate from BCB SGS 12 (e.g. "0.055131" = 0.055131%/day). */
  dailyPercent: string;
};

export type CdbRetrospectivePositionInput = {
  id: string;
  type: string | null;
  subtype: string | null;
  status: string | null;
  currency: string | null;
  indexer: string | null;
  contractedRate: { toString(): string } | string | null;
  fixedAnnualRate: { toString(): string } | string | null;
  amountOriginal: { toString(): string } | string | null;
  balance: { toString(): string } | string | null;
  positionDate: Date | null;
  purchaseDate: Date | null;
  dueDate: Date | null;
  movements: {
    movementDate: Date;
    originalType: string | null;
    movementType: string | null;
    currency: string | null;
    amount: { toString(): string } | string | null;
    netAmount: { toString(): string } | string | null;
  }[];
  snapshots?: {
    observedOn: Date;
    balance: { toString(): string } | string | null;
    positionDate: Date | null;
  }[];
};

export type EstimatedEvolutionPoint = {
  dateIso: string;
  estimatedPatrimony: string;
  estimatedCapital: string;
};

export type EstimatedMonthlyGainPoint = {
  monthKey: string;
  label: string;
  startDateIso: string;
  endDateIso: string;
  gain: string;
  returnPercent: number | null;
  status: "estimated_closed" | "estimated_partial";
};

export type CdbRetrospectiveCalibration = {
  eligibleCount: number;
  calibratedCount: number;
  calibratedActiveCount: number;
  calibratedClosedCount: number;
  excludedCount: number;
  maxBalanceErrorPct: number | null;
  maxYieldErrorPct: number | null;
  fromIso: string | null;
  toIso: string | null;
  latestCdiIso: string | null;
  basisLabel: string;
  hasPreWindowPositions: boolean;
};

export type CdbRetrospectiveResult = {
  available: boolean;
  evolution: EstimatedEvolutionPoint[];
  monthlyGains: EstimatedMonthlyGainPoint[];
  calibration: CdbRetrospectiveCalibration;
};

// Official Brazilian regressive IOF table (% of yield withheld for days held 1..29; 0% from day 30)
const IOF_TABLE_PCT = [
  96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36,
  33, 30, 26, 23, 20, 16, 13, 10, 6, 3,
] as const;

const MONTH_ABBR = [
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
] as const;

const ACTIVE_MAX_BALANCE_ERROR_PCT = 0.5;
const ACTIVE_MAX_YIELD_ERROR_PCT = 5.0;
const CLOSED_MAX_BALANCE_ERROR_PCT = 1.0;
const CLOSED_MAX_YIELD_ERROR_PCT = 10.0;
const SMALL_YIELD_THRESHOLD = new Decimal("1.00");
const SMALL_YIELD_ABS_TOLERANCE = new Decimal("0.50");

function toDec(
  value: { toString(): string } | string | null | undefined,
): Decimal | null {
  if (value === null || value === undefined) return null;
  try {
    const d = new Decimal(value.toString().trim());
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

export function brazilianIofRate(daysHeld: number): Decimal {
  if (daysHeld <= 0) return new Decimal("0.96");
  if (daysHeld >= 30) return new Decimal(0);
  return new Decimal(IOF_TABLE_PCT[daysHeld - 1]!).div(100);
}

export function brazilianFixedIncomeIrRate(daysHeld: number): Decimal {
  if (daysHeld <= 180) return new Decimal("0.225");
  if (daysHeld <= 360) return new Decimal("0.20");
  if (daysHeld <= 720) return new Decimal("0.175");
  return new Decimal("0.15");
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = movementDate(fromIso).getTime();
  const b = movementDate(toIso).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function monthLabel(ym: string): string {
  const [yy, mm] = ym.split("-");
  const idx = Number(mm) - 1;
  return yy && idx >= 0 && idx < 12 ? `${MONTH_ABBR[idx]}/${yy.slice(2)}` : ym;
}

function lastDayOfMonthIso(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  return isoDay(new Date(Date.UTC(y, m, 0)));
}

function firstDayOfMonthIso(ym: string): string {
  return `${ym}-01`;
}

function nextMonthKey(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

function applyBrazilianTax(
  gross: Decimal,
  principal: Decimal,
  daysHeld: number,
): Decimal {
  const grossYield = Decimal.max(new Decimal(0), gross.minus(principal));
  if (grossYield.lte(0)) return gross;
  const iof = grossYield.times(brazilianIofRate(daysHeld));
  const afterIof = grossYield.minus(iof);
  const ir = afterIof.times(brazilianFixedIncomeIrRate(daysHeld));
  return principal.plus(afterIof.minus(ir));
}

type ValuationBasis = "net" | "gross";
type RedemptionMode = "remaining_original" | "initial_original";

type SimulatedPosition = {
  id: string;
  purchaseIso: string;
  endIso: string;
  closed: boolean;
  basis: ValuationBasis;
  balanceErrorPct: number;
  yieldErrorPct: number;
  /** Evaluates estimated value and remaining principal on any calendar date ISO. */
  valueAt(dateIso: string): { value: Decimal; principal: Decimal };
  /** External cash flows (+contribution, -redemption) on exact ISO dates. */
  flows: { dateIso: string; amount: Decimal }[];
};

function buildCdiLookup(rates: readonly DailyCdiRateInput[]) {
  const sorted = [...rates].sort((a, b) => a.dateIso.localeCompare(b.dateIso));
  const dates: string[] = [];
  const rateByDay = new Map<string, Decimal>();
  for (const r of sorted) {
    const dec = toDec(r.dailyPercent);
    if (!dec || dec.lt(0)) continue;
    if (rateByDay.has(r.dateIso)) continue;
    dates.push(r.dateIso);
    rateByDay.set(r.dateIso, dec.div(100));
  }
  return { dates, rateByDay };
}

/**
 * Computes the cumulative ANBIMA `[startIso, endIso)` compounding factor
 * for a given % of CDI across all business days `startIso <= d < endIso`.
 */
function buildPositionTimeline({
  purchaseIso,
  endIso,
  ratePct,
  initialPrincipal,
  remainingOriginal,
  sells,
  mode,
  basis,
  closedOnFinalSell,
  cdiDates,
  cdiRateByDay,
}: {
  purchaseIso: string;
  endIso: string;
  ratePct: Decimal;
  initialPrincipal: Decimal;
  remainingOriginal: Decimal;
  sells: { day: string; amount: Decimal }[];
  mode: RedemptionMode;
  basis: ValuationBasis;
  closedOnFinalSell: boolean;
  cdiDates: string[];
  cdiRateByDay: Map<string, Decimal>;
}) {
  const multiplier = ratePct.div(100);
  const sellByDay = new Map<string, Decimal>();
  for (const s of sells) {
    sellByDay.set(
      s.day,
      (sellByDay.get(s.day) ?? new Decimal(0)).plus(s.amount),
    );
  }
  const totalSellAmount = sells.reduce(
    (acc, s) => acc.plus(s.amount),
    new Decimal(0),
  );
  const totalRedeemedPrincipal = Decimal.max(
    new Decimal(0),
    initialPrincipal.minus(remainingOriginal),
  );

  // Collect all key dates: every CDI business day in [purchaseIso, endIso] plus purchaseIso, sell days, and endIso
  const keyDateSet = new Set<string>([purchaseIso, endIso]);
  for (const d of cdiDates) {
    if (d >= purchaseIso && d <= endIso) keyDateSet.add(d);
  }
  for (const s of sells) {
    if (s.day >= purchaseIso && s.day <= endIso) keyDateSet.add(s.day);
  }
  const timelineDates = [...keyDateSet].sort();

  let gross = initialPrincipal;
  let principal = initialPrincipal;
  const states: {
    dateIso: string;
    gross: Decimal;
    principal: Decimal;
    value: Decimal;
  }[] = [];
  const flows: { dateIso: string; amount: Decimal }[] = [
    { dateIso: purchaseIso, amount: initialPrincipal },
  ];

  // Record initial state at purchaseIso (before accrual on purchaseIso completes for next day)
  const finalSellDay =
    closedOnFinalSell && sells.length > 0 ? sells[sells.length - 1]!.day : null;

  for (let i = 0; i < timelineDates.length; i += 1) {
    const d = timelineDates[i]!;

    // First, evaluate position value AT start of day `d` (which reflects ANBIMA [purchaseIso, d) accrual)
    const held = daysBetweenIso(purchaseIso, d);
    const valBeforeFlow =
      basis === "net" ? applyBrazilianTax(gross, principal, held) : gross;

    // Apply any redemption occurring on day `d`
    const sellAmt = sellByDay.get(d);
    if (sellAmt && sellAmt.gt(0) && gross.gt(0)) {
      if (finalSellDay && d === finalSellDay) {
        // Full closure on final sell date: realized outflow equals the position's full value at `d`
        flows.push({ dateIso: d, amount: valBeforeFlow.neg() });
        gross = new Decimal(0);
        principal = new Decimal(0);
      } else if (
        mode === "remaining_original" &&
        totalRedeemedPrincipal.gt(0) &&
        totalSellAmount.gt(0)
      ) {
        // Proportional principal reduction reconciled directly to remaining `amountOriginal`
        const principalDrop = totalRedeemedPrincipal.times(
          sellAmt.div(totalSellAmount),
        );
        const share = principal.gt(0)
          ? Decimal.min(new Decimal(1), principalDrop.div(principal))
          : new Decimal(1);
        const cashOut = valBeforeFlow.times(share);
        flows.push({ dateIso: d, amount: cashOut.neg() });
        gross = gross.times(new Decimal(1).minus(share));
        principal = Decimal.max(new Decimal(0), principal.minus(principalDrop));
      } else {
        // Pro-rata reduction using the redemption amount against current net/gross value
        const share = valBeforeFlow.gt(0)
          ? Decimal.min(new Decimal(1), sellAmt.div(valBeforeFlow))
          : new Decimal(1);
        const cashOut = valBeforeFlow.times(share);
        flows.push({ dateIso: d, amount: cashOut.neg() });
        gross = gross.times(new Decimal(1).minus(share));
        principal = principal.times(new Decimal(1).minus(share));
      }
    }

    const valAfterFlow = gross.lte(0)
      ? new Decimal(0)
      : basis === "net"
        ? applyBrazilianTax(gross, principal, held)
        : gross;

    states.push({
      dateIso: d,
      gross,
      principal,
      value: valAfterFlow,
    });

    // Accrue day `d`'s CDI rate forward to the next day (implements exact half-open [purchaseIso, targetDate))
    const cdiRate = cdiRateByDay.get(d);
    if (cdiRate && gross.gt(0) && d < endIso) {
      gross = gross.times(new Decimal(1).plus(cdiRate.times(multiplier)));
    }
  }

  function valueAt(targetIso: string): { value: Decimal; principal: Decimal } {
    if (targetIso < purchaseIso) {
      return { value: new Decimal(0), principal: new Decimal(0) };
    }
    if (closedOnFinalSell && finalSellDay && targetIso >= finalSellDay) {
      return { value: new Decimal(0), principal: new Decimal(0) };
    }
    // Binary search for latest state <= targetIso
    let lo = 0;
    let hi = states.length - 1;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (states[mid]!.dateIso <= targetIso) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const st = states[best]!;
    if (st.gross.lte(0)) {
      return { value: new Decimal(0), principal: new Decimal(0) };
    }
    // Re-evaluate tax on exact calendar `targetIso` (captures weekend/holiday IOF/IR step-downs accurately!)
    const held = daysBetweenIso(purchaseIso, targetIso);
    const val =
      basis === "net"
        ? applyBrazilianTax(st.gross, st.principal, held)
        : st.gross;
    return { value: val, principal: st.principal };
  }

  return { states, flows, valueAt };
}

function evaluateCalibrationError({
  estimatedValue,
  observedValue,
  principal,
  maxBalanceErrorPct,
  maxYieldErrorPct,
}: {
  estimatedValue: Decimal;
  observedValue: Decimal;
  principal: Decimal;
  maxBalanceErrorPct: number;
  maxYieldErrorPct: number;
}): { ok: boolean; balanceErrorPct: number; yieldErrorPct: number } {
  if (observedValue.lte(0)) {
    return { ok: false, balanceErrorPct: 100, yieldErrorPct: 100 };
  }
  const balanceErrorPct = estimatedValue
    .minus(observedValue)
    .abs()
    .div(observedValue)
    .times(100)
    .toNumber();

  const obsYield = observedValue.minus(principal);
  const estYield = estimatedValue.minus(principal);
  let yieldErrorPct: number;
  let yieldOk: boolean;
  if (obsYield.gt(SMALL_YIELD_THRESHOLD)) {
    yieldErrorPct = estYield
      .minus(obsYield)
      .abs()
      .div(obsYield)
      .times(100)
      .toNumber();
    yieldOk = yieldErrorPct <= maxYieldErrorPct;
  } else if (obsYield.gte(0)) {
    const absDiff = estYield.minus(obsYield).abs();
    yieldOk = absDiff.lte(SMALL_YIELD_ABS_TOLERANCE);
    yieldErrorPct = obsYield.gt(0)
      ? Math.min(100, absDiff.div(obsYield).times(100).toNumber())
      : 0;
  } else {
    yieldOk = false;
    yieldErrorPct = 100;
  }

  return {
    ok: balanceErrorPct <= maxBalanceErrorPct && yieldOk,
    balanceErrorPct: Number(balanceErrorPct.toFixed(4)),
    yieldErrorPct: Number(yieldErrorPct.toFixed(2)),
  };
}

function calibrateSingleCdb(
  pos: CdbRetrospectivePositionInput,
  cdiDates: string[],
  cdiRateByDay: Map<string, Decimal>,
  latestCdiIso: string,
  targetEndIso: string,
): SimulatedPosition | null {
  if (
    (pos.currency ?? "").toUpperCase() !== "BRL" ||
    (pos.type ?? "").toUpperCase() !== "FIXED_INCOME" ||
    (pos.subtype ?? "").toUpperCase() !== "CDB" ||
    (pos.indexer ?? "").toUpperCase() !== "CDI"
  ) {
    return null;
  }

  const fixedRate = toDec(pos.fixedAnnualRate);
  if (fixedRate && !fixedRate.isZero()) return null;

  const ratePct = toDec(pos.contractedRate);
  const origAmount = toDec(pos.amountOriginal);
  const purchaseIso = pos.purchaseDate ? isoDay(pos.purchaseDate) : null;
  if (!ratePct || ratePct.lte(0) || !purchaseIso) {
    return null;
  }
  if (cdiDates.length === 0 || purchaseIso > latestCdiIso) return null;
  // Require CDI series to actually start on or before purchaseIso (no missing initial CDI days!)
  const firstCdiIso = cdiDates[0]!;
  if (firstCdiIso > isoDay(addDays(movementDate(purchaseIso), 4))) {
    return null;
  }

  const buys: { day: string; amount: Decimal }[] = [];
  const sells: { day: string; amount: Decimal }[] = [];
  for (const m of pos.movements) {
    if (m.currency && m.currency.toUpperCase() !== "BRL") continue;
    const kind = classifyInvestmentMovement({
      movementDate: m.movementDate,
      originalType: m.originalType,
      movementType: m.movementType,
      currency: m.currency,
      amount: m.amount,
      netAmount: m.netAmount,
    });
    const amt = toDec(m.netAmount ?? m.amount)?.abs();
    if (!amt || amt.lte(0)) continue;
    const day = isoDay(m.movementDate);
    if (kind === "contribution") buys.push({ day, amount: amt });
    else if (kind === "redemption") sells.push({ day, amount: amt });
  }
  sells.sort((a, b) => a.day.localeCompare(b.day));

  const isClosed = pos.status === "TOTAL_WITHDRAWAL";
  const buyTotal = buys.reduce((acc, b) => acc.plus(b.amount), new Decimal(0));
  const hasPositiveOrig = Boolean(origAmount && origAmount.gt(0));
  if (!isClosed && !hasPositiveOrig) return null;
  if (isClosed && !hasPositiveOrig && buyTotal.lte(0)) return null;

  // === CLOSED / MATURED POSITION CALIBRATION ===
  if (isClosed) {
    if (sells.length === 0) return null;
    const finalSell = sells[sells.length - 1]!;
    if (finalSell.day < purchaseIso || finalSell.day > latestCdiIso)
      return null;

    const startPrincipals: Decimal[] = [];
    if (buyTotal.gt(0)) startPrincipals.push(buyTotal);
    if (hasPositiveOrig && origAmount && !origAmount.eq(buyTotal)) {
      startPrincipals.push(origAmount);
    }
    let bestCandidate: SimulatedPosition | null = null;
    let bestScore = Infinity;

    for (const startPrincipal of startPrincipals) {
      for (const basis of ["net", "gross"] as const) {
        // Compute pre-redemption value right at finalSell.day
        const priorSells = sells.slice(0, -1);
        const simBeforeClose = buildPositionTimeline({
          purchaseIso,
          endIso: finalSell.day,
          ratePct,
          initialPrincipal: startPrincipal,
          remainingOriginal: origAmount ?? new Decimal(0),
          sells: priorSells,
          mode: "initial_original",
          basis,
          closedOnFinalSell: false,
          cdiDates,
          cdiRateByDay,
        });
        const atClose = simBeforeClose.valueAt(finalSell.day);
        const err = evaluateCalibrationError({
          estimatedValue: atClose.value,
          observedValue: finalSell.amount,
          principal: atClose.principal,
          maxBalanceErrorPct: CLOSED_MAX_BALANCE_ERROR_PCT,
          maxYieldErrorPct: CLOSED_MAX_YIELD_ERROR_PCT,
        });
        if (!err.ok) continue;
        const score = err.balanceErrorPct + err.yieldErrorPct * 0.1;
        if (score < bestScore) {
          bestScore = score;
          const fullSim = buildPositionTimeline({
            purchaseIso,
            endIso: finalSell.day,
            ratePct,
            initialPrincipal: startPrincipal,
            remainingOriginal: new Decimal(0),
            sells,
            mode: "initial_original",
            basis,
            closedOnFinalSell: true,
            cdiDates,
            cdiRateByDay,
          });
          bestCandidate = {
            id: pos.id,
            purchaseIso,
            endIso: finalSell.day,
            closed: true,
            basis,
            balanceErrorPct: err.balanceErrorPct,
            yieldErrorPct: err.yieldErrorPct,
            valueAt: fullSim.valueAt,
            flows: fullSim.flows,
          };
        }
      }
    }
    return bestCandidate;
  }

  // === ACTIVE POSITION CALIBRATION ===
  // Choose the latest observed snapshot with positionDate <= latestCdiIso so CDI covers 100% of business days
  let calibDateIso: string | null = null;
  let calibObsBalance: Decimal | null = null;
  const sortedSnaps = [...(pos.snapshots ?? [])].sort(
    (a, b) => b.observedOn.getTime() - a.observedOn.getTime(),
  );
  for (const s of sortedSnaps) {
    const b = toDec(s.balance);
    const pd = s.positionDate ? isoDay(s.positionDate) : null;
    if (b && b.gt(0) && pd && pd >= purchaseIso && pd <= latestCdiIso) {
      calibDateIso = pd;
      calibObsBalance = b;
      break;
    }
  }
  if (!calibDateIso || !calibObsBalance) {
    const pd = pos.positionDate ? isoDay(pos.positionDate) : null;
    const b = toDec(pos.balance);
    if (b && b.gt(0) && pd && pd >= purchaseIso && pd <= latestCdiIso) {
      calibDateIso = pd;
      calibObsBalance = b;
    }
  }
  if (!calibDateIso || !calibObsBalance) return null;

  const endIso = targetEndIso <= latestCdiIso ? targetEndIso : latestCdiIso;
  const simEndIso = endIso >= calibDateIso ? endIso : calibDateIso;

  const activeOrigAmount = origAmount!;
  const modes: { startPrincipal: Decimal; mode: RedemptionMode }[] =
    sells.length > 0 && buyTotal.gt(activeOrigAmount)
      ? [
          { startPrincipal: buyTotal, mode: "remaining_original" },
          { startPrincipal: buyTotal, mode: "initial_original" },
          { startPrincipal: activeOrigAmount, mode: "initial_original" },
        ]
      : [{ startPrincipal: activeOrigAmount, mode: "initial_original" }];

  let bestCandidate: SimulatedPosition | null = null;
  let bestScore = Infinity;

  for (const { startPrincipal, mode } of modes) {
    for (const basis of ["net", "gross"] as const) {
      const sim = buildPositionTimeline({
        purchaseIso,
        endIso: simEndIso,
        ratePct,
        initialPrincipal: startPrincipal,
        remainingOriginal: activeOrigAmount,
        sells,
        mode,
        basis,
        closedOnFinalSell: false,
        cdiDates,
        cdiRateByDay,
      });
      const atCalib = sim.valueAt(calibDateIso);
      const err = evaluateCalibrationError({
        estimatedValue: atCalib.value,
        observedValue: calibObsBalance,
        principal: atCalib.principal,
        maxBalanceErrorPct: ACTIVE_MAX_BALANCE_ERROR_PCT,
        maxYieldErrorPct: ACTIVE_MAX_YIELD_ERROR_PCT,
      });
      if (!err.ok) continue;
      const score = err.balanceErrorPct + err.yieldErrorPct * 0.1;
      if (score < bestScore) {
        bestScore = score;
        bestCandidate = {
          id: pos.id,
          purchaseIso,
          endIso: simEndIso,
          closed: false,
          basis,
          balanceErrorPct: err.balanceErrorPct,
          yieldErrorPct: err.yieldErrorPct,
          valueAt: sim.valueAt,
          flows: sim.flows,
        };
      }
    }
  }

  return bestCandidate;
}

function sampleSeriesDates(
  fromIso: string,
  toIso: string,
  anchorDates: Set<string>,
): string[] {
  const chosen = new Set<string>([fromIso, toIso]);
  const totalDays = daysBetweenIso(fromIso, toIso);
  const stepDays = totalDays <= 45 ? 3 : totalDays <= 180 ? 7 : 14;

  let cur = movementDate(fromIso);
  const end = movementDate(toIso);
  while (cur <= end) {
    chosen.add(isoDay(cur));
    cur = addDays(cur, stepDays);
  }

  // Always include calendar month-ends and explicit movement / boundary dates
  let ym = fromIso.slice(0, 7);
  const endYm = toIso.slice(0, 7);
  while (ym <= endYm) {
    const monthEnd = lastDayOfMonthIso(ym);
    if (monthEnd >= fromIso && monthEnd <= toIso) chosen.add(monthEnd);
    ym = nextMonthKey(ym);
  }
  for (const d of anchorDates) {
    if (d >= fromIso && d <= toIso) chosen.add(d);
  }

  return [...chosen].sort();
}

/**
 * Computes a strictly separated, dual-calibrated (balance + yield) retrospective
 * CDB estimation series using official daily CDI (BCB SGS 12) and ANBIMA `[start, end)`
 * compounding with Brazilian regressive IOF/IR.
 *
 * NEVER modifies or contaminates official observed indicators.
 */
export function estimateCdbRetrospective({
  positions,
  dailyCdiRates,
  periodFromIso,
  periodToIso,
  movementWindowStartIso,
}: {
  positions: CdbRetrospectivePositionInput[];
  dailyCdiRates: readonly DailyCdiRateInput[] | null;
  periodFromIso: string | null;
  periodToIso: string;
  movementWindowStartIso?: string | null;
}): CdbRetrospectiveResult {
  const basisLabel = "Estimado por CDI contratado (BCB SGS 12)";
  const empty = (
    eligibleCount: number,
    excludedCount: number,
    latestCdiIso: string | null,
    hasPreWindowPositions: boolean,
  ): CdbRetrospectiveResult => ({
    available: false,
    evolution: [],
    monthlyGains: [],
    calibration: {
      eligibleCount,
      calibratedCount: 0,
      calibratedActiveCount: 0,
      calibratedClosedCount: 0,
      excludedCount,
      maxBalanceErrorPct: null,
      maxYieldErrorPct: null,
      fromIso: null,
      toIso: null,
      latestCdiIso,
      basisLabel,
      hasPreWindowPositions,
    },
  });

  const eligiblePositions = positions.filter((p) => {
    if (
      (p.currency ?? "").toUpperCase() !== "BRL" ||
      (p.type ?? "").toUpperCase() !== "FIXED_INCOME" ||
      (p.subtype ?? "").toUpperCase() !== "CDB" ||
      (p.indexer ?? "").toUpperCase() !== "CDI" ||
      p.purchaseDate === null ||
      !(toDec(p.contractedRate)?.gt(0) ?? false) ||
      (toDec(p.fixedAnnualRate)?.gt(0) ?? false)
    ) {
      return false;
    }
    if (toDec(p.amountOriginal)?.gt(0)) return true;
    // Closed CDBs often report amountOriginal = 0 after full withdrawal; allow if proven BUY + SELL exist
    if (p.status === "TOTAL_WITHDRAWAL") {
      const hasBuy = p.movements.some(
        (m) =>
          classifyInvestmentMovement({
            movementDate: m.movementDate,
            originalType: m.originalType,
            movementType: m.movementType,
            currency: m.currency,
            amount: m.amount,
            netAmount: m.netAmount,
          }) === "contribution" &&
          (toDec(m.netAmount ?? m.amount)
            ?.abs()
            .gt(0) ??
            false),
      );
      const hasSell = p.movements.some(
        (m) =>
          classifyInvestmentMovement({
            movementDate: m.movementDate,
            originalType: m.originalType,
            movementType: m.movementType,
            currency: m.currency,
            amount: m.amount,
            netAmount: m.netAmount,
          }) === "redemption" &&
          (toDec(m.netAmount ?? m.amount)
            ?.abs()
            .gt(0) ??
            false),
      );
      return hasBuy && hasSell;
    }
    return false;
  });
  const hasPreWindowPositions = Boolean(
    movementWindowStartIso &&
    positions.some(
      (p) => p.purchaseDate && isoDay(p.purchaseDate) < movementWindowStartIso,
    ),
  );

  if (
    !dailyCdiRates ||
    dailyCdiRates.length === 0 ||
    eligiblePositions.length === 0
  ) {
    return empty(
      eligiblePositions.length,
      positions.length,
      null,
      hasPreWindowPositions,
    );
  }

  const { dates: cdiDates, rateByDay: cdiRateByDay } =
    buildCdiLookup(dailyCdiRates);
  if (cdiDates.length === 0) {
    return empty(
      eligiblePositions.length,
      positions.length,
      null,
      hasPreWindowPositions,
    );
  }
  const latestCdiIso = cdiDates[cdiDates.length - 1]!;
  const effectiveToIso =
    periodToIso <= latestCdiIso ? periodToIso : latestCdiIso;

  const calibrated: SimulatedPosition[] = [];
  for (const pos of eligiblePositions) {
    const sim = calibrateSingleCdb(
      pos,
      cdiDates,
      cdiRateByDay,
      latestCdiIso,
      effectiveToIso,
    );
    if (sim) calibrated.push(sim);
  }

  if (calibrated.length === 0) {
    return empty(
      eligiblePositions.length,
      positions.length,
      latestCdiIso,
      hasPreWindowPositions,
    );
  }

  const earliestCalibratedIso = calibrated.map((c) => c.purchaseIso).sort()[0]!;
  const effectiveFromIso =
    periodFromIso && periodFromIso > earliestCalibratedIso
      ? periodFromIso
      : earliestCalibratedIso;

  if (effectiveFromIso > effectiveToIso) {
    return empty(
      eligiblePositions.length,
      positions.length - calibrated.length,
      latestCdiIso,
      hasPreWindowPositions,
    );
  }

  const portfolioAt = (dateIso: string) => {
    let totalVal = new Decimal(0);
    let totalPrincipal = new Decimal(0);
    for (const c of calibrated) {
      const st = c.valueAt(dateIso);
      totalVal = totalVal.plus(st.value);
      totalPrincipal = totalPrincipal.plus(st.principal);
    }
    return { totalVal, totalPrincipal };
  };

  const flowAnchorDates = new Set<string>();
  const allFlows: { dateIso: string; amount: Decimal }[] = [];
  for (const c of calibrated) {
    for (const f of c.flows) {
      flowAnchorDates.add(f.dateIso);
      allFlows.push(f);
    }
  }

  // 1. Sample smooth estimated patrimonial evolution series
  const sampleDates = sampleSeriesDates(
    effectiveFromIso,
    effectiveToIso,
    flowAnchorDates,
  );
  const evolution: EstimatedEvolutionPoint[] = sampleDates.map((dateIso) => {
    const { totalVal, totalPrincipal } = portfolioAt(dateIso);
    return {
      dateIso,
      estimatedPatrimony: totalVal.toDecimalPlaces(2).toFixed(2),
      estimatedCapital: totalPrincipal.toDecimalPlaces(2).toFixed(2),
    };
  });

  // 2. Compute estimated monthly gains & losses using time-weighted Modified Dietz
  const monthlyGains: EstimatedMonthlyGainPoint[] = [];
  let ym = effectiveFromIso.slice(0, 7);
  const endYm = effectiveToIso.slice(0, 7);

  while (ym <= endYm) {
    const mFirst = firstDayOfMonthIso(ym);
    const mLast = lastDayOfMonthIso(ym);
    const startDateIso = mFirst < effectiveFromIso ? effectiveFromIso : mFirst;
    const endDateIso = mLast > effectiveToIso ? effectiveToIso : mLast;

    // Anchor valuation right before the month's start (day before startDateIso) so purchases ON startDateIso count as inflows
    const preStartIso = isoDay(addDays(movementDate(startDateIso), -1));
    const startVal = portfolioAt(preStartIso).totalVal;
    const endVal = portfolioAt(endDateIso).totalVal;

    const monthFlows = allFlows.filter(
      (f) => f.dateIso >= startDateIso && f.dateIso <= endDateIso,
    );
    const netFlows = monthFlows.reduce(
      (acc, f) => acc.plus(f.amount),
      new Decimal(0),
    );
    const gain = endVal.minus(startVal).minus(netFlows);

    // Time-weighted Modified Dietz denominator: V0 + sum(W_i * F_i), W_i = (D - t_i) / D
    const totalDays = Math.max(1, daysBetweenIso(preStartIso, endDateIso));
    let weightedFlows = new Decimal(0);
    for (const f of monthFlows) {
      const elapsed = daysBetweenIso(preStartIso, f.dateIso);
      const weight = new Decimal(Math.max(0, totalDays - elapsed)).div(
        totalDays,
      );
      weightedFlows = weightedFlows.plus(f.amount.times(weight));
    }
    const denom = startVal.plus(weightedFlows);
    const hasActivity = startVal.gt(0) || endVal.gt(0) || monthFlows.length > 0;

    if (hasActivity) {
      const returnPercent = denom.gt(0)
        ? Number(gain.div(denom).times(100).toDecimalPlaces(2).toString())
        : null;
      const isClosedMonth = startDateIso === mFirst && endDateIso === mLast;
      monthlyGains.push({
        monthKey: ym,
        label: monthLabel(ym),
        startDateIso,
        endDateIso,
        gain: gain.toDecimalPlaces(2).toFixed(2),
        returnPercent,
        status: isClosedMonth ? "estimated_closed" : "estimated_partial",
      });
    }

    ym = nextMonthKey(ym);
  }

  const maxBalanceErrorPct = Math.max(
    ...calibrated.map((c) => c.balanceErrorPct),
  );
  const maxYieldErrorPct = Math.max(...calibrated.map((c) => c.yieldErrorPct));

  return {
    available: evolution.length >= 2 || monthlyGains.length >= 1,
    evolution,
    monthlyGains,
    calibration: {
      eligibleCount: eligiblePositions.length,
      calibratedCount: calibrated.length,
      calibratedActiveCount: calibrated.filter((c) => !c.closed).length,
      calibratedClosedCount: calibrated.filter((c) => c.closed).length,
      excludedCount: positions.length - calibrated.length,
      maxBalanceErrorPct: Number(maxBalanceErrorPct.toFixed(4)),
      maxYieldErrorPct: Number(maxYieldErrorPct.toFixed(2)),
      fromIso: effectiveFromIso,
      toIso: effectiveToIso,
      latestCdiIso,
      basisLabel,
      hasPreWindowPositions,
    },
  };
}
