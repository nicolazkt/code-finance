import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CODE_FINANCE_SYMBOL_PATH } from "@/components/brand/code-finance-mark";
import {
  analyzeInvestmentsPortfolio,
  classifyInvestmentMovement,
  composeIpcaPlusRate,
} from "@/domain/finance/investments-analytics.mts";
import { investmentPortfolio } from "@/domain/finance/investments.mts";
import { themeSchema } from "@/lib/experience";
import {
  compoundMonthlyBenchmarkRows,
  readMarketBenchmarks,
} from "@/server/data/market-benchmarks.mts";

describe("Fase 12 — Identidade visual oficial e tema AMOLED", () => {
  it("preserva exatamente a geometria aprovada do símbolo oficial e gera os arquivos em public/brand e public/icons", () => {
    expect(CODE_FINANCE_SYMBOL_PATH).toBe(
      "M215.72 65 A108 108 0 1 0 231.46 97 H136 V117 H192 V147 H136 V199 H100 V65 Z",
    );

    const root = process.cwd();
    const expectedFiles = [
      "public/brand/symbol.svg",
      "public/brand/symbol-mono-dark.svg",
      "public/brand/symbol-mono-light.svg",
      "public/brand/wordmark-horizontal.svg",
      "public/brand/wordmark-horizontal-dark.svg",
      "public/brand/wordmark-horizontal-light.svg",
      "public/favicon.ico",
      "public/icons/icon-192.png",
      "public/icons/icon-512.png",
      "public/icons/icon-maskable-512.png",
      "public/icons/apple-touch-icon.png",
      "src/app/icon.svg",
    ];
    for (const rel of expectedFiles) {
      expect(fs.existsSync(path.join(root, rel))).toBe(true);
    }
    const symbolSvg = fs.readFileSync(
      path.join(root, "public/brand/symbol.svg"),
      "utf8",
    );
    expect(symbolSvg).toContain(CODE_FINANCE_SYMBOL_PATH);
    expect(symbolSvg).toContain("#0048F5");
  });

  it("aceita os quatro temas oficiais incluindo amoled sem quebrar preferências existentes", () => {
    expect(themeSchema.parse("light")).toBe("light");
    expect(themeSchema.parse("dark")).toBe("dark");
    expect(themeSchema.parse("amoled")).toBe("amoled");
    expect(themeSchema.parse("system")).toBe("system");
    expect(() => themeSchema.parse("invalid")).toThrow();
  });
});

