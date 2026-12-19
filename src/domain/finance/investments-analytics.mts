import { Decimal } from "decimal.js";
import { addDays, isoDay } from "./values.mts";

const Calc = Decimal.clone({ precision: 32 });

export type InvestmentMovementEvidence = {
  movementDate: Date;
  originalType: string | null;
  movementType: string | null;
  currency: string | null;
  amount: { toString(): string } | string | null;
  netAmount: { toString(): string } | string | null;
};

export type InvestmentPositionAnalyticsInput = {
  id: string;
  name: string;
  institution: string;
  type: string | null;
  subtype: string | null;
  currency: string | null;
  balance: { toString(): string } | string | null;
  amountOriginal?: { toString(): string } | string | null;
  amountProfit?: { toString(): string } | string | null;
  amountWithdrawal?: { toString(): string } | string | null;
  liquidityCondition?: string | null;
  dueDate?: Date | null;
  positionDate?: Date | null;
  indexer?: string | null;
  contractedRate?: { toString(): string } | string | null;
  fixedAnnualRate?: { toString(): string } | string | null;
  observedTwelveMonthRate?: { toString(): string } | string | null;
  movements?: InvestmentMovementEvidence[];
};

export type AllocationSlice = {
  key: string;
  label: string;
  amount: string;
  percent: number;
  count: number;
};

export type MaturityBucketKey =
  "upTo90Days" | "upTo12Months" | "over12Months" | "noMaturity";

export type MaturityItem = {
  id: string;
  name: string;
  institution: string;
  dueDateIso: string;
  daysRemaining: number;
  balance: string;
  bucket: Exclude<MaturityBucketKey, "noMaturity">;
};

export type CapitalSource = "movements" | "original_amount" | "unavailable";

export type InvestmentsAnalyticsSummary = {
  currency: "BRL";
  totalBalance: string | null;
  includedPositions: number;
  totalPositions: number;
  foreignCurrencyPositions: number;
  /** Capital aportado e resgatado observados */
  capitalSource: CapitalSource;
  contributedTotal: string | null;
  redeemedTotal: string | null;
  netInvestedCapital: string | null;
  capitalCoverageCount: number;
  /** Ganho/perda efetivo e rentabilidade descontando aportes */
  nominalGain: string | null;
  returnPercent: number | null;
  returnMethodology:
    "modified_dietz" | "original_capital" | "provider_profit" | "unavailable";
  returnLimitationNote: string;
  /** Distribuição */
  byClass: AllocationSlice[];
  byInstitution: AllocationSlice[];
  /** Concentração */
  concentration: {
    hhi: number | null;
    level: "diversified" | "moderate" | "concentrated" | "unavailable";
    topAsset: { name: string; amount: string; percent: number } | null;
    topInstitution: { name: string; amount: string; percent: number } | null;
  };
  /** Liquidez */
  liquidity: {
    immediateAmount: string;
    atMaturityAmount: string;
    toConfirmAmount: string;
    immediatePercent: number;
  };
  /** Vencimentos */
  maturities: {
    buckets: Record<MaturityBucketKey, { count: number; amount: string }>;
    upcoming: MaturityItem[];
  };
};

const CLASS_LABELS: Record<string, string> = {
  FIXED_INCOME: "Renda fixa",
  MUTUAL_FUND: "Fundos",
  EQUITY: "Ações e FIIs",
  ETF: "ETFs",
  SECURITY: "Previdência",
  COE: "COE",
};

