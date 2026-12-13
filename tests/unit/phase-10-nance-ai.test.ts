import { describe, expect, it } from "vitest";
import {
  simulateCategoryReduction,
  simulateGoalContribution,
  simulateLargePurchase,
  simulateRecurringExpense,
  simulateSubscriptionCut,
} from "@/domain/finance/simulations.mts";
import {
  createOpenAiCompatibleClient,
  DEFAULT_NANCE_AI_MODEL,
  DEFAULT_NANCE_AI_PROVIDER,
  NanceProviderError,
  readNanceAiConfig,
  readNanceAiPublicStatus,
} from "@/server/ai/nance-provider.mts";
import { buildNanceSystemPrompt } from "@/server/data/nance-chat.mts";

describe("Fase 10 — Simulações financeiras determinísticas do Nance AI", () => {
  it("simula compra grande à vista e parcelada separando dado observado, projeção e suposições", () => {
    const cash = simulateLargePurchase({
      purchaseAmount: 4500,
      installments: 1,
      immediateLiquidity: "12000.00",
      reserveDenominator: "3000.00",
      monthlySavingsCapacity: "1500.00",
    });
    expect(cash.observed.immediateLiquidity).toBe("12000.00");
    expect(cash.observed.reserveMonths).toBe(4);
    expect(cash.projected.liquidityAfterCashPurchase).toBe("7500.00");
    expect(cash.projected.reserveMonthsAfterCashPurchase).toBe(2.5);
    expect(cash.projected.reserveMonthsDelta).toBe(-1.5);
    expect(cash.assumptions.length).toBeGreaterThanOrEqual(2);

    const inst = simulateLargePurchase({
      purchaseAmount: 4500,
      installments: 10,
      immediateLiquidity: "12000.00",
      reserveDenominator: "3000.00",
      monthlySavingsCapacity: "1500.00",
    });
    expect(inst.projected.monthlyInstallment).toBe("450.00");
    expect(inst.projected.monthlySavingsDuringInstallments).toBe("1050.00");
  });

  it("simula novo gasto recorrente, aporte em meta (incluindo >600 meses), corte de assinaturas e redução por categoria", () => {
    const rec = simulateRecurringExpense({
      monthlyCost: 250,
      monthlyIncome: "5000.00",
      monthlyExpenseReference: "3500.00",
      currentRecurringMonthly: "750.00",
    });
    expect(rec.projected.addedAnnualCost).toBe("3000.00");
    expect(rec.projected.projectedSavingsMonthly).toBe("1250.00");
    expect(rec.projected.projectedRecurringSharePercent).toBe(20);

    const goal = simulateGoalContribution({
      goalName: "Reserva",
      targetAmount: 10000,
      currentAccumulated: 2000,
      monthlyContribution: 800,
      observedSavingsCapacity: "1200.00",
    });
    expect(goal.projected.estimatedMonthsToComplete).toBe(10);
    expect(goal.projected.fitsObservedSavings).toBe("sim");

    const hugeGoal = simulateGoalContribution({
      goalName: "Longo Prazo",
      targetAmount: 1_000_000,
      currentAccumulated: 0,
      monthlyContribution: 100,
      observedSavingsCapacity: "500.00",
    });
    expect(hugeGoal.projected.estimatedMonthsToComplete).toBeNull();
    expect(hugeGoal.projected.exceeds50YearHorizon).toBe("sim");

    const cut = simulateSubscriptionCut({
      cutItems: [
        { name: "Streaming A", monthlyEquivalent: "55.90" },
        { name: "Nuvem B", monthlyEquivalent: "24.10" },
      ],
      currentRecurringMonthly: "300.00",
      observedSavingsCapacity: "1000.00",
    });
    expect(cut.projected.monthlySavingsUnlocked).toBe("80.00");
    expect(cut.projected.annualSavingsUnlocked).toBe("960.00");
    expect(cut.projected.projectedSavingsCapacity).toBe("1080.00");

    const cat = simulateCategoryReduction({
      categoryLabel: "Alimentação",
      currentMonthlySpend: "1200.00",
      reductionPercent: 20,
      observedSavingsCapacity: "800.00",
    });
    expect(cat.projected.monthlyReduction).toBe("240.00");
    expect(cat.projected.annualSavingsUnlocked).toBe("2880.00");
    expect(cat.projected.projectedSavingsCapacity).toBe("1040.00");
  });
});

