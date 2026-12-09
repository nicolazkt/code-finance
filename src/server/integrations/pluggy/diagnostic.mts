import {
  PluggyClient,
  PluggyError,
  type DateRange,
  type Sample,
  type ResponseValidation,
} from "./client.mts";
import type { Item, Transaction } from "./schemas.mts";

type DiscoveryOptions = {
  dates: DateRange;
  maxPages: number;
  maxEntities: number;
};
type Failure = {
  state: "unavailable" | "error";
  code: string;
  httpStatus?: number;
  validation?: ResponseValidation;
};
type Read<T> = { sample: Sample<T> } | Failure;

const statuses = [
  "UPDATED",
  "UPDATING",
  "OUTDATED",
  "WAITING_USER_INPUT",
  "LOGIN_ERROR",
  "CONNECTION_ERROR",
  "CREATED",
  "ERROR",
  "SUCCESS",
  "PARTIAL_SUCCESS",
  "USER_AUTHORIZATION_EXPIRED",
  "WAITING_MFA",
  "IN_PROGRESS",
  "WAITING_EXECUTION",
];
const productTypes = [
  "ACCOUNTS",
  "CREDIT_CARDS",
  "TRANSACTIONS",
  "PAYMENT_DATA",
  "INVESTMENTS",
  "INVESTMENTS_TRANSACTIONS",
  "IDENTITY",
  "BROKERAGE_NOTE",
  "MOVE_SECURITY",
  "LOANS",
];
const resourceStatuses = [
  "AVAILABLE",
  "UNAVAILABLE",
  "TEMPORARILY_UNAVAILABLE",
  "PENDING_AUTHORISATION",
];
const resourceTypes = [
  "ACCOUNT",
  "CREDIT_CARD_ACCOUNT",
  "LOAN",
  "FINANCING",
  "UNARRANGED_ACCOUNT_OVERDRAFT",
  "INVOICE_FINANCING",
  "BANK_FIXED_INCOME",
  "CREDIT_FIXED_INCOME",
  "VARIABLE_INCOME",
  "TREASURE_TITLE",
  "FUND",
];
const accountTypes = ["BANK", "CREDIT"];
const accountSubtypes = ["CHECKING_ACCOUNT", "SAVINGS_ACCOUNT", "CREDIT_CARD"];
const investmentTypes = [
  "COE",
  "EQUITY",
  "ETF",
  "FIXED_INCOME",
  "MUTUAL_FUND",
  "SECURITY",
  "OTHER",
];
const investmentSubtypes = [
  "STRUCTURED_NOTE",
  "STOCK",
  "ETF",
  "REAL_ESTATE_FUND",
  "BDR",
  "DERIVATIVES",
  "OPTION",
  "TREASURY",
  "LCI",
  "LCA",
  "LF",
  "CDB",
  "CRI",
  "CRA",
  "CORPORATE_DEBT",
  "LC",
  "DEBENTURES",
  "INVESTMENT_FUND",
  "MULTIMARKET_FUND",
  "FIXED_INCOME_FUND",
  "STOCK_FUND",
  "ETF_FUND",
  "OFFSHORE_FUND",
  "FIP_FUND",
  "EXCHANGE_FUND",
  "FI_INFRA",
  "FI_AGRO",
  "RETIREMENT",
  "OTHER",
];

function known(value: string | null | undefined, allowed: readonly string[]) {
  return value == null
    ? "not-reported"
    : allowed.includes(value)
      ? value
      : "other";
}

function counts(
  values: (string | null | undefined)[],
  allowed: readonly string[],
) {
  return Object.fromEntries(
    Object.entries(
      Object.groupBy(values, (value) => known(value, allowed)),
    ).map(([category, matches]) => [category, matches?.length ?? 0]),
  );
}

// Os nomes vêm de objetos projetados pelos schemas, que descartam chaves externas desconhecidas.
function fieldTypes(records: readonly unknown[]) {
  const observed = new Map<
    string,
    { types: Set<string>; recordCount: number }
  >();
  for (const record of records) {
    const fields = new Map<string, Set<string>>();
    const visit = (value: unknown, path: string) => {
      if (value === undefined) return;
      if (path) {
        const values = fields.get(path) ?? new Set();
        values.add(
          value === null
            ? "null"
            : Array.isArray(value)
              ? "array"
              : typeof value,
        );
        fields.set(path, values);
      }
      if (Array.isArray(value)) {
        for (const entry of value) visit(entry, `${path}[]`);
      } else if (value !== null && typeof value === "object") {
        for (const [key, entry] of Object.entries(value))
          visit(entry, path ? `${path}.${key}` : key);
      }
    };
    visit(record, "");
    for (const [field, values] of fields) {
      const summary = observed.get(field) ?? {
        types: new Set(),
        recordCount: 0,
      };
      for (const value of values) summary.types.add(value);
      summary.recordCount++;
      observed.set(field, summary);
    }
  }
  return Object.fromEntries(
    [...observed.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([field, entry]) => [
        field,
        [
          ...entry.types,
          ...(entry.recordCount < records.length ? ["absent"] : []),
        ].sort(),
      ]),
  );
}

