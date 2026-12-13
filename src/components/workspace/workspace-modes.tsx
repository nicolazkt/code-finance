"use client";

import { Eye, EyeOff, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import type { z } from "zod";
import { setWorkspaceModes } from "@/app/app/experience-actions";
import type { themeSchema } from "@/lib/experience";
import { TopbarThemeSwitcher } from "./theme-switcher";

type Modes = { hidden: boolean; collapsed: boolean };

export function WorkspaceModes({
  initial,
  theme,
  brand,
  sidebar,
  header,
  notifications,
  children,
}: {
  initial: Modes;
  theme: z.infer<typeof themeSchema>;
  brand: ReactNode;
  sidebar: ReactNode;
  header: ReactNode;
  notifications?: ReactNode;
  children: ReactNode;
}) {
  const [collapseOverride, setCollapseOverride] = useState<{
    base: boolean;
    value: boolean;
  } | null>(null);
  const collapsed =
    collapseOverride && collapseOverride.base === initial.collapsed
      ? collapseOverride.value
      : initial.collapsed;
  const collapseInFlight = useRef(false);
  const collapseQueued = useRef<boolean | null>(null);

  const [hidden, setOptimisticHidden] = useOptimistic(initial.hidden);
  const [privacyPending, startPrivacyTransition] = useTransition();

  async function flushCollapseQueue() {
    if (collapseInFlight.current) return;
    collapseInFlight.current = true;
    try {
      while (collapseQueued.current !== null) {
        const next = collapseQueued.current;
        collapseQueued.current = null;
        const form = new FormData();
        form.set("mode", "collapsed");
        form.set("enabled", String(next));
        await setWorkspaceModes(form);
      }
    } catch {
      if (collapseQueued.current === null) {
        setCollapseOverride(null);
      }
    } finally {
      collapseInFlight.current = false;
      if (collapseQueued.current !== null) {
        void flushCollapseQueue();
      }
    }
  }

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapseOverride({ base: initial.collapsed, value: next });
    collapseQueued.current = next;
    void flushCollapseQueue();
  }

  function toggleHidden() {
    const next = !hidden;
    startPrivacyTransition(async () => {
      setOptimisticHidden(next);
      const form = new FormData();
      form.set("mode", "hidden");
      form.set("enabled", String(next));
      await setWorkspaceModes(form);
    });
  }

  const RailIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const PrivacyIcon = hidden ? Eye : EyeOff;
  const masking = hidden && !initial.hidden;

  return (
    <div className="workspace-shell min-h-svh" data-collapsed={collapsed}>
      <a
        href="#conteudo"
        className="sr-only z-50 rounded-control bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Ir para o conteúdo
      </a>
      <aside className="workspace-sidebar sticky top-0 hidden h-svh flex-col lg:flex">
        <div className="flex h-16 shrink-0 items-center justify-between px-3">
          <div className="workspace-brand-link min-w-0 flex-1">{brand}</div>
          <button
            type="button"
            className="workspace-rail-trigger relative mx-auto flex size-11 shrink-0 items-center justify-center rounded-control text-muted-foreground touch-manipulation hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.96]"
            aria-label={
              collapsed ? "Expandir barra lateral" : "Recolher barra lateral"
            }
            title={
              collapsed ? "Expandir barra lateral" : "Recolher barra lateral"
            }
            aria-expanded={!collapsed}
            onClick={toggleCollapsed}
          >
            <RailIcon size={18} strokeWidth={1.8} aria-hidden="true" />
            <span aria-hidden="true" className="workspace-rail-tooltip">
              Expandir barra lateral
            </span>
          </button>
        </div>
        {sidebar}
      </aside>
      <div className="min-w-0">
        <header className="workspace-topbar">
          {header}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            {notifications}
            <TopbarThemeSwitcher initialTheme={theme} />
            <button
              type="button"
              className="workspace-privacy inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-2 text-sm font-medium whitespace-nowrap text-muted-foreground touch-manipulation hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.98] sm:min-h-11 sm:gap-2 sm:px-3"
              aria-label={hidden ? "Mostrar valores" : "Ocultar valores"}
              title={hidden ? "Mostrar valores" : "Ocultar valores"}
              aria-pressed={hidden}
              disabled={privacyPending}
              onClick={toggleHidden}
            >
              <PrivacyIcon size={17} aria-hidden="true" className="shrink-0" />
              <span className="hidden sm:inline">
                {hidden ? "Mostrar valores" : "Ocultar valores"}
              </span>
            </button>
          </div>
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
