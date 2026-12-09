import type { NextRequest } from "next/server";
import { authRuntime } from "@/server/auth/runtime";

export const runtime = "nodejs";

async function handle(method: "GET" | "POST", request: NextRequest) {
  const auth = authRuntime();
  if (!auth) {
    return Response.json(
      { error: "auth-unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (
    !auth.settings.google &&
    /^\/api\/auth\/(?:signin|callback)\/google\/?$/.test(
      request.nextUrl.pathname,
    )
  ) {
    return Response.json(
      { error: "auth-provider-unavailable" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  const response = await auth.handlers[method](request);
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const GET = (request: NextRequest) => handle("GET", request);
export const POST = (request: NextRequest) => handle("POST", request);
