import { investmentClassLabel } from "@/domain/finance/investments.mts";

const subtypes = new Map([
  ["TREASURY", "Tesouro Direto"],
  ["DEBENTURES", "Debêntures"],
  ["RETIREMENT", "Previdência"],
  ["INVESTMENT_FUND", "Fundo de investimento"],
  ["STOCK_FUND", "Fundo de ações"],
  ["MULTIMARKET_FUND", "Fundo multimercado"],
  ["EXCHANGE_FUND", "Fundo cambial"],
  ["FIXED_INCOME_FUND", "Fundo de renda fixa"],
  ["FIP_FUND", "FIP"],
  ["OFFSHORE_FUND", "Fundo no exterior"],
  ["ETF_FUND", "Fundo de ETFs"],
  ["STOCK", "Ações"],
  ["REAL_ESTATE_FUND", "Fundo imobiliário"],
  ["DERIVATIVES", "Derivativos"],
  ["OPTION", "Opções"],
  ["STRUCTURED_NOTE", "Nota estruturada"],
]);

export function assetClass(type: string, subtype: string | null) {
  const label = investmentClassLabel(type);
  return subtype ? `${label} · ${subtypes.get(subtype) ?? subtype}` : label;
}

const states = new Map([
  ["ACTIVE", "Ativa"],
  ["PENDING", "Em liquidação"],
  ["TOTAL_WITHDRAWAL", "Resgate total"],
]);

export function positionStatus(status: string | null) {
  return status ? (states.get(status) ?? status) : null;
}

const sourceTypes = new Map([
  ["BUY", "Aplicação informada"],
  ["SELL", "Resgate informado"],
  ["INTEREST", "Rendimento informado"],
  ["AMORTIZATION", "Amortização de principal"],
  ["TAX", "Tributo informado"],
  ["TRANSFER", "Transferência entre investimentos"],
]);

export function investmentMovementLabel(type: string, classification: string) {
  if (classification === "INVESTMENT_APPLICATION")
    return "Aplicação de capital";
  if (classification === "INVESTMENT_REDEMPTION") return "Resgate de capital";
  return sourceTypes.get(type) ?? "Movimentação sem classificação";
}

const numberFormatter = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 12,
});

export function quantityLabel(value: { toString(): string } | null) {
  return value
    ? numberFormatter.format(value.toString() as unknown as number)
    : null;
}

export function rateLabel(value: { toString(): string } | null) {
  const formatted = quantityLabel(value);
  return formatted === null ? null : `${formatted}%`;
}

const connectionStates = {
  AVAILABLE: null,
  STALE: "Conexão desatualizada",
  UNKNOWN: "Atualização da conexão não confirmada",
  UNAVAILABLE: "Conexão indisponível",
  ERROR: "Conexão com falha",
  EXPIRED: "Autorização expirada",
} as const;

export function connectionStatus(connection: {
  availability: keyof typeof connectionStates;
  consentExpiresAt: Date | null;
}) {
  if (connection.consentExpiresAt && connection.consentExpiresAt <= new Date())
    return connectionStates.EXPIRED;
  return connectionStates[connection.availability];
}
