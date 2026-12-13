import Decimal from "decimal.js";
import type {
  BalanceInvestmentTreatment,
  GoalStatus,
} from "../../generated/prisma/enums.mts";
import { currentBrazilianDay, isoDay } from "./values.mts";

const Total = Decimal.clone({ precision: 48 });
export const MAX_GOAL_PROJECTION_MONTHS = 600;

export const goalKindLabels = {
  emergency: "Reserva de emergência",
  purchase: "Compra planejada",
  travel: "Viagem",
  education: "Formação profissional",
  wealth: "Patrimônio desejado",
  custom: "Objetivo personalizado",
} as const;

export type GoalKind = keyof typeof goalKindLabels;

export type StoredGoalContribution = {
  id: string;
  amount: string;
  contributionDate: Date;
  note: string | null;
};

export type StoredGoal = {
  id: string;
  name: string;
  description: string | null;
  kind: string;
  icon: string;
  color: string;
  currency: string;
  targetAmount: string;
  targetDate: Date | null;
  status: GoalStatus;
  linkedAccountId: string | null;
  linkedAccountName: string | null;
  linkedAccountBalance: string | null;
  linkedAccountAvailable: boolean;
  linkedAccountConnectionId?: string | null;
  linkedAccountBalanceTreatment?: BalanceInvestmentTreatment | null;
  linkedInvestmentId: string | null;
  linkedInvestmentName: string | null;
  linkedInvestmentBalance: string | null;
  linkedInvestmentAvailable: boolean;
  linkedInvestmentConnectionId?: string | null;
  linkedAllocationAmount: string | null;
  contributions: StoredGoalContribution[];
};

export type GoalOverlapWarning = {
  kind: "same-resource" | "bank-includes-investments";
  resourceKey: string;
  resourceLabel: string;
  resourceBalance: string;
  totalAllocated: string;
  excessAmount: string;
  goalIds: string[];
  goalNames: string[];
};

export type GoalProjectionStatus =
  "completed" | "projected" | "beyond-horizon" | "no-pace" | "inactive";

export type GoalProgressSource =
  "linked-resource" | "independent-contributions";

export type GoalEvaluation = {
  id: string;
  name: string;
  description: string | null;
  kind: string;
  icon: string;
  color: string;
  currency: string;
  status: GoalStatus;
  targetAmount: string;
  targetDate: string | null;
  /** Realized planning contributions (date <= today). */
  contributedTotal: string;
  /** Future-dated contributions (date > today), NOT counted in current progress. */
  scheduledContributionsTotal: string;
  /** Whether progress comes from the linked account/investment or independent contributions. */
  progressSource: GoalProgressSource;
  /** True when contributions are logged on a linked goal and intentionally excluded from accumulatedAmount to avoid double counting. */
  contributionsExcludedToAvoidDoubleCount: boolean;
  linkedResourceLabel: string | null;
  linkedAllocatedAmount: string;
  linkedUnavailable: boolean;
  hasResourceOverlap: boolean;
  accumulatedAmount: string;
  remainingAmount: string;
  progressPercent: number;
  isOverdue: boolean;
  monthsRemaining: number | null;
  suggestedMonthlyContribution: string | null;
  exceedsSavingsCapacity: boolean;
  sharesSavingsCapacity: boolean;
  projectionStatus: GoalProjectionStatus;
  projectedCompletionMonths: number | null;
  projectedCompletionDate: string | null;
  projectionBasis: "contributions" | "savings-capacity" | null;
  onTrack: boolean | null;
  recentContributions: {
    id: string;
    amount: string;
    date: string;
    note: string | null;
    isFuture: boolean;
  }[];
};

export type GoalsSummary = {
  goals: GoalEvaluation[];
  activeCount: number;
  completedCount: number;
  archivedCount: number;
  totalTargetActive: string;
  /** Deduplicated consolidated accumulated amount across active goals (never inflated by overlapping links). */
  totalAccumulatedActive: string;
  /** Raw un-deduplicated sum of individual active goal accumulated amounts. */
  rawAccumulatedActive: string;
  /** Amount subtracted from rawAccumulatedActive due to resource / bank-investment overlaps. */
  deduplicatedOverlapAmount: string;
  totalPlannedMonthlyContribution: string;
  sharedCapacityExceeded: boolean;
  sharedCapacityShortfall: string | null;
  activeGoalsSharingSavingsCapacity: number;
  overlaps: GoalOverlapWarning[];
};

