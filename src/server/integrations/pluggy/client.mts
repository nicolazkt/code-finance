import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";

import {
  accountSchema,
  authResponse,
  billSchema,
  investmentSchema,
  investmentTransactionSchema,
  itemSchema,
  resourceSchema,
  transactionSchema,
} from "./schemas.mts";
import {
  describeSchemaIssues,
  type ValidationIssue,
} from "./validation-error.mts";

type Operation =
  | "auth"
  | "items"
  | "resources"
  | "accounts"
  | "transactions"
  | "bills"
  | "investments"
  | "investment-transactions";
type ErrorKind =
  | "authentication"
  | "http"
  | "rate-limit"
  | "network"
  | "deadline"
  | "timeout"
  | "invalid-response";

export type ResponseValidation = {
  operation: Operation;
  stage: "schema" | "json" | "pagination";
  issues: ValidationIssue[];
};

function invalidResponse(
  operation: Operation,
  stage: ResponseValidation["stage"],
  ...issues: ValidationIssue[]
) {
  return new PluggyError("invalid-response", undefined, {
    operation,
    stage,
    issues,
  });
}

export class PluggyError extends Error {
  readonly kind: ErrorKind;
  readonly status?: number;
  readonly validation?: ResponseValidation;

  constructor(
    kind: ErrorKind,
    status?: number,
    validation?: ResponseValidation,
  ) {
    super(`Pluggy: ${kind}${status === undefined ? "" : ` (HTTP ${status})`}`);
    this.name = "PluggyError";
    this.kind = kind;
    this.status = status;
    this.validation = validation;
  }
}

type LogEvent = {
  operation: Operation;
  kind: ErrorKind;
  status?: number;
  attempt: number;
  retrying: boolean;
  validation?: ResponseValidation;
};

type Options = {
  fetcher?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  signal?: AbortSignal;
  log?: (event: LogEvent) => void;
};

export type DateRange = { from: string; to: string };
export type Sample<T> = { records: T[]; complete: boolean };
type Query = Record<string, string>;
type Token = { value: string; expiresAt: number };

const apiOrigin = "https://api.pluggy.ai";
const keyLifetimeMs = 2 * 60 * 60 * 1000 - 30_000;
const maxRetries = 2;
const transientStatuses = new Set([408, 500, 502, 503, 504]);

function rateLimitDelay(headers: Headers) {
  const reset = headers.get("RateLimit-Reset");
  if (reset && /^\d+$/.test(reset)) return Number(reset) * 1000;

  const retry = headers.get("Retry-After");
  if (retry && /^\d+$/.test(retry)) return Number(retry) * 1000;
  const retryTime = retry?.endsWith("GMT") ? Date.parse(retry) : NaN;
  return Number.isFinite(retryTime)
    ? Math.max(0, retryTime - Date.now())
    : 60_000;
}

function itemPath(segment: string) {
  if (!z.guid().safeParse(segment).success)
    throw new PluggyError("invalid-response");
  return encodeURIComponent(segment);
}

export class PluggyClient {
  readonly #credentials: { clientId: string; clientSecret: string };
  readonly #fetch: typeof fetch;
  readonly #timeout: number;
  readonly #now: () => number;
  readonly #sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  readonly #signal?: AbortSignal;
  readonly #log?: (event: LogEvent) => void;
  #sharedKey: { token?: Token } = {};
  #pendingToken?: Promise<Token>;

