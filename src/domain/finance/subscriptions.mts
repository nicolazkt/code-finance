import Decimal from "decimal.js";
import {
  resolveCashFlow,
  type FinancialRecordWithOriginal,
} from "./cash-flow.mts";
import { normalizedEvidence } from "./category-catalog.mts";
import type { IntelligenceInsight } from "./experience-intelligence.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
  movementDate,
} from "./values.mts";

const Total = Decimal.clone({ precision: 48 });
const DAY_MS = 86_400_000;

export type SubscriptionCategoryKind =
  | "digital_subscription"
  | "recurring_service"
  | "fixed_bill"
  | "membership"
  | "installment_purchase"
  | "other_recurring";

export type SubscriptionCadence =
  "weekly" | "monthly" | "quarterly" | "semiannual" | "annual";

export type SubscriptionState =
  | "detected"
  | "confirmed"
  | "possible"
  | "expected_soon"
  | "not_yet_observed"
  | "possibly_ended"
  | "ended_by_user"
  | "ignored";

export type SubscriptionConfidence = "high" | "medium" | "low";

export const subscriptionCategoryLabels: Record<
  SubscriptionCategoryKind,
  string
> = {
  digital_subscription: "Assinatura digital",
  recurring_service: "Serviço recorrente",
  fixed_bill: "Conta fixa",
  membership: "Mensalidade",
  installment_purchase: "Compra parcelada",
  other_recurring: "Outra recorrência",
};

export const subscriptionCadenceLabels: Record<SubscriptionCadence, string> = {
  weekly: "Semanal",
  monthly: "Mensal",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
};

export const subscriptionStateLabels: Record<SubscriptionState, string> = {
  detected: "Detectada",
  confirmed: "Confirmada",
  possible: "Possível assinatura",
  expected_soon: "Cobrança esperada",
  not_yet_observed: "Cobrança ainda não observada",
  possibly_ended: "Possivelmente encerrada",
  ended_by_user: "Encerrada localmente",
  ignored: "Ignorada",
};

export type SubscriptionMovementMeta = {
  description: string | null;
  merchantName: string | null;
  originalCategory: string | null;
  accountName: string;
  accountType: string;
  institution: string;
  connectionId: string;
  connectionAvailable: boolean;
  /** Latest ISO date covered by the account's TRANSACTIONS sync checkpoint, if known. */
  accountCoverageThrough?: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  billId: string | null;
  /** Original foreign currency & amount when `amountInAccountCurrency` converted the charge to account currency (e.g. USD -> BRL). */
  originalAmount?: string | null;
  originalCurrency?: string | null;
};

export type SubscriptionOverrideInput = {
  signature: string;
  customName: string | null;
  categoryKind: string | null;
  cadenceOverride: string | null;
  statusOverride: string | null;
  note: string | null;
};

export type SubscriptionChargeItem = {
  transactionId: string;
  date: string;
  amount: string;
  currency: string;
  accountId: string;
  accountName: string;
  accountType: string;
  institution: string;
  description: string;
};

export type DetectedSubscription = {
  signature: string;
  displayName: string;
  detectedName: string;
  brandKey: string | null;
  iconKey: string;
  categoryKind: SubscriptionCategoryKind;
  cadence: SubscriptionCadence;
  cadenceConfirmed: boolean;
  state: SubscriptionState;
  confidence: SubscriptionConfidence;
  currency: string;
  originalCurrency?: string | null;
  originalLastAmount?: string | null;
  lastAmount: string;
  previousAmount: string | null;
  typicalAmount: string;
  monthlyEquivalent: string;
  annualEquivalent: string;
  priceChange: {
    previous: string;
    current: string;
    delta: string;
    percent: number;
    direction: "increase" | "decrease";
    reason?: "price_change" | "fx_variation";
  } | null;
  lastChargeDate: string;
  nextExpectedDate: string | null;
  daysUntilNext: number | null;
  accountId: string;
  accountName: string;
  accountType: string;
  institution: string;
  cardChangeDetected: boolean;
  previousAccountName: string | null;
  possibleDuplicate: boolean;
  duplicateDates: string[];
  isNew: boolean;
  chargeCount: number;
  hasOverride: boolean;
  note: string | null;
  charges: SubscriptionChargeItem[];
};

export type InstallmentSeriesSummary = {
  key: string;
  label: string;
  accountId: string;
  accountName: string;
  institution: string;
  currency: string;
  installmentAmount: string;
  currentInstallment: number;
  totalInstallments: number;
  remainingInstallments: number;
  lastChargeDate: string;
  estimatedNextDate: string | null;
  latestTransactionId: string;
};

export type UpcomingChargeItem = {
  signature: string;
  displayName: string;
  categoryKind: SubscriptionCategoryKind;
  cadence: SubscriptionCadence;
  estimatedDate: string;
  estimatedAmount: string;
  currency: string;
  accountId: string;
  accountName: string;
  accountType: string;
  iconKey: string;
  alreadyBilledOnCard: boolean;
};

export type SubscriptionsAnalysis = {
  active: DetectedSubscription[];
  possible: DetectedSubscription[];
  endedOrIgnored: DetectedSubscription[];
  installments: InstallmentSeriesSummary[];
  upcomingCharges: UpcomingChargeItem[];
  /** Transaction IDs belonging to active subscriptions, used to prevent double counting in variable spending forecasts. */
  activeTransactionIds: string[];
  digitalMonthlyEquivalent: string;
  digitalAnnualEquivalent: string;
  otherRecurringMonthlyEquivalent: string;
  otherRecurringAnnualEquivalent: string;
  installmentsMonthlyTotal: string;
  totalRecurringMonthlyEquivalent: string;
  totalRecurringAnnualEquivalent: string;
  activeCount: number;
  digitalCount: number;
  priceChangesCount: number;
  upcomingNext30DaysCount: number;
  upcomingNext30DaysTotal: string;
  /** Subset of upcoming recurring charges NOT on credit cards with active upcoming bills, to prevent double counting in cash forecasts. */
  nonBilledUpcomingTotal: string;
  referenceDate: string;
};

type BrandRule = {
  key: string;
  label: string;
  icon: string;
  kind: SubscriptionCategoryKind;
  patterns: RegExp[];
};

