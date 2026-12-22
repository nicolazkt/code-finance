import { NextResponse } from "next/server";
import { getFinancialAccess } from "@/server/auth/access";
import {
  assertNanceProviderAllowedForEnvironment,
  NanceProviderError,
  readNanceAiConfig,
} from "@/server/ai/nance-provider.mts";
import {
  acquireNanceGenerationSlot,
  releaseNanceGenerationSlot,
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

  const cfg = readNanceAiConfig(process.env, owner.settings.environment);
  if (!cfg) {
    return NextResponse.json(
      {
        error: "provider-unconfigured",
        message:
          "O Nance AI ainda não está conectado a um provedor de IA neste ambiente.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    assertNanceProviderAllowedForEnvironment(cfg, owner.settings.environment);
  } catch (err) {
    if (err instanceof NanceProviderError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.statusCode, headers: { "Cache-Control": "no-store" } },
      );
    }
    throw err;
  }

  const now = new Date();
  const slot = await acquireNanceGenerationSlot(owner.db, owner.id, now, {
    dailyCallBudget: cfg.dailyCallBudget,
    dailyTokenBudget: cfg.dailyTokenBudget,
    minuteCallLimit: cfg.minuteCallLimit,
    minuteTokenLimit: cfg.minuteTokenLimit,
    requiredProvider: cfg.provider,
  });
  if (!slot.ok) {
    const status = slot.reason === "concurrent" ? 409 : 429;
    return NextResponse.json(
      {
        error: slot.reason,
        message: slot.message,
      },
      {
        status,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(slot.retryAfterSeconds),
        },
      },
    );
  }

  if (!slot.consentGranted) {
    await releaseNanceGenerationSlot(owner.db, owner.id, slot.lockId).catch(
      () => {},
    );
    return NextResponse.json(
      {
        error: "consent_required",
        message:
          "Ative o consentimento de processamento externo do Nance AI antes de enviar perguntas.",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const pref = await owner.db.experiencePreference.findUnique({
    where: { userId: owner.id },
    select: { hidden: true, healthTarget: true },
  });

  const turnAbort = new AbortController();
  const onRequestAbort = () => turnAbort.abort();
  request.signal.addEventListener("abort", onRequestAbort, { once: true });

  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        if (closed || turnAbort.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        } catch {
          closed = true;
        }
      };
      try {
        await runNanceTurn({
          db: owner.db,
          userId: owner.id,
          conversationId: parsed.data.conversationId ?? null,
          userMessage: parsed.data.message,
          valuesHidden: pref?.hidden ?? false,
          healthTarget: pref?.healthTarget ?? 3,
          dbEnvironment: owner.settings.environment,
          now,
          signal: turnAbort.signal,
          enforcePerCallBudget: true,
          budgetLimits: {
            dailyCallBudget: cfg.dailyCallBudget,
            dailyTokenBudget: cfg.dailyTokenBudget,
            minuteCallLimit: cfg.minuteCallLimit,
            minuteTokenLimit: cfg.minuteTokenLimit,
            requiredProvider: cfg.provider,
          },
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
        request.signal.removeEventListener("abort", onRequestAbort);
        await releaseNanceGenerationSlot(owner.db, owner.id, slot.lockId).catch(
          () => {},
        );
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed by client disconnect
          }
        }
      }
    },
    cancel() {
      closed = true;
      turnAbort.abort();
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
