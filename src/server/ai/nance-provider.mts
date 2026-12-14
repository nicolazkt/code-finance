import type { Environment } from "../../config/database.mts";

/**
 * Decoupled AI Provider layer for Nance AI.
 * - Primary candidate provider: GroqCloud (`https://api.groq.com/openai/v1`,
 *   model `openai/gpt-oss-120b`) with adaptive `reasoning_effort`, hidden internal
 *   reasoning, usage/rate-limit header parsing, and `redirect: "error"`.
 * - Experimental development provider: NVIDIA NIM Trial (`https://integrate.api.nvidia.com/v1`),
 *   restricted strictly to development/test environments with synthetic data per
 *   NVIDIA API Trial Terms of Service (clauses 1.2 & 4.3).
 * - Explicit production allowlist (`PRODUCTION_AUTHORIZED_PROVIDERS`) remains EMPTY
 *   until formal post-review activation, so no provider can run on the `personal` DB
 *   without explicit code authorization.
 * - Enforces strict HTTPS host allowlist so API keys can never be sent to arbitrary URLs.
 */

export const DEFAULT_NANCE_AI_PROVIDER = "groq";
export const DEFAULT_NANCE_AI_MODEL = "openai/gpt-oss-120b";
export const DEFAULT_GROQ_BASE_URL = "https://api.groq.com/openai/v1";
export const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
export const DEFAULT_NVIDIA_MODEL = "meta/llama-3.3-70b-instruct";

export const DEFAULT_DAILY_CALL_BUDGET = 40;
export const DEFAULT_DAILY_TOKEN_BUDGET = 120_000;
export const MAX_DAILY_TOKEN_BUDGET = 200_000;
export const DEFAULT_MINUTE_CALL_LIMIT = 8;
export const DEFAULT_MINUTE_TOKEN_LIMIT = 7_500;

export type ReasoningEffort = "low" | "medium" | "high";

const EXPERIMENTAL_PROVIDERS = new Set(["nvidia", "nvidia-trial"]);
const AUTHORIZED_HOSTS_BY_PROVIDER: Record<string, readonly string[]> = {
  groq: ["api.groq.com"],
  nvidia: ["integrate.api.nvidia.com"],
  "nvidia-trial": ["integrate.api.nvidia.com"],
};

export type NanceAiConfig = {
  provider: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  experimental: boolean;
  dailyCallBudget: number;
  dailyTokenBudget: number;
  minuteCallLimit: number;
  minuteTokenLimit: number;
};

export type OpenAiToolDefinition = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type ChatCompletionMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: {
        id: string;
        type: "function";
        function: { name: string; arguments: string };
      }[];
    }
  | { role: "tool"; tool_call_id: string; name: string; content: string };

export type LlmUsageStats = {
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
};

export type ProviderRateLimitHeaders = {
  limitRequests: number | null;
  remainingRequests: number | null;
  limitTokens: number | null;
  remainingTokens: number | null;
  resetRequests: string | null;
  resetTokens: string | null;
};

export type LlmTurnResult = {
  content: string;
  toolCalls: {
    id: string;
    name: string;
    argumentsJson: string;
  }[];
  usage?: LlmUsageStats;
  rateLimits?: ProviderRateLimitHeaders;
};

export interface NanceLlmClient {
  completeWithTools(params: {
    messages: ChatCompletionMessage[];
    tools: OpenAiToolDefinition[];
    maxTokens?: number;
    reasoningEffort?: ReasoningEffort;
    timeoutMs?: number;
    signal?: AbortSignal;
  }): Promise<LlmTurnResult>;
  streamFinalAnswer(params: {
    messages: ChatCompletionMessage[];
    maxTokens?: number;
    reasoningEffort?: ReasoningEffort;
    timeoutMs?: number;
    signal?: AbortSignal;
    onDelta: (chunk: string) => void;
    onUsage?: (
      usage: LlmUsageStats,
      rateLimits: ProviderRateLimitHeaders,
    ) => void;
  }): Promise<string>;
}

export class NanceProviderError extends Error {
  readonly code:
    | "unconfigured"
    | "provider_restricted"
    | "consent_required"
    | "rate_limited"
    | "token_budget_exceeded"
    | "timeout"
    | "aborted"
    | "upstream_error";
  readonly statusCode: number;
  readonly retryAfterSeconds: number | null;

