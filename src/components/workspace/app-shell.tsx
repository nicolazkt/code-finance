import { CircleUserRound, LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { DesktopNavigation, MobileNavigation } from "./navigation";
import { WorkspaceModes } from "./workspace-modes";

function Wordmark() {
  return (
    <Link
      href="/app"
      aria-label="Code Finance"
      className="inline-flex min-h-11 items-center gap-2.5 rounded-control pl-2 text-base font-semibold tracking-[-0.035em] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-control bg-primary font-mono text-[0.68rem] font-semibold tracking-tight text-primary-foreground"
      >
        CF
      </span>
      <span>Code Finance</span>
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
        variant={compact ? "ghost" : "outline"}
        size={compact ? "icon" : "md"}
        title={compact ? "Sair" : undefined}
        className={compact ? undefined : "gap-2 px-4"}
      >
        <LogOut size={17} aria-hidden="true" />
        <span className={compact ? "sr-only" : undefined}>Sair</span>
      </Button>
    </form>
  );
}

export function AppShell({
  email,
  preferences,
  children,
  signOut,
}: {
  email: string;
  preferences: {
    hidden: boolean;
    collapsed: boolean;
    theme: "light" | "dark" | "system";
  };
  children: ReactNode;
  signOut: () => Promise<void>;
}) {
  return (
    <WorkspaceModes
      initial={{ hidden: preferences.hidden, collapsed: preferences.collapsed }}
      theme={preferences.theme}
      brand={<Wordmark />}
      sidebar={
        <>
          <div className="workspace-nav-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pt-1 pb-4">
            <DesktopNavigation />
          </div>
          <div className="shrink-0 border-t border-border/70 px-3 py-3">
            <div className="workspace-profile flex min-w-0 items-center gap-1">
              <Link
                href="/app/configuracoes#perfil"
                aria-label="Perfil e configurações"
                className="workspace-nav-link relative flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-control pl-[0.9375rem] pr-2 text-sm hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-colors"
              >
                <CircleUserRound
                  size={18}
                  aria-hidden="true"
                  className="shrink-0 text-accent-foreground"
                />
                <span className="workspace-rail-label min-w-0">
                  <span className="block font-medium">Perfil</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {email}
                  </span>
                </span>
                <span aria-hidden="true" className="workspace-rail-tooltip">
                  Perfil e configurações
                </span>
              </Link>
              <span className="workspace-rail-signout shrink-0">
                <SignOutButton action={signOut} compact />
              </span>
            </div>
          </div>
        </>
      }
      header={
        <div className="min-w-0 lg:hidden">
          <Wordmark />
        </div>
      }
    >
      <main
        id="conteudo"
        tabIndex={-1}
        className="workspace-main mx-auto w-full max-w-[82rem] focus:outline-none"
      >
        {children}
      </main>
      <MobileNavigation />
    </WorkspaceModes>
  );
}
