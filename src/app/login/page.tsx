import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/auth-shell";
import { getAuthenticatedOwner } from "@/server/auth/access";
import { authRuntime } from "@/server/auth/runtime";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar | Code Finance" };
export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const runtime = authRuntime();
  if (runtime && (await getAuthenticatedOwner())) redirect("/app");
  const error = (await searchParams).error;
  return (
    <AuthShell>
      <h1
        id="auth-title"
        className="text-3xl leading-tight font-semibold tracking-[-0.045em] sm:text-4xl"
      >
        Entrar
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Acesse sua instância privada do Code Finance.
      </p>
      {runtime && error && (
        <p role="alert" className="mt-5 text-sm leading-relaxed text-negative">
          Não foi possível concluir o login. Tente novamente.
        </p>
      )}
      <LoginForm
        enabled={Boolean(runtime)}
        googleEnabled={Boolean(runtime?.settings.google)}
      />
      {!runtime && (
        <p
          role="status"
          className="mt-4 text-sm leading-relaxed text-muted-foreground"
        >
          O acesso ainda não está configurado neste ambiente.
        </p>
      )}
    </AuthShell>
  );
}
