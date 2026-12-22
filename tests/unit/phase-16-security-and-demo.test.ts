import { describe, expect, it } from "vitest";
import { readAuthSettings } from "@/config/auth.mts";
import { formatDynamicGreeting, profileInitials } from "@/lib/greeting";
import {
  assertNanceProviderAllowedForEnvironment,
  createDemoSimulatedNanceClient,
  DEMO_SIMULATED_PROVIDER,
  NanceProviderError,
  readNanceAiConfig,
  readNanceAiPublicStatus,
} from "@/server/ai/nance-provider.mts";

describe("Fase 16 — Isolamento de segurança do modo demonstração", () => {
  const validSecret = "a".repeat(48);

  it("permite CODEFINANCE_DB_ENV=demo apenas localmente e bloqueia em Vercel/Preview", () => {
    const localDemo = readAuthSettings({
      CODEFINANCE_DB_ENV: "demo",
      AUTH_URL: "http://localhost:3000",
      AUTH_SECRET: validSecret,
      CODEFINANCE_ALLOWED_EMAILS: "demo@codefinance.app",
    });
    expect(localDemo).not.toBeNull();
    expect(localDemo?.environment).toBe("demo");

    // Nunca aceita modo demonstração em Vercel Production ou Preview
    expect(
      readAuthSettings({
        CODEFINANCE_DB_ENV: "demo",
        VERCEL: "1",
        VERCEL_ENV: "production",
        AUTH_URL: "https://example.com",
        AUTH_SECRET: validSecret,
        CODEFINANCE_ALLOWED_EMAILS: "demo@codefinance.app",
      }),
    ).toBeNull();

    expect(
      readAuthSettings({
        CODEFINANCE_DB_ENV: "demo",
        VERCEL: "1",
        VERCEL_ENV: "preview",
        AUTH_URL: "https://preview.example.com",
        AUTH_SECRET: validSecret,
        CODEFINANCE_ALLOWED_EMAILS: "demo@codefinance.app",
      }),
    ).toBeNull();

    // Requer AUTH_URL HTTPS para hosts não-loopback em demo
    expect(
      readAuthSettings({
        CODEFINANCE_DB_ENV: "demo",
        AUTH_URL: "http://demo.example.com",
        AUTH_SECRET: validSecret,
        CODEFINANCE_ALLOWED_EMAILS: "demo@codefinance.app",
      }),
    ).toBeNull();
  });

  it("habilita Nance simulado exclusivamente em demo e bloqueia estritamente em personal", () => {
    const demoCfg = readNanceAiConfig({}, "demo");
    expect(demoCfg?.provider).toBe(DEMO_SIMULATED_PROVIDER);

    const status = readNanceAiPublicStatus({}, "demo");
    expect(status.configured).toBe(true);
    expect(status.provider).toBe(DEMO_SIMULATED_PROVIDER);
    expect(status.providerLabel).toContain("simulada");

    // Nunca ativa simulador automaticamente em development ou personal
    expect(readNanceAiConfig({}, "development")).toBeNull();
    expect(readNanceAiConfig({}, "personal")).toBeNull();
    expect(
      readNanceAiConfig(
        { NANCE_AI_PROVIDER: DEMO_SIMULATED_PROVIDER },
        "personal",
      ),
    ).toBeNull();

    // Guarda explícita rejeita demo-simulated em personal mesmo se forçado
    expect(() =>
      assertNanceProviderAllowedForEnvironment(demoCfg!, "personal"),
    ).toThrowError(NanceProviderError);
  });

  it("simulador local do Nance aciona ferramentas somente leitura e identifica resposta como simulada", async () => {
    const client = createDemoSimulatedNanceClient();
    const round1 = await client.completeWithTools({
      messages: [
        { role: "system", content: "system" },
        { role: "user", content: "Qual meu patrimônio e saúde financeira?" },
      ],
      tools: [],
    });
    expect(round1.toolCalls.length).toBeGreaterThan(0);

    let streamed = "";
    await client.streamFinalAnswer({
      messages: [
        { role: "user", content: "Qual meu patrimônio?" },
        {
          role: "tool",
          tool_call_id: "demo-tc-1",
          name: "get_accounts_and_wealth",
          content: JSON.stringify({
            estimatedNetWealth: "48750.00",
            accountsTotal: "6250.00",
            investmentsTotal: "42500.00",
          }),
        },
      ],
      onDelta: (chunk) => {
        streamed += chunk;
      },
    });
    expect(streamed).toContain("48.750,00");
    expect(streamed.toLowerCase()).toContain("simulada");

    const expenseRound = await client.completeWithTools({
      messages: [
        { role: "system", content: "system" },
        {
          role: "user",
          content: "Por que minhas despesas aumentaram este mês?",
        },
      ],
      tools: [],
    });
    expect(expenseRound.toolCalls.map((c) => c.name)).toEqual([
      "get_period_summary",
      "get_categories_breakdown",
    ]);
    expect(expenseRound.toolCalls[0]?.argumentsJson).toContain('"month"');

    let expenseStream = "";
    await client.streamFinalAnswer({
      messages: [
        {
          role: "user",
          content: "Por que minhas despesas aumentaram este mês?",
        },
        {
          role: "tool",
          tool_call_id: "demo-tc-1",
          name: "get_period_summary",
          content: JSON.stringify({
            income: "R$ 7876.00",
            expense: "R$ 4824.70",
            netResult: "R$ 3051.30",
            previousExpense: "R$ 4776.70",
          }),
        },
      ],
      onDelta: (chunk) => {
        expenseStream += chunk;
      },
    });
    expect(expenseStream).toContain("4.824,70");
    expect(expenseStream).toContain("48,00");
    expect(expenseStream.toLowerCase()).toContain("simulada");
  });

  it("mantém persona demonstrativa Nicolas Almeida com saudação natural e iniciais NA", () => {
    expect(formatDynamicGreeting(20, "Nicolas Almeida")).toBe(
      "Boa noite, Nicolas!",
    );
    expect(profileInitials("Nicolas Almeida", "demo@codefinance.app")).toBe(
      "NA",
    );
  });
});
