"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FinancialFeedback } from "../finance-actions";
import { requireFinancialAccess } from "@/server/auth/access";
import { saveCategoryDetails } from "@/server/data/category-management.mts";
import {
  assignTransactionsBatch,
  reclassifyHistoryPage,
  saveCategoryRule,
  saveNaturalDecision,
} from "@/server/data/financial-categorization.mts";
import {
  batchAssignmentInput,
  categoryRuleInput,
  categoryInput,
  reclassifyHistoryInput,
  resourceId,
} from "@/validation/financial-workspace.mts";

export async function updateCategoryDetails(
  _: FinancialFeedback,
  form: FormData,
): Promise<FinancialFeedback> {
  const { db, id } = await requireFinancialAccess();
  const input = categoryInput.safeParse({
    id: form.get("id") ?? undefined,
    name: form.get("name"),
    color: form.get("color"),
    icon: form.get("icon"),
    parentId: form.get("parentId") ?? "",
  });
  if (!input.success) return { message: "Confira os dados da categoria." };
  try {
    if (!(await saveCategoryDetails(db, id, input.data))) {
      return {
        message:
          "Escolha uma categoria principal disponível. Uma categoria com subcategorias precisa continuar no nível principal.",
      };
    }
    revalidatePath("/app", "layout");
    return { ok: true, message: "Categoria salva." };
  } catch {
    return {
      message: "Não foi possível salvar. Confira se o nome já está em uso.",
    };
  }
}

export async function quickCategoryReview(
  _: FinancialFeedback,
  form: FormData,
): Promise<FinancialFeedback> {
  const { db, id } = await requireFinancialAccess();
  const movement = resourceId.safeParse(form.get("id"));
  const category = form.get("categoryId");
  const input = batchAssignmentInput.safeParse({
    ids: movement.success ? [movement.data] : [],
    categoryId: category === "none" ? null : category,
    overwriteManual: true,
  });
  if (!input.success) return { message: "Selecione uma categoria." };
  try {
    if (!(await assignTransactionsBatch(db, id, input.data)))
      return { message: "Categoria ou movimentação indisponível." };
    revalidatePath("/app", "layout");
    return { ok: true, message: "Categoria atualizada." };
  } catch {
    return { message: "Não foi possível atualizar a categoria." };
  }
}

export async function updateCategoryRule(_: FinancialFeedback, form: FormData) {
  const { db, id } = await requireFinancialAccess();
  const input = categoryRuleInput.safeParse({
    id: form.get("id") ?? undefined,
    name: form.get("name"),
    categoryId: form.get("categoryId"),
    classification: form.get("classification"),
    priority: form.get("priority"),
    enabled: form.get("enabled") === "on",
    originalCategory: form.get("originalCategory"),
    merchantName: form.get("merchantName"),
    description: form.get("description"),
    operationType: form.get("operationType"),
    accountType: form.get("accountType"),
    amountSign: form.get("amountSign"),
  });
  if (!input.success) {
    return {
      message:
        "Informe nome, prioridade, pelo menos um critério e uma categoria ou classificação a aplicar.",
    };
  }
  try {
    if (await saveCategoryRule(db, id, input.data)) {
      revalidatePath("/app/transacoes", "layout");
      return { ok: true, message: "Regra salva." };
    }
  } catch {
    return {
      message:
        "Não foi possível salvar a regra. Confira se o nome já está em uso.",
    };
  }
  return { message: "Confira a categoria e a regra selecionadas." };
}

