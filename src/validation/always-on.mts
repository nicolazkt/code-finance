import { z } from "zod";
import {
  validatePushEndpoint,
  validatePushSubscriptionKeys,
} from "../domain/finance/notifications.mts";

export const subscriptionOverrideSchema = z.object({
  signature: z.string().trim().min(4).max(180),
  customName: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  categoryKind: z
    .enum([
      "digital_subscription",
      "recurring_service",
      "fixed_bill",
      "membership",
      "other_recurring",
    ])
    .nullable()
    .optional(),
  cadenceOverride: z
    .enum(["weekly", "monthly", "quarterly", "semiannual", "annual"])
    .nullable()
    .optional(),
  statusOverride: z
    .enum(["confirmed", "ended", "ignored"])
    .nullable()
    .optional(),
  note: z
    .string()
    .trim()
    .max(240)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const automationPreferencesSchema = z.object({
  autoSyncEnabled: z.boolean(),
  pushEnabled: z.boolean(),
  notifySubscriptions: z.boolean(),
  notifyBills: z.boolean(),
  notifyBudgets: z.boolean(),
  notifyGoals: z.boolean(),
  notifySync: z.boolean(),
  notifySyncSuccess: z.boolean(),
  notifyIntelligence: z.boolean(),
  dailyDigestEnabled: z.boolean(),
  quietHoursEnabled: z.boolean(),
  quietHoursStart: z.coerce.number().int().min(0).max(23),
  quietHoursEnd: z.coerce.number().int().min(0).max(23),
  detailedPushAllowed: z.boolean(),
});

export const pushSubscribeSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .min(12)
    .max(2048)
    .superRefine((val, ctx) => {
      const check = validatePushEndpoint(val);
      if (!check.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Endpoint Web Push inválido (${check.reason}).`,
        });
      }
    }),
  keys: z
    .object({
      p256dh: z.string().trim().min(60).max(255),
      auth: z.string().trim().min(16).max(128),
    })
    .superRefine((keys, ctx) => {
      const check = validatePushSubscriptionKeys(keys);
      if (!check.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Chaves criptográficas Web Push inválidas (${check.reason}).`,
        });
      }
    }),
  deviceLabel: z.string().trim().min(1).max(80).default("Este dispositivo"),
});

export const pushUnsubscribeSchema = z.object({
  subscriptionId: z.string().uuid().optional(),
  endpoint: z.string().trim().min(12).max(2048).optional(),
});

export const pushTestSchema = z.object({
  subscriptionId: z.string().uuid().optional(),
  endpoint: z.string().trim().min(12).max(2048).optional(),
});

export const notificationActionSchema = z.object({
  action: z.enum(["read", "read_all", "archive", "delete"]),
  notificationId: z.string().uuid().optional(),
});
