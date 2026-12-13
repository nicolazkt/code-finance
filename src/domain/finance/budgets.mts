import Decimal from "decimal.js";
import {
  resolveCashFlow,
  type FinancialRecordWithOriginal,
} from "./cash-flow.mts";
import { currentBrazilianDay, isoDay } from "./values.mts";

const Total = Decimal.clone({ precision: 48 });

export type BudgetCategoryNode = {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  icon: string;
};

export type StoredBudgetLimit = {
  id: string;
  categoryId: string;
  limitAmount: string;
};

export type StoredMonthlyBudget = {
  id: string;
  month: string; // YYYY-MM
  currency: string;
  overallLimit: string | null;
  note: string | null;
  items: StoredBudgetLimit[];
};

export type BudgetStatus = "ok" | "pace-warning" | "near-limit" | "exceeded";

export type CategoryBudgetEvaluation = {
  limitId: string;
  categoryId: string;
  categoryName: string;
  color: string;
  icon: string;
  parentId: string | null;
  includesSubcategories: boolean;
  limit: string;
  spent: string;
  confirmedSpent: string;
  provisionalSpent: string;
  remaining: string;
  percentUsed: number;
  projectedTotal: string;
  projectedOverrun: string;
  status: BudgetStatus;
};

export type BudgetSuggestionCategory = {
  categoryId: string;
  categoryName: string;
  suggestedLimit: string;
  historicalAverage: string;
  monthsObserved: number;
};

export type BudgetSuggestion = {
  suggestedOverall: string | null;
  suggestedCategories: BudgetSuggestionCategory[];
  monthsBased: number;
  coveragePercent: number | null;
  note: string;
};

export type BudgetEvaluation = {
  month: string;
  isCurrentMonth: boolean;
  isClosedMonth: boolean;
  daysElapsed: number;
  daysInMonth: number;
  expectedPacePercent: number;
  overallLimit: string | null;
  totalSpent: string;
  confirmedSpent: string;
  provisionalSpent: string;
  remaining: string | null;
  percentUsed: number | null;
  projectedTotal: string;
  projectedOverrun: string | null;
  overallStatus: BudgetStatus | null;
  categories: CategoryBudgetEvaluation[];
  unbudgetedSpent: string;
  categoryLimitsSum: string;
  subcategoryOverlapWarning: boolean;
  note: string | null;
};

export function daysInCivilMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function previousCivilMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return isoDay(d).slice(0, 7);
}

function classifyStatus(
  spent: Decimal,
  limit: Decimal,
  projected: Decimal,
  expectedPacePercent: number,
  isCurrentMonth: boolean,
): BudgetStatus {
  if (limit.lte(0)) return "ok";
  if (spent.gt(limit)) return "exceeded";
  const pct = spent.div(limit).times(100).toNumber();
  if (pct >= 85) return "near-limit";
  if (
    isCurrentMonth &&
    expectedPacePercent >= 15 &&
    projected.gt(limit.times(1.05))
  ) {
    return "pace-warning";
  }
  return "ok";
}

function isProvisionalReason(reason: string | null | undefined): boolean {
  return reason === "PROVISIONAL_PIX" || reason === "PROVISIONAL_GENERIC";
}

/**
 * Evaluates a monthly budget against the canonical cash-flow rows (already
 * respecting excluded classes like BILL_PAYMENT, INTERNAL_TRANSFER, INVESTMENT,
 * and net reversals). Never double-counts expenses between parent and child
 * categories when computing overall totals.
 */
