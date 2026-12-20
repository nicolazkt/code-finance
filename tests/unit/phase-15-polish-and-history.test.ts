import { describe, expect, it } from "vitest";
import {
  observedCatalogSeries,
  type InvestmentCatalogReconciliation,
} from "@/domain/finance/asset-observations.mts";
import { movementDate } from "@/domain/finance/values.mts";
import {
  formatDynamicGreeting,
  normalizeDisplayName,
  profileInitials,
  resolveGreetingPrefix,
} from "@/lib/greeting";
import { buildPeriodToolbarUrl } from "@/lib/period-toolbar-url";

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

  it("formata saudação com nome de exibição e fallback genérico sem nome fixo", () => {
    expect(formatDynamicGreeting(9, "Ana Clara")).toBe("Bom dia, Ana Clara!");
    expect(formatDynamicGreeting(15, "  Carlos   Eduardo  ")).toBe(
      "Boa tarde, Carlos Eduardo!",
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

describe("Fase 15 — Reconciliação rigorosa de composição em observedCatalogSeries", () => {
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

    // Sem reconciliação com movimentações, mantém a regra estrita para evitar perdas fictícias
    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
    );
    expect(series.points).toEqual([{ day: "2026-12-12", value: "600" }]);
  });

  it("descarta omissão temporária do provedor no meio da série sem gerar perda ou ganho fictício", () => {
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
        cohort: "c-a", // provedor omitiu temporariamente inv-2 sem resgate!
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
              { cohort: "c-ab", investmentIds: ["inv-1", "inv-2"] },
            ],
            ["2026-12-11", { cohort: "c-a", investmentIds: ["inv-1"] }],
            [
              "2026-12-12",
              { cohort: "c-ab", investmentIds: ["inv-1", "inv-2"] },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map(), // nenhuma movimentação de resgate/compra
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

  it("não encadeia histórico quando a omissão temporária ocorre no último dia observado", () => {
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
        cohort: "c-a", // inv-2 sumiu hoje sem nenhum resgate registrado
        value: "500.00",
      },
    ];

    const reconciliation: InvestmentCatalogReconciliation = {
      dayMembersByConnection: new Map([
        [
          "conn-a",
          new Map([
            [
              "2026-12-10",
              { cohort: "c-ab", investmentIds: ["inv-1", "inv-2"] },
            ],
            ["2026-12-11", { cohort: "c-a", investmentIds: ["inv-1"] }],
          ]),
        ],
      ]),
      movementsByInvestment: new Map(),
    };

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
      reconciliation,
    );
    // Apenas o último ponto isolado permanece -> impede cálculo de perda falsa de -50%
    expect(series.points).toEqual([{ day: "2026-12-11", value: "500" }]);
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
        cohort: "c-ab", // compra real de inv-2 em 10/12
        value: "1500.00",
      },
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-a", // omissão temporária de inv-2 apenas 1 dia após compra!
        value: "1000.50",
      },
      {
        observedOn: movementDate("2026-12-12"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-ab", // inv-2 volta ao catálogo
        value: "1501.20",
      },
    ];

    const reconciliation: InvestmentCatalogReconciliation = {
      dayMembersByConnection: new Map([
        [
          "conn-a",
          new Map([
            ["2026-12-09", { cohort: "c-a", investmentIds: ["inv-1"] }],
            [
              "2026-12-10",
              { cohort: "c-ab", investmentIds: ["inv-1", "inv-2"] },
            ],
            ["2026-12-11", { cohort: "c-a", investmentIds: ["inv-1"] }],
            [
              "2026-12-12",
              { cohort: "c-ab", investmentIds: ["inv-1", "inv-2"] },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map([
        ["inv-2", [{ day: "2026-12-10", kind: "contribution" }]],
      ]),
    };

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
      reconciliation,
    );
    // 11/12 é descartado apesar da compra recente, enquanto 09/12, 10/12 e 12/12 são preservados
    expect(series.points).toEqual([
      { day: "2026-12-09", value: "1000" },
      { day: "2026-12-10", value: "1500" },
      { day: "2026-12-12", value: "1501.2" },
    ]);
  });

  it("preserva série completa quando nova aplicação e resgate total são comprovados por movimentações", () => {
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
        cohort: "c-123", // nova aplicação inv-3 comprovada
        value: "1520.00",
      },
      {
        observedOn: movementDate("2026-12-18"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-23", // resgate total / vencimento de inv-1 comprovado
        value: "1035.50",
      },
      {
        observedOn: movementDate("2026-12-19"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "c-23",
        value: null, // observação incompleta continua rejeitada
      },
    ];

    const reconciliation: InvestmentCatalogReconciliation = {
      dayMembersByConnection: new Map([
        [
          "conn-a",
          new Map([
            [
              "2026-12-11",
              { cohort: "c-12", investmentIds: ["inv-1", "inv-2"] },
            ],
            [
              "2026-12-15",
              { cohort: "c-123", investmentIds: ["inv-1", "inv-2", "inv-3"] },
            ],
            [
              "2026-12-18",
              { cohort: "c-23", investmentIds: ["inv-2", "inv-3"] },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map([
        ["inv-3", [{ day: "2026-12-14", kind: "contribution" }]],
        ["inv-1", [{ day: "2026-12-17", kind: "redemption" }]],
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
            // cohort divergente impede confiança na reconstrução dos membros
            ["2026-12-11", { cohort: "mismatch", investmentIds: ["inv-1"] }],
            [
              "2026-12-12",
              { cohort: "c-12", investmentIds: ["inv-1", "inv-2"] },
            ],
          ]),
        ],
      ]),
      movementsByInvestment: new Map([
        ["inv-2", [{ day: "2026-12-12", kind: "contribution" }]],
      ]),
    };

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
      reconciliation,
    );
    expect(series.points).toEqual([{ day: "2026-12-12", value: "1500" }]);
  });

  it("mantém a rejeição de dias parciais quando falta alguma conexão solicitada", () => {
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
        cohort: "c-1",
        value: "1010.00",
      },
      {
        observedOn: movementDate("2026-12-12"),
        connectionId: "conn-b",
        step: "INVESTMENTS",
        cohort: "c-9",
        value: "500.00",
      },
    ];

    const series = observedCatalogSeries(
      observations,
      ["conn-a", "conn-b"],
      "INVESTMENTS",
    );
    expect(series.points).toEqual([{ day: "2026-12-12", value: "1510" }]);
  });
});