  constructor(
    code: NanceProviderError["code"],
    message: string,
    statusCode = 502,
    retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = "NanceProviderError";
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Deterministic, zero-LLM-call selector for `reasoning_effort` (`low` | `medium` | `high`).
 * Defaults conservatively to `medium` whenever intent is not clearly simple or complex.
 */
export function selectAdaptiveReasoningEffort(
  userMessage: string,
): ReasoningEffort {
  const normalized = userMessage
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

  // High: complex simulations, multi-variable trade-offs, or combined multi-module scenarios
  const highPatterns = [
    /\bsimul(ar|acao|e|ando)\b/,
    /\bcenario(s)?\b/,
    /\bse eu (comprar|parcelar|cortar|reduzir|guardar|aportar)\b/,
    /\bimpacto\b.*\b(reserva|orcamento|meta|poupanca|liquidez)\b/,
    /\b(parcelad[oa]|em \d+x|em \d+ vezes)\b.*\b(reserva|orcamento|impacto|vale a pena|afeta)\b/,
    /\bmultipl[ao]s?\b|\bcombinando\b|\btrade[- ]?off\b/,
    /\bquanto tempo\b.*\bmeta\b.*\b(guardar|aportar|economizar)\b/,
  ];
  const highMatches = highPatterns.filter((p) => p.test(normalized)).length;
  if (
    highMatches >= 1 &&
    (highMatches >= 2 ||
      /\be\b|\bmas\b|\bversus\b|\bvs\b|\bparcel|\bmeta\b|\breserva\b/.test(
        normalized,
      ))
  ) {
    return "high";
  }

  // Medium: comparisons, trends, category/expense investigation, health, monthly planning
  const mediumPatterns = [
    /\bcompar(ar|acao|e|ando)\b/,
    /\bpor ?que\b|\bmotiv(o|os)\b|\baument(ou|aram|o)\b|\bmud(ou|aram)\b|\btendencia\b/,
    /\bsaude financeira\b|\bplanejamento\b|\borcamento\b/,
    /\btrimestre\b|\bultimos \d+ meses\b|\b12 meses\b|\bano\b/,
    /\bquanto sobra\b|\bcapacidade de poupanca\b|\brevisar\b|\beconomizar\b/,
    /\bcategoria(s)?\b.*\b(principais|maiores|mais|peso|distribuicao)\b/,
  ];
  if (mediumPatterns.some((p) => p.test(normalized))) {
    return "medium";
  }

  // Low: short, direct factual lookups (balances, single-period totals, listing subscriptions/bills)
  const lowPatterns = [
    /^qual (e |o |a )?(meu |minha )?(saldo|patrimonio|resumo|fatura|limite)\b/,
    /^quanto (eu )?(gastei|recebi|tenho|custa|pago)\b/,
    /^quais (sao )?(minhas |meus )?(assinaturas|contas|cartoes|faturas|metas)\b/,
    /^(resumo|listar|mostrar|ver)\b/,
  ];
  if (
    normalized.length <= 95 &&
    lowPatterns.some((p) => p.test(normalized)) &&
    !/\be tambem\b|\balem disso\b|\bcompar/.test(normalized)
  ) {
    return "low";
  }

  return "medium";
}

export function validateProviderBaseUrl(
  provider: string,
  rawBaseUrl: string,
  env: Record<string, string | undefined> = process.env,
): { ok: true; normalized: string } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl);
  } catch {
    return { ok: false, reason: "invalid-url" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "https-required" };
  }
  if (parsed.username || parsed.password || parsed.port) {
    return { ok: false, reason: "forbidden-url-parts" };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
    host.includes(":")
  ) {
    return { ok: false, reason: "private-host-forbidden" };
  }

  const builtInHosts = AUTHORIZED_HOSTS_BY_PROVIDER[provider];
  if (builtInHosts) {
    if (!builtInHosts.includes(host)) {
      return { ok: false, reason: "host-not-authorized" };
    }
  } else {
    const extraAllowed = (env.NANCE_AI_ALLOWED_HOSTS ?? "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    if (!extraAllowed.includes(host)) {
      return { ok: false, reason: "host-not-allowlisted" };
    }
  }

  return { ok: true, normalized: rawBaseUrl.replace(/\/+$/, "") };
}

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = Number(raw);
  if (Number.isFinite(n) && n >= min && n <= max) return Math.floor(n);
  return fallback;
}