export function evaluateMonthlyBudget({
  month,
  budget,
  rows,
  categories,
  now = new Date(),
}: {
  month: string;
  budget: StoredMonthlyBudget | null;
  rows: FinancialRecordWithOriginal[];
  categories: BudgetCategoryNode[];
  now?: Date;
}): BudgetEvaluation {
  const todayIso = isoDay(currentBrazilianDay(now));
  const currentMonth = todayIso.slice(0, 7);
  const totalDays = daysInCivilMonth(month);
  const isCurrentMonth = month === currentMonth;
  const isClosedMonth = month < currentMonth;
  const daysElapsed = isCurrentMonth
    ? Math.min(totalDays, Math.max(1, Number(todayIso.slice(8, 10))))
    : isClosedMonth
      ? totalDays
      : 0;
  const expectedPacePercent = Math.round((daysElapsed / totalDays) * 100);

  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const childrenByParent = new Map<string, string[]>();
  for (const cat of categories) {
    if (cat.parentId) {
      const list = childrenByParent.get(cat.parentId) ?? [];
      list.push(cat.id);
      childrenByParent.set(cat.parentId, list);
    }
  }

  // Canonical net expenses in BRL for the target civil month.
  const resolved = resolveCashFlow(rows);
  let totalSpent = new Total(0);
  let confirmedSpent = new Total(0);
  let provisionalSpent = new Total(0);

  const directSpentByCat = new Map<string, Decimal>();
  const directConfirmedByCat = new Map<string, Decimal>();
  const directProvisionalByCat = new Map<string, Decimal>();

  for (const { row, entry } of resolved) {
    if (row.selected === false || row.currency !== "BRL" || !entry) continue;
    if (entry.kind !== "expense") continue;
    const ym = isoDay(row.movementDate).slice(0, 7);
    if (ym !== month) continue;

    const amt = new Total(entry.amount);
    const provisional = isProvisionalReason(
      row.original ? row.original.categoryReason : row.categoryReason,
    );
    totalSpent = totalSpent.plus(amt);
    if (provisional) provisionalSpent = provisionalSpent.plus(amt);
    else confirmedSpent = confirmedSpent.plus(amt);

    const effectiveCatId = row.original?.categoryId ?? row.categoryId ?? null;
    if (effectiveCatId) {
      directSpentByCat.set(
        effectiveCatId,
        (directSpentByCat.get(effectiveCatId) ?? new Total(0)).plus(amt),
      );
      if (provisional) {
        directProvisionalByCat.set(
          effectiveCatId,
          (directProvisionalByCat.get(effectiveCatId) ?? new Total(0)).plus(
            amt,
          ),
        );
      } else {
        directConfirmedByCat.set(
          effectiveCatId,
          (directConfirmedByCat.get(effectiveCatId) ?? new Total(0)).plus(amt),
        );
      }
    }
  }

  // Clamp net negative reversals at 0 for spending progress display.
  const clampedTotalSpent = Total.max(0, totalSpent);
  const clampedConfirmed = Total.max(0, confirmedSpent);
  const clampedProvisional = Total.max(0, provisionalSpent);

  const projectValue = (spent: Decimal) => {
    if (!isCurrentMonth || daysElapsed < 3 || spent.lte(0)) return spent;
    return spent.div(daysElapsed).times(totalDays);
  };

  const projectedTotal = projectValue(clampedTotalSpent);
  const overallLimitDec =
    budget?.overallLimit != null && new Total(budget.overallLimit).gt(0)
      ? new Total(budget.overallLimit)
      : null;

  const budgetedIds = new Set((budget?.items ?? []).map((i) => i.categoryId));
  let subcategoryOverlapWarning = false;

  const evaluatedCategories: CategoryBudgetEvaluation[] = [];
  const coveredLeafIds = new Set<string>();
  let categoryLimitsSum = new Total(0);

  for (const item of budget?.items ?? []) {
    const cat = categoryById.get(item.categoryId);
    if (!cat) continue;
    const limitDec = new Total(item.limitAmount);
    if (limitDec.lte(0)) continue;

    const childIds = childrenByParent.get(cat.id) ?? [];
    const hasBudgetedParent =
      cat.parentId !== null && budgetedIds.has(cat.parentId);
    if (hasBudgetedParent) {
      subcategoryOverlapWarning = true;
    }

    // Parent aggregates its own direct transactions plus direct children
    // (avoiding double counting when computing categoryLimitsSum / unbudgetedSpent).
    const scopeIds = [cat.id, ...childIds];
    let catSpent = new Total(0);
    let catConfirmed = new Total(0);
    let catProvisional = new Total(0);
    for (const id of scopeIds) {
      catSpent = catSpent.plus(directSpentByCat.get(id) ?? 0);
      catConfirmed = catConfirmed.plus(directConfirmedByCat.get(id) ?? 0);
      catProvisional = catProvisional.plus(directProvisionalByCat.get(id) ?? 0);
      coveredLeafIds.add(id);
    }

    const clampedCatSpent = Total.max(0, catSpent);
    const catProjected = projectValue(clampedCatSpent);
    const catRemaining = limitDec.minus(clampedCatSpent);
    const catOverrun = Total.max(0, catProjected.minus(limitDec));
    const percentUsed = Math.round(
      clampedCatSpent.div(limitDec).times(100).toNumber(),
    );

    if (!hasBudgetedParent) {
      categoryLimitsSum = categoryLimitsSum.plus(limitDec);
    }

    evaluatedCategories.push({
      limitId: item.id,
      categoryId: cat.id,
      categoryName: cat.name,
      color: cat.color,
      icon: cat.icon,
      parentId: cat.parentId,
      includesSubcategories: childIds.length > 0,
      limit: limitDec.toFixed(),
      spent: clampedCatSpent.toFixed(),
      confirmedSpent: Total.max(0, catConfirmed).toFixed(),
      provisionalSpent: Total.max(0, catProvisional).toFixed(),
      remaining: catRemaining.toFixed(),
      percentUsed,
      projectedTotal: catProjected.toFixed(),
      projectedOverrun: catOverrun.toFixed(),
      status: classifyStatus(
        clampedCatSpent,
        limitDec,
        catProjected,
        expectedPacePercent,
        isCurrentMonth,
      ),
    });
  }

  evaluatedCategories.sort((a, b) => b.percentUsed - a.percentUsed);

  let budgetedLeafSpent = new Total(0);
  for (const id of coveredLeafIds) {
    budgetedLeafSpent = budgetedLeafSpent.plus(directSpentByCat.get(id) ?? 0);
  }
  const unbudgetedSpent = Total.max(
    0,
    clampedTotalSpent.minus(Total.max(0, budgetedLeafSpent)),
  );

  const overallRemaining = overallLimitDec
    ? overallLimitDec.minus(clampedTotalSpent).toFixed()
    : null;
  const overallPercentUsed = overallLimitDec
    ? Math.round(clampedTotalSpent.div(overallLimitDec).times(100).toNumber())
    : null;
  const overallOverrun = overallLimitDec
    ? Total.max(0, projectedTotal.minus(overallLimitDec)).toFixed()
    : null;
  const overallStatus = overallLimitDec
    ? classifyStatus(
        clampedTotalSpent,
        overallLimitDec,
        projectedTotal,
        expectedPacePercent,
        isCurrentMonth,
      )
    : null;

  return {
    month,
    isCurrentMonth,
    isClosedMonth,
    daysElapsed,
    daysInMonth: totalDays,
    expectedPacePercent,
    overallLimit: overallLimitDec?.toFixed() ?? null,
    totalSpent: clampedTotalSpent.toFixed(),
    confirmedSpent: clampedConfirmed.toFixed(),
    provisionalSpent: clampedProvisional.toFixed(),
    remaining: overallRemaining,
    percentUsed: overallPercentUsed,
    projectedTotal: projectedTotal.toFixed(),
    projectedOverrun: overallOverrun,
    overallStatus,
    categories: evaluatedCategories,
    unbudgetedSpent: unbudgetedSpent.toFixed(),
    categoryLimitsSum: categoryLimitsSum.toFixed(),
    subcategoryOverlapWarning,
    note: budget?.note ?? null,
  };
}

