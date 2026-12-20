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
  connectionId?: string;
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
  /** Per-position movement checkpoint coverage (required to verify complete movement history). */
  movementsWindow: {
    available: boolean;
    fromIso: string | null;
    throughIso: string | null;
  };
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
    currency?: string | null;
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

export type CdbExclusionReason =
  | "not_cdi_cdb"
  | "missing_contract_fields"
  | "insufficient_movement_coverage"
  | "unreconcilable_lots"
  | "missing_observed_snapshots"
  | "calibration_failed";

export type CdbRetrospectiveCalibration = {
  totalPositionsCount: number;
  eligibleCount: number;
  calibratedCount: number;
  calibratedActiveCount: number;
  calibratedClosedCount: number;
  excludedCount: number;
  exclusionBreakdown: Partial<Record<CdbExclusionReason, number>>;
  /** Distinct observed position snapshot dates verified across calibrated positions (excludes individual closure SELL checks). */
  validatedDatesCount: number;
  /** Total (position, observed snapshot date) pairs verified across individual position snapshots. */
  validatedChecksCount: number;
  /** Total individual closed-position liquidation (SELL) checks verified separately from observed snapshots. */
  validatedClosureChecksCount: number;
  /** Earliest and latest observed snapshot date actually validated (individual snapshots, never individual SELL closures). */
  validatedFromIso: string | null;
  validatedToIso: string | null;
  /** Proven upper movement coverage bound (`min(movementsWindow.throughIso)`) across included active positions. */
  movementCoverageThroughIso: string | null;
  maxBalanceErrorPct: number | null;
  avgBalanceErrorPct: number | null;
  maxYieldErrorPct: number | null;
  avgYieldErrorPct: number | null;
  fromIso: string | null;
  toIso: string | null;
  latestCdiIso: string | null;
  basisLabel: string;
  hasPartialCoverage: boolean;
  /** True when the estimated curve extends earlier than the first validated observed snapshot date. */
  hasUnobservedHistoricalSpan: boolean;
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
const LOT_PRINCIPAL_TOLERANCE = new Decimal("0.10");
const MAX_ACTIVE_SYNC_LAG_DAYS = 7;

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

/**
 * Lightweight pre-check used on default page load (when estimation is OFF)
 * to decide whether to render the opt-in toggle without fetching daily CDI
 * or loading calibration snapshots.
 */
export function hasEligibleCdbForEstimation(
  positions: readonly Pick<
    CdbRetrospectivePositionInput,
    | "type"
    | "subtype"
    | "currency"
    | "indexer"
    | "contractedRate"
    | "fixedAnnualRate"
    | "purchaseDate"
    | "movementsWindow"
  >[],
): boolean {
  return positions.some((p) => {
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
    if (!p.movementsWindow.available || !p.movementsWindow.throughIso) {
      return false;
    }
    if (
      p.movementsWindow.fromIso &&
      p.movementsWindow.fromIso > p.movementsWindow.throughIso
    ) {
      return false;
    }
    const pIso = isoDay(p.purchaseDate);
    if (p.movementsWindow.fromIso && pIso < p.movementsWindow.fromIso) {
      return false;
    }
    if (pIso > p.movementsWindow.throughIso) {
      return false;
    }
    return true;
  });
}

type ValuationBasis = "net" | "gross";
type RedemptionMode = "remaining_original" | "fifo_pro_rata";

type LotState = {
  purchaseIso: string;
  gross: Decimal;
  principal: Decimal;
};

type TimelineSnapshot = {
  dateIso: string;
  /** Lot state at start of `dateIso` (after buys/sells on `dateIso`, BEFORE `dateIso`'s CDI accrual). */
  beforeAccrualLots: LotState[];
  /** Lot state after `dateIso`'s CDI accrual (valid for any non-timeline date strictly after `dateIso`). */
  afterAccrualLots: LotState[];
};

type SimulatedPosition = {
  id: string;
  firstBuyIso: string;
  endIso: string;
  /** Upper proven movement date for active positions; null for fully closed positions. */
  coverageThroughIso: string | null;
  closed: boolean;
  basis: ValuationBasis;
  maxBalanceErrorPct: number;
  avgBalanceErrorPct: number;
  maxYieldErrorPct: number | null;
  avgYieldErrorPct: number | null;
  totalChecksCount: number;
  yieldChecksCount: number;
  /** Dates verified against real observed InvestmentSnapshot records (excludes individual SELL closure). */
  validatedSnapshotDates: string[];
  /** Individual closing SELL date when closed position was validated on liquidation. */
  validatedClosureDate: string | null;
  valueAt(dateIso: string): { value: Decimal; principal: Decimal };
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

function lotValueAt(
  lot: LotState,
  valuationIso: string,
  basis: ValuationBasis,
): Decimal {
  if (lot.gross.lte(0)) return new Decimal(0);
  if (basis === "gross") return lot.gross;
  const held = daysBetweenIso(lot.purchaseIso, valuationIso);
  return applyBrazilianTax(lot.gross, lot.principal, held);
}

/**
 * Multi-lot ANBIMA `[lot.purchaseIso, valuationDate)` simulation engine.
 * Each contribution starts compounding on its own date and keeps its own
 * independent tax age for Brazilian regressive IOF and IR.
 * Redemptions consume lots FIFO (or proportional principal drop reconciled to `remainingOriginal`),
 * and accrual stops strictly at `maturityIso` (if matured) or `endIso`.
 */
function buildMultiLotTimeline({
  lotsInput,
  endIso,
  maturityIso,
  ratePct,
  remainingOriginal,
  sells,
  mode,
  basis,
  closedOnFinalSell,
  cdiDates,
  cdiRateByDay,
}: {
  lotsInput: { day: string; amount: Decimal }[];
  endIso: string;
  maturityIso: string | null;
  ratePct: Decimal;
  remainingOriginal: Decimal;
  sells: { day: string; amount: Decimal }[];
  mode: RedemptionMode;
  basis: ValuationBasis;
  closedOnFinalSell: boolean;
  cdiDates: string[];
  cdiRateByDay: Map<string, Decimal>;
}) {
  const multiplier = ratePct.div(100);
  const firstBuyIso = lotsInput[0]!.day;
  const accrualCapIso =
    maturityIso && maturityIso < endIso ? maturityIso : endIso;

  const buysByDay = new Map<string, { day: string; amount: Decimal }[]>();
  for (const b of lotsInput) {
    const list = buysByDay.get(b.day) ?? [];
    list.push(b);
    buysByDay.set(b.day, list);
  }
  const sellByDay = new Map<string, Decimal>();
  for (const s of sells) {
    sellByDay.set(
      s.day,
      (sellByDay.get(s.day) ?? new Decimal(0)).plus(s.amount),
    );
  }
  const totalBuyPrincipal = lotsInput.reduce(
    (acc, b) => acc.plus(b.amount),
    new Decimal(0),
  );
  const totalSellAmount = sells.reduce(
    (acc, s) => acc.plus(s.amount),
    new Decimal(0),
  );
  const totalRedeemedPrincipal = Decimal.max(
    new Decimal(0),
    totalBuyPrincipal.minus(remainingOriginal),
  );

  const keyDateSet = new Set<string>([firstBuyIso, endIso]);
  if (maturityIso && maturityIso >= firstBuyIso && maturityIso <= endIso) {
    keyDateSet.add(maturityIso);
  }
  for (const d of cdiDates) {
    if (d >= firstBuyIso && d <= endIso) keyDateSet.add(d);
  }
  for (const b of lotsInput) {
    if (b.day >= firstBuyIso && b.day <= endIso) keyDateSet.add(b.day);
  }
  for (const s of sells) {
    if (s.day >= firstBuyIso && s.day <= endIso) keyDateSet.add(s.day);
  }
  const timelineDates = [...keyDateSet].sort();

  let activeLots: LotState[] = [];
  const states: TimelineSnapshot[] = [];
  const flows: { dateIso: string; amount: Decimal }[] = [];

  const finalSellDay =
    closedOnFinalSell && sells.length > 0 ? sells[sells.length - 1]!.day : null;

  for (const d of timelineDates) {
    // 1. Add any new contribution lots created on day `d` (each starts with its own purchaseIso = d)
    const dayBuys = buysByDay.get(d);
    if (dayBuys) {
      for (const b of dayBuys) {
        activeLots.push({
          purchaseIso: b.day,
          gross: b.amount,
          principal: b.amount,
        });
        flows.push({ dateIso: b.day, amount: b.amount });
      }
    }

    // 2. Apply redemptions occurring on day `d`
    const sellAmt = sellByDay.get(d);
    if (sellAmt && sellAmt.gt(0) && activeLots.length > 0) {
      if (finalSellDay && d === finalSellDay) {
        let totalCashOut = new Decimal(0);
        for (const lot of activeLots) {
          totalCashOut = totalCashOut.plus(lotValueAt(lot, d, basis));
        }
        flows.push({ dateIso: d, amount: totalCashOut.neg() });
        activeLots = [];
      } else if (
        mode === "remaining_original" &&
        totalRedeemedPrincipal.gt(0) &&
        totalSellAmount.gt(0)
      ) {
        // Reconcile principal reduction FIFO against verified `remainingOriginal`
        let principalToDrop = totalRedeemedPrincipal.times(
          sellAmt.div(totalSellAmount),
        );
        let cashOut = new Decimal(0);
        const nextLots: LotState[] = [];
        for (const lot of activeLots) {
          if (principalToDrop.lte(0) || lot.principal.lte(0)) {
            if (lot.gross.gt(0)) nextLots.push(lot);
            continue;
          }
          const dropHere = Decimal.min(lot.principal, principalToDrop);
          const share = dropHere.div(lot.principal);
          cashOut = cashOut.plus(lotValueAt(lot, d, basis).times(share));
          const remGross = lot.gross.times(new Decimal(1).minus(share));
          const remPrincipal = Decimal.max(
            new Decimal(0),
            lot.principal.minus(dropHere),
          );
          principalToDrop = principalToDrop.minus(dropHere);
          if (remGross.gt(new Decimal("0.0001"))) {
            nextLots.push({
              purchaseIso: lot.purchaseIso,
              gross: remGross,
              principal: remPrincipal,
            });
          }
        }
        flows.push({ dateIso: d, amount: cashOut.neg() });
        activeLots = nextLots;
      } else {
        // FIFO pro-rata redemption by monetary value (using each lot's own tax age!)
        let remainingToRedeem = sellAmt;
        let cashOut = new Decimal(0);
        const nextLots: LotState[] = [];
        for (const lot of activeLots) {
          const valNow = lotValueAt(lot, d, basis);
          if (remainingToRedeem.lte(0) || valNow.lte(0)) {
            if (lot.gross.gt(0)) nextLots.push(lot);
            continue;
          }
          const takeHere = Decimal.min(valNow, remainingToRedeem);
          const share = takeHere.div(valNow);
          cashOut = cashOut.plus(takeHere);
          const remGross = lot.gross.times(new Decimal(1).minus(share));
          const remPrincipal = lot.principal.times(new Decimal(1).minus(share));
          remainingToRedeem = remainingToRedeem.minus(takeHere);
          if (remGross.gt(new Decimal("0.0001"))) {
            nextLots.push({
              purchaseIso: lot.purchaseIso,
              gross: remGross,
              principal: remPrincipal,
            });
          }
        }
        flows.push({ dateIso: d, amount: cashOut.neg() });
        activeLots = nextLots;
      }
    }

    // 3. Snapshot lot states at start of day `d` (exact ANBIMA [lot.purchaseIso, d) accrual)
    const beforeAccrualLots = activeLots.map((l) => ({
      purchaseIso: l.purchaseIso,
      gross: l.gross,
      principal: l.principal,
    }));

    // 4. Accrue day `d`'s CDI forward ONLY while before accrualCapIso (respects maturity `dueDate`!)
    const cdiRate = cdiRateByDay.get(d);
    if (cdiRate && activeLots.length > 0 && d < accrualCapIso) {
      const factor = new Decimal(1).plus(cdiRate.times(multiplier));
      activeLots = activeLots.map((l) => ({
        purchaseIso: l.purchaseIso,
        gross: l.gross.times(factor),
        principal: l.principal,
      }));
    }

    states.push({
      dateIso: d,
      beforeAccrualLots,
      afterAccrualLots: activeLots.map((l) => ({
        purchaseIso: l.purchaseIso,
        gross: l.gross,
        principal: l.principal,
      })),
    });
  }

  function valueAt(targetIso: string): { value: Decimal; principal: Decimal } {
    if (targetIso < firstBuyIso) {
      return { value: new Decimal(0), principal: new Decimal(0) };
    }
    if (closedOnFinalSell && finalSellDay && targetIso >= finalSellDay) {
      return { value: new Decimal(0), principal: new Decimal(0) };
    }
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
    // Exact half-open `[lot.purchaseIso, targetIso)`:
    // - If `targetIso === st.dateIso`, exclude `st.dateIso`'s own CDI (`beforeAccrualLots`).
    // - If `targetIso > st.dateIso` (e.g. weekend/holiday between business days), include `st.dateIso`'s CDI (`afterAccrualLots`).
    const lots =
      st.dateIso === targetIso ? st.beforeAccrualLots : st.afterAccrualLots;
    let totalVal = new Decimal(0);
    let totalPrincipal = new Decimal(0);
    // Cap tax-age evaluation at maturityIso when position has matured
    const taxDateIso =
      maturityIso && targetIso > maturityIso ? maturityIso : targetIso;
    for (const lot of lots) {
      totalVal = totalVal.plus(lotValueAt(lot, taxDateIso, basis));
      totalPrincipal = totalPrincipal.plus(lot.principal);
    }
    return { value: totalVal, principal: totalPrincipal };
  }

  return { states, flows, valueAt };
}

function evaluateSingleCheck({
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
}): { ok: boolean; balanceErrorPct: number; yieldErrorPct: number | null } {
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
  let yieldErrorPct: number | null;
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
    // Sub-R$ 1.00 yields (e.g. days 1-3 under 96%-90% IOF) are validated by strict absolute
    // cent tolerance (`<= R$ 0.50`) and omitted from relative % aggregation to avoid 1-cent division noise.
    const absDiff = estYield.minus(obsYield).abs();
    yieldOk = absDiff.lte(SMALL_YIELD_ABS_TOLERANCE);
    yieldErrorPct = null;
  } else {
    yieldOk = false;
    yieldErrorPct = 100;
  }

  return {
    ok: balanceErrorPct <= maxBalanceErrorPct && yieldOk,
    balanceErrorPct,
    yieldErrorPct,
  };
}

function latestObservedPositionDate(
  pos: CdbRetrospectivePositionInput,
): string | null {
  let latest: string | null = null;
  for (const s of pos.snapshots ?? []) {
    if (s.currency && s.currency.toUpperCase() !== "BRL") continue;
    const b = toDec(s.balance);
    if (!b || b.lte(0) || !s.positionDate) continue;
    if (s.positionDate > s.observedOn) continue;
    const pd = isoDay(s.positionDate);
    if (!latest || pd > latest) latest = pd;
  }
  const currentBal = toDec(pos.balance);
  if (currentBal && currentBal.gt(0) && pos.positionDate) {
    const pd = isoDay(pos.positionDate);
    if (!latest || pd > latest) latest = pd;
  }
  return latest;
}

function collectComparableObservedSnapshots(
  pos: CdbRetrospectivePositionInput,
  firstBuyIso: string,
  maxDateIso: string,
): { dateIso: string; balance: Decimal }[] {
  const byPosDate = new Map<string, { observedOn: Date; balance: Decimal }>();

  for (const s of pos.snapshots ?? []) {
    if (s.currency && s.currency.toUpperCase() !== "BRL") continue;
    const b = toDec(s.balance);
    const pd = s.positionDate ? isoDay(s.positionDate) : null;
    if (!b || b.lte(0) || !pd) continue;
    if (pd < firstBuyIso || pd > maxDateIso) continue;
    // Ignore stale/future-dated snapshot where positionDate > observedOn
    if (s.positionDate && s.positionDate > s.observedOn) continue;
    const prior = byPosDate.get(pd);
    if (!prior || s.observedOn >= prior.observedOn) {
      byPosDate.set(pd, { observedOn: s.observedOn, balance: b });
    }
  }

  // Fallback to current position valuation ONLY if no snapshot covers its positionDate
  const currentPd = pos.positionDate ? isoDay(pos.positionDate) : null;
  const currentBal = toDec(pos.balance);
  if (
    currentBal &&
    currentBal.gt(0) &&
    currentPd &&
    currentPd >= firstBuyIso &&
    currentPd <= maxDateIso &&
    !byPosDate.has(currentPd)
  ) {
    byPosDate.set(currentPd, {
      observedOn: pos.positionDate!,
      balance: currentBal,
    });
  }

  return [...byPosDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateIso, { balance }]) => ({ dateIso, balance }));
}

