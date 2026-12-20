import { Decimal } from "decimal.js";
import { partialBrl } from "./dashboard.mts";
import { addDays, isoDay, movementDate } from "./values.mts";

type Amount = Parameters<typeof partialBrl>[0][number];

export function catalogObservation(rows: (Amount & { id: string })[]) {
  const eligible = rows.filter(
    (row) => row.currency === "BRL" || row.currency === null,
  );
  const total = partialBrl(eligible);
  return {
    members: eligible.map((row) => `${row.id}:${row.currency ?? "?"}`).sort(),
    value: total.omitted ? null : (total.value ?? "0"),
  };
}

export type ObservationStep = "ACCOUNTS" | "INVESTMENTS";
export type ObservedAssetPoint = { day: string; value: string };

export type InvestmentDayMembers = {
  cohort: string;
  investmentIds: string[];
  /** Verified BRL balance per investmentId observed on this day (required for value reconciliation). */
  balancesByInvestment: Partial<Record<string, string>>;
};

export type InvestmentReconciliationMovement = {
  day: string;
  kind: "contribution" | "redemption";
  /** Verified positive BRL monetary amount; null when unavailable (treated conservatively as unreconcilable). */
  amount: string | null;
};

export type InvestmentClosureEvidence = {
  status: string | null;
  currentBalance: string | null;
  dueDay: string | null;
  /** Observation days where a zero-balance snapshot was explicitly recorded for this position. */
  zeroBalanceDays: string[];
};

/**
 * Evidence used to reconcile legitimate investment portfolio composition changes
 * (new purchases or full redemptions/maturities) across daily catalog observations
 * without accepting temporary provider omissions or partial-redemption dropouts as gains or losses.
 */
export type InvestmentCatalogReconciliation = {
  /** Verified active BRL investment IDs and per-asset balances per connectionId and ISO day (YYYY-MM-DD). */
  dayMembersByConnection: Map<string, Map<string, InvestmentDayMembers>>;
  /** Proven BRL investment movements per investmentId. */
  movementsByInvestment: Map<string, InvestmentReconciliationMovement[]>;
  /** Closure / maturity / current-balance evidence per investmentId. */
  closureByInvestment: Map<string, InvestmentClosureEvidence>;
};

type Observation = {
  connectionId: string;
  observedOn: Date;
  step: string;
  cohort: string;
  value: Amount["amount"];
};

const SETTLEMENT_LAG_DAYS = 3;
/** Conservative [80%, 120%] band reconciling gross/net IR/IOF and short settlement accrual while blocking partial redemptions/top-ups. */
const RECONCILIATION_MIN_RATIO = new Decimal("0.80");
const RECONCILIATION_MAX_RATIO = new Decimal("1.20");

function shiftIsoDay(day: string, deltaDays: number) {
  return isoDay(addDays(movementDate(day), deltaDays));
}

function parseNonNegativeDecimal(value: string | null | undefined) {
  if (value === null || value === undefined) return null;
  try {
    const d = new Decimal(value);
    return d.isFinite() && d.gte(0) ? d : null;
  } catch {
    return null;
  }
}

function movementsInWindow(
  movements: InvestmentReconciliationMovement[] | undefined,
  kind: "contribution" | "redemption",
  fromDay: string,
  toDay: string,
) {
  if (!movements || movements.length === 0) return [];
  return movements.filter(
    (m) => m.kind === kind && m.day >= fromDay && m.day <= toDay,
  );
}

function sumReconcilableMovements(
  matched: InvestmentReconciliationMovement[],
): Decimal | null {
  if (matched.length === 0) return null;
  let total = new Decimal(0);
  for (const m of matched) {
    const amount = parseNonNegativeDecimal(m.amount);
    // Any missing or non-positive monetary amount makes value reconciliation uncertain -> reject conservatively
    if (!amount || amount.lte(0)) return null;
    total = total.plus(amount);
  }
  return total;
}

function amountReconcilesWithBalance(flowTotal: Decimal, balance: Decimal) {
  if (balance.lte(0)) return false;
  return (
    flowTotal.gte(balance.times(RECONCILIATION_MIN_RATIO)) &&
    flowTotal.lte(balance.times(RECONCILIATION_MAX_RATIO))
  );
}

function hasClosureEvidence(
  closure: InvestmentClosureEvidence | undefined,
  windowFrom: string,
  obsDay: string,
  anchorDay: string,
) {
  if (!closure) return false;
  const currentBal = parseNonNegativeDecimal(closure.currentBalance);
  const isStatusClosed = closure.status === "TOTAL_WITHDRAWAL";
  const isCurrentZero = currentBal !== null && currentBal.isZero();
  const isZeroSnapshotInTransition = closure.zeroBalanceDays.some(
    (d) => d >= obsDay && d <= anchorDay,
  );
  const isMaturedInWindow =
    closure.dueDay !== null &&
    closure.dueDay >= windowFrom &&
    closure.dueDay <= anchorDay;

  // Hard guard: an active position with positive current balance (and no zero snapshot on anchor)
  // did NOT close — block undue disappearance after a partial redemption.
  if (
    !isStatusClosed &&
    currentBal !== null &&
    currentBal.gt(0) &&
    !isZeroSnapshotInTransition
  ) {
    return false;
  }

  return (
    isStatusClosed ||
    isCurrentZero ||
    isZeroSnapshotInTransition ||
    isMaturedInWindow
  );
}