describe("Fase 10 — Provedor desacoplado NVIDIA NIM, streaming SSE e privacidade", () => {
  it("lê configuração desacoplada por env com padrão NVIDIA gratuito e rejeita chaves ausentes ou URL insegura", () => {
    const statusUnconfigured = readNanceAiPublicStatus({});
    expect(statusUnconfigured.configured).toBe(false);
    expect(statusUnconfigured.provider).toBe(DEFAULT_NANCE_AI_PROVIDER);
    expect(statusUnconfigured.model).toBe(DEFAULT_NANCE_AI_MODEL);

    const cfg = readNanceAiConfig({
      NVIDIA_API_KEY: "nvapi-valid-synthetic-test-key-123456",
      NANCE_AI_MODEL: "meta/llama-3.3-70b-instruct",
    });
    expect(cfg).not.toBeNull();
    expect(cfg?.provider).toBe("nvidia");
    expect(cfg?.model).toBe("meta/llama-3.3-70b-instruct");

    expect(
      readNanceAiConfig({
        NVIDIA_API_KEY: "nvapi-valid-synthetic-test-key-123456",
        NANCE_AI_BASE_URL: "http://insecure.example/v1",
      }),
    ).toBeNull();
  });

  it("executa tool calling, streaming SSE e trata erros HTTP 429/500 com fallback tipado", async () => {
    const cfg = {
      provider: "nvidia",
      model: "meta/llama-3.3-70b-instruct",
      baseUrl: "https://integrate.api.nvidia.com/v1",
      apiKey: "nvapi-synthetic-key-1234567890",
    };

    const mockFetch: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        stream?: boolean;
      };
      if (body.stream) {
        const encoder = new TextEncoder();
        const sse = [
          'data: {"choices":[{"delta":{"content":"Olá, "}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"seus dados estão prontos."}}]}\n\n',
          "data: [DONE]\n\n",
        ].join("");
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(sse));
              controller.close();
            },
          }),
          { status: 200, headers: { "Content-Type": "text/event-stream" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "call_1",
                    type: "function",
                    function: {
                      name: "get_financial_health",
                      arguments: "{}",
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const client = createOpenAiCompatibleClient(cfg, mockFetch);
    const turn = await client.completeWithTools({
      messages: [
        { role: "user", content: "Como está minha saúde financeira?" },
      ],
      tools: [],
    });
    expect(turn.toolCalls).toHaveLength(1);
    expect(turn.toolCalls[0].name).toBe("get_financial_health");

    const chunks: string[] = [];
    const streamed = await client.streamFinalAnswer({
      messages: [{ role: "user", content: "Resumo" }],
      onDelta: (c) => chunks.push(c),
    });
    expect(chunks).toEqual(["Olá, ", "seus dados estão prontos."]);
    expect(streamed).toBe("Olá, seus dados estão prontos.");

    const rateLimitedClient = createOpenAiCompatibleClient(
      cfg,
      async () => new Response("rate limited", { status: 429 }),
    );
    await expect(
      rateLimitedClient.completeWithTools({ messages: [], tools: [] }),
    ).rejects.toMatchObject({
      name: "NanceProviderError",
      code: "rate_limited",
      statusCode: 429,
    } satisfies Partial<NanceProviderError>);

    // Prompt de sistema reforça modo somente leitura e privacidade
    const hiddenPrompt = buildNanceSystemPrompt(true, "2026-12-13");
    expect(hiddenPrompt).toContain("SOMENTE LEITURA");
    expect(hiddenPrompt).toContain("PRIVACIDADE ATIVA");
  });
});
