import { partialBrl } from "./dashboard.mts";
import { isoDay } from "./values.mts";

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

type Observation = {
  connectionId: string;
  observedOn: Date;
  step: string;
  cohort: string;
  value: Amount["amount"];
};

export function observedCatalogSeries(
  observations: Observation[],
  connectionIds: string[],
  step: ObservationStep,
) {
  const expected = new Set(connectionIds);
  const latest = new Map<string, Observation>();
  const days = new Map<string, Map<string, Observation>>();
  for (const observation of observations) {
    const key = observation.connectionId;
    if (observation.step !== step || !expected.has(key)) continue;
    const prior = latest.get(key);
    if (!prior || prior.observedOn < observation.observedOn)
      latest.set(key, observation);
    const day = isoDay(observation.observedOn);
    const rows = days.get(day) ?? new Map<string, Observation>();
    rows.set(key, observation);
    days.set(day, rows);
  }

  const points: ObservedAssetPoint[] = [];
  for (const [day, rows] of days) {
    if (rows.size !== expected.size) continue;
    const selected = [...rows.values()];
    const complete = selected.every(
      (row) =>
        row.value !== null &&
        // Investment portfolios naturally add/mature positions over time;
        // every non-null catalog observation already certifies complete BRL coverage for that connection on that day.
        (step === "INVESTMENTS" ||
          row.cohort === latest.get(row.connectionId)?.cohort),
    );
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
) {
  const bank = observedCatalogSeries(observations, connectionIds, "ACCOUNTS");
  const investments = observedCatalogSeries(
    observations,
    connectionIds,
    "INVESTMENTS",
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
