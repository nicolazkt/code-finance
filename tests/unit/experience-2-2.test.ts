import { describe, expect, it } from "vitest";
import { computeBentoSpans } from "../../src/lib/bento";
import { defaultWidgets } from "../../src/lib/experience";

describe("composição Bento Grid da Product Experience 2.2", () => {
  it("posiciona patrimônio e saúde financeira lado a lado no layout padrão", () => {
    const spans = computeBentoSpans(defaultWidgets);
    expect(spans.wealth).toBe("xl:col-span-6");
    expect(spans.health).toBe("xl:col-span-6");
    expect(spans.cash).toBe("xl:col-span-6");
    expect(spans.history).toBe("xl:col-span-6");
    expect(spans.attention).toBe("xl:col-span-12");
  });

  it("expande widgets órfãos para largura total ao ocultar ou reordenar seções", () => {
    const withoutHealth = computeBentoSpans([
      "wealth",
      "attention",
      "cash",
      "categories",
    ]);
    expect(withoutHealth.wealth).toBe("xl:col-span-12");
    expect(withoutHealth.attention).toBe("xl:col-span-12");
    expect(withoutHealth.cash).toBe("xl:col-span-7");
    expect(withoutHealth.categories).toBe("xl:col-span-5");

    const singleWidget = computeBentoSpans(["health"]);
    expect(singleWidget.health).toBe("xl:col-span-12");
  });
});
