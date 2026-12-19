"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  SegmentedControl,
  type SegmentedItem,
} from "@/components/ui/segmented-control";
import { fieldStyle } from "@/components/workspace/financial-ui";
import { cn } from "@/lib/utils";

export function PeriodToolbar({
  ariaLabel = "Período",
  items,
  activePeriod,
  action,
  from,
  to,
  maxDate,
  hiddenParams = [],
  className,
}: {
  ariaLabel?: string;
  items: readonly SegmentedItem[];
  activePeriod: string;
  action: string;
  from: string;
  to: string;
  maxDate?: string;
  hiddenParams?: readonly [string, string][];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const isCustom = activePeriod === "custom";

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
    <div className={cn("flex items-center gap-1.5 sm:gap-2", className)}>
      <SegmentedControl
        ariaLabel={ariaLabel}
        items={items}
        activeKey={isCustom ? null : activePeriod}
      />
      <div ref={wrapperRef} className="relative shrink-0">
        <Button
          type="button"
          variant="outline"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={isCustom ? "Período personalizado" : "Datas"}
          onClick={() => setOpen((prev) => !prev)}
          className={cn(
            "min-h-10 rounded-xl px-2.5 sm:min-h-11 sm:px-3.5",
            isCustom &&
              "border-accent-foreground/30 bg-accent text-accent-foreground hover:enabled:bg-accent/90",
          )}
        >
          <CalendarDays size={16} aria-hidden="true" />
          <span className="hidden sm:inline">
            {isCustom ? "Período personalizado" : "Datas"}
          </span>
        </Button>
        {open && (
          <form
            id={panelId}
            method="get"
            action={action}
            onSubmit={() => setOpen(false)}
            className="workspace-panel workspace-popover absolute right-0 z-30 mt-2 grid w-[min(19rem,calc(100vw-2rem))] gap-3"
          >
            {hiddenParams.map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
            <label className="grid gap-1.5 text-sm font-medium">
              Data inicial
              <input
                type="date"
                name="inicio"
                required
                min="1900-01-01"
                max={maxDate}
                defaultValue={from}
                className={fieldStyle}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Data final
              <input
                type="date"
                name="fim"
                required
                min="1900-01-01"
                max={maxDate}
                defaultValue={to}
                className={fieldStyle}
              />
            </label>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" variant="primary" className="flex-1">
                Aplicar
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
