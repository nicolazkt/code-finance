import { createHash } from "node:crypto";
import { Decimal } from "decimal.js";
import { catalogObservation } from "./asset-observations.mts";
import { isoDay } from "./values.mts";

export type LegacyRecoveryInvestment = {
  id: string;
  connectionId: string;
  status: string | null;
};

export type LegacyRecoverySnapshot = {
  investmentId: string;
  currency: string | null;
  balance: { toString(): string } | string | null;
  positionDate: Date | null;
  catalogToken: string | null;
};

export type LegacyRecoveryObservation = {
  connectionId: string;
  cohort: string;
  value: { toString(): string } | string | null;
};

export type LegacyRecoveryPlanRow = {
  connectionId: string;
  observedOn: Date;
  cohort: string;
  value: string;
  action: "create" | "already-present";
  activePositionCount: number;
  totalPctDeltaToReference: number | null;
  maxPositionPctDeltaToReference: number;
};

export type LegacyRecoveryEvaluation = {
  ok: boolean;
  reasons: string[];
  checks: {
    exactInvestmentSetMatch: boolean;
    noNullOrNegativeActiveBalances: boolean;
    noNullOrFuturePositionDates: boolean;
    withdrawnPositionsZeroed: boolean;
    noMovementsInTransition: boolean;
    cohortHashesMatchReference: boolean;
    referenceSumsMatchRecorded: boolean;
    deltasWithinRealisticBound: boolean;
    noExistingConflicts: boolean;
  };
  targetDay: string;
  referenceDay: string;
  plannedRows: LegacyRecoveryPlanRow[];
};

const MAX_NO_MOVEMENT_DAILY_DELTA_PCT = 2.0;

function sha256Members(members: string[]) {
  return createHash("sha256").update(JSON.stringify(members)).digest("hex");
}

/**
 * Evaluates and plans an idempotent recovery of legacy `DashboardCatalogObservation` rows
 * for `step = "INVESTMENTS"` on `targetDate` (e.g. 2026-12-10) by validating 100% integrity
 * against the verified `referenceDate` (e.g. 2026-12-11).
 */
