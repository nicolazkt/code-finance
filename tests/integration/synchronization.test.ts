import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

import { databaseConfig } from "../../src/config/database.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import {
  linkFixtureTransfer,
  prepareFixtureOwner,
} from "../../scripts/fixture-seed.mts";
import { synchronizeConnection } from "../../src/server/data/synchronization.mts";
import { beginSync } from "../../src/server/data/sync-lease.mts";
import { fixtureConfig } from "../fixtures/pluggy.mts";
import {
  fixtureItems,
  fixtureSource,
  fixtureThrough,
  syncFixtureFetch,
} from "../fixtures/sync-source.mts";

const config = databaseConfig({
  CODEFINANCE_DB_ENV: "test",
  CODEFINANCE_TEST_DATABASE_URL: process.env.CODEFINANCE_TEST_DATABASE_URL,
});
const db = createDatabase(config.url);
const settings = { through: fixtureThrough, initialDays: 45 };

async function owner(externalId = fixtureItems[0]) {
  const user = await db.user.create({
    data: { handle: "integration-" + randomUUID() },
  });
  const connection = await db.bankConnection.create({
    data: { userId: user.id, source: "FIXTURE", externalId },
  });
  return { userId: user.id, connectionId: connection.id };
}

const run = (
  scope: Awaited<ReturnType<typeof owner>>,
  fetcher?: typeof fetch,
) => synchronizeConnection(db, scope, fixtureSource(fetcher), "test", settings);

afterAll(() => db.$disconnect());

