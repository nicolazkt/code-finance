"use client";

import { Eclipse, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

const options = [
  { value: "light", label: "Tema claro", text: "Claro", Icon: Sun },
  { value: "dark", label: "Tema escuro", text: "Escuro", Icon: Moon },
  { value: "amoled", label: "Tema AMOLED", text: "AMOLED", Icon: Eclipse },
  { value: "system", label: "Tema do sistema", text: "Sistema", Icon: Monitor },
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
      className="inline-flex max-w-full flex-wrap rounded-lg bg-secondary p-0.5"
    >
      {options.map(({ value, label, text, Icon }) => (
        <Button
          key={value}
          className="gap-1.5 px-2 text-muted-foreground hover:bg-surface hover:text-foreground aria-pressed:bg-surface aria-pressed:text-accent-foreground sm:px-3"
          aria-label={label}
          aria-pressed={hydrated ? theme === value : undefined}
          title={label}
          disabled={!hydrated}
          onClick={() => setTheme(value)}
        >
          <Icon aria-hidden="true" size={16} /> {text}
        </Button>
      ))}
    </div>
  );
}
