"use client";

import { Check, Eclipse, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useId, useRef, useState } from "react";
import type { z } from "zod";
import { setWorkspaceTheme } from "@/app/app/experience-actions";
import type { themeSchema } from "@/lib/experience";
import { cn } from "@/lib/utils";

type ThemeOption = z.infer<typeof themeSchema>;

const options: readonly {
  value: ThemeOption;
  label: string;
  description: string;
  Icon: typeof Sun;
}[] = [
  {
    value: "light",
    label: "Claro",
    description: "Superfície clara",
    Icon: Sun,
  },
  {
    value: "dark",
    label: "Escuro",
    description: "Superfície escura",
    Icon: Moon,
  },
  {
    value: "amoled",
    label: "AMOLED",
    description: "Preto puro OLED",
    Icon: Eclipse,
  },
  {
    value: "system",
    label: "Sistema",
    description: "Segue o dispositivo",
    Icon: Monitor,
  },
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

  function choose(next: ThemeOption) {
    setOverride({ base: initialTheme, value: next });
    setTheme(next);
    setOpen(false);
    triggerRef.current?.focus();
    themeQueued.current = next;
    void flushThemeQueue();
  }

  const active =
    options.find((option) => option.value === selected) ?? options[2];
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
          "inline-flex min-h-11 items-center gap-2 rounded-full border border-transparent px-3 text-sm font-medium text-muted-foreground touch-manipulation",
          "hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          "motion-safe:transition-[background-color,color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.98]",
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
          className="workspace-popover absolute right-0 z-40 mt-2 w-52 rounded-panel border border-border bg-surface p-1.5 shadow-[var(--shadow-panel)]"
        >
          <p className="px-2.5 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">
            Aparência
          </p>
          {options.map(({ value, label, Icon }) => {
            const isCurrent = selected === value;
            return (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={isCurrent}
                onClick={() => choose(value)}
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
        </div>
      )}
    </div>
  );
}
