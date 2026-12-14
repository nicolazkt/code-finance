import type { Environment } from "../../config/database.mts";

/**
 * Decoupled AI Provider layer for Nance AI.
 * - Default experimental provider: NVIDIA NIM Trial (`https://integrate.api.nvidia.com/v1`),
 *   restricted strictly to development/test environments with synthetic data per
 *   NVIDIA API Trial Terms of Service (clauses 1.2 & 4.3 prohibit production use
 *   and real personal/financial information).
 * - Server-side guard blocks experimental/trial providers when `dbEnvironment === "personal"`.
 * - Enforces strict HTTPS host allowlist so API keys can never be sent to arbitrary URLs.
 * - Propagates `AbortSignal` and remaining global deadline to every outbound HTTP request.
 */

export const DEFAULT_NANCE_AI_PROVIDER = "nvidia";
export const DEFAULT_NANCE_AI_MODEL = "meta/llama-3.3-70b-instruct";
export const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
export const DEFAULT_DAILY_CALL_BUDGET = 40;

const EXPERIMENTAL_PROVIDERS = new Set(["nvidia", "nvidia-trial"]);
const AUTHORIZED_HOSTS_BY_PROVIDER: Record<string, readonly string[]> = {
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

export type LlmTurnResult = {
  content: string;
  toolCalls: {
    id: string;
    name: string;
    argumentsJson: string;
  }[];
};

export interface NanceLlmClient {
  completeWithTools(params: {
    messages: ChatCompletionMessage[];
    tools: OpenAiToolDefinition[];
    maxTokens?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
  }): Promise<LlmTurnResult>;
  streamFinalAnswer(params: {
    messages: ChatCompletionMessage[];
    maxTokens?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    onDelta: (chunk: string) => void;
  }): Promise<string>;
}

export class NanceProviderError extends Error {
  readonly code:
    | "unconfigured"
    | "provider_restricted"
    | "rate_limited"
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
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "credentials-forbidden" };
  }
  if (parsed.port && parsed.port !== "443") {
    return { ok: false, reason: "non-standard-port" };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
    host.includes(":")
  ) {
    return { ok: false, reason: "private-host-forbidden" };
  }

  const builtInHosts = AUTHORIZED_HOSTS_BY_PROVIDER[provider] ?? [];
  const extraHosts = (env.NANCE_AI_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const allowed = new Set([...builtInHosts, ...extraHosts]);
  if (!allowed.has(host)) {
    return { ok: false, reason: "unauthorized-provider-host" };
  }
  return { ok: true, normalized: parsed.toString().replace(/\/+$/, "") };
}

export function readNanceAiConfig(
  env: Record<string, string | undefined> = process.env,
): NanceAiConfig | null {
  const provider =
    env.NANCE_AI_PROVIDER?.trim().toLowerCase() || DEFAULT_NANCE_AI_PROVIDER;
  const model = env.NANCE_AI_MODEL?.trim() || DEFAULT_NANCE_AI_MODEL;
  const rawBaseUrl = env.NANCE_AI_BASE_URL?.trim() || DEFAULT_NVIDIA_BASE_URL;
  const apiKey =
    env.NVIDIA_API_KEY?.trim() || env.NANCE_AI_API_KEY?.trim() || "";

  if (!apiKey || apiKey.length < 12) return null;
  if (!model) return null;

  const urlCheck = validateProviderBaseUrl(provider, rawBaseUrl, env);
  if (!urlCheck.ok) return null;

  const rawBudget = Number(env.NANCE_AI_DAILY_CALL_BUDGET);
  const dailyCallBudget =
    Number.isFinite(rawBudget) && rawBudget >= 1 && rawBudget <= 500
      ? Math.floor(rawBudget)
      : DEFAULT_DAILY_CALL_BUDGET;

  return {
    provider,
    model,
    baseUrl: urlCheck.normalized,
    apiKey,
    experimental: EXPERIMENTAL_PROVIDERS.has(provider),
    dailyCallBudget,
  };
}

