import { z } from "zod";
import { addDays, isoDay, movementDate } from "./values.mts";
import type { ObservedHistoryPoint } from "./investments-analytics.mts";

export const investmentPeriodPresets = [
  { key: "this_month", label: "Este mês", shortLabel: "Este mês" },
  { key: "prev_month", label: "Mês anterior", shortLabel: "Mês ant." },
  { key: "3m", label: "3 meses", shortLabel: "3m" },
  { key: "6m", label: "6 meses", shortLabel: "6m" },
  { key: "12m", label: "12 meses", shortLabel: "12m" },
  { key: "all", label: "Todo o histórico", shortLabel: "Tudo" },
] as const;

export type InvestmentPeriodKey =
  (typeof investmentPeriodPresets)[number]["key"] | "custom";

export type ResolvedInvestmentPeriod = {
  key: InvestmentPeriodKey;
  label: string;
  /** Inclusive start date ISO (YYYY-MM-DD), or null for "all" */
  fromIso: string | null;
  /** Inclusive end date ISO (YYYY-MM-DD) */
  toIso: string;
  /** Default input values for the custom date picker */
  inputFromIso: string;
  inputToIso: string;
  /** Human-readable requested range (e.g. "01/10/2026 a 19/12/2026" or "Todo o histórico") */
  requestedRangeLabel: string;
};

function monthStartUtc(date: Date, monthOffset = 0): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + monthOffset, 1),
  );
}

function monthEndUtc(date: Date, monthOffset = 0): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + monthOffset + 1, 0),
  );
}

export function formatIsoBr(iso: string): string {
  const [y, m, d] = iso.split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

function parseIsoDateParam(value: unknown): Date | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = z.iso.date().safeParse(raw);
  return parsed.success && parsed.data >= "1900-01-01"
    ? movementDate(parsed.data)
    : null;
}

function singleParam(value: unknown): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === "string" ? raw : undefined;
}

/**
 * Resolves the universal Investments period from query params.
 * Supports: this_month, prev_month, 3m, 6m, 12m, all, custom (inicio/fim),
 * plus backwards-compatible ?history=90|365|all.
 */
export function resolveInvestmentsPeriod(
  params: {
    periodo?: unknown;
    inicio?: unknown;
    fim?: unknown;
    history?: unknown;
  },
  today: Date,
): ResolvedInvestmentPeriod {
  const todayIso = isoDay(today);
  const customStart = parseIsoDateParam(params.inicio);
  const customEnd = parseIsoDateParam(params.fim);

  if (
    customStart &&
    customEnd &&
    customStart <= customEnd &&
    customEnd <= today
  ) {
    const fromIso = isoDay(customStart);
    const toIso = isoDay(customEnd);
    return {
      key: "custom",
      label: "Personalizado",
      fromIso,
      toIso,
      inputFromIso: fromIso,
      inputToIso: toIso,
      requestedRangeLabel: `${formatIsoBr(fromIso)} a ${formatIsoBr(toIso)}`,
    };
  }

  const rawPeriodo = singleParam(params.periodo);
  const rawHistory = singleParam(params.history);

  let key: Exclude<InvestmentPeriodKey, "custom"> = "all";
  if (
    rawPeriodo === "this_month" ||
    rawPeriodo === "prev_month" ||
    rawPeriodo === "3m" ||
    rawPeriodo === "6m" ||
    rawPeriodo === "12m" ||
    rawPeriodo === "all"
  ) {
    key = rawPeriodo;
  } else if (rawHistory === "90") {
    key = "3m";
  } else if (rawHistory === "365") {
    key = "12m";
  } else if (rawHistory === "all") {
    key = "all";
  }

  if (key === "this_month") {
    const fromIso = isoDay(monthStartUtc(today, 0));
    return {
      key,
      label: "Este mês",
      fromIso,
      toIso: todayIso,
      inputFromIso: fromIso,
      inputToIso: todayIso,
      requestedRangeLabel: `${formatIsoBr(fromIso)} a ${formatIsoBr(todayIso)}`,
    };
  }

  if (key === "prev_month") {
    const fromIso = isoDay(monthStartUtc(today, -1));
    const toIso = isoDay(monthEndUtc(today, -1));
    return {
      key,
      label: "Mês anterior",
      fromIso,
      toIso,
      inputFromIso: fromIso,
      inputToIso: toIso,
      requestedRangeLabel: `${formatIsoBr(fromIso)} a ${formatIsoBr(toIso)}`,
    };
  }

  if (key === "3m") {
    const fromIso = isoDay(monthStartUtc(today, -2));
    return {
      key,
      label: "3 meses",
      fromIso,
      toIso: todayIso,
      inputFromIso: fromIso,
      inputToIso: todayIso,
      requestedRangeLabel: `${formatIsoBr(fromIso)} a ${formatIsoBr(todayIso)}`,
    };
  }

  if (key === "6m") {
    const fromIso = isoDay(monthStartUtc(today, -5));
    return {
      key,
      label: "6 meses",
      fromIso,
      toIso: todayIso,
      inputFromIso: fromIso,
      inputToIso: todayIso,
      requestedRangeLabel: `${formatIsoBr(fromIso)} a ${formatIsoBr(todayIso)}`,
    };
  }

  if (key === "12m") {
    const fromIso = isoDay(monthStartUtc(today, -11));
    return {
      key,
      label: "12 meses",
      fromIso,
      toIso: todayIso,
      inputFromIso: fromIso,
      inputToIso: todayIso,
      requestedRangeLabel: `${formatIsoBr(fromIso)} a ${formatIsoBr(todayIso)}`,
    };
  }

  // Default: "all" (Todo o histórico)
  return {
    key: "all",
    label: "Todo o histórico",
    fromIso: null,
    toIso: todayIso,
    inputFromIso: isoDay(monthStartUtc(today, -5)),
    inputToIso: todayIso,
    requestedRangeLabel: "Todo o histórico disponível",
  };
}

