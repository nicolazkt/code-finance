import Decimal from "decimal.js";
import type { GoalStatus } from "../../generated/prisma/enums.mts";
import { currentBrazilianDay, isoDay } from "./values.mts";

const Total = Decimal.clone({ precision: 48 });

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
  linkedInvestmentId: string | null;
  linkedInvestmentName: string | null;
  linkedInvestmentBalance: string | null;
  linkedInvestmentAvailable: boolean;
  linkedAllocationAmount: string | null;
  contributions: StoredGoalContribution[];
};

export type GoalOverlapWarning = {
  resourceKey: string;
  resourceLabel: string;
  resourceBalance: string;
  totalAllocated: string;
  excessAmount: string;
  goalIds: string[];
  goalNames: string[];
};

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
  contributedTotal: string;
  linkedResourceLabel: string | null;
  linkedAllocatedAmount: string;
  linkedUnavailable: boolean;
  hasResourceOverlap: boolean;
  accumulatedAmount: string;
  remainingAmount: string;
  progressPercent: number;
  monthsRemaining: number | null;
  suggestedMonthlyContribution: string | null;
  exceedsSavingsCapacity: boolean;
  projectedCompletionMonths: number | null;
  projectedCompletionDate: string | null;
  projectionBasis: "contributions" | "savings-capacity" | null;
  onTrack: boolean | null;
  recentContributions: {
    id: string;
    amount: string;
    date: string;
    note: string | null;
  }[];
};

