import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  observedCatalogSeries,
  type InvestmentCatalogReconciliation,
} from "@/domain/finance/asset-observations.mts";
import {
  evaluateLegacyInvestmentObservationRecovery,
  verifyPersistedLegacyObservations,
} from "@/domain/finance/legacy-observation-recovery.mts";
import { movementDate } from "@/domain/finance/values.mts";
import {
  formatDynamicGreeting,
  normalizeDisplayName,
  profileInitials,
  resolveGreetingPrefix,
} from "@/lib/greeting";
import { buildPeriodToolbarUrl } from "@/lib/period-toolbar-url";

function sha256(members: string[]) {
  return createHash("sha256").update(JSON.stringify(members)).digest("hex");
}

describe("Fase 15 — Saudação dinâmica personalizada", () => {
  it("resolve os quatro períodos do dia conforme o horário local", () => {
    expect(resolveGreetingPrefix(0)).toBe("Boa madrugada");
    expect(resolveGreetingPrefix(5)).toBe("Boa madrugada");
    expect(resolveGreetingPrefix(6)).toBe("Bom dia");
    expect(resolveGreetingPrefix(11)).toBe("Bom dia");
    expect(resolveGreetingPrefix(12)).toBe("Boa tarde");
    expect(resolveGreetingPrefix(17)).toBe("Boa tarde");
    expect(resolveGreetingPrefix(18)).toBe("Boa noite");
    expect(resolveGreetingPrefix(23)).toBe("Boa noite");
  });

  it("formata saudação com primeiro nome de exibição e fallback genérico sem nome fixo", () => {
    expect(formatDynamicGreeting(9, "Ana Clara")).toBe("Bom dia, Ana!");
    expect(formatDynamicGreeting(15, "  Carlos   Eduardo  ")).toBe(
      "Boa tarde, Carlos!",
    );
    expect(formatDynamicGreeting(20, "Nicolas Almeida")).toBe(
      "Boa noite, Nicolas!",
    );
    expect(formatDynamicGreeting(20, null)).toBe("Boa noite!");
    expect(formatDynamicGreeting(3, "")).toBe("Boa madrugada!");
    expect(formatDynamicGreeting(8, "   ")).toBe("Bom dia!");
  });

  it("normaliza espaços e remove caracteres de controle no nome", () => {
    expect(normalizeDisplayName("  Maria\u0007\n  Silva  ")).toBe(
      "Maria Silva",
    );
    expect(normalizeDisplayName("")).toBeNull();
    expect(normalizeDisplayName("   ")).toBeNull();
  });

  it("gera iniciais do avatar com fallback para email", () => {
    expect(profileInitials("Ana Clara", "user@example.com")).toBe("AC");
    expect(profileInitials("Lucas", "user@example.com")).toBe("LU");
    expect(profileInitials(null, "contato@codefable.com")).toBe("CO");
    expect(profileInitials(null, null)).toBe("CF");
  });
});

describe("Fase 15 — URL do PeriodToolbar compartilhado", () => {
  it("monta URL de datas personalizadas preservando filtros complementares", () => {
    expect(
      buildPeriodToolbarUrl({
        action: "/app/relatorios",
        from: "2026-10-01",
        to: "2026-12-19",
        hiddenParams: [["instituicao", "conn-1"]],
      }),
    ).toBe(
      "/app/relatorios?instituicao=conn-1&inicio=2026-10-01&fim=2026-12-19",
    );

    expect(
      buildPeriodToolbarUrl({
        action: "/app/transacoes",
        fromParam: "from",
        toParam: "to",
        from: "2026-11-01",
        to: "2026-11-30",
        hiddenParams: [
          ["q", "mercado"],
          ["classification", "EXPENSE"],
          ["empty", ""],
        ],
      }),
    ).toBe(
      "/app/transacoes?q=mercado&classification=EXPENSE&from=2026-11-01&to=2026-11-30",
    );
  });
});