/**
 * Slices observed portfolio snapshots to the requested universal period.
 * Includes at most ONE immediate opening anchor snapshot up to 4 calendar days
 * before `fromIso` (representing the prior month-end close) when no snapshot exists
 * on `fromIso` itself, ONLY IF no external/income/transfer movement occurred strictly
 * between that anchor date and `fromIso`. This guarantees pre-period movements are
 * never attributed to the selected period.
 */
export function sliceInvestmentHistoryForPeriod(
  allPoints: readonly ObservedHistoryPoint[],
  period: Pick<ResolvedInvestmentPeriod, "fromIso" | "toIso">,
  movementDatesIso: readonly string[] = [],
): {
  points: ObservedHistoryPoint[];
  observedFromIso: string | null;
  observedToIso: string | null;
  calculatedFromIso: string | null;
  calculatedToIso: string | null;
  inRangePointsCount: number;
  usedOpeningAnchor: boolean;
} {
  const sorted = [...allPoints].sort((a, b) =>
    a.dateIso.localeCompare(b.dateIso),
  );

  if (!period.fromIso) {
    const bounded = sorted.filter((pt) => pt.dateIso <= period.toIso);
    const firstIso = bounded[0]?.dateIso ?? null;
    const lastIso = bounded[bounded.length - 1]?.dateIso ?? null;
    return {
      points: bounded,
      observedFromIso: firstIso,
      observedToIso: lastIso,
      calculatedFromIso: bounded.length >= 2 ? firstIso : null,
      calculatedToIso: bounded.length >= 2 ? lastIso : null,
      inRangePointsCount: bounded.length,
      usedOpeningAnchor: false,
    };
  }

  const inRange = sorted.filter(
    (pt) => pt.dateIso >= period.fromIso! && pt.dateIso <= period.toIso,
  );

  // Look for an immediate closing anchor within 4 calendar days before fromIso
  // (e.g., 30/11 for 01/12) only when there isn't already a point on fromIso itself
  // AND no movement occurred strictly between anchorIso and fromIso.
  const hasExactStart = inRange.some((pt) => pt.dateIso === period.fromIso);
  let anchor: ObservedHistoryPoint | null = null;
  if (!hasExactStart && inRange.length > 0) {
    const earliestAnchorIso = isoDay(addDays(movementDate(period.fromIso), -4));
    const candidates = sorted.filter(
      (pt) => pt.dateIso >= earliestAnchorIso && pt.dateIso < period.fromIso!,
    );
    if (candidates.length > 0) {
      const latestCandidate = candidates[candidates.length - 1]!;
      const hasPrePeriodMovementBetween = movementDatesIso.some(
        (mIso) => mIso > latestCandidate.dateIso && mIso < period.fromIso!,
      );
      if (!hasPrePeriodMovementBetween) {
        anchor = latestCandidate;
      }
    }
  }

  const points = anchor ? [anchor, ...inRange] : inRange;
  return {
    points,
    observedFromIso: inRange[0]?.dateIso ?? null,
    observedToIso: inRange[inRange.length - 1]?.dateIso ?? null,
    calculatedFromIso: points.length >= 2 ? (points[0]?.dateIso ?? null) : null,
    calculatedToIso:
      points.length >= 2 ? (points[points.length - 1]?.dateIso ?? null) : null,
    inRangePointsCount: inRange.length,
    usedOpeningAnchor: anchor !== null,
  };
}

/**
 * Computes an adaptive, non-misleading Y-axis domain for patrimony evolution charts.
 * Ensures small variations remain clearly readable without exaggerating flat noise
 * into artificial cliffs, and rounds bounds to clean currency intervals.
 */
export function computeAdaptiveYDomain(values: readonly number[]): {
  domain: [number, number];
  isAdaptiveZoom: boolean;
} {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) {
    return { domain: [0, 100], isAdaptiveZoom: false };
  }

  const minVal = Math.min(...finite);
  const maxVal = Math.max(...finite);

  if (maxVal <= 0) {
    return { domain: [0, 100], isAdaptiveZoom: false };
  }

  const spread = maxVal - minVal;
  // Minimum 1.5% relative padding prevents tiny R$ 50 ripples from looking like dramatic crashes,
  // while 22% of spread ensures genuine variations fill ~70% of the chart cleanly.
  const pad = Math.max(spread * 0.22, maxVal * 0.015, 25);
  const rawLow = Math.max(0, minVal - pad);
  const rawHigh = maxVal + pad;

  const targetStep =
    rawHigh - rawLow >= 20000
      ? 2000
      : rawHigh - rawLow >= 5000
        ? 500
        : rawHigh - rawLow >= 1000
          ? 200
          : rawHigh - rawLow >= 200
            ? 50
            : 10;

  const low = Math.max(0, Math.floor(rawLow / targetStep) * targetStep);
  const high = Math.ceil(rawHigh / targetStep) * targetStep;

  // If low is very close to 0 (< 15% of high), keep 0 baseline for intuitive proportion
  if (low < high * 0.15) {
    return { domain: [0, high], isAdaptiveZoom: false };
  }

  return { domain: [low, high], isAdaptiveZoom: low > 0 };
}
