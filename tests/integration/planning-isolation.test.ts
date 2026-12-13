import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { databaseConfig } from "../../src/config/database.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import {
  addGoalContribution,
  createFinancialGoal,
  deleteFinancialGoal,
  readBudgetsWorkspace,
  readGoalsWorkspace,
  removeCategoryBudgetLimit,
  saveCategoryBudgetLimit,
  saveOverallBudget,
} from "../../src/server/data/planning.mts";

const db = createDatabase(
  databaseConfig({ ...process.env, CODEFINANCE_DB_ENV: "test" }).url,
);

async function createOwner() {
  return db.user.create({
    data: { handle: `planning-test-${randomUUID()}` },
    select: { id: true },
  });
}

afterAll(() => db.$disconnect());

it("isola estritamente orçamentos, limites de categoria, metas e aportes por proprietário", async () => {
  const ownerA = await createOwner();
  const ownerB = await createOwner();

  const catA = await db.category.create({
    data: {
      userId: ownerA.id,
      name: `Alimentação ${randomUUID().slice(0, 6)}`,
    },
    select: { id: true },
  });

  await saveOverallBudget(db, ownerA.id, {
    month: "2026-12",
    overallLimit: "3200.00",
    note: "Plano A",
  });
  const limitA = await saveCategoryBudgetLimit(db, ownerA.id, {
    month: "2026-12",
    categoryId: catA.id,
    limitAmount: "900.00",
  });

  // Owner B não pode anexar categoria de Owner A nem remover limite de Owner A
  await expect(
    saveCategoryBudgetLimit(db, ownerB.id, {
      month: "2026-12",
      categoryId: catA.id,
      limitAmount: "500.00",
    }),
  ).rejects.toThrow("category-not-found");

  await removeCategoryBudgetLimit(db, ownerB.id, limitA.id);
  const budgetsA = await readBudgetsWorkspace(db, ownerA.id, {
    month: "2026-12",
  });
  expect(budgetsA.evaluation.overallLimit).toBe("3200");
  expect(budgetsA.evaluation.categories).toHaveLength(1);

  const budgetsB = await readBudgetsWorkspace(db, ownerB.id, {
    month: "2026-12",
  });
  expect(budgetsB.evaluation.overallLimit).toBeNull();
  expect(budgetsB.evaluation.categories).toHaveLength(0);

  // Metas e aportes: Owner B não pode aportar nem excluir meta de Owner A
  const goalA = await createFinancialGoal(db, ownerA.id, {
    name: "Reserva Owner A",
    kind: "emergency",
    icon: "shield",
    color: "blue",
    targetAmount: "10000.00",
    targetDate: "2027-12-01",
    linkedAccountId: null,
    linkedInvestmentId: null,
    linkedAllocationAmount: null,
  });

  await addGoalContribution(db, ownerA.id, {
    goalId: goalA.id,
    amount: "1250.50",
    contributionDate: "2026-12-10",
    note: "Aporte A",
  });

  await expect(
    addGoalContribution(db, ownerB.id, {
      goalId: goalA.id,
      amount: "999.00",
      contributionDate: "2026-12-11",
    }),
  ).rejects.toThrow("goal-not-found");

  await deleteFinancialGoal(db, ownerB.id, goalA.id);

  const goalsA = await readGoalsWorkspace(db, ownerA.id);
  expect(goalsA.summary.goals).toHaveLength(1);
  expect(goalsA.summary.goals[0].accumulatedAmount).toBe("1250.5");

  const goalsB = await readGoalsWorkspace(db, ownerB.id);
  expect(goalsB.summary.goals).toHaveLength(0);
});
