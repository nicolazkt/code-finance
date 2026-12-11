import { describe, expect, it } from "vitest";
import {
  HIDDEN_HEALTH_WIDGET_MARKER,
  defaultWidgets,
  resolveExperienceWidgets,
  serializeExperienceWidgets,
} from "../../src/lib/experience";
import { resolveHealthCharacterState } from "../../src/components/workspace/health-character";
import { formatAnimatedValue } from "../../src/components/ui/animated-number";

describe("preferências de widgets da Product Experience 2.1", () => {
  it("inclui saúde financeira logo após patrimônio no layout padrão", () => {
    expect(defaultWidgets[0]).toBe("wealth");
    expect(defaultWidgets[1]).toBe("health");
    expect(resolveExperienceWidgets(undefined)).toEqual(defaultWidgets);
  });

  it("apresenta saúde financeira a usuários existentes sem apagar a personalização", () => {
    const legacyDefault = [
      "wealth",
      "cash",
      "history",
      "categories",
      "attention",
      "recent",
    ];
    expect(resolveExperienceWidgets(legacyDefault)).toEqual([
      "wealth",
      "health",
      "cash",
      "history",
      "categories",
      "attention",
      "recent",
    ]);

    const legacyCustomOrder = ["cash", "wealth", "recent"];
    expect(resolveExperienceWidgets(legacyCustomOrder)).toEqual([
      "cash",
      "wealth",
      "health",
      "recent",
    ]);

    const legacyWithoutWealth = ["cash", "recent"];
    expect(resolveExperienceWidgets(legacyWithoutWealth)).toEqual([
      "health",
      "cash",
      "recent",
    ]);
  });

  it("respeita ocultação explícita e reordenação posterior do widget de saúde", () => {
    const serializedHidden = serializeExperienceWidgets(["wealth", "cash"]);
    expect(serializedHidden).toContain(HIDDEN_HEALTH_WIDGET_MARKER);
    expect(resolveExperienceWidgets(serializedHidden)).toEqual([
      "wealth",
      "cash",
    ]);

    const serializedReordered = serializeExperienceWidgets([
      "cash",
      "recent",
      "health",
    ]);
    expect(serializedReordered).not.toContain(HIDDEN_HEALTH_WIDGET_MARKER);
    expect(resolveExperienceWidgets(serializedReordered)).toEqual([
      "cash",
      "recent",
      "health",
    ]);
  });
});

describe("personagem de saúde financeira", () => {
  it("reflete exclusivamente os estados calculados pelo sistema", () => {
    expect(resolveHealthCharacterState(null, false)).toBe("learning");
    expect(resolveHealthCharacterState(0, false)).toBe("attention");
    expect(resolveHealthCharacterState(44, false)).toBe("attention");
    expect(resolveHealthCharacterState(45, false)).toBe("building");
    expect(resolveHealthCharacterState(69, false)).toBe("building");
    expect(resolveHealthCharacterState(70, false)).toBe("balanced");
    expect(resolveHealthCharacterState(84, false)).toBe("balanced");
    expect(resolveHealthCharacterState(85, false)).toBe("solid");
    expect(resolveHealthCharacterState(100, false)).toBe("solid");
  });

  it("nunca revela avaliação ou faixa quando a privacidade está ativa", () => {
    expect(resolveHealthCharacterState(null, true)).toBe("private");
    expect(resolveHealthCharacterState(20, true)).toBe("private");
    expect(resolveHealthCharacterState(95, true)).toBe("private");
  });
});

describe("formatação numérica animada", () => {
  it("preserva moeda brasileira, sinais, decimais e sufixos", () => {
    expect(
      formatAnimatedValue("1234.56", { format: "currency", currency: "BRL" }),
    ).toMatch(/R\$\s*1\.234,56/);
    expect(
      formatAnimatedValue("-50.10", {
        format: "currency",
        currency: "BRL",
        signed: true,
      }),
    ).toMatch(/-R\$\s*50,10/);
    expect(
      formatAnimatedValue("50.10", {
        format: "currency",
        currency: "BRL",
        signed: true,
      }),
    ).toMatch(/\+R\$\s*50,10/);
    expect(
      formatAnimatedValue("18.4", {
        format: "percent",
        maximumFractionDigits: 1,
        signed: true,
      }),
    ).toBe("+18,4%");
    expect(
      formatAnimatedValue("3.5", {
        format: "number",
        maximumFractionDigits: 1,
        suffix: " meses",
      }),
    ).toBe("3,5 meses");
    expect(formatAnimatedValue(87, { format: "integer" })).toBe("87");
  });
});