describe("Fase 15 — Reconciliação rigorosa de composição, valores e encerramento em observedCatalogSeries", () => {
  it("rejeita mudanças de cohort em investimentos quando não há evidência de reconciliação", () => {
    const observations = [
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-ab",
        value: "1000.00",
      },
      {
        observedOn: movementDate("2026-12-12"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-a",
        value: "600.00",
      },
    ];

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
    );
    expect(series.points).toEqual([{ day: "2026-12-12", value: "600" }]);
  });

  it("bloqueia desaparecimento indevido após resgate parcial (valor divergente e posição ainda ativa)", () => {
    const observations = [
      {
        observedOn: movementDate("2026-12-10"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-ab",
        value: "15000.00",
      },
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-a", // inv-2 sumiu após resgate parcial de R$ 2.000 de R$ 10.000!
        value: "5000.00",
      },
    ];

    const reconciliation: InvestmentCatalogReconciliation = {
      dayMembersByConnection: new Map([
        [
          "conn-a",
          new Map([
            [
              "2026-12-10",
              {
                cohort: "c-ab",
                investmentIds: ["inv-1", "inv-2"],
                balancesByInvestment: {
                  "inv-1": "5000.00",
                  "inv-2": "10000.00",
                },
              },
            ],
            [
              "2026-12-11",
              {
                cohort: "c-a",
                investmentIds: ["inv-1"],
                balancesByInvestment: { "inv-1": "5000.00" },
              },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map([
        [
          "inv-2",
          [{ day: "2026-12-11", kind: "redemption", amount: "2000.00" }],
        ],
      ]),
      closureByInvestment: new Map([
        [
          "inv-2",
          {
            status: "ACTIVE",
            currentBalance: "8000.00",
            dueDay: "2027-06-01",
            zeroBalanceDays: [],
          },
        ],
      ]),
    };

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
      reconciliation,
    );
    // Mantém comparabilidade conservadora: 10/12 não é encadeado a 11/12
    expect(series.points).toEqual([{ day: "2026-12-11", value: "5000" }]);
  });

  it("bloqueia desaparecimento mesmo após resgate parcial alto (85%) quando a posição permanece ativa com saldo positivo", () => {
    const observations = [
      {
        observedOn: movementDate("2026-12-10"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-ab",
        value: "15000.00",
      },
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-a",
        value: "5000.00",
      },
    ];

    const reconciliation: InvestmentCatalogReconciliation = {
      dayMembersByConnection: new Map([
        [
          "conn-a",
          new Map([
            [
              "2026-12-10",
              {
                cohort: "c-ab",
                investmentIds: ["inv-1", "inv-2"],
                balancesByInvestment: {
                  "inv-1": "5000.00",
                  "inv-2": "10000.00",
                },
              },
            ],
            [
              "2026-12-11",
              {
                cohort: "c-a",
                investmentIds: ["inv-1"],
                balancesByInvestment: { "inv-1": "5000.00" },
              },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map([
        [
          "inv-2",
          [{ day: "2026-12-11", kind: "redemption", amount: "8500.00" }],
        ],
      ]),
      closureByInvestment: new Map([
        [
          "inv-2",
          {
            status: "ACTIVE",
            currentBalance: "1500.00",
            dueDay: "2026-12-11", // mesmo próximo do vencimento, saldo atual positivo prova que não encerrou
            zeroBalanceDays: [],
          },
        ],
      ]),
    };

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
      reconciliation,
    );
    expect(series.points).toEqual([{ day: "2026-12-11", value: "5000" }]);
  });

  it("rejeita mudança de composição quando o valor da movimentação está ausente (null) ou é pequeno aporte em posição omitida", () => {
    const observations = [
      {
        observedOn: movementDate("2026-12-10"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-a",
        value: "5000.00",
      },
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-ab", // inv-2 reaparece com R$ 10.500 após aporte de apenas R$ 500
        value: "15500.00",
      },
    ];

    const smallTopUpReconciliation: InvestmentCatalogReconciliation = {
      dayMembersByConnection: new Map([
        [
          "conn-a",
          new Map([
            [
              "2026-12-10",
              {
                cohort: "c-a",
                investmentIds: ["inv-1"],
                balancesByInvestment: { "inv-1": "5000.00" },
              },
            ],
            [
              "2026-12-11",
              {
                cohort: "c-ab",
                investmentIds: ["inv-1", "inv-2"],
                balancesByInvestment: {
                  "inv-1": "5000.00",
                  "inv-2": "10500.00",
                },
              },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map([
        [
          "inv-2",
          [{ day: "2026-12-11", kind: "contribution", amount: "500.00" }],
        ],
      ]),
      closureByInvestment: new Map(),
    };

    expect(
      observedCatalogSeries(
        observations,
        ["conn-a"],
        "INVESTMENTS",
        smallTopUpReconciliation,
      ).points,
    ).toEqual([{ day: "2026-12-11", value: "15500" }]);

    // Valor nulo na movimentação também é rejeitado de forma conservadora
    const nullAmountReconciliation: InvestmentCatalogReconciliation = {
      ...smallTopUpReconciliation,
      movementsByInvestment: new Map([
        ["inv-2", [{ day: "2026-12-11", kind: "contribution", amount: null }]],
      ]),
    };

    expect(
      observedCatalogSeries(
        observations,
        ["conn-a"],
        "INVESTMENTS",
        nullAmountReconciliation,
      ).points,
    ).toEqual([{ day: "2026-12-11", value: "15500" }]);
  });

  it("descarta omissão temporária no meio da série sem gerar perda ou ganho fictício", () => {
    const observations = [
      {
        observedOn: movementDate("2026-12-10"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-ab",
        value: "1000.00",
      },
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-a",
        value: "500.00",
      },
      {
        observedOn: movementDate("2026-12-12"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-ab",
        value: "1001.00",
      },
    ];

    const reconciliation: InvestmentCatalogReconciliation = {
      dayMembersByConnection: new Map([
        [
          "conn-a",
          new Map([
            [
              "2026-12-10",
              {
                cohort: "c-ab",
                investmentIds: ["inv-1", "inv-2"],
                balancesByInvestment: { "inv-1": "500.00", "inv-2": "500.00" },
              },
            ],
            [
              "2026-12-11",
              {
                cohort: "c-a",
                investmentIds: ["inv-1"],
                balancesByInvestment: { "inv-1": "500.00" },
              },
            ],
            [
              "2026-12-12",
              {
                cohort: "c-ab",
                investmentIds: ["inv-1", "inv-2"],
                balancesByInvestment: { "inv-1": "500.50", "inv-2": "500.50" },
              },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map(),
      closureByInvestment: new Map(),
    };

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
      reconciliation,
    );
    expect(series).toEqual({
      points: [
        { day: "2026-12-10", value: "1000" },
        { day: "2026-12-12", value: "1001" },
      ],
      catalogDays: 3,
    });
  });

  it("bloqueia omissão temporária ocorrida logo após uma compra recente", () => {
    const observations = [
      {
        observedOn: movementDate("2026-12-09"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-a",
        value: "1000.00",
      },
      {
        observedOn: movementDate("2026-12-10"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-ab",
        value: "1500.00",
      },
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-a",
        value: "1000.50",
      },
      {
        observedOn: movementDate("2026-12-12"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-ab",
        value: "1501.20",
      },
    ];

    const reconciliation: InvestmentCatalogReconciliation = {
      dayMembersByConnection: new Map([
        [
          "conn-a",
          new Map([
            [
              "2026-12-09",
              {
                cohort: "c-a",
                investmentIds: ["inv-1"],
                balancesByInvestment: { "inv-1": "1000.00" },
              },
            ],
            [
              "2026-12-10",
              {
                cohort: "c-ab",
                investmentIds: ["inv-1", "inv-2"],
                balancesByInvestment: { "inv-1": "1000.00", "inv-2": "500.00" },
              },
            ],
            [
              "2026-12-11",
              {
                cohort: "c-a",
                investmentIds: ["inv-1"],
                balancesByInvestment: { "inv-1": "1000.50" },
              },
            ],
            [
              "2026-12-12",
              {
                cohort: "c-ab",
                investmentIds: ["inv-1", "inv-2"],
                balancesByInvestment: { "inv-1": "1000.60", "inv-2": "500.60" },
              },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map([
        [
          "inv-2",
          [{ day: "2026-12-10", kind: "contribution", amount: "500.00" }],
        ],
      ]),
      closureByInvestment: new Map(),
    };

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
      reconciliation,
    );
    expect(series.points).toEqual([
      { day: "2026-12-09", value: "1000" },
      { day: "2026-12-10", value: "1500" },
      { day: "2026-12-12", value: "1501.2" },
    ]);
  });

  it("preserva série completa quando nova aplicação e encerramento total conciliam valores e evidência de encerramento", () => {
    const observations = [
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-12",
        value: "1000.00",
      },
      {
        observedOn: movementDate("2026-12-15"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-123",
        value: "1520.00",
      },
      {
        observedOn: movementDate("2026-12-18"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-23",
        value: "1035.50",
      },
      {
        observedOn: movementDate("2026-12-19"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-23",
        value: null,
      },
    ];

    const reconciliation: InvestmentCatalogReconciliation = {
      dayMembersByConnection: new Map([
        [
          "conn-a",
          new Map([
            [
              "2026-12-11",
              {
                cohort: "c-12",
                investmentIds: ["inv-1", "inv-2"],
                balancesByInvestment: { "inv-1": "500.00", "inv-2": "500.00" },
              },
            ],
            [
              "2026-12-15",
              {
                cohort: "c-123",
                investmentIds: ["inv-1", "inv-2", "inv-3"],
                balancesByInvestment: {
                  "inv-1": "505.00",
                  "inv-2": "515.00",
                  "inv-3": "500.00",
                },
              },
            ],
            [
              "2026-12-18",
              {
                cohort: "c-23",
                investmentIds: ["inv-2", "inv-3"],
                balancesByInvestment: { "inv-2": "530.00", "inv-3": "505.50" },
              },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map([
        [
          "inv-3",
          [{ day: "2026-12-14", kind: "contribution", amount: "500.00" }],
        ],
        [
          "inv-1",
          // Resgate líquido pós-IR de R$ 485 sobre saldo bruto de R$ 505 (~96% — dentro da faixa [80%, 120%])
          [{ day: "2026-12-17", kind: "redemption", amount: "485.00" }],
        ],
      ]),
      closureByInvestment: new Map([
        [
          "inv-1",
          {
            status: "TOTAL_WITHDRAWAL",
            currentBalance: "0",
            dueDay: "2026-12-17",
            zeroBalanceDays: ["2026-12-18"],
          },
        ],
      ]),
    };

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
      reconciliation,
    );
    expect(series).toEqual({
      points: [
        { day: "2026-12-11", value: "1000" },
        { day: "2026-12-15", value: "1520" },
        { day: "2026-12-18", value: "1035.5" },
      ],
      catalogDays: 4,
    });
  });

  it("rejeita transição quando o hash de cohort dos snapshots não corresponde ao cohort gravado", () => {
    const observations = [
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-1",
        value: "1000.00",
      },
      {
        observedOn: movementDate("2026-12-12"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-12",
        value: "1500.00",
      },
    ];

    const reconciliation: InvestmentCatalogReconciliation = {
      dayMembersByConnection: new Map([
        [
          "conn-a",
          new Map([
            [
              "2026-12-11",
              {
                cohort: "mismatch",
                investmentIds: ["inv-1"],
                balancesByInvestment: { "inv-1": "1000.00" },
              },
            ],
            [
              "2026-12-12",
              {
                cohort: "c-12",
                investmentIds: ["inv-1", "inv-2"],
                balancesByInvestment: { "inv-1": "1000.00", "inv-2": "500.00" },
              },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map([
        [
          "inv-2",
          [{ day: "2026-12-12", kind: "contribution", amount: "500.00" }],
        ],
      ]),
      closureByInvestment: new Map(),
    };

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
      reconciliation,
    );
    expect(series.points).toEqual([{ day: "2026-12-12", value: "1500" }]);
  });
});

describe("Fase 15 — Recuperação idempotente dos snapshots legados de 10/12/2026", () => {
  const baseInput = () => {
    const targetDate = movementDate("2026-12-10");
    const referenceDate = movementDate("2026-12-11");
    const investments = [
      { id: "inv-1", connectionId: "conn-1", status: "ACTIVE" },
      { id: "inv-2", connectionId: "conn-1", status: "TOTAL_WITHDRAWAL" },
      { id: "inv-3", connectionId: "conn-2", status: "ACTIVE" },
    ];
    const targetSnapshots = [
      {
        investmentId: "inv-1",
        currency: "BRL",
        balance: "10000.00",
        positionDate: movementDate("2026-12-09"),
        catalogToken: null,
      },
      {
        investmentId: "inv-2",
        currency: "BRL",
        balance: "0.00",
        positionDate: movementDate("2026-11-19"),
        catalogToken: null,
      },
      {
        investmentId: "inv-3",
        currency: "BRL",
        balance: "5000.00",
        positionDate: movementDate("2026-12-09"),
        catalogToken: null,
      },
    ];
    const referenceSnapshots = [
      {
        investmentId: "inv-1",
        currency: "BRL",
        balance: "10004.00",
        positionDate: movementDate("2026-12-10"),
        catalogToken: "tok-1",
      },
      {
        investmentId: "inv-2",
        currency: "BRL",
        balance: "0.00",
        positionDate: movementDate("2026-11-19"),
        catalogToken: "tok-1",
      },
      {
        investmentId: "inv-3",
        currency: "BRL",
        balance: "5002.00",
        positionDate: movementDate("2026-12-10"),
        catalogToken: "tok-2",
      },
    ];
    const referenceObservations = [
      {
        connectionId: "conn-1",
        cohort: sha256(["inv-1:BRL"]),
        value: "10004.00",
      },
      {
        connectionId: "conn-2",
        cohort: sha256(["inv-3:BRL"]),
        value: "5002.00",
      },
    ];
    return {
      targetDate,
      referenceDate,
      investments,
      targetSnapshots,
      referenceSnapshots,
      referenceObservations,
      existingTargetObservations: [],
      movementsInWindowCount: 0,
    };
  };

  it("aprova 9/9 verificações, planeja 2 linhas e se mantém idempotente na reexecução", () => {
    const first = evaluateLegacyInvestmentObservationRecovery(baseInput());
    expect(first.ok).toBe(true);
    expect(first.reasons).toEqual([]);
    expect(first.plannedRows).toHaveLength(2);
    expect(first.plannedRows.every((r) => r.action === "create")).toBe(true);

    // Simula segunda execução após as duas linhas já terem sido gravadas
    const second = evaluateLegacyInvestmentObservationRecovery({
      ...baseInput(),
      existingTargetObservations: first.plannedRows.map((r) => ({
        connectionId: r.connectionId,
        cohort: r.cohort,
        value: r.value,
      })),
    });
    expect(second.ok).toBe(true);
    expect(
      second.plannedRows.every((r) => r.action === "already-present"),
    ).toBe(true);

    expect(
      verifyPersistedLegacyObservations(
        first.plannedRows,
        first.plannedRows.map((r) => ({
          connectionId: r.connectionId,
          cohort: r.cohort,
          value: r.value,
        })),
      ),
    ).toEqual({ ok: true, verifiedCount: 2, mismatches: 0 });

    expect(
      verifyPersistedLegacyObservations(first.plannedRows, [
        {
          connectionId: first.plannedRows[0]!.connectionId,
          cohort: first.plannedRows[0]!.cohort,
          value: "1.00",
        },
      ]),
    ).toEqual({ ok: false, verifiedCount: 0, mismatches: 2 });
  });

  it("aborta se houver conflito em observação existente, movimentação na transição ou delta anômalo", () => {
    const withConflict = evaluateLegacyInvestmentObservationRecovery({
      ...baseInput(),
      existingTargetObservations: [
        {
          connectionId: "conn-1",
          cohort: sha256(["inv-1:BRL"]),
          value: "9999.00",
        },
      ],
    });
    expect(withConflict.ok).toBe(false);
    expect(withConflict.checks.noExistingConflicts).toBe(false);

    const withMovement = evaluateLegacyInvestmentObservationRecovery({
      ...baseInput(),
      movementsInWindowCount: 1,
    });
    expect(withMovement.ok).toBe(false);
    expect(withMovement.checks.noMovementsInTransition).toBe(false);

    const withAnomalousDelta = evaluateLegacyInvestmentObservationRecovery({
      ...baseInput(),
      targetSnapshots: baseInput().targetSnapshots.map((s) =>
        s.investmentId === "inv-1" ? { ...s, balance: "8000.00" } : s,
      ),
    });
    expect(withAnomalousDelta.ok).toBe(false);
    expect(withAnomalousDelta.checks.deltasWithinRealisticBound).toBe(false);
  });
});
