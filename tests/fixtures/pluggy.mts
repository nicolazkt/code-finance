// Todos os valores deste módulo foram inventados para exercitar o contrato.
import type { Transaction } from "../../src/server/integrations/pluggy/schemas.mts";

const fixtureId = (index: number) =>
  `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

const [active, expired, limited, checking, payment, card, investment, bill] = [
  1, 2, 3, 11, 12, 13, 21, 31,
].map(fixtureId);

export const fixtureConfig = {
  clientId: "fixture-client",
  clientSecret: "fixture-secret",
  itemIds: [active, expired, limited],
};

const apiKey = "fixture-temporary-key";
const privateFields = {
  number: "9999",
  owner: "Titular Teste",
  taxNumber: "CPF-SINTETICO",
  campoDinamicoPrivado: "identificador-sintetico",
};

const accounts = [
  {
    ...privateFields,
    id: checking,
    itemId: active,
    type: "BANK",
    subtype: "CHECKING_ACCOUNT",
    name: "Conta corrente sintética",
    balance: 98765.43,
    currencyCode: "BRL",
    bankData: { transferNumber: "9999", closingBalance: 98765.43 },
  },
  {
    id: payment,
    itemId: active,
    type: "BANK",
    subtype: "CHECKING_ACCOUNT",
    name: "Conta de pagamento sintética",
    balance: 0,
    currencyCode: "BRL",
    bankData: null,
  },
  {
    ...privateFields,
    id: card,
    itemId: active,
    type: "CREDIT",
    subtype: "CREDIT_CARD",
    name: "Cartão sintético",
    balance: 23.25,
    currencyCode: "BRL",
    creditData: {
      creditLimit: 450,
      availableCreditLimit: 400,
      balanceCloseDate: "2025-02-21",
      balanceDueDate: "2025-02-28",
      minimumPayment: null,
    },
  },
];

const baseTransaction = {
  description: "DESCRICAO-SINTETICA",
  status: "POSTED",
  currencyCode: "BRL",
  category: null,
};

const bankTransactions = [
  {
    ...baseTransaction,
    id: fixtureId(51),
    accountId: checking,
    date: "2025-02-09",
    amount: -80,
    type: "DEBIT",
    operationType: "TRANSFERENCIA_MESMA_INSTITUICAO",
    paymentData: {
      paymentMethod: "PIX",
      referenceNumber: "fixture-transfer",
      receiver: {
        name: "Titular Teste",
        documentNumber: { type: "CPF", value: "CPF-SINTETICO" },
      },
    },
  },
  {
    ...baseTransaction,
    id: fixtureId(52),
    accountId: checking,
    date: "2025-02-05",
    amount: -72.2,
    type: "DEBIT",
    operationType: "CARTAO",
    paymentData: null,
  },
  {
    ...baseTransaction,
    id: fixtureId(53),
    accountId: checking,
    date: "2025-02-03",
    amount: 2500,
    type: "CREDIT",
    operationType: "FOLHA_PAGAMENTO",
  },
];

const paymentTransactions = [
  {
    ...baseTransaction,
    id: fixtureId(54),
    accountId: payment,
    date: "2025-02-09",
    amount: 80,
    type: "CREDIT",
    operationType: "TRANSFERENCIA_MESMA_INSTITUICAO",
    paymentData: { paymentMethod: "PIX", referenceNumber: "fixture-transfer" },
  },
];

const cardTransactions = [
  {
    ...baseTransaction,
    id: fixtureId(55),
    accountId: card,
    date: "2025-02-20",
    amount: -19,
    type: "CREDIT",
    operationType: "ESTORNO",
    creditCardMetadata: { billId: bill, billPostDate: null },
  },
  {
    ...baseTransaction,
    id: fixtureId(56),
    accountId: card,
    date: "2025-02-15",
    amount: -60,
    type: "CREDIT",
    operationType: "PAGAMENTO_FATURA",
    creditCardMetadata: { billId: bill },
  },
  {
    ...baseTransaction,
    id: fixtureId(57),
    accountId: card,
    createdAt: "2025-02-08T14:00:00Z",
    updatedAt: "2025-02-09T17:00:00Z",
    providerCode: null,
    date: "2025-02-08",
    amount: 59,
    type: "DEBIT",
    merchant: { name: "ESTABELECIMENTO-SINTETICO" },
    creditCardMetadata: {
      billId: bill,
      billForecastDate: "2025-04",
      installmentNumber: 1,
      totalInstallments: 3,
      totalAmount: 177,
      cardNumber: "9999",
      purchaseDate: "2025-02-08",
    },
  },
];

const bills = [
  {
    id: bill,
    dueDate: "2025-02-28",
    billClosingDate: "2025-02-21T00:00:00",
    totalAmount: 99,
    totalAmountCurrencyCode: "BRL",
    minimumPaymentAmount: 10,
    allowsInstallments: true,
    payments: [
      {
        id: fixtureId(32),
        valueType: "OTHER_PAYMENT",
        amount: 60,
        currencyCode: "BRL",
        paymentDate: "2025-02-15",
        paymentMode: "PIX",
      },
    ],
  },
];

const investments = [
  {
    id: investment,
    itemId: active,
    type: "FIXED_INCOME",
    subtype: "CDB",
    name: "Aplicação sintética",
    currencyCode: "BRL",
    date: "2025-02-21",
    balance: 380.125,
    amountOriginal: 500,
    amountProfit: null,
    annualRate: null,
    fixedAnnualRate: null,
    rate: 100,
    rateType: "CDI",
    dueDate: "2026-04-01",
  },
];

const investmentTransactions = [
  {
    id: fixtureId(61),
    date: "2025-02-18",
    type: "SELL",
    movementType: "DEBIT",
    amount: 120,
    netAmount: 119.5,
  },
  {
    id: fixtureId(62),
    date: "2025-02-04",
    type: "BUY",
    movementType: "CREDIT",
    amount: 500,
    netAmount: null,
  },
];

function numbered(results: unknown[], page: number) {
  return Response.json({
    page: results.length === 0 ? 0 : page,
    totalPages: results.length === 0 ? 0 : 1,
    results,
  });
}

function cursor<T>(req: URL, records: T[], pageSize: number) {
  const page = req.searchParams.has("after") ? 2 : 1;
  const query = new URLSearchParams(req.searchParams);
  query.set("after", "fixture-next");
  return Response.json({
    results: records.slice((page - 1) * pageSize, page * pageSize),
    next: page * pageSize < records.length ? `?${query}` : null,
  });
}

function within<T extends { date: string }>(req: URL, records: T[]) {
  const from = req.searchParams.get("dateFrom") ?? "";
  const to = req.searchParams.get("dateTo") ?? "9999-12-31";
  return records.filter(({ date }) => date >= from && date <= to);
}

export const fixtureFetch: typeof fetch = async (input, init) => {
  const req = new URL(String(input));
  const { pathname, searchParams } = req;
  if (req.origin !== "https://api.pluggy.ai")
    return new Response(null, { status: 404 });
  if (pathname === "/auth" && init?.method === "POST") {
    const body = JSON.parse(String(init.body));
    return body.clientId === fixtureConfig.clientId &&
      body.clientSecret === fixtureConfig.clientSecret
      ? Response.json({ apiKey })
      : new Response(null, { status: 401 });
  }
  if (
    init?.method !== "GET" ||
    new Headers(init.headers).get("X-API-KEY") !== apiKey
  ) {
    return new Response(null, { status: 401 });
  }

  const page = Number(searchParams.get("page") ?? 1);
  if (pathname === `/items/${active}`) {
    return Response.json({
      id: active,
      status: "UPDATED",
      lastUpdatedAt: "2025-02-21T08:00:00Z",
      consentExpiresAt: "2099-02-21T00:00:00Z",
      resourcesCollectedAt: "2025-02-21T08:00:00Z",
      products: ["ACCOUNTS", "CREDIT_CARDS", "INVESTMENTS", "CPF-SINTETICO"],
      connector: {
        id: 1,
        name: "Instituição sintética",
        type: "PERSONAL_BANK",
      },
    });
  }
  if (pathname === `/items/${expired}`) {
    return Response.json({
      id: expired,
      status: "LOGIN_ERROR",
      executionStatus: "USER_AUTHORIZATION_EXPIRED",
      consentExpiresAt: null,
      error: { code: "USER_AUTHORIZATION_EXPIRED", message: "CPF-SINTETICO" },
    });
  }
  if (pathname === `/items/${limited}`) {
    return Response.json({
      id: limited,
      status: "UPDATED",
      lastUpdatedAt: null,
    });
  }
  if (pathname === `/items/${active}/resources`) {
    return numbered(
      [
        { resourceId: fixtureId(71), type: "ACCOUNT", status: "AVAILABLE" },
        { resourceId: fixtureId(72), type: "FUND", status: "UNAVAILABLE" },
      ],
      page,
    );
  }
  if (pathname === `/items/${limited}/resources`) return numbered([], page);
  if (pathname === "/accounts") {
    return numbered(
      searchParams.get("itemId") === active ? accounts : [],
      page,
    );
  }
  if (pathname === "/v2/transactions") {
    const byAccount = new Map<string, Transaction[]>([
      [checking, bankTransactions],
      [payment, paymentTransactions],
      [card, cardTransactions],
    ]);
    return cursor(
      req,
      within(req, byAccount.get(searchParams.get("accountId") ?? "") ?? []),
      2,
    );
  }
  if (pathname === "/bills" && searchParams.get("accountId") === card)
    return numbered(bills, page);
  if (pathname === "/v2/investments") {
    if (searchParams.get("itemId") === limited) {
      return Response.json(
        { message: "CPF-SINTETICO", data: privateFields },
        { status: 403 },
      );
    }
    return cursor(req, investments, 2);
  }
  if (pathname === `/v2/investments/${investment}/transactions`) {
    return cursor(req, within(req, investmentTransactions), 1);
  }
  return new Response(null, { status: 404 });
};
