import { Decimal } from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  brazilianFixedIncomeIrRate,
  brazilianIofRate,
  estimateCdbRetrospective,
  hasEligibleCdbForEstimation,
  type CdbRetrospectivePositionInput,
  type DailyCdiRateInput,
} from "@/domain/finance/cdb-retrospective.mts";
import { analyzeInvestmentsPortfolio } from "@/domain/finance/investments-analytics.mts";
import { resolveInvestmentsPeriod } from "@/domain/finance/investments-period.mts";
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
  maturityIso,
}: {
  principal: string;
  purchaseIso: string;
  valuationIso: string;
  ratePct: number;
  dailyRates: DailyCdiRateInput[];
  maturityIso?: string;
}): string {
  const mult = new Decimal(ratePct).div(100);
  const capIso =
    maturityIso && maturityIso < valuationIso ? maturityIso : valuationIso;
  let gross = new Decimal(principal);
  for (const r of dailyRates) {
    if (r.dateIso < purchaseIso) continue;
    if (r.dateIso >= capIso) break;
    gross = gross.times(
      new Decimal(1).plus(new Decimal(r.dailyPercent).div(100).times(mult)),
    );
  }
  const held = Math.round(
    (movementDate(capIso).getTime() - movementDate(purchaseIso).getTime()) /
      86_400_000,
  );
  const p = new Decimal(principal);
  const grossYield = Decimal.max(0, gross.minus(p));
  const iof = grossYield.times(brazilianIofRate(held));
  const afterIof = grossYield.minus(iof);
  const ir = afterIof.times(brazilianFixedIncomeIrRate(held));
  return p.plus(afterIof.minus(ir)).toDecimalPlaces(2).toFixed(2);
}

const fullWindow = {
  available: true,
  fromIso: "2025-12-18",
  throughIso: "2026-12-17",
};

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

