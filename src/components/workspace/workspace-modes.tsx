"use client";

import { Eye, EyeOff, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useOptimistic, useTransition, type ReactNode } from "react";
import type { z } from "zod";
import { setWorkspaceModes } from "@/app/app/experience-actions";
import type { themeSchema } from "@/lib/experience";

type Modes = { hidden: boolean; collapsed: boolean };

export function WorkspaceModes({
  initial,
  theme,
  sidebar,
  header,
  children,
}: {
  initial: Modes;
  theme: z.infer<typeof themeSchema>;
  sidebar: ReactNode;
  header: ReactNode;
  children: ReactNode;
}) {
  const [modes, setOptimistic] = useOptimistic(initial);
  const [pending, startTransition] = useTransition();
  const { setTheme } = useTheme();
  useEffect(() => setTheme(theme), [setTheme, theme]);

  function change(mode: keyof Modes) {
    const enabled = !modes[mode];
    startTransition(async () => {
      setOptimistic((state) => ({ ...state, [mode]: enabled }));
      const form = new FormData();
      form.set("mode", mode);
      form.set("enabled", String(enabled));
      await setWorkspaceModes(form);
    });
  }

  const RailIcon = modes.collapsed ? PanelLeftOpen : PanelLeftClose;
  const PrivacyIcon = modes.hidden ? Eye : EyeOff;
  const masking = modes.hidden && !initial.hidden;
  return (
    <div className="workspace-shell min-h-svh" data-collapsed={modes.collapsed}>
      <a
        href="#conteudo"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Ir para o conteúdo
      </a>
      <aside className="workspace-sidebar sticky top-0 hidden h-svh flex-col lg:flex">
        {sidebar}
        <div className="px-3 pb-4">
          <button
            type="button"
            className="workspace-nav-link flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
            aria-label={
              modes.collapsed
                ? "Expandir barra lateral"
                : "Recolher barra lateral"
            }
            title={modes.collapsed ? "Expandir barra lateral" : undefined}
            aria-expanded={!modes.collapsed}
            onClick={() => change("collapsed")}
          >
            <RailIcon size={18} className="shrink-0" aria-hidden="true" />
            <span className="workspace-rail-label">Recolher menu</span>
          </button>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="workspace-topbar">
          {header}
          <button
            type="button"
            className="workspace-privacy flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring motion-safe:transition-colors"
            aria-pressed={modes.hidden}
            disabled={pending}
            onClick={() => change("hidden")}
          >
            <PrivacyIcon size={18} aria-hidden="true" />
            {modes.hidden ? "Mostrar valores" : "Ocultar valores"}
          </button>
        </header>
        <div className="workspace-content min-w-0" data-hidden={initial.hidden}>
          {masking ? (
            <p
              role="status"
              className="workspace-main text-sm text-muted-foreground"
            >
              Ocultando valores…
            </p>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
}
