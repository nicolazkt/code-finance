import { z } from "zod";
import { currentBrazilianMonth } from "../domain/finance/presentation.mts";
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
    classification: z.enum(FinancialClass).optional(),
    review: z.enum(ReviewState).optional(),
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
  category: z.union([resourceId, z.literal("")]),
  classification: z.enum(FinancialClass),
  review: z.enum(ReviewState),
});
