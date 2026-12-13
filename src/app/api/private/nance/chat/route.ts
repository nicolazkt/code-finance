import { NextResponse } from "next/server";
import { getFinancialAccess } from "@/server/auth/access";
import {
  NanceProviderError,
  readNanceAiConfig,
} from "@/server/ai/nance-provider.mts";
import {
  checkNanceRateLimit,
  runNanceTurn,
} from "@/server/data/nance-chat.mts";
import { nanceChatRequestSchema } from "@/validation/nance-ai.mts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const owner = await getFinancialAccess();
  if (!owner) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid-json", message: "Requisição inválida." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = nanceChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "invalid-input",
        message: parsed.error.issues[0]?.message ?? "Mensagem inválida.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!readNanceAiConfig(process.env)) {
    return NextResponse.json(
      {
        error: "provider-unconfigured",
        message:
          "O Nance AI aguarda a configuração da chave da NVIDIA (NVIDIA_API_KEY) no servidor.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const now = new Date();
  const limit = await checkNanceRateLimit(owner.db, owner.id, now);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: "rate-limited",
        message:
          "Você atingiu o limite de 20 perguntas a cada 15 minutos. Aguarde alguns instantes para continuar.",
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limit.retryAfterSeconds),
        },
      },
    );
  }

  const pref = await owner.db.experiencePreference.findUnique({
    where: { userId: owner.id },
    select: { hidden: true, healthTarget: true },
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };
      try {
        await runNanceTurn({
          db: owner.db,
          userId: owner.id,
          conversationId: parsed.data.conversationId ?? null,
          userMessage: parsed.data.message,
          valuesHidden: pref?.hidden ?? false,
          healthTarget: pref?.healthTarget ?? 3,
          now,
          onEvent: (event) => send(event),
        });
      } catch (err) {
        if (err instanceof NanceProviderError) {
          send({ type: "error", code: err.code, message: err.message });
        } else {
          send({
            type: "error",
            code: "unexpected",
            message:
              "Não foi possível concluir a análise do Nance agora. Tente novamente em instantes.",
          });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control":
        "private, no-cache, no-store, max-age=0, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
