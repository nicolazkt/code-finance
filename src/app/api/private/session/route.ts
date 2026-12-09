import { getAuthenticatedOwner } from "@/server/auth/access";

export const runtime = "nodejs";

export async function GET() {
  const owner = await getAuthenticatedOwner();
  return Response.json(
    owner ? { user: { email: owner.email } } : { error: "unauthorized" },
    {
      status: owner ? 200 : 401,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