// Carefully curated brand recognition: NEVER assumes a specific tier/plan when
// the bank statement only names the vendor (e.g., OPENAI -> "OpenAI", not "ChatGPT Plus").
const BRAND_RULES: BrandRule[] = [
  {
    key: "spotify",
    label: "Spotify",
    icon: "music",
    kind: "digital_subscription",
    patterns: [/\bspotify\b/i],
  },
  {
    key: "netflix",
    label: "Netflix",
    icon: "tv",
    kind: "digital_subscription",
    patterns: [/\bnetflix\b/i],
  },
  {
    key: "youtube",
    label: "YouTube",
    icon: "play",
    kind: "digital_subscription",
    patterns: [/\byoutube\b/i, /\bgoogle\s*\*?\s*youtube\b/i],
  },
  {
    key: "google-one",
    label: "Google One",
    icon: "cloud",
    kind: "digital_subscription",
    patterns: [/\bgoogle\s*one\b/i, /\bgoogle\s*\*?\s*storage\b/i],
  },
  {
    key: "google",
    label: "Google",
    icon: "cloud",
    kind: "digital_subscription",
    patterns: [/\bgoogle\s*\*?\s*(play|cloud|workspace|services)\b/i],
  },
  {
    key: "chatgpt",
    label: "ChatGPT",
    icon: "sparkles",
    kind: "digital_subscription",
    patterns: [/\bchatgpt\b/i],
  },
  {
    key: "openai",
    label: "OpenAI",
    icon: "sparkles",
    kind: "digital_subscription",
    patterns: [/\bopenai\b/i],
  },
  {
    key: "anthropic",
    label: "Anthropic",
    icon: "sparkles",
    kind: "digital_subscription",
    patterns: [/\banthropic\b/i, /\bclaude\b/i],
  },
  {
    key: "apple",
    label: "Apple",
    icon: "smartphone",
    kind: "digital_subscription",
    patterns: [/\bapple\.com\b/i, /\bicloud\b/i, /\bapple\s*services\b/i],
  },
  {
    key: "microsoft",
    label: "Microsoft",
    icon: "laptop",
    kind: "digital_subscription",
    patterns: [/\bmicrosoft\b/i, /\bxbox\b/i, /\boffice\s*365\b/i],
  },
  {
    key: "amazon-prime",
    label: "Amazon Prime",
    icon: "tv",
    kind: "digital_subscription",
    patterns: [
      /\bamazon\s*prime\b/i,
      /\bprime\s*video\b/i,
      /\bamzn\s*prime\b/i,
    ],
  },
  {
    key: "disney",
    label: "Disney+",
    icon: "tv",
    kind: "digital_subscription",
    patterns: [/\bdisney\s*\+?\b/i, /\bdisneyplus\b/i],
  },
  {
    key: "max",
    label: "Max / HBO",
    icon: "tv",
    kind: "digital_subscription",
    patterns: [/\bhbo\s*max\b/i, /\bmax\s*streaming\b/i],
  },
  {
    key: "globoplay",
    label: "Globoplay",
    icon: "tv",
    kind: "digital_subscription",
    patterns: [/\bgloboplay\b/i],
  },
  {
    key: "adobe",
    label: "Adobe",
    icon: "layers",
    kind: "digital_subscription",
    patterns: [/\badobe\b/i],
  },
  {
    key: "notion",
    label: "Notion",
    icon: "file-text",
    kind: "digital_subscription",
    patterns: [/\bnotion\b/i],
  },
  {
    key: "github",
    label: "GitHub",
    icon: "code",
    kind: "digital_subscription",
    patterns: [/\bgithub\b/i],
  },
  {
    key: "vercel",
    label: "Vercel",
    icon: "cloud",
    kind: "digital_subscription",
    patterns: [/\bvercel\b/i],
  },
  {
    key: "dropbox",
    label: "Dropbox",
    icon: "cloud",
    kind: "digital_subscription",
    patterns: [/\bdropbox\b/i],
  },
  {
    key: "uber-one",
    label: "Uber One",
    icon: "car",
    kind: "membership",
    patterns: [/\buber\s*one\b/i, /\buber\s*pass\b/i],
  },
  {
    key: "clube-ifood",
    label: "Clube iFood",
    icon: "shopping-bag",
    kind: "membership",
    patterns: [/\bclube\s*ifood\b/i, /\bifood\s*club\b/i],
  },
  {
    key: "meli-plus",
    label: "Meli+",
    icon: "shopping-bag",
    kind: "membership",
    patterns: [/\bmeli\s*\+\b/i, /\bmeli\s*plus\b/i],
  },
  {
    key: "wellhub",
    label: "Wellhub / Gympass",
    icon: "dumbbell",
    kind: "membership",
    patterns: [/\bwellhub\b/i, /\bgympass\b/i, /\bsmart\s*fit\b/i],
  },
  {
    key: "telecom",
    label: "Telefonia / Internet",
    icon: "wifi",
    kind: "fixed_bill",
    patterns: [/\b(vivo|claro|tim|oi|net\s*virtua|starlink)\b/i],
  },
  {
    key: "utilities",
    label: "Conta de consumo",
    icon: "zap",
    kind: "fixed_bill",
    patterns: [/\b(enel|cpfl|cemig|light|sabesp|copasa|comgas|sanepar)\b/i],
  },
];

// Merchants where repeated visits represent normal everyday variable spending,
// NOT subscriptions (unless matched above as explicit membership like Uber One).
const NON_RECURRING_MERCHANT_RE =
  /\b(supermercado|mercado|hortifruti|acougue|padaria|restaurante|lanchonete|bar|cafeteria|posto|combustivel|shell|ipiranga|petrobras|drogaria|farmacia|drogasil|raia|pague\s*menos|panvel|uber\s*trip|99\s*app|99app|ifood(?!\s*club)|rappi|atacadao|assai|carrefour|pao\s*de\s*acucar|extra)\b/i;

const NON_RECURRING_CATEGORIES = new Set([
  "supermercado",
  "supermercados",
  "alimentacao",
  "restaurantes",
  "restaurante",
  "combustivel",
  "farmacia",
  "delivery",
  "transporte",
]);

