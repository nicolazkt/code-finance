"use client";

import { ArrowUpRight, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { NanceAvatar, type NanceState } from "@/components/workspace/nance";
import { useNanceAssistant } from "@/components/workspace/nance-context";
import { cn } from "@/lib/utils";

export const NANCE_SUGGESTIONS_STORAGE_KEY =
  "codefinance:nance-contextual-suggestions";
const NANCE_SUGGESTIONS_EVENT = "codefinance:nance-suggestions-change";

function subscribeSuggestions(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(NANCE_SUGGESTIONS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(NANCE_SUGGESTIONS_EVENT, handler);
  };
}

function getSuggestionsSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(NANCE_SUGGESTIONS_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function useNanceContextualSuggestionsEnabled(): boolean {
  return useSyncExternalStore(
    subscribeSuggestions,
    getSuggestionsSnapshot,
    () => true,
  );
}

export function setNanceContextualSuggestionsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (enabled) {
      window.localStorage.removeItem(NANCE_SUGGESTIONS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(NANCE_SUGGESTIONS_STORAGE_KEY, "off");
    }
    window.dispatchEvent(new Event(NANCE_SUGGESTIONS_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export type NanceInsightAction = {
  label: string;
  prompt: string;
};

/**
 * Zero-cost deterministic contextual suggestion strip powered exclusively by
 * data already loaded by the page. Clicking an action opens Nance AI with a
 * pre-filled prompt — NEVER triggering an automatic external Groq call!
 */
export function NanceInsight({
  title,
  summary,
  actions,
  state = "private",
  className,
}: {
  title: string;
  summary: string;
  actions: NanceInsightAction[];
  state?: NanceState;
  className?: string;
}) {
  const enabled = useNanceContextualSuggestionsEnabled();
  const assistant = useNanceAssistant();
  const router = useRouter();
  if (!enabled || actions.length === 0) return null;

  return (
    <aside
      aria-label={`Sugestão contextual do Nance: ${title}`}
      className={cn(
        "flex flex-col gap-3 rounded-panel border border-border/70 bg-surface/95 p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <div className="mt-0.5 shrink-0">
          <NanceAvatar state={state} size={28} />
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-tight text-foreground">
            <Sparkles
              size={12}
              aria-hidden="true"
              className="text-accent-foreground"
            />
            {title}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {summary}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {actions.slice(0, 2).map((act) => (
          <button
            key={act.label}
            type="button"
            onClick={() => {
              if (assistant) {
                assistant.openWithDraft(act.prompt, title);
              } else {
                router.push("/app/nance");
              }
            }}
            className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border/80 bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary/70 focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.98]"
          >
            {act.label}
            <ArrowUpRight size={12} aria-hidden="true" />
          </button>
        ))}
      </div>
    </aside>
  );
}