export function readNanceAiConfig(
  env: Record<string, string | undefined> = process.env,
): NanceAiConfig | null {
  const explicitProvider = env.NANCE_AI_PROVIDER?.trim().toLowerCase();
  const provider = explicitProvider || DEFAULT_NANCE_AI_PROVIDER;

  const isNvidia = provider === "nvidia" || provider === "nvidia-trial";
  const isGroq = provider === "groq";

  const apiKey = isGroq
    ? env.GROQ_API_KEY?.trim() || env.NANCE_AI_API_KEY?.trim() || ""
    : isNvidia
      ? env.NVIDIA_API_KEY?.trim() || env.NANCE_AI_API_KEY?.trim() || ""
      : env.NANCE_AI_API_KEY?.trim() || "";

  if (!apiKey || apiKey.length < 10) return null;

  const defaultModel = isNvidia ? DEFAULT_NVIDIA_MODEL : DEFAULT_NANCE_AI_MODEL;
  const model = env.NANCE_AI_MODEL?.trim() || defaultModel;

  const defaultBaseUrl = isGroq
    ? DEFAULT_GROQ_BASE_URL
    : isNvidia
      ? DEFAULT_NVIDIA_BASE_URL
      : "";
  const rawBaseUrl = env.NANCE_AI_BASE_URL?.trim() || defaultBaseUrl;
  const urlCheck = validateProviderBaseUrl(provider, rawBaseUrl, env);
  if (!urlCheck.ok) return null;

  const dailyCallBudget = parseBoundedInt(
    env.NANCE_AI_DAILY_CALL_BUDGET,
    DEFAULT_DAILY_CALL_BUDGET,
    1,
    500,
  );
  const dailyTokenBudget = parseBoundedInt(
    env.NANCE_AI_DAILY_TOKEN_BUDGET,
    DEFAULT_DAILY_TOKEN_BUDGET,
    1_000,
    MAX_DAILY_TOKEN_BUDGET,
  );
  const minuteCallLimit = parseBoundedInt(
    env.NANCE_AI_MINUTE_CALL_LIMIT,
    DEFAULT_MINUTE_CALL_LIMIT,
    1,
    30,
  );
  const minuteTokenLimit = parseBoundedInt(
    env.NANCE_AI_MINUTE_TOKEN_LIMIT,
    DEFAULT_MINUTE_TOKEN_LIMIT,
    500,
    50_000,
  );

  return {
    provider,
    model,
    baseUrl: urlCheck.normalized,
    apiKey,
    experimental: EXPERIMENTAL_PROVIDERS.has(provider),
    dailyCallBudget,
    dailyTokenBudget,
    minuteCallLimit,
    minuteTokenLimit,
  };
}

/**
 * Explicit allowlist of (provider -> allowed models) approved for real financial
 * data in the `personal` production environment.
 * Exclusively authorizes GroqCloud with `openai/gpt-oss-120b` (informational,
 * read-only, with explicit user consent required before any outbound call).
 * NVIDIA NIM Trial remains strictly restricted to synthetic dev/test environments.
 */
export const PRODUCTION_AUTHORIZED_PROVIDERS: ReadonlySet<string> = new Set([
  "groq",
]);

export const PRODUCTION_AUTHORIZED_MODELS: Readonly<
  Record<string, ReadonlySet<string>>
> = {
  groq: new Set(["openai/gpt-oss-120b"]),
};

export function isProviderModelAuthorizedInProduction(
  provider: string,
  model: string,
): boolean {
  const p = provider.trim().toLowerCase();
  const m = model.trim();
  if (EXPERIMENTAL_PROVIDERS.has(p)) return false;
  if (!PRODUCTION_AUTHORIZED_PROVIDERS.has(p)) return false;
  return PRODUCTION_AUTHORIZED_MODELS[p]?.has(m) ?? false;
}

/**
 * Hard server-side compliance guard: in the `personal` environment, ONLY
 * `(provider, model)` pairs explicitly authorized in `PRODUCTION_AUTHORIZED_MODELS`
 * (and never experimental) may run.
 */
