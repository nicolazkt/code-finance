import type { ReactNode } from "react";
import type { Viewport } from "next";
import { AppShell } from "@/components/workspace/app-shell";
import { requireAuthenticatedOwner } from "@/server/auth/access";
import { leavePrivateArea } from "@/app/login/actions";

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
  const owner = await requireAuthenticatedOwner();
  return (
    <AppShell email={owner.email} signOut={leavePrivateArea}>
      {children}
    </AppShell>
  );
}
