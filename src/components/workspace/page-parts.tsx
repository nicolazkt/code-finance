import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <header className="mb-4 sm:mb-6">
      <h1 className="text-[1.75rem] leading-[1.08] font-semibold tracking-[-0.045em] text-balance sm:text-4xl lg:text-[2.5rem]">
        {title}
      </h1>
      <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
        {description}
      </p>
    </header>
  );
}

export function StatusLabel({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "positive" | "negative";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium",
        tone === "positive"
          ? "text-positive"
          : tone === "negative"
            ? "text-negative"
            : "text-muted-foreground",
      )}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-current"
      />
      {children}
    </span>
  );
}

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <section
      className="rounded-panel border border-border bg-surface px-5 py-8 sm:px-7"
      aria-labelledby="estado-inicial"
    >
      <StatusLabel>Planejado</StatusLabel>
      <h2
        id="estado-inicial"
        className="mt-2 text-xl font-semibold tracking-tight"
      >
        {title}
      </h2>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
    </section>
  );
}