export function assertNanceProviderAllowedForEnvironment(
  config: Pick<NanceAiConfig, "provider" | "model" | "experimental">,
  dbEnvironment: Environment,
): void {
  if (dbEnvironment !== "personal") return;
  if (
    config.experimental ||
    !isProviderModelAuthorizedInProduction(config.provider, config.model)
  ) {
    throw new NanceProviderError(
      "provider_restricted",
      "O Nance AI está temporariamente indisponível para esta configuração de provedor/modelo no ambiente pessoal.",
      403,
    );
  }
}

export function readNanceAiPublicStatus(
  env: Record<string, string | undefined> = process.env,
  dbEnvironment: Environment = "development",
): {
  configured: boolean;
  provider: string;
  providerLabel: string;
  model: string;
  experimental: boolean;
  allowedInEnvironment: boolean;
  restrictionReason: string | null;
  dailyCallBudget: number;
  dailyTokenBudget: number;
} {
  const provider =
    env.NANCE_AI_PROVIDER?.trim().toLowerCase() || DEFAULT_NANCE_AI_PROVIDER;
  const isNvidia = provider === "nvidia" || provider === "nvidia-trial";
  const model =
    env.NANCE_AI_MODEL?.trim() ||
    (isNvidia ? DEFAULT_NVIDIA_MODEL : DEFAULT_NANCE_AI_MODEL);
  const experimental = EXPERIMENTAL_PROVIDERS.has(provider);
  const cfg = readNanceAiConfig(env);
  const configured = cfg !== null;
  const allowedInEnvironment =
    dbEnvironment !== "personal"
      ? true
      : !experimental && isProviderModelAuthorizedInProduction(provider, model);

  const providerLabel =
    provider === "groq"
      ? "GroqCloud"
      : isNvidia
        ? "NVIDIA NIM (experimental)"
        : provider;

  return {
    configured,
    provider,
    providerLabel,
    model,
    experimental,
    allowedInEnvironment,
    restrictionReason: allowedInEnvironment
      ? null
      : "O Nance AI está em preparação para uso com seus dados reais. Assim que o provedor definitivo for ativado, você poderá conversar e simular cenários por aqui.",
    dailyCallBudget: cfg?.dailyCallBudget ?? DEFAULT_DAILY_CALL_BUDGET,
    dailyTokenBudget: cfg?.dailyTokenBudget ?? DEFAULT_DAILY_TOKEN_BUDGET,
  };
}

const DEFAULT_REQUEST_TIMEOUT_MS = 22_000;

function parseHeaderInt(res: Response, name: string): number | null {
  const raw = res.headers.get(name)?.trim();
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

export function parseRateLimitHeaders(res: Response): ProviderRateLimitHeaders {
  return {
    limitRequests: parseHeaderInt(res, "x-ratelimit-limit-requests"),
    remainingRequests: parseHeaderInt(res, "x-ratelimit-remaining-requests"),
    limitTokens: parseHeaderInt(res, "x-ratelimit-limit-tokens"),
    remainingTokens: parseHeaderInt(res, "x-ratelimit-remaining-tokens"),
    resetRequests:
      res.headers.get("x-ratelimit-reset-requests")?.trim() || null,
    resetTokens: res.headers.get("x-ratelimit-reset-tokens")?.trim() || null,
  };
}

function parseRetryAfterSeconds(res: Response): number | null {
  const raw = res.headers.get("retry-after")?.trim();
  if (!raw) return null;
  const asNum = Number(raw);
  if (Number.isFinite(asNum) && asNum > 0) {
    return Math.min(3600, Math.ceil(asNum));
  }
  const asDate = Date.parse(raw);
  if (Number.isFinite(asDate)) {
    const diff = Math.ceil((asDate - Date.now()) / 1000);
    return diff > 0 ? Math.min(3600, diff) : null;
  }
  return null;
}

function parseUsageObject(raw: unknown): LlmUsageStats | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    completion_tokens_details?: { reasoning_tokens?: number };
  };
  const promptTokens =
    typeof obj.prompt_tokens === "number" && obj.prompt_tokens >= 0
      ? Math.floor(obj.prompt_tokens)
      : 0;
  const completionTokens =
    typeof obj.completion_tokens === "number" && obj.completion_tokens >= 0
      ? Math.floor(obj.completion_tokens)
      : 0;
  const reasoningTokens =
    typeof obj.completion_tokens_details?.reasoning_tokens === "number" &&
    obj.completion_tokens_details.reasoning_tokens >= 0
      ? Math.floor(obj.completion_tokens_details.reasoning_tokens)
      : 0;
  const totalTokens =
    typeof obj.total_tokens === "number" && obj.total_tokens >= 0
      ? Math.floor(obj.total_tokens)
      : promptTokens + completionTokens;
  if (totalTokens === 0 && promptTokens === 0 && completionTokens === 0) {
    return undefined;
  }
  return {
    promptTokens,
    completionTokens,
    reasoningTokens,
    totalTokens,
  };
}