type SingleCalibrationOutcome =
  | { ok: true; position: SimulatedPosition }
  | { ok: false; reason: CdbExclusionReason };

function calibrateSingleCdb(
  pos: CdbRetrospectivePositionInput,
  cdiDates: string[],
  cdiRateByDay: Map<string, Decimal>,
  latestCdiIso: string,
  periodFromIso: string | null,
  targetEndIso: string,
): SingleCalibrationOutcome {
  if (
    (pos.currency ?? "").toUpperCase() !== "BRL" ||
    (pos.type ?? "").toUpperCase() !== "FIXED_INCOME" ||
    (pos.subtype ?? "").toUpperCase() !== "CDB" ||
    (pos.indexer ?? "").toUpperCase() !== "CDI"
  ) {
    return { ok: false, reason: "not_cdi_cdb" };
  }

  const fixedRate = toDec(pos.fixedAnnualRate);
  if (fixedRate && !fixedRate.isZero()) {
    return { ok: false, reason: "not_cdi_cdb" };
  }

  const ratePct = toDec(pos.contractedRate);
  const origAmount = toDec(pos.amountOriginal);
  const purchaseIso = pos.purchaseDate ? isoDay(pos.purchaseDate) : null;
  const maturityIso = pos.dueDate ? isoDay(pos.dueDate) : null;

  if (!ratePct || ratePct.lte(0) || !purchaseIso) {
    return { ok: false, reason: "missing_contract_fields" };
  }
  if (cdiDates.length === 0 || purchaseIso > latestCdiIso) {
    return { ok: false, reason: "missing_contract_fields" };
  }
  // Require CDI series to start on or before purchaseIso (no missing initial CDI days)
  const firstCdiIso = cdiDates[0]!;
  if (firstCdiIso > isoDay(addDays(movementDate(purchaseIso), 4))) {
    return { ok: false, reason: "missing_contract_fields" };
  }

  // Individual per-position movement coverage validation (both lower `fromIso` and upper `throughIso` bounds)
  const throughIso = pos.movementsWindow.throughIso;
  if (!pos.movementsWindow.available || !throughIso) {
    return { ok: false, reason: "insufficient_movement_coverage" };
  }
  if (pos.movementsWindow.fromIso && pos.movementsWindow.fromIso > throughIso) {
    return { ok: false, reason: "insufficient_movement_coverage" };
  }
  if (
    (pos.movementsWindow.fromIso &&
      purchaseIso < pos.movementsWindow.fromIso) ||
    purchaseIso > throughIso
  ) {
    // Position lies outside the proven movement history window -> cannot guarantee complete lot/redemption history
    return { ok: false, reason: "insufficient_movement_coverage" };
  }

  const buys: { day: string; amount: Decimal }[] = [];
  const sells: { day: string; amount: Decimal }[] = [];
  let hasUnknownMovementAmount = false;
  let hasMovementOutsideWindow = false;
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
    if (kind !== "contribution" && kind !== "redemption") continue;
    const amt = toDec(m.netAmount ?? m.amount)?.abs();
    if (!amt || amt.lte(0)) {
      hasUnknownMovementAmount = true;
      continue;
    }
    const day = isoDay(m.movementDate);
    if (
      day > throughIso ||
      (pos.movementsWindow.fromIso && day < pos.movementsWindow.fromIso)
    ) {
      hasMovementOutsideWindow = true;
      continue;
    }
    if (kind === "contribution") buys.push({ day, amount: amt });
    else sells.push({ day, amount: amt });
  }
  if (hasUnknownMovementAmount) {
    return { ok: false, reason: "unreconcilable_lots" };
  }
  if (hasMovementOutsideWindow) {
    return { ok: false, reason: "insufficient_movement_coverage" };
  }
  buys.sort((a, b) => a.day.localeCompare(b.day));
  sells.sort((a, b) => a.day.localeCompare(b.day));

  const isClosed = pos.status === "TOTAL_WITHDRAWAL";
  const hasPositiveOrig = Boolean(origAmount && origAmount.gt(0));
  const buyTotal = buys.reduce((acc, b) => acc.plus(b.amount), new Decimal(0));

  // Build verified contribution lots (each starts accruing on its own date with its own tax age!)
  if (buys.length === 0) {
    // Inside an available movement window, absence of any BUY prevents verifying lot dates/amounts safely
    return { ok: false, reason: "insufficient_movement_coverage" };
  }

  // Validate lot consistency against amountOriginal on active positions
  if (!isClosed) {
    if (!hasPositiveOrig || !origAmount) {
      return { ok: false, reason: "missing_contract_fields" };
    }
    if (
      sells.length === 0 &&
      buyTotal.minus(origAmount).abs().gt(LOT_PRINCIPAL_TOLERANCE)
    ) {
      // Unreconciled difference between recorded BUY lots and amountOriginal -> exclude conservatively!
      return { ok: false, reason: "unreconcilable_lots" };
    }
    if (
      sells.length > 0 &&
      buyTotal.plus(LOT_PRINCIPAL_TOLERANCE).lt(origAmount)
    ) {
      // Recorded BUYs are smaller than remaining original principal -> missing contribution history!
      return { ok: false, reason: "unreconcilable_lots" };
    }
  }

  // For single-lot positions where purchaseDate and BUY movement date differ slightly (e.g. D+0 vs D+1 settlement),
  // keep purchaseDate as lot origin for single-lot; for multi-lot, each BUY uses its own exact contribution date!
  const lotsInput =
    buys.length === 1
      ? [{ day: purchaseIso, amount: buys[0]!.amount }]
      : buys.map((b) => ({ day: b.day, amount: b.amount }));
  const firstBuyIso = lotsInput[0]!.day;

  if (firstCdiIso > isoDay(addDays(movementDate(firstBuyIso), 4))) {
    return { ok: false, reason: "missing_contract_fields" };
  }

  // === CLOSED / MATURED POSITION CALIBRATION ===
  if (isClosed) {
    if (sells.length === 0) {
      return { ok: false, reason: "insufficient_movement_coverage" };
    }
    const finalSell = sells[sells.length - 1]!;
    if (finalSell.day < firstBuyIso || finalSell.day > latestCdiIso) {
      return { ok: false, reason: "insufficient_movement_coverage" };
    }
    const maxClosedSnapIso =
      throughIso <= latestCdiIso ? throughIso : latestCdiIso;
    // Also validate any observed pre-closure snapshots within proven movement coverage
    const preCloseSnapshots = collectComparableObservedSnapshots(
      pos,
      firstBuyIso,
      maxClosedSnapIso,
    ).filter((s) => s.dateIso < finalSell.day);

    let bestCandidate: SimulatedPosition | null = null;
    let bestScore = Infinity;

    for (const basis of ["net", "gross"] as const) {
      const priorSells = sells.slice(0, -1);
      const simBeforeClose = buildMultiLotTimeline({
        lotsInput,
        endIso: finalSell.day,
        maturityIso,
        ratePct,
        remainingOriginal: new Decimal(0),
        sells: priorSells,
        mode: "fifo_pro_rata",
        basis,
        closedOnFinalSell: false,
        cdiDates,
        cdiRateByDay,
      });

      const checks: {
        dateIso: string;
        balanceErrorPct: number;
        yieldErrorPct: number | null;
      }[] = [];
      let allPassed = true;

      for (const snap of preCloseSnapshots) {
        const atSnap = simBeforeClose.valueAt(snap.dateIso);
        const c = evaluateSingleCheck({
          estimatedValue: atSnap.value,
          observedValue: snap.balance,
          principal: atSnap.principal,
          maxBalanceErrorPct: ACTIVE_MAX_BALANCE_ERROR_PCT,
          maxYieldErrorPct: ACTIVE_MAX_YIELD_ERROR_PCT,
        });
        if (!c.ok) {
          allPassed = false;
          break;
        }
        checks.push({
          dateIso: snap.dateIso,
          balanceErrorPct: c.balanceErrorPct,
          yieldErrorPct: c.yieldErrorPct,
        });
      }
      if (!allPassed) continue;

      const atClose = simBeforeClose.valueAt(finalSell.day);
      const closeCheck = evaluateSingleCheck({
        estimatedValue: atClose.value,
        observedValue: finalSell.amount,
        principal: atClose.principal,
        maxBalanceErrorPct: CLOSED_MAX_BALANCE_ERROR_PCT,
        maxYieldErrorPct: CLOSED_MAX_YIELD_ERROR_PCT,
      });
      if (!closeCheck.ok) continue;
      checks.push({
        dateIso: finalSell.day,
        balanceErrorPct: closeCheck.balanceErrorPct,
        yieldErrorPct: closeCheck.yieldErrorPct,
      });

      const maxBalErr = Math.max(...checks.map((c) => c.balanceErrorPct));
      const avgBalErr =
        checks.reduce((acc, c) => acc + c.balanceErrorPct, 0) / checks.length;
      const yieldChecks = checks
        .map((c) => c.yieldErrorPct)
        .filter((v): v is number => v !== null);
      const maxYldErr =
        yieldChecks.length > 0 ? Math.max(...yieldChecks) : null;
      const avgYldErr =
        yieldChecks.length > 0
          ? yieldChecks.reduce((acc, v) => acc + v, 0) / yieldChecks.length
          : null;
      const score = maxBalErr + (maxYldErr ?? 0) * 0.1;

      if (score < bestScore) {
        bestScore = score;
        const fullSim = buildMultiLotTimeline({
          lotsInput,
          endIso: finalSell.day,
          maturityIso,
          ratePct,
          remainingOriginal: new Decimal(0),
          sells,
          mode: "fifo_pro_rata",
          basis,
          closedOnFinalSell: true,
          cdiDates,
          cdiRateByDay,
        });
        bestCandidate = {
          id: pos.id,
          firstBuyIso,
          endIso: finalSell.day,
          coverageThroughIso: null,
          closed: true,
          basis,
          maxBalanceErrorPct: maxBalErr,
          avgBalanceErrorPct: avgBalErr,
          maxYieldErrorPct: maxYldErr,
          avgYieldErrorPct: avgYldErr,
          totalChecksCount: checks.length,
          yieldChecksCount: yieldChecks.length,
          validatedSnapshotDates: preCloseSnapshots.map((s) => s.dateIso),
          validatedClosureDate: finalSell.day,
          valueAt: fullSim.valueAt,
          flows: fullSim.flows,
        };
      }
    }

    return bestCandidate
      ? { ok: true, position: bestCandidate }
      : { ok: false, reason: "calibration_failed" };
  }

  // === ACTIVE POSITION MULTI-SNAPSHOT CALIBRATION ===
  if (!hasPositiveOrig || !origAmount) {
    return { ok: false, reason: "missing_contract_fields" };
  }
  // Delayed movement sync check: if the bank already reported a position balance newer than `throughIso`,
  // unknown contributions or redemptions may have occurred after `throughIso` -> exclude conservatively!
  const latestPosDate = latestObservedPositionDate(pos);
  if (latestPosDate && latestPosDate > throughIso) {
    return { ok: false, reason: "insufficient_movement_coverage" };
  }
  if (periodFromIso && throughIso < periodFromIso) {
    return { ok: false, reason: "insufficient_movement_coverage" };
  }

  const maxCoveredIso = throughIso <= latestCdiIso ? throughIso : latestCdiIso;
  const comparableSnapshots = collectComparableObservedSnapshots(
    pos,
    firstBuyIso,
    maxCoveredIso,
  );
  if (comparableSnapshots.length === 0) {
    return { ok: false, reason: "missing_observed_snapshots" };
  }

  const latestSnapIso =
    comparableSnapshots[comparableSnapshots.length - 1]!.dateIso;
  const endIso = targetEndIso <= maxCoveredIso ? targetEndIso : maxCoveredIso;
  const simEndIso = endIso >= latestSnapIso ? endIso : latestSnapIso;

  const modes: RedemptionMode[] =
    sells.length > 0 && buyTotal.gt(origAmount)
      ? ["remaining_original", "fifo_pro_rata"]
      : ["fifo_pro_rata"];

  let bestCandidate: SimulatedPosition | null = null;
  let bestScore = Infinity;

  for (const mode of modes) {
    for (const basis of ["net", "gross"] as const) {
      const sim = buildMultiLotTimeline({
        lotsInput,
        endIso: simEndIso,
        maturityIso,
        ratePct,
        remainingOriginal: origAmount,
        sells,
        mode,
        basis,
        closedOnFinalSell: false,
        cdiDates,
        cdiRateByDay,
      });

      // Validate against EVERY SINGLE comparable observed snapshot!
      const checks: {
        dateIso: string;
        balanceErrorPct: number;
        yieldErrorPct: number | null;
      }[] = [];
      let allPassed = true;

      for (const snap of comparableSnapshots) {
        const atSnap = sim.valueAt(snap.dateIso);
        const check = evaluateSingleCheck({
          estimatedValue: atSnap.value,
          observedValue: snap.balance,
          principal: atSnap.principal,
          maxBalanceErrorPct: ACTIVE_MAX_BALANCE_ERROR_PCT,
          maxYieldErrorPct: ACTIVE_MAX_YIELD_ERROR_PCT,
        });
        if (!check.ok) {
          allPassed = false;
          break;
        }
        checks.push({
          dateIso: snap.dateIso,
          balanceErrorPct: check.balanceErrorPct,
          yieldErrorPct: check.yieldErrorPct,
        });
      }
      if (!allPassed) continue;

      const maxBalErr = Math.max(...checks.map((c) => c.balanceErrorPct));
      const avgBalErr =
        checks.reduce((acc, c) => acc + c.balanceErrorPct, 0) / checks.length;
      const yieldChecks = checks
        .map((c) => c.yieldErrorPct)
        .filter((v): v is number => v !== null);
      const maxYldErr =
        yieldChecks.length > 0 ? Math.max(...yieldChecks) : null;
      const avgYldErr =
        yieldChecks.length > 0
          ? yieldChecks.reduce((acc, v) => acc + v, 0) / yieldChecks.length
          : null;
      const score = maxBalErr + avgBalErr * 0.5 + (maxYldErr ?? 0) * 0.1;

      if (score < bestScore) {
        bestScore = score;
        bestCandidate = {
          id: pos.id,
          firstBuyIso,
          endIso: simEndIso,
          coverageThroughIso: throughIso,
          closed: false,
          basis,
          maxBalanceErrorPct: maxBalErr,
          avgBalanceErrorPct: avgBalErr,
          maxYieldErrorPct: maxYldErr,
          avgYieldErrorPct: avgYldErr,
          totalChecksCount: checks.length,
          yieldChecksCount: yieldChecks.length,
          validatedSnapshotDates: checks.map((c) => c.dateIso),
          validatedClosureDate: null,
          valueAt: sim.valueAt,
          flows: sim.flows,
        };
      }
    }
  }

  return bestCandidate
    ? { ok: true, position: bestCandidate }
    : { ok: false, reason: "calibration_failed" };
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
 * Computes a strictly separated, multi-snapshot & multi-lot calibrated retrospective
 * CDB estimation series using official daily CDI (BCB SGS 12) and ANBIMA `[start, end)`
 * compounding with per-lot Brazilian regressive IOF/IR.
 *
 * NEVER modifies or contaminates official observed indicators.
 */
