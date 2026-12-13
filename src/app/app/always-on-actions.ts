"use server";

import { revalidatePath } from "next/cache";
import { requireFinancialAccess } from "@/server/auth/access";
import {
  applyNotificationAction,
  saveAutomationPreferences,
} from "@/server/data/notifications.mts";
import {
  clearSubscriptionOverride,
  saveSubscriptionOverride,
} from "@/server/data/subscriptions.mts";
import { revokePushSubscription } from "@/server/notifications/web-push.mts";
import {
  automationPreferencesSchema,
  notificationActionSchema,
  subscriptionOverrideSchema,
} from "@/validation/always-on.mts";

export type ActionFeedback = { ok?: boolean; message?: string };

function revalidateAlwaysOn() {
  revalidatePath("/app");
  revalidatePath("/app/assinaturas");
  revalidatePath("/app/contas");
  revalidatePath("/app/configuracoes");
  revalidatePath("/app/notificacoes");
  revalidatePath("/app/insights");
}

export async function saveSubscriptionOverrideAction(
  _prev: ActionFeedback,
  formData: FormData,
): Promise<ActionFeedback> {
  const owner = await requireFinancialAccess();
  const rawCategory = formData.get("categoryKind")?.toString() || null;
  const rawCadence = formData.get("cadenceOverride")?.toString() || null;
  const rawStatus = formData.get("statusOverride")?.toString() || null;

  const parsed = subscriptionOverrideSchema.safeParse({
    signature: formData.get("signature")?.toString() ?? "",
    customName: formData.get("customName")?.toString(),
    categoryKind: rawCategory === "auto" ? null : rawCategory,
    cadenceOverride: rawCadence === "auto" ? null : rawCadence,
    statusOverride: rawStatus === "auto" ? null : rawStatus,
    note: formData.get("note")?.toString(),
  });

  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revise os campos da assinatura.",
    };
  }

  await saveSubscriptionOverride(owner.db, owner.id, parsed.data);
  revalidateAlwaysOn();
  return { ok: true, message: "Preferência da assinatura salva." };
}

export async function quickSubscriptionStatusAction(formData: FormData) {
  const owner = await requireFinancialAccess();
  const signature = formData.get("signature")?.toString() ?? "";
  const status = formData.get("statusOverride")?.toString() ?? "";

  if (status === "restore") {
    if (signature.length >= 4 && signature.length <= 180) {
      await clearSubscriptionOverride(owner.db, owner.id, signature);
    }
    revalidateAlwaysOn();
    return;
  }

  const parsed = subscriptionOverrideSchema.safeParse({
    signature,
    statusOverride: status || null,
  });
  if (!parsed.success) return;

  await saveSubscriptionOverride(owner.db, owner.id, {
    signature: parsed.data.signature,
    statusOverride: parsed.data.statusOverride ?? null,
  });
  revalidateAlwaysOn();
}

export async function saveAutomationPreferencesAction(
  _prev: ActionFeedback,
  formData: FormData,
): Promise<ActionFeedback> {
  const owner = await requireFinancialAccess();
  const bool = (name: string) => formData.get(name) === "on";

  const parsed = automationPreferencesSchema.safeParse({
    autoSyncEnabled: bool("autoSyncEnabled"),
    pushEnabled: bool("pushEnabled"),
    notifySubscriptions: bool("notifySubscriptions"),
    notifyBills: bool("notifyBills"),
    notifyBudgets: bool("notifyBudgets"),
    notifyGoals: bool("notifyGoals"),
    notifySync: bool("notifySync"),
    notifySyncSuccess: bool("notifySyncSuccess"),
    notifyIntelligence: bool("notifyIntelligence"),
    dailyDigestEnabled: bool("dailyDigestEnabled"),
    quietHoursEnabled: bool("quietHoursEnabled"),
    quietHoursStart: formData.get("quietHoursStart")?.toString() ?? "22",
    quietHoursEnd: formData.get("quietHoursEnd")?.toString() ?? "8",
    detailedPushAllowed: bool("detailedPushAllowed"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: "Não foi possível validar as preferências de automação.",
    };
  }

  await saveAutomationPreferences(owner.db, owner.id, parsed.data);
  revalidateAlwaysOn();
  return {
    ok: true,
    message: "Preferências de automação e notificações salvas.",
  };
}

export async function handleNotificationAction(formData: FormData) {
  const owner = await requireFinancialAccess();
  const parsed = notificationActionSchema.safeParse({
    action: formData.get("action")?.toString(),
    notificationId: formData.get("notificationId")?.toString() || undefined,
  });
  if (!parsed.success) return;
  await applyNotificationAction(owner.db, owner.id, parsed.data);
  revalidateAlwaysOn();
}

export async function revokePushDeviceAction(formData: FormData) {
  const owner = await requireFinancialAccess();
  const subscriptionId = formData.get("subscriptionId")?.toString() ?? "";
  if (!subscriptionId) return;
  await revokePushSubscription(owner.db, owner.id, { subscriptionId });
  revalidateAlwaysOn();
}
