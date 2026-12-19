import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CODE_FINANCE_SYMBOL_PATH } from "@/components/brand/code-finance-mark";
import { analyzeInvestmentsPortfolio } from "@/domain/finance/investments-analytics.mts";
import { themeSchema } from "@/lib/experience";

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

describe("Fase 12 — Investimentos 2.0 (motor analítico puro)", () => {
  const today = new Date("2026-12-19T00:00:00Z");

  it("calcula rentabilidade descontando o efeito dos aportes via Modified Dietz (nunca conta aporte como rendimento)", () => {
    const result = analyzeInvestmentsPortfolio({
      today,
      positions: [
        {
          id: "inv-1",
          name: "CDB Liquidez Diária 100% CDI",
          institution: "Itaú",
          type: "FIXED_INCOME",
          subtype: "CDB",
          currency: "BRL",
          balance: "11000.00",
          amountWithdrawal: "11000.00",
          liquidityCondition: "IMMEDIATE",
          dueDate: new Date("2027-02-15T00:00:00Z"),
          movements: [
            {
              movementDate: new Date("2026-01-01T00:00:00Z"),
              originalType: "BUY",
              movementType: "CREDIT",
              currency: "BRL",
              amount: "5000.00",
              netAmount: "5000.00",
            },
            {
              movementDate: new Date("2026-07-01T00:00:00Z"),
              originalType: "BUY",
              movementType: "CREDIT",
              currency: "BRL",
              amount: "5000.00",
              netAmount: "5000.00",
            },
          ],
        },
      ],
    });

    expect(result.capitalSource).toBe("movements");
    expect(result.contributedTotal).toBe("10000.00");
    expect(result.redeemedTotal).toBe("0.00");
    expect(result.netInvestedCapital).toBe("10000.00");
    // Ganho nominal é R$ 1.000,00 (11.000 - 10.000), nunca R$ 6.000,00!
    expect(result.nominalGain).toBe("1000.00");
    expect(result.returnMethodology).toBe("modified_dietz");
    expect(result.returnPercent).toBeGreaterThan(10);
    expect(result.returnPercent).toBeLessThan(20);
    expect(result.liquidity.immediateAmount).toBe("11000.00");
    expect(result.liquidity.immediatePercent).toBe(100);
    expect(result.maturities.buckets.upTo90Days.count).toBe(1);
    expect(result.concentration.level).toBe("concentrated");
  });

  it("não distorce rentabilidade quando apenas parte das posições possui amountOriginal e exclui moedas estrangeiras da soma em BRL", () => {
    const result = analyzeInvestmentsPortfolio({
      today,
      positions: [
        {
          id: "inv-a",
          name: "Tesouro Selic",
          institution: "Nubank",
          type: "FIXED_INCOME",
          subtype: "TREASURY",
          currency: "BRL",
          balance: "6000.00",
          amountOriginal: "5500.00",
          liquidityCondition: "IMMEDIATE",
        },
        {
          id: "inv-b",
          name: "Fundo Multimercado",
          institution: "Itaú",
          type: "MUTUAL_FUND",
          subtype: null,
          currency: "BRL",
          balance: "4000.00",
          amountOriginal: null,
          liquidityCondition: null,
          dueDate: new Date("2028-06-01T00:00:00Z"),
        },
        {
          id: "inv-usd",
          name: "ETF Global USD",
          institution: "Corretora Exterior",
          type: "ETF",
          subtype: null,
          currency: "USD",
          balance: "1000.00",
          amountOriginal: "900.00",
        },
      ],
    });

    expect(result.totalBalance).toBe("10000.00");
    expect(result.includedPositions).toBe(2);
    expect(result.foreignCurrencyPositions).toBe(1);
    expect(result.capitalSource).toBe("original_amount");
    expect(result.nominalGain).toBeNull();
    expect(result.returnPercent).toBeNull();
    expect(result.returnMethodology).toBe("unavailable");
    expect(result.byClass).toHaveLength(2);
    expect(result.byInstitution).toHaveLength(2);
    expect(result.liquidity.immediateAmount).toBe("6000.00");
    expect(result.liquidity.atMaturityAmount).toBe("4000.00");
    expect(result.maturities.buckets.over12Months.count).toBe(1);
  });
});
