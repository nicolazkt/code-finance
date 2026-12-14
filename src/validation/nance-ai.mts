import { z } from "zod";

export const nanceChatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Digite uma pergunta para o Nance.")
    .max(1200, "A mensagem deve ter no máximo 1.200 caracteres."),
  conversationId: z.string().uuid().nullable().optional(),
});

export const nanceConversationDeleteSchema = z.union([
  z.object({
    conversationId: z.string().uuid(),
    deleteAll: z.literal(false).optional(),
  }),
  z.object({
    deleteAll: z.literal(true),
  }),
]);

export const nanceConsentSchema = z.object({
  consent: z.boolean(),
});
