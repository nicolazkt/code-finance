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
import { readMarketBenchmarks } from "@/server/data/market-benchmarks.mts";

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

describe("Fase 12.1 — Investimentos 2.0: integridade contábil, liquidez, prejuízos e benchmarks", () => {
  const today = new Date("2026-12-19T00:00:00Z");

  it("não considera a mera existência de movimentações como histórico completo", () => {
    const result = analyzeInvestmentsPortfolio({
      today,
      positions: [
        {
          id: "inv-partial",
          name: "CDB Parcial",
          institution: "Itaú",
          type: "FIXED_INCOME",
          subtype: "CDB",
          currency: "BRL",
          balance: "12000.00",
          amountOriginal: "10000.00",
          movementsHistoryComplete: false,
          movements: [
            {
              movementDate: new Date("2026-10-01T00:00:00Z"),
              originalType: "BUY",
              movementType: "CREDIT",
              currency: "BRL",
              amount: "2000.00",
              netAmount: "2000.00",
            },
          ],
        },
      ],
    });

    expect(result.movementsCoverageComplete).toBe(false);
    expect(result.returnMethodology).toBe("unavailable");
    expect(result.returnPercent).toBeNull();
    expect(result.nominalGain).toBeNull();
  });

  it("calcula Modified Dietz com snapshots comprovados, aportes, resgates, prejuízo e exclui transferências internas/reinvestimentos", () => {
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
    expect(
      classifyInvestmentMovement({
        movementDate: today,
        originalType: "DIVIDEND",
        movementType: "CREDIT",
        currency: "BRL",
        amount: "120",
        netAmount: null,
      }),
    ).toBe("income");
    expect(
      classifyInvestmentMovement({
        movementDate: today,
        originalType: "TAX",
        movementType: "DEBIT",
        currency: "BRL",
        amount: "45",
        netAmount: null,
      }),
    ).toBe("fee_or_tax");

    // Cenário com prejuízo real: começou com 10.000, aportou 2.000, resgatou 1.000 (fluxo líquido +1.000),
    // recebeu transferência interna de 3.000 (excluída do lucro/aporte!) e terminou com 9.500 -> perda real de -1.500!
    const lossResult = analyzeInvestmentsPortfolio({
      today,
      historyPoints: [
        { dateIso: "2026-01-01", totalBalance: "10000.00" },
        { dateIso: "2026-12-19", totalBalance: "9500.00" },
      ],
      positions: [
        {
          id: "inv-loss",
          name: "Fundo Ações",
          institution: "Nubank",
          type: "MUTUAL_FUND",
          subtype: null,
          currency: "BRL",
          balance: "9500.00",
          movementsHistoryComplete: true,
          movements: [
            {
              movementDate: new Date("2026-06-01T00:00:00Z"),
              originalType: "BUY",
              movementType: "CREDIT",
              currency: "BRL",
              amount: "2000.00",
              netAmount: "2000.00",
            },
            {
              movementDate: new Date("2026-09-01T00:00:00Z"),
              originalType: "SELL",
              movementType: "DEBIT",
              currency: "BRL",
              amount: "1000.00",
              netAmount: "1000.00",
            },
            {
              movementDate: new Date("2026-07-01T00:00:00Z"),
              originalType: "TRANSFER",
              movementType: "CREDIT",
              currency: "BRL",
              amount: "3000.00",
              netAmount: "3000.00",
            },
            {
              movementDate: new Date("2026-11-01T00:00:00Z"),
              originalType: "TAX",
              movementType: "DEBIT",
              currency: "BRL",
              amount: "80.00",
              netAmount: "80.00",
            },
          ],
        },
      ],
    });

    expect(lossResult.returnMethodology).toBe("modified_dietz");
    expect(lossResult.nominalGain).toBe("-1500.00");
    expect(lossResult.returnPercent).toBeLessThan(0);
    expect(lossResult.internalTransfersCount).toBe(1);
    expect(lossResult.feesAndTaxesTotal).toBe("80.00");
    expect(lossResult.evolution).toHaveLength(2);
    expect(lossResult.evolution[1]?.cumulativeNetCapital).toBe("1000.00");
  });

  it("mantém paridade total com investmentPortfolio ao excluir encerrados, pendentes, catálogo anterior e moedas estrangeiras", () => {
    const sharedCatalog = { availability: "AVAILABLE", catalogToken: "tok-2" };
    const positions = [
      {
        id: "active-brl",
        name: "Tesouro Selic",
        institution: "Itaú",
        type: "FIXED_INCOME",
        subtype: "TREASURY",
        status: "ACTIVE",
        availability: "AVAILABLE",
        catalog: sharedCatalog,
        catalogToken: "tok-2",
        currency: "BRL",
        balance: "5000.00",
        positionDate: new Date("2026-12-18T00:00:00Z"),
      },
      {
        id: "closed-brl",
        name: "CDB Encerrado",
        institution: "Itaú",
        type: "FIXED_INCOME",
        subtype: "CDB",
        status: "TOTAL_WITHDRAWAL",
        availability: "AVAILABLE",
        catalog: sharedCatalog,
        catalogToken: "tok-2",
        currency: "BRL",
        balance: "1500.00",
        positionDate: new Date("2026-12-18T00:00:00Z"),
      },
      {
        id: "stale-catalog",
        name: "Fundo Catálogo Antigo",
        institution: "Itaú",
        type: "MUTUAL_FUND",
        subtype: null,
        status: "ACTIVE",
        availability: "AVAILABLE",
        catalog: sharedCatalog,
        catalogToken: "tok-1",
        currency: "BRL",
        balance: "2000.00",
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

    expect(analytics.totalBalance).toBe("5000.00");
    expect(Number(canonical.total)).toBe(Number(analytics.totalBalance));
    expect(analytics.includedPositions).toBe(canonical.included);
    expect(analytics.closedPositions).toBe(1);
    expect(analytics.staleOrUnavailablePositions).toBe(1);
    expect(analytics.foreignCurrencyPositions).toBe(1);
    expect(analytics.foreignExposure).toEqual([
      { currency: "USD", total: "800.00", count: 1 },
    ]);
  });

  it("não presume liquidez imediata só por amountWithdrawal nem bloqueio até vencimento só por dueDate", () => {
    const result = analyzeInvestmentsPortfolio({
      today,
      positions: [
        {
          id: "p-withdrawal-unconfirmed",
          name: "Fundo com amountWithdrawal sem condição",
          institution: "Itaú",
          type: "MUTUAL_FUND",
          subtype: null,
          currency: "BRL",
          balance: "4000.00",
          amountWithdrawal: "4000.00",
          liquidityCondition: null,
        },
        {
          id: "p-duedate-unconfirmed",
          name: "Debênture com dueDate sem condição",
          institution: "Nubank",
          type: "FIXED_INCOME",
          subtype: null,
          currency: "BRL",
          balance: "3000.00",
          amountWithdrawal: null,
          liquidityCondition: null,
          dueDate: new Date("2028-05-01T00:00:00Z"),
        },
        {
          id: "p-confirmed-immediate",
          name: "CDB Liquidez Diária Confirmada",
          institution: "Itaú",
          type: "FIXED_INCOME",
          subtype: "CDB",
          currency: "BRL",
          balance: "3000.00",
          amountWithdrawal: "3000.00",
          liquidityCondition: "IMMEDIATE",
        },
      ],
    });

    expect(result.liquidity.confirmedImmediateAmount).toBe("3000.00");
    expect(result.liquidity.potentiallyWithdrawableAmount).toBe("4000.00");
    expect(result.liquidity.confirmedAtMaturityAmount).toBe("0.00");
    expect(result.liquidity.uninformedAmount).toBe("3000.00");
    expect(result.liquidity.confirmedImmediatePercent).toBe(30);
    // Vencimento continua listado na agenda sem presumir liquidez bloqueada!
    expect(result.maturities.buckets.over12Months.count).toBe(1);
  });

  it("compõe IPCA + taxa real por multiplicação exata e não inventa benchmarks quando indisponível", async () => {
    // (1 + 0.045) * (1 + 0.06) - 1 = 0.1077 -> 10.77% (não 10.50%!)
    expect(composeIpcaPlusRate(4.5, 6)).toBe(10.77);
    expect(composeIpcaPlusRate(5.0, 5.0)).toBe(10.25);

    const bench = await readMarketBenchmarks();
    expect(bench.available).toBe(false);
    expect(bench.cdi12mPercent).toBeNull();
    expect(bench.ipca12mPercent).toBeNull();
  });
});