function failure(error: unknown): Failure {
  if (!(error instanceof PluggyError))
    return { state: "error", code: "unexpected" };
  const unavailable = error.status === 403 || error.status === 404;
  return {
    state: unavailable ? "unavailable" : "error",
    code: error.kind,
    httpStatus: error.status,
    validation: error.validation,
  };
}

async function read<T>(operation: () => Promise<Sample<T>>): Promise<Read<T>> {
  try {
    return { sample: await operation() };
  } catch (error) {
    return failure(error);
  }
}

function describe<T>(result: Read<T>) {
  if (!("sample" in result)) return result;
  const { records, complete } = result.sample;
  return {
    state: complete
      ? records.length === 0
        ? "empty"
        : "available"
      : "partial",
    count: records.length,
    fields: fieldTypes(records),
  };
}

async function collect<T, E>(
  entities: readonly E[],
  maxEntities: number,
  parentComplete: boolean,
  operation: (entity: E) => Promise<Sample<T>>,
) {
  const records: T[] = [];
  const issues: ({ sampleNumber: number } & Failure)[] = [];
  let successful = 0;
  let complete = parentComplete && entities.length <= maxEntities;
  for (const [index, entity] of entities.slice(0, maxEntities).entries()) {
    const result = await read(() => operation(entity));
    if ("sample" in result) {
      records.push(...result.sample.records);
      complete &&= result.sample.complete;
      successful++;
    } else {
      issues.push({ sampleNumber: index + 1, ...result });
      complete = false;
    }
  }
  if (successful === 0 && issues.length > 0) {
    return {
      report: {
        state: issues.every(({ state }) => state === "unavailable")
          ? "unavailable"
          : "error",
        issues,
      },
      records,
      measured: false,
    };
  }
  if (entities.length === 0) {
    return { report: { state: "not-sampled" }, records, measured: false };
  }
  return {
    report: { ...describe({ sample: { records, complete } }), issues },
    records,
    measured: true,
  };
}

function dateInterval(records: { date: string }[]) {
  if (records.length === 0) return null;
  const dates = records.map(({ date }) => date.slice(0, 10)).sort();
  return { from: dates[0], to: dates[dates.length - 1] };
}

function signs(records: Transaction[], card: boolean) {
  const result = {
    positive: 0,
    negative: 0,
    zero: 0,
    comparable: 0,
    inconsistentWithType: 0,
  };
  for (const { amount, type } of records) {
    if (amount === 0) result.zero++;
    else if (amount > 0) result.positive++;
    else result.negative++;
    if (amount === 0 || (type !== "DEBIT" && type !== "CREDIT")) continue;
    result.comparable++;
    const expectedPositive = type === (card ? "DEBIT" : "CREDIT");
    if (amount > 0 !== expectedPositive) result.inconsistentWithType++;
  }
  return result;
}

function consent(item: Item, now: number) {
  if (
    item.error?.code === "USER_AUTHORIZATION_EXPIRED" ||
    item.executionStatus === "USER_AUTHORIZATION_EXPIRED" ||
    (item.consentExpiresAt && Date.parse(item.consentExpiresAt) <= now)
  )
    return "expired";
  return item.consentExpiresAt ? "not-expired" : "not-reported";
}