export async function applyBatchReview(
  _: FinancialFeedback,
  form: FormData,
): Promise<FinancialFeedback> {
  const { db, id } = await requireFinancialAccess();
  const category = form.get("categoryId");
  const input = batchAssignmentInput.safeParse({
    ids: form.getAll("ids"),
    categoryId: category === "none" ? null : category || undefined,
    classification: form.get("classification") || undefined,
    overwriteManual: form.get("overwriteManual") === "on",
  });
  if (!input.success) {
    return { message: "Selecione movimentações e uma decisão para aplicar." };
  }
  try {
    const result = await assignTransactionsBatch(db, id, input.data);
    if (result) {
      revalidatePath("/app", "layout");
      const { selected, categoriesChanged, classificationsChanged } = result;
      return {
        ok: true,
        message:
          `${selected} ${selected === 1 ? "movimentação processada" : "movimentações processadas"}. ` +
          `${categoriesChanged} ${categoriesChanged === 1 ? "categoria alterada" : "categorias alteradas"}. ` +
          `${classificationsChanged} ${classificationsChanged === 1 ? "classificação alterada" : "classificações alteradas"}.`,
      };
    }
  } catch {
    return { message: "Não foi possível concluir o lote. Tente novamente." };
  }
  return { message: "Confira as movimentações e a categoria selecionadas." };
}

export async function reclassifyHistory(after?: string) {
  const { db, id } = await requireFinancialAccess();
  const input = reclassifyHistoryInput.safeParse({ after });
  if (!input.success) return null;
  try {
    const result = await reclassifyHistoryPage(db, id, input.data);
    if (!result.next) revalidatePath("/app", "layout");
    return result;
  } catch {
    return null;
  }
}

const naturalChoiceSchema = z.enum([
  "EXPENSE",
  "INCOME",
  "REVERSAL",
  "INTERNAL_TRANSFER",
  "BILL_PAYMENT",
  "INVESTMENT",
  "OTHER",
]);

export async function saveNaturalTransactionDecision(
  _: FinancialFeedback,
  form: FormData,
): Promise<FinancialFeedback> {
  const { db, id } = await requireFinancialAccess();
  const movement = resourceId.safeParse(form.get("id"));
  const intent = form.get("intent") === "restore" ? "restore" : "save";
  const quickMode = form.get("quickMode") === "1";

  if (!movement.success) {
    return { message: "Movimentação inválida." };
  }

  if (intent === "restore") {
    try {
      const result = await saveNaturalDecision(db, id, {
        id: movement.data,
        intent: "restore",
      });
      if (!result) {
        return {
          message:
            "Não foi possível restaurar automaticamente. Confira vínculos existentes.",
        };
      }
      revalidatePath("/app", "layout");
      return { ok: true, message: "Categorização automática restaurada." };
    } catch {
      return { message: "Não foi possível restaurar agora." };
    }
  }

  const choice = naturalChoiceSchema.safeParse(form.get("choice"));
  if (!choice.success) {
    return { message: "Escolha o tipo de movimentação." };
  }
  const rawCategory = form.get("categoryId");
  const parsedCategory =
    !rawCategory || rawCategory === "none"
      ? { success: true as const, data: null }
      : resourceId.safeParse(rawCategory);
  if (!parsedCategory.success) {
    return { message: "Selecione uma categoria válida." };
  }
  const rememberSimilar = form.get("rememberSimilar") === "on";

  try {
    const result = await saveNaturalDecision(db, id, {
      id: movement.data,
      intent: "save",
      choice: choice.data,
      categoryId: parsedCategory.data,
      rememberSimilar,
    });
    if (!result) {
      return {
        message:
          "Não foi possível salvar esta escolha. Confira se há um vínculo ativo ou bloqueio de fatura.",
      };
    }
    revalidatePath("/app", "layout");
    if (quickMode && !rememberSimilar) {
      return { ok: true, message: "Categoria atualizada." };
    }
    if (result.ruleCreated) {
      return {
        ok: true,
        message:
          result.ruleAppliedCount > 0
            ? `Escolha salva e aplicada a mais ${result.ruleAppliedCount} ${result.ruleAppliedCount === 1 ? "movimentação semelhante" : "movimentações semelhantes"}.`
            : "Escolha salva e regra lembrada para próximas movimentações semelhantes.",
      };
    }
    return { ok: true, message: "Escolha salva." };
  } catch {
    return { message: "Não foi possível salvar agora. Tente novamente." };
  }
}
