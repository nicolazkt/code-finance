"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFinancialAccess } from "@/server/auth/access";
import { updateBalanceInvestmentTreatment } from "@/server/data/account-wealth.mts";
import { BalanceInvestmentTreatment } from "@/generated/prisma/enums.mts";
import { resourceId } from "@/validation/financial-workspace.mts";
import type { FinancialFeedback } from "../../finance-actions";

const treatmentInput = z.object({
  id: resourceId,
  treatment: z.union([z.enum(BalanceInvestmentTreatment), z.literal("")]),
});

export async function saveBalanceInvestmentTreatment(
  accountId: string,
  _: FinancialFeedback,
  form: FormData,
) {
  const { db, id } = await requireFinancialAccess();
  const input = treatmentInput.safeParse({
    id: accountId,
    treatment: form.get("treatment"),
  });
  if (!input.success) return { message: "Selecione uma opção válida." };
  try {
    const saved = await updateBalanceInvestmentTreatment(
      db,
      id,
      input.data.id,
      input.data.treatment || null,
    );
    if (!saved) return { message: "Conta indisponível." };
  } catch {
    return { message: "Não foi possível salvar. Tente novamente." };
  }
  revalidatePath(`/app/contas/${input.data.id}`);
  revalidatePath("/app");
  return { ok: true, message: "Tratamento do saldo salvo." };
}