/**
 * Resolves the accepted observation days for a single connection on `INVESTMENTS`
 * by walking backwards from the latest observation and requiring every composition
 * (`cohort`) transition to be reconciled with:
 * 1. Cryptographically verified member sets & per-position balances on both ends,
 * 2. Proven contribution/redemption movements whose monetary total reconciles with the asset balance, and
 * 3. Explicit closure evidence for any removed position (blocking partial-redemption dropouts).
 */
function acceptedInvestmentDaysForConnection(
  connObservations: Observation[],
  dayMembers: Map<string, InvestmentDayMembers> | undefined,
  movementsByInvestment: Map<string, InvestmentReconciliationMovement[]>,
  closureByInvestment: Map<string, InvestmentClosureEvidence>,
): Set<string> {
  const sorted = [...connObservations].sort(
    (left, right) => left.observedOn.getTime() - right.observedOn.getTime(),
  );
  const accepted = new Set<string>();
  if (sorted.length === 0) return accepted;

  const latest = sorted[sorted.length - 1]!;
  const hasMultipleCohorts = sorted.some((obs) => obs.cohort !== latest.cohort);
  if (!hasMultipleCohorts || !dayMembers) {
    for (const obs of sorted) {
      if (obs.value !== null && obs.cohort === latest.cohort) {
        accepted.add(isoDay(obs.observedOn));
      }
    }
    return accepted;
  }

  // Precompute verified observation days per investmentId for omission-bounce checks
  const observedDaysByInvestment = new Map<string, string[]>();
  for (const obs of sorted) {
    if (obs.value === null) continue;
    const day = isoDay(obs.observedOn);
    const entry = dayMembers.get(day);
    if (!entry || entry.cohort !== obs.cohort) continue;
    for (const id of entry.investmentIds) {
      const list = observedDaysByInvestment.get(id);
      if (list) list.push(day);
      else observedDaysByInvestment.set(id, [day]);
    }
  }

  let anchorDay = isoDay(latest.observedOn);
  let anchorCohort = latest.cohort;
  const latestMembers = dayMembers.get(anchorDay);
  let anchorEntry: InvestmentDayMembers | null =
    latestMembers && latestMembers.cohort === anchorCohort
      ? latestMembers
      : null;

  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const obs = sorted[i]!;
    if (obs.value === null) continue;
    const obsDay = isoDay(obs.observedOn);

    if (obs.cohort === anchorCohort) {
      accepted.add(obsDay);
      anchorDay = obsDay;
      const entry = dayMembers.get(obsDay);
      if (entry && entry.cohort === anchorCohort) {
        anchorEntry = entry;
      }
      continue;
    }

    // Cohort differs from the current trusted anchor: require verified member sets & balances on both ends
    const obsEntry = dayMembers.get(obsDay);
    if (!obsEntry || obsEntry.cohort !== obs.cohort || !anchorEntry) {
      continue;
    }
    const anchorIds = new Set(anchorEntry.investmentIds);
    const obsIds = new Set(obsEntry.investmentIds);
    const added: string[] = [];
    for (const id of anchorIds) {
      if (!obsIds.has(id)) added.push(id);
    }
    const removed: string[] = [];
    for (const id of obsIds) {
      if (!anchorIds.has(id)) removed.push(id);
    }

    // Reject cohort changes with identical IDs (e.g., currency metadata drift)
    if (added.length === 0 && removed.length === 0) continue;

    const windowFrom = shiftIsoDay(obsDay, -SETTLEMENT_LAG_DAYS);
    let reconciled = true;

    for (const id of added) {
      const movements = movementsByInvestment.get(id);
      const nextBalance = parseNonNegativeDecimal(
        anchorEntry.balancesByInvestment[id],
      );
      if (!nextBalance || nextBalance.lte(0)) {
        reconciled = false;
        break;
      }
      const contribTotal = sumReconcilableMovements(
        movementsInWindow(movements, "contribution", windowFrom, anchorDay),
      );
      if (
        !contribTotal ||
        !amountReconcilesWithBalance(contribTotal, nextBalance)
      ) {
        reconciled = false;
        break;
      }
      // Guard against temporary omission right after a buy:
      // if `id` already appeared before `obsDay`, it must have been fully redeemed in between
      const priorDays = observedDaysByInvestment.get(id) ?? [];
      const latestPrior = priorDays.filter((d) => d < obsDay).pop();
      if (
        latestPrior &&
        movementsInWindow(movements, "redemption", latestPrior, obsDay)
          .length === 0
      ) {
        reconciled = false;
        break;
      }
    }

    if (reconciled) {
      for (const id of removed) {
        const movements = movementsByInvestment.get(id);
        const closure = closureByInvestment.get(id);
        if (!hasClosureEvidence(closure, windowFrom, obsDay, anchorDay)) {
          reconciled = false;
          break;
        }
        const prevBalance = parseNonNegativeDecimal(
          obsEntry.balancesByInvestment[id],
        );
        if (prevBalance === null) {
          reconciled = false;
          break;
        }
        if (prevBalance.gt(0)) {
          const redemptionTotal = sumReconcilableMovements(
            movementsInWindow(movements, "redemption", windowFrom, anchorDay),
          );
          if (
            !redemptionTotal ||
            !amountReconcilesWithBalance(redemptionTotal, prevBalance)
          ) {
            reconciled = false;
            break;
          }
        }
        // Guard against accepting an omission as closure if `id` later reappears without a reconciled contribution
        const laterDays = observedDaysByInvestment.get(id) ?? [];
        const earliestLater = laterDays.find((d) => d > anchorDay);
        if (
          earliestLater &&
          movementsInWindow(movements, "contribution", anchorDay, earliestLater)
            .length === 0
        ) {
          reconciled = false;
          break;
        }
      }
    }

    if (reconciled) {
      accepted.add(obsDay);
      anchorDay = obsDay;
      anchorCohort = obs.cohort;
      anchorEntry = obsEntry;
    }
  }

  return accepted;
}

