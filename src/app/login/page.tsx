import type { Metadata } from "next";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { redirect } from "next/navigation";

import { ThemeControls } from "@/components/theme/theme-controls";
import { getAuthenticatedOwner } from "@/server/auth/access";
import { authRuntime } from "@/server/auth/runtime";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar | Code Finance" };
export const dynamic = "force-dynamic";

function loginMessage(error: string | string[] | undefined) {
  if (error === "AccessDenied" || error === "OAuthAccountNotLinked") {
    return "Use uma conta Google verificada e autorizada para acessar esta instância.";
  }
  if (error) return "Não foi possível concluir o login. Tente novamente.";
  return null;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const enabled = Boolean(authRuntime());
  if (enabled && (await getAuthenticatedOwner())) redirect("/app");
  const message = enabled ? loginMessage((await searchParams).error) : null;

  return (
    <div className="flex min-h-svh flex-col border-t-4 border-primary">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-5 sm:px-10 lg:px-16">
        <Link
          href="/"
          className="rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          Code Finance
        </Link>
        <ThemeControls />
      </header>
      <main className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-10 px-5 pt-14 pb-20 sm:px-10 lg:grid-cols-[1.1fr_1fr] lg:gap-18 lg:px-16">
        <div className="lg:pb-3">
          <p className="flex items-center gap-2 font-mono text-xs font-semibold tracking-wide text-accent-foreground uppercase">
            <LockKeyhole size={15} aria-hidden="true" />
            Instância privada
          </p>
          <p className="mt-5 max-w-2xl text-[clamp(2.6rem,7vw,6.25rem)] leading-[0.99] font-semibold tracking-[-0.055em]">
            Suas finanças, em um espaço privado.
          </p>
        </div>
        <section
          aria-labelledby="entrar"
          className="w-full max-w-xl border-t-2 border-primary pt-6 lg:pt-8"
        >
          <h1
            id="entrar"
            className="text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Entrar no Code Finance
          </h1>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            Entre com a conta Google autorizada para esta instância.
          </p>
          {message && (
            <p
              role="alert"
              className="mt-4 border-s-2 border-negative ps-3 text-sm leading-relaxed text-negative"
            >
              {message}
            </p>
          )}
          <LoginForm enabled={enabled} />
          {!enabled && (
            <p
              role="status"
              className="mt-4 text-sm leading-relaxed text-muted-foreground"
            >
              O acesso ainda não está configurado neste ambiente.
            </p>
          )}
        </section>
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto w-full max-w-7xl px-5 py-5 text-sm text-muted-foreground sm:px-10 lg:px-16">
          Um projeto Code Fable
        </div>
      </footer>
    </div>
  );
}
