import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn", () => {
  it("aplica a classe de espaçamento fornecida pelo consumidor", () => {
    expect(cn("px-4 text-sm", "px-2")).toBe("text-sm px-2");
  });

  it("omite classes condicionais inativas", () => {
    expect(cn("rounded-md", false, { "opacity-50": false, border: true })).toBe(
      "rounded-md border",
    );
  });
});