function toDecimal(
  value: { toString(): string } | string | null | undefined,
): Decimal | null {
  if (value === null || value === undefined) return null;
  const s = value.toString().trim();
  if (!s) return null;
  try {
    const d = new Calc(s);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

function classLabel(type: string | null): { key: string; label: string } {
  const key = (type ?? "OTHER").toUpperCase();
  return { key, label: CLASS_LABELS[key] ?? "Outros ativos" };
}

function classifyMovement(m: InvestmentMovementEvidence): "in" | "out" | null {
  const orig = (m.originalType ?? "").toUpperCase();
  const dir = (m.movementType ?? "").toUpperCase();
  if (orig === "BUY" || orig === "APPLICATION" || orig === "DEPOSIT") {
    return "in";
  }
  if (
    orig === "SELL" ||
    orig === "WITHDRAWAL" ||
    orig === "REDEMPTION" ||
    orig === "AMORTIZATION"
  ) {
    return "out";
  }
  if (orig === "TAX" || orig === "INTEREST" || orig === "TRANSFER") {
    return null;
  }
  if (dir === "CREDIT") return "in";
  if (dir === "DEBIT") return "out";
  return null;
}

/**
 * Pure domain analytics engine for Investments 2.0.
 * Never invents historical values and never counts contributions as returns.
 */
export function analyzeInvestmentsPortfolio(input: {
  positions: InvestmentPositionAnalyticsInput[];
  today: Date;
}): InvestmentsAnalyticsSummary {
  const { positions, today } = input;
  const todayIso = isoDay(today);
  const in90DaysIso = isoDay(addDays(today, 90));
  const in365DaysIso = isoDay(addDays(today, 365));

  const brlPositions: Array<
    InvestmentPositionAnalyticsInput & { decBalance: Decimal }
  > = [];
  let foreignCurrencyPositions = 0;

  for (const pos of positions) {
    const cur = (pos.currency ?? "").toUpperCase();
    if (cur && cur !== "BRL") {
      foreignCurrencyPositions += 1;
      continue;
    }
    const bal = toDecimal(pos.balance);
    if (bal && cur === "BRL") {
      brlPositions.push({ ...pos, decBalance: bal });
    }
  }

  let totalBalanceDec = new Calc(0);
  for (const p of brlPositions) {
    totalBalanceDec = totalBalanceDec.plus(p.decBalance);
  }

  const hasTotal = brlPositions.length > 0;
  const totalBalance = hasTotal ? totalBalanceDec.toFixed(2) : null;

  // 1. Capital aportado, resgatado e retorno (descontando aportes)
  let movContributed = new Calc(0);
  let movRedeemed = new Calc(0);
  let positionsWithMovements = 0;
  const allDatedFlows: Array<{ date: Date; signed: Decimal }> = [];

  let origCapital = new Calc(0);
  let positionsWithOriginal = 0;

  let providerProfit = new Calc(0);
  let positionsWithProfit = 0;

  for (const p of brlPositions) {
    const movs = (p.movements ?? []).filter(
      (m) => !m.currency || m.currency.toUpperCase() === "BRL",
    );
    let hasPositionFlow = false;
    for (const m of movs) {
      const kind = classifyMovement(m);
      if (!kind) continue;
      const val = toDecimal(m.netAmount) ?? toDecimal(m.amount);
      if (!val || val.isZero()) continue;
      const absVal = val.abs();
      hasPositionFlow = true;
      if (kind === "in") {
        movContributed = movContributed.plus(absVal);
        allDatedFlows.push({ date: m.movementDate, signed: absVal });
      } else {
        movRedeemed = movRedeemed.plus(absVal);
        allDatedFlows.push({ date: m.movementDate, signed: absVal.negated() });
      }
    }
    if (hasPositionFlow) positionsWithMovements += 1;

    const orig = toDecimal(p.amountOriginal);
    if (orig && orig.gt(0)) {
      origCapital = origCapital.plus(orig);
      positionsWithOriginal += 1;
    }

    const prof = toDecimal(p.amountProfit);
    if (prof) {
      providerProfit = providerProfit.plus(prof);
      positionsWithProfit += 1;
    }
  }

  let capitalSource: CapitalSource = "unavailable";
  let contributedTotal: string | null = null;
  let redeemedTotal: string | null = null;
  let netInvestedCapital: string | null = null;
  let capitalCoverageCount = 0;

  let nominalGain: string | null = null;
  let returnPercent: number | null = null;
  let returnMethodology: InvestmentsAnalyticsSummary["returnMethodology"] =
    "unavailable";
  let returnLimitationNote =
    "Ainda não há histórico completo de aportes e resgates importado pela instituição para calcular rentabilidade descontando fluxos.";

  if (
    hasTotal &&
    positionsWithMovements > 0 &&
    positionsWithMovements === brlPositions.length &&
    movContributed.gt(0)
  ) {
    capitalSource = "movements";
    capitalCoverageCount = positionsWithMovements;
    contributedTotal = movContributed.toFixed(2);
    redeemedTotal = movRedeemed.toFixed(2);
    const netCap = movContributed.minus(movRedeemed);
    netInvestedCapital = netCap.toFixed(2);

    const gainDec = totalBalanceDec.minus(netCap);
    nominalGain = gainDec.toFixed(2);

    // Modified Dietz weighting across observed cash-flow dates
    const sortedFlows = [...allDatedFlows].sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    );
    const firstMs = sortedFlows[0]!.date.getTime();
    const endMs = Math.max(today.getTime(), firstMs + 86_400_000);
    const spanMs = Math.max(86_400_000, endMs - firstMs);

    let weightedCapital = new Calc(0);
    for (const f of sortedFlows) {
      const weight = Math.max(
        0,
        Math.min(1, (endMs - f.date.getTime()) / spanMs),
      );
      weightedCapital = weightedCapital.plus(f.signed.times(weight));
    }

    const denom = weightedCapital.gt(0) ? weightedCapital : netCap;
    if (denom.gt(0)) {
      returnPercent = Number(
        gainDec.div(denom).times(100).toDecimalPlaces(2).toString(),
      );
      returnMethodology = "modified_dietz";
      returnLimitationNote =
        "Rentabilidade estimada pelo método Modified Dietz sobre as movimentações importadas, descontando o efeito dos aportes e resgates.";
    }
  } else if (hasTotal && positionsWithOriginal > 0) {
    capitalSource = "original_amount";
    capitalCoverageCount = positionsWithOriginal;
    contributedTotal = origCapital.toFixed(2);
    redeemedTotal = positionsWithMovements > 0 ? movRedeemed.toFixed(2) : null;
    netInvestedCapital = origCapital.toFixed(2);

    // Only compute portfolio gain/return when ALL included BRL positions have amountOriginal
    if (positionsWithOriginal === brlPositions.length && origCapital.gt(0)) {
      const gainDec = totalBalanceDec.minus(origCapital);
      nominalGain = gainDec.toFixed(2);
      returnPercent = Number(
        gainDec.div(origCapital).times(100).toDecimalPlaces(2).toString(),
      );
      returnMethodology = "original_capital";
      returnLimitationNote =
        "Calculado pela diferença entre o saldo atual e o valor original aplicado (amountOriginal). Aportes ou resgates parciais não detalhados pela instituição podem afetar a precisão.";
    } else {
      returnLimitationNote = `Apenas ${positionsWithOriginal} de ${brlPositions.length} posições em reais informam valor original aplicado; o retorno consolidado exige cobertura completa para evitar distorção.`;
    }
  } else if (hasTotal && positionsWithProfit === brlPositions.length) {
    nominalGain = providerProfit.toFixed(2);
    const impliedBase = totalBalanceDec.minus(providerProfit);
    if (impliedBase.gt(0)) {
      returnPercent = Number(
        providerProfit
          .div(impliedBase)
          .times(100)
          .toDecimalPlaces(2)
          .toString(),
      );
    }
    returnMethodology = "provider_profit";
    returnLimitationNote =
      "Baseado no rendimento acumulado informado pela instituição (amountProfit), sem detalhamento completo de aportes.";
  }

  // 2. Distribuição por classe e instituição
  const classMap = new Map<
    string,
    { label: string; amount: Decimal; count: number }
  >();
  const instMap = new Map<string, { amount: Decimal; count: number }>();

  for (const p of brlPositions) {
    const cls = classLabel(p.type);
    const curCls = classMap.get(cls.key) ?? {
      label: cls.label,
      amount: new Calc(0),
      count: 0,
    };
    curCls.amount = curCls.amount.plus(p.decBalance);
    curCls.count += 1;
    classMap.set(cls.key, curCls);

    const instKey = p.institution || "Instituição não informada";
    const curInst = instMap.get(instKey) ?? { amount: new Calc(0), count: 0 };
    curInst.amount = curInst.amount.plus(p.decBalance);
    curInst.count += 1;
    instMap.set(instKey, curInst);
  }

  const byClass: AllocationSlice[] = [...classMap.entries()]
    .map(([key, v]) => ({
      key,
      label: v.label,
      amount: v.amount.toFixed(2),
      percent: totalBalanceDec.gt(0)
        ? Number(
            v.amount
              .div(totalBalanceDec)
              .times(100)
              .toDecimalPlaces(1)
              .toString(),
          )
        : 0,
      count: v.count,
    }))
    .sort((a, b) => Number(b.amount) - Number(a.amount));

  const byInstitution: AllocationSlice[] = [...instMap.entries()]
    .map(([inst, v]) => ({
      key: inst,
      label: inst,
      amount: v.amount.toFixed(2),
      percent: totalBalanceDec.gt(0)
        ? Number(
            v.amount
              .div(totalBalanceDec)
              .times(100)
              .toDecimalPlaces(1)
              .toString(),
          )
        : 0,
      count: v.count,
    }))
    .sort((a, b) => Number(b.amount) - Number(a.amount));

  // 3. Concentração (HHI sobre ativos individuais)
  let hhi: number | null = null;
  let concentrationLevel: InvestmentsAnalyticsSummary["concentration"]["level"] =
    "unavailable";
  let topAsset: InvestmentsAnalyticsSummary["concentration"]["topAsset"] = null;
  let topInstitution: InvestmentsAnalyticsSummary["concentration"]["topInstitution"] =
    null;

  if (totalBalanceDec.gt(0) && brlPositions.length > 0) {
    let hhiSum = new Calc(0);
    const sortedPos = [...brlPositions].sort((a, b) =>
      b.decBalance.comparedTo(a.decBalance),
    );
    for (const p of sortedPos) {
      const sharePct = p.decBalance.div(totalBalanceDec).times(100);
      hhiSum = hhiSum.plus(sharePct.times(sharePct));
    }
    hhi = Math.round(Number(hhiSum.toFixed(0)));
    concentrationLevel =
      hhi >= 4000 ? "concentrated" : hhi >= 2000 ? "moderate" : "diversified";

    const firstPos = sortedPos[0]!;
    topAsset = {
      name: firstPos.name,
      amount: firstPos.decBalance.toFixed(2),
      percent: Number(
        firstPos.decBalance
          .div(totalBalanceDec)
          .times(100)
          .toDecimalPlaces(1)
          .toString(),
      ),
    };
    const firstInst = byInstitution[0];
    if (firstInst) {
      topInstitution = {
        name: firstInst.label,
        amount: firstInst.amount,
        percent: firstInst.percent,
      };
    }
  }

  // 4. Liquidez e Vencimentos
  let immediateDec = new Calc(0);
  let atMaturityDec = new Calc(0);
  let toConfirmDec = new Calc(0);

  const buckets: Record<MaturityBucketKey, { count: number; amount: Decimal }> =
    {
      upTo90Days: { count: 0, amount: new Calc(0) },
      upTo12Months: { count: 0, amount: new Calc(0) },
      over12Months: { count: 0, amount: new Calc(0) },
      noMaturity: { count: 0, amount: new Calc(0) },
    };
  const upcoming: MaturityItem[] = [];

  for (const p of brlPositions) {
    const cond = (p.liquidityCondition ?? "").toUpperCase();
    const withdrawal = toDecimal(p.amountWithdrawal);
    const dueIso = p.dueDate ? isoDay(p.dueDate) : null;

    if (
      cond === "IMMEDIATE" ||
      cond === "DAILY" ||
      (withdrawal && withdrawal.gt(0) && cond !== "AT_MATURITY")
    ) {
      immediateDec = immediateDec.plus(
        withdrawal && withdrawal.gt(0)
          ? Decimal.min(withdrawal, p.decBalance)
          : p.decBalance,
      );
      const lockedRemainder =
        withdrawal && withdrawal.gt(0) && withdrawal.lt(p.decBalance)
          ? p.decBalance.minus(withdrawal)
          : new Calc(0);
      if (lockedRemainder.gt(0)) {
        toConfirmDec = toConfirmDec.plus(lockedRemainder);
      }
    } else if (cond === "AT_MATURITY" || (dueIso && dueIso > todayIso)) {
      atMaturityDec = atMaturityDec.plus(p.decBalance);
    } else {
      toConfirmDec = toConfirmDec.plus(p.decBalance);
    }

    if (dueIso && dueIso >= todayIso) {
      const daysRemaining = Math.max(
        0,
        Math.round(
          (p.dueDate!.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
        ),
      );
      const bucket: Exclude<MaturityBucketKey, "noMaturity"> =
        dueIso <= in90DaysIso
          ? "upTo90Days"
          : dueIso <= in365DaysIso
            ? "upTo12Months"
            : "over12Months";
      buckets[bucket].count += 1;
      buckets[bucket].amount = buckets[bucket].amount.plus(p.decBalance);
      upcoming.push({
        id: p.id,
        name: p.name,
        institution: p.institution,
        dueDateIso: dueIso,
        daysRemaining,
        balance: p.decBalance.toFixed(2),
        bucket,
      });
    } else {
      buckets.noMaturity.count += 1;
      buckets.noMaturity.amount = buckets.noMaturity.amount.plus(p.decBalance);
    }
  }

  upcoming.sort((a, b) => a.dueDateIso.localeCompare(b.dueDateIso));

  return {
    currency: "BRL",
    totalBalance,
    includedPositions: brlPositions.length,
    totalPositions: positions.length,
    foreignCurrencyPositions,
    capitalSource,
    contributedTotal,
    redeemedTotal,
    netInvestedCapital,
    capitalCoverageCount,
    nominalGain,
    returnPercent,
    returnMethodology,
    returnLimitationNote,
    byClass,
    byInstitution,
    concentration: {
      hhi,
      level: concentrationLevel,
      topAsset,
      topInstitution,
    },
    liquidity: {
      immediateAmount: immediateDec.toFixed(2),
      atMaturityAmount: atMaturityDec.toFixed(2),
      toConfirmAmount: toConfirmDec.toFixed(2),
      immediatePercent: totalBalanceDec.gt(0)
        ? Number(
            immediateDec
              .div(totalBalanceDec)
              .times(100)
              .toDecimalPlaces(1)
              .toString(),
          )
        : 0,
    },
    maturities: {
      buckets: {
        upTo90Days: {
          count: buckets.upTo90Days.count,
          amount: buckets.upTo90Days.amount.toFixed(2),
        },
        upTo12Months: {
          count: buckets.upTo12Months.count,
          amount: buckets.upTo12Months.amount.toFixed(2),
        },
        over12Months: {
          count: buckets.over12Months.count,
          amount: buckets.over12Months.amount.toFixed(2),
        },
        noMaturity: {
          count: buckets.noMaturity.count,
          amount: buckets.noMaturity.amount.toFixed(2),
        },
      },
      upcoming: upcoming.slice(0, 8),
    },
  };
}
