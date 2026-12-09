import { PluggyClient } from "../../src/server/integrations/pluggy/client.mts";
import type { SyncSource } from "../../src/server/data/synchronization.mts";
import { fixtureConfig, fixtureFetch } from "./pluggy.mts";

export const extraItem = "00000000-0000-4000-8000-000000000091";
const extraAccount = "00000000-0000-4000-8000-000000000092";
export const fixtureItems = [fixtureConfig.itemIds[0], extraItem];
export const fixtureUser = "codefinance-fixtures";
export const fixtureThrough = "2025-02-28";

export const syncFixtureFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  const { pathname, searchParams } = url;
  if (pathname === `/items/${extraItem}`) {
    return Response.json({
      id: extraItem,
      status: "UPDATED",
      connector: {
        id: 2,
        name: "Instituição Horizonte",
        type: "PERSONAL_BANK",
      },
    });
  }
  if (pathname === "/accounts" && searchParams.get("itemId") === extraItem) {
    return Response.json({
      page: 1,
      totalPages: 1,
      results: [
        {
          id: extraAccount,
          itemId: extraItem,
          type: "BANK",
          subtype: "SAVINGS_ACCOUNT",
          name: "Reserva sintética",
          balance: -25.5,
          currencyCode: "BRL",
          bankData: { overdraftUsedLimit: 25.5 },
        },
      ],
    });
  }
  if (
    (pathname === "/v2/transactions" &&
      searchParams.get("accountId") === extraAccount) ||
    (pathname === "/v2/investments" && searchParams.get("itemId") === extraItem)
  ) {
    return Response.json({ results: [], next: null });
  }
  return fixtureFetch(input, init);
};

export function fixtureSource(
  fetcher: typeof fetch = syncFixtureFetch,
): SyncSource {
  return {
    kind: "FIXTURE",
    client: new PluggyClient(fixtureConfig, { fetcher, sleep: async () => {} }),
  };
}
