import { describe, expect, it } from "vitest";
import {
  analyzeInvestmentsPortfolio,
  type InvestmentPositionAnalyticsInput,
  type ObservedHistoryPoint,
} from "../../src/domain/finance/investments-analytics.mts";

describe("Fase 14 — Investimentos 3.0 (ganhos mensais e desempenho por ativo)", () => {
  it("calcula ganhos e perdas mensais descontando aportes sem fabricar meses", () => {
    const positions: InvestmentPositionAnalyticsInput[] = [
      {
        id: "inv-cdb",
        connectionId: "conn-1",
        name: "CDB Banco Horizonte",
        institution: "Banco Horizonte",
        type: "FIXED_INCOME",
        subtype: "CDB",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        balance: "15050.00",
        amountOriginal: "15000.00",
        amountProfit: "1200.00",
        amountWithdrawal: "15050.00",
        observedTwelveMonthRate: "11.4",
        positionDate: new Date("2026-03-31T00:00:00Z"),
        dueDate: new Date("2027-03-31T00:00:00Z"),
        liquidityCondition: "IMMEDIATE",
        movementsWindow: {
          available: true,
          fromIso: "2026-01-01",
          throughIso: "2026-03-31",
        },
        movements: [
          {
            movementDate: new Date("2026-02-10T00:00:00Z"),
            originalType: "BUY",
            movementType: "BUY",
            currency: "BRL",
            amount: "5000.00",
            netAmount: "5000.00",
          },
        ],
      },
    ];

    // Jan/26: 10000 -> Fev/26: 15300 (com aporte de 5000 => ganho = +300)
    // Fev/26: 15300 -> Mar/26: 15050 (sem fluxo => perda = -250)
    const historyPoints: ObservedHistoryPoint[] = [
      { dateIso: "2026-01-31", totalBalance: "10000.00" },
      { dateIso: "2026-02-28", totalBalance: "15300.00" },
      { dateIso: "2026-03-31", totalBalance: "15050.00" },
    ];

    const result = analyzeInvestmentsPortfolio({
      positions,
      historyPoints,
      today: new Date("2026-03-31T12:00:00Z"),
    });

    expect(result.monthlyGains).toHaveLength(2);
    expect(result.monthlyGains[0]?.monthKey).toBe("2026-02");
    expect(result.monthlyGains[0]?.gain).toBe("300.00");
    expect(result.monthlyGains[0]?.returnPercent ?? 0).toBeGreaterThan(0);
    expect(result.monthlyGains[1]?.monthKey).toBe("2026-03");
    expect(result.monthlyGains[1]?.gain).toBe("-250.00");
    expect(result.monthlyGains[1]?.returnPercent ?? 0).toBeLessThan(0);

    const perf = result.positionPerformance["inv-cdb"];
    expect(perf).toBeDefined();
    expect(perf?.source).toBe("provider_profit");
    expect(perf?.gain).toBe("1200.00");
    expect(perf?.returnPercent).toBe(8);
  });

  it("não fabrica ganhos mensais quando a cobertura de movimentações não está comprovada", () => {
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
    ];

    const historyPoints: ObservedHistoryPoint[] = [
      { dateIso: "2026-01-31", totalBalance: "10000.00" },
      { dateIso: "2026-02-28", totalBalance: "12000.00" },
    ];

    const result = analyzeInvestmentsPortfolio({
      positions,
      historyPoints,
      today: new Date("2026-03-31T12:00:00Z"),
    });

    expect(result.monthlyGains).toEqual([]);
    const perf = result.positionPerformance["inv-rf"];
    expect(perf).toBeDefined();
    expect(perf?.source).toBe("original_capital");
    expect(perf?.gain).toBe("2000.00");
    expect(perf?.returnPercent).toBe(20);
  });

  it("mantém desempenho individual indisponível quando há resgate parcial sem lucro informado pelo provedor", () => {
    const positions: InvestmentPositionAnalyticsInput[] = [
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
      historyPoints: [],
      today: new Date("2026-03-31T12:00:00Z"),
    });

    const perf = result.positionPerformance["inv-partial"];
    expect(perf).toBeDefined();
    expect(perf?.source).toBe("unavailable");
    expect(perf?.gain).toBeNull();
    expect(perf?.returnPercent).toBeNull();
  });
});
