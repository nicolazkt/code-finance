import { describe, expect, it, vi } from "vitest";

import { parsePluggyEnv } from "@/config/pluggy-env.mts";
import { PluggyClient } from "@/server/integrations/pluggy/client.mts";

const id = "00000000-0000-4000-8000-000000000001";
const validEnv = {
  PLUGGY_CLIENT_ID: "fixture-client",
  PLUGGY_CLIENT_SECRET: "fixture-secret",
  PLUGGY_ITEM_IDS: id,
};
const credentials = {
  clientId: "fixture-client",
  clientSecret: "fixture-secret",
};
const item = { id, status: "UPDATED", lastUpdatedAt: null };
const auth = () => Response.json({ apiKey: "fixture-temporary-key" });
const url = (input: Parameters<typeof fetch>[0]) => new URL(String(input));

describe("configuração do Meu Pluggy", () => {
  it("mantém o diagnóstico opcional quando a configuração está ausente", () => {
    expect(parsePluggyEnv({})).toBeNull();
  });

  it("aceita IDs separados por vírgula, remove espaços e deduplica", () => {
    const second = "00000000-0000-4000-8000-000000000002";
    expect(
      parsePluggyEnv({
        ...validEnv,
        PLUGGY_ITEM_IDS: ` ${id}, ${second}, ${id}`,
      }),
    ).toEqual({ ...credentials, itemIds: [id, second] });
  });

  it.each([
    { PLUGGY_CLIENT_SECRET: " " },
    { PLUGGY_ITEM_IDS: id + ", " },
    { PLUGGY_ITEM_IDS: "CPF-teste-nunca-exibir" },
    {
      PLUGGY_ITEM_IDS: Array.from(
        { length: 6 },
        (_, i) => id.slice(0, -1) + (i + 1),
      ).join(","),
    },
  ])(
    "rejeita configuração incompleta ou inválida com erro seguro",
    (invalid) => {
      expect(() => parsePluggyEnv({ ...validEnv, ...invalid })).toThrow(
        /PLUGGY_/,
      );
      expect(() => parsePluggyEnv({ ...validEnv, ...invalid })).not.toThrow(
        /CPF-teste|fixture-secret/,
      );
    },
  );
});