describe("Fase 15.1 — Calibração multi-snapshot, múltiplos aportes, cobertura individual e vencimentos", () => {
  const cdiRates = generateBusinessDayCdi("2026-01-02", "2026-12-17", "0.05");

  it("valida CDB contra TODOS os snapshots observados, reporta erro máx/médio e distingue janela sem referência observada", () => {
    const snapDates = [
      "2026-12-10",
      "2026-12-12", // Sábado: deve incluir CDI da sexta 2026-12-11 no intervalo [compra, 2026-12-12)
      "2026-12-14",
      "2026-12-17",
    ] as const;
    const balances = snapDates.map((d) =>
      exactNetCdbBalance({
        principal: "10000.00",
        purchaseIso: "2026-03-02",
        valuationIso: d,
        ratePct: 100,
        dailyRates: cdiRates,
      }),
    );

    const pos: CdbRetrospectivePositionInput = {
      id: "cdb-multi-snap",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "10000.00",
      balance: balances[3]!,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-03-02"),
      dueDate: movementDate("2028-03-02"),
      movementsWindow: fullWindow,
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
      snapshots: snapDates.map((d, i) => ({
        observedOn: movementDate(d),
        balance: balances[i]!,
        positionDate: movementDate(d),
        currency: "BRL",
      })),
    };

    const result = estimateCdbRetrospective({
      positions: [pos],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-18",
    });

    expect(result.available).toBe(true);
    expect(result.calibration.calibratedCount).toBe(1);
    expect(result.calibration.validatedDatesCount).toBe(4);
    expect(result.calibration.validatedChecksCount).toBe(4);
    expect(result.calibration.validatedFromIso).toBe("2026-12-10");
    expect(result.calibration.validatedToIso).toBe("2026-12-17");
    expect(result.calibration.hasUnobservedHistoricalSpan).toBe(true);
    expect(result.calibration.hasPartialCoverage).toBe(false);
    expect(result.calibration.maxBalanceErrorPct).toBeLessThan(0.01);
    expect(result.calibration.avgBalanceErrorPct).toBeLessThan(0.01);
    expect(result.calibration.maxYieldErrorPct).toBeLessThan(0.5);
    expect(result.calibration.avgYieldErrorPct).toBeLessThan(0.5);
    expect(result.monthlyGains.length).toBe(10); // mar/26..dez/26
    for (const m of result.monthlyGains) {
      expect(["estimated_closed", "estimated_partial"]).toContain(m.status);
      expect(Number(m.gain)).toBeGreaterThan(0);
    }
  });

  it("rejeita CDB quando um snapshot intermediário diverge, mesmo que o último snapshot bata exatamente", () => {
    const bal10 = exactNetCdbBalance({
      principal: "10000.00",
      purchaseIso: "2026-03-02",
      valuationIso: "2026-12-10",
      ratePct: 100,
      dailyRates: cdiRates,
    });
    const bal17 = exactNetCdbBalance({
      principal: "10000.00",
      purchaseIso: "2026-03-02",
      valuationIso: "2026-12-17",
      ratePct: 100,
      dailyRates: cdiRates,
    });
    // Desvia 3% no snapshot anterior enquanto o último snapshot permanece exato
    const corruptedBal10 = new Decimal(bal10).times("1.03").toFixed(2);

    const pos: CdbRetrospectivePositionInput = {
      id: "cdb-fail-mid-snap",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "10000.00",
      balance: bal17,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-03-02"),
      dueDate: movementDate("2028-03-02"),
      movementsWindow: fullWindow,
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
          observedOn: movementDate("2026-12-10"),
          balance: corruptedBal10,
          positionDate: movementDate("2026-12-10"),
          currency: "BRL",
        },
        {
          observedOn: movementDate("2026-12-17"),
          balance: bal17,
          positionDate: movementDate("2026-12-17"),
          currency: "BRL",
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
    expect(result.calibration.exclusionBreakdown.calibration_failed).toBe(1);
  });

  it("rejeita CDB quando o erro sobre o rendimento excede a tolerância, mesmo com erro de saldo pequeno", () => {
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
      movementsWindow: fullWindow,
      movements: [
        {
          movementDate: movementDate("2026-11-20"),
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
          balance: distortedObsBal,
          positionDate: movementDate("2026-12-17"),
          currency: "BRL",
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
    expect(result.calibration.exclusionBreakdown.calibration_failed).toBe(1);
  });

  it("simula múltiplos aportes em datas distintas com idades tributárias independentes (IOF + IR por lote)", () => {
    // Lote 1: R$ 6.000 em 02/03/2026 (> 180 dias em dez/26 -> IR 20%, IOF 0%)
    // Lote 2: R$ 4.000 em 01/12/2026 (13 dias em 14/12 e 16 dias em 17/12 -> IOF + IR 22,5%)
    const totalAt = (valIso: string) =>
      new Decimal(
        exactNetCdbBalance({
          principal: "6000.00",
          purchaseIso: "2026-03-02",
          valuationIso: valIso,
          ratePct: 100,
          dailyRates: cdiRates,
        }),
      )
        .plus(
          exactNetCdbBalance({
            principal: "4000.00",
            purchaseIso: "2026-12-01",
            valuationIso: valIso,
            ratePct: 100,
            dailyRates: cdiRates,
          }),
        )
        .toFixed(2);

    const bal14 = totalAt("2026-12-14");
    const bal17 = totalAt("2026-12-17");

    const multiLotCdb: CdbRetrospectivePositionInput = {
      id: "cdb-multi-lot",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "10000.00",
      balance: bal17,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-03-02"),
      dueDate: movementDate("2028-03-02"),
      movementsWindow: fullWindow,
      movements: [
        {
          movementDate: movementDate("2026-03-02"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "6000.00",
          netAmount: "6000.00",
        },
        {
          movementDate: movementDate("2026-12-01"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "4000.00",
          netAmount: "4000.00",
        },
      ],
      snapshots: [
        {
          observedOn: movementDate("2026-12-14"),
          balance: bal14,
          positionDate: movementDate("2026-12-14"),
          currency: "BRL",
        },
        {
          observedOn: movementDate("2026-12-17"),
          balance: bal17,
          positionDate: movementDate("2026-12-17"),
          currency: "BRL",
        },
      ],
    };

    const result = estimateCdbRetrospective({
      positions: [multiLotCdb],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });

    expect(result.available).toBe(true);
    expect(result.calibration.calibratedCount).toBe(1);
    expect(result.calibration.validatedDatesCount).toBe(2);
    expect(result.calibration.maxBalanceErrorPct).toBeLessThan(0.01);
    expect(result.calibration.maxYieldErrorPct).toBeLessThan(0.5);

    // Antes de 01/12/2026, apenas o Lote 1 (R$ 6.000) deve compor o capital
    const novEnd = result.evolution.find((pt) => pt.dateIso === "2026-11-30");
    const decStart = result.evolution.find((pt) => pt.dateIso === "2026-12-01");
    expect(novEnd?.estimatedCapital).toBe("6000.00");
    expect(decStart?.estimatedCapital).toBe("10000.00");

    // Dezembro não deve contar o aporte de R$ 4.000 como rendimento
    const decGain = result.monthlyGains.find((m) => m.monthKey === "2026-12");
    expect(Number(decGain?.gain)).toBeGreaterThan(0);
    expect(Number(decGain?.gain)).toBeLessThan(200);
  });

  it("exclui posição com lotes irreconciliáveis e informa cobertura parcial junto a CDBs válidos", () => {
    const validBal = exactNetCdbBalance({
      principal: "5000.00",
      purchaseIso: "2026-04-01",
      valuationIso: "2026-12-17",
      ratePct: 100,
      dailyRates: cdiRates,
    });

    const validCdb: CdbRetrospectivePositionInput = {
      id: "cdb-valid",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "5000.00",
      balance: validBal,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-04-01"),
      dueDate: movementDate("2028-04-01"),
      movementsWindow: fullWindow,
      movements: [
        {
          movementDate: movementDate("2026-04-01"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "5000.00",
          netAmount: "5000.00",
        },
      ],
      snapshots: [
        {
          observedOn: movementDate("2026-12-17"),
          balance: validBal,
          positionDate: movementDate("2026-12-17"),
          currency: "BRL",
        },
      ],
    };

    // Soma de BUYs (R$ 8.000) diverge de amountOriginal (R$ 10.000) sem resgates -> excluir!
    const unreconcilableCdb: CdbRetrospectivePositionInput = {
      ...validCdb,
      id: "cdb-missing-lot",
      amountOriginal: "10000.00",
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
          movementDate: movementDate("2026-06-01"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "3000.00",
          netAmount: "3000.00",
        },
      ],
    };

    // Movimento com valor desconhecido -> excluir!
    const unknownAmtCdb: CdbRetrospectivePositionInput = {
      ...validCdb,
      id: "cdb-unknown-amt",
      movements: [
        {
          movementDate: movementDate("2026-04-01"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: null,
          netAmount: null,
        },
      ],
    };

    const result = estimateCdbRetrospective({
      positions: [validCdb, unreconcilableCdb, unknownAmtCdb],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });

    expect(result.available).toBe(true);
    expect(result.calibration.totalPositionsCount).toBe(3);
    expect(result.calibration.calibratedCount).toBe(1);
    expect(result.calibration.excludedCount).toBe(2);
    expect(result.calibration.hasPartialCoverage).toBe(true);
    expect(result.calibration.exclusionBreakdown.unreconcilable_lots).toBe(2);
  });

  it("valida cobertura de movimentações individualmente por posição e instituição", () => {
    const bal = exactNetCdbBalance({
      principal: "5000.00",
      purchaseIso: "2026-04-01",
      valuationIso: "2026-12-17",
      ratePct: 100,
      dailyRates: cdiRates,
    });

    const coveredPos: CdbRetrospectivePositionInput = {
      id: "cdb-inst-a",
      connectionId: "conn-a",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "5000.00",
      balance: bal,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-04-01"),
      dueDate: movementDate("2028-04-01"),
      movementsWindow: {
        available: true,
        fromIso: "2025-12-18",
        throughIso: "2026-12-17",
      },
      movements: [
        {
          movementDate: movementDate("2026-04-01"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "5000.00",
          netAmount: "5000.00",
        },
      ],
      snapshots: [
        {
          observedOn: movementDate("2026-12-17"),
          balance: bal,
          positionDate: movementDate("2026-12-17"),
          currency: "BRL",
        },
      ],
    };

    const unavailableConnPos: CdbRetrospectivePositionInput = {
      ...coveredPos,
      id: "cdb-inst-b-no-cp",
      connectionId: "conn-b",
      movementsWindow: { available: false, fromIso: null, throughIso: null },
    };

    const preWindowPos: CdbRetrospectivePositionInput = {
      ...coveredPos,
      id: "cdb-inst-a-old",
      connectionId: "conn-a",
      purchaseDate: movementDate("2026-01-05"),
      movementsWindow: {
        available: true,
        fromIso: "2026-03-01",
        throughIso: "2026-12-17",
      },
    };

    const result = estimateCdbRetrospective({
      positions: [coveredPos, unavailableConnPos, preWindowPos],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });

    expect(result.available).toBe(true);
    expect(result.calibration.calibratedCount).toBe(1);
    expect(result.calibration.excludedCount).toBe(2);
    expect(result.calibration.hasPartialCoverage).toBe(true);
    expect(
      result.calibration.exclusionBreakdown.insufficient_movement_coverage,
    ).toBe(2);
  });

  it("trata resgate parcial, posição encerrada com snapshot pré-resgate e respeita vencimento (dueDate)", () => {
    // 1. CDB ativo com resgate parcial em 01/07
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
      movementsWindow: fullWindow,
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
          currency: "BRL",
        },
      ],
    };

    // 2. CDB encerrado (TOTAL_WITHDRAWAL) validado em snapshot pré-encerramento + resgate final
    const closedPreSnapBal = exactNetCdbBalance({
      principal: "5000.00",
      purchaseIso: "2026-04-01",
      valuationIso: "2026-09-01",
      ratePct: 100,
      dailyRates: cdiRates,
    });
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
      movementsWindow: fullWindow,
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
      snapshots: [
        {
          observedOn: movementDate("2026-09-01"),
          balance: closedPreSnapBal,
          positionDate: movementDate("2026-09-01"),
          currency: "BRL",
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
    expect(result.calibration.validatedChecksCount).toBe(2); // partial(12-17) + closed pre-close snapshot(09-01)
    expect(result.calibration.validatedClosureChecksCount).toBe(1); // closed final SELL(09-15) separado dos snapshots
    expect(result.calibration.maxBalanceErrorPct).toBeLessThan(0.05);

    const jul = result.monthlyGains.find((m) => m.monthKey === "2026-07");
    const sep = result.monthlyGains.find((m) => m.monthKey === "2026-09");
    expect(Number(jul?.gain)).toBeGreaterThan(0);
    expect(Number(sep?.gain)).toBeGreaterThan(0);

    // 3. CDB vencido em 2026-10-01 não deve continuar acumulando juros após o vencimento
    const maturedBal = exactNetCdbBalance({
      principal: "3000.00",
      purchaseIso: "2026-03-02",
      valuationIso: "2026-12-17",
      maturityIso: "2026-10-01",
      ratePct: 100,
      dailyRates: cdiRates,
    });
    const maturedCdb: CdbRetrospectivePositionInput = {
      id: "cdb-matured",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "3000.00",
      balance: maturedBal,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-03-02"),
      dueDate: movementDate("2026-10-01"),
      movementsWindow: fullWindow,
      movements: [
        {
          movementDate: movementDate("2026-03-02"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "3000.00",
          netAmount: "3000.00",
        },
      ],
      snapshots: [
        {
          observedOn: movementDate("2026-12-17"),
          balance: maturedBal,
          positionDate: movementDate("2026-12-17"),
          currency: "BRL",
        },
      ],
    };

    const maturedRes = estimateCdbRetrospective({
      positions: [maturedCdb],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });
    expect(maturedRes.available).toBe(true);
    const novGain = maturedRes.monthlyGains.find(
      (m) => m.monthKey === "2026-11",
    );
    expect(novGain?.gain).toBe("0.00");
  });

  it("pré-verificação leve (lazy opt-in) detecta elegibilidade sem chamadas externas e indicadores oficiais nunca são contaminados", () => {
    const eligible = {
      type: "FIXED_INCOME",
      subtype: "CDB",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      purchaseDate: movementDate("2026-03-02"),
      movementsWindow: fullWindow,
    };
    const uncovered = {
      ...eligible,
      movementsWindow: { available: false, fromIso: null, throughIso: null },
    };
    const nonCdb = {
      ...eligible,
      type: "EQUITY",
      subtype: "ETF",
      indexer: null,
    };

    expect(hasEligibleCdbForEstimation([uncovered, nonCdb])).toBe(false);
    expect(hasEligibleCdbForEstimation([uncovered, eligible])).toBe(true);

    const pos: CdbRetrospectivePositionInput = {
      id: "cdb-1",
      ...eligible,
      status: "ACTIVE",
      amountOriginal: "10000.00",
      balance: "10500.00",
      positionDate: movementDate("2026-12-17"),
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
          movementsWindow: fullWindow,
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

  it("respeita exatamente os meses-calendário dos presets 3m, 6m e 12m, virada de ano e período personalizado", () => {
    const longCdi = generateBusinessDayCdi("2026-01-02", "2027-02-15", "0.05");
    const bal2026 = exactNetCdbBalance({
      principal: "10000.00",
      purchaseIso: "2026-01-02",
      valuationIso: "2026-12-17",
      ratePct: 100,
      dailyRates: longCdi,
    });
    const bal2027 = exactNetCdbBalance({
      principal: "10000.00",
      purchaseIso: "2026-01-02",
      valuationIso: "2027-02-15",
      ratePct: 100,
      dailyRates: longCdi,
    });

    const cdb2026: CdbRetrospectivePositionInput = {
      id: "cdb-long-2026",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "10000.00",
      balance: bal2026,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-01-02"),
      dueDate: movementDate("2028-01-02"),
      movementsWindow: {
        available: true,
        fromIso: "2025-12-20",
        throughIso: "2026-12-20",
      },
      movements: [
        {
          movementDate: movementDate("2026-01-02"),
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
          balance: bal2026,
          positionDate: movementDate("2026-12-17"),
          currency: "BRL",
        },
      ],
    };

    const todayDec = movementDate("2026-12-20");
    const p3m = resolveInvestmentsPeriod({ periodo: "3m" }, todayDec);
    const p6m = resolveInvestmentsPeriod({ periodo: "6m" }, todayDec);
    const p12m = resolveInvestmentsPeriod({ periodo: "12m" }, todayDec);
    const pCustom = resolveInvestmentsPeriod(
      { inicio: "2026-08-15", fim: "2026-10-20" },
      todayDec,
    );

    const res3m = estimateCdbRetrospective({
      positions: [cdb2026],
      dailyCdiRates: cdiRates,
      periodFromIso: p3m.fromIso,
      periodToIso: p3m.toIso,
    });
    expect(p3m.fromIso).toBe("2026-10-01");
    expect(res3m.monthlyGains.map((m) => m.monthKey)).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
    ]);

    const res6m = estimateCdbRetrospective({
      positions: [cdb2026],
      dailyCdiRates: cdiRates,
      periodFromIso: p6m.fromIso,
      periodToIso: p6m.toIso,
    });
    expect(p6m.fromIso).toBe("2026-07-01");
    expect(res6m.monthlyGains.map((m) => m.monthKey)).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);

    const res12m = estimateCdbRetrospective({
      positions: [cdb2026],
      dailyCdiRates: cdiRates,
      periodFromIso: p12m.fromIso,
      periodToIso: p12m.toIso,
    });
    expect(p12m.fromIso).toBe("2026-01-01");
    expect(res12m.monthlyGains).toHaveLength(12);
    expect(res12m.monthlyGains[0]!.monthKey).toBe("2026-01");
    expect(res12m.monthlyGains[11]!.monthKey).toBe("2026-12");

    const resCustom = estimateCdbRetrospective({
      positions: [cdb2026],
      dailyCdiRates: cdiRates,
      periodFromIso: pCustom.fromIso,
      periodToIso: pCustom.toIso,
    });
    expect(resCustom.monthlyGains.map((m) => m.monthKey)).toEqual([
      "2026-08",
      "2026-09",
      "2026-10",
    ]);
    expect(resCustom.monthlyGains[0]!.status).toBe("estimated_partial");
    expect(resCustom.monthlyGains[1]!.status).toBe("estimated_closed");
    expect(resCustom.monthlyGains[2]!.status).toBe("estimated_partial");

    // Virada de ano (hoje = 15/02/2027)
    const cdb2027: CdbRetrospectivePositionInput = {
      ...cdb2026,
      id: "cdb-long-2027",
      balance: bal2027,
      positionDate: movementDate("2027-02-15"),
      movementsWindow: {
        available: true,
        fromIso: "2026-01-01",
        throughIso: "2027-02-15",
      },
      snapshots: [
        {
          observedOn: movementDate("2027-02-15"),
          balance: bal2027,
          positionDate: movementDate("2027-02-15"),
          currency: "BRL",
        },
      ],
    };
    const todayFeb = movementDate("2027-02-15");
    const r3mRoll = estimateCdbRetrospective({
      positions: [cdb2027],
      dailyCdiRates: longCdi,
      periodFromIso: resolveInvestmentsPeriod({ periodo: "3m" }, todayFeb)
        .fromIso,
      periodToIso: "2027-02-15",
    });
    expect(r3mRoll.monthlyGains.map((m) => m.monthKey)).toEqual([
      "2026-12",
      "2027-01",
      "2027-02",
    ]);

    const r6mRoll = estimateCdbRetrospective({
      positions: [cdb2027],
      dailyCdiRates: longCdi,
      periodFromIso: resolveInvestmentsPeriod({ periodo: "6m" }, todayFeb)
        .fromIso,
      periodToIso: "2027-02-15",
    });
    expect(r6mRoll.monthlyGains.map((m) => m.monthKey)).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);

    const r12mRoll = estimateCdbRetrospective({
      positions: [cdb2027],
      dailyCdiRates: longCdi,
      periodFromIso: resolveInvestmentsPeriod({ periodo: "12m" }, todayFeb)
        .fromIso,
      periodToIso: "2027-02-15",
    });
    expect(r12mRoll.monthlyGains).toHaveLength(12);
    expect(r12mRoll.monthlyGains[0]!.monthKey).toBe("2026-03");
    expect(r12mRoll.monthlyGains[11]!.monthKey).toBe("2027-02");
  });

  it("valida movementsWindow.throughIso individualmente: rejeita data ausente ou saldo posterior e limita estimativa à cobertura comprovada", () => {
    const balNov30 = exactNetCdbBalance({
      principal: "5000.00",
      purchaseIso: "2026-04-01",
      valuationIso: "2026-11-30",
      ratePct: 100,
      dailyRates: cdiRates,
    });
    const balDec10 = exactNetCdbBalance({
      principal: "5000.00",
      purchaseIso: "2026-04-01",
      valuationIso: "2026-12-10",
      ratePct: 100,
      dailyRates: cdiRates,
    });
    const balDec17 = exactNetCdbBalance({
      principal: "5000.00",
      purchaseIso: "2026-04-01",
      valuationIso: "2026-12-17",
      ratePct: 100,
      dailyRates: cdiRates,
    });

    const baseBuy = [
      {
        movementDate: movementDate("2026-04-01"),
        originalType: "BUY",
        movementType: "CREDIT",
        currency: "BRL",
        amount: "5000.00",
        netAmount: "5000.00",
      },
    ];

    // 1. throughIso ausente -> não elegível e excluído
    const missingThrough: CdbRetrospectivePositionInput = {
      id: "cdb-no-through",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "5000.00",
      balance: balDec17,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-04-01"),
      dueDate: movementDate("2028-04-01"),
      movementsWindow: {
        available: true,
        fromIso: "2025-12-18",
        throughIso: null,
      },
      movements: baseBuy,
      snapshots: [
        {
          observedOn: movementDate("2026-12-17"),
          balance: balDec17,
          positionDate: movementDate("2026-12-17"),
          currency: "BRL",
        },
      ],
    };
    expect(hasEligibleCdbForEstimation([missingThrough])).toBe(false);
    const missingRes = estimateCdbRetrospective({
      positions: [missingThrough],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });
    expect(missingRes.available).toBe(false);
    expect(
      missingRes.calibration.exclusionBreakdown.insufficient_movement_coverage,
    ).toBe(1);

    // 2. Sincronização de movimentações atrasada atrás do saldo observado (throughIso = 30/11, positionDate = 17/12) -> excluído!
    const laggingBehindBalance: CdbRetrospectivePositionInput = {
      ...missingThrough,
      id: "cdb-lagging-mov",
      movementsWindow: {
        available: true,
        fromIso: "2025-12-18",
        throughIso: "2026-11-30",
      },
    };
    const laggingRes = estimateCdbRetrospective({
      positions: [laggingBehindBalance],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });
    expect(laggingRes.available).toBe(false);
    expect(
      laggingRes.calibration.exclusionBreakdown.insufficient_movement_coverage,
    ).toBe(1);

    // 3. Posição inteira sincronizada apenas até 10/12 (saldo e movimentações = 10/12), com pedido até 17/12 ->
    //    DEVE limitar estritamente a curva a 10/12 (nunca extrapolar 11/12..17/12 sem cobertura de movimentações!)
    const pausedDec10: CdbRetrospectivePositionInput = {
      ...missingThrough,
      id: "cdb-paused-dec10",
      balance: balDec10,
      positionDate: movementDate("2026-12-10"),
      movementsWindow: {
        available: true,
        fromIso: "2025-12-18",
        throughIso: "2026-12-10",
      },
      snapshots: [
        {
          observedOn: movementDate("2026-12-10"),
          balance: balDec10,
          positionDate: movementDate("2026-12-10"),
          currency: "BRL",
        },
      ],
    };
    const cappedRes = estimateCdbRetrospective({
      positions: [pausedDec10],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });
    expect(cappedRes.available).toBe(true);
    expect(cappedRes.calibration.toIso).toBe("2026-12-10");
    expect(cappedRes.calibration.movementCoverageThroughIso).toBe("2026-12-10");
    expect(cappedRes.evolution[cappedRes.evolution.length - 1]!.dateIso).toBe(
      "2026-12-10",
    );

    // 4. Carteira mista: Banco A atualizado até 17/12 + Banco B travado em 30/11 (> 7 dias atrás) ->
    //    Banco B excluído conservadoramente (cobertura parcial) e Banco A preservado até 17/12
    const freshBankA: CdbRetrospectivePositionInput = {
      ...missingThrough,
      id: "cdb-fresh-a",
      connectionId: "conn-a",
      movementsWindow: fullWindow,
    };
    const staleBankB: CdbRetrospectivePositionInput = {
      ...missingThrough,
      id: "cdb-stale-b",
      connectionId: "conn-b",
      balance: balNov30,
      positionDate: movementDate("2026-11-30"),
      movementsWindow: {
        available: true,
        fromIso: "2025-12-18",
        throughIso: "2026-11-30",
      },
      snapshots: [
        {
          observedOn: movementDate("2026-11-30"),
          balance: balNov30,
          positionDate: movementDate("2026-11-30"),
          currency: "BRL",
        },
      ],
    };
    const mixedRes = estimateCdbRetrospective({
      positions: [freshBankA, staleBankB],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });
    expect(mixedRes.available).toBe(true);
    expect(mixedRes.calibration.calibratedCount).toBe(1);
    expect(mixedRes.calibration.excludedCount).toBe(1);
    expect(mixedRes.calibration.hasPartialCoverage).toBe(true);
    expect(
      mixedRes.calibration.exclusionBreakdown.insufficient_movement_coverage,
    ).toBe(1);
    expect(mixedRes.calibration.toIso).toBe("2026-12-17");
  });

  it("separa data de encerramento individual (SELL) das datas de snapshots observados da carteira", () => {
    const activeBal10 = exactNetCdbBalance({
      principal: "8000.00",
      purchaseIso: "2026-05-04",
      valuationIso: "2026-12-10",
      ratePct: 100,
      dailyRates: cdiRates,
    });
    const activeBal17 = exactNetCdbBalance({
      principal: "8000.00",
      purchaseIso: "2026-05-04",
      valuationIso: "2026-12-17",
      ratePct: 100,
      dailyRates: cdiRates,
    });
    const closedSellNov19 = exactNetCdbBalance({
      principal: "2000.00",
      purchaseIso: "2026-11-06",
      valuationIso: "2026-11-19",
      ratePct: 100,
      dailyRates: cdiRates,
    });

    const activeCdb: CdbRetrospectivePositionInput = {
      id: "cdb-active-dec",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "8000.00",
      balance: activeBal17,
      positionDate: movementDate("2026-12-17"),
      purchaseDate: movementDate("2026-05-04"),
      dueDate: movementDate("2028-05-04"),
      movementsWindow: fullWindow,
      movements: [
        {
          movementDate: movementDate("2026-05-04"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "8000.00",
          netAmount: "8000.00",
        },
      ],
      snapshots: [
        {
          observedOn: movementDate("2026-12-10"),
          balance: activeBal10,
          positionDate: movementDate("2026-12-10"),
          currency: "BRL",
        },
        {
          observedOn: movementDate("2026-12-17"),
          balance: activeBal17,
          positionDate: movementDate("2026-12-17"),
          currency: "BRL",
        },
      ],
    };

    const closedNov19: CdbRetrospectivePositionInput = {
      id: "cdb-closed-nov19",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "TOTAL_WITHDRAWAL",
      currency: "BRL",
      indexer: "CDI",
      contractedRate: "100",
      fixedAnnualRate: null,
      amountOriginal: "0.00",
      balance: "0.00",
      positionDate: movementDate("2026-12-08"),
      purchaseDate: movementDate("2026-11-06"),
      dueDate: movementDate("2026-11-19"),
      movementsWindow: fullWindow,
      movements: [
        {
          movementDate: movementDate("2026-11-06"),
          originalType: "BUY",
          movementType: "CREDIT",
          currency: "BRL",
          amount: "2000.00",
          netAmount: "2000.00",
        },
        {
          movementDate: movementDate("2026-11-19"),
          originalType: "SELL",
          movementType: "DEBIT",
          currency: "BRL",
          amount: closedSellNov19,
          netAmount: closedSellNov19,
        },
      ],
      snapshots: [],
    };

    const res = estimateCdbRetrospective({
      positions: [activeCdb, closedNov19],
      dailyCdiRates: cdiRates,
      periodFromIso: null,
      periodToIso: "2026-12-17",
    });

    expect(res.available).toBe(true);
    expect(res.calibration.calibratedActiveCount).toBe(1);
    expect(res.calibration.calibratedClosedCount).toBe(1);
    // 19/11 NÃO deve aparecer como início de snapshots observados da carteira!
    expect(res.calibration.validatedFromIso).toBe("2026-12-10");
    expect(res.calibration.validatedToIso).toBe("2026-12-17");
    expect(res.calibration.validatedDatesCount).toBe(2);
    expect(res.calibration.validatedChecksCount).toBe(2);
    expect(res.calibration.validatedClosureChecksCount).toBe(1);
    expect(res.calibration.hasUnobservedHistoricalSpan).toBe(true);
  });
});
