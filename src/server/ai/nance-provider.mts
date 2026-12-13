/**
 * Decoupled AI Provider layer for Nance AI.
 * - Default provider: NVIDIA NIM (`https://integrate.api.nvidia.com/v1`), OpenAI-compatible.
 * - Default free model: `meta/llama-3.3-70b-instruct` (native tool calling + streaming + strong pt-BR).
 * - Fully configurable via env vars (`NANCE_AI_PROVIDER`, `NANCE_AI_MODEL`, `NANCE_AI_BASE_URL`, `NVIDIA_API_KEY`).
 * - Never logs or exposes API keys to the browser or error payloads.
 */

export const DEFAULT_NANCE_AI_PROVIDER = "nvidia";
export const DEFAULT_NANCE_AI_MODEL = "meta/llama-3.3-70b-instruct";
export const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";

export type NanceAiConfig = {
  provider: string;
  model: string;
  baseUrl: string;
  apiKey: string;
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
  }): Promise<LlmTurnResult>;
  streamFinalAnswer(params: {
    messages: ChatCompletionMessage[];
    maxTokens?: number;
    onDelta: (chunk: string) => void;
  }): Promise<string>;
}

export class NanceProviderError extends Error {
  readonly code: "unconfigured" | "rate_limited" | "timeout" | "upstream_error";
  readonly statusCode: number;

  constructor(
    code: NanceProviderError["code"],
    message: string,
    statusCode = 502,
  ) {
    super(message);
    this.name = "NanceProviderError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function readNanceAiConfig(
  env: Record<string, string | undefined> = process.env,
): NanceAiConfig | null {
  const provider =
    env.NANCE_AI_PROVIDER?.trim().toLowerCase() || DEFAULT_NANCE_AI_PROVIDER;
  const model = env.NANCE_AI_MODEL?.trim() || DEFAULT_NANCE_AI_MODEL;
  const baseUrl = (
    env.NANCE_AI_BASE_URL?.trim() || DEFAULT_NVIDIA_BASE_URL
  ).replace(/\/+$/, "");
  const apiKey =
    env.NVIDIA_API_KEY?.trim() || env.NANCE_AI_API_KEY?.trim() || "";

  if (!apiKey || apiKey.length < 12) return null;
  if (!baseUrl.startsWith("https://")) return null;
  if (!model) return null;

  return { provider, model, baseUrl, apiKey };
}

export function readNanceAiPublicStatus(
  env: Record<string, string | undefined> = process.env,
): {
  configured: boolean;
  provider: string;
  model: string;
} {
  const provider =
    env.NANCE_AI_PROVIDER?.trim().toLowerCase() || DEFAULT_NANCE_AI_PROVIDER;
  const model = env.NANCE_AI_MODEL?.trim() || DEFAULT_NANCE_AI_MODEL;
  return {
    configured: readNanceAiConfig(env) !== null,
    provider,
    model,
  };
}

const REQUEST_TIMEOUT_MS = 25_000;

function mapHttpError(status: number): NanceProviderError {
  if (status === 429) {
    return new NanceProviderError(
      "rate_limited",
      "O provedor gratuito de IA atingiu o limite temporário de requisições. Tente novamente em instantes.",
      429,
    );
  }
  if (status === 401 || status === 403) {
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

/**
 * OpenAI-compatible HTTP client targeting NVIDIA NIM (`integrate.api.nvidia.com/v1`)
 * or any compatible endpoint configured via `NANCE_AI_BASE_URL`.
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
    async completeWithTools({ messages, tools, maxTokens = 900 }) {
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
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (err) {
        if (err instanceof Error && err.name === "TimeoutError") {
          throw new NanceProviderError(
            "timeout",
            "O provedor de IA demorou mais do que o esperado. Tente uma pergunta mais objetiva.",
            504,
          );
        }
        throw new NanceProviderError(
          "upstream_error",
          "Não foi possível conectar ao provedor de IA agora.",
          502,
        );
      }

      if (!res.ok) {
        throw mapHttpError(res.status);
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

    async streamFinalAnswer({ messages, maxTokens = 1024, onDelta }) {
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
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (err) {
        if (err instanceof Error && err.name === "TimeoutError") {
          throw new NanceProviderError(
            "timeout",
            "A resposta demorou mais do que o esperado. Tente novamente.",
            504,
          );
        }
        throw new NanceProviderError(
          "upstream_error",
          "Não foi possível conectar ao provedor de IA agora.",
          502,
        );
      }

      if (!res.ok) {
        throw mapHttpError(res.status);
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

      while (true) {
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

      return fullText;
    },
  };
}
