import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";

import { findAuthorizedAccount, ownerHandle } from "./identity.mts";
import { authRuntime } from "./runtime";

const activeAccess = cache(async () => {
  const runtime = authRuntime();
  if (!runtime) return null;
  try {
    const session = await runtime.auth();
    const email = session?.user?.email;
    if (!email || !runtime.settings.allowed.has(email)) return null;
    // Auth.js has already revalidated the encrypted token against the bound Google subject and ID.
    const owner = await runtime.db.user.findFirst({
      where: {
        handle: ownerHandle,
        authEmail: email,
        googleSubject: { not: null },
      },
      select: { id: true },
    });
    return owner ? { id: owner.id, email, db: runtime.db } : null;
  } catch {
    return null;
  }
});

export async function getAuthenticatedOwner() {
  const access = await activeAccess();
  return access ? { id: access.id, email: access.email } : null;
}

export async function requireAuthenticatedOwner() {
  const owner = await getAuthenticatedOwner();
  if (!owner) redirect("/login");
  return owner;
}

export async function requireOwnedFinancialAccount(accountId: unknown) {
  const access = await activeAccess();
  const id = z.uuid().safeParse(accountId);
  if (!access || !id.success) return null;
  return findAuthorizedAccount(access.db, access.id, id.data);
}
