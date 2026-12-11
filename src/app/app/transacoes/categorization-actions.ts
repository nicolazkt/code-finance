"use server";

import { revalidatePath } from "next/cache";
import type { FinancialFeedback } from "../finance-actions";
import { requireFinancialAccess } from "@/server/auth/access";
import { saveCategoryRule } from "@/server/data/financial-categorization.mts";
import { categoryRuleInput } from "@/validation/financial-workspace.mts";

export async function updateCategoryRule(_: FinancialFeedback, form: FormData) {
  const { db, id } = await requireFinancialAccess();
  const input = categoryRuleInput.safeParse({
    id: form.get("id") ?? undefined,
    name: form.get("name"),
    categoryId: form.get("categoryId"),
    priority: form.get("priority"),
    enabled: form.get("enabled") === "on",
    originalCategory: form.get("originalCategory"),
    merchantName: form.get("merchantName"),
    description: form.get("description"),
    operationType: form.get("operationType"),
  });
  if (!input.success) {
    return {
      message:
        "Confira o nome, a categoria, a prioridade e preencha pelo menos um critério.",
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