export type GoalsSummary = {
  goals: GoalEvaluation[];
  activeCount: number;
  completedCount: number;
  archivedCount: number;
  totalTargetActive: string;
  totalAccumulatedActive: string;
  totalPlannedMonthlyContribution: string;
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
 * and explicitly linked accounts/investments. Never treats total net worth as
 * automatically available for every goal, detects cross-goal resource overlaps,
 * and never invents future investment returns.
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
  const savingsCap =
    estimatedSavingsMonthly !== null && new Total(estimatedSavingsMonthly).gt(0)
      ? new Total(estimatedSavingsMonthly)
      : null;

  // First pass: detect resource allocation overlaps across active goals.
  const resourceMap = new Map<
    string,
    {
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
    }
  >();

  for (const goal of goals) {
    let resourceKey: string | null = null;
    let label: string | null = null;
    let resourceBalance: Decimal | null = null;
    let unavailable = false;

    if (goal.linkedInvestmentId) {
      resourceKey = `investment:${goal.linkedInvestmentId}`;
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
    if (resourceBalance !== null) {
      const cap =
        goal.linkedAllocationAmount !== null &&
        new Total(goal.linkedAllocationAmount).gt(0)
          ? new Total(goal.linkedAllocationAmount)
          : resourceBalance;
      allocated = Total.min(cap, resourceBalance);

      if (goal.status === "ACTIVE" && resourceKey && label) {
        const entry = resourceMap.get(resourceKey) ?? {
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
    });
  }

  const overlaps: GoalOverlapWarning[] = [];
  const overlappingGoalIds = new Set<string>();
  for (const [resourceKey, entry] of resourceMap.entries()) {
    if (entry.goalIds.length > 1 && entry.totalAllocated.gt(entry.balance)) {
      overlaps.push({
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

  const ninetyDaysAgo = new Date(today.getTime() - 90 * 86_400_000);
  let totalTargetActive = new Total(0);
  let totalAccumulatedActive = new Total(0);
  let totalPlannedMonthly = new Total(0);
  let activeCount = 0;
  let completedCount = 0;
  let archivedCount = 0;

  const evaluated: GoalEvaluation[] = goals.map((goal) => {
    const targetDec = new Total(goal.targetAmount);
    const contributedDec = goal.contributions.reduce(
      (sum, item) => sum.plus(item.amount),
      new Total(0),
    );
    const link = linkedDetails.get(goal.id)!;
    const accumulatedDec = Total.max(0, contributedDec.plus(link.allocated));
    const remainingDec = Total.max(0, targetDec.minus(accumulatedDec));
    const progressPercent = targetDec.gt(0)
      ? Math.min(
          100,
          Math.round(accumulatedDec.div(targetDec).times(100).toNumber()),
        )
      : 0;

    const monthsRemaining =
      goal.targetDate && goal.status === "ACTIVE"
        ? monthsBetween(today, goal.targetDate)
        : null;

    const suggestedMonthlyDec =
      goal.status === "ACTIVE" &&
      remainingDec.gt(0) &&
      monthsRemaining !== null &&
      monthsRemaining > 0
        ? remainingDec.div(monthsRemaining)
        : null;

    const exceedsSavingsCapacity =
      suggestedMonthlyDec !== null &&
      savingsCap !== null &&
      suggestedMonthlyDec.gt(savingsCap);

    // Recent 90-day average planning contributions (without assuming investment yield)
    const recentContribs = goal.contributions.filter(
      (c) => c.contributionDate >= ninetyDaysAgo,
    );
    const recentContribSum = recentContribs.reduce(
      (sum, c) => sum.plus(c.amount),
      new Total(0),
    );
    const avgMonthlyContrib = recentContribSum.gt(0)
      ? recentContribSum.div(3)
      : null;

    let projectedCompletionMonths: number | null = null;
    let projectionBasis: "contributions" | "savings-capacity" | null = null;
    if (goal.status === "ACTIVE" && remainingDec.gt(0)) {
      if (avgMonthlyContrib && avgMonthlyContrib.gt(0)) {
        projectedCompletionMonths = Math.min(
          600,
          Math.ceil(remainingDec.div(avgMonthlyContrib).toNumber()),
        );
        projectionBasis = "contributions";
      } else if (savingsCap && savingsCap.gt(0)) {
        projectedCompletionMonths = Math.min(
          600,
          Math.ceil(remainingDec.div(savingsCap).toNumber()),
        );
        projectionBasis = "savings-capacity";
      }
    }

    const projectedCompletionDate =
      projectedCompletionMonths !== null
        ? addMonthsIso(today, projectedCompletionMonths)
        : null;

    const onTrack =
      goal.status === "COMPLETED" || remainingDec.eq(0)
        ? true
        : monthsRemaining !== null && projectedCompletionMonths !== null
          ? projectedCompletionMonths <= monthsRemaining
          : null;

    if (goal.status === "ACTIVE") {
      activeCount += 1;
      totalTargetActive = totalTargetActive.plus(targetDec);
      totalAccumulatedActive = totalAccumulatedActive.plus(accumulatedDec);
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
      targetDate: goal.targetDate ? isoDay(goal.targetDate) : null,
      contributedTotal: contributedDec.toFixed(),
      linkedResourceLabel: link.label,
      linkedAllocatedAmount: link.allocated.toFixed(),
      linkedUnavailable: link.unavailable,
      hasResourceOverlap: overlappingGoalIds.has(goal.id),
      accumulatedAmount: accumulatedDec.toFixed(),
      remainingAmount: remainingDec.toFixed(),
      progressPercent,
      monthsRemaining,
      suggestedMonthlyContribution: suggestedMonthlyDec
        ? suggestedMonthlyDec.toFixed(2)
        : null,
      exceedsSavingsCapacity,
      projectedCompletionMonths,
      projectedCompletionDate,
      projectionBasis,
      onTrack,
      recentContributions: goal.contributions.slice(0, 8).map((c) => ({
        id: c.id,
        amount: new Total(c.amount).toFixed(),
        date: isoDay(c.contributionDate),
        note: c.note,
      })),
    };
  });

  return {
    goals: evaluated,
    activeCount,
    completedCount,
    archivedCount,
    totalTargetActive: totalTargetActive.toFixed(),
    totalAccumulatedActive: totalAccumulatedActive.toFixed(),
    totalPlannedMonthlyContribution: totalPlannedMonthly.toFixed(2),
    overlaps,
  };
}