describe("cliente Meu Pluggy", () => {
  it("autentica no servidor, compartilha a chave entre leituras concorrentes e a renova após o prazo", async () => {
    let now = 0;
    let keys = 0;
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      expect(url(input).origin).toBe("https://api.pluggy.ai");
      expect(init?.redirect).toBe("error");
      if (url(input).pathname === "/auth") {
        expect(init?.method).toBe("POST");
        expect(JSON.parse(String(init?.body))).toEqual(credentials);
        return Response.json({ apiKey: `fixture-key-${++keys}` });
      }
      expect(init?.method).toBe("GET");
      expect(new Headers(init?.headers).get("x-api-key")).toBe(
        `fixture-key-${keys}`,
      );
      return Response.json(item);
    });
    const client = new PluggyClient(credentials, { fetcher, now: () => now });
    await Promise.all([client.getItem(id), client.getItem(id)]);
    expect(keys).toBe(1);
    now += 60 * 60 * 1000;
    await client.getItem(id);
    expect(keys).toBe(1);
    now += 60 * 60 * 1000;
    await client.getItem(id);
    expect(keys).toBe(2);
  });

  it("renova a API Key uma vez após 401 em uma leitura", async () => {
    let reads = 0;
    let authCalls = 0;
    const client = new PluggyClient(credentials, {
      fetcher: async (input) => {
        if (url(input).pathname === "/auth") {
          authCalls++;
          return auth();
        }
        return ++reads === 1
          ? new Response(null, { status: 401 })
          : Response.json(item);
      },
    });
    await expect(client.getItem(id)).resolves.toEqual(item);
    expect([authCalls, reads]).toEqual([2, 2]);
  });

  it.each([401, 403])(
    "não repete indefinidamente uma resposta %s",
    async (status) => {
      let reads = 0;
      const client = new PluggyClient(credentials, {
        fetcher: async (input) => {
          if (url(input).pathname === "/auth") return auth();
          reads++;
          return new Response(null, { status });
        },
      });
      await expect(client.getItem(id)).rejects.toMatchObject({ status });
      expect(reads).toBe(status === 401 ? 2 : 1);
    },
  );

  it("sinaliza falha de autenticação sem expor o corpo da API", async () => {
    const client = new PluggyClient(credentials, {
      fetcher: async () =>
        Response.json({ message: "segredo retornado" }, { status: 401 }),
    });
    await expect(client.authenticate()).rejects.toMatchObject({
      kind: "authentication",
      status: 401,
    });
    await expect(client.authenticate()).rejects.not.toThrow(
      "segredo retornado",
    );
  });

  it("respeita RateLimit-Reset no 429 e repete uma falha transitória sem dados nos logs", async () => {
    const sleep = vi
      .fn<(ms: number) => Promise<void>>()
      .mockResolvedValue(undefined);
    const log = vi.fn();
    let reads = 0;
    const client = new PluggyClient(credentials, {
      sleep,
      log,
      fetcher: async (input) => {
        if (url(input).pathname === "/auth") return auth();
        reads++;
        if (reads === 1)
          return new Response("message fixture-secret", {
            status: 429,
            headers: { "RateLimit-Reset": "2", "Retry-After": "60" },
          });
        if (reads === 2) throw new Error("fixture-secret no transporte");
        return Response.json(item);
      },
    });
    await expect(client.getItem(id)).resolves.toEqual(item);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([2000, 500]);
    expect(log).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(
      /fixture-secret|00000000|https/,
    );
  });

  it("interrompe retentativas transitórias no limite", async () => {
    const sleep = vi.fn(async () => {});
    let reads = 0;
    const client = new PluggyClient(credentials, {
      sleep,
      fetcher: async (input) => {
        if (url(input).pathname === "/auth") return auth();
        reads++;
        return new Response(null, { status: 503 });
      },
    });
    await expect(client.getItem(id)).rejects.toMatchObject({
      kind: "http",
      status: 503,
    });
    expect(reads).toBe(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("não repete antes do limite quando a espera do servidor excede o orçamento", async () => {
    const sleep = vi.fn(async () => {});
    const client = new PluggyClient(credentials, {
      sleep,
      fetcher: async (input) =>
        url(input).pathname === "/auth"
          ? auth()
          : new Response(null, {
              status: 429,
              headers: { "Retry-After": "120" },
            }),
    });
    await expect(client.getItem(id)).rejects.toMatchObject({
      kind: "rate-limit",
      status: 429,
    });
    expect(sleep).not.toHaveBeenCalled();
  });

  it("cancela requisições lentas, inclusive a leitura do corpo", async () => {
    const fetcher: typeof fetch = async (input, init) => {
      if (url(input).pathname === "/auth") return auth();
      const signal = init?.signal;
      return new Response(
        new ReadableStream({
          start(controller) {
            signal?.addEventListener(
              "abort",
              () => controller.error(signal.reason),
              { once: true },
            );
          },
        }),
      );
    };
    const client = new PluggyClient(credentials, {
      fetcher,
      timeoutMs: 10,
      sleep: async () => {},
    });
    await expect(client.getItem(id)).rejects.toMatchObject({ kind: "timeout" });
  });

  it.each([
    () => Response.json({ id, status: 100 }),
    () => new Response("JSON malformado"),
  ])("rejeita respostas inválidas com erro seguro", async (invalidResponse) => {
    const client = new PluggyClient(credentials, {
      fetcher: async (input) =>
        url(input).pathname === "/auth" ? auth() : invalidResponse(),
    });
    await expect(client.getItem(id)).rejects.toMatchObject({
      kind: "invalid-response",
    });
  });

  it("percorre páginas numeradas e distingue amostra parcial", async () => {
    const client = new PluggyClient(credentials, {
      fetcher: async (input) => {
        const req = url(input);
        if (req.pathname === "/auth") return auth();
        expect(req.pathname).toBe("/accounts");
        expect(req.searchParams.get("itemId")).toBe(id);
        const page = Number(req.searchParams.get("page"));
        return Response.json({
          page,
          totalPages: 2,
          results: [{ id: String(page), type: "BANK" }],
        });
      },
    });
    await expect(client.getAccounts(id, 1)).resolves.toMatchObject({
      complete: false,
      records: [{ id: "1" }],
    });
    await expect(client.getAccounts(id)).resolves.toMatchObject({
      complete: true,
      records: [{ id: "1" }, { id: "2" }],
    });
  });

  it("segue cursor opaco e mantém filtros originais", async () => {
    const all: string[] = [];
    const client = new PluggyClient(credentials, {
      fetcher: async (input) => {
        const req = url(input);
        if (req.pathname === "/auth") return auth();
        all.push(req.search);
        expect(req.searchParams.get("accountId")).toBe(id);
        expect(req.searchParams.get("dateFrom")).toBe("2025-02-01");
        const after = req.searchParams.get("after");
        return Response.json({
          results: [],
          next: after ? null : "?after=a%2B%26b&accountId=outro",
        });
      },
    });
    const result = await client.getTransactions(id, {
      from: "2025-02-01",
      to: "2025-02-02",
    });
    expect(result).toMatchObject({ complete: true, records: [] });
    expect(all).toHaveLength(2);
    expect(all[1]).toContain("after=a%2B%26b");
  });

  it.each(["https://other.invalid/?after=private", "?after=repeated"])(
    "rejeita cursor externo ou repetido sem deixar o host autorizado",
    async (next) => {
      const client = new PluggyClient(credentials, {
        fetcher: async (input) => {
          const req = url(input);
          expect(req.origin).toBe("https://api.pluggy.ai");
          return req.pathname === "/auth"
            ? auth()
            : Response.json({ results: [], next });
        },
      });
      await expect(
        client.getTransactions(id, { from: "2025-02-01", to: "2025-02-02" }),
      ).rejects.toMatchObject({ kind: "invalid-response" });
    },
  );

  it("preserva zero, nulo e ausência e descarta novos campos desconhecidos", async () => {
    const client = new PluggyClient(credentials, {
      fetcher: async (input) =>
        url(input).pathname === "/auth"
          ? auth()
          : Response.json({
              page: 1,
              totalPages: 1,
              results: [
                {
                  id,
                  type: "BANK",
                  balance: 0,
                  bankData: null,
                  unknownField: "fixture-secret",
                },
              ],
            }),
    });
    const { records } = await client.getAccounts(id);
    expect(records).toEqual([{ id, type: "BANK", balance: 0, bankData: null }]);
  });
});

describe("metadados sanitizados de respostas inválidas", () => {
  it("identifica o caminho conhecido e agrega falhas sem incluir índices ou valores", async () => {
    const log = vi.fn();
    const record = {
      id: "identificador-sintetico-privado",
      date: "2025-02-01",
      amount: 12,
      creditCardMetadata: { installmentNumber: "valor-sintetico-invalido" },
      "campo-dinamico-privado": "conteudo-sintetico-privado",
    };
    const client = new PluggyClient(credentials, {
      log,
      fetcher: async (input) =>
        url(input).pathname === "/auth"
          ? auth()
          : Response.json({ results: [record, record], next: null }),
    });
    const validation = {
      operation: "transactions",
      stage: "schema",
      issues: [
        {
          field: "results[].creditCardMetadata.installmentNumber",
          expected: "number | null",
          received: "string",
          code: "invalid_type",
        },
      ],
    };
    const read = client.getTransactions(id, {
      from: "2025-02-01",
      to: "2025-02-02",
    });
    await expect(read).rejects.toMatchObject({
      kind: "invalid-response",
      validation,
    });
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ validation }));
    expect(JSON.stringify(log.mock.calls)).not.toMatch(
      /sintetico|campo-dinamico|00000000|https/,
    );
  });

  it.each([
    {
      response: () => new Response("{JSON-sintetico"),
      stage: "json",
      field: "$",
      code: "malformed-json",
    },
    {
      response: () =>
        Response.json({ results: [], next: "https://example.invalid/privado" }),
      stage: "pagination",
      field: "next",
      code: "invalid-cursor",
    },
  ])(
    "classifica $stage independentemente de falha de schema",
    async ({ response, stage, field, code }) => {
      const client = new PluggyClient(credentials, {
        fetcher: async (input) =>
          url(input).pathname === "/auth" ? auth() : response(),
      });
      await expect(
        client.getTransactions(id, { from: "2025-02-01", to: "2025-02-02" }),
      ).rejects.toMatchObject({
        kind: "invalid-response",
        validation: {
          operation: "transactions",
          stage,
          issues: [{ field, code }],
        },
      });
    },
  );
});

