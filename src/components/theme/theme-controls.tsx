"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const options = [
  { value: "system", label: "Tema do sistema", text: "Sistema", Icon: Monitor },
  { value: "light", label: "Tema claro", text: "Claro", Icon: Sun },
  { value: "dark", label: "Tema escuro", text: "Escuro", Icon: Moon },
] as const;

const subscribe = () => () => {};

export function ThemeControls({
  showAmoledToggle = true,
}: {
  showAmoledToggle?: boolean;
}) {
  const { theme, setTheme } = useTheme();
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  const isDarkFamily = hydrated && (theme === "dark" || theme === "amoled");
  const isAmoled = hydrated && theme === "amoled";

  return (
    <div className="inline-flex max-w-full flex-col items-end gap-2">
      <div
        role="group"
        aria-label="Aparência"
        className="inline-flex max-w-full items-center rounded-full border border-border/70 bg-secondary/80 p-0.5"
      >
        {options.map(({ value, label, text, Icon }) => {
          const pressed = hydrated
            ? value === "dark"
              ? isDarkFamily
              : theme === value
            : undefined;
          return (
            <Button
              key={value}
              type="button"
              variant="ghost"
              className="min-h-8 gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground hover:bg-surface/80 hover:text-foreground aria-pressed:bg-surface aria-pressed:text-foreground aria-pressed:shadow-2xs sm:px-3"
              aria-label={label}
              aria-pressed={pressed}
              title={label}
              disabled={!hydrated}
              onClick={() => setTheme(value)}
            >
              <Icon aria-hidden="true" size={14} />
              <span>{text}</span>
            </Button>
          );
        })}
      </div>

      {showAmoledToggle && isDarkFamily && (
        <button
          type="button"
          role="switch"
          aria-checked={isAmoled}
          aria-label="Preto absoluto (AMOLED)"
          onClick={() => setTheme(isAmoled ? "dark" : "amoled")}
          className="inline-flex items-center gap-2.5 rounded-full border border-border/70 bg-surface/90 px-3 py-1.5 text-xs font-medium text-foreground shadow-2xs touch-manipulation hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span>Preto absoluto (AMOLED)</span>
          <span
            aria-hidden="true"
            className={cn(
              "relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full transition-colors",
              isAmoled ? "bg-primary" : "bg-border",
            )}
          >
            <span
              className={cn(
                "block size-3.5 rounded-full bg-white shadow-2xs transition-transform",
                isAmoled ? "translate-x-4" : "translate-x-0.5",
              )}
            />
          </span>
        </button>
      )}
    </div>
  );
}