export function estimateCdbRetrospective({
  positions,
  dailyCdiRates,
  periodFromIso,
  periodToIso,
}: {
  positions: CdbRetrospectivePositionInput[];
  dailyCdiRates: readonly DailyCdiRateInput[] | null;
  periodFromIso: string | null;
  periodToIso: string;
}): CdbRetrospectiveResult {
  const basisLabel = "Estimado por CDI contratado (BCB SGS 12)";
  const empty = (
    eligibleCount: number,
    exclusionBreakdown: Partial<Record<CdbExclusionReason, number>>,
    latestCdiIso: string | null,
  ): CdbRetrospectiveResult => ({
    available: false,
    evolution: [],
    monthlyGains: [],
    calibration: {
      totalPositionsCount: positions.length,
      eligibleCount,
      calibratedCount: 0,
      calibratedActiveCount: 0,
      calibratedClosedCount: 0,
      excludedCount: positions.length,
      exclusionBreakdown,
      validatedDatesCount: 0,
      validatedChecksCount: 0,
      validatedClosureChecksCount: 0,
      validatedFromIso: null,
      validatedToIso: null,
      movementCoverageThroughIso: null,
      maxBalanceErrorPct: null,
      avgBalanceErrorPct: null,
      maxYieldErrorPct: null,
      avgYieldErrorPct: null,
      fromIso: null,
      toIso: null,
      latestCdiIso,
      basisLabel,
      hasPartialCoverage: positions.length > 0,
      hasUnobservedHistoricalSpan: false,
    },
  });

  if (!dailyCdiRates || dailyCdiRates.length === 0 || positions.length === 0) {
    return empty(0, {}, null);
  }

  const { dates: cdiDates, rateByDay: cdiRateByDay } =
    buildCdiLookup(dailyCdiRates);
  if (cdiDates.length === 0) {
    return empty(0, {}, null);
  }
  const latestCdiIso = cdiDates[cdiDates.length - 1]!;
  let effectiveToIso = periodToIso <= latestCdiIso ? periodToIso : latestCdiIso;

  let calibrated: SimulatedPosition[] = [];
  const exclusionBreakdown: Partial<Record<CdbExclusionReason, number>> = {};
  let eligibleCount = 0;

  for (const pos of positions) {
    const outcome = calibrateSingleCdb(
      pos,
      cdiDates,
      cdiRateByDay,
      latestCdiIso,
      periodFromIso,
      effectiveToIso,
    );
    if (outcome.ok) {
      eligibleCount += 1;
      calibrated.push(outcome.position);
    } else {
      if (
        outcome.reason !== "not_cdi_cdb" &&
        outcome.reason !== "missing_contract_fields"
      ) {
        eligibleCount += 1;
      }
      exclusionBreakdown[outcome.reason] =
        (exclusionBreakdown[outcome.reason] ?? 0) + 1;
    }
  }

  // Enforce upper movement coverage (`movementsWindow.throughIso`) conservatively across active positions:
  // 1) Exclude active positions whose movement sync lags > 7 days behind the freshest active position
  //    (avoids truncating up-to-date institutions or inventing flows on a stale connection).
  // 2) Cap `effectiveToIso` strictly at `min(coverageThroughIso)` of included active positions
  //    so ZERO days are ever estimated beyond proven movement coverage.
  const activeThroughDates = calibrated
    .map((c) => c.coverageThroughIso)
    .filter((d): d is string => Boolean(d))
    .sort();
  if (activeThroughDates.length > 0) {
    const maxActiveThroughIso =
      activeThroughDates[activeThroughDates.length - 1]!;
    const kept: SimulatedPosition[] = [];
    for (const c of calibrated) {
      if (
        c.coverageThroughIso &&
        daysBetweenIso(c.coverageThroughIso, maxActiveThroughIso) >
          MAX_ACTIVE_SYNC_LAG_DAYS
      ) {
        exclusionBreakdown.insufficient_movement_coverage =
          (exclusionBreakdown.insufficient_movement_coverage ?? 0) + 1;
        continue;
      }
      kept.push(c);
    }
    calibrated = kept;
  }

  if (calibrated.length === 0) {
    return empty(eligibleCount, exclusionBreakdown, latestCdiIso);
  }

  const remainingActiveThroughDates = calibrated
    .map((c) => c.coverageThroughIso)
    .filter((d): d is string => Boolean(d))
    .sort();
  const movementCoverageThroughIso = remainingActiveThroughDates[0] ?? null;
  if (
    movementCoverageThroughIso &&
    movementCoverageThroughIso < effectiveToIso
  ) {
    effectiveToIso = movementCoverageThroughIso;
  }

  const earliestCalibratedIso = calibrated.map((c) => c.firstBuyIso).sort()[0]!;
  const effectiveFromIso =
    periodFromIso && periodFromIso > earliestCalibratedIso
      ? periodFromIso
      : earliestCalibratedIso;

  if (effectiveFromIso > effectiveToIso) {
    return empty(eligibleCount, exclusionBreakdown, latestCdiIso);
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

  const monthlyGains: EstimatedMonthlyGainPoint[] = [];
  let ym = effectiveFromIso.slice(0, 7);
  const endYm = effectiveToIso.slice(0, 7);

  while (ym <= endYm) {
    const mFirst = firstDayOfMonthIso(ym);
    const mLast = lastDayOfMonthIso(ym);
    const startDateIso = mFirst < effectiveFromIso ? effectiveFromIso : mFirst;
    const endDateIso = mLast > effectiveToIso ? effectiveToIso : mLast;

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

  // Aggregate multi-snapshot validation metrics transparently, keeping real observed
  // position snapshots STRICTLY SEPARATE from individual closed-position SELL checks.
  const distinctSnapshotDates = [
    ...new Set(calibrated.flatMap((c) => c.validatedSnapshotDates)),
  ].sort();
  const snapshotChecksCount = calibrated.reduce(
    (acc, c) => acc + c.validatedSnapshotDates.length,
    0,
  );
  const closureChecksCount = calibrated.reduce(
    (acc, c) => acc + (c.validatedClosureDate ? 1 : 0),
    0,
  );
  const totalChecks = calibrated.reduce(
    (acc, c) => acc + c.totalChecksCount,
    0,
  );
  const maxBalanceErrorPct = Math.max(
    ...calibrated.map((c) => c.maxBalanceErrorPct),
  );
  const avgBalanceErrorPct =
    calibrated.reduce(
      (acc, c) => acc + c.avgBalanceErrorPct * c.totalChecksCount,
      0,
    ) / Math.max(1, totalChecks);
  const yieldPositions = calibrated.filter(
    (c) =>
      c.maxYieldErrorPct !== null &&
      c.avgYieldErrorPct !== null &&
      c.yieldChecksCount > 0,
  );
  const totalYieldChecks = yieldPositions.reduce(
    (acc, c) => acc + c.yieldChecksCount,
    0,
  );
  const maxYieldErrorPct =
    yieldPositions.length > 0
      ? Math.max(...yieldPositions.map((c) => c.maxYieldErrorPct!))
      : null;
  const avgYieldErrorPct =
    totalYieldChecks > 0
      ? yieldPositions.reduce(
          (acc, c) => acc + c.avgYieldErrorPct! * c.yieldChecksCount,
          0,
        ) / totalYieldChecks
      : null;

  const validatedFromIso = distinctSnapshotDates[0] ?? null;
  const validatedToIso =
    distinctSnapshotDates[distinctSnapshotDates.length - 1] ?? null;
  const excludedCount = positions.length - calibrated.length;

  return {
    available: evolution.length >= 2 || monthlyGains.length >= 1,
    evolution,
    monthlyGains,
    calibration: {
      totalPositionsCount: positions.length,
      eligibleCount,
      calibratedCount: calibrated.length,
      calibratedActiveCount: calibrated.filter((c) => !c.closed).length,
      calibratedClosedCount: calibrated.filter((c) => c.closed).length,
      excludedCount,
      exclusionBreakdown,
      validatedDatesCount: distinctSnapshotDates.length,
      validatedChecksCount: snapshotChecksCount,
      validatedClosureChecksCount: closureChecksCount,
      validatedFromIso,
      validatedToIso,
      movementCoverageThroughIso,
      maxBalanceErrorPct: Number(maxBalanceErrorPct.toFixed(4)),
      avgBalanceErrorPct: Number(avgBalanceErrorPct.toFixed(4)),
      maxYieldErrorPct:
        maxYieldErrorPct !== null ? Number(maxYieldErrorPct.toFixed(2)) : null,
      avgYieldErrorPct:
        avgYieldErrorPct !== null ? Number(avgYieldErrorPct.toFixed(2)) : null,
      fromIso: effectiveFromIso,
      toIso: effectiveToIso,
      latestCdiIso,
      basisLabel,
      hasPartialCoverage: excludedCount > 0,
      hasUnobservedHistoricalSpan: validatedFromIso
        ? effectiveFromIso < validatedFromIso
        : true,
    },
  };
}