export function evaluateLegacyInvestmentObservationRecovery({
  targetDate,
  referenceDate,
  investments,
  targetSnapshots,
  referenceSnapshots,
  referenceObservations,
  existingTargetObservations,
  movementsInWindowCount,
}: {
  targetDate: Date;
  referenceDate: Date;
  investments: LegacyRecoveryInvestment[];
  targetSnapshots: LegacyRecoverySnapshot[];
  referenceSnapshots: LegacyRecoverySnapshot[];
  referenceObservations: LegacyRecoveryObservation[];
  existingTargetObservations: LegacyRecoveryObservation[];
  movementsInWindowCount: number;
}): LegacyRecoveryEvaluation {
  const targetDay = isoDay(targetDate);
  const referenceDay = isoDay(referenceDate);
  const reasons: string[] = [];

  const targetById = new Map(targetSnapshots.map((s) => [s.investmentId, s]));
  const refById = new Map(referenceSnapshots.map((s) => [s.investmentId, s]));

  const exactInvestmentSetMatch =
    targetSnapshots.length > 0 &&
    targetById.size === targetSnapshots.length &&
    refById.size === referenceSnapshots.length &&
    targetById.size === refById.size &&
    [...targetById.keys()].every((id) => refById.has(id));
  if (!exactInvestmentSetMatch) {
    reasons.push("conjunto-de-snapshots-diverge-da-referencia");
  }

  const noMovementsInTransition = movementsInWindowCount === 0;
  if (!noMovementsInTransition) {
    reasons.push("existem-movimentacoes-entre-data-alvo-e-referencia");
  }

  const invById = new Map(investments.map((i) => [i.id, i]));
  const withdrawnPositionsZeroed = targetSnapshots
    .filter((s) => invById.get(s.investmentId)?.status === "TOTAL_WITHDRAWAL")
    .every(
      (s) => s.balance !== null && new Decimal(s.balance.toString()).isZero(),
    );
  if (!withdrawnPositionsZeroed) {
    reasons.push("posicao-encerrada-com-saldo-nao-zero");
  }

  const connIds = [...new Set(investments.map((i) => i.connectionId))].sort();
  const refObsByConn = new Map(
    referenceObservations.map((o) => [o.connectionId, o]),
  );
  const existingTargetByConn = new Map(
    existingTargetObservations.map((o) => [o.connectionId, o]),
  );

  let noNullOrNegativeActiveBalances = true;
  let noNullOrFuturePositionDates = true;
  let cohortHashesMatchReference = true;
  let referenceSumsMatchRecorded = true;
  let deltasWithinRealisticBound = true;
  let noExistingConflicts = true;

  const plannedRows: LegacyRecoveryPlanRow[] = [];

  for (const connId of connIds) {
    const connActive = investments.filter(
      (i) =>
        i.connectionId === connId &&
        i.status !== "PENDING" &&
        i.status !== "TOTAL_WITHDRAWAL",
    );
    const refObs = refObsByConn.get(connId);
    if (!refObs || refObs.value === null) {
      cohortHashesMatchReference = false;
      referenceSumsMatchRecorded = false;
      reasons.push("observacao-de-referencia-ausente");
      continue;
    }

    const activeTargetRows: {
      id: string;
      currency: string | null;
      amount: string | null;
    }[] = [];
    let sumTarget = new Decimal(0);
    let sumRef = new Decimal(0);
    let maxPosPct = 0;

    for (const inv of connActive) {
      const sTarget = targetById.get(inv.id);
      const sRef = refById.get(inv.id);
      if (!sTarget || sTarget.balance === null) {
        noNullOrNegativeActiveBalances = false;
        continue;
      }
      const bTarget = new Decimal(sTarget.balance.toString());
      if (bTarget.lt(0)) {
        noNullOrNegativeActiveBalances = false;
      }
      if (!sTarget.positionDate || sTarget.positionDate > targetDate) {
        noNullOrFuturePositionDates = false;
      }
      activeTargetRows.push({
        id: inv.id,
        currency: sTarget.currency,
        amount: sTarget.balance.toString(),
      });
      sumTarget = sumTarget.plus(bTarget);

      if (!sRef || sRef.balance === null) {
        referenceSumsMatchRecorded = false;
        continue;
      }
      const bRef = new Decimal(sRef.balance.toString());
      sumRef = sumRef.plus(bRef);
      if (bTarget.gt(0)) {
        const posPct = bRef
          .minus(bTarget)
          .abs()
          .div(bTarget)
          .times(100)
          .toNumber();
        if (posPct > maxPosPct) maxPosPct = posPct;
      }
    }

    const { members, value } = catalogObservation(activeTargetRows);
    const cohort = sha256Members(members);

    if (cohort !== refObs.cohort) {
      cohortHashesMatchReference = false;
    }
    if (!sumRef.eq(new Decimal(refObs.value.toString()))) {
      referenceSumsMatchRecorded = false;
    }
    const totalPctDelta = sumTarget.gt(0)
      ? Number(sumRef.minus(sumTarget).div(sumTarget).times(100).toFixed(4))
      : null;
    if (
      (totalPctDelta !== null &&
        Math.abs(totalPctDelta) > MAX_NO_MOVEMENT_DAILY_DELTA_PCT) ||
      maxPosPct > MAX_NO_MOVEMENT_DAILY_DELTA_PCT
    ) {
      deltasWithinRealisticBound = false;
    }

    if (value === null) {
      noNullOrNegativeActiveBalances = false;
      continue;
    }

    const existing = existingTargetByConn.get(connId);
    let action: "create" | "already-present" = "create";
    if (existing) {
      const sameCohort = existing.cohort === cohort;
      const sameValue =
        existing.value !== null &&
        new Decimal(existing.value.toString()).eq(new Decimal(value));
      if (sameCohort && sameValue) {
        action = "already-present";
      } else {
        noExistingConflicts = false;
        reasons.push("observacao-existente-conflitante");
        continue;
      }
    }

    plannedRows.push({
      connectionId: connId,
      observedOn: targetDate,
      cohort,
      value,
      action,
      activePositionCount: connActive.length,
      totalPctDeltaToReference: totalPctDelta,
      maxPositionPctDeltaToReference: Number(maxPosPct.toFixed(4)),
    });
  }

  if (!noNullOrNegativeActiveBalances) {
    reasons.push("saldo-ativo-nulo-ou-negativo");
  }
  if (!noNullOrFuturePositionDates) {
    reasons.push("position-date-nula-ou-futura");
  }
  if (!cohortHashesMatchReference) {
    reasons.push("cohort-sha256-diverge-da-referencia");
  }
  if (!referenceSumsMatchRecorded) {
    reasons.push("soma-da-referencia-diverge-da-observacao");
  }
  if (!deltasWithinRealisticBound) {
    reasons.push("variacao-diaria-fora-do-limite-conservador");
  }

  const checks = {
    exactInvestmentSetMatch,
    noNullOrNegativeActiveBalances,
    noNullOrFuturePositionDates,
    withdrawnPositionsZeroed,
    noMovementsInTransition,
    cohortHashesMatchReference,
    referenceSumsMatchRecorded,
    deltasWithinRealisticBound,
    noExistingConflicts,
  };

  const ok =
    Object.values(checks).every(Boolean) &&
    plannedRows.length > 0 &&
    reasons.length === 0;

  return {
    ok,
    reasons,
    checks,
    targetDay,
    referenceDay,
    plannedRows,
  };
}

/**
 * Verifies post-write that every planned recovery observation is persisted
 * with the exact expected `cohort` and `value` (catches concurrent writes or silent skips).
 */
export function verifyPersistedLegacyObservations(
  plannedRows: LegacyRecoveryPlanRow[],
  persistedRows: LegacyRecoveryObservation[],
): { ok: boolean; verifiedCount: number; mismatches: number } {
  const byConn = new Map(persistedRows.map((row) => [row.connectionId, row]));
  let verifiedCount = 0;
  let mismatches = 0;
  for (const planned of plannedRows) {
    const persisted = byConn.get(planned.connectionId);
    const sameCohort = persisted?.cohort === planned.cohort;
    const sameValue =
      persisted?.value !== null &&
      persisted?.value !== undefined &&
      new Decimal(persisted.value.toString()).eq(new Decimal(planned.value));
    if (sameCohort && sameValue) verifiedCount += 1;
    else mismatches += 1;
  }
  return {
    ok: mismatches === 0 && verifiedCount === plannedRows.length,
    verifiedCount,
    mismatches,
  };
}
