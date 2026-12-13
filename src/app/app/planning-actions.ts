"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFinancialAccess } from "@/server/auth/access";
import {
  addGoalContribution,
  createFinancialGoal,
  deleteFinancialGoal,
  removeCategoryBudgetLimit,
  removeGoalContribution,
  reuseMonthlyBudget,
  saveCategoryBudgetLimit,
  saveOverallBudget,
  updateFinancialGoal,
} from "@/server/data/planning.mts";
import {
  applySuggestionsSchema,
  createGoalSchema,
  deleteCategoryBudgetSchema,
  goalContributionSchema,
  reuseBudgetSchema,
  updateGoalSchema,
  upsertCategoryBudgetSchema,
  upsertOverallBudgetSchema,
} from "@/validation/planning.mts";

export type PlanningFeedback = { ok?: boolean; message?: string };

function revalidatePlanningPaths() {
  revalidatePath("/app");
  revalidatePath("/app/orcamentos");
  revalidatePath("/app/metas");
  revalidatePath("/app/relatorios");
  revalidatePath("/app/insights");
}

function parseLinkedResource(raw: string | undefined): {
  linkedAccountId: string | null;
  linkedInvestmentId: string | null;
} {
  if (!raw || raw === "none") {
    return { linkedAccountId: null, linkedInvestmentId: null };
  }
  const [kind, id] = raw.split(":");
  if (!z.guid().safeParse(id).success) {
    return { linkedAccountId: null, linkedInvestmentId: null };
  }
  if (kind === "account") {
    return { linkedAccountId: id, linkedInvestmentId: null };
  }
  if (kind === "investment") {
    return { linkedAccountId: null, linkedInvestmentId: id };
  }
  return { linkedAccountId: null, linkedInvestmentId: null };
}

