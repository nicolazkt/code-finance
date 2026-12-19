"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useId, useRef, useState } from "react";
import type { z } from "zod";
import { setWorkspaceTheme } from "@/app/app/experience-actions";
import type { themeSchema } from "@/lib/experience";
import { cn } from "@/lib/utils";

type ThemeOption = z.infer<typeof themeSchema>;
type BaseThemeOption = "system" | "light" | "dark";

const baseOptions: readonly {
  value: BaseThemeOption;
  label: string;
  Icon: typeof Sun;
}[] = [
  { value: "system", label: "Sistema", Icon: Monitor },
  { value: "light", label: "Claro", Icon: Sun },
  { value: "dark", label: "Escuro", Icon: Moon },
];

export function TopbarThemeSwitcher({
  initialTheme,
}: {
  initialTheme: ThemeOption;
}) {
  const { setTheme } = useTheme();
  const [override, setOverride] = useState<{
    base: ThemeOption;
    value: ThemeOption;
  } | null>(null);
  const selected =
    override && override.base === initialTheme ? override.value : initialTheme;
  const [open, setOpen] = useState(false);
  const themeInFlight = useRef(false);
  const themeQueued = useRef<ThemeOption | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const syncedThemeRef = useRef<ThemeOption | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (syncedThemeRef.current === initialTheme) return;
    syncedThemeRef.current = initialTheme;
    if (!themeInFlight.current && themeQueued.current === null) {
      setTheme(initialTheme);
    }
  }, [initialTheme, setTheme]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function flushThemeQueue() {
    if (themeInFlight.current) return;
    themeInFlight.current = true;
    try {
      while (themeQueued.current !== null) {
        const next = themeQueued.current;
        themeQueued.current = null;
        await setWorkspaceTheme(next);
      }
    } finally {
      themeInFlight.current = false;
      if (themeQueued.current !== null) {
        void flushThemeQueue();
      }
    }
  }

  function applyTheme(next: ThemeOption, closeMenu: boolean) {
    setOverride({ base: initialTheme, value: next });
    setTheme(next);
    if (closeMenu) {
      setOpen(false);
      triggerRef.current?.focus();
    }
    themeQueued.current = next;
    void flushThemeQueue();
  }

  const isDarkFamily = selected === "dark" || selected === "amoled";
  const isAmoled = selected === "amoled";
  const activeBase: BaseThemeOption = isDarkFamily ? "dark" : selected;
  const active =
    baseOptions.find((option) => option.value === activeBase) ?? baseOptions[0];
  const ActiveIcon = active.Icon;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Tema: ${active.label}`}
        title={`Alterar tema (${active.label})`}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex size-10 items-center justify-center rounded-full border border-transparent text-sm font-medium text-muted-foreground touch-manipulation sm:h-10 sm:w-auto sm:gap-2 sm:px-3",
          "hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          "motion-safe:transition-[background-color,color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.96]",
          open && "border-border bg-secondary text-foreground",
        )}
      >
        <ActiveIcon size={17} aria-hidden="true" className="shrink-0" />
        <span className="hidden sm:inline">{active.label}</span>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Selecionar tema"
          className="workspace-popover absolute right-0 z-40 mt-2 w-60 rounded-panel border border-border bg-surface p-1.5 shadow-[var(--shadow-panel)]"
        >
          <p className="px-2.5 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">
            Aparência
          </p>
          {baseOptions.map(({ value, label, Icon }) => {
            const isCurrent = activeBase === value;
            return (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={isCurrent}
                onClick={() => {
                  if (value === "dark") {
                    applyTheme(isAmoled ? "amoled" : "dark", false);
                  } else {
                    applyTheme(value, true);
                  }
                }}
                className={cn(
                  "flex min-h-10 w-full items-center gap-2.5 rounded-control px-2.5 text-left text-sm font-medium touch-manipulation",
                  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  "motion-safe:transition-colors motion-safe:duration-[var(--duration-instant)]",
                  isCurrent
                    ? "bg-accent text-accent-foreground"
                    : "text-foreground hover:bg-secondary",
                )}
              >
                <Icon size={16} aria-hidden="true" className="shrink-0" />
                <span className="flex-1">{label}</span>
                {isCurrent && (
                  <Check
                    size={15}
                    aria-hidden="true"
                    className="shrink-0 text-accent-foreground"
                  />
                )}
              </button>
            );
          })}

          {isDarkFamily && (
            <div className="mt-1.5 border-t border-border/70 pt-1.5">
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={isAmoled}
                onClick={() => applyTheme(isAmoled ? "dark" : "amoled", false)}
                className="flex min-h-10 w-full items-center justify-between gap-3 rounded-control px-2.5 text-left text-xs font-medium text-foreground touch-manipulation hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <span className="min-w-0">
                  <span className="block text-[0.8125rem] font-medium">
                    Preto absoluto (AMOLED)
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                    isAmoled ? "bg-primary" : "bg-border",
                  )}
                >
                  <span
                    className={cn(
                      "block size-4 rounded-full bg-white shadow-2xs transition-transform",
                      isAmoled ? "translate-x-4.5" : "translate-x-0.5",
                    )}
                  />
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
