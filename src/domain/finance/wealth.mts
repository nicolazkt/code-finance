import { Decimal } from "decimal.js";
import { partialBrl } from "./dashboard.mts";

const Total = Decimal.clone({ precision: 48 });

export type BalanceInvestmentTreatment = "INCLUDES" | "EXCLUDES";

type Amount = Parameters<typeof partialBrl>[0][number];
type Asset = Amount & { connectionId: string; date: Date | null };
type BankAsset = Asset & { treatment: BalanceInvestmentTreatment | null };

export function estimateNetWealth(
  accounts: BankAsset[],
  positions: Asset[],
  registeredObligations: Amount[],
) {
  const connections = new Map<string, BankAsset[]>();
  for (const account of accounts) {
    const group = connections.get(account.connectionId) ?? [];
    group.push(account);
    connections.set(account.connectionId, group);
  }

  const includedAccounts = accounts.filter(
    (row) => row.currency === "BRL" && row.amount !== null,
  );
  const ambiguous = new Set<string>();
  let foldedPositions = 0;
  const includedPositions = positions.filter((row) => {
    if (row.currency !== "BRL" || row.amount === null) return false;
    const bank = connections.get(row.connectionId) ?? [];
    const comparableBank = bank.filter(
      (account) => account.currency === "BRL" && account.amount !== null,
    );
    if (bank.length === 1 && comparableBank[0]?.treatment === "INCLUDES") {
      foldedPositions++;
      return false;
    }
    if (comparableBank.some((account) => account.treatment !== "EXCLUDES"))
      ambiguous.add(row.connectionId);
    return true;
  });

  const assets = [...includedAccounts, ...includedPositions];
  const obligations = partialBrl(
    registeredObligations.map((row) => ({
      ...row,
      amount:
        row.amount !== null && new Total(row.amount.toString()).gte(0)
          ? row.amount
          : null,
    })),
  );
  const dates = assets
    .flatMap((row) => (row.date ? [row.date] : []))
    .sort((left, right) => left.getTime() - right.getTime());
  const total = partialBrl(assets).value;

  return {
    value:
      ambiguous.size === 0 && total !== null
        ? new Total(total).minus(obligations.value ?? 0).toFixed()
        : null,
    assetsTotal: ambiguous.size === 0 ? total : null,
    ambiguousConnections: ambiguous.size,
    foldedPositions,
    obligations,
    dateFrom: dates[0] ?? null,
    dateTo: dates.at(-1) ?? null,
    undated: assets.length - dates.length,
  };
}
