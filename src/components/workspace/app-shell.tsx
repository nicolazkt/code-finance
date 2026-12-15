import { CircleUserRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { ServiceWorkerRegistrar } from "@/components/pwa/pwa-manager";
import { NanceAssistantProvider } from "./nance-context";
import { NanceFloatingAssistant } from "./nance-floating-assistant";
import { DesktopNavigation, MobileNavigation } from "./navigation";
import { NotificationBell } from "./notification-bell";
import { SignOutButton } from "./sign-out-button";
import { WorkspaceModes } from "./workspace-modes";

export { SignOutButton };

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

export function AppShell({
  email,
  preferences,
  unreadNotifications = 0,
  children,
  signOut,
}: {
  email: string;
  preferences: {
    hidden: boolean;
    collapsed: boolean;
    theme: "light" | "dark" | "system";
  };
  unreadNotifications?: number;
  children: ReactNode;
  signOut: () => Promise<void>;
}) {
  return (
    <WorkspaceModes
      initial={{ hidden: preferences.hidden, collapsed: preferences.collapsed }}
      theme={preferences.theme}
      brand={<Wordmark />}
      notifications={<NotificationBell unreadCount={unreadNotifications} />}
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
      <NanceAssistantProvider valuesHidden={preferences.hidden}>
        <main
          id="conteudo"
          tabIndex={-1}
          className="workspace-main mx-auto w-full max-w-[82rem] focus:outline-none"
        >
          {children}
        </main>
        <NanceFloatingAssistant />
      </NanceAssistantProvider>
      <MobileNavigation />
      <ServiceWorkerRegistrar />
    </WorkspaceModes>
  );
}
