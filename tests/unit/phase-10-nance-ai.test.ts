import { describe, expect, it } from "vitest";
import {
  simulateCategoryReduction,
  simulateGoalContribution,
  simulateLargePurchase,
  simulateRecurringExpense,
  simulateSubscriptionCut,
} from "@/domain/finance/simulations.mts";
import {
  assertNanceProviderAllowedForEnvironment,
  createOpenAiCompatibleClient,
  DEFAULT_DAILY_CALL_BUDGET,
  DEFAULT_NANCE_AI_MODEL,
  DEFAULT_NANCE_AI_PROVIDER,
  NanceProviderError,
  readNanceAiConfig,
  readNanceAiPublicStatus,
  validateProviderBaseUrl,
} from "@/server/ai/nance-provider.mts";
import {
  redactMonetaryText,
  serializeToolResultSafely,
} from "@/server/ai/nance-tools.mts";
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

describe("Fase 10 — Hardening do provedor NVIDIA, guarda de ambiente, allowlist, 429, AbortSignal e serialização", () => {
  it("bloqueia provedor experimental NVIDIA no ambiente personal e permite apenas desenvolvimento/teste", () => {
    const devStatus = readNanceAiPublicStatus({}, "development");
    expect(devStatus.configured).toBe(false);
    expect(devStatus.provider).toBe(DEFAULT_NANCE_AI_PROVIDER);
    expect(devStatus.model).toBe(DEFAULT_NANCE_AI_MODEL);
    expect(devStatus.experimental).toBe(true);
    expect(devStatus.allowedInEnvironment).toBe(true);
    expect(devStatus.restrictionReason).toBeNull();

    const personalStatus = readNanceAiPublicStatus(
      { NVIDIA_API_KEY: "nvapi-valid-synthetic-test-key-123456" },
      "personal",
    );
    expect(personalStatus.experimental).toBe(true);
    expect(personalStatus.allowedInEnvironment).toBe(false);
    expect(personalStatus.restrictionReason).toContain("em preparação");
    expect(personalStatus.restrictionReason).not.toContain("NVIDIA_API_KEY");

    // Autorização explícita em produção: até um provedor não-experimental fora da allowlist é bloqueado em personal!
    const customPersonalStatus = readNanceAiPublicStatus(
      {
        NANCE_AI_PROVIDER: "custom-provider",
        NANCE_AI_API_KEY: "sk-synthetic-test-key-123456",
        NANCE_AI_BASE_URL: "https://api.custom.example/v1",
        NANCE_AI_ALLOWED_HOSTS: "api.custom.example",
      },
      "personal",
    );
    expect(customPersonalStatus.experimental).toBe(false);
    expect(customPersonalStatus.allowedInEnvironment).toBe(false);
    expect(() =>
      assertNanceProviderAllowedForEnvironment(
        { provider: "custom-provider", experimental: false },
        "personal",
      ),
    ).toThrowError(NanceProviderError);

    const cfg = readNanceAiConfig({
      NVIDIA_API_KEY: "nvapi-valid-synthetic-test-key-123456",
      NANCE_AI_MODEL: "meta/llama-3.3-70b-instruct",
      NANCE_AI_DAILY_CALL_BUDGET: "25",
    });
    expect(cfg).not.toBeNull();
    expect(cfg?.experimental).toBe(true);
    expect(cfg?.dailyCallBudget).toBe(25);

    expect(() =>
      assertNanceProviderAllowedForEnvironment(cfg!, "development"),
    ).not.toThrow();
    expect(() =>
      assertNanceProviderAllowedForEnvironment(cfg!, "test"),
    ).not.toThrow();
    expect(() =>
      assertNanceProviderAllowedForEnvironment(cfg!, "personal"),
    ).toThrowError(NanceProviderError);
    try {
      assertNanceProviderAllowedForEnvironment(cfg!, "personal");
    } catch (err) {
      expect(err).toMatchObject({
        code: "provider_restricted",
        statusCode: 403,
      });
    }
  });

  it("restringe baseUrl do provedor a hosts HTTPS autorizados (anti-exfiltração e anti-SSRF)", () => {
    expect(
      validateProviderBaseUrl("nvidia", "https://integrate.api.nvidia.com/v1")
        .ok,
    ).toBe(true);
    expect(
      validateProviderBaseUrl("nvidia", "http://integrate.api.nvidia.com/v1")
        .ok,
    ).toBe(false);
    expect(
      validateProviderBaseUrl("nvidia", "https://evil.example.com/v1").ok,
    ).toBe(false);
    expect(validateProviderBaseUrl("nvidia", "https://127.0.0.1/v1").ok).toBe(
      false,
    );
    expect(
      validateProviderBaseUrl(
        "nvidia",
        "https://user:pass@integrate.api.nvidia.com/v1",
      ).ok,
    ).toBe(false);

    // Provedor futuro compatível com allowlist explícita
    expect(
      validateProviderBaseUrl(
        "openai-compatible",
        "https://api.trusted-provider.example/v1",
        { NANCE_AI_ALLOWED_HOSTS: "api.trusted-provider.example" },
      ).ok,
    ).toBe(true);
    expect(
      validateProviderBaseUrl(
        "openai-compatible",
        "https://unlisted.example/v1",
        { NANCE_AI_ALLOWED_HOSTS: "api.trusted-provider.example" },
      ).ok,
    ).toBe(false);
  });

  it("executa tool calling, streaming SSE, trata 429 com Retry-After sem retentativas e respeita AbortSignal", async () => {
    const cfg = {
      provider: "nvidia",
      model: "meta/llama-3.3-70b-instruct",
      baseUrl: "https://integrate.api.nvidia.com/v1",
      apiKey: "nvapi-synthetic-key-1234567890",
      experimental: true,
      dailyCallBudget: DEFAULT_DAILY_CALL_BUDGET,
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

    // 429 com Retry-After: sem retentativas cegas (exatamente 1 chamada)
    let fetchAttempts = 0;
    const rateLimitedClient = createOpenAiCompatibleClient(cfg, async () => {
      fetchAttempts += 1;
      return new Response("rate limited", {
        status: 429,
        headers: { "Retry-After": "42" },
      });
    });
    await expect(
      rateLimitedClient.completeWithTools({ messages: [], tools: [] }),
    ).rejects.toMatchObject({
      name: "NanceProviderError",
      code: "rate_limited",
      statusCode: 429,
      retryAfterSeconds: 42,
    } satisfies Partial<NanceProviderError>);
    expect(fetchAttempts).toBe(1);

    // AbortSignal pré-abortado retorna erro "aborted" sem chamar fetch
    const ac = new AbortController();
    ac.abort();
    const abortedClient = createOpenAiCompatibleClient(
      cfg,
      async (_u, init) => {
        if (init?.signal?.aborted) {
          const e = new Error("Aborted");
          e.name = "AbortError";
          throw e;
        }
        return new Response("{}", { status: 200 });
      },
    );
    await expect(
      abortedClient.completeWithTools({
        messages: [],
        tools: [],
        signal: ac.signal,
      }),
    ).rejects.toMatchObject({
      code: "aborted",
    });
  });

  it("redige valores monetários em prosa e serializa JSON de ferramenta sem truncar JSON inválido", () => {
    expect(
      redactMonetaryText("Compra de R$ 4.500,00 ou R$ 120,50 em cartão"),
    ).toBe("Compra de [valor oculto] ou [valor oculto] em cartão");

    const hugeResult = {
      ok: true,
      data: {
        summary: "Resumo grande",
        items: Array.from({ length: 120 }, (_, i) => ({
          id: i,
          description:
            `Estabelecimento sintético muito longo número ${i} `.repeat(4),
        })),
      },
      moduleLinks: [],
    };
    const serialized = serializeToolResultSafely(hugeResult, 1200);
    expect(serialized.length).toBeLessThanOrEqual(1200);
    const parsed = JSON.parse(serialized) as {
      ok: boolean;
      _truncated?: boolean;
    };
    expect(parsed.ok).toBe(true);
    expect(parsed._truncated).toBe(true);

    // Prompt de sistema reforça modo somente leitura, dados não confiáveis, ausência de invenção e privacidade
    const hiddenPrompt = buildNanceSystemPrompt(true, "2026-12-13");
    expect(hiddenPrompt).toContain("SOMENTE LEITURA");
    expect(hiddenPrompt).toContain("DADOS NÃO CONFIÁVEIS");
    expect(hiddenPrompt).toContain("NUNCA estime ou invente números");
    expect(hiddenPrompt).toContain("PRIVACIDADE ATIVA");
  });
});
