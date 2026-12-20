import { Decimal } from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  brazilianFixedIncomeIrRate,
  brazilianIofRate,
  estimateCdbRetrospective,
  type CdbRetrospectivePositionInput,
  type DailyCdiRateInput,
} from "@/domain/finance/cdb-retrospective.mts";
import { analyzeInvestmentsPortfolio } from "@/domain/finance/investments-analytics.mts";
import { movementDate } from "@/domain/finance/values.mts";
import { parseDailyBcbRows } from "@/server/data/market-benchmarks.mts";

function generateBusinessDayCdi(
  fromIso: string,
  toIso: string,
  dailyPercent = "0.05",
): DailyCdiRateInput[] {
  const out: DailyCdiRateInput[] = [];
  const cursor = movementDate(fromIso);
  const end = movementDate(toIso);
  while (cursor <= end) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      out.push({
        dateIso: cursor.toISOString().slice(0, 10),
        dailyPercent,
      });
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

function exactNetCdbBalance({
  principal,
  purchaseIso,
  valuationIso,
  ratePct,
  dailyRates,
}: {
  principal: string;
  purchaseIso: string;
  valuationIso: string;
  ratePct: number;
  dailyRates: DailyCdiRateInput[];
}): string {
  const mult = new Decimal(ratePct).div(100);
  let gross = new Decimal(principal);
  for (const r of dailyRates) {
    if (r.dateIso < purchaseIso) continue;
    if (r.dateIso >= valuationIso) break;
    gross = gross.times(
      new Decimal(1).plus(new Decimal(r.dailyPercent).div(100).times(mult)),
    );
  }
  const held = Math.round(
    (movementDate(valuationIso).getTime() -
      movementDate(purchaseIso).getTime()) /
      86_400_000,
  );
  const p = new Decimal(principal);
  const grossYield = Decimal.max(0, gross.minus(p));
  const iof = grossYield.times(brazilianIofRate(held));
  const afterIof = grossYield.minus(iof);
  const ir = afterIof.times(brazilianFixedIncomeIrRate(held));
  return p.plus(afterIof.minus(ir)).toDecimalPlaces(2).toFixed(2);
}

describe("Fase 15.1 — Tabelas oficiais de IOF, IR e parser diário do BCB SGS 12", () => {
  it("aplica tabela regressiva oficial de IOF (dias 1..29 e isenção >= 30) e IR regressivo", () => {
    expect(brazilianIofRate(1).toString()).toBe("0.96");
    expect(brazilianIofRate(15).toString()).toBe("0.5");
    expect(brazilianIofRate(29).toString()).toBe("0.03");
    expect(brazilianIofRate(30).toString()).toBe("0");

    expect(brazilianFixedIncomeIrRate(90).toString()).toBe("0.225");
    expect(brazilianFixedIncomeIrRate(180).toString()).toBe("0.225");
    expect(brazilianFixedIncomeIrRate(181).toString()).toBe("0.2");
    expect(brazilianFixedIncomeIrRate(360).toString()).toBe("0.2");
    expect(brazilianFixedIncomeIrRate(361).toString()).toBe("0.175");
    expect(brazilianFixedIncomeIrRate(721).toString()).toBe("0.15");
  });

  it("ordena cronologicamente e rejeita duplicidades ou valores inválidos no parser BCB SGS 12", () => {
    const parsed = parseDailyBcbRows([
      { data: "03/03/2026", valor: "0.055131" },
      { data: "02/03/2026", valor: "0.055131" },
    ]);
    expect(parsed).toEqual([
      { dateIso: "2026-03-02", dailyPercent: "0.055131" },
      { dateIso: "2026-03-03", dailyPercent: "0.055131" },
    ]);

    expect(
      parseDailyBcbRows([
        { data: "02/03/2026", valor: "0.055131" },
        { data: "02/03/2026", valor: "0.055131" },
      ]),
    ).toBeNull();
    expect(parseDailyBcbRows([{ data: "invalid", valor: "0.05" }])).toBeNull();
    expect(
      parseDailyBcbRows([{ data: "02/03/2026", valor: "-0.1" }]),
    ).toBeNull();
  });
});

describe("Fase 15.1 — Motor puro de reconstrução histórica estimada de CDBs", () => {
  const cdiRates = generateBusinessDayCdi("2026-01-02", "2026-12-17", "0.05");

  it("calibra CDB ativo com erro mínimo no saldo e no rendimento e gera evolução + ganhos mensais estimados", () => {
    const obsBal = exactNetCdbBalance({
      principal: "10000.00",
      purchaseIso: "2026-03-02",
      valuationIso: "2026-12-17",
      ratePct: 100,
      dailyRates: cdiRates,
    });

    const pos: CdbRetrospectivePositionInput = {
      id: "cdb-1",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "10000.00",
      balance: obsBal,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-03-02"),
      dueDate: movementDate("2028-03-02"),
      movements: [
        {
          movementDate: movementDate("2026-03-02"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "10000.00",
          netAmount: "10000.00",
        },
      ],
      snapshots: [
        {
          observedOn: movementDate("2026-12-17"),
          balance: obsBal,
          positionDate: movementDate("2026-12-17"),
        },
      ],
    };

    const result = estimateCdbRetrospective({
      positions: [pos],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-18",
    });

    expect(result.available).toBe(true);
    expect(result.calibration.calibratedCount).toBe(1);
    expect(result.calibration.calibratedActiveCount).toBe(1);
    expect(result.calibration.excludedCount).toBe(0);
    expect(result.calibration.maxBalanceErrorPct).toBeLessThan(0.01);
    expect(result.calibration.maxYieldErrorPct).toBeLessThan(0.5);
    expect(result.evolution.length).toBeGreaterThan(10);
    expect(result.monthlyGains.length).toBe(10); // mar/26..dez/26
    // Todos os meses devem ser rotulados estritamente como estimados e ter ganho positivo
    for (const m of result.monthlyGains) {
      expect(["estimated_closed", "estimated_partial"]).toContain(m.status);
      expect(Number(m.gain)).toBeGreaterThan(0);
    }
  });

  it("rejeita CDB quando o erro sobre o rendimento excede a tolerância, mesmo com erro de saldo aparentemente pequeno", () => {
    // Em 15 dias úteis, rendimento é pequeno (~R$ 30 em R$ 10.000 = 0,3%); um desvio de R$ 8 no rendimento
    // é apenas 0,08% do saldo total, mas > 25% de erro sobre o rendimento -> DEVE ser rejeitado!
    const exactBal = exactNetCdbBalance({
      principal: "10000.00",
      purchaseIso: "2026-11-20",
      valuationIso: "2026-12-17",
      ratePct: 100,
      dailyRates: cdiRates,
    });
    const distortedObsBal = new Decimal(exactBal).plus("12.00").toFixed(2);

    const pos: CdbRetrospectivePositionInput = {
      id: "cdb-bad-yield",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "10000.00",
      balance: distortedObsBal,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-11-20"),
      dueDate: movementDate("2028-11-20"),
      movements: [],
      snapshots: [
        {
          observedOn: movementDate("2026-12-17"),
          balance: distortedObsBal,
          positionDate: movementDate("2026-12-17"),
        },
      ],
    };

    const result = estimateCdbRetrospective({
      positions: [pos],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });

    expect(result.available).toBe(false);
    expect(result.calibration.calibratedCount).toBe(0);
    expect(result.calibration.excludedCount).toBe(1);
  });

  it("trata resgate parcial (amountOriginal remanescente) e posição encerrada (TOTAL_WITHDRAWAL) sem gerar perdas fictícias", () => {
    // 1. CDB ativo que começou com R$ 10.000 em 02/03, teve resgate parcial de R$ 4.000 de principal em 01/07
    //    e permanece com amountOriginal = R$ 6.000 até 17/12.
    const partialObsBal = exactNetCdbBalance({
      principal: "6000.00",
      purchaseIso: "2026-03-02",
      valuationIso: "2026-12-17",
      ratePct: 100,
      dailyRates: cdiRates,
    });
    const partialSellNet = exactNetCdbBalance({
      principal: "4000.00",
      purchaseIso: "2026-03-02",
      valuationIso: "2026-07-01",
      ratePct: 100,
      dailyRates: cdiRates,
    });

    const partialCdb: CdbRetrospectivePositionInput = {
      id: "cdb-partial",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "6000.00",
      balance: partialObsBal,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-03-02"),
      dueDate: movementDate("2028-03-02"),
      movements: [
        {
          movementDate: movementDate("2026-03-02"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "10000.00",
          netAmount: "10000.00",
        },
        {
          movementDate: movementDate("2026-07-01"),
          originalType: "SELL",
          movementType: "DEBIT",
          currency: "BRL",
          amount: partialSellNet,
          netAmount: partialSellNet,
        },
      ],
      snapshots: [
        {
          observedOn: movementDate("2026-12-17"),
          balance: partialObsBal,
          positionDate: movementDate("2026-12-17"),
        },
      ],
    };

    // 2. CDB encerrado (TOTAL_WITHDRAWAL, amountOriginal = 0 após resgate total, com BUY + SELL comprovados)
    const closedSellNet = exactNetCdbBalance({
      principal: "5000.00",
      purchaseIso: "2026-04-01",
      valuationIso: "2026-09-15",
      ratePct: 100,
      dailyRates: cdiRates,
    });

    const closedCdb: CdbRetrospectivePositionInput = {
      id: "cdb-closed",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "TOTAL_WITHDRAWAL",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "0.00",
      balance: "0.00",
      positionDate: movementDate("2026-09-15"),
      purchaseDate: movementDate("2026-04-01"),
      dueDate: movementDate("2026-09-15"),
      movements: [
        {
          movementDate: movementDate("2026-04-01"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "5000.00",
          netAmount: "5000.00",
        },
        {
          movementDate: movementDate("2026-09-15"),
          originalType: "SELL",
          movementType: "DEBIT",
          currency: "BRL",
          amount: closedSellNet,
          netAmount: closedSellNet,
        },
      ],
    };

    const result = estimateCdbRetrospective({
      positions: [partialCdb, closedCdb],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });

    expect(result.available).toBe(true);
    expect(result.calibration.calibratedActiveCount).toBe(1);
    expect(result.calibration.calibratedClosedCount).toBe(1);
    expect(result.calibration.maxBalanceErrorPct).toBeLessThan(0.05);
    // Mês do resgate parcial (jul/26) e mês do encerramento total (set/26) devem ter ganho líquido positivo (sem perda fictícia!)
    const jul = result.monthlyGains.find((m) => m.monthKey === "2026-07");
    const sep = result.monthlyGains.find((m) => m.monthKey === "2026-09");
    expect(Number(jul?.gain)).toBeGreaterThan(0);
    expect(Number(sep?.gain)).toBeGreaterThan(0);
  });

  it("retorna indisponível sem inventar taxas quando CDI diário não está disponível e nunca contamina indicadores oficiais", () => {
    const pos: CdbRetrospectivePositionInput = {
      id: "cdb-1",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "10000.00",
      balance: "10500.00",
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-03-02"),
      dueDate: movementDate("2028-03-02"),
      movements: [],
    };

    const unavailable = estimateCdbRetrospective({
      positions: [pos],
      dailyCdiRates: null,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });
    expect(unavailable.available).toBe(false);
    expect(unavailable.evolution).toEqual([]);
    expect(unavailable.monthlyGains).toEqual([]);

    // Confirma que analyzeInvestmentsPortfolio permanece 100% observado-apenas (zero contaminação)
    const official = analyzeInvestmentsPortfolio({
      positions: [
        {
          id: "cdb-1",
          connectionId: "conn-1",
          name: "CDB Sintético",
          institution: "Banco Sintético",
          type: "FIXED_INCOME",
          subtype: "CDB",
          status: "ACTIVE",
          availability: "AVAILABLE",
          catalogToken: "tok",
          catalog: { availability: "AVAILABLE", catalogToken: "tok" },
          currency: "BRL",
          balance: "10500.00",
          amountOriginal: "10000.00",
          amountProfit: null,
          amountWithdrawal: "10500.00",
          liquidityCondition: "IMMEDIATE",
          purchaseDate: movementDate("2026-03-02"),
          dueDate: movementDate("2028-03-02"),
          positionDate: movementDate("2026-12-17"),
          indexer: "CDI",
          contractedRate: "100",
          fixedAnnualRate: null,
          observedTwelveMonthRate: null,
          movementsWindow: {
            available: true,
            fromIso: "2025-12-18",
            throughIso: "2026-12-17",
          },
          movements: [],
        },
      ],
      today: movementDate("2026-12-17"),
      historyPoints: [{ dateIso: "2026-12-17", totalBalance: "10500.00" }],
      isPeriodScoped: true,
    });
    expect(official.returnMethodology).toBe("unavailable");
    expect(official.monthlyGains).toEqual([]);
  });
});
