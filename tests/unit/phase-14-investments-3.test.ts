import { describe, expect, it } from "vitest";
import {
  analyzeInvestmentsPortfolio,
  type InvestmentPositionAnalyticsInput,
  type ObservedHistoryPoint,
} from "../../src/domain/finance/investments-analytics.mts";
import { compoundMonthlyBenchmarkRows } from "../../src/server/data/market-benchmarks.mts";

describe("Fase 14 — Investimentos 3.0 (ganhos mensais, BCB, capital e desempenho por ativo)", () => {
  it("aplica ponderação temporal real no Modified Dietz mensal em vez de peso fixo 0,5", () => {
    const basePos: InvestmentPositionAnalyticsInput = {
      id: "inv-dietz",
      connectionId: "conn-1",
      name: "CDB Horizonte",
      institution: "Banco Horizonte",
      type: "FIXED_INCOME",
      subtype: "CDB",
      status: "ACTIVE",
      availability: "AVAILABLE",
      currency: "BRL",
      balance: "15300.00",
      amountOriginal: "15000.00",
      amountProfit: null,
      amountWithdrawal: "15300.00",
      positionDate: new Date("2026-02-28T00:00:00Z"),
      movementsWindow: {
        available: true,
        fromIso: "2026-01-01",
        throughIso: "2026-02-28",
      },
      movements: [],
    };

    const historyPoints: ObservedHistoryPoint[] = [
      { dateIso: "2026-01-31", totalBalance: "10000.00" },
      { dateIso: "2026-02-28", totalBalance: "15300.00" },
    ];

    // Aporte de R$ 5.000 no dia 25/02 (peso real = 3/28 = 0,1071 -> denom ≈ 10.535,71 -> ret ≈ +2,85%)
    const lateInflow = analyzeInvestmentsPortfolio({
      positions: [
        {
          ...basePos,
          movements: [
            {
              movementDate: new Date("2026-02-25T00:00:00Z"),
              originalType: "BUY",
              movementType: "BUY",
              currency: "BRL",
              amount: "5000.00",
              netAmount: "5000.00",
            },
          ],
        },
      ],
      historyPoints,
      today: new Date("2026-02-28T12:00:00Z"),
    });

    // Aporte de R$ 5.000 no dia 03/02 (peso real = 25/28 = 0,8929 -> denom ≈ 14.464,29 -> ret ≈ +2,07%)
    const earlyInflow = analyzeInvestmentsPortfolio({
      positions: [
        {
          ...basePos,
          movements: [
            {
              movementDate: new Date("2026-02-03T00:00:00Z"),
              originalType: "BUY",
              movementType: "BUY",
              currency: "BRL",
              amount: "5000.00",
              netAmount: "5000.00",
            },
          ],
        },
      ],
      historyPoints,
      today: new Date("2026-02-28T12:00:00Z"),
    });

    expect(lateInflow.monthlyGains).toHaveLength(1);
    expect(earlyInflow.monthlyGains).toHaveLength(1);
    expect(lateInflow.monthlyGains[0]?.gain).toBe("300.00");
    expect(earlyInflow.monthlyGains[0]?.gain).toBe("300.00");
    expect(lateInflow.monthlyGains[0]?.status).toBe("closed");
    // Com peso fixo 0,5 ambos dariam exatamente 2,40%; com peso temporal real devem ser 2,85% vs 2,07%
    expect(lateInflow.monthlyGains[0]?.returnPercent).toBe(2.85);
    expect(earlyInflow.monthlyGains[0]?.returnPercent).toBe(2.07);
  });

  it("não atribui ganhos de múltiplos meses a um único mês em lacunas e diferencia meses fechados de parciais", () => {
    const positions: InvestmentPositionAnalyticsInput[] = [
      {
        id: "inv-6m",
        connectionId: "conn-1",
        name: "Carteira Consolidada",
        institution: "Banco Horizonte",
        type: "FIXED_INCOME",
        subtype: "CDB",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        balance: "32450.00",
        amountOriginal: "22000.00",
        amountProfit: "1800.00",
        amountWithdrawal: "32450.00",
        purchaseDate: new Date("2025-11-10T00:00:00Z"),
        positionDate: new Date("2026-12-19T00:00:00Z"),
        movementsWindow: {
          available: true,
          fromIso: "2026-01-01",
          throughIso: "2026-12-19",
        },
        movements: [
          {
            movementDate: new Date("2026-06-10T00:00:00Z"),
            originalType: "BUY",
            movementType: "BUY",
            currency: "BRL",
            amount: "2500.00",
            netAmount: "2500.00",
          },
          {
            movementDate: new Date("2026-07-18T00:00:00Z"),
            originalType: "SELL",
            movementType: "SELL",
            currency: "BRL",
            amount: "1200.00",
            netAmount: "1200.00",
          },
          {
            movementDate: new Date("2026-08-15T00:00:00Z"),
            originalType: "BUY",
            movementType: "BUY",
            currency: "BRL",
            amount: "1800.00",
            netAmount: "1800.00",
          },
          {
            movementDate: new Date("2026-10-12T00:00:00Z"),
            originalType: "BUY",
            movementType: "BUY",
            currency: "BRL",
            amount: "1400.00",
            netAmount: "1400.00",
          },
          {
            movementDate: new Date("2026-11-05T00:00:00Z"),
            originalType: "BUY",
            movementType: "BUY",
            currency: "BRL",
            amount: "1500.00",
            netAmount: "1500.00",
          },
          {
            movementDate: new Date("2026-12-03T00:00:00Z"),
            originalType: "BUY",
            movementType: "BUY",
            currency: "BRL",
            amount: "2100.00",
            netAmount: "2100.00",
          },
        ],
      },
    ];

    // 7 meses com lacuna proposital em 2026-09 (sem snapshots em set/26) e dez/26 parcial (19/12)
    const historyPoints: ObservedHistoryPoint[] = [
      { dateIso: "2026-05-31", totalBalance: "22000.00" },
      { dateIso: "2026-06-30", totalBalance: "24850.00" }, // +350 (fechado)
      { dateIso: "2026-07-31", totalBalance: "23180.00" }, // -470 (fechado negativo)
      { dateIso: "2026-08-31", totalBalance: "25490.00" }, // +510 (fechado)
      // 2026-09 ausente!
      { dateIso: "2026-10-01", totalBalance: "26100.00" }, // início out/26 -> não absorve set/26
      { dateIso: "2026-10-31", totalBalance: "27920.00" }, // +420 (fechado intra-mês)
      { dateIso: "2026-11-30", totalBalance: "30050.00" }, // +630 (fechado)
      { dateIso: "2026-12-19", totalBalance: "32450.00" }, // +300 (parcial)
    ];

    const result = analyzeInvestmentsPortfolio({
      positions,
      historyPoints,
      today: new Date("2026-12-19T12:00:00Z"),
    });

    // Lacuna em set/26 explicitamente registrada e não atribuída a out/26
    expect(result.monthlyGainsGaps).toEqual(["2026-09"]);
    expect(result.monthlyGains.map((m) => m.monthKey)).toEqual([
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);

    const byMonth = Object.fromEntries(
      result.monthlyGains.map((m) => [m.monthKey, m]),
    );
    expect(byMonth["2026-06"]?.gain).toBe("350.00");
    expect(byMonth["2026-06"]?.status).toBe("closed");
    expect(byMonth["2026-07"]?.gain).toBe("-470.00");
    expect(byMonth["2026-07"]?.status).toBe("closed");
    expect(byMonth["2026-10"]?.gain).toBe("420.00");
    expect(byMonth["2026-10"]?.startDateIso).toBe("2026-10-01");
    expect(byMonth["2026-10"]?.status).toBe("closed");
    expect(byMonth["2026-12"]?.gain).toBe("300.00");
    expect(byMonth["2026-12"]?.status).toBe("partial");

    // Separa claramente aportes líquidos do período vs capital original
    expect(result.capitalSource).toBe("movements");
    expect(result.periodNetFlows).toBe("8100.00");
    expect(result.originalCapitalTotal).toBe("22000.00");
    expect(result.originalCapitalCoverageCount).toBe(1);

    // Origem e período do desempenho individual
    const perf = result.positionPerformance["inv-6m"];
    expect(perf?.originLabel).toBe("Acumulado · instituição");
    expect(perf?.periodLabel).toBe("Desde 10/11/2025 até 19/12/2026");
  });

  it("ignora mês seguinte a uma lacuna quando não há snapshot de abertura no próprio mês", () => {
    const positions: InvestmentPositionAnalyticsInput[] = [
      {
        id: "inv-gap",
        connectionId: "conn-1",
        name: "Tesouro IPCA+",
        institution: "Banco Horizonte",
        type: "FIXED_INCOME",
        subtype: "TREASURY",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        balance: "13000.00",
        movementsWindow: {
          available: true,
          fromIso: "2026-01-01",
          throughIso: "2026-05-31",
        },
        movements: [],
      },
    ];

    const result = analyzeInvestmentsPortfolio({
      positions,
      historyPoints: [
        { dateIso: "2026-01-31", totalBalance: "10000.00" },
        { dateIso: "2026-02-28", totalBalance: "10500.00" },
        // 2026-03 ausente; 2026-04 só tem fechamento 30/04 -> não pode receber 2 meses de ganho!
        { dateIso: "2026-04-30", totalBalance: "12000.00" },
        { dateIso: "2026-05-31", totalBalance: "13000.00" },
      ],
      today: new Date("2026-05-31T12:00:00Z"),
    });

    expect(result.monthlyGainsGaps).toEqual(["2026-03"]);
    expect(result.monthlyGains.map((m) => m.monthKey)).toEqual([
      "2026-02",
      "2026-05",
    ]);
  });

  it("ordena cronologicamente séries do BCB SGS e rejeita duplicidades e lacunas mensais", () => {
    // Ordem decrescente (como pode vir do endpoint BCB) deve ser ordenada cronologicamente
    const reversed = compoundMonthlyBenchmarkRows(
      [
        { data: "01/03/2026", valor: "1.00" },
        { data: "01/02/2026", valor: "1.00" },
        { data: "01/01/2026", valor: "1.00" },
      ],
      3,
    );
    expect(reversed).toEqual({
      percent: 3.03,
      fromDate: "01/01/2026",
      toDate: "01/03/2026",
      monthsCount: 3,
    });

    // Duplicidade no mesmo mês -> rejeitada
    const duplicated = compoundMonthlyBenchmarkRows(
      [
        { data: "01/01/2026", valor: "1.00" },
        { data: "15/01/2026", valor: "0.50" },
        { data: "01/02/2026", valor: "1.00" },
      ],
      2,
    );
    expect(duplicated).toBeNull();

    // Lacuna mensal (pula fevereiro) -> rejeitada
    const gapped = compoundMonthlyBenchmarkRows(
      [
        { data: "01/01/2026", valor: "1.00" },
        { data: "01/03/2026", valor: "1.00" },
      ],
      2,
    );
    expect(gapped).toBeNull();
  });

  it("não fabrica ganhos mensais sem cobertura de movimentações e identifica origem individual", () => {
    const positions: InvestmentPositionAnalyticsInput[] = [
      {
        id: "inv-rf",
        connectionId: "conn-1",
        name: "Tesouro Selic",
        institution: "Banco Horizonte",
        type: "FIXED_INCOME",
        subtype: "TREASURY",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        balance: "12000.00",
        amountOriginal: "10000.00",
        amountProfit: null,
        amountWithdrawal: null,
        observedTwelveMonthRate: null,
        positionDate: new Date("2026-03-31T00:00:00Z"),
        dueDate: null,
        movementsWindow: {
          available: false,
          fromIso: null,
          throughIso: null,
        },
        movements: [],
      },
      {
        id: "inv-partial",
        connectionId: "conn-1",
        name: "Fundo Multimercado",
        institution: "Banco Horizonte",
        type: "MUTUAL_FUND",
        subtype: null,
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        balance: "6000.00",
        amountOriginal: "10000.00",
        amountProfit: null,
        amountWithdrawal: null,
        observedTwelveMonthRate: null,
        positionDate: new Date("2026-03-31T00:00:00Z"),
        dueDate: null,
        movementsWindow: {
          available: true,
          fromIso: "2026-01-01",
          throughIso: "2026-03-31",
        },
        movements: [
          {
            movementDate: new Date("2026-02-15T00:00:00Z"),
            originalType: "SELL",
            movementType: "SELL",
            currency: "BRL",
            amount: "4500.00",
            netAmount: "4500.00",
          },
        ],
      },
    ];

    const result = analyzeInvestmentsPortfolio({
      positions,
      historyPoints: [
        { dateIso: "2026-01-31", totalBalance: "15000.00" },
        { dateIso: "2026-02-28", totalBalance: "18000.00" },
      ],
      today: new Date("2026-03-31T12:00:00Z"),
    });

    expect(result.monthlyGains).toEqual([]);
    expect(result.positionPerformance["inv-rf"]?.source).toBe(
      "original_capital",
    );
    expect(result.positionPerformance["inv-rf"]?.originLabel).toBe(
      "vs. valor original",
    );
    expect(result.positionPerformance["inv-partial"]?.source).toBe(
      "unavailable",
    );
    expect(result.positionPerformance["inv-partial"]?.originLabel).toBeNull();
  });
});