describe("sincronização em PostgreSQL isolado", () => {
  it("percorre todos os cursores e mantém identidades e snapshots na segunda sincronização", async () => {
    const scope = await owner();
    const seen: boolean[] = [];
    const fetcher: typeof fetch = (input, init) => {
      const url = new URL(String(input));
      if (url.pathname === "/v2/transactions")
        seen.push(url.searchParams.has("after"));
      return syncFixtureFetch(input, init);
    };
    expect((await run(scope, fetcher)).state).toBe("SUCCEEDED");
    expect(seen.filter(Boolean).length).toBeGreaterThanOrEqual(2);

    const { userId } = scope;
    const initial = await db.transaction.findMany({
      where: { userId },
      orderBy: { id: "asc" },
      select: { id: true },
    });
    expect(initial).toHaveLength(7);
    expect(
      await db.investmentTransaction.count({
        where: {
          userId,
          classification: {
            in: ["INVESTMENT_APPLICATION", "INVESTMENT_REDEMPTION"],
          },
        },
      }),
    ).toBe(2);
    expect(await db.balanceSnapshot.count({ where: { userId } })).toBe(3);
    expect(await db.investmentSnapshot.count({ where: { userId } })).toBe(1);
    const certified = await db.dashboardCatalogObservation.findMany({
      where: scope,
      orderBy: { step: "asc" },
    });
    expect(certified.map((row) => [row.step, row.value?.toFixed()])).toEqual([
      ["ACCOUNTS", "98765.43"],
      ["INVESTMENTS", "380.125"],
    ]);
    expect(await db.billPayment.count({ where: { userId } })).toBe(1);
    expect(
      await db.transaction.count({
        where: { userId, classification: "BILL_PAYMENT" },
      }),
    ).toBe(1);

    const category = await db.category.create({
      data: { userId, name: "Categoria revisada" },
    });
    const income = await db.transaction.findFirstOrThrow({
      where: { userId, classification: "INCOME" },
    });
    await db.transaction.update({
      where: { userId_id: { userId, id: income.id } },
      data: {
        effectiveCategoryId: category.id,
        categoryOrigin: "MANUAL",
        classification: "ADJUSTMENT",
        classificationOrigin: "MANUAL",
        reviewState: "REVIEWED",
      },
    });

    const updated: typeof fetch = async (input, init) => {
      const result = await syncFixtureFetch(input, init);
      if (new URL(String(input)).pathname !== "/v2/transactions" || !result.ok)
        return result;
      const page: {
        results: { id: string; description?: string }[];
        next: string | null;
      } = await result.json();
      return Response.json({
        ...page,
        results: page.results.map((row) =>
          row.id === income.externalId
            ? {
                ...row,
                description: "Descrição sintética corrigida",
                category: "Categoria da origem",
              }
            : row,
        ),
      });
    };
    // Uma sobreposição de 30 dias inclui o lançamento que recebeu a correção.
    const refresh = await synchronizeConnection(
      db,
      scope,
      fixtureSource(updated),
      "test",
      { ...settings, overlapDays: 30 },
    );
    expect(refresh.state).toBe("SUCCEEDED");
    expect(
      await db.transaction.findMany({
        where: { userId },
        orderBy: { id: "asc" },
        select: { id: true },
      }),
    ).toEqual(initial);
    expect(
      await db.transaction.findUniqueOrThrow({
        where: { userId_id: { userId, id: income.id } },
      }),
    ).toMatchObject({
      description: "Descrição sintética corrigida",
      originalCategory: "Categoria da origem",
      effectiveCategoryId: category.id,
      categoryOrigin: "MANUAL",
      classification: "ADJUSTMENT",
      classificationOrigin: "MANUAL",
      reviewState: "REVIEWED",
    });
    expect(await db.balanceSnapshot.count({ where: { userId } })).toBe(3);
    expect(await db.investmentSnapshot.count({ where: { userId } })).toBe(1);
    expect(await db.billPayment.count({ where: { userId } })).toBe(1);
    expect(
      await db.investment.findFirstOrThrow({ where: { userId } }),
    ).toMatchObject({
      amountProfit: null,
      observedAnnualRate: null,
    });
  });

  it("persiste a primeira página, retoma o cursor e só então avança a janela", async () => {
    const scope = await owner();
    let rejectedAccount: string | null = null;
    const interrupted: typeof fetch = (input, init) => {
      const url = new URL(String(input));
      const id = url.searchParams.get("accountId");
      if (
        url.pathname === "/v2/transactions" &&
        url.searchParams.has("after") &&
        (!rejectedAccount || rejectedAccount === id)
      ) {
        rejectedAccount = id;
        return Promise.resolve(new Response(null, { status: 503 }));
      }
      return syncFixtureFetch(input, init);
    };
    const failed = await run(scope, interrupted);
    expect(failed.state).toBe("PARTIAL");
    expect(failed.issues).toContainEqual({
      resource: "TRANSACTIONS",
      code: "http",
    });
    const pending = await db.syncCheckpoint.findFirstOrThrow({
      where: { ...scope, step: "TRANSACTIONS", cursor: { not: null } },
    });
    expect(pending.throughDate).toBeNull();
    const firstPage = await db.transaction.count({
      where: { userId: scope.userId, accountId: pending.scope },
    });
    expect(firstPage).toBe(2);
    const requested: boolean[] = [];
    const resumed: typeof fetch = (input, init) => {
      const url = new URL(String(input));
      if (
        url.pathname === "/v2/transactions" &&
        url.searchParams.get("accountId") === rejectedAccount
      ) {
        requested.push(url.searchParams.has("after"));
      }
      return syncFixtureFetch(input, init);
    };
    expect((await run(scope, resumed)).state).toBe("SUCCEEDED");
    expect(requested).toEqual([true]);
    const completed = await db.syncCheckpoint.findUniqueOrThrow({
      where: { id: pending.id },
    });
    expect(completed.cursor).toBeNull();
    expect(completed.throughDate?.toISOString().slice(0, 10)).toBe(
      fixtureThrough,
    );
    expect(
      await db.transaction.count({ where: { userId: scope.userId } }),
    ).toBe(7);
  });

  it("retoma catálogos e distribui chamadas entre contas, cartões e investimentos", async () => {
    const scope = await owner();
    const accountsPages: number[] = [];
    const positionsPages: boolean[] = [];
    const extraCard = randomUUID();
    const extraPosition = randomUUID();
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      const { pathname, searchParams } = url;
      if (pathname === "/accounts") {
        const page = Number(searchParams.get("page"));
        accountsPages.push(page);
        url.searchParams.set("page", "1");
        const reply = await syncFixtureFetch(url, init);
        const { results } = await reply.json();
        const card = results.find(
          (row: { type: string }) => row.type === "CREDIT",
        );
        return Response.json({
          page,
          totalPages: 2,
          results: page === 1 ? results : [{ ...card, id: extraCard }],
        });
      }
      if (pathname === "/v2/investments") {
        const after = searchParams.has("after");
        positionsPages.push(after);
        // O primeiro cursor perde a validade. As próximas execuções retomam o catálogo.
        if (after && positionsPages.length === 2)
          return new Response(null, { status: 400 });
        url.searchParams.delete("after");
        const { results } = await (await syncFixtureFetch(url, init)).json();
        return Response.json({
          results: after ? [{ ...results[0], id: extraPosition }] : results,
          next: after ? null : "?after=synthetic-position-page",
        });
      }
      if (searchParams.get("accountId") === extraCard) {
        return Response.json({
          page: 1,
          totalPages: 1,
          results: [],
          next: null,
        });
      }
      if (pathname === `/v2/investments/${extraPosition}/transactions`)
        return Response.json({ results: [], next: null });
      return syncFixtureFetch(input, init);
    };
    const limited = () =>
      synchronizeConnection(db, scope, fixtureSource(fetcher), "test", {
        ...settings,
        maxCalls: 2,
        maxCatalogPages: 1,
      });
    let result = await limited();
    expect(result).toMatchObject({ state: "PARTIAL" });
    expect(result.issues).toContainEqual({
      resource: "ACCOUNTS",
      code: "catalog-limit",
    });
    expect(
      await db.syncCheckpoint.findFirst({
        where: { ...scope, step: "ACCOUNTS" },
      }),
    ).toMatchObject({ cursor: "2" });
    expect(await db.dashboardCatalogObservation.count({ where: scope })).toBe(
      0,
    );
    for (let pass = 0; pass < 30 && result.state === "PARTIAL"; pass++)
      result = await limited();
    expect(result.state).toBe("SUCCEEDED");
    expect(accountsPages).toEqual([1, 2]);
    expect(positionsPages).toEqual([false, true, false, true]);
    for (const [step, count] of [
      ["BILLS", 2],
      ["TRANSACTIONS", 4],
      ["INVESTMENT_TRANSACTIONS", 2],
    ] as const) {
      expect(
        await db.syncCheckpoint.count({
          where: { ...scope, step, availability: "AVAILABLE" },
        }),
      ).toBe(count);
    }
    expect(
      await db.transaction.count({ where: { userId: scope.userId } }),
    ).toBe(7);
  });

  it("cancela consultas lentas, progride entre falhas e cerca a lease expirada", async () => {
    const scope = await owner();
    const abandoned = await beginSync(db, scope);
    if (!abandoned) throw new Error("expected-lease");
    await db.bankConnection.update({
      where: { id: scope.connectionId },
      data: { syncLeaseUntil: new Date(0) },
    });
    const attempted = new Set<string>();
    let canceled = 0;
    const slow: typeof fetch = (input, init) => {
      const url = new URL(String(input));
      if (url.pathname !== "/v2/transactions")
        return syncFixtureFetch(input, init);
      attempted.add(url.searchParams.get("accountId") ?? "");
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => {
            canceled++;
            reject(init.signal?.reason);
          },
          { once: true },
        );
      });
    };
    for (let pass = 0; pass < 3; pass++) {
      const result = await synchronizeConnection(
        db,
        scope,
        fixtureSource(slow),
        "test",
        { ...settings, budgetMs: 500 },
      );
      expect(result).toMatchObject({ state: "PARTIAL" });
      expect(result.issues).toContainEqual({
        resource: "TRANSACTIONS",
        code: "budget-exhausted",
      });
    }
    expect(attempted.size).toBe(3);
    expect(canceled).toBe(3);
    expect(
      await db.syncRun.findUnique({ where: { id: abandoned.id } }),
    ).toMatchObject({ state: "FAILED" });
    await expect(abandoned.write(async () => {})).rejects.toThrow(
      "sync-lease-lost",
    );
    expect((await run(scope)).state).toBe("SUCCEEDED");
  });

  it("associa fatura que chega depois e preserva posições quando a origem fica indisponível", async () => {
    const scope = await owner();
    const billsAbsent: typeof fetch = (input, init) =>
      new URL(String(input)).pathname === "/bills"
        ? Promise.resolve(new Response(null, { status: 403 }))
        : syncFixtureFetch(input, init);
    expect((await run(scope, billsAbsent)).issues).toContainEqual({
      resource: "BILLS",
      code: "unavailable",
    });
    const where = { userId: scope.userId, billExternalId: { not: null } };
    expect(
      await db.transaction.count({ where: { ...where, billId: null } }),
    ).toBe(3);
    const positionsAbsent: typeof fetch = (input, init) =>
      new URL(String(input)).pathname === "/v2/investments"
        ? Promise.resolve(new Response(null, { status: 404 }))
        : syncFixtureFetch(input, init);
    expect((await run(scope)).state).toBe("SUCCEEDED");
    expect(
      await db.transaction.count({
        where: { ...where, billId: { not: null } },
      }),
    ).toBe(3);
    expect((await run(scope, positionsAbsent)).state).toBe("PARTIAL");
    expect(await db.investment.count({ where: { userId: scope.userId } })).toBe(
      1,
    );
    expect(
      await db.syncCheckpoint.findFirstOrThrow({
        where: { ...scope, step: "INVESTMENTS" },
      }),
    ).toMatchObject({ availability: "UNAVAILABLE", issue: "unavailable" });
  });

  it("bloqueia execução concorrente e referências cruzadas entre usuários", async () => {
    const scope = await owner();
    const other = await owner();
    let release!: () => void;
    let acquired!: () => void;
    const entered = new Promise<void>((resolve) => {
      acquired = resolve;
    });
    const holding = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow: typeof fetch = async (input, init) => {
      if (new URL(String(input)).pathname.startsWith("/items/")) {
        acquired();
        await holding;
      }
      return syncFixtureFetch(input, init);
    };
    const first = run(scope, slow);
    try {
      await entered;
      expect((await run(scope)).state).toBe("IN_PROGRESS");
    } finally {
      release();
      await first;
    }
    expect((await first).state).toBe("SUCCEEDED");
    expect(await db.syncRun.count({ where: scope })).toBe(1);
    await expect(
      run({ userId: other.userId, connectionId: scope.connectionId }),
    ).rejects.toThrow("connection-not-authorized");
    const account = await db.account.findFirstOrThrow({
      where: { userId: scope.userId },
    });
    await expect(
      db.creditCardBill.create({
        data: {
          accountId: account.id,
          userId: other.userId,
          externalId: "cross-owner",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("impede escrita com consentimento expirado e seed em ambiente pessoal", async () => {
    const scope = await owner(fixtureConfig.itemIds[1]);
    expect((await run(scope)).state).toBe("CONSENT_EXPIRED");
    expect(await db.account.count({ where: { userId: scope.userId } })).toBe(0);
    expect(
      await db.bankConnection.findFirstOrThrow({
        where: { id: scope.connectionId },
      }),
    ).toMatchObject({ availability: "EXPIRED" });
    await expect(prepareFixtureOwner(db, "personal")).rejects.toThrow(
      "synthetic-data-forbidden",
    );
  });

  it("preserva caixa vazia como consulta válida e links sintéticos como decisões separadas", async () => {
    const userId = await prepareFixtureOwner(db, "test");
    const connections = await db.bankConnection.findMany({ where: { userId } });
    for (const connection of connections) {
      expect((await run({ userId, connectionId: connection.id })).state).toBe(
        "SUCCEEDED",
      );
    }
    await linkFixtureTransfer(db, userId, "test");
    await linkFixtureTransfer(db, userId, "test");
    expect(await db.liability.count({ where: { userId } })).toBe(1);
    expect(await db.transactionLink.count({ where: { userId } })).toBe(1);
    expect(
      await db.transaction.count({
        where: { userId, classification: "INTERNAL_TRANSFER" },
      }),
    ).toBe(2);
    expect(
      await db.account.findFirstOrThrow({
        where: { userId, balance: { lt: 0 } },
      }),
    ).toMatchObject({ type: "BANK" });
  });
});
