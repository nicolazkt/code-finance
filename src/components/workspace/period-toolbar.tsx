"use client";

import { CalendarDays } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  SegmentedControl,
  type SegmentedItem,
} from "@/components/ui/segmented-control";
import { fieldStyle } from "@/components/workspace/financial-ui";
import { buildPeriodToolbarUrl } from "@/lib/period-toolbar-url";
import { cn } from "@/lib/utils";

export function PeriodToolbar({
  ariaLabel = "Período",
  items,
  activePeriod,
  action,
  from,
  to,
  fromParam = "inicio",
  toParam = "fim",
  maxDate,
  hiddenParams = [],
  size = "md",
  scrollable,
  className,
}: {
  ariaLabel?: string;
  items: readonly SegmentedItem[];
  activePeriod: string;
  action: string;
  from: string;
  to: string;
  fromParam?: string;
  toParam?: string;
  maxDate?: string;
  hiddenParams?: readonly [string, string][];
  size?: "sm" | "md";
  scrollable?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const isCustom = activePeriod === "custom";
  const shouldScroll = scrollable ?? items.length >= 4;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setDateError(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setDateError(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      className={cn(
        "flex max-w-full items-center gap-1.5 sm:gap-2",
        shouldScroll && "w-full sm:w-auto",
        className,
      )}
    >
      <SegmentedControl
        ariaLabel={ariaLabel}
        items={items}
        activeKey={isCustom ? null : activePeriod}
        size={size}
        scrollable={shouldScroll}
        className={shouldScroll ? "flex-1 sm:flex-initial" : undefined}
      />
      <div ref={wrapperRef} className="relative shrink-0">
        <Button
          type="button"
          variant="outline"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label="Período personalizado"
          onClick={() => {
            setDateError(null);
            setOpen((prev) => !prev);
          }}
          className={cn(
            size === "sm"
              ? "min-h-10 rounded-xl px-2.5 text-xs sm:px-3"
              : "min-h-10 rounded-xl px-2.5 sm:min-h-11 sm:px-3.5",
            isCustom &&
              "border-primary/40 bg-accent text-accent-foreground hover:enabled:bg-accent/90",
          )}
        >
          <CalendarDays size={16} aria-hidden="true" />
          <span className="hidden sm:inline">Personalizado</span>
        </Button>
        {open && (
          <form
            id={panelId}
            method="get"
            action={action}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const nextFrom = String(data.get(fromParam) ?? "").trim();
              const nextTo = String(data.get(toParam) ?? "").trim();
              if (!nextFrom || !nextTo) {
                setDateError("Informe a data inicial e a data final.");
                return;
              }
              if (nextFrom > nextTo) {
                setDateError(
                  "A data inicial não pode ser maior que a data final.",
                );
                return;
              }
              setDateError(null);
              setOpen(false);
              router.push(
                buildPeriodToolbarUrl({
                  action,
                  fromParam,
                  toParam,
                  from: nextFrom,
                  to: nextTo,
                  hiddenParams,
                }),
                { scroll: false },
              );
            }}
            className="workspace-panel workspace-popover absolute right-0 z-30 mt-2 grid w-[min(19rem,calc(100vw-2rem))] gap-3"
          >
            {hiddenParams.map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
            <label className="grid gap-1.5 text-sm font-medium">
              Data inicial
              <input
                type="date"
                name={fromParam}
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
                name={toParam}
                required
                min="1900-01-01"
                max={maxDate}
                defaultValue={to}
                className={fieldStyle}
              />
            </label>
            {dateError && (
              <p role="alert" className="text-xs font-medium text-negative">
                {dateError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDateError(null);
                  setOpen(false);
                }}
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