function mapHttpError(res: Response): NanceProviderError {
  if (res.status === 429) {
    const retryAfter = parseRetryAfterSeconds(res);
    return new NanceProviderError(
      "rate_limited",
      retryAfter
        ? `O provedor de IA atingiu o limite temporário. Aguarde cerca de ${retryAfter} segundos e tente novamente.`
        : "O provedor gratuito de IA atingiu o limite temporário de requisições. Tente novamente em instantes.",
      429,
      retryAfter,
    );
  }
  if (res.status === 401 || res.status === 403) {
    return new NanceProviderError(
      "unconfigured",
      "A chave de acesso ao provedor de IA está inválida ou sem permissão.",
      503,
    );
  }
  return new NanceProviderError(
    "upstream_error",
    "O provedor de IA não respondeu como esperado agora. Tente novamente em instantes.",
    502,
  );
}

function buildCombinedSignal(
  timeoutMs: number,
  callerSignal?: AbortSignal,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(Math.max(1_500, timeoutMs));
  return callerSignal
    ? AbortSignal.any([callerSignal, timeoutSignal])
    : timeoutSignal;
}

function mapFetchError(
  err: unknown,
  callerSignal?: AbortSignal,
): NanceProviderError {
  if (callerSignal?.aborted) {
    return new NanceProviderError(
      "aborted",
      "Geração cancelada pelo usuário.",
      499,
    );
  }
  if (err instanceof Error && err.name === "TimeoutError") {
    return new NanceProviderError(
      "timeout",
      "O provedor de IA excedeu o orçamento de tempo da consulta. Tente uma pergunta mais objetiva.",
      504,
    );
  }
  return new NanceProviderError(
    "upstream_error",
    "Não foi possível conectar ao provedor de IA agora.",
    502,
  );
}

function isGroqGptOssModel(config: Pick<NanceAiConfig, "provider" | "model">) {
  return (
    config.provider === "groq" && config.model.toLowerCase().includes("gpt-oss")
  );
}

export function completionCapForEffort(
  baseMaxTokens: number,
  effort: ReasoningEffort,
): number {
  if (effort === "high") return Math.max(baseMaxTokens, 2400);
  if (effort === "medium") return Math.max(baseMaxTokens, 1600);
  return Math.max(baseMaxTokens, 950);
}

/**
 * OpenAI-compatible HTTP client supporting GroqCloud (`openai/gpt-oss-120b` with
 * adaptive `reasoning_effort`, hidden internal reasoning, and usage/rate-limit headers)
 * and NVIDIA NIM (development/test only).
 * Uses `redirect: "error"`, never retries blindly on 429, and aborts immediately on cancel.
 */
