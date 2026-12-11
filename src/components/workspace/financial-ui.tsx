import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight } from "lucide-react";

export const fieldStyle =
  "min-h-11 w-full min-w-0 rounded-control border border-input bg-background px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
export const textLink =
  "inline-flex min-h-11 items-center gap-2 rounded-control px-2.5 text-sm font-medium text-accent-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-colors motion-safe:duration-[var(--duration-instant)]";
export const surface =
  "min-w-0 rounded-panel border border-border bg-surface shadow-[var(--shadow-panel)]";

export function BackLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={"mb-3 -ms-2 " + textLink}>
      <ArrowLeft size={16} aria-hidden="true" />
      {children}
    </Link>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

export function Facts({ entries }: { entries: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs leading-relaxed text-muted-foreground">
            {label}
          </dt>
          <dd className="mt-1 text-sm font-medium wrap-anywhere">
            {value ?? "Indisponível"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Notice({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={surface + " px-5 py-7"}>
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <div className="mt-1 text-sm leading-relaxed text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

export function FinanceLink({
  href,
  label,
  detail,
  measure,
}: {
  href: string;
  label: string;
  detail: string;
  measure?: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-16 items-center gap-3 rounded-md px-3 py-3 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-5"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold break-words">{label}</span>
        <span className="mt-1 block text-xs text-muted-foreground wrap-anywhere">
          {detail}
        </span>
      </span>
      {measure && (
        <span className="max-w-[44%] text-end font-mono text-xs wrap-anywhere tabular-nums sm:text-sm">
          {measure}
        </span>
      )}
      <ChevronRight
        className="shrink-0 text-muted-foreground"
        size={17}
        aria-hidden="true"
      />
    </Link>
  );
}
