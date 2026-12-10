import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";

import { readOwnerOverview } from "@/server/data/owner-overview.mts";
import { findAuthorizedAccount, ownerHandle } from "./identity.mts";
import { authRuntime } from "./runtime";

const activeAccess = cache(async () => {
  const runtime = authRuntime();
  if (!runtime) return null;
  try {
    const session = await runtime.auth();
    const email = session?.user?.email;
    if (!email || !runtime.settings.allowed.has(email)) return null;
    // Auth.js revalidates the encrypted token against the owner, method and session version.
    const owner = await runtime.db.user.findFirst({
      where: {
        handle: ownerHandle,
        authEmail: email,
      },
      select: { id: true },
    });
    return owner
      ? { id: owner.id, email, db: runtime.db, settings: runtime.settings }
      : null;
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

export async function requireFinancialAccess() {
  const access = await activeAccess();
  if (!access) redirect("/login");
  return access;
}

export async function financialRead<T>(query: Promise<T>): Promise<T> {
  try {
    return await query;
  } catch {
    throw new Error("financial-data-unavailable");
  }
}

export async function requireOwnedFinancialAccount(accountId: unknown) {
  const access = await activeAccess();
  const id = z.uuid().safeParse(accountId);
  if (!access || !id.success) return null;
  return findAuthorizedAccount(access.db, access.id, id.data);
}

export async function requireWorkspaceSettings() {
  const access = await activeAccess();
  if (!access) redirect("/login");
  return {
    email: access.email,
    environment: access.settings.environment,
    googleEnabled: access.settings.google !== null,
  };
}

export async function loadAuthenticatedOverview() {
  const access = await activeAccess();
  if (!access) redirect("/login");
  try {
    return await readOwnerOverview(access.db, access.id);
  } catch {
    return null;
  }
}
