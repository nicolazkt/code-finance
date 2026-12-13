import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";

export const metadata: Metadata = {
  title: "Sem conexão | Code Finance",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <main className="grid min-h-svh place-items-center bg-background px-6 py-12 text-foreground">
      <section className="w-full max-w-md rounded-panel border border-border bg-surface p-7 text-center shadow-xs">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent text-accent-foreground">
          <WifiOff size={26} aria-hidden="true" />
        </div>
        <p className="mt-4 text-xs font-semibold tracking-wide text-primary uppercase">
          Code Finance
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Você está sem conexão
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
          Por segurança, o Code Finance não armazena saldos, extratos ou dados
          financeiros privados fora da rede. Assim que sua conexão retornar,
          recarregue para acessar sua conta.
        </p>
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link
            href="/app"
            className="inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-5 text-sm font-semibold text-primary-foreground touch-manipulation hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Tentar novamente
          </Link>
        </div>
      </section>
    </main>
  );
}
