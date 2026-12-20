"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

export type SegmentedItem = {
  key: string;
  label: string;
  href?: string;
  scroll?: boolean;
  onClick?: () => void;
};

type IndicatorRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export function SegmentedControl({
  items,
  activeKey,
  ariaLabel,
  className,
  size = "md",
  ariaCurrent = "page",
  scrollable = false,
}: {
  items: readonly SegmentedItem[];
  activeKey: string | null | undefined;
  ariaLabel: string;
  className?: string;
  size?: "sm" | "md";
  ariaCurrent?: "page" | "true";
  scrollable?: boolean;
}) {
  const navRef = useRef<HTMLElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [indicator, setIndicator] = useState<IndicatorRect | null>(null);
  const [animate, setAnimate] = useState(false);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const activeEl = activeKey ? itemRefs.current.get(activeKey) : undefined;
    if (!container || !activeEl) {
      setIndicator(null);
      return;
    }
    setIndicator({
      left: activeEl.offsetLeft,
      top: activeEl.offsetTop,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
    });
    if (scrollable && navRef.current) {
      const nav = navRef.current;
      const itemLeft = activeEl.offsetLeft;
      const itemRight = itemLeft + activeEl.offsetWidth;
      if (
        itemLeft < nav.scrollLeft ||
        itemRight > nav.scrollLeft + nav.clientWidth - 8
      ) {
        nav.scrollLeft = Math.max(
          0,
          itemLeft - (nav.clientWidth - activeEl.offsetWidth) / 2,
        );
      }
    }
  }, [activeKey, scrollable]);

  useLayoutEffect(() => {
    measure();
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, [measure]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(container);
    return () => observer.disconnect();
  }, [measure]);

  const itemClasses = cn(
    "relative z-10 inline-flex items-center justify-center rounded-[0.55rem] font-medium whitespace-nowrap touch-manipulation",
    "focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    "motion-safe:transition-colors motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press",
    size === "sm"
      ? "min-h-9 px-2.5 text-xs sm:px-3"
      : "min-h-10 px-3 text-sm sm:px-3.5",
  );

  return (
    <nav
      ref={navRef}
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex max-w-full rounded-xl border border-border bg-surface p-1",
        scrollable &&
          "min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      <div
        ref={containerRef}
        className={cn(
          "relative flex items-center gap-0.5",
          scrollable ? "w-max flex-nowrap" : "max-w-full flex-wrap",
        )}
      >
        {indicator && (
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute top-0 left-0 z-0 rounded-[0.55rem] bg-accent shadow-2xs",
              animate &&
                "motion-safe:transition-[transform,width,height] motion-safe:duration-[var(--duration-base)] motion-safe:ease-[var(--ease-standard)]",
            )}
            style={{
              width: indicator.width,
              height: indicator.height,
              transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
            }}
          />
        )}
        {items.map((item) => {
          const isActive = item.key === activeKey;
          const setRef = (node: HTMLElement | null) => {
            if (node) itemRefs.current.set(item.key, node);
            else itemRefs.current.delete(item.key);
          };

          const tone = isActive
            ? "text-accent-foreground font-semibold"
            : "text-muted-foreground hover:text-foreground";

          if (item.href) {
            return (
              <Link
                key={item.key}
                ref={setRef}
                href={item.href}
                scroll={item.scroll ?? false}
                aria-current={isActive ? ariaCurrent : undefined}
                className={cn(itemClasses, tone)}
              >
                {item.label}
              </Link>
            );
          }

          return (
            <button
              key={item.key}
              ref={setRef}
              type="button"
              aria-pressed={isActive}
              onClick={item.onClick}
              className={cn(itemClasses, tone)}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
