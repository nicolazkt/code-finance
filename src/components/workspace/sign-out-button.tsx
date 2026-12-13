"use client";

import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notifyServiceWorkerLogout } from "@/components/pwa/pwa-manager";

export function SignOutButton({
  action,
  compact = false,
}: {
  action: () => Promise<void>;
  compact?: boolean;
}) {
  return (
    <form
      action={action}
      onSubmit={() => {
        notifyServiceWorkerLogout();
      }}
    >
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
