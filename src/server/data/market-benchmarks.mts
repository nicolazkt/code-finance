import { Decimal } from "decimal.js";

export type BenchmarkSeriesResult = {
  percent: number;
  fromDate: string;
  toDate: string;
  monthsCount: number;
};

export type MarketBenchmarks = {
  cdi12m: BenchmarkSeriesResult | null;
  ipca12m: BenchmarkSeriesResult | null;
  cdiPeriod: BenchmarkSeriesResult | null;
  ipcaPeriod: BenchmarkSeriesResult | null;
  /** Convenience shortcuts kept null when unavailable */
  cdi12mPercent: number | null;
  ipca12mPercent: number | null;
  source: "Banco Central do Brasil (SGS)";
  available: boolean;
};

type BcbRow = { data?: string; valor?: string };

function formatBrDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function expectedMonthsInRange(fromIso: string, toIso: string): number {
  const [fy, fm] = fromIso.split("-").map(Number);
  const [ty, tm] = toIso.split("-").map(Number);
  if (!fy || !fm || !ty || !tm) return 1;
  return Math.max(1, (ty - fy) * 12 + (tm - fm) + 1);
}

function parseBrDate(raw: string): {
  iso: string;
  ym: string;
  rawDate: string;
} | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw.trim());
  if (!match) return null;
  const d = Number(match[1]);
  const m = Number(match[2]);
  const y = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  const mm = String(m).padStart(2, "0");
  const dd = String(d).padStart(2, "0");
  return {
    iso: `${y}-${mm}-${dd}`,
    ym: `${y}-${mm}`,
    rawDate: `${dd}/${mm}/${y}`,
  };
}

function nextCalendarMonth(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * Pure helper to sort chronologically, validate duplicate/gap-free monthly BCB SGS coverage,
 * and compound the series. Returns null if malformed, duplicated, gapped, or below minMonthsRequired.
 */
export function compoundMonthlyBenchmarkRows(
  rows: readonly BcbRow[],
  minMonthsRequired: number,
): BenchmarkSeriesResult | null {
  if (!Array.isArray(rows) || rows.length < minMonthsRequired) return null;

  const parsed: {
    iso: string;
    ym: string;
    rawDate: string;
    pct: Decimal;
  }[] = [];

  for (const row of rows) {
    const dateInfo = parseBrDate(row.data ?? "");
    if (!dateInfo) return null;
    const rawVal = (row.valor ?? "").trim().replace(",", ".");
    if (!rawVal) return null;
    let pct: Decimal;
    try {
      pct = new Decimal(rawVal);
    } catch {
      return null;
    }
    if (!pct.isFinite()) return null;
    parsed.push({ ...dateInfo, pct });
  }

  // Sort strictly chronologically ascending so fromDate <= toDate regardless of BCB API order
  parsed.sort((a, b) => a.iso.localeCompare(b.iso));

  // Validate no duplicate calendar months and no monthly gaps
  for (let i = 1; i < parsed.length; i += 1) {
    const prev = parsed[i - 1]!;
    const curr = parsed[i]!;
    if (prev.ym === curr.ym) return null;
    if (nextCalendarMonth(prev.ym) !== curr.ym) return null;
  }

  if (parsed.length < minMonthsRequired) return null;

  let factor = new Decimal(1);
  for (const row of parsed) {
    factor = factor.times(new Decimal(1).plus(row.pct.div(100)));
  }

  return {
    percent: Number(factor.minus(1).times(100).toDecimalPlaces(2).toString()),
    fromDate: parsed[0]!.rawDate,
    toDate: parsed[parsed.length - 1]!.rawDate,
    monthsCount: parsed.length,
  };
}

async function fetchBcbSeries(
  seriesCode: number,
  options?: { fromIso?: string; toIso?: string; months?: number },
): Promise<BenchmarkSeriesResult | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const url =
      options?.fromIso && options?.toIso
        ? `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${seriesCode}/dados?formato=json&dataInicial=${encodeURIComponent(formatBrDate(options.fromIso))}&dataFinal=${encodeURIComponent(formatBrDate(options.toIso))}`
        : `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${seriesCode}/dados/ultimos/${options?.months ?? 12}?formato=json`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      next: { revalidate: 86400 },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as BcbRow[];
    const minMonths =
      options?.fromIso && options?.toIso
        ? expectedMonthsInRange(options.fromIso, options.toIso)
        : (options?.months ?? 12);
    return compoundMonthlyBenchmarkRows(rows, minMonths);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches official CDI (SGS 4391) and IPCA (SGS 433) from Banco Central do Brasil
 * with 24h Next.js Data Cache and 3s timeout.
 * Each series carries its own independent temporal window (fromDate..toDate);
 * CDI and IPCA are never conflated under a single date label.
 */
export async function readMarketBenchmarks(options?: {
  fromIso?: string;
  toIso?: string;
}): Promise<MarketBenchmarks> {
  if (
    process.env.NODE_ENV === "test" ||
    process.env.CODEFINANCE_DISABLE_EXTERNAL_BENCHMARKS === "true"
  ) {
    return {
      cdi12m: null,
      ipca12m: null,
      cdiPeriod: null,
      ipcaPeriod: null,
      cdi12mPercent: null,
      ipca12mPercent: null,
      source: "Banco Central do Brasil (SGS)",
      available: false,
    };
  }

  const hasWindow = Boolean(options?.fromIso && options?.toIso);
  const [cdi12m, ipca12m, cdiPeriod, ipcaPeriod] = await Promise.all([
    fetchBcbSeries(4391, { months: 12 }),
    fetchBcbSeries(433, { months: 12 }),
    hasWindow
      ? fetchBcbSeries(4391, {
          fromIso: options!.fromIso,
          toIso: options!.toIso,
        })
      : Promise.resolve(null),
    hasWindow
      ? fetchBcbSeries(433, {
          fromIso: options!.fromIso,
          toIso: options!.toIso,
        })
      : Promise.resolve(null),
  ]);

  return {
    cdi12m,
    ipca12m,
    cdiPeriod,
    ipcaPeriod,
    cdi12mPercent: cdi12m?.percent ?? null,
    ipca12mPercent: ipca12m?.percent ?? null,
    source: "Banco Central do Brasil (SGS)",
    available:
      cdi12m !== null ||
      ipca12m !== null ||
      cdiPeriod !== null ||
      ipcaPeriod !== null,
  };
}