export function observedCatalogSeries(
  observations: Observation[],
  connectionIds: string[],
  step: ObservationStep,
  reconciliation?: InvestmentCatalogReconciliation,
) {
  const expected = new Set(connectionIds);
  const latest = new Map<string, Observation>();
  const byConnection = new Map<string, Observation[]>();
  const days = new Map<string, Map<string, Observation>>();
  for (const observation of observations) {
    const key = observation.connectionId;
    if (observation.step !== step || !expected.has(key)) continue;
    const prior = latest.get(key);
    if (!prior || prior.observedOn < observation.observedOn)
      latest.set(key, observation);
    const list = byConnection.get(key);
    if (list) list.push(observation);
    else byConnection.set(key, [observation]);
    const day = isoDay(observation.observedOn);
    const rows = days.get(day) ?? new Map<string, Observation>();
    rows.set(key, observation);
    days.set(day, rows);
  }

  const acceptedByConnection =
    step === "INVESTMENTS" && reconciliation
      ? new Map(
          [...byConnection.entries()].map(([connId, connObs]) => [
            connId,
            acceptedInvestmentDaysForConnection(
              connObs,
              reconciliation.dayMembersByConnection.get(connId),
              reconciliation.movementsByInvestment,
              reconciliation.closureByInvestment,
            ),
          ]),
        )
      : null;

  const points: ObservedAssetPoint[] = [];
  for (const [day, rows] of days) {
    if (rows.size !== expected.size) continue;
    const selected = [...rows.values()];
    const complete = selected.every((row) => {
      if (row.value === null) return false;
      if (acceptedByConnection) {
        return acceptedByConnection.get(row.connectionId)?.has(day) ?? false;
      }
      return row.cohort === latest.get(row.connectionId)?.cohort;
    });
    if (!complete) continue;
    const { value } = partialBrl(
      selected.map((row) => ({ currency: "BRL", amount: row.value })),
    );
    if (value !== null) points.push({ day, value });
  }
  return {
    points: points.sort((left, right) => left.day.localeCompare(right.day)),
    catalogDays: days.size,
  };
}

export function observedAssetSeries(
  observations: Observation[],
  connectionIds: string[],
  investmentReconciliation?: InvestmentCatalogReconciliation,
) {
  const bank = observedCatalogSeries(observations, connectionIds, "ACCOUNTS");
  const investments = observedCatalogSeries(
    observations,
    connectionIds,
    "INVESTMENTS",
    investmentReconciliation,
  );
  const byDay = new Map(
    investments.points.map(({ day, value }) => [day, value]),
  );
  return bank.points.flatMap(({ day, value }) => {
    const position = byDay.get(day);
    return position === undefined
      ? []
      : [{ day, bank: value, investments: position }];
  });
}

export function observedPositionSeries(
  snapshots: {
    observedOn: Date;
    currency: string | null;
    balance: Amount["amount"];
    positionDate?: Date | null;
  }[],
  currency: string | null,
): ObservedAssetPoint[] {
  if (!currency) return [];
  return snapshots
    .flatMap(
      ({ observedOn, balance, currency: observedCurrency, positionDate }) =>
        balance === null ||
        currency !== observedCurrency ||
        (positionDate && positionDate > observedOn)
          ? []
          : [{ day: isoDay(observedOn), value: balance.toString() }],
    )
    .sort((left, right) => left.day.localeCompare(right.day));
}