function monthsBetween(from: Date, to: Date): number {
  const yearDiff = to.getUTCFullYear() - from.getUTCFullYear();
  const monthDiff = to.getUTCMonth() - from.getUTCMonth();
  const dayAdjust = to.getUTCDate() > from.getUTCDate() ? 1 : 0;
  return Math.max(0, yearDiff * 12 + monthDiff + dayAdjust);
}

function addMonthsIso(from: Date, months: number): string {
  const d = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, 1),
  );
  return isoDay(d).slice(0, 7);
}

/**
 * Evaluates financial goals purely from planning allocations (contributions)
 * and explicitly linked accounts/investments:
 * - Differentiates linked resources vs independent contributions (never sums
 *   logged contributions on top of an available linked balance).
 * - Excludes future-dated contributions from current progress and historical pace.
 * - Detects BOTH same-resource overlaps AND bank-balance-includes-investments
 *   overlaps across the same institution, deduplicating consolidated progress.
 * - Handles overdue goals, projections beyond 600 months (50 years) without
 *   artificial early dates, and shared monthly savings capacity across goals.
 */
export function evaluateFinancialGoals({
  goals,
  estimatedSavingsMonthly,
  now = new Date(),
}: {
  goals: StoredGoal[];
  estimatedSavingsMonthly: string | null;
  now?: Date;
}): GoalsSummary {
  const today = currentBrazilianDay(now);
  const todayIso = isoDay(today);
  const savingsCap =
    estimatedSavingsMonthly !== null && new Total(estimatedSavingsMonthly).gt(0)
      ? new Total(estimatedSavingsMonthly)
      : null;

  const resourceMap = new Map<
    string,
    {
      kind: "account" | "investment";
      connectionId: string | null;
      balanceTreatment: BalanceInvestmentTreatment | null;
      label: string;
      balance: Decimal;
      totalAllocated: Decimal;
      goalIds: string[];
      goalNames: string[];
    }
  >();

  const linkedDetails = new Map<
    string,
    {
      resourceKey: string | null;
      label: string | null;
      allocated: Decimal;
      unavailable: boolean;
      hasAvailableLink: boolean;
    }
  >();

  for (const goal of goals) {
    let resourceKey: string | null = null;
    let resourceKind: "account" | "investment" | null = null;
    let connectionId: string | null = null;
    let balanceTreatment: BalanceInvestmentTreatment | null = null;
    let label: string | null = null;
    let resourceBalance: Decimal | null = null;
    let unavailable = false;

    if (goal.linkedInvestmentId) {
      resourceKey = `investment:${goal.linkedInvestmentId}`;
      resourceKind = "investment";
      connectionId = goal.linkedInvestmentConnectionId ?? null;
      label = goal.linkedInvestmentName ?? "Investimento vinculado";
      if (
        goal.linkedInvestmentAvailable &&
        goal.linkedInvestmentBalance !== null &&
        new Total(goal.linkedInvestmentBalance).gt(0)
      ) {
        resourceBalance = new Total(goal.linkedInvestmentBalance);
      } else {
        unavailable = true;
      }
    } else if (goal.linkedAccountId) {
      resourceKey = `account:${goal.linkedAccountId}`;
      resourceKind = "account";
      connectionId = goal.linkedAccountConnectionId ?? null;
      balanceTreatment = goal.linkedAccountBalanceTreatment ?? null;
      label = goal.linkedAccountName ?? "Conta vinculada";
      if (
        goal.linkedAccountAvailable &&
        goal.linkedAccountBalance !== null &&
        new Total(goal.linkedAccountBalance).gt(0)
      ) {
        resourceBalance = new Total(goal.linkedAccountBalance);
      } else {
        unavailable = true;
      }
    }

    let allocated = new Total(0);
    const hasAvailableLink = resourceBalance !== null;
    if (resourceBalance !== null) {
      const cap =
        goal.linkedAllocationAmount !== null &&
        new Total(goal.linkedAllocationAmount).gt(0)
          ? new Total(goal.linkedAllocationAmount)
          : resourceBalance;
      allocated = Total.min(cap, resourceBalance);

      if (goal.status === "ACTIVE" && resourceKey && resourceKind && label) {
        const entry = resourceMap.get(resourceKey) ?? {
          kind: resourceKind,
          connectionId,
          balanceTreatment,
          label,
          balance: resourceBalance,
          totalAllocated: new Total(0),
          goalIds: [],
          goalNames: [],
        };
        entry.totalAllocated = entry.totalAllocated.plus(allocated);
        entry.goalIds.push(goal.id);
        entry.goalNames.push(goal.name);
        resourceMap.set(resourceKey, entry);
      }
    }

    linkedDetails.set(goal.id, {
      resourceKey,
      label,
      allocated,
      unavailable,
      hasAvailableLink,
    });
  }

  const overlaps: GoalOverlapWarning[] = [];
  const overlappingGoalIds = new Set<string>();

  // 1. Same-resource overlap (multiple goals allocating > resource balance)
  for (const [resourceKey, entry] of resourceMap.entries()) {
    if (entry.goalIds.length > 1 && entry.totalAllocated.gt(entry.balance)) {
      overlaps.push({
        kind: "same-resource",
        resourceKey,
        resourceLabel: entry.label,
        resourceBalance: entry.balance.toFixed(),
        totalAllocated: entry.totalAllocated.toFixed(),
        excessAmount: entry.totalAllocated.minus(entry.balance).toFixed(),
        goalIds: entry.goalIds,
        goalNames: entry.goalNames,
      });
      for (const id of entry.goalIds) overlappingGoalIds.add(id);
    }
  }

  // 2. Bank-balance-includes-investments overlap within the same institution
  const bankEntriesByConn = new Map<
    string,
    {
      effectiveTotal: Decimal;
      labels: string[];
      goalIds: string[];
      goalNames: string[];
      includesOrUnknown: boolean;
    }
  >();
  const invEntriesByConn = new Map<
    string,
    {
      effectiveTotal: Decimal;
      labels: string[];
      goalIds: string[];
      goalNames: string[];
    }
  >();

  let deduplicatedLinkedTotal = new Total(0);
  for (const entry of resourceMap.values()) {
    // Each unique resource contributes at most its own balance to consolidated progress
    const cappedResourceContrib = Total.min(
      entry.totalAllocated,
      entry.balance,
    );
    deduplicatedLinkedTotal = deduplicatedLinkedTotal.plus(
      cappedResourceContrib,
    );

    if (!entry.connectionId) continue;
    if (entry.kind === "account") {
      const current = bankEntriesByConn.get(entry.connectionId) ?? {
        effectiveTotal: new Total(0),
        labels: [],
        goalIds: [],
        goalNames: [],
        includesOrUnknown: false,
      };
      current.effectiveTotal = current.effectiveTotal.plus(
        cappedResourceContrib,
      );
      current.labels.push(entry.label);
      current.goalIds.push(...entry.goalIds);
      current.goalNames.push(...entry.goalNames);
      // Only EXCLUDES guarantees bank balance does not include investments
      if (entry.balanceTreatment !== "EXCLUDES") {
        current.includesOrUnknown = true;
      }
      bankEntriesByConn.set(entry.connectionId, current);
    } else {
      const current = invEntriesByConn.get(entry.connectionId) ?? {
        effectiveTotal: new Total(0),
        labels: [],
        goalIds: [],
        goalNames: [],
      };
      current.effectiveTotal = current.effectiveTotal.plus(
        cappedResourceContrib,
      );
      current.labels.push(entry.label);
      current.goalIds.push(...entry.goalIds);
      current.goalNames.push(...entry.goalNames);
      invEntriesByConn.set(entry.connectionId, current);
    }
  }

  // Subtract cross-type bank+investment overlap from consolidated progress
  for (const [connId, bank] of bankEntriesByConn.entries()) {
    if (!bank.includesOrUnknown) continue;
    const inv = invEntriesByConn.get(connId);
    if (!inv || inv.effectiveTotal.lte(0)) continue;
    const crossOverlap = Total.min(bank.effectiveTotal, inv.effectiveTotal);
    deduplicatedLinkedTotal = Total.max(
      0,
      deduplicatedLinkedTotal.minus(crossOverlap),
    );
    const combinedIds = [...new Set([...bank.goalIds, ...inv.goalIds])];
    const combinedNames = [...new Set([...bank.goalNames, ...inv.goalNames])];
    overlaps.push({
      kind: "bank-includes-investments",
      resourceKey: `institution-overlap:${connId}`,
      resourceLabel: `${bank.labels[0]} + ${inv.labels[0]}`,
      resourceBalance: Total.max(
        bank.effectiveTotal,
        inv.effectiveTotal,
      ).toFixed(),
      totalAllocated: bank.effectiveTotal.plus(inv.effectiveTotal).toFixed(),
      excessAmount: crossOverlap.toFixed(),
      goalIds: combinedIds,
      goalNames: combinedNames,
    });
    for (const id of combinedIds) overlappingGoalIds.add(id);
  }

  const ninetyDaysAgo = new Date(today.getTime() - 90 * 86_400_000);
  let totalTargetActive = new Total(0);
  let rawAccumulatedActive = new Total(0);
  let independentAccumulatedActive = new Total(0);
  let totalPlannedMonthly = new Total(0);
  let activeCount = 0;
  let completedCount = 0;
  let archivedCount = 0;

  const evaluated: GoalEvaluation[] = goals.map((goal) => {
    const targetDec = new Total(goal.targetAmount);

    let realizedContribsDec = new Total(0);
    let scheduledContribsDec = new Total(0);
    for (const item of goal.contributions) {
      const itemIso = isoDay(item.contributionDate);
      if (itemIso > todayIso) {
        scheduledContribsDec = scheduledContribsDec.plus(item.amount);
      } else {
        realizedContribsDec = realizedContribsDec.plus(item.amount);
      }
    }

    const link = linkedDetails.get(goal.id)!;
    // Differentiate linked resource vs independent contributions:
    // When a linked resource is available, its allocated balance already reflects
    // deposits made to that account/investment; logged contributions are NOT
    // summed on top to prevent double counting.
    const progressSource: GoalProgressSource = link.hasAvailableLink
      ? "linked-resource"
      : "independent-contributions";
    const contributionsExcludedToAvoidDoubleCount =
      link.hasAvailableLink && realizedContribsDec.gt(0);

    const accumulatedDec =
      progressSource === "linked-resource"
        ? Total.max(0, link.allocated)
        : Total.max(0, realizedContribsDec);

    const remainingDec = Total.max(0, targetDec.minus(accumulatedDec));
    const progressPercent = targetDec.gt(0)
      ? Math.min(
          100,
          Math.round(accumulatedDec.div(targetDec).times(100).toNumber()),
        )
      : 0;

    const targetIso = goal.targetDate ? isoDay(goal.targetDate) : null;
    const isOverdue =
      goal.status === "ACTIVE" &&
      remainingDec.gt(0) &&
      targetIso !== null &&
      targetIso < todayIso;

    let monthsRemaining: number | null = null;
    if (goal.targetDate && goal.status === "ACTIVE") {
      if (isOverdue) {
        monthsRemaining = 0;
      } else {
        monthsRemaining = Math.max(1, monthsBetween(today, goal.targetDate));
      }
    }

    const suggestedMonthlyDec =
      goal.status === "ACTIVE" &&
      remainingDec.gt(0) &&
      !isOverdue &&
      monthsRemaining !== null &&
      monthsRemaining > 0
        ? remainingDec.div(monthsRemaining)
        : null;

    const exceedsSavingsCapacity =
      suggestedMonthlyDec !== null &&
      savingsCap !== null &&
      suggestedMonthlyDec.gt(savingsCap);

    // Recent 90-day realized planning contributions (strictly <= today, never future-dated)
    const recentContribs = goal.contributions.filter((c) => {
      const dIso = isoDay(c.contributionDate);
      return c.contributionDate >= ninetyDaysAgo && dIso <= todayIso;
    });
    const recentContribSum = recentContribs.reduce(
      (sum, c) => sum.plus(c.amount),
      new Total(0),
    );
    const avgMonthlyContrib = recentContribSum.gt(0)
      ? recentContribSum.div(3)
      : null;

    let projectionStatus: GoalProjectionStatus = "inactive";
    let projectedCompletionMonths: number | null = null;
    let projectionBasis: "contributions" | "savings-capacity" | null = null;

    if (goal.status === "COMPLETED" || remainingDec.eq(0)) {
      projectionStatus = "completed";
    } else if (goal.status === "ACTIVE" && remainingDec.gt(0)) {
      let rawMonths: number | null = null;
      if (avgMonthlyContrib && avgMonthlyContrib.gt(0)) {
        rawMonths = Math.ceil(remainingDec.div(avgMonthlyContrib).toNumber());
        projectionBasis = "contributions";
      } else if (savingsCap && savingsCap.gt(0)) {
        rawMonths = Math.ceil(remainingDec.div(savingsCap).toNumber());
        projectionBasis = "savings-capacity";
      }

      if (rawMonths === null || !Number.isFinite(rawMonths)) {
        projectionStatus = "no-pace";
      } else if (rawMonths > MAX_GOAL_PROJECTION_MONTHS) {
        // Never cap at 600 and show an artificially early completion date!
        projectionStatus = "beyond-horizon";
        projectedCompletionMonths = null;
      } else {
        projectionStatus = "projected";
        projectedCompletionMonths = rawMonths;
      }
    }

    const projectedCompletionDate =
      projectedCompletionMonths !== null
        ? addMonthsIso(today, projectedCompletionMonths)
        : null;

    const onTrack =
      goal.status === "COMPLETED" || remainingDec.eq(0)
        ? true
        : isOverdue
          ? false
          : projectionStatus === "beyond-horizon" && monthsRemaining !== null
            ? false
            : monthsRemaining !== null && projectedCompletionMonths !== null
              ? projectedCompletionMonths <= monthsRemaining
              : null;

    if (goal.status === "ACTIVE") {
      activeCount += 1;
      totalTargetActive = totalTargetActive.plus(targetDec);
      rawAccumulatedActive = rawAccumulatedActive.plus(accumulatedDec);
      if (progressSource === "independent-contributions") {
        independentAccumulatedActive =
          independentAccumulatedActive.plus(accumulatedDec);
      }
      if (suggestedMonthlyDec) {
        totalPlannedMonthly = totalPlannedMonthly.plus(suggestedMonthlyDec);
      }
    } else if (goal.status === "COMPLETED") {
      completedCount += 1;
    } else {
      archivedCount += 1;
    }

    return {
      id: goal.id,
      name: goal.name,
      description: goal.description,
      kind: goal.kind,
      icon: goal.icon,
      color: goal.color,
      currency: goal.currency,
      status: goal.status,
      targetAmount: targetDec.toFixed(),
      targetDate: targetIso,
      contributedTotal: realizedContribsDec.toFixed(),
      scheduledContributionsTotal: scheduledContribsDec.toFixed(),
      progressSource,
      contributionsExcludedToAvoidDoubleCount,
      linkedResourceLabel: link.label,
      linkedAllocatedAmount: link.allocated.toFixed(),
      linkedUnavailable: link.unavailable,
      hasResourceOverlap: overlappingGoalIds.has(goal.id),
      accumulatedAmount: accumulatedDec.toFixed(),
      remainingAmount: remainingDec.toFixed(),
      progressPercent,
      isOverdue,
      monthsRemaining,
      suggestedMonthlyContribution: suggestedMonthlyDec
        ? suggestedMonthlyDec.toFixed(2)
        : null,
      exceedsSavingsCapacity,
      sharesSavingsCapacity: false, // populated right after loop
      projectionStatus,
      projectedCompletionMonths,
      projectedCompletionDate,
      projectionBasis,
      onTrack,
      recentContributions: goal.contributions.slice(0, 8).map((c) => {
        const dIso = isoDay(c.contributionDate);
        return {
          id: c.id,
          amount: new Total(c.amount).toFixed(),
          date: dIso,
          note: c.note,
          isFuture: dIso > todayIso,
        };
      }),
    };
  });

  // Detect multiple active goals relying on the same monthly savings capacity
  const goalsSharingSavings = evaluated.filter(
    (g) =>
      g.status === "ACTIVE" &&
      (g.projectionBasis === "savings-capacity" ||
        g.suggestedMonthlyContribution !== null),
  );
  const activeGoalsSharingSavingsCapacity =
    goalsSharingSavings.length > 1 ? goalsSharingSavings.length : 0;
  if (activeGoalsSharingSavingsCapacity > 1) {
    const sharedIds = new Set(goalsSharingSavings.map((g) => g.id));
    for (const g of evaluated) {
      if (sharedIds.has(g.id)) {
        g.sharesSavingsCapacity = true;
      }
    }
  }

  const sharedCapacityExceeded =
    savingsCap !== null && totalPlannedMonthly.gt(savingsCap);
  const sharedCapacityShortfall = sharedCapacityExceeded
    ? totalPlannedMonthly.minus(savingsCap).toFixed(2)
    : null;

  const totalAccumulatedActive = independentAccumulatedActive.plus(
    deduplicatedLinkedTotal,
  );
  const deduplicatedOverlapAmount = Total.max(
    0,
    rawAccumulatedActive.minus(totalAccumulatedActive),
  );

  return {
    goals: evaluated,
    activeCount,
    completedCount,
    archivedCount,
    totalTargetActive: totalTargetActive.toFixed(),
    totalAccumulatedActive: totalAccumulatedActive.toFixed(),
    rawAccumulatedActive: rawAccumulatedActive.toFixed(),
    deduplicatedOverlapAmount: deduplicatedOverlapAmount.toFixed(),
    totalPlannedMonthlyContribution: totalPlannedMonthly.toFixed(2),
    sharedCapacityExceeded,
    sharedCapacityShortfall,
    activeGoalsSharingSavingsCapacity,
    overlaps,
  };
}
