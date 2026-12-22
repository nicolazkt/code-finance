import type { ReactNode } from "react";
import type { Viewport } from "next";
import { AppShell } from "@/components/workspace/app-shell";
import { requireFinancialAccess } from "@/server/auth/access";
import { countUnreadNotifications } from "@/server/data/notifications.mts";
import { leavePrivateArea } from "@/app/login/actions";
import { readExperiencePreferences } from "./experience-preferences";

export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const owner = await requireFinancialAccess();
  const [preferences, unreadNotifications] = await Promise.all([
    readExperiencePreferences(owner.id),
    countUnreadNotifications(owner.db, owner.id).catch(() => 0),
  ]);
  return (
    <AppShell
      email={owner.email}
      displayName={owner.displayName}
      demoMode={owner.settings.environment === "demo"}
      signOut={leavePrivateArea}
      preferences={preferences}
      unreadNotifications={unreadNotifications}
    >
      {children}
    </AppShell>
  );
}
