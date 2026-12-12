import { z } from "zod";
import { currentBrazilianMonth } from "../domain/finance/presentation.mts";
import { ruleCriteria } from "../domain/finance/categorization.mts";
import {
  categoryColors,
  categoryIcons,
} from "../domain/finance/category-catalog.mts";
import { FinancialClass, ReviewState } from "../generated/prisma/enums.mts";

export const resourceId = z.uuid();
export const displayName = z.string().trim().min(1).max(80);
const optionalId = resourceId.optional();

export const filterSchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    from: z.iso.date(),
    to: z.iso.date(),
    institution: optionalId,
    account: optionalId,
    category: optionalId,
    status: z.enum(["POSTED", "PENDING"]).optional(),
    payment: z.string().trim().min(1).max(60).optional(),
    classification: z.enum(FinancialClass).optional(),
    review: z.enum(ReviewState).optional(),
    attention: z
      .enum(["health", "health-all", "unlinked-refunds", "provisional"])
      .optional(),
    order: z.enum(["newest", "oldest"]).default("newest"),
    after: optionalId,
  })
  .refine(({ from, to }) => from <= to);
export type TransactionFilters = z.infer<typeof filterSchema>;

export function parseTransactionFilters(
  raw: Record<string, string | string[] | undefined>,
) {
  const month = currentBrazilianMonth();
  const query = Object.fromEntries(
    Object.entries(raw).filter(
      ([, value]) => value !== "" && value !== undefined,
    ),
  );
  return filterSchema.safeParse({ ...month, ...query });
}

export const reviewInput = z.object({
  id: resourceId,
  category: z.union([resourceId, z.literal(""), z.literal("automatic")]),
  classification: z.union([
    z.enum(FinancialClass),
    z.literal(["automatic", "keep"]),
  ]),
  review: z.enum(ReviewState),
});

export const categoryInput = z.object({
  id: optionalId,
  name: displayName,
  color: z.enum(categoryColors),
  icon: z.enum(categoryIcons),
  parentId: z
    .union([resourceId, z.literal("")])
    .transform((value) => value || null),
});

const ruleCriterion = z
  .string()
  .trim()
  .max(250)
  .nullish()
  .transform((value) => value || null);

const optionalRuleSelection = <T extends z.ZodType>(schema: T) =>
  z
    .union([schema, z.literal("")])
    .nullish()
    .transform((value) => value || null);

export const categoryRuleInput = z
  .object({
    id: optionalId,
    name: displayName,
    categoryId: optionalRuleSelection(resourceId),
    classification: optionalRuleSelection(z.enum(FinancialClass)),
    priority: z.coerce.number().int().min(1).max(1000),
    enabled: z.boolean(),
    originalCategory: ruleCriterion,
    merchantName: ruleCriterion,
    description: ruleCriterion,
    operationType: ruleCriterion,
    accountType: optionalRuleSelection(z.enum(["BANK", "CREDIT"])),
    amountSign: optionalRuleSelection(z.enum(["POSITIVE", "NEGATIVE"])),
  })
  .refine(({ categoryId, classification }) => !!categoryId || !!classification)
  .refine((rule) => ruleCriteria.some((key) => rule[key] !== null));

export const reclassifyHistoryInput = z.object({ after: optionalId });

export const batchAssignmentInput = z
  .object({
    ids: z.array(resourceId).min(1).max(100),
    categoryId: resourceId.nullable().optional(),
    classification: z.enum(FinancialClass).optional(),
    overwriteManual: z.boolean().optional(),
  })
  .refine(({ ids }) => new Set(ids).size === ids.length)
  .refine(
    ({ categoryId, classification }) =>
      categoryId !== undefined || classification !== undefined,
  );
