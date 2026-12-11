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

const steps = ["ACCOUNTS", "INVESTMENTS"] as const;
type Observation = {
  connectionId: string;
  observedOn: Date;
  step: string;
  cohort: string;
  value: Amount["amount"];
};

export function observedAssetSeries(
  observations: Observation[],
  connectionIds: string[],
) {
  if (!connectionIds.length) return [];
  const expected = connectionIds.flatMap((id) =>
    steps.map((step) => id + "/" + step),
  );
  const latest = new Map<string, Observation>();
  const days = new Map<string, Map<string, Observation>>();
  for (const observation of observations) {
    const key = observation.connectionId + "/" + observation.step;
    const prior = latest.get(key);
    if (!prior || prior.observedOn < observation.observedOn)
      latest.set(key, observation);
    const day = isoDay(observation.observedOn);
    const rows = days.get(day) ?? new Map<string, Observation>();
    rows.set(key, observation);
    days.set(day, rows);
  }

  const result: { day: string; bank: string; investments: string }[] = [];
  for (const [day, rows] of days) {
    const selected = expected.map((key) => rows.get(key));
    if (
      !selected.every(
        (row, index) =>
          row &&
          row.value !== null &&
          row.cohort === latest.get(expected[index])?.cohort,
      )
    )
      continue;
    const total = (step: (typeof steps)[number]) =>
      partialBrl(
        selected
          .filter((row) => row?.step === step)
          .map((row) => ({ currency: "BRL", amount: row?.value ?? null })),
      ).value;
    const bank = total("ACCOUNTS");
    const investments = total("INVESTMENTS");
    if (bank !== null && investments !== null)
      result.push({ day, bank, investments });
  }
  return result.sort((left, right) => left.day.localeCompare(right.day));
}
