import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export type ButtonVariant =
  "primary" | "secondary" | "outline" | "ghost" | "destructive";

export type ButtonSize = "sm" | "md" | "icon";

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-primary-foreground hover:enabled:brightness-95 shadow-xs",
  secondary:
    "bg-secondary text-secondary-foreground hover:enabled:bg-secondary/80",
  outline:
    "border border-border bg-surface text-foreground hover:enabled:bg-secondary",
  ghost:
    "text-muted-foreground hover:enabled:bg-secondary hover:enabled:text-foreground",
  destructive:
    "bg-destructive text-primary-foreground hover:enabled:brightness-95",
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: "min-h-9 min-w-9 px-3 text-xs",
  md: "min-h-11 min-w-11 px-3.5 text-sm",
  icon: "min-h-11 min-w-11 p-0",
};

export function buttonClasses({
  variant,
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-control font-medium touch-manipulation",
    "focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    "motion-safe:transition-[background-color,border-color,color,transform,filter] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:enabled:scale-[0.98]",
    "disabled:pointer-events-none disabled:opacity-55",
    sizeStyles[size],
    variant && variantStyles[variant],
    className,
  );
}

export function Button({
  className,
  variant,
  size = "md",
  type = "button",
  ...props
}: ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      type={type}
      data-slot="button"
      className={buttonClasses({ variant, size, className })}
      {...props}
    />
  );
}
