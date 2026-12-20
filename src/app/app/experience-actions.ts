"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  defaultWidgets,
  defaultIndicators,
  densitySchema,
  insightDisplaySchema,
  indicatorSchema,
  periodSchema,
  serializeExperienceWidgets,
  themeSchema,
  widgetSchema,
} from "@/lib/experience";
import { normalizeDisplayName } from "@/lib/greeting";
import { requireFinancialAccess } from "@/server/auth/access";
import { currentBrazilianDay } from "@/domain/finance/values.mts";
import type { FinancialFeedback } from "./finance-actions";

const preferencesSchema = z.object({
  theme: themeSchema,
  period: periodSchema,
  density: densitySchema,
  insightDisplay: insightDisplaySchema,
  healthTarget: z.coerce.number().int().min(1).max(12),
  widgets: widgetSchema.array().max(defaultWidgets.length),
  indicators: indicatorSchema.array().max(defaultIndicators.length),
});

export async function saveExperiencePreferences(
  _: FinancialFeedback,
  form: FormData,
): Promise<FinancialFeedback> {
  const { db, id } = await requireFinancialAccess();
  const fields = preferencesSchema.safeParse({
    ...Object.fromEntries(form),
    widgets: form.getAll("widgets"),
    indicators: form.getAll("indicators"),
  });
  if (!fields.success)
    return { message: "Confira os campos e tente novamente." };
  const values = {
    ...fields.data,
    widgets: serializeExperienceWidgets(fields.data.widgets),
    indicators: [...new Set(fields.data.indicators)],
  };
  await db.experiencePreference.upsert({
    where: { userId: id },
    create: { userId: id, ...values },
    update: values,
  });
  revalidatePath("/app", "layout");
  return { ok: true, message: "Preferências salvas." };
}

export async function setWorkspaceModes(form: FormData) {
  const { db, id } = await requireFinancialAccess();
  const mode = form.get("mode");
  const enabled = form.get("enabled");
  if (
    (mode !== "hidden" && mode !== "collapsed") ||
    (enabled !== "true" && enabled !== "false")
  )
    return;
  const values = { [mode]: enabled === "true" };
  await db.experiencePreference.upsert({
    where: { userId: id },
    create: { userId: id, ...values },
    update: values,
  });
  revalidatePath("/app", "layout");
}

export async function setWorkspaceTheme(theme: unknown) {
  const parsed = themeSchema.safeParse(theme);
  if (!parsed.success) return;
  const { db, id } = await requireFinancialAccess();
  await db.experiencePreference.upsert({
    where: { userId: id },
    create: { userId: id, theme: parsed.data },
    update: { theme: parsed.data },
  });
  revalidatePath("/app", "layout");
}

export async function dismissExperienceInsight(form: FormData) {
  const { db, id } = await requireFinancialAccess();
  const key = z
    .string()
    .regex(/^[a-zA-Z0-9_.:-]{1,100}$/)
    .safeParse(form.get("insight"));
  if (!key.success) return;
  await db.dismissedInsight.upsert({
    where: { userId_key: { userId: id, key: key.data } },
    create: { userId: id, key: key.data },
    update: {},
  });
  revalidatePath("/app", "layout");
}

export async function restoreExperienceInsights() {
  const { db, id } = await requireFinancialAccess();
  await db.dismissedInsight.deleteMany({ where: { userId: id } });
  revalidatePath("/app", "layout");
}

export async function saveHealthCommitment(
  _: FinancialFeedback,
  form: FormData,
): Promise<FinancialFeedback> {
  const { db, id } = await requireFinancialAccess();
  const clear = form.get("clear") === "true";
  const input = z
    .string()
    .trim()
    .regex(/^\d{1,12}(?:[.,]\d{1,2})?$/)
    .safeParse(form.get("amount"));
  if (!input.success && !clear)
    return {
      message: "Informe o valor em reais, com até duas casas decimais.",
    };
  const amount = clear ? null : (input.data?.replace(",", ".") ?? null);
  const values = {
    healthCommitment: amount,
    healthCommitmentDate: amount === null ? null : currentBrazilianDay(),
  };
  await db.experiencePreference.upsert({
    where: { userId: id },
    create: { userId: id, ...values },
    update: values,
  });
  revalidatePath("/app", "layout");
  return {
    ok: true,
    message: clear
      ? "Confirmação removida."
      : "Valor confirmado para os próximos 30 dias.",
  };
}

export async function saveUserDisplayName(
  _: FinancialFeedback,
  form: FormData,
): Promise<FinancialFeedback> {
  const { db, id } = await requireFinancialAccess();
  const raw = form.get("displayName");
  if (typeof raw !== "string" || raw.length > 80) {
    return { message: "Informe um nome de exibição com até 60 caracteres." };
  }
  const displayName = normalizeDisplayName(raw);
  await db.user.update({
    where: { id },
    data: { displayName },
  });
  revalidatePath("/app", "layout");
  return {
    ok: true,
    message: displayName
      ? "Nome de exibição atualizado."
      : "Nome removido. A saudação voltou ao formato genérico.",
  };
}
