"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

const options = [
  { value: "system", label: "Tema do sistema", Icon: Monitor },
  { value: "light", label: "Tema claro", Icon: Sun },
  { value: "dark", label: "Tema escuro", Icon: Moon },
] as const;

const subscribe = () => () => {};

export function ThemeControls() {
  const { theme, setTheme } = useTheme();
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  return (
    <div
      role="group"
      aria-label="Aparência"
      className="inline-flex rounded-lg border border-border p-0.5"
    >
      {options.map(({ value, label, Icon }) => (
        <Button
          key={value}
          className="text-muted-foreground hover:bg-secondary hover:text-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          aria-label={label}
          aria-pressed={hydrated ? theme === value : undefined}
          title={label}
          disabled={!hydrated}
          onClick={() => setTheme(value)}
        >
          <Icon aria-hidden="true" size={18} />
        </Button>
      ))}
    </div>
  );
}
