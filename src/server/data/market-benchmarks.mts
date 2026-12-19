import { Decimal } from "decimal.js";

export type MarketBenchmarks = {
  cdi12mPercent: number | null;
  ipca12mPercent: number | null;
  periodCdiPercent: number | null;
  periodIpcaPercent: number | null;
  periodLabel: string | null;
  referenceLabel: string | null;
  source: "Banco Central do Brasil (SGS)";
  available: boolean;
};

type BcbRow = { data?: string; valor?: string };

function formatBrDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

async function fetchBcbSeries(
  seriesCode: number,
  options?: { fromIso?: string; toIso?: string; months?: number },
): Promise<{ compoundedPercent: number; latestDate: string } | null> {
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
    if (!Array.isArray(rows) || rows.length === 0) return null;
    if (!options?.fromIso && rows.length < (options?.months ?? 12)) return null;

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
 * Fetches official CDI (SGS 4391) and IPCA (SGS 433) from Banco Central do Brasil
 * with 24h Next.js Data Cache and 3s timeout.
 * Zero DB queries, zero paid services, graceful offline fallback (never invents rates).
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
      cdi12mPercent: null,
      ipca12mPercent: null,
      periodCdiPercent: null,
      periodIpcaPercent: null,
      periodLabel: null,
      referenceLabel: null,
      source: "Banco Central do Brasil (SGS)",
      available: false,
    };
  }

  const hasWindow = Boolean(options?.fromIso && options?.toIso);
  const [cdi12, ipca12, cdiPeriod, ipcaPeriod] = await Promise.all([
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

  const refDate = cdi12?.latestDate || ipca12?.latestDate || null;
  return {
    cdi12mPercent: cdi12?.compoundedPercent ?? null,
    ipca12mPercent: ipca12?.compoundedPercent ?? null,
    periodCdiPercent: cdiPeriod?.compoundedPercent ?? null,
    periodIpcaPercent: ipcaPeriod?.compoundedPercent ?? null,
    periodLabel: hasWindow
      ? `Intervalo ${options!.fromIso} a ${options!.toIso}`
      : null,
    referenceLabel: refDate ? `Acumulado 12m até ${refDate}` : null,
    source: "Banco Central do Brasil (SGS)",
    available: cdi12 !== null || ipca12 !== null,
  };
}