/**
 * Explicit allowlist of AI providers approved for real financial data in the
 * `personal` production environment. Kept empty until a compliant provider is
 * formally selected — never relies solely on the absence of an experimental flag.
 */
export const PRODUCTION_AUTHORIZED_PROVIDERS: ReadonlySet<string> = new Set();

/**
 * Hard server-side compliance guard: in the `personal` environment, ONLY
 * providers explicitly listed in `PRODUCTION_AUTHORIZED_PROVIDERS` (and not
 * marked experimental) may run. NVIDIA NIM Trial remains strictly for synthetic
 * development/test environments per NVIDIA API Trial Terms (clauses 1.2 & 4.3).
 */
export function assertNanceProviderAllowedForEnvironment(
  config: Pick<NanceAiConfig, "provider" | "experimental">,
  dbEnvironment: Environment,
): void {
  if (dbEnvironment !== "personal") return;
  if (
    config.experimental ||
    !PRODUCTION_AUTHORIZED_PROVIDERS.has(config.provider.trim().toLowerCase())
  ) {
    throw new NanceProviderError(
      "provider_restricted",
      "O Nance AI está temporariamente indisponível neste ambiente enquanto definimos o provedor definitivo para dados financeiros reais.",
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
  model: string;
  experimental: boolean;
  allowedInEnvironment: boolean;
  restrictionReason: string | null;
} {
  const provider =
    env.NANCE_AI_PROVIDER?.trim().toLowerCase() || DEFAULT_NANCE_AI_PROVIDER;
  const model = env.NANCE_AI_MODEL?.trim() || DEFAULT_NANCE_AI_MODEL;
  const experimental = EXPERIMENTAL_PROVIDERS.has(provider);
  const configured = readNanceAiConfig(env) !== null;
  const allowedInEnvironment =
    dbEnvironment !== "personal"
      ? true
      : !experimental && PRODUCTION_AUTHORIZED_PROVIDERS.has(provider);

  return {
    configured,
    provider,
    model,
    experimental,
    allowedInEnvironment,
    restrictionReason: allowedInEnvironment
      ? null
      : "O Nance AI está em preparação para uso com seus dados reais. Assim que o provedor definitivo for ativado, você poderá conversar e simular cenários por aqui.",
  };
}

const DEFAULT_REQUEST_TIMEOUT_MS = 20_000;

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

/**
 * OpenAI-compatible HTTP client targeting authorized endpoints (e.g. NVIDIA NIM
 * in development/test). Never retries blindly on 429 and aborts immediately on cancel.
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

  return {
    async completeWithTools({
      messages,
      tools,
      maxTokens = 900,
      timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
      signal,
    }) {
      if (signal?.aborted) {
        throw new NanceProviderError("aborted", "Geração cancelada.", 499);
      }
      let res: Response;
      try {
        res = await fetchImpl(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model: config.model,
            messages,
            tools,
            tool_choice: "auto",
            temperature: 0.25,
            top_p: 0.9,
            max_tokens: maxTokens,
            stream: false,
          }),
          signal: buildCombinedSignal(timeoutMs, signal),
        });
      } catch (err) {
        throw mapFetchError(err, signal);
      }

      if (!res.ok) {
        throw mapHttpError(res);
      }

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
      };
    },

    async streamFinalAnswer({
      messages,
      maxTokens = 1024,
      timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
      signal,
      onDelta,
    }) {
      if (signal?.aborted) {
        throw new NanceProviderError("aborted", "Geração cancelada.", 499);
      }
      let res: Response;
      try {
        res = await fetchImpl(endpoint, {
          method: "POST",
          headers: { ...headers, Accept: "text/event-stream" },
          body: JSON.stringify({
            model: config.model,
            messages,
            temperature: 0.3,
            top_p: 0.9,
            max_tokens: maxTokens,
            stream: true,
          }),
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

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";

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
              };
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

      return fullText;
    },
  };
}