function stripBankNoise(raw: string): string {
  return raw
    .replace(
      /^(compra\s*(no\s*)?(cartao|debito|credito)|pgto|pagto|pagamento|debito\s*automatico|pix\s*(enviado|para)?|assinatura)\s*[-:*]?\s*/i,
      "",
    )
    .replace(/\b\d{2}\/\d{2}(\/\d{2,4})?\b/g, " ")
    .replace(/\bparcela\s*\d+\s*(de|\/)\s*\d+\b/i, " ")
    .replace(/\b\d{5,}\b/g, " ")
    .replace(/[*#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchBrand(text: string): BrandRule | null {
  for (const rule of BRAND_RULES) {
    if (rule.patterns.some((p) => p.test(text))) {
      return rule;
    }
  }
  return null;
}

function medianDecimal(values: Decimal[]): Decimal {
  const sorted = [...values].sort((a, b) => a.cmp(b));
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return sorted[mid - 1].plus(sorted[mid]).div(2);
}

function cadenceDays(cadence: SubscriptionCadence): number {
  switch (cadence) {
    case "weekly":
      return 7;
    case "monthly":
      return 30;
    case "quarterly":
      return 91;
    case "semiannual":
      return 182;
    case "annual":
      return 365;
  }
}

function monthlyFactor(cadence: SubscriptionCadence): Decimal {
  switch (cadence) {
    case "weekly":
      return new Total("52").div(12);
    case "monthly":
      return new Total(1);
    case "quarterly":
      return new Total(1).div(3);
    case "semiannual":
      return new Total(1).div(6);
    case "annual":
      return new Total(1).div(12);
  }
}

function classifyIntervalCadence(
  gaps: number[],
): { cadence: SubscriptionCadence; regular: boolean } | null {
  if (gaps.length === 0) return null;
  const sorted = [...gaps].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)];

  const ranges: {
    cadence: SubscriptionCadence;
    min: number;
    max: number;
  }[] = [
    { cadence: "weekly", min: 5, max: 9 },
    { cadence: "monthly", min: 23, max: 38 },
    { cadence: "quarterly", min: 80, max: 105 },
    { cadence: "semiannual", min: 165, max: 200 },
    { cadence: "annual", min: 348, max: 382 },
  ];

  for (const r of ranges) {
    if (med >= r.min && med <= r.max) {
      const matching = gaps.filter((g) => g >= r.min && g <= r.max).length;
      const regular = matching / gaps.length >= 0.7;
      return { cadence: r.cadence, regular };
    }
  }
  return null;
}

function amountBucket(amount: Decimal): string {
  // Coarse logarithmic tier so distinct services from the same vendor
  // (e.g. Apple R$ 14.90 vs R$ 49.90 vs R$ 299.00) are not merged indiscriminately,
  // while tolerating realistic ±25% price increases.
  const n = amount.toNumber();
  if (n < 25) return "t1";
  if (n < 60) return "t2";
  if (n < 140) return "t3";
  if (n < 320) return "t4";
  if (n < 750) return "t5";
  return "t6";
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  return Math.round(
    (movementDate(toIso).getTime() - movementDate(fromIso).getTime()) / DAY_MS,
  );
}

function estimateNextDate(
  lastChargeIso: string,
  cadence: SubscriptionCadence,
  todayIso: string,
): string {
  const base = movementDate(lastChargeIso);
  if (cadence === "monthly") {
    const next = new Date(
      Date.UTC(
        base.getUTCFullYear(),
        base.getUTCMonth() + 1,
        Math.min(
          base.getUTCDate(),
          new Date(
            Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 2, 0),
          ).getUTCDate(),
        ),
      ),
    );
    return isoDay(next);
  }
  if (cadence === "quarterly") {
    const next = new Date(
      Date.UTC(
        base.getUTCFullYear(),
        base.getUTCMonth() + 3,
        Math.min(
          base.getUTCDate(),
          new Date(
            Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 4, 0),
          ).getUTCDate(),
        ),
      ),
    );
    return isoDay(next);
  }
  if (cadence === "semiannual") {
    const next = new Date(
      Date.UTC(
        base.getUTCFullYear(),
        base.getUTCMonth() + 6,
        Math.min(
          base.getUTCDate(),
          new Date(
            Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 7, 0),
          ).getUTCDate(),
        ),
      ),
    );
    return isoDay(next);
  }
  if (cadence === "annual") {
    const next = new Date(
      Date.UTC(
        base.getUTCFullYear() + 1,
        base.getUTCMonth(),
        Math.min(
          base.getUTCDate(),
          new Date(
            Date.UTC(base.getUTCFullYear() + 1, base.getUTCMonth() + 1, 0),
          ).getUTCDate(),
        ),
      ),
    );
    return isoDay(next);
  }
  const weekly = addDays(base, 7);
  return isoDay(weekly < movementDate(todayIso) ? addDays(base, 7) : weekly);
}

function cleanDisplayLabel(raw: string): string {
  const cleaned = stripBankNoise(raw);
  if (!cleaned) return "Cobrança recorrente";
  if (cleaned === cleaned.toUpperCase() && cleaned.length > 3) {
    return cleaned
      .toLowerCase()
      .replace(/(^|\s)\S/g, (ch) => ch.toUpperCase())
      .slice(0, 64);
  }
  return cleaned.slice(0, 64);
}

/**
 * Pure deterministic engine for Subscriptions, Recurring Services, Fixed Bills,
 * and Installment separation. Reuses canonical `resolveCashFlow` (respecting
 * net reversals and excluding transfers, bill payments, and investments).
 */
