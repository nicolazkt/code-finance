"use server";

import { revalidatePath } from "next/cache";
import { requireFinancialAccess } from "@/server/auth/access";
import {
  addCategory,
  addStarterCategories,
  linkTransfer,
  renameCategory,
  saveReview,
  unlinkTransfer,
} from "@/server/data/financial-decisions.mts";
import { runManualSync } from "@/server/data/manual-sync.mts";
import {
  displayName,
  resourceId,
  reviewInput,
} from "@/validation/financial-workspace.mts";

export type FinancialFeedback = { message?: string; ok?: boolean };
const invalid: FinancialFeedback = { message: "Confira os dados informados." };
const unavailable: FinancialFeedback = {
  message: "Não foi possível concluir. Confira o registro e tente novamente.",
};

function completed(message: string): FinancialFeedback {
  revalidatePath("/app", "layout");
  return { ok: true, message };
}

export async function renameConnection(_: FinancialFeedback, form: FormData) {
  const access = await requireFinancialAccess();
  const id = resourceId.safeParse(form.get("id"));
  const name = displayName.safeParse(form.get("name"));
  if (!id.success || !name.success) return invalid;
  try {
    const result = await access.db.bankConnection.updateMany({
      where: { id: id.data, userId: access.id },
      data: { displayName: name.data },
    });
    return result.count ? completed("Nome da conexão salvo.") : unavailable;
  } catch {
    return unavailable;
  }
}

export async function updateCategory(_: FinancialFeedback, form: FormData) {
  const access = await requireFinancialAccess();
  const name = displayName.safeParse(form.get("name"));
  const id = resourceId.safeParse(form.get("id"));
  if (!name.success || (form.has("id") && !id.success)) return invalid;
  try {
    if (id.success) {
      if (!(await renameCategory(access.db, access.id, id.data, name.data)))
        return unavailable;
    } else await addCategory(access.db, access.id, name.data);
    return completed(
      id.success ? "Categoria renomeada." : "Categoria disponível.",
    );
  } catch {
    return unavailable;
  }
}

export async function installCategories() {
  const { db, id } = await requireFinancialAccess();
  try {
    await addStarterCategories(db, id);
    return completed("Categorias iniciais disponíveis.");
  } catch {
    return unavailable;
  }
}

export async function updateReview(_: FinancialFeedback, form: FormData) {
  const { db, id } = await requireFinancialAccess();
  const input = reviewInput.safeParse({
    id: form.get("id"),
    category: form.get("category"),
    classification: form.get("classification"),
    review: form.get("review"),
  });
  if (!input.success) return invalid;
  try {
    return (await saveReview(db, id, input.data))
      ? completed("Revisão salva.")
      : unavailable;
  } catch {
    return unavailable;
  }
}

export async function changeTransfer(_: FinancialFeedback, form: FormData) {
  const { db, id } = await requireFinancialAccess();
  const entry = resourceId.safeParse(form.get("id"));
  const target = resourceId.safeParse(form.get("target"));
  const intent = form.get("intent");
  if (
    !entry.success ||
    !target.success ||
    (intent !== "link" && intent !== "unlink")
  )
    return invalid;
  try {
    const changed = await (intent === "link" ? linkTransfer : unlinkTransfer)(
      db,
      id,
      entry.data,
      target.data,
    );
    return changed
      ? completed(
          intent === "link" ? "Transferência vinculada." : "Vínculo removido.",
        )
      : {
          message:
            "O vínculo não pôde ser alterado. Confira as duas movimentações e os vínculos existentes.",
        };
  } catch {
    return unavailable;
  }
}

export type SynchronizationState = Awaited<ReturnType<typeof runManualSync>>;

export async function synchronizeFromWorkspace(
  connectionId: string,
): Promise<SynchronizationState> {
  const access = await requireFinancialAccess();
  const id = resourceId.safeParse(connectionId);
  if (!id.success) return "DISABLED";
  const state = await runManualSync(
    access.db,
    access.id,
    id.data,
    access.settings.environment,
    process.env,
  ).catch(() => "FAILED" as const);
  if (state !== "DISABLED") revalidatePath("/app", "layout");
  return state;
}