/**
 * Generates non-binding smart budget suggestions from closed-month history
 * (never persists limits automatically without explicit user consent).
 */
export function suggestMonthlyBudget({
  rows,
  categories,
  habitualExpense,
  knownIncome,
  coveragePercent,
  now = new Date(),
}: {
  rows: FinancialRecordWithOriginal[];
  categories: BudgetCategoryNode[];
  habitualExpense: string | null;
  knownIncome: string | null;
  coveragePercent: number | null;
  now?: Date;
}): BudgetSuggestion {
  const currentMonth = isoDay(currentBrazilianDay(now)).slice(0, 7);
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  // Map child categories up to their root parent so suggestions never double-count parent + child.
  const rootCategoryId = (id: string) => {
    const cat = categoryById.get(id);
    if (cat?.parentId && categoryById.has(cat.parentId)) return cat.parentId;
    return id;
  };

  const resolved = resolveCashFlow(rows);
  const monthsSeen = new Set<string>();
  const totalsByRoot = new Map<
    string,
    { total: Decimal; months: Set<string> }
  >();

  for (const { row, entry } of resolved) {
    if (row.selected === false || row.currency !== "BRL" || !entry) continue;
    if (entry.kind !== "expense") continue;
    const ym = isoDay(row.movementDate).slice(0, 7);
    if (ym >= currentMonth) continue; // Only complete closed months
    monthsSeen.add(ym);
    const rawCatId = row.original?.categoryId ?? row.categoryId;
    if (!rawCatId || !categoryById.has(rawCatId)) continue;
    const rootId = rootCategoryId(rawCatId);
    const current = totalsByRoot.get(rootId) ?? {
      total: new Total(0),
      months: new Set<string>(),
    };
    current.total = current.total.plus(entry.amount);
    current.months.add(ym);
    totalsByRoot.set(rootId, current);
  }

  const monthsBased = monthsSeen.size;
  if (monthsBased === 0) {
    return {
      suggestedOverall: null,
      suggestedCategories: [],
      monthsBased: 0,
      coveragePercent,
      note: "Ainda não há meses civis fechados suficientes para gerar sugestões automáticas de orçamento.",
    };
  }

  // Round to clean R$ 10 steps for practical human-friendly limits.
  const roundToTen = (val: Decimal) => val.div(10).ceil().times(10).toFixed(0);

  let suggestedOverallDec =
    habitualExpense !== null && new Total(habitualExpense).gt(0)
      ? new Total(habitualExpense).times(1.05)
      : null;

  // If income is known and habitual spending exceeds 90% of income, gently cap suggestion near 85% of income.
  if (
    suggestedOverallDec &&
    knownIncome !== null &&
    new Total(knownIncome).gt(0) &&
    suggestedOverallDec.gt(new Total(knownIncome).times(0.9))
  ) {
    suggestedOverallDec = Total.max(
      new Total(habitualExpense!),
      new Total(knownIncome).times(0.85),
    );
  }

  const suggestedCategories: BudgetSuggestionCategory[] = [
    ...totalsByRoot.entries(),
  ]
    .map(([categoryId, data]) => {
      const cat = categoryById.get(categoryId)!;
      const avg = Total.max(0, data.total).div(monthsBased);
      return {
        categoryId,
        categoryName: cat.name,
        historicalAverage: avg.toFixed(2),
        suggestedLimit: roundToTen(avg.times(1.08)),
        monthsObserved: data.months.size,
      };
    })
    .filter((entry) => new Total(entry.historicalAverage).gte(30))
    .sort((a, b) =>
      new Total(b.historicalAverage).cmp(new Total(a.historicalAverage)),
    )
    .slice(0, 6);

  const uncertaintyClause =
    coveragePercent !== null && coveragePercent < 85
      ? ` Cobertura econômica atual de ${coveragePercent}%; revise conforme novos lançamentos forem esclarecidos.`
      : "";

  return {
    suggestedOverall: suggestedOverallDec
      ? roundToTen(suggestedOverallDec)
      : null,
    suggestedCategories,
    monthsBased,
    coveragePercent,
    note: `Sugestões calculadas sobre ${monthsBased} ${monthsBased === 1 ? "mês fechado" : "meses fechados"} (gasto habitual e categorias raiz sem duplicação). Ajuste ou ignore livremente.${uncertaintyClause}`,
  };
}