describe("Fase 12.1 — Investimentos 2.0: integridade contábil, janelas, posições encerradas e benchmarks", () => {
  const today = new Date("2026-12-19T00:00:00Z");

  it("não calcula Modified Dietz sem snapshots comparáveis para investimento adquirido antes da janela inicial de 365 dias", () => {
    const result = analyzeInvestmentsPortfolio({
      today,
      // Sem snapshots comparáveis (< 2)
      historyPoints: [{ dateIso: "2026-12-19", totalBalance: "15000.00" }],
      positions: [
        {
          id: "inv-old-365",
          name: "CDB Antigo (2024)",
          institution: "Itaú",
          type: "FIXED_INCOME",
          subtype: "CDB",
          currency: "BRL",
          balance: "15000.00",
          purchaseDate: new Date("2024-01-10T00:00:00Z"),
          // Checkpoint AVAILABLE cobre apenas janela de 365 dias, nunca desde a aquisição!
          movementsWindow: {
            available: true,
            fromIso: "2025-12-19",
            throughIso: "2026-12-19",
          },
          movements: [
            {
              movementDate: new Date("2026-06-01T00:00:00Z"),
              originalType: "BUY",
              movementType: "CREDIT",
              currency: "BRL",
              amount: "3000.00",
              netAmount: "3000.00",
            },
          ],
        },
      ],
    });

    expect(result.movementsCoverSnapshotWindow).toBe(false);
    expect(result.returnMethodology).toBe("unavailable");
    expect(result.returnPercent).toBeNull();
    expect(result.nominalGain).toBeNull();
    expect(result.evolution).toHaveLength(1);
    expect(result.evolution[0]?.cumulativeNetCapital).toBeNull();
  });

  it("mantém rentabilidade indisponível quando checkpoint AVAILABLE tem histórico parcial no intervalo dos snapshots", () => {
    const result = analyzeInvestmentsPortfolio({
      today,
      historyPoints: [
        { dateIso: "2026-01-01", totalBalance: "10000.00" },
        { dateIso: "2026-12-19", totalBalance: "11500.00" },
      ],
      positions: [
        {
          id: "inv-partial-cp",
          name: "Fundo com janela parcial",
          institution: "Itaú",
          type: "MUTUAL_FUND",
          subtype: null,
          currency: "BRL",
          balance: "11500.00",
          // Checkpoint termina em 2026-10-01 (< endSnap 2026-12-19) -> parcial!
          movementsWindow: {
            available: true,
            fromIso: "2025-10-01",
            throughIso: "2026-10-01",
          },
          movements: [
            {
              movementDate: new Date("2026-04-01T00:00:00Z"),
              originalType: "BUY",
              movementType: "CREDIT",
              currency: "BRL",
              amount: "1000.00",
              netAmount: "1000.00",
            },
          ],
        },
      ],
    });

    expect(result.movementsCoverSnapshotWindow).toBe(false);
    expect(result.returnMethodology).toBe("unavailable");
    expect(result.returnPercent).toBeNull();
    // Evolução patrimonial observada continua preservada sem confundir com capital aportado
    expect(result.evolution).toHaveLength(2);
    expect(result.evolution[0]?.patrimony).toBe("10000.00");
    expect(result.evolution[1]?.patrimony).toBe("11500.00");
    expect(result.evolution[1]?.cumulativeNetCapital).toBeNull();
  });

  it("considera resgate de posição encerrada e proventos no Modified Dietz e bloqueia transferências não conciliadas", () => {
    expect(
      classifyInvestmentMovement({
        movementDate: today,
        originalType: "TRANSFER",
        movementType: "CREDIT",
        currency: "BRL",
        amount: "5000",
        netAmount: null,
      }),
    ).toBe("transfer_or_reinvestment");

    // Carteira começou com 10.000 (ativo A + ativo B).
    // Ativo B foi totalmente resgatado (4.000) em 01/07 -> status TOTAL_WITHDRAWAL.
    // Ativo A recebeu 200 de dividendos pagos em conta e terminou em 6.400.
    // Ganho real = (6.400 - 10.000 - (-4.000)) + 200 = +600.00!
    const closedRedemptionResult = analyzeInvestmentsPortfolio({
      today,
      historyPoints: [
        { dateIso: "2026-01-01", totalBalance: "10000.00" },
        { dateIso: "2026-12-19", totalBalance: "6400.00" },
      ],
      positions: [
        {
          id: "inv-active",
          name: "FII Renda",
          institution: "Nubank",
          type: "EQUITY",
          subtype: null,
          status: "ACTIVE",
          currency: "BRL",
          balance: "6400.00",
          movementsWindow: {
            available: true,
            fromIso: "2025-12-19",
            throughIso: "2026-12-19",
          },
          movements: [
            {
              movementDate: new Date("2026-06-15T00:00:00Z"),
              originalType: "DIVIDEND",
              movementType: "CREDIT",
              currency: "BRL",
              amount: "200.00",
              netAmount: "200.00",
            },
          ],
        },
        {
          id: "inv-closed",
          name: "CDB Resgatado Totalmente",
          institution: "Nubank",
          type: "FIXED_INCOME",
          subtype: "CDB",
          status: "TOTAL_WITHDRAWAL",
          currency: "BRL",
          balance: "0.00",
          movementsWindow: {
            available: true,
            fromIso: "2025-12-19",
            throughIso: "2026-12-19",
          },
          movements: [
            {
              movementDate: new Date("2026-07-01T00:00:00Z"),
              originalType: "SELL",
              movementType: "DEBIT",
              currency: "BRL",
              amount: "4000.00",
              netAmount: "4000.00",
            },
          ],
        },
      ],
    });

    expect(closedRedemptionResult.returnMethodology).toBe("modified_dietz");
    expect(closedRedemptionResult.nominalGain).toBe("600.00");
    expect(closedRedemptionResult.returnPercent).toBeGreaterThan(0);
    expect(closedRedemptionResult.redeemedTotal).toBe("4000.00");
    expect(closedRedemptionResult.incomeDistributionsTotal).toBe("200.00");

    // Se houver transferência interna não conciliada no intervalo -> rentabilidade indisponível
    const transferResult = analyzeInvestmentsPortfolio({
      today,
      historyPoints: [
        { dateIso: "2026-01-01", totalBalance: "10000.00" },
        { dateIso: "2026-12-19", totalBalance: "13000.00" },
      ],
      positions: [
        {
          id: "inv-transfer",
          name: "Fundo Transferido",
          institution: "Itaú",
          type: "MUTUAL_FUND",
          subtype: null,
          currency: "BRL",
          balance: "13000.00",
          movementsWindow: {
            available: true,
            fromIso: "2025-12-19",
            throughIso: "2026-12-19",
          },
          movements: [
            {
              movementDate: new Date("2026-07-01T00:00:00Z"),
              originalType: "TRANSFER",
              movementType: "CREDIT",
              currency: "BRL",
              amount: "3000.00",
              netAmount: "3000.00",
            },
          ],
        },
      ],
    });
    expect(transferResult.returnMethodology).toBe("unavailable");
    expect(transferResult.returnPercent).toBeNull();
    expect(transferResult.internalTransfersCount).toBe(1);
  });

  it("respeita o filtro por instituição usando o mesmo universo de ativos nos snapshots e movimentações", () => {
    const allPositions = [
      {
        id: "itau-1",
        connectionId: "conn-itau",
        name: "CDB Itaú",
        institution: "Itaú",
        type: "FIXED_INCOME",
        subtype: "CDB",
        currency: "BRL",
        balance: "8000.00",
        movementsWindow: {
          available: true,
          fromIso: "2025-12-19",
          throughIso: "2026-12-19",
        },
        movements: [],
      },
      {
        id: "nu-1",
        connectionId: "conn-nu",
        name: "Caixinha Nubank",
        institution: "Nubank",
        type: "FIXED_INCOME",
        subtype: "RDB",
        currency: "BRL",
        balance: "2000.00",
        movementsWindow: {
          available: true,
          fromIso: "2025-12-19",
          throughIso: "2026-12-19",
        },
        movements: [
          {
            movementDate: new Date("2026-06-01T00:00:00Z"),
            originalType: "BUY",
            movementType: "CREDIT",
            currency: "BRL",
            amount: "1000.00",
            netAmount: "1000.00",
          },
        ],
      },
    ];

    const itauOnly = allPositions.filter((p) => p.connectionId === "conn-itau");
    const itauAnalytics = analyzeInvestmentsPortfolio({
      today,
      positions: itauOnly,
      historyPoints: [
        { dateIso: "2026-01-01", totalBalance: "7500.00" },
        { dateIso: "2026-12-19", totalBalance: "8000.00" },
      ],
    });

    expect(itauAnalytics.totalBalance).toBe("8000.00");
    expect(itauAnalytics.includedPositions).toBe(1);
    expect(itauAnalytics.contributedTotal).toBe("0.00");
    // Ganho do recorte Itaú é +500 (8000 - 7500), não contaminado pelo aporte do Nubank!
    expect(itauAnalytics.nominalGain).toBe("500.00");
    expect(itauAnalytics.returnMethodology).toBe("modified_dietz");
  });

  it("mantém paridade total com investmentPortfolio e não presume liquidez imediata ou bloqueio sem confirmação", () => {
    const sharedCatalog = { availability: "AVAILABLE", catalogToken: "tok-2" };
    const positions = [
      {
        id: "active-brl",
        name: "Fundo com amountWithdrawal sem condição",
        institution: "Itaú",
        type: "MUTUAL_FUND",
        subtype: null,
        status: "ACTIVE",
        availability: "AVAILABLE",
        catalog: sharedCatalog,
        catalogToken: "tok-2",
        currency: "BRL",
        balance: "4000.00",
        amountWithdrawal: "4000.00",
        liquidityCondition: null,
        positionDate: new Date("2026-12-18T00:00:00Z"),
      },
      {
        id: "duedate-unconfirmed",
        name: "Debênture com dueDate sem condição",
        institution: "Nubank",
        type: "FIXED_INCOME",
        subtype: null,
        status: "ACTIVE",
        availability: "AVAILABLE",
        catalog: sharedCatalog,
        catalogToken: "tok-2",
        currency: "BRL",
        balance: "3000.00",
        liquidityCondition: null,
        dueDate: new Date("2028-05-01T00:00:00Z"),
        positionDate: new Date("2026-12-18T00:00:00Z"),
      },
      {
        id: "usd-etf",
        name: "ETF Global USD",
        institution: "Corretora Exterior",
        type: "ETF",
        subtype: null,
        status: "ACTIVE",
        availability: "AVAILABLE",
        catalog: sharedCatalog,
        catalogToken: "tok-2",
        currency: "USD",
        balance: "800.00",
        positionDate: new Date("2026-12-18T00:00:00Z"),
      },
    ];

    const canonical = investmentPortfolio(positions);
    const analytics = analyzeInvestmentsPortfolio({ positions, today });

    expect(Number(canonical.total)).toBe(Number(analytics.totalBalance));
    expect(analytics.liquidity.confirmedImmediateAmount).toBe("0.00");
    expect(analytics.liquidity.potentiallyWithdrawableAmount).toBe("4000.00");
    expect(analytics.liquidity.confirmedAtMaturityAmount).toBe("0.00");
    expect(analytics.liquidity.uninformedAmount).toBe("3000.00");
    expect(analytics.foreignExposure).toEqual([
      { currency: "USD", total: "800.00", count: 1 },
    ]);
  });

  it("compõe IPCA + taxa real exatamente e valida cobertura mensal independente de CDI e IPCA", async () => {
    expect(composeIpcaPlusRate(4.5, 6)).toBe(10.77);

    // Série com menos meses que o exigido retorna null (nunca mistura cobertura parcial!)
    const incomplete = compoundMonthlyBenchmarkRows(
      [
        { data: "01/01/2026", valor: "0.90" },
        { data: "01/02/2026", valor: "0.85" },
      ],
      3,
    );
    expect(incomplete).toBeNull();

    const complete = compoundMonthlyBenchmarkRows(
      [
        { data: "01/01/2026", valor: "1.00" },
        { data: "01/02/2026", valor: "1.00" },
      ],
      2,
    );
    expect(complete).toEqual({
      percent: 2.01,
      fromDate: "01/01/2026",
      toDate: "01/02/2026",
      monthsCount: 2,
    });

    const bench = await readMarketBenchmarks();
    expect(bench.available).toBe(false);
    expect(bench.cdi12m).toBeNull();
    expect(bench.ipca12m).toBeNull();
  });
});
