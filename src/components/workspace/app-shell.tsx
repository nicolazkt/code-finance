import { CircleUserRound, LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { ThemeControls } from "@/components/theme/theme-controls";
import { Button } from "@/components/ui/button";
import { DesktopNavigation, MobileNavigation } from "./navigation";

function Wordmark() {
  return (
    <Link
      href="/app"
      className="inline-flex min-h-11 items-center gap-2.5 rounded-md text-base font-semibold tracking-[-0.035em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-md bg-primary font-mono text-[0.68rem] font-semibold tracking-tight text-primary-foreground"
      >
        CF
      </span>
      Code Finance
    </Link>
  );
}

export function SignOutButton({
  action,
  compact = false,
}: {
  action: () => Promise<void>;
  compact?: boolean;
}) {
  return (
    <form action={action}>
      <Button
        type="submit"
        className={
          compact
            ? "px-0 text-muted-foreground hover:bg-secondary hover:text-foreground"
            : "gap-2 border border-border px-4 hover:bg-secondary"
        }
      >
        <LogOut size={17} aria-hidden="true" />
        <span className={compact ? "sr-only" : undefined}>Sair</span>
      </Button>
    </form>
  );
}

export function AppShell({
  email,
  children,
  signOut,
}: {
  email: string;
  children: ReactNode;
  signOut: () => Promise<void>;
}) {
  return (
    <div className="workspace-shell min-h-svh">
      <a
        href="#conteudo"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Ir para o conteúdo
      </a>
      <aside className="workspace-sidebar sticky top-0 hidden h-svh flex-col border-r border-border bg-surface lg:flex">
        <div className="shrink-0 px-5 pt-5 pb-4">
          <Wordmark />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <DesktopNavigation />
        </div>
        <div className="grid shrink-0 gap-3 border-t border-border px-3 py-4">
          <div className="px-1">
            <ThemeControls />
          </div>
          <div className="flex min-w-0 items-center gap-1">
            <Link
              href="/app/configuracoes#perfil"
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-sm hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <CircleUserRound
                size={19}
                aria-hidden="true"
                className="shrink-0 text-accent-foreground"
              />
              <span className="min-w-0">
                <span className="block font-medium">Perfil</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {email}
                </span>
              </span>
            </Link>
            <SignOutButton action={signOut} compact />
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="workspace-mobile-header flex items-center justify-between gap-3 border-b border-border bg-surface lg:hidden">
          <Wordmark />
          <Link
            href="/app/configuracoes#perfil"
            aria-label="Perfil e configurações"
            className="grid size-11 shrink-0 place-items-center rounded-md text-accent-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <CircleUserRound size={22} aria-hidden="true" />
          </Link>
        </header>
        <main
          id="conteudo"
          tabIndex={-1}
          className="workspace-main mx-auto w-full max-w-[82rem] focus:outline-none"
        >
          {children}
        </main>
        <MobileNavigation />
      </div>
    </div>
  );
}