export function analyzeSubscriptions({
  rows,
  metadata,
  overrides = [],
  cardAccountsWithUpcomingBill = new Set<string>(),
  now = new Date(),
}: {
  rows: FinancialRecordWithOriginal[];
  metadata: ReadonlyMap<string, SubscriptionMovementMeta>;
  overrides?: SubscriptionOverrideInput[];
  cardAccountsWithUpcomingBill?: ReadonlySet<string>;
  now?: Date;
}): SubscriptionsAnalysis {
  const today = currentBrazilianDay(now);
  const todayIso = isoDay(today);
  const overrideBySig = new Map(overrides.map((o) => [o.signature, o]));

  const resolved = resolveCashFlow(rows);

  // Separate temporary installment purchases from permanent recurring candidates
  const installmentMap = new Map<string, InstallmentSeriesSummary>();
  type CandidateRow = {
    txId: string;
    date: string;
    amount: Decimal;
    currency: string;
    originalAmount: Decimal | null;
    originalCurrency: string | null;
    accountId: string;
    accountName: string;
    accountType: string;
    institution: string;
    connectionAvailable: boolean;
    accountCoverageThrough: string | null;
    rawLabel: string;
    normalizedKey: string;
    brand: BrandRule | null;
    effectiveCategory: string;
    originalCategory: string | null;
    billId: string | null;
  };

  // Track positive net expenses after confirmed refunds
  const netByTxId = new Map<string, Decimal>();
  for (const { row, entry } of resolved) {
    if (row.selected === false || !entry || entry.kind !== "expense") continue;
    const targetId = row.original?.id ?? row.id;
    const prev = netByTxId.get(targetId) ?? new Total(0);
    netByTxId.set(targetId, prev.plus(entry.amount));
  }

  const candidates: CandidateRow[] = [];

  for (const { row, entry, category } of resolved) {
    if (row.selected === false || !entry || entry.kind !== "expense") continue;
    // Skip reversal rows themselves (their net effect is already applied above)
    if (row.classification === "REVERSAL") continue;

    const netAmt = netByTxId.get(row.id) ?? new Total(entry.amount);
    // Fully refunded charge is excluded from active subscription detection!
    if (netAmt.lte(0)) continue;

    const meta = metadata.get(row.id);
    if (!meta) continue;
    const rawDesc = meta.merchantName || meta.description || category;
    const dayIso = isoDay(row.movementDate);

    // Temporary installments -> strictly separated, NEVER permanent subscriptions!
    if (meta.totalInstallments && meta.totalInstallments > 1) {
      const normInst =
        normalizedEvidence(stripBankNoise(rawDesc)) ??
        rawDesc.toLowerCase().trim();
      const key = `${row.accountId}|${normInst}|${meta.totalInstallments}`;
      const num = meta.installmentNumber ?? 1;
      const existing = installmentMap.get(key);
      if (
        !existing ||
        dayIso > existing.lastChargeDate ||
        num > existing.currentInstallment
      ) {
        const remaining = Math.max(0, meta.totalInstallments - num);
        const daysSince = daysBetweenIso(dayIso, todayIso);
        if (remaining > 0 && daysSince <= 65) {
          installmentMap.set(key, {
            key,
            label: cleanDisplayLabel(rawDesc),
            accountId: row.accountId,
            accountName: meta.accountName,
            institution: meta.institution,
            currency: row.currency ?? "BRL",
            installmentAmount: netAmt.toFixed(2),
            currentInstallment: num,
            totalInstallments: meta.totalInstallments,
            remainingInstallments: remaining,
            lastChargeDate: dayIso,
            estimatedNextDate: estimateNextDate(dayIso, "monthly", todayIso),
            latestTransactionId: row.id,
          });
        }
      }
      continue;
    }

    const stripped = stripBankNoise(rawDesc);
    const brand = matchBrand(rawDesc) ?? matchBrand(stripped);
    const normKey =
      brand?.key ?? normalizedEvidence(stripped) ?? stripped.toLowerCase();
    if (!normKey || normKey.length < 2) continue;

    if (!row.currency) continue;
    candidates.push({
      txId: row.id,
      date: dayIso,
      amount: netAmt,
      currency: row.currency,
      originalAmount: meta.originalAmount
        ? new Total(meta.originalAmount).abs()
        : null,
      originalCurrency: meta.originalCurrency ?? null,
      accountId: row.accountId,
      accountName: meta.accountName,
      accountType: meta.accountType,
      institution: meta.institution,
      connectionAvailable: meta.connectionAvailable,
      accountCoverageThrough: meta.accountCoverageThrough ?? null,
      rawLabel: rawDesc,
      normalizedKey: normKey,
      brand,
      effectiveCategory: category,
      originalCategory: meta.originalCategory,
      billId: meta.billId,
    });
  }

  // Group candidates by normalizedKey + currency first:
  // 1. Separate concurrent independent subscriptions on different accounts/cards
  //    (when accounts overlap in time or oscillate), while preserving clean
  //    sequential 1-time card switches in a single series.
  // 2. Within an account cluster, split into amount tiers ONLY when multiple
  //    distinct tiers (>25% apart) co-occur in the same billing month, so
  //    consecutive-month price increases stay in one series and preserve overrides.
  const byVendorCurrency = new Map<string, CandidateRow[]>();
  for (const c of candidates) {
    const baseKey = `${c.normalizedKey}|${c.currency}`;
    const list = byVendorCurrency.get(baseKey) ?? [];
    list.push(c);
    byVendorCurrency.set(baseKey, list);
  }

  const grouped = new Map<
    string,
    { baseKey: string; rows: CandidateRow[]; vendorGroupCount: number }
  >();

  for (const [baseKey, vendorRows] of byVendorCurrency.entries()) {
    const sortedVendor = [...vendorRows].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    const distinctAccounts = new Set(sortedVendor.map((r) => r.accountId));

    // Check if multi-account charges represent concurrent separate subscriptions
    // rather than a single clean sequential card migration
    let accountClusters: { scope: string; rows: CandidateRow[] }[];
    if (distinctAccounts.size <= 1) {
      accountClusters = [{ scope: "main", rows: sortedVendor }];
    } else {
      let transitions = 0;
      const monthsByAccount = new Map<string, Set<string>>();
      for (let i = 0; i < sortedVendor.length; i++) {
        const r = sortedVendor[i];
        const ym = r.date.slice(0, 7);
        const set = monthsByAccount.get(r.accountId) ?? new Set<string>();
        set.add(ym);
        monthsByAccount.set(r.accountId, set);
        if (i > 0 && r.accountId !== sortedVendor[i - 1].accountId) {
          transitions += 1;
        }
      }
      // Check for any month shared by 2+ accounts
      let hasOverlappingAccounts = false;
      const seenMonths = new Set<string>();
      for (const mSet of monthsByAccount.values()) {
        for (const ym of mSet) {
          if (seenMonths.has(ym)) {
            hasOverlappingAccounts = true;
            break;
          }
          seenMonths.add(ym);
        }
        if (hasOverlappingAccounts) break;
      }

      if (
        distinctAccounts.size === 2 &&
        transitions === 1 &&
        !hasOverlappingAccounts
      ) {
        // Clean sequential card switch -> keep together
        accountClusters = [{ scope: "main", rows: sortedVendor }];
      } else {
        // Concurrent independent subscriptions across accounts -> keep strictly separated!
        const perAcc = new Map<string, CandidateRow[]>();
        for (const r of sortedVendor) {
          const list = perAcc.get(r.accountId) ?? [];
          list.push(r);
          perAcc.set(r.accountId, list);
        }
        accountClusters = [...perAcc.entries()].map(([accId, rows]) => ({
          scope: `acc:${accId.slice(0, 8)}`,
          rows,
        }));
      }
    }

    const vendorSubgroups: { key: string; rows: CandidateRow[] }[] = [];
    for (const cluster of accountClusters) {
      const byMonth = new Map<string, CandidateRow[]>();
      for (const r of cluster.rows) {
        const ym = r.date.slice(0, 7);
        const list = byMonth.get(ym) ?? [];
        list.push(r);
        byMonth.set(ym, list);
      }
      let hasMultiTierInSameMonth = false;
      for (const monthList of byMonth.values()) {
        if (monthList.length < 2) continue;
        const minA = monthList.reduce(
          (m, r) => (r.amount.lt(m) ? r.amount : m),
          monthList[0].amount,
        );
        const maxA = monthList.reduce(
          (m, r) => (r.amount.gt(m) ? r.amount : m),
          monthList[0].amount,
        );
        if (minA.gt(0) && maxA.minus(minA).div(minA).gt(0.25)) {
          hasMultiTierInSameMonth = true;
          break;
        }
      }

      if (hasMultiTierInSameMonth) {
        const perTier = new Map<string, CandidateRow[]>();
        for (const r of cluster.rows) {
          const bucket = amountBucket(r.amount);
          const list = perTier.get(bucket) ?? [];
          list.push(r);
          perTier.set(bucket, list);
        }
        for (const [bucket, rows] of perTier.entries()) {
          const suffix =
            cluster.scope === "main" ? bucket : `${cluster.scope}|${bucket}`;
          vendorSubgroups.push({ key: `${baseKey}|${suffix}`, rows });
        }
      } else {
        vendorSubgroups.push({
          key: `${baseKey}|${cluster.scope}`,
          rows: cluster.rows,
        });
      }
    }

    for (const sg of vendorSubgroups) {
      grouped.set(sg.key, {
        baseKey,
        rows: sg.rows,
        vendorGroupCount: vendorSubgroups.length,
      });
    }
  }

  // Stable override lookup resilient to price-tier shifts and grouping transitions
  function resolveOverride(
    signature: string,
    baseKey: string,
    vendorGroupCount: number,
  ): SubscriptionOverrideInput | undefined {
    const exact = overrideBySig.get(signature);
    if (exact) return exact;
    if (vendorGroupCount === 1) {
      const legacyMain = overrideBySig.get(`sub:${baseKey}|main`);
      if (legacyMain) return legacyMain;
      const canonical = overrideBySig.get(`sub:${baseKey}`);
      if (canonical) return canonical;
      const prefix = `sub:${baseKey}|`;
      const matchingLegacy = overrides.filter((o) =>
        o.signature.startsWith(prefix),
      );
      if (matchingLegacy.length === 1) return matchingLegacy[0];
    }
    return undefined;
  }

  const active: DetectedSubscription[] = [];
  const possible: DetectedSubscription[] = [];
  const endedOrIgnored: DetectedSubscription[] = [];

  for (const [
    groupKey,
    { baseKey, rows: groupRows, vendorGroupCount },
  ] of grouped.entries()) {
    const sorted = [...groupRows].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1];
    const brand = latest.brand;
    const signature = `sub:${groupKey}`;
    const override = resolveOverride(signature, baseKey, vendorGroupCount);

    // Guard against everyday frequent non-recurring merchants (supermarkets, fuel, restaurants, etc.)
    const normCategory = normalizedEvidence(latest.effectiveCategory) ?? "";
    const isNonRecurringMerchant =
      !brand &&
      (NON_RECURRING_MERCHANT_RE.test(latest.rawLabel) ||
        NON_RECURRING_CATEGORIES.has(normCategory));

    // Separate potential duplicate charges ONLY within <= 3 days on the SAME account
    // with similar amount (<= 5% diff) so legitimate weekly subscriptions (7d) are
    // NEVER misclassified as duplicates!
    const duplicateDates: string[] = [];
    const dedupedTimeline: CandidateRow[] = [];
    for (const item of sorted) {
      const prev = dedupedTimeline[dedupedTimeline.length - 1];
      if (prev && prev.accountId === item.accountId) {
        const diffDays = daysBetweenIso(prev.date, item.date);
        const amountDiff = prev.amount
          .minus(item.amount)
          .abs()
          .div(Total.max(1, prev.amount))
          .toNumber();
        if (diffDays <= 3 && amountDiff <= 0.05) {
          duplicateDates.push(item.date);
          continue;
        }
      }
      dedupedTimeline.push(item);
    }

    const possibleDuplicate = duplicateDates.length > 0;
    const gaps: number[] = [];
    for (let i = 1; i < dedupedTimeline.length; i++) {
      gaps.push(
        daysBetweenIso(dedupedTimeline[i - 1].date, dedupedTimeline[i].date),
      );
    }

    const cadenceMatch = classifyIntervalCadence(gaps);
    const amounts = dedupedTimeline.map((r) => r.amount);
    const medianAmt = medianDecimal(amounts);
    const maxAmtDeviation = amounts.reduce((max, a) => {
      const dev = a
        .minus(medianAmt)
        .abs()
        .div(Total.max(1, medianAmt))
        .toNumber();
      return Math.max(max, dev);
    }, 0);

    // Check if non-brand group mixes multiple unrelated accounts without sequential card switch
    const uniqueAccounts = new Set(dedupedTimeline.map((r) => r.accountId));
    let cardChangeDetected = false;
    let previousAccountName: string | null = null;
    if (uniqueAccounts.size === 2 && dedupedTimeline.length >= 2) {
      // Check if it transitioned cleanly (not oscillating back and forth)
      let transitions = 0;
      for (let i = 1; i < dedupedTimeline.length; i++) {
        if (dedupedTimeline[i].accountId !== dedupedTimeline[i - 1].accountId) {
          transitions += 1;
          previousAccountName = dedupedTimeline[i - 1].accountName;
        }
      }
      if (transitions === 1) {
        cardChangeDetected = true;
      } else if (!brand && !override) {
        // Oscillating across accounts without known brand -> unlikely single subscription
        continue;
      }
    } else if (uniqueAccounts.size > 2 && !brand && !override) {
      continue;
    }

    // Decide whether this group qualifies as active/detected vs possible vs rejected
    let cadence: SubscriptionCadence = "monthly";
    let cadenceConfirmed = false;
    let confidence: SubscriptionConfidence = "low";
    let qualified = false;

    if (dedupedTimeline.length >= 2 && cadenceMatch) {
      cadence = cadenceMatch.cadence;
      if (isNonRecurringMerchant && !override) {
        // Require strict regularity AND very stable amount (<= 5% variance) for supermarket/restaurant-like names
        if (
          dedupedTimeline.length >= 3 &&
          cadenceMatch.regular &&
          maxAmtDeviation <= 0.05
        ) {
          cadenceConfirmed = true;
          confidence = "medium";
          qualified = true;
        }
      } else if (brand) {
        cadenceConfirmed = cadenceMatch.regular || dedupedTimeline.length >= 2;
        confidence =
          dedupedTimeline.length >= 3 && cadenceMatch.regular
            ? "high"
            : "medium";
        qualified = true;
      } else {
        // Unknown merchant detected purely by reliable historical pattern
        const strongPattern =
          dedupedTimeline.length >= 3 &&
          cadenceMatch.regular &&
          maxAmtDeviation <= 0.3;
        const isShortCadence =
          cadenceMatch.cadence === "monthly" ||
          cadenceMatch.cadence === "weekly";
        const dayOfMonthDiff =
          dedupedTimeline.length === 2
            ? Math.abs(
                Number(dedupedTimeline[0].date.slice(8, 10)) -
                  Number(dedupedTimeline[1].date.slice(8, 10)),
              )
            : 99;
        // Avoid coincidental 2-charge semiannual/quarterly false positives on unknown merchants
        const emergingPattern =
          dedupedTimeline.length === 2 &&
          cadenceMatch.regular &&
          (isShortCadence
            ? maxAmtDeviation <= 0.15
            : maxAmtDeviation <= 0.03 && dayOfMonthDiff <= 3);
        if (strongPattern) {
          cadenceConfirmed = true;
          confidence = "high";
          qualified = true;
        } else if (emergingPattern) {
          cadenceConfirmed = false;
          confidence = "low";
          qualified = true;
        }
      }
    } else if (
      dedupedTimeline.length === 1 &&
      brand &&
      !isNonRecurringMerchant
    ) {
      // Single observed charge of a known digital subscription brand:
      // NEVER infer annual cadence solely from a high amount; only use "annual"
      // when the statement description explicitly mentions an annual plan!
      const explicitAnnual = /\b(anual|annual|yearly|12\s*meses)\b/i.test(
        latest.rawLabel,
      );
      cadence = explicitAnnual ? "annual" : "monthly";
      cadenceConfirmed = false;
      confidence = "low";
      qualified = true;
    }

    if (!qualified && !override) continue;

    // Apply user overrides (preserved across syncs!)
    const effectiveCadence = (override?.cadenceOverride ??
      cadence) as SubscriptionCadence;
    const detectedKind: SubscriptionCategoryKind =
      brand?.kind ??
      (normCategory.includes("assinat")
        ? "digital_subscription"
        : normCategory.includes("moradia") || normCategory.includes("contas")
          ? "fixed_bill"
          : "recurring_service");
    const effectiveKind = (override?.categoryKind ??
      detectedKind) as SubscriptionCategoryKind;

    const detectedName = brand
      ? brand.label
      : cleanDisplayLabel(latest.rawLabel);
    const displayName = override?.customName?.trim() || detectedName;

    const nextExpectedDate = estimateNextDate(
      latest.date,
      effectiveCadence,
      todayIso,
    );
    const daysUntilNext = daysBetweenIso(todayIso, nextExpectedDate);
    const cycleLen = cadenceDays(effectiveCadence);
    // Coverage-aware overdue & possibly_ended detection: never mark overdue/ended
    // beyond the date actually covered by the account's transaction checkpoint!
    const effectiveCoverageIso =
      latest.accountCoverageThrough && latest.accountCoverageThrough < todayIso
        ? latest.accountCoverageThrough
        : todayIso;
    const daysSinceLastCovered = daysBetweenIso(
      latest.date,
      effectiveCoverageIso,
    );
    const daysPastExpectedCovered = daysBetweenIso(
      nextExpectedDate,
      effectiveCoverageIso,
    );

    // State resolution: NEVER automatically declare cancelled!
    let state: SubscriptionState;
    if (override?.statusOverride === "ignored") {
      state = "ignored";
    } else if (override?.statusOverride === "ended") {
      state = "ended_by_user";
    } else if (override?.statusOverride === "confirmed") {
      if (daysUntilNext >= 0 && daysUntilNext <= 7) state = "expected_soon";
      else if (
        daysSinceLastCovered > cycleLen * 2.2 &&
        latest.connectionAvailable
      )
        state = "possibly_ended";
      else if (daysPastExpectedCovered > 5) state = "not_yet_observed";
      else state = "confirmed";
    } else if (!cadenceConfirmed || confidence === "low") {
      state = "possible";
    } else if (
      daysSinceLastCovered > cycleLen * 2.2 &&
      latest.connectionAvailable
    ) {
      state = "possibly_ended";
    } else if (daysPastExpectedCovered > 5) {
      state = "not_yet_observed";
    } else if (daysUntilNext >= 0 && daysUntilNext <= 7) {
      state = "expected_soon";
    } else {
      state = "detected";
    }

    // Detect price change between last two distinct cycles (>= 3% and >= R$ 1)
    let priceChange: DetectedSubscription["priceChange"] = null;
    const prevCycle =
      dedupedTimeline.length >= 2
        ? dedupedTimeline[dedupedTimeline.length - 2]
        : null;
    if (prevCycle && prevCycle.amount.gt(0)) {
      const delta = latest.amount.minus(prevCycle.amount);
      const absDelta = delta.abs();
      const pct = delta.div(prevCycle.amount).times(100).toNumber();
      if (absDelta.gte(1) && Math.abs(pct) >= 3) {
        // Differentiate true vendor price change vs foreign-exchange variation
        const isFxOnly =
          Boolean(latest.originalCurrency) &&
          latest.originalCurrency === prevCycle.originalCurrency &&
          latest.originalAmount !== null &&
          prevCycle.originalAmount !== null &&
          prevCycle.originalAmount.gt(0) &&
          latest.originalAmount
            .minus(prevCycle.originalAmount)
            .abs()
            .div(prevCycle.originalAmount)
            .lt(0.02);
        priceChange = {
          previous: prevCycle.amount.toFixed(2),
          current: latest.amount.toFixed(2),
          delta: delta.toFixed(2),
          percent: Math.round(pct * 10) / 10,
          direction: delta.gt(0) ? "increase" : "decrease",
          reason: isFxOnly ? "fx_variation" : "price_change",
        };
      }
    }

    const monthlyEq = latest.amount.times(monthlyFactor(effectiveCadence));
    const annualEq = monthlyEq.times(12);
    const firstDate = dedupedTimeline[0].date;
    const isNew =
      daysBetweenIso(firstDate, todayIso) <= 35 && dedupedTimeline.length <= 2;

    const item: DetectedSubscription = {
      signature,
      displayName,
      detectedName,
      brandKey: brand?.key ?? null,
      iconKey:
        brand?.icon ?? (effectiveKind === "fixed_bill" ? "zap" : "repeat"),
      categoryKind: effectiveKind,
      cadence: effectiveCadence,
      cadenceConfirmed,
      state,
      confidence,
      currency: latest.currency,
      originalCurrency: latest.originalCurrency,
      originalLastAmount: latest.originalAmount
        ? latest.originalAmount.toFixed(2)
        : null,
      lastAmount: latest.amount.toFixed(2),
      previousAmount: prevCycle ? prevCycle.amount.toFixed(2) : null,
      typicalAmount: medianAmt.toFixed(2),
      monthlyEquivalent: monthlyEq.toFixed(2),
      annualEquivalent: annualEq.toFixed(2),
      priceChange,
      lastChargeDate: latest.date,
      nextExpectedDate:
        state === "ended_by_user" || state === "ignored"
          ? null
          : nextExpectedDate,
      daysUntilNext:
        state === "ended_by_user" || state === "ignored" ? null : daysUntilNext,
      accountId: latest.accountId,
      accountName: latest.accountName,
      accountType: latest.accountType,
      institution: latest.institution,
      cardChangeDetected,
      previousAccountName,
      possibleDuplicate,
      duplicateDates,
      isNew,
      chargeCount: sorted.length,
      hasOverride: Boolean(override),
      note: override?.note ?? null,
      charges: sorted
        .slice()
        .reverse()
        .map((c) => ({
          transactionId: c.txId,
          date: c.date,
          amount: c.amount.toFixed(2),
          currency: c.currency,
          accountId: c.accountId,
          accountName: c.accountName,
          accountType: c.accountType,
          institution: c.institution,
          description: c.rawLabel,
        })),
    };

    if (
      state === "ignored" ||
      state === "ended_by_user" ||
      state === "possibly_ended"
    ) {
      endedOrIgnored.push(item);
    } else if (state === "possible") {
      possible.push(item);
    } else {
      active.push(item);
    }
  }

  active.sort((a, b) =>
    new Total(b.monthlyEquivalent).cmp(a.monthlyEquivalent),
  );
  possible.sort((a, b) => new Total(b.lastAmount).cmp(a.lastAmount));
  endedOrIgnored.sort((a, b) =>
    b.lastChargeDate.localeCompare(a.lastChargeDate),
  );

  const installments = [...installmentMap.values()].sort((a, b) =>
    new Total(b.installmentAmount).cmp(a.installmentAmount),
  );

  // Separate equivalent monthly/annual totals in BRL
  let digitalMonthly = new Total(0);
  let otherRecurringMonthly = new Total(0);
  let installmentsMonthly = new Total(0);
  let digitalCount = 0;

  for (const sub of active) {
    if (sub.currency !== "BRL") continue;
    if (sub.categoryKind === "digital_subscription") {
      digitalMonthly = digitalMonthly.plus(sub.monthlyEquivalent);
      digitalCount += 1;
    } else {
      otherRecurringMonthly = otherRecurringMonthly.plus(sub.monthlyEquivalent);
    }
  }

  for (const inst of installments) {
    if (inst.currency !== "BRL") continue;
    installmentsMonthly = installmentsMonthly.plus(inst.installmentAmount);
  }

  const totalRecurringMonthly = digitalMonthly.plus(otherRecurringMonthly);

  // Upcoming charges calendar (next 30 days)
  const upcomingCharges: UpcomingChargeItem[] = active
    .filter(
      (s) =>
        s.nextExpectedDate !== null &&
        s.daysUntilNext !== null &&
        s.daysUntilNext >= 0 &&
        s.daysUntilNext <= 30,
    )
    .map((s) => ({
      signature: s.signature,
      displayName: s.displayName,
      categoryKind: s.categoryKind,
      cadence: s.cadence,
      estimatedDate: s.nextExpectedDate!,
      estimatedAmount: s.lastAmount,
      currency: s.currency,
      accountId: s.accountId,
      accountName: s.accountName,
      accountType: s.accountType,
      iconKey: s.iconKey,
      alreadyBilledOnCard:
        s.accountType === "CREDIT" &&
        cardAccountsWithUpcomingBill.has(s.accountId),
    }))
    .sort((a, b) => a.estimatedDate.localeCompare(b.estimatedDate));

  const activeTransactionIds = [
    ...new Set(active.flatMap((s) => s.charges.map((c) => c.transactionId))),
  ];

  const upcomingNext30DaysTotal = upcomingCharges
    .filter((u) => u.currency === "BRL")
    .reduce((sum, u) => sum.plus(u.estimatedAmount), new Total(0));

  const nonBilledUpcomingTotal = upcomingCharges
    .filter((u) => u.currency === "BRL" && !u.alreadyBilledOnCard)
    .reduce((sum, u) => sum.plus(u.estimatedAmount), new Total(0));

  return {
    active,
    possible,
    endedOrIgnored,
    installments,
    upcomingCharges,
    activeTransactionIds,
    digitalMonthlyEquivalent: digitalMonthly.toFixed(2),
    digitalAnnualEquivalent: digitalMonthly.times(12).toFixed(2),
    otherRecurringMonthlyEquivalent: otherRecurringMonthly.toFixed(2),
    otherRecurringAnnualEquivalent: otherRecurringMonthly.times(12).toFixed(2),
    installmentsMonthlyTotal: installmentsMonthly.toFixed(2),
    totalRecurringMonthlyEquivalent: totalRecurringMonthly.toFixed(2),
    totalRecurringAnnualEquivalent: totalRecurringMonthly.times(12).toFixed(2),
    activeCount: active.length,
    digitalCount,
    priceChangesCount: active.filter((s) => s.priceChange !== null).length,
    upcomingNext30DaysCount: upcomingCharges.length,
    upcomingNext30DaysTotal: upcomingNext30DaysTotal.toFixed(2),
    nonBilledUpcomingTotal: nonBilledUpcomingTotal.toFixed(2),
    referenceDate: todayIso,
  };
}

