import { CircleUserRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { CodeFinanceWordmark } from "@/components/brand/code-finance-mark";
import { ServiceWorkerRegistrar } from "@/components/pwa/pwa-manager";
import { profileInitials } from "@/lib/greeting";
import { DemoBadge } from "./demo-badge";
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
      className="inline-flex min-h-11 items-center rounded-control pl-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <CodeFinanceWordmark symbolSize={28} />
    </Link>
  );
}

function TopbarIdentity({
  email,
  displayName,
  demoMode,
}: {
  email: string;
  displayName?: string | null;
  demoMode?: boolean;
}) {
  const initials = profileInitials(displayName, email);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="flex min-w-0 items-center lg:hidden">
        <Link
          href="/app/configuracoes#perfil"
          aria-label="Perfil e configurações"
          title={displayName ? `${displayName} (${email})` : email}
          className="grid size-10 shrink-0 place-items-center rounded-full border border-border/80 bg-surface text-xs font-semibold tracking-tight text-foreground shadow-2xs touch-manipulation hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[transform,background-color] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.94]"
        >
          {initials}
        </Link>
      </div>
      {demoMode && <DemoBadge />}
    </div>
  );
}

export function AppShell({
  email,
  displayName = null,
  demoMode = false,
  preferences,
  unreadNotifications = 0,
  children,
  signOut,
}: {
  email: string;
  displayName?: string | null;
  demoMode?: boolean;
  preferences: {
    hidden: boolean;
    collapsed: boolean;
    theme: "light" | "dark" | "amoled" | "system";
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
                  <span className="block truncate font-medium">
                    {displayName ?? "Perfil"}
                  </span>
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
        <TopbarIdentity
          email={email}
          displayName={displayName}
          demoMode={demoMode}
        />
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
        <MobileNavigation />
      </NanceAssistantProvider>
      <ServiceWorkerRegistrar />
    </WorkspaceModes>
  );
}
