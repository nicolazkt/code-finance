"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FinancialFeedback } from "../../finance-actions";
import { requireFinancialAccess } from "@/server/auth/access";
import {
  linkRefund,
  unlinkRefund,
} from "@/server/data/financial-reversals.mts";

const change = z.object({
  id: z.uuid(),
  target: z.uuid(),
  intent: z.enum(["link", "unlink"]),
});

export async function updateRefundLink(
  _: FinancialFeedback,
  form: FormData,
): Promise<FinancialFeedback> {
  const { db, id: owner } = await requireFinancialAccess();
  const input = change.safeParse({
    id: form.get("id"),
    target: form.get("target"),
    intent: form.get("intent"),
  });
  if (!input.success) return { message: "Selecione o lançamento original." };
  const { id, target, intent } = input.data;
  try {
    const changed =
      intent === "link"
        ? await linkRefund(db, owner, id, target)
        : await unlinkRefund(db, owner, id, target);
    if (!changed)
      return {
        message:
          "Confira a conta, a moeda e o valor restante da despesa original.",
      };
    revalidatePath("/app");
    revalidatePath("/app/transacoes", "layout");
    return {
      ok: true,
      message: intent === "link" ? "Estorno vinculado." : "Vínculo removido.",
    };
  } catch {
    return {
      message: "Não foi possível atualizar o vínculo. Tente novamente.",
    };
  }
}