/**
 * Deterministic Nance insights for subscriptions & recurrences (Section 9).
 * Never declares fraud from an unusual pattern alone, never claims a service is
 * unused (bank history cannot prove usage), and distinguishes annualized averages
 * from actual cash disbursements.
 */
export function buildSubscriptionInsights(
  analysis: SubscriptionsAnalysis,
  observedMonthlyExpense: string | null,
): IntelligenceInsight[] {
  const insights: IntelligenceInsight[] = [];
  const ref = analysis.referenceDate;

  // 1. Price increase/decrease detected
  const priceChanged = analysis.active
    .filter((s) => s.priceChange !== null && s.currency === "BRL")
    .slice(0, 2);
  for (const sub of priceChanged) {
    const pc = sub.priceChange!;
    const increased = pc.direction === "increase";
    insights.push({
      key: `sub-price:${sub.signature}:${sub.lastChargeDate}`,
      kind: "financial",
      title: increased
        ? `O valor de ${sub.displayName} aumentou`
        : `O valor de ${sub.displayName} reduziu`,
      reason: `Nance observou uma variação de ${pc.percent > 0 ? `+${pc.percent}` : pc.percent}% na última cobrança de ${sub.displayName} em relação ao ciclo anterior.`,
      evidence: [
        { label: "Última cobrança", value: pc.current, unit: "money" },
        { label: "Ciclo anterior", value: pc.previous, unit: "money" },
      ],
      comparison: `Periodicidade ${subscriptionCadenceLabels[sub.cadence].toLowerCase()} em ${sub.accountName}.`,
      coverage:
        "Baseado nas duas últimas cobranças efetivadas e livres de estorno.",
      reference: ref,
      href: "/app/assinaturas",
      action: "Conferir assinaturas",
    });
  }

  // 2. Apparent duplicate charge (NEVER claim fraud!)
  const dup = analysis.active.find((s) => s.possibleDuplicate);
  if (dup) {
    insights.push({
      key: `sub-dup:${dup.signature}:${dup.duplicateDates[0] ?? dup.lastChargeDate}`,
      kind: "quality",
      title: `Possível cobrança repetida em ${dup.displayName}`,
      reason: `Foram identificadas cobranças de valor semelhante para ${dup.displayName} em intervalo curto sem estorno vinculado. Vale conferir se houve renovação adicional ou cobrança em duplicidade.`,
      evidence: [
        { label: "Valor observado", value: dup.lastAmount, unit: "money" },
        { label: "Conta ou cartão", value: dup.accountName },
      ],
      comparison: "Intervalo inferior a 7 dias entre cobranças semelhantes.",
      coverage: "Análise determinística sobre movimentações efetivadas.",
      reference: ref,
      href: "/app/assinaturas",
      action: "Revisar cobranças",
    });
  }

  // 3. Card change detected
  const switched = analysis.active.find((s) => s.cardChangeDetected);
  if (switched) {
    insights.push({
      key: `sub-card:${switched.signature}:${switched.accountId}`,
      kind: "financial",
      title: `${switched.displayName} mudou de meio de cobrança`,
      reason: `A cobrança mais recente de ${switched.displayName} apareceu em ${switched.accountName}${switched.previousAccountName ? ` (antes em ${switched.previousAccountName})` : ""}.`,
      evidence: [
        { label: "Último valor", value: switched.lastAmount, unit: "money" },
        { label: "Meio atual", value: switched.accountName },
      ],
      comparison: "Histórico recente da recorrência entre contas/cartões.",
      coverage: "Reconhecido por continuidade do serviço e faixa de valor.",
      reference: ref,
      href: "/app/assinaturas",
      action: "Ver histórico da assinatura",
    });
  }

  // 4. New recurring charge
  const newest = analysis.active.find((s) => s.isNew && s.currency === "BRL");
  if (newest) {
    insights.push({
      key: `sub-new:${newest.signature}`,
      kind: "financial",
      title: `Nance identificou uma nova recorrência: ${newest.displayName}`,
      reason: `Uma cobrança recorrente recente foi detectada em ${newest.accountName} com custo mensal equivalente estimado abaixo.`,
      evidence: [
        {
          label: "Custo mensal equivalente",
          value: newest.monthlyEquivalent,
          unit: "money",
        },
        {
          label: "Periodicidade",
          value: subscriptionCadenceLabels[newest.cadence],
        },
      ],
      comparison: "Detectada nos últimos 35 dias.",
      coverage: "Você pode confirmar, renomear ou ignorar esta detecção.",
      reference: ref,
      href: "/app/assinaturas",
      action: "Abrir assinaturas",
    });
  }

  // 5. High recurring concentration against monthly expenses
  if (
    observedMonthlyExpense &&
    new Total(observedMonthlyExpense).gt(0) &&
    new Total(analysis.totalRecurringMonthlyEquivalent).gt(0)
  ) {
    const share = new Total(analysis.totalRecurringMonthlyEquivalent)
      .div(observedMonthlyExpense)
      .times(100);
    if (share.gte(35)) {
      insights.push({
        key: `sub-concentration:${ref.slice(0, 7)}`,
        kind: "financial",
        title: "Gastos recorrentes concentram parcela relevante do seu mês",
        reason: `Assinaturas e contas recorrentes equivalem a ${Math.round(share.toNumber())}% da sua média mensal de despesas observadas.`,
        evidence: [
          {
            label: "Equivalente mensal recorrente",
            value: analysis.totalRecurringMonthlyEquivalent,
            unit: "money",
          },
          {
            label: "Equivalente anual estimado",
            value: analysis.totalRecurringAnnualEquivalent,
            unit: "money",
          },
        ],
        comparison:
          "Equivalente mensalizado (incluindo rateio de anuais) sobre despesa média observada.",
        coverage: "Parcelas temporárias são mantidas fora deste percentual.",
        reference: ref,
        href: "/app/assinaturas",
        action: "Revisar recorrências",
      });
    }
  }

  return insights;
}