  constructor(
    credentials: { clientId: string; clientSecret: string },
    options: Options = {},
  ) {
    this.#credentials = {
      clientId: credentials.clientId,
      clientSecret: credentials.clientSecret,
    };
    this.#fetch = options.fetcher ?? globalThis.fetch;
    this.#timeout = options.timeoutMs ?? 8000;
    this.#now = options.now ?? (() => performance.now());
    this.#sleep =
      options.sleep ?? ((ms, signal) => delay(ms, undefined, { signal }));
    this.#signal = options.signal;
    this.#log = options.log;
  }

  withSignal(signal: AbortSignal) {
    const scoped = new PluggyClient(this.#credentials, {
      fetcher: this.#fetch,
      timeoutMs: this.#timeout,
      now: this.#now,
      sleep: this.#sleep,
      log: this.#log,
      signal: this.#signal ? AbortSignal.any([signal, this.#signal]) : signal,
    });
    scoped.#sharedKey = this.#sharedKey;
    return scoped;
  }

  async authenticate(): Promise<void> {
    await this.#getKey();
  }

  getItem(id: string) {
    return this.#get("items", `/items/${itemPath(id)}`, {}, itemSchema);
  }

  getResources(id: string, maxPages?: number) {
    return this.#numbered(
      "resources",
      `/items/${itemPath(id)}/resources`,
      {},
      resourceSchema,
      maxPages,
    );
  }

  getAccounts(id: string, maxPages?: number, beforePage?: () => void) {
    return this.#numbered(
      "accounts",
      "/accounts",
      { itemId: id },
      accountSchema,
      maxPages,
      beforePage,
    );
  }

  getAccountsPage(id: string, page: string | null) {
    return this.#numberedPage(
      "accounts",
      "/accounts",
      { itemId: id },
      accountSchema,
      page,
    );
  }

  getBillsPage(id: string, page: string | null) {
    return this.#numberedPage(
      "bills",
      "/bills",
      { accountId: id },
      billSchema,
      page,
    );
  }

  getInvestmentsPage(id: string, cursor: string | null) {
    return this.#cursorPage(
      "investments",
      "/v2/investments",
      { itemId: id },
      investmentSchema,
      cursor,
    );
  }

  getTransactions(id: string, dates: DateRange, maxPages?: number) {
    return this.#cursor(
      "transactions",
      "/v2/transactions",
      {
        accountId: id,
        dateFrom: dates.from,
        dateTo: dates.to,
      },
      transactionSchema,
      maxPages,
    );
  }

  getBills(id: string, maxPages?: number, beforePage?: () => void) {
    return this.#numbered(
      "bills",
      "/bills",
      { accountId: id },
      billSchema,
      maxPages,
      beforePage,
    );
  }

  getInvestments(id: string, maxPages?: number, beforePage?: () => void) {
    return this.#cursor(
      "investments",
      "/v2/investments",
      { itemId: id },
      investmentSchema,
      maxPages,
      beforePage,
    );
  }

  getInvestmentTransactions(id: string, dates: DateRange, maxPages?: number) {
    return this.#cursor(
      "investment-transactions",
      `/v2/investments/${itemPath(id)}/transactions`,
      {
        dateFrom: dates.from,
        dateTo: dates.to,
      },
      investmentTransactionSchema,
      maxPages,
    );
  }

  getTransactionPage(id: string, dates: DateRange, cursor: string | null) {
    return this.#cursorPage(
      "transactions",
      "/v2/transactions",
      {
        accountId: id,
        dateFrom: dates.from,
        dateTo: dates.to,
      },
      transactionSchema,
      cursor,
    );
  }

  getInvestmentTransactionPage(
    id: string,
    dates: DateRange,
    cursor: string | null,
  ) {
    return this.#cursorPage(
      "investment-transactions",
      `/v2/investments/${itemPath(id)}/transactions`,
      {
        dateFrom: dates.from,
        dateTo: dates.to,
      },
      investmentTransactionSchema,
      cursor,
    );
  }

  async #getKey() {
    if (this.#sharedKey.token && this.#now() < this.#sharedKey.token.expiresAt)
      return this.#sharedKey.token;
    if (!this.#pendingToken) {
      this.#pendingToken = this.#createKey().finally(() => {
        this.#pendingToken = undefined;
      });
    }
    return this.#pendingToken;
  }

  async #createKey() {
    const now = this.#now();
    const response = await this.#request("auth", "/auth", {}, authResponse, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(this.#credentials),
    });
    return (this.#sharedKey.token = {
      value: response.apiKey,
      expiresAt: now + keyLifetimeMs,
    });
  }

  async #get<T>(
    operation: Operation,
    path: string,
    query: Query,
    schema: z.ZodType<T>,
  ) {
    const read = (token: Token) =>
      this.#request(operation, path, query, schema, {
        method: "GET",
        headers: { "X-API-KEY": token.value },
      });
    const token = await this.#getKey();
    try {
      return await read(token);
    } catch (error) {
      if (!(error instanceof PluggyError) || error.status !== 401) throw error;
      if (this.#sharedKey.token === token) this.#sharedKey.token = undefined;
      const replacement = await this.#getKey();
      try {
        return await read(replacement);
      } catch (retryError) {
        if (
          retryError instanceof PluggyError &&
          retryError.status === 401 &&
          this.#sharedKey.token === replacement
        ) {
          this.#sharedKey.token = undefined;
        }
        throw retryError;
      }
    }
  }

  async #request<T>(
    operation: Operation,
    path: string,
    query: Query,
    schema: z.ZodType<T>,
    init: RequestInit,
  ): Promise<T> {
    const url = new URL(path, apiOrigin);
    url.search = new URLSearchParams(query).toString();

    for (let attempt = 0; ; attempt++) {
      if (this.#signal?.aborted) throw new PluggyError("deadline");
      const timeout = AbortSignal.timeout(this.#timeout);
      const signal = this.#signal
        ? AbortSignal.any([this.#signal, timeout])
        : timeout;
      let retryDelay: number | undefined;
      let error: PluggyError;
      try {
        const response = await this.#fetch(url, {
          ...init,
          signal,
          redirect: "error",
          cache: "no-store",
        });
        if (response.ok) {
          let value: unknown;
          try {
            value = await response.json();
          } catch (cause) {
            if (!(cause instanceof SyntaxError)) throw cause;
            throw invalidResponse(operation, "json", {
              field: "$",
              expected: "JSON",
              received: "invalid-syntax",
              code: "malformed-json",
            });
          }
          if (this.#signal?.aborted) throw new PluggyError("deadline");
          const parsed = schema.safeParse(value);
          if (parsed.success) return parsed.data;
          throw invalidResponse(
            operation,
            "schema",
            ...describeSchemaIssues(schema, value, parsed.error.issues),
          );
        }
        void response.body?.cancel().catch(() => {});
        const { status } = response;
        if (status === 429) {
          error = new PluggyError("rate-limit", status);
          const wait = rateLimitDelay(response.headers);
          if (wait <= 60_000) retryDelay = wait;
        } else {
          error = new PluggyError(
            status === 401 || (operation === "auth" && status === 403)
              ? "authentication"
              : "http",
            status,
          );
          if (transientStatuses.has(status)) retryDelay = 250 * 2 ** attempt;
        }
      } catch (cause) {
        if (this.#signal?.aborted) error = new PluggyError("deadline");
        else if (cause instanceof PluggyError) error = cause;
        else if (signal.aborted) error = new PluggyError("timeout");
        else error = new PluggyError("network");
        if (error.kind === "timeout" || error.kind === "network")
          retryDelay = 250 * 2 ** attempt;
      }
      const retrying = retryDelay !== undefined && attempt < maxRetries;
      this.#log?.({
        operation,
        kind: error.kind,
        status: error.status,
        attempt: attempt + 1,
        retrying,
        validation: error.validation,
      });
      if (!retrying || retryDelay === undefined) throw error;
      try {
        await this.#sleep(retryDelay, this.#signal);
      } catch (cause) {
        if (this.#signal?.aborted) throw new PluggyError("deadline");
        throw cause;
      }
    }
  }

  async #numbered<T>(
    operation: Operation,
    path: string,
    query: Query,
    schema: z.ZodType<T>,
    maxPages = Infinity,
    beforePage?: () => void,
  ): Promise<Sample<T>> {
    const records: T[] = [];
    for (let page = 1; page <= maxPages; page++) {
      beforePage?.();
      const result = await this.#numberedPage(
        operation,
        path,
        query,
        schema,
        String(page),
      );
      records.push(...result.records);
      if (result.next === null) return { records, complete: true };
    }
    return { records, complete: false };
  }

  async #numberedPage<T>(
    operation: Operation,
    path: string,
    query: Query,
    schema: z.ZodType<T>,
    cursor: string | null,
  ): Promise<{ records: T[]; next: string | null }> {
    const page = Number(cursor ?? "1");
    if (!Number.isSafeInteger(page) || page < 1)
      throw new Error("invalid-cursor");
    const envelope = z.object({
      page: z.int().nonnegative(),
      totalPages: z.int().nonnegative(),
      results: z.array(schema),
    });
    const result = await this.#get(
      operation,
      path,
      { ...query, page: String(page), pageSize: "50" },
      envelope,
    );
    if (
      result.page !== page &&
      !(
        result.page === 0 &&
        result.totalPages === 0 &&
        result.results.length === 0
      )
    ) {
      throw invalidResponse(operation, "pagination", {
        field: "page",
        expected: "requested page number",
        received: "number",
        code: "unexpected-page",
      });
    }
    return {
      records: result.results,
      next: page >= result.totalPages ? null : String(page + 1),
    };
  }

  async #cursorPage<T>(
    operation: Operation,
    path: string,
    query: Query,
    schema: z.ZodType<T>,
    after: string | null,
  ): Promise<{ records: T[]; next: string | null }> {
    const envelope = z.object({
      results: z.array(schema),
      next: z.string().nullable(),
    });
    const result = await this.#get(
      operation,
      path,
      after ? { ...query, after } : query,
      envelope,
    );
    if (result.next === null) return { records: result.results, next: null };

    const next = result.next.startsWith("?")
      ? new URLSearchParams(result.next.slice(1)).get("after")
      : null;
    if (!next || next === after) {
      throw invalidResponse(operation, "pagination", {
        field: "next",
        expected: "query string with a new cursor",
        received: "string",
        code: next ? "repeated-cursor" : "invalid-cursor",
      });
    }
    return { records: result.results, next };
  }

  async #cursor<T>(
    operation: Operation,
    path: string,
    query: Query,
    schema: z.ZodType<T>,
    maxPages = Infinity,
    beforePage?: () => void,
  ): Promise<Sample<T>> {
    const records: T[] = [];
    const seen = new Set<string>();
    let after: string | null = null;
    for (let page = 1; page <= maxPages; page++) {
      beforePage?.();
      const result: { records: T[]; next: string | null } =
        await this.#cursorPage(operation, path, query, schema, after);
      records.push(...result.records);
      if (result.next === null) return { records, complete: true };
      if (seen.has(result.next)) {
        throw invalidResponse(operation, "pagination", {
          field: "next",
          expected: "query string with a new cursor",
          received: "string",
          code: "repeated-cursor",
        });
      }
      seen.add(result.next);
      after = result.next;
    }
    return { records, complete: false };
  }
}
