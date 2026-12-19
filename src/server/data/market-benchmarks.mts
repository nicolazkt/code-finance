import { Decimal } from "decimal.js";

export type MarketBenchmarks = {
  cdi12mPercent: number | null;
  ipca12mPercent: number | null;
  referenceLabel: string | null;
  source: "Banco Central do Brasil (SGS)";
  available: boolean;
};

type BcbRow = { data?: string; valor?: string };

async function fetchBcbSeriesLast12(
  seriesCode: number,
): Promise<{ compoundedPercent: number; latestDate: string } | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${seriesCode}/dados/ultimos/12?formato=json`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      next: { revalidate: 86400 },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as BcbRow[];
    if (!Array.isArray(rows) || rows.length < 12) return null;

    let factor = new Decimal(1);
    for (const row of rows) {
      const pct = new Decimal((row.valor ?? "").replace(",", "."));
      if (!pct.isFinite()) return null;
      factor = factor.times(new Decimal(1).plus(pct.div(100)));
    }
    const compoundedPercent = Number(
      factor.minus(1).times(100).toDecimalPlaces(2).toString(),
    );
    const latestDate = rows[rows.length - 1]?.data ?? "";
    return { compoundedPercent, latestDate };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches official 12-month accumulated CDI (SGS 4391) and IPCA (SGS 433)
 * from Banco Central do Brasil with 24h Next.js Data Cache and 3s timeout.
 * Zero DB queries, zero paid services, graceful offline fallback.
 */
export async function readMarketBenchmarks(): Promise<MarketBenchmarks> {
  if (
    process.env.NODE_ENV === "test" ||
    process.env.CODEFINANCE_DISABLE_EXTERNAL_BENCHMARKS === "true"
  ) {
    return {
      cdi12mPercent: null,
      ipca12mPercent: null,
      referenceLabel: null,
      source: "Banco Central do Brasil (SGS)",
      available: false,
    };
  }

  const [cdi, ipca] = await Promise.all([
    fetchBcbSeriesLast12(4391),
    fetchBcbSeriesLast12(433),
  ]);

  const refDate = cdi?.latestDate || ipca?.latestDate || null;
  return {
    cdi12mPercent: cdi?.compoundedPercent ?? null,
    ipca12mPercent: ipca?.compoundedPercent ?? null,
    referenceLabel: refDate ? `Acumulado 12m até ${refDate}` : null,
    source: "Banco Central do Brasil (SGS)",
    available: cdi !== null || ipca !== null,
  };
}
