import { z } from "zod";

export class PluggyEnvError extends Error {}

const itemIds = z
  .string()
  .transform((value) => [
    ...new Set(value.split(",").map((id) => id.trim().toLowerCase())),
  ])
  .pipe(z.array(z.guid()).min(1).max(5));

const credential = z
  .string()
  .min(1)
  .refine((value) => !/^<[^>]+>$/.test(value));

const schema = z.object({
  PLUGGY_CLIENT_ID: credential,
  PLUGGY_CLIENT_SECRET: credential,
  PLUGGY_ITEM_IDS: itemIds,
});

export function parsePluggyEnv(env: Record<string, string | undefined>) {
  const values = {
    PLUGGY_CLIENT_ID: env.PLUGGY_CLIENT_ID?.trim(),
    PLUGGY_CLIENT_SECRET: env.PLUGGY_CLIENT_SECRET?.trim(),
    PLUGGY_ITEM_IDS: env.PLUGGY_ITEM_IDS?.trim(),
  };
  if (Object.values(values).every((value) => !value)) return null;

  const result = schema.safeParse(values);
  if (!result.success) {
    const fields = Object.keys(result.error.flatten().fieldErrors).join(", ");
    throw new PluggyEnvError(
      `Configuração inválida ou incompleta em .env.local (${fields}).`,
    );
  }

  return {
    clientId: result.data.PLUGGY_CLIENT_ID,
    clientSecret: result.data.PLUGGY_CLIENT_SECRET,
    itemIds: result.data.PLUGGY_ITEM_IDS,
  };
}
