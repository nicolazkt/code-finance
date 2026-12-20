import { describe, expect, it } from "vitest";
import { observedCatalogSeries } from "@/domain/finance/asset-observations.mts";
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

describe("Fase 15 — Continuidade histórica da carteira em observedCatalogSeries", () => {
  it("preserva dias anteriores de investimentos quando a composição (cohort) muda por nova aplicação ou resgate total", () => {
    const observations = [
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "inv-1:BRL|inv-2:BRL",
        value: "1000.00",
      },
      {
        observedOn: movementDate("2026-12-15"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "inv-1:BRL|inv-2:BRL|inv-3:BRL", // nova aplicação adicionada
        value: "1520.00",
      },
      {
        observedOn: movementDate("2026-12-18"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "inv-2:BRL|inv-3:BRL", // inv-1 vencido / resgatado totalmente
        value: "1035.50",
      },
      {
        observedOn: movementDate("2026-12-19"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "inv-2:BRL|inv-3:BRL",
        value: null, // observação incompleta deve continuar sendo rejeitada
      },
    ];

    const series = observedCatalogSeries(
      observations,
      ["conn-a"],
      "INVESTMENTS",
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

  it("mantém a rejeição de dias parciais quando falta alguma conexão solicitada", () => {
    const observations = [
      {
        observedOn: movementDate("2026-12-11"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "inv-1:BRL",
        value: "1000.00",
      },
      {
        observedOn: movementDate("2026-12-12"),
        connectionId: "conn-a",
        step: "INVESTMENTS",
        cohort: "inv-1:BRL",
        value: "1010.00",
      },
      {
        observedOn: movementDate("2026-12-12"),
        connectionId: "conn-b",
        step: "INVESTMENTS",
        cohort: "inv-9:BRL",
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
