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
    <header className="mb-6 sm:mb-8">
      <h1 className="text-3xl leading-[1.08] font-semibold tracking-[-0.05em] text-balance sm:text-5xl">
        {title}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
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
