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
  completionCapForEffort,
  createOpenAiCompatibleClient,
  DEFAULT_DAILY_CALL_BUDGET,
  DEFAULT_DAILY_TOKEN_BUDGET,
  DEFAULT_GROQ_BASE_URL,
  DEFAULT_MINUTE_CALL_LIMIT,
  DEFAULT_MINUTE_TOKEN_LIMIT,
  DEFAULT_NANCE_AI_MODEL,
  DEFAULT_NANCE_AI_PROVIDER,
  isProviderModelAuthorizedInProduction,
  NanceProviderError,
  PRODUCTION_AUTHORIZED_PROVIDERS,
  readNanceAiConfig,
  readNanceAiPublicStatus,
  selectAdaptiveReasoningEffort,
  validateProviderBaseUrl,
} from "@/server/ai/nance-provider.mts";
import {
  NANCE_TOOL_DEFINITIONS,
  redactMonetaryText,
  sanitizeSensitiveIdentifiers,
  serializeToolResultSafely,
} from "@/server/ai/nance-tools.mts";
import {
  buildNanceSystemPrompt,
  compactMessagesForBudget,
  consentKeyForProvider,
  estimateOutboundCallTokens,
  isConsentValidForProvider,
} from "@/server/data/nance-chat.mts";

describe("Fase 10/10.1 — Simulações financeiras determinísticas do Nance AI", () => {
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

describe("Fase 10.1 — GroqCloud (openai/gpt-oss-120b), raciocínio adaptativo, allowlist e privacidade", () => {
  it("seleciona reasoning_effort determinístico (low, medium padrão, high) sem chamada extra de IA", () => {
    expect(selectAdaptiveReasoningEffort("Qual meu saldo atual?")).toBe("low");
    expect(
      selectAdaptiveReasoningEffort(
        "Quanto eu gastei com alimentação este mês?",
      ),
    ).toBe("low");
    expect(selectAdaptiveReasoningEffort("Quais são minhas assinaturas?")).toBe(
      "low",
    );

    expect(
      selectAdaptiveReasoningEffort(
        "Compare meus gastos do último trimestre com o anterior",
      ),
    ).toBe("medium");
    expect(
      selectAdaptiveReasoningEffort("Como está minha saúde financeira?"),
    ).toBe("medium");
    expect(selectAdaptiveReasoningEffort("Me ajude a organizar meu mês")).toBe(
      "medium",
    );

    expect(
      selectAdaptiveReasoningEffort(
        "Se eu comprar um celular de R$ 4.500 parcelado em 10x, qual o impacto na minha reserva e orçamento?",
      ),
    ).toBe("high");
    expect(
      selectAdaptiveReasoningEffort(
        "Quanto tempo levaria para bater minha meta se eu guardar R$ 800 por mês?",
      ),
    ).toBe("high");
  });

  it("autoriza exclusivamente GroqCloud + openai/gpt-oss-120b no ambiente personal e bloqueia outros modelos e NVIDIA", () => {
    expect(PRODUCTION_AUTHORIZED_PROVIDERS.has("groq")).toBe(true);
    expect(PRODUCTION_AUTHORIZED_PROVIDERS.size).toBe(1);
    expect(
      isProviderModelAuthorizedInProduction("groq", "openai/gpt-oss-120b"),
    ).toBe(true);
    expect(
      isProviderModelAuthorizedInProduction("groq", "llama-3.3-70b-versatile"),
    ).toBe(false);
    expect(
      isProviderModelAuthorizedInProduction(
        "nvidia",
        "meta/llama-3.3-70b-instruct",
      ),
    ).toBe(false);

    const devStatus = readNanceAiPublicStatus({}, "development");
    expect(devStatus.configured).toBe(false);
    expect(devStatus.provider).toBe(DEFAULT_NANCE_AI_PROVIDER);
    expect(devStatus.provider).toBe("groq");
    expect(devStatus.model).toBe(DEFAULT_NANCE_AI_MODEL);
    expect(devStatus.model).toBe("openai/gpt-oss-120b");
    expect(devStatus.experimental).toBe(false);
    expect(devStatus.allowedInEnvironment).toBe(true);

    const groqCfg = readNanceAiConfig({
      GROQ_API_KEY: "gsk_synthetic_test_key_1234567890",
      NANCE_AI_DAILY_CALL_BUDGET: "35",
      NANCE_AI_DAILY_TOKEN_BUDGET: "100000",
    });
    expect(groqCfg).not.toBeNull();
    expect(groqCfg?.provider).toBe("groq");
    expect(groqCfg?.baseUrl).toBe(DEFAULT_GROQ_BASE_URL);
    expect(groqCfg?.dailyCallBudget).toBe(35);
    expect(groqCfg?.dailyTokenBudget).toBe(100_000);

    // Groq + openai/gpt-oss-120b autorizado em personal; outro modelo na Groq permanece bloqueado!
    const personalGroqStatus = readNanceAiPublicStatus(
      { GROQ_API_KEY: "gsk_synthetic_test_key_1234567890" },
      "personal",
    );
    expect(personalGroqStatus.allowedInEnvironment).toBe(true);

    const personalOtherModelStatus = readNanceAiPublicStatus(
      {
        GROQ_API_KEY: "gsk_synthetic_test_key_1234567890",
        NANCE_AI_MODEL: "llama-3.3-70b-versatile",
      },
      "personal",
    );
    expect(personalOtherModelStatus.allowedInEnvironment).toBe(false);
    expect(personalOtherModelStatus.restrictionReason).toContain(
      "em preparação",
    );
    expect(personalOtherModelStatus.restrictionReason).not.toContain(
      "GROQ_API_KEY",
    );

    expect(() =>
      assertNanceProviderAllowedForEnvironment(groqCfg!, "development"),
    ).not.toThrow();
    expect(() =>
      assertNanceProviderAllowedForEnvironment(groqCfg!, "personal"),
    ).not.toThrow();
    expect(() =>
      assertNanceProviderAllowedForEnvironment(
        {
          provider: "groq",
          model: "llama-3.3-70b-versatile",
          experimental: false,
        },
        "personal",
      ),
    ).toThrowError(NanceProviderError);

    // NVIDIA continua disponível exclusivamente para desenvolvimento sintético
    const nvidiaCfg = readNanceAiConfig({
      NANCE_AI_PROVIDER: "nvidia",
      NVIDIA_API_KEY: "nvapi-valid-synthetic-test-key-123456",
    });
    expect(nvidiaCfg?.experimental).toBe(true);
    expect(() =>
      assertNanceProviderAllowedForEnvironment(nvidiaCfg!, "development"),
    ).not.toThrow();
    expect(() =>
      assertNanceProviderAllowedForEnvironment(nvidiaCfg!, "personal"),
    ).toThrowError(NanceProviderError);
  });

  it("restringe baseUrl aos hosts oficiais (api.groq.com / integrate.api.nvidia.com) e bloqueia hosts arbitrários", () => {
    expect(
      validateProviderBaseUrl("groq", "https://api.groq.com/openai/v1").ok,
    ).toBe(true);
    expect(
      validateProviderBaseUrl("groq", "http://api.groq.com/openai/v1").ok,
    ).toBe(false);
    expect(
      validateProviderBaseUrl("groq", "https://evil.example.com/openai/v1").ok,
    ).toBe(false);
    expect(
      validateProviderBaseUrl("nvidia", "https://integrate.api.nvidia.com/v1")
        .ok,
    ).toBe(true);
    expect(validateProviderBaseUrl("groq", "https://127.0.0.1/v1").ok).toBe(
      false,
    );
    expect(
      validateProviderBaseUrl(
        "groq",
        "https://user:pass@api.groq.com/openai/v1",
      ).ok,
    ).toBe(false);
  });

  it("envia parâmetros GPT-OSS 120B (reasoning_effort, include_reasoning=false, max_completion_tokens), oculta raciocínio interno, lê usage/headers e trata 429/AbortSignal", async () => {
    const cfg = {
      provider: "groq",
      model: "openai/gpt-oss-120b",
      baseUrl: DEFAULT_GROQ_BASE_URL,
      apiKey: "gsk_synthetic_key_1234567890",
      experimental: false,
      dailyCallBudget: DEFAULT_DAILY_CALL_BUDGET,
      dailyTokenBudget: DEFAULT_DAILY_TOKEN_BUDGET,
      minuteCallLimit: DEFAULT_MINUTE_CALL_LIMIT,
      minuteTokenLimit: DEFAULT_MINUTE_TOKEN_LIMIT,
    };

    const capturedPayloads: Record<string, unknown>[] = [];
    let capturedRedirect: RequestRedirect | undefined;

    const mockFetch: typeof fetch = async (_url, init) => {
      capturedRedirect = init?.redirect;
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >;
      capturedPayloads.push(body);

      const commonHeaders = {
        "x-ratelimit-limit-requests": "100",
        "x-ratelimit-remaining-requests": "99",
        "x-ratelimit-limit-tokens": "8000",
        "x-ratelimit-remaining-tokens": "7200",
      };

      if (body.stream) {
        const encoder = new TextEncoder();
        const sse = [
          'data: {"choices":[{"delta":{"reasoning":"pensamento interno secreto"}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"Olá, "}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"seus dados estão prontos."}}]}\n\n',
          'data: {"choices":[],"x_groq":{"usage":{"prompt_tokens":120,"completion_tokens":40,"total_tokens":160}}}\n\n',
          "data: [DONE]\n\n",
        ].join("");
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(sse));
              controller.close();
            },
          }),
          {
            status: 200,
            headers: {
              ...commonHeaders,
              "Content-Type": "text/event-stream",
            },
          },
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
          usage: {
            prompt_tokens: 210,
            completion_tokens: 55,
            total_tokens: 265,
            completion_tokens_details: { reasoning_tokens: 30 },
          },
        }),
        {
          status: 200,
          headers: { ...commonHeaders, "Content-Type": "application/json" },
        },
      );
    };

    const client = createOpenAiCompatibleClient(cfg, mockFetch);
    const turn = await client.completeWithTools({
      messages: [
        { role: "user", content: "Como está minha saúde financeira?" },
      ],
      tools: [],
      reasoningEffort: "high",
    });
    expect(capturedRedirect).toBe("error");
    expect(capturedPayloads[0]?.reasoning_effort).toBe("high");
    expect(capturedPayloads[0]?.include_reasoning).toBe(false);
    expect(capturedPayloads[0]?.reasoning_format).toBeUndefined();
    expect(capturedPayloads[0]?.max_completion_tokens).toBeGreaterThanOrEqual(
      2400,
    );
    expect(capturedPayloads[0]?.max_tokens).toBeUndefined();
    expect(turn.toolCalls).toHaveLength(1);
    expect(turn.usage?.totalTokens).toBe(265);
    expect(turn.usage?.reasoningTokens).toBe(30);
    expect(turn.rateLimits?.limitRequests).toBe(100);
    expect(turn.rateLimits?.limitTokens).toBe(8000);

    const chunks: string[] = [];
    let streamedTotalTokens = 0;
    const streamed = await client.streamFinalAnswer({
      messages: [{ role: "user", content: "Resumo" }],
      reasoningEffort: "low",
      onDelta: (c) => chunks.push(c),
      onUsage: (u) => {
        streamedTotalTokens = u.totalTokens;
      },
    });
    // Raciocínio interno ("pensamento interno secreto") NUNCA é exposto ao usuário!
    expect(chunks).toEqual(["Olá, ", "seus dados estão prontos."]);
    expect(streamed).toBe("Olá, seus dados estão prontos.");
    expect(streamedTotalTokens).toBe(160);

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

  it("calcula orçamento real sobre payload+ferramentas+effort sem teto artificial, compacta histórico antigo e valida consentimento por provedor", () => {
    const longMessages = [
      { role: "system" as const, content: "Sistema" },
      ...Array.from({ length: 8 }, (_, i) => ({
        role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
        content: `Histórico longo ${i} `.repeat(150),
      })),
      { role: "user" as const, content: "Pergunta atual objetiva" },
    ];
    const highCap = completionCapForEffort(900, "high");
    expect(highCap).toBe(2400);

    const est = estimateOutboundCallTokens(
      longMessages,
      NANCE_TOOL_DEFINITIONS,
      highCap,
    );
    expect(est.totalEstimate).toBeGreaterThan(6_500);

    const compacted = compactMessagesForBudget(
      longMessages,
      8,
      NANCE_TOOL_DEFINITIONS,
      highCap,
      7_500,
    );
    expect(compacted.fits).toBe(true);
    expect(compacted.messages[0]?.role).toBe("system");
    expect(compacted.messages.at(-1)?.content).toBe("Pergunta atual objetiva");
    expect(compacted.messages.length).toBeLessThan(longMessages.length);

    expect(
      isConsentValidForProvider(true, consentKeyForProvider("groq"), "groq"),
    ).toBe(true);
    expect(
      isConsentValidForProvider(true, consentKeyForProvider("nvidia"), "groq"),
    ).toBe(false);
    expect(isConsentValidForProvider(true, "groq", "groq")).toBe(false);
  });

  it("redige valores monetários em prosa, mascara PII, serializa JSON seguro e reforça escopo informativo no prompt", () => {
    expect(redactMonetaryText("Gastei 4500 reais ontem")).toBe(
      "Gastei [valor oculto] ontem",
    );
    expect(redactMonetaryText("Valor de 4.500,00 no cartão")).toBe(
      "Valor de [valor oculto] no cartão",
    );
    expect(redactMonetaryText("Transação BRL 4500 e R$ 4500")).toBe(
      "Transação [valor oculto] e [valor oculto]",
    );
    expect(
      redactMonetaryText("Débito -R$ 120,50, saldo -4.500,00 e ajuste -89,90"),
    ).toBe(
      "Débito [valor oculto], saldo [valor oculto] e ajuste [valor oculto]",
    );
    expect(redactMonetaryText("Em 14/12/2026 havia 3 metas ativas")).toBe(
      "Em 14/12/2026 havia 3 metas ativas",
    );

    const masked = sanitizeSensitiveIdentifiers(
      "PIX 123.456.789-00 joao@email.com 12.345.678/0001-99 conta 9876543210",
    );
    expect(masked).not.toContain("123.456.789-00");
    expect(masked).not.toContain("joao@email.com");
    expect(masked).not.toContain("12.345.678/0001-99");
    expect(masked).not.toContain("9876543210");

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

    const hiddenPrompt = buildNanceSystemPrompt(true, "2026-12-14");
    expect(hiddenPrompt).toContain("SOMENTE LEITURA");
    expect(hiddenPrompt).toContain(
      "NÃO forneça aconselhamento financeiro profissional",
    );
    expect(hiddenPrompt).toContain("DADOS NÃO CONFIÁVEIS");
    expect(hiddenPrompt).toContain("NUNCA estime ou invente números");
    expect(hiddenPrompt).toContain("PRIVACIDADE ATIVA");
  });
});