export async function upsertOverallBudgetAction(
  _prev: PlanningFeedback,
  formData: FormData,
): Promise<PlanningFeedback> {
  const owner = await requireFinancialAccess();
  const parsed = upsertOverallBudgetSchema.safeParse({
    month: formData.get("month"),
    overallLimit: formData.get("overallLimit")?.toString() ?? "",
    note: formData.get("note")?.toString() ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }
  await saveOverallBudget(owner.db, owner.id, parsed.data);
  revalidatePlanningPaths();
  return { ok: true, message: "Orçamento geral salvo." };
}

export async function upsertCategoryBudgetAction(
  _prev: PlanningFeedback,
  formData: FormData,
): Promise<PlanningFeedback> {
  const owner = await requireFinancialAccess();
  const parsed = upsertCategoryBudgetSchema.safeParse({
    month: formData.get("month"),
    categoryId: formData.get("categoryId"),
    limitAmount: formData.get("limitAmount")?.toString() ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }
  try {
    await saveCategoryBudgetLimit(owner.db, owner.id, parsed.data);
  } catch {
    return { ok: false, message: "Categoria não encontrada para este perfil." };
  }
  revalidatePlanningPaths();
  return { ok: true, message: "Limite da categoria salvo." };
}

export async function deleteCategoryBudgetAction(formData: FormData) {
  const owner = await requireFinancialAccess();
  const parsed = deleteCategoryBudgetSchema.safeParse({
    limitId: formData.get("limitId"),
  });
  if (!parsed.success) return;
  await removeCategoryBudgetLimit(owner.db, owner.id, parsed.data.limitId);
  revalidatePlanningPaths();
}

export async function reusePreviousBudgetAction(formData: FormData) {
  const owner = await requireFinancialAccess();
  const parsed = reuseBudgetSchema.safeParse({
    fromMonth: formData.get("fromMonth"),
    toMonth: formData.get("toMonth"),
  });
  if (!parsed.success) return;
  await reuseMonthlyBudget(
    owner.db,
    owner.id,
    parsed.data.fromMonth,
    parsed.data.toMonth,
  );
  revalidatePlanningPaths();
}

const suggestedItemSchema = z.array(
  z.object({
    categoryId: z.guid(),
    limitAmount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  }),
);

export async function applyBudgetSuggestionsAction(formData: FormData) {
  const owner = await requireFinancialAccess();
  const parsed = applySuggestionsSchema.safeParse({
    month: formData.get("month"),
    overallLimit: formData.get("overallLimit")?.toString() ?? "",
    itemsJson: formData.get("itemsJson")?.toString(),
  });
  if (!parsed.success) return;

  if (parsed.data.overallLimit) {
    await saveOverallBudget(owner.db, owner.id, {
      month: parsed.data.month,
      overallLimit: parsed.data.overallLimit,
    });
  }
  if (parsed.data.itemsJson) {
    try {
      const rawItems = JSON.parse(parsed.data.itemsJson);
      const validItems = suggestedItemSchema.safeParse(rawItems);
      if (validItems.success) {
        for (const item of validItems.data.slice(0, 12)) {
          await saveCategoryBudgetLimit(owner.db, owner.id, {
            month: parsed.data.month,
            categoryId: item.categoryId,
            limitAmount: item.limitAmount,
          }).catch(() => undefined);
        }
      }
    } catch {
      // ignore malformed suggestions payload
    }
  }
  revalidatePlanningPaths();
}

export async function createGoalAction(
  _prev: PlanningFeedback,
  formData: FormData,
): Promise<PlanningFeedback> {
  const owner = await requireFinancialAccess();
  const parsed = createGoalSchema.safeParse({
    name: formData.get("name")?.toString() ?? "",
    description: formData.get("description")?.toString() ?? "",
    kind: formData.get("kind")?.toString() ?? "custom",
    icon: formData.get("icon")?.toString() ?? "flag",
    color: formData.get("color")?.toString() ?? "blue",
    targetAmount: formData.get("targetAmount")?.toString() ?? "",
    targetDate: formData.get("targetDate")?.toString() ?? "",
    linkedResource: formData.get("linkedResource")?.toString() ?? "",
    linkedAllocationAmount:
      formData.get("linkedAllocationAmount")?.toString() ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Dados inválidos para a meta.",
    };
  }
  const linked = parseLinkedResource(parsed.data.linkedResource);
  try {
    await createFinancialGoal(owner.db, owner.id, {
      name: parsed.data.name,
      description: parsed.data.description,
      kind: parsed.data.kind,
      icon: parsed.data.icon,
      color: parsed.data.color,
      targetAmount: parsed.data.targetAmount,
      targetDate: parsed.data.targetDate,
      linkedAccountId: linked.linkedAccountId,
      linkedInvestmentId: linked.linkedInvestmentId,
      linkedAllocationAmount: parsed.data.linkedAllocationAmount,
    });
  } catch {
    return {
      ok: false,
      message: "Não foi possível vincular o recurso selecionado.",
    };
  }
  revalidatePlanningPaths();
  return { ok: true, message: "Meta criada com sucesso." };
}

export async function updateGoalAction(
  _prev: PlanningFeedback,
  formData: FormData,
): Promise<PlanningFeedback> {
  const owner = await requireFinancialAccess();
  const parsed = updateGoalSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name")?.toString() ?? "",
    description: formData.get("description")?.toString() ?? "",
    kind: formData.get("kind")?.toString() ?? "custom",
    icon: formData.get("icon")?.toString() ?? "flag",
    color: formData.get("color")?.toString() ?? "blue",
    targetAmount: formData.get("targetAmount")?.toString() ?? "",
    targetDate: formData.get("targetDate")?.toString() ?? "",
    status: formData.get("status")?.toString() ?? "ACTIVE",
    linkedResource: formData.get("linkedResource")?.toString() ?? "",
    linkedAllocationAmount:
      formData.get("linkedAllocationAmount")?.toString() ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }
  const linked = parseLinkedResource(parsed.data.linkedResource);
  try {
    await updateFinancialGoal(owner.db, owner.id, {
      id: parsed.data.id,
      name: parsed.data.name,
      description: parsed.data.description,
      kind: parsed.data.kind,
      icon: parsed.data.icon,
      color: parsed.data.color,
      targetAmount: parsed.data.targetAmount,
      targetDate: parsed.data.targetDate,
      status: parsed.data.status,
      linkedAccountId: linked.linkedAccountId,
      linkedInvestmentId: linked.linkedInvestmentId,
      linkedAllocationAmount: parsed.data.linkedAllocationAmount,
    });
  } catch {
    return { ok: false, message: "Meta ou recurso não encontrado." };
  }
  revalidatePlanningPaths();
  return { ok: true, message: "Meta atualizada." };
}

export async function addGoalContributionAction(
  _prev: PlanningFeedback,
  formData: FormData,
): Promise<PlanningFeedback> {
  const owner = await requireFinancialAccess();
  const parsed = goalContributionSchema.safeParse({
    goalId: formData.get("goalId"),
    amount: formData.get("amount")?.toString() ?? "",
    contributionDate: formData.get("contributionDate")?.toString() ?? "",
    note: formData.get("note")?.toString() ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Dados inválidos para o aporte.",
    };
  }
  try {
    await addGoalContribution(owner.db, owner.id, parsed.data);
  } catch {
    return { ok: false, message: "Meta não encontrada." };
  }
  revalidatePlanningPaths();
  return { ok: true, message: "Aporte de planejamento registrado." };
}

export async function deleteGoalContributionAction(formData: FormData) {
  const owner = await requireFinancialAccess();
  const id = z.guid().safeParse(formData.get("contributionId"));
  if (!id.success) return;
  await removeGoalContribution(owner.db, owner.id, id.data);
  revalidatePlanningPaths();
}

export async function deleteGoalAction(formData: FormData) {
  const owner = await requireFinancialAccess();
  const id = z.guid().safeParse(formData.get("goalId"));
  if (!id.success) return;
  await deleteFinancialGoal(owner.db, owner.id, id.data);
  revalidatePlanningPaths();
}