describe("período previsto da fatura", () => {
  it.each(["2025-13", "2025-02-01", ""])(
    "rejeita o período inválido %j sem descartar parte da página",
    async (billForecastDate) => {
      const record = {
        id: "fixture-transaction",
        date: "2025-02-01",
        amount: 12,
      };
      const client = new PluggyClient(credentials, {
        fetcher: async (input) =>
          url(input).pathname === "/auth"
            ? auth()
            : Response.json({
                results: [
                  record,
                  { ...record, creditCardMetadata: { billForecastDate } },
                ],
                next: null,
              }),
      });
      await expect(
        client.getTransactions(id, { from: "2025-02-01", to: "2025-02-02" }),
      ).rejects.toMatchObject({
        validation: {
          stage: "schema",
          issues: [
            {
              field: "results[].creditCardMetadata.billForecastDate",
              expected: "year-month string (YYYY-MM) | null",
              received: "string",
              code: "invalid_format",
            },
          ],
        },
      });
    },
  );
});

describe("deadline externo da sincronização", () => {
  it("cancela a leitura em andamento sem repetir a requisição", async () => {
    const deadline = new AbortController();
    let count = 0;
    const client = new PluggyClient(credentials, {
      fetcher: async (input, init) => {
        if (url(input).pathname === "/auth") return auth();
        count++;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(init.signal?.reason),
            { once: true },
          );
          queueMicrotask(() => deadline.abort());
        });
      },
    }).withSignal(deadline.signal);

    await expect(client.getItem(id)).rejects.toMatchObject({
      kind: "deadline",
    });
    expect(count).toBe(1);
  });

  it("interrompe Retry-After se o prazo da execução terminar", async () => {
    const deadline = new AbortController();
    let count = 0;
    const client = new PluggyClient(credentials, {
      fetcher: async (input) => {
        if (url(input).pathname === "/auth") return auth();
        count++;
        setTimeout(() => deadline.abort(), 30);
        return new Response(null, {
          status: 429,
          headers: { "Retry-After": "60" },
        });
      },
    }).withSignal(deadline.signal);

    await expect(client.getItem(id)).rejects.toMatchObject({
      kind: "deadline",
    });
    expect(count).toBe(1);
  });
});
