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
};

export type InvestmentReconciliationMovement = {
  day: string;
  kind: "contribution" | "redemption";
};

/**
 * Evidence used to reconcile legitimate investment portfolio composition changes
 * (new purchases or full redemptions/maturities) across daily catalog observations
 * without accepting temporary provider omissions as gains or losses.
 */
export type InvestmentCatalogReconciliation = {
  /** Verified active BRL investment IDs per connectionId and ISO day (YYYY-MM-DD). */
  dayMembersByConnection: Map<string, Map<string, InvestmentDayMembers>>;
  /** Proven BRL investment movements per investmentId. */
  movementsByInvestment: Map<string, InvestmentReconciliationMovement[]>;
};

type Observation = {
  connectionId: string;
  observedOn: Date;
  step: string;
  cohort: string;
  value: Amount["amount"];
};

const SETTLEMENT_LAG_DAYS = 3;

function shiftIsoDay(day: string, deltaDays: number) {
  return isoDay(addDays(movementDate(day), deltaDays));
}

function hasMovementInWindow(
  movements: InvestmentReconciliationMovement[] | undefined,
  kind: "contribution" | "redemption",
  fromDay: string,
  toDay: string,
) {
  if (!movements || movements.length === 0) return false;
  return movements.some(
    (m) => m.kind === kind && m.day >= fromDay && m.day <= toDay,
  );
}

/**
 * Resolves the accepted observation days for a single connection on `INVESTMENTS`
 * by walking backwards from the latest observation and requiring every composition
 * (`cohort`) transition to be reconciled with verified member sets and proven
 * contribution/redemption movements.
 */
function acceptedInvestmentDaysForConnection(
  connObservations: Observation[],
  dayMembers: Map<string, InvestmentDayMembers> | undefined,
  movementsByInvestment: Map<string, InvestmentReconciliationMovement[]>,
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
  let anchorIds: Set<string> | null =
    latestMembers && latestMembers.cohort === anchorCohort
      ? new Set(latestMembers.investmentIds)
      : null;

  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const obs = sorted[i]!;
    if (obs.value === null) continue;
    const obsDay = isoDay(obs.observedOn);

    if (obs.cohort === anchorCohort) {
      accepted.add(obsDay);
      anchorDay = obsDay;
      if (!anchorIds) {
        const entry = dayMembers.get(obsDay);
        if (entry && entry.cohort === anchorCohort) {
          anchorIds = new Set(entry.investmentIds);
        }
      }
      continue;
    }

    // Cohort differs from the current trusted anchor: require verified member sets on both ends
    const obsEntry = dayMembers.get(obsDay);
    if (!obsEntry || obsEntry.cohort !== obs.cohort || !anchorIds) {
      continue;
    }
    const obsIds = new Set(obsEntry.investmentIds);
    const added: string[] = [];
    for (const id of anchorIds) {
      if (!obsIds.has(id)) added.push(id);
    }
    const removed: string[] = [];
    for (const id of obsIds) {
      if (!anchorIds.has(id)) removed.push(id);
    }

    // Reject cohort changes with identical IDs (e.g., currency metadata change)
    if (added.length === 0 && removed.length === 0) continue;

    const windowFrom = shiftIsoDay(obsDay, -SETTLEMENT_LAG_DAYS);
    let reconciled = true;

    for (const id of added) {
      const movements = movementsByInvestment.get(id);
      if (
        !hasMovementInWindow(movements, "contribution", windowFrom, anchorDay)
      ) {
        reconciled = false;
        break;
      }
      // Guard against temporary omission right after a buy:
      // if `id` already appeared before `obsDay`, it must have been redeemed in between
      const priorDays = observedDaysByInvestment.get(id) ?? [];
      const latestPrior = priorDays.filter((d) => d < obsDay).pop();
      if (
        latestPrior &&
        !hasMovementInWindow(movements, "redemption", latestPrior, obsDay)
      ) {
        reconciled = false;
        break;
      }
    }

    if (reconciled) {
      for (const id of removed) {
        const movements = movementsByInvestment.get(id);
        if (
          !hasMovementInWindow(movements, "redemption", windowFrom, anchorDay)
        ) {
          reconciled = false;
          break;
        }
        // Guard against accepting an omission as a redemption if `id` later reappears without a buy
        const laterDays = observedDaysByInvestment.get(id) ?? [];
        const earliestLater = laterDays.find((d) => d > anchorDay);
        if (
          earliestLater &&
          !hasMovementInWindow(
            movements,
            "contribution",
            anchorDay,
            earliestLater,
          )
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
      anchorIds = obsIds;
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