async function inspect(
  client: PluggyClient,
  id: string,
  options: DiscoveryOptions,
  now: number,
) {
  let item: Item;
  try {
    item = await client.getItem(id);
  } catch (error) {
    return { connection: failure(error) };
  }
  const consentState = consent(item, now);
  const connection = {
    status: known(item.status, statuses),
    executionStatus: known(item.executionStatus, statuses),
    hasLastUpdate: Boolean(item.lastUpdatedAt),
    isUpdateOlderThan24Hours: item.lastUpdatedAt
      ? now - Date.parse(item.lastUpdatedAt) > 86_400_000
      : null,
    productTypes: (item.products ?? item.connector?.products)?.map((product) =>
      known(product, productTypes),
    ),
    fields: fieldTypes([item]),
  };
  if (consentState === "expired" || item.status === "LOGIN_ERROR") {
    const skipped = {
      state: "skipped",
      reason: consentState === "expired" ? "consent-expired" : "login-error",
    };
    return {
      connection,
      consent: consentState,
      accounts: skipped,
      transactions: skipped,
      cards: skipped,
      investments: skipped,
      resources: skipped,
    };
  }

  const { dates, maxPages, maxEntities } = options;
  const resources = await read(() => client.getResources(id, maxPages));
  const accounts = await read(() => client.getAccounts(id, maxPages));
  const investments = await read(() => client.getInvestments(id, maxPages));
  const resourceReport =
    "sample" in resources
      ? resources.sample.complete &&
        resources.sample.records.length === 0 &&
        !item.resourcesCollectedAt
        ? { state: "unavailable", code: "coverage-not-reported" }
        : {
            ...describe(resources),
            types: counts(
              resources.sample.records.map(({ type }) => type),
              resourceTypes,
            ),
            statuses: counts(
              resources.sample.records.map(({ status }) => status),
              resourceStatuses,
            ),
          }
      : resources;

  let accountReport;
  let transactionReport;
  let cardReport;
  if ("sample" in accounts) {
    const { records, complete } = accounts.sample;
    const bank = records.filter(({ type }) => type === "BANK");
    const cards = records.filter(({ type }) => type === "CREDIT");
    const bankTx = await collect(bank, maxEntities, complete, (account) =>
      client.getTransactions(account.id, dates, maxPages),
    );
    const cardTx = await collect(cards, maxEntities, complete, (account) =>
      client.getTransactions(account.id, dates, maxPages),
    );
    const bills = await collect(cards, maxEntities, complete, (account) =>
      client.getBills(account.id, maxPages),
    );
    const transactions = [...bankTx.records, ...cardTx.records];
    accountReport = {
      ...describe(accounts),
      types: counts(
        records.map(({ type }) => type),
        accountTypes,
      ),
      subtypes: counts(
        records.map(({ subtype }) => subtype),
        accountSubtypes,
      ),
    };
    transactionReport = {
      ...(bankTx.measured || cardTx.measured
        ? { count: transactions.length, dates: dateInterval(transactions) }
        : {}),
      fields: fieldTypes(transactions),
      bank: {
        ...bankTx.report,
        ...(bankTx.measured && { signs: signs(bankTx.records, false) }),
      },
      card: {
        ...cardTx.report,
        ...(cardTx.measured && {
          signs: signs(cardTx.records, true),
          withBillReference: cardTx.records.filter(
            ({ creditCardMetadata }) => creditCardMetadata?.billId,
          ).length,
        }),
      },
    };
    cardReport = { count: cards.length, complete, bills: bills.report };
  } else {
    accountReport = accounts;
    transactionReport = cardReport = {
      state: "skipped",
      reason: "accounts-unavailable",
    };
  }

  let investmentReport;
  if ("sample" in investments) {
    const { records, complete } = investments.sample;
    const movements = await collect(
      records,
      maxEntities,
      complete,
      (investment) =>
        client.getInvestmentTransactions(investment.id, dates, maxPages),
    );
    investmentReport = {
      ...describe(investments),
      types: counts(
        records.map(({ type }) => type),
        investmentTypes,
      ),
      subtypes: counts(
        records.map(({ subtype }) => subtype),
        investmentSubtypes,
      ),
      transactions: {
        ...movements.report,
        ...(movements.measured && { dates: dateInterval(movements.records) }),
      },
    };
  } else {
    investmentReport = investments;
  }

  return {
    connection,
    consent: consentState,
    resources: resourceReport,
    accounts: accountReport,
    transactions: transactionReport,
    cards: cardReport,
    investments: investmentReport,
  };
}

export async function diagnosePluggy(
  client: PluggyClient,
  ids: readonly string[],
  options: DiscoveryOptions,
  now = Date.now(),
) {
  const summary = { configuredConnections: ids.length, sample: options };
  try {
    await client.authenticate();
  } catch (error) {
    return { ...summary, authentication: "failed", error: failure(error) };
  }
  const connections = [];
  for (const [index, id] of ids.entries()) {
    connections.push({
      connectionNumber: index + 1,
      ...(await inspect(client, id, options, now)),
    });
  }
  return { ...summary, authentication: "ok", connections };
}
