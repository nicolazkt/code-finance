import { z } from "zod";
import { decimal } from "../domain/finance/values.mts";

export const civilMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Informe um mês válido (AAAA-MM).");

function parseBrazilianAmount(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^R\$\s*/i, "")
    .replace(/\s+/g, "");
  if (!cleaned) return null;
  // Handle pt-BR 1.234,56 vs 1234.56
  const normalized =
    cleaned.includes(",") && cleaned.includes(".")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.includes(",")
        ? cleaned.replace(",", ".")
        : cleaned;
  const dec = decimal(normalized);
  if (!dec || !dec.isFinite()) return null;
  return dec.toFixed(2);
}

export const positiveMoneyInput = z
  .string()
  .trim()
  .max(24)
  .transform((val) => parseBrazilianAmount(val))
  .refine((val): val is string => val !== null && Number(val) > 0, {
    message: "Informe um valor positivo em reais.",
  });

export const signedMoneyInput = z
  .string()
  .trim()
  .max(24)
  .transform((val) => parseBrazilianAmount(val))
  .refine((val): val is string => val !== null && Number(val) !== 0, {
    message: "Informe um valor diferente de zero em reais.",
  });

export const optionalPositiveMoneyInput = z
  .string()
  .trim()
  .max(24)
  .optional()
  .transform((val) => {
    if (!val) return null;
    return parseBrazilianAmount(val);
  })
  .refine((val) => val === null || Number(val) > 0, {
    message: "Informe um valor positivo ou deixe em branco.",
  });

export const upsertOverallBudgetSchema = z.object({
  month: civilMonthSchema,
  overallLimit: optionalPositiveMoneyInput,
  note: z.string().trim().max(240).optional(),
});

export const upsertCategoryBudgetSchema = z.object({
  month: civilMonthSchema,
  categoryId: z.guid(),
  limitAmount: positiveMoneyInput,
});

export const deleteCategoryBudgetSchema = z.object({
  limitId: z.guid(),
});

export const reuseBudgetSchema = z.object({
  fromMonth: civilMonthSchema,
  toMonth: civilMonthSchema,
});

export const applySuggestionsSchema = z.object({
  month: civilMonthSchema,
  overallLimit: optionalPositiveMoneyInput,
  itemsJson: z.string().max(12_000).optional(),
});

export const goalKindSchema = z.enum([
  "emergency",
  "purchase",
  "travel",
  "education",
  "wealth",
  "custom",
]);

export const goalIconSchema = z.enum([
  "shield",
  "shopping-bag",
  "plane",
  "graduation-cap",
  "trending-up",
  "flag",
]);

export const goalColorSchema = z.enum([
  "blue",
  "emerald",
  "amber",
  "violet",
  "rose",
  "slate",
]);

export const goalStatusSchema = z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]);

export const createGoalSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe um nome com ao menos 2 caracteres.")
    .max(80),
  description: z.string().trim().max(240).optional(),
  kind: goalKindSchema.default("custom"),
  icon: goalIconSchema.default("flag"),
  color: goalColorSchema.default("blue"),
  targetAmount: positiveMoneyInput,
  targetDate: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null))
    .refine(
      (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v),
      "Informe uma data válida.",
    ),
  linkedResource: z.string().trim().max(80).optional(),
  linkedAllocationAmount: optionalPositiveMoneyInput,
});

export const updateGoalSchema = createGoalSchema.extend({
  id: z.guid(),
  status: goalStatusSchema.default("ACTIVE"),
});

export const goalContributionSchema = z.object({
  goalId: z.guid(),
  amount: signedMoneyInput,
  contributionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida."),
  note: z.string().trim().max(180).optional(),
});

export const csvSectionSchema = z.enum([
  "monthly",
  "categories",
  "budgets",
  "goals",
]);
