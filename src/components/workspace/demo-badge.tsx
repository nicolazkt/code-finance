"use client";

import { Info, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Discreet "Demonstração" indicator rendered EXCLUSIVELY when the server
 * verifies `CODEFINANCE_DB_ENV=demo` (never rendered in `personal`).
 */
export function DemoBadge({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapperRef} className={cn("relative shrink-0", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border/80 bg-surface/85 px-2.5 py-1 text-[0.72rem] font-medium tracking-[-0.01em] text-muted-foreground shadow-2xs touch-manipulation hover:border-primary/40 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,border-color,color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.97]",
          open && "border-primary/45 bg-accent/60 text-foreground",
        )}
      >
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full bg-[#0048F5]"
        />
        <span>Demonstração</span>
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Aviso do ambiente de demonstração"
          className="absolute top-[calc(100%+0.5rem)] left-0 z-50 w-[min(19rem,calc(100vw-2rem))] rounded-2xl border border-border/80 bg-surface p-3.5 text-left shadow-[var(--shadow-panel)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Info
                size={14}
                aria-hidden="true"
                className="shrink-0 text-primary"
              />
              <span>Ambiente de demonstração</span>
            </div>
            <button
              type="button"
              aria-label="Fechar aviso"
              onClick={() => setOpen(false)}
              className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            Todos os dados financeiros exibidos nesta interface — saldos,
            contas, cartões, faturas, investimentos, metas e conversas — são{" "}
            <strong className="font-medium text-foreground">
              inteiramente fictícios
            </strong>
            .
          </p>
        </div>
      )}
    </div>
  );
}