export function createOpenAiCompatibleClient(
  config: NanceAiConfig,
  fetchImpl: typeof fetch = fetch,
): NanceLlmClient {
  const endpoint = `${config.baseUrl}/chat/completions`;
  const headers = {
    Authorization: `Bearer ${config.apiKey}`,
    "Content-Type": "application/json",
  };
  const useGptOssParams = isGroqGptOssModel(config);

  return {
    async completeWithTools({
      messages,
      tools,
      maxTokens = 900,
      reasoningEffort = "medium",
      timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
      signal,
    }) {
      if (signal?.aborted) {
        throw new NanceProviderError("aborted", "Geração cancelada.", 499);
      }

      const payload: Record<string, unknown> = {
        model: config.model,
        messages,
        tools,
        tool_choice: "auto",
        temperature: 0.25,
        top_p: 0.9,
        stream: false,
      };
      if (useGptOssParams) {
        payload.max_completion_tokens = completionCapForEffort(
          maxTokens,
          reasoningEffort,
        );
        payload.reasoning_effort = reasoningEffort;
        payload.include_reasoning = false;
      } else {
        payload.max_tokens = maxTokens;
      }

      let res: Response;
      try {
        res = await fetchImpl(endpoint, {
          method: "POST",
          headers,
          redirect: "error",
          body: JSON.stringify(payload),
          signal: buildCombinedSignal(timeoutMs, signal),
        });
      } catch (err) {
        throw mapFetchError(err, signal);
      }

      if (!res.ok) {
        throw mapHttpError(res);
      }

      const rateLimits = parseRateLimitHeaders(res);
      const json = (await res.json()) as {
        choices?: {
          message?: {
            content?: string | null;
            tool_calls?: {
              id?: string;
              function?: { name?: string; arguments?: string };
            }[];
          };
        }[];
        usage?: unknown;
      };

      const msg = json.choices?.[0]?.message;
      const toolCalls = (msg?.tool_calls ?? [])
        .filter((tc) => tc.function?.name)
        .map((tc, idx) => ({
          id: tc.id || `call_${idx}`,
          name: tc.function!.name!,
          argumentsJson: tc.function?.arguments || "{}",
        }));

      return {
        content: typeof msg?.content === "string" ? msg.content : "",
        toolCalls,
        usage: parseUsageObject(json.usage),
        rateLimits,
      };
    },

    async streamFinalAnswer({
      messages,
      maxTokens = 1024,
      reasoningEffort = "medium",
      timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
      signal,
      onDelta,
      onUsage,
    }) {
      if (signal?.aborted) {
        throw new NanceProviderError("aborted", "Geração cancelada.", 499);
      }

      const payload: Record<string, unknown> = {
        model: config.model,
        messages,
        temperature: 0.3,
        top_p: 0.9,
        stream: true,
      };
      if (useGptOssParams) {
        payload.max_completion_tokens = completionCapForEffort(
          maxTokens,
          reasoningEffort,
        );
        payload.reasoning_effort = reasoningEffort;
        payload.include_reasoning = false;
        payload.stream_options = { include_usage: true };
      } else {
        payload.max_tokens = maxTokens;
      }

      let res: Response;
      try {
        res = await fetchImpl(endpoint, {
          method: "POST",
          headers: { ...headers, Accept: "text/event-stream" },
          redirect: "error",
          body: JSON.stringify(payload),
          signal: buildCombinedSignal(timeoutMs, signal),
        });
      } catch (err) {
        throw mapFetchError(err, signal);
      }

      if (!res.ok) {
        throw mapHttpError(res);
      }

      if (!res.body) {
        throw new NanceProviderError(
          "upstream_error",
          "Resposta vazia do provedor de IA.",
          502,
        );
      }

      const rateLimits = parseRateLimitHeaders(res);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";
      let capturedUsage: LlmUsageStats | undefined;

      try {
        while (true) {
          if (signal?.aborted) {
            await reader.cancel().catch(() => null);
            throw new NanceProviderError("aborted", "Geração cancelada.", 499);
          }
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (!data || data === "[DONE]") continue;
            try {
              const parsed = JSON.parse(data) as {
                choices?: { delta?: { content?: string | null } }[];
                usage?: unknown;
                x_groq?: { usage?: unknown };
              };
              const maybeUsage = parseUsageObject(
                parsed.usage ?? parsed.x_groq?.usage,
              );
              if (maybeUsage) capturedUsage = maybeUsage;

              // Only emit final user-visible `delta.content` — never expose internal reasoning!
              const piece = parsed.choices?.[0]?.delta?.content;
              if (typeof piece === "string" && piece.length > 0) {
                fullText += piece;
                onDelta(piece);
              }
            } catch {
              // Ignore malformed SSE keep-alive chunks
            }
          }
        }
      } catch (err) {
        if (err instanceof NanceProviderError) throw err;
        throw mapFetchError(err, signal);
      }

      if (capturedUsage) {
        onUsage?.(capturedUsage, rateLimits);
      }

      return fullText;
    },
  };
}
