import type { Metadata } from "next";
import { LogOut } from "lucide-react";

import { leavePrivateArea } from "@/app/login/actions";
import { ThemeControls } from "@/components/theme/theme-controls";
import { Button } from "@/components/ui/button";
import { requireAuthenticatedOwner } from "@/server/auth/access";

export const metadata: Metadata = { title: "Área privada | Code Finance" };
export const dynamic = "force-dynamic";

export default async function PrivateHome() {
  const owner = await requireAuthenticatedOwner();

  return (
    <div className="min-h-svh border-t-4 border-primary">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-5 sm:px-10 lg:px-16">
        <p className="text-lg font-semibold tracking-tight">Code Finance</p>
        <ThemeControls />
      </header>
      <main className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-10 lg:px-16">
        <section className="max-w-xl border-t-2 border-primary pt-6">
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Área privada
          </h1>
          <p className="mt-5 text-muted-foreground">Conta autenticada</p>
          <p className="mt-1 font-semibold wrap-anywhere">{owner.email}</p>
          <form action={leavePrivateArea} className="mt-8">
            <Button
              type="submit"
              className="gap-2 border border-border px-4 hover:bg-secondary"
            >
              <LogOut size={18} aria-hidden="true" />
              Sair
            </Button>
          </form>
        </section>
      </main>
    </div>
  );
}
