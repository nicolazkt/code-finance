import { describe, expect, it } from "vitest";
import {
  analyzeFlow,
  experienceRange,
  observedMovements,
  type ExperienceMovement,
} from "../../src/domain/finance/experience-analytics.mts";
import {
  financialHealth,
  recentCommitment,
} from "../../src/domain/finance/experience-health.mts";
import { flowInsights } from "../../src/domain/finance/experience-intelligence.mts";
import { movementDate, isoDay } from "../../src/domain/finance/values.mts";

const now = new Date("2026-03-31T23:00:00Z");

function expense(id: string, day: string, amount: string): ExperienceMovement {
  return {
    id,
    movementDate: movementDate(day),
    amount,
    accountId: "account",
    accountType: "BANK",
    category: "Serviços",
    currency: "BRL",
    classification: "EXPENSE",
    transfer: false,
    status: "POSTED",
    operationType: null,
    original: null,
  };
}

describe("períodos analíticos", () => {
  it("corta os dois meses no último dia que ambos têm", () => {
    const range = experienceRange({}, now);
    expect(
      [range.to, range.comparisonTo, range.previousTo].map(isoDay),
    ).toEqual(["2026-03-31", "2026-03-28", "2026-02-28"]);
  });

  it("compara um período personalizado com o mesmo número de dias e recusa datas futuras", () => {
    const range = experienceRange(
      { inicio: "2026-03-03", fim: "2026-03-06" },
      now,
    );
    expect([range.previousFrom, range.previousTo].map(isoDay)).toEqual([
      "2026-02-27",
      "2026-03-02",
    ]);
    expect(
      experienceRange({ inicio: "2026-03-03", fim: "2026-04-06" }, now).period,
    ).toBe("month");
  });
});

describe("fluxo analítico", () => {
  it("usa o estorno na categoria original e mantém moeda estrangeira fora do fluxo BRL", () => {
    const original = expense("original", "2026-02-09", "-100");
    const refund = {
      ...expense("refund", "2026-03-02", "30"),
      classification: "REVERSAL",
      original,
    };
    const rows = [
      original,
      refund,
      { ...expense("foreign", "2026-03-02", "-75"), currency: "USD" },
    ];
    const result = analyzeFlow(
      rows,
      new Map(),
      experienceRange({}, now),
      "expense",
      {},
    );
    expect(result.metrics.total).toBe("-30");
    expect(result.categories[0]).toMatchObject({
      label: "Serviços",
      amount: "-30",
    });
    expect(result.monthly.at(-1)?.amount).toBe("-30");
  });

  it("não cria série fictícia e preserva zero depois de um estorno total", () => {
    const row = expense("original", "2026-03-09", "-30");
    const refund = {
      ...expense("refund", "2026-03-09", "30"),
      classification: "REVERSAL",
      original: row,
    };
    const result = analyzeFlow(
      [row, refund],
      new Map(),
      experienceRange({}, now),
      "expense",
      {},
    );
    expect(result.daily.find(({ key }) => key === "2026-03-09")?.amount).toBe(
      "0",
    );
    expect(
      result.daily.find(({ key }) => key === "2026-03-10")?.amount,
    ).toBeNull();
  });

  it("reúne nomes variantes em recorrências e exclui parcelas", () => {
    const rows = [
      expense("jan", "2026-01-09", "-37"),
      expense("feb", "2026-02-09", "-40"),
      expense("mar", "2026-03-10", "-42"),
    ];
    const names = ["Netflix Com", "Netflix Entretenimento Brasil", "Netflix"];
    const meta = new Map(
      rows.map(({ id }, index) => [
        id,
        {
          categoryId: null,
          description: null,
          merchantName: names[index],
          paymentMethod: "PIX",
          totalInstallments: null as number | null,
          institution: "Banco sintético",
          institutionKey: "fixture",
        },
      ]),
    );
    const range = experienceRange({}, now);
    expect(
      analyzeFlow(rows, meta, range, "expense", {}).recurring,
    ).toMatchObject([{ amount: "40", movementId: "mar" }]);
    meta.get("mar")!.totalInstallments = 6;
    expect(analyzeFlow(rows, meta, range, "expense", {}).recurring).toEqual([]);
  });
});

describe("saúde financeira", () => {
  it("mantém indicadores parciais sem calcular um escore artificial", () => {
    const result = financialHealth({
      income: "5000",
      expense: "3300",
      essential: "2300",
      liquidity: null,
      recurring: "500",
      obligations: null,
      comparableMonths: 3,
      coverageSufficient: true,
      healthTarget: 3,
    });
    expect(result.score).toBeNull();
    expect(result.metrics.find(({ key }) => key === "saving")?.value).toBe(
      "34",
    );
    expect(
      result.metrics.find(({ key }) => key === "reserve")?.value,
    ).toBeNull();
  });

  it("pontua quando há base, comprometimento e liquidez observados", () => {
    const result = financialHealth({
      income: "5000",
      expense: "3500",
      essential: "2000",
      liquidity: "8000",
      recurring: "1000",
      obligations: "1000",
      comparableMonths: 3,
      coverageSufficient: true,
      healthTarget: 3,
    });
    expect(result.score).toBe(100);
  });

  it("distingue compromisso zero confirmado de estimativa vencida", () => {
    const today = movementDate("2026-03-31");
    const healthCommitment = "0";
    expect(
      recentCommitment(
        { healthCommitment, healthCommitmentDate: movementDate("2026-03-25") },
        today,
      )?.amount,
    ).toBe("0");
    expect(
      recentCommitment(
        { healthCommitment, healthCommitmentDate: movementDate("2026-03-24") },
        today,
      ),
    ).toBeNull();
  });
});

describe("insights financeiros", () => {
  it("mostra comparação com o mesmo número de dias e exige cobertura", () => {
    const rows = observedMovements(
      [
        expense("feb", "2026-02-18", "-200"),
        expense("mar", "2026-03-18", "-280"),
        expense("late", "2026-03-31", "-500"),
      ],
      new Map(),
    );
    const range = experienceRange({}, now);
    expect(flowInsights(rows, range, "Contas sincronizadas", false)).toEqual(
      [],
    );
    const increase = flowInsights(
      rows,
      range,
      "Contas sincronizadas",
      true,
    ).find(({ key }) => key.startsWith("expenses:"));
    expect(increase?.evidence.map(({ value }) => value)).toEqual([
      "280",
      "200",
      "40",
    ]);
  });
});
