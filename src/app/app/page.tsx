import type { Metadata } from "next";
import { LogOut } from "lucide-react";

import { leavePrivateArea } from "@/app/login/actions";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { requireAuthenticatedOwner } from "@/server/auth/access";

export const metadata: Metadata = { title: "Área privada | Code Finance" };
export const dynamic = "force-dynamic";

export default async function PrivateHome() {
  const owner = await requireAuthenticatedOwner();
  return (
    <AuthShell privateArea>
      <h1
        id="auth-title"
        className="text-3xl leading-tight font-semibold tracking-[-0.045em] sm:text-4xl"
      >
        Área privada
      </h1>
      <dl className="mt-6 border-t border-border pt-4">
        <dt className="text-sm text-muted-foreground">Conta autenticada</dt>
        <dd className="mt-1 font-medium wrap-anywhere">{owner.email}</dd>
      </dl>
      <form action={leavePrivateArea} className="mt-6">
        <Button
          type="submit"
          className="gap-2 border border-border px-4 motion-safe:transition-colors hover:bg-secondary"
        >
          <LogOut size={17} aria-hidden="true" />
          Sair
        </Button>
      </form>
    </AuthShell>
  );
}
