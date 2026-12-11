"use client";

import { useLayoutEffect, useRef } from "react";
import { money } from "@/domain/finance/presentation.mts";
import { cn } from "@/lib/utils";

export type AnimatedNumberFormat =
  "currency" | "number" | "percent" | "integer";

export function formatAnimatedValue(
  raw: string | number,
  {
    format = "currency",
    currency = "BRL",
    maximumFractionDigits = 1,
    signed = false,
    suffix = "",
  }: {
    format?: AnimatedNumberFormat;
    currency?: string | null;
    maximumFractionDigits?: number;
    signed?: boolean;
    suffix?: string;
  },
): string {
  const numeric = typeof raw === "number" ? raw : Number(raw);
  if (format === "currency") {
    const formatted = money(
      typeof raw === "number" ? raw.toFixed(2) : raw,
      currency,
    );
    if (signed && Number.isFinite(numeric) && numeric > 0) {
      return `+${formatted}`;
    }
    return formatted;
  }
  if (format === "integer") {
    const formatted = new Intl.NumberFormat("pt-BR", {
      maximumFractionDigits: 0,
      signDisplay: signed ? "exceptZero" : "auto",
    }).format(Math.round(numeric));
    return `${formatted}${suffix}`;
  }
  if (format === "percent") {
    const formatted = new Intl.NumberFormat("pt-BR", {
      maximumFractionDigits,
      signDisplay: signed ? "exceptZero" : "auto",
    }).format(numeric);
    return `${formatted}%${suffix}`;
  }
  const formatted = new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(numeric);
  return `${formatted}${suffix}`;
}

function easeOutCubic(progress: number) {
  return 1 - (1 - progress) ** 3;
}

export function AnimatedNumber({
  value,
  format = "currency",
  currency = "BRL",
  maximumFractionDigits = 1,
  signed = false,
  suffix = "",
  unavailable = "dash",
  duration = 260,
  className,
}: {
  value: string | number | null;
  format?: AnimatedNumberFormat;
  currency?: string | null;
  maximumFractionDigits?: number;
  signed?: boolean;
  suffix?: string;
  unavailable?: "dash" | "text";
  duration?: number;
  className?: string;
}) {
  const targetNumeric =
    value === null ? null : typeof value === "number" ? value : Number(value);
  const canAnimate = targetNumeric !== null && Number.isFinite(targetNumeric);

  const exactText =
    value === null
      ? null
      : formatAnimatedValue(value, {
          format,
          currency,
          maximumFractionDigits,
          signed,
          suffix,
        });

  const spanRef = useRef<HTMLSpanElement>(null);
  const currentNumericRef = useRef<number | null>(
    canAnimate ? targetNumeric : null,
  );
  const previousCurrencyRef = useRef<string | null | undefined>(currency);
  const frameRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }

    const node = spanRef.current;

    if (!canAnimate || exactText === null || !node) {
      currentNumericRef.current = null;
      previousCurrencyRef.current = currency;
      return;
    }

    const from = currentNumericRef.current;
    const sameCurrency = previousCurrencyRef.current === currency;
    previousCurrencyRef.current = currency;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (
      reducedMotion ||
      !sameCurrency ||
      from === null ||
      Math.abs(targetNumeric - from) < 0.0001
    ) {
      currentNumericRef.current = targetNumeric;
      node.textContent = exactText;
      return;
    }

    // Hold the live presentation value synchronously before paint so the target
    // value never flashes for a single frame prior to interpolation.
    node.textContent = formatAnimatedValue(from, {
      format,
      currency,
      maximumFractionDigits,
      signed,
      suffix,
    });

    const start = performance.now();
    const delta = targetNumeric - from;

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / duration);
      if (progress >= 1) {
        currentNumericRef.current = targetNumeric;
        frameRef.current = null;
        if (spanRef.current) spanRef.current.textContent = exactText;
        return;
      }
      const next = from + delta * easeOutCubic(progress);
      currentNumericRef.current = next;
      if (spanRef.current) {
        spanRef.current.textContent = formatAnimatedValue(next, {
          format,
          currency,
          maximumFractionDigits,
          signed,
          suffix,
        });
      }
      frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame(tick);

    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [
    canAnimate,
    currency,
    duration,
    exactText,
    format,
    maximumFractionDigits,
    signed,
    suffix,
    targetNumeric,
  ]);

  if (value === null || exactText === null) {
    if (unavailable === "text") {
      return (
        <span className={cn("text-muted-foreground", className)}>
          Indisponível
        </span>
      );
    }
    return (
      <span
        aria-label="Indisponível"
        role="img"
        className={cn("tabular-nums", className)}
      >
        —
      </span>
    );
  }

  return (
    <span ref={spanRef} className={cn("tabular-nums", className)}>
      {exactText}
    </span>
  );
}
