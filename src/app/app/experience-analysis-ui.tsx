import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { cn } from "@/lib/utils";
import { money } from "@/domain/finance/presentation.mts";

export const analysisControl =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-3.5 text-sm font-medium touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.98]";
export const analysisField =
  "block min-h-11 w-full min-w-0 rounded-control border border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:text-sm";
export const analysisLabel = "grid min-w-0 gap-1.5 text-sm font-medium";

export function AnalysisPanel({
  title,
  children,
  id,
  description,
  action,
  className,
}: {
  title: string;
  children: ReactNode;
  id?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      className={cn(
        "min-w-0 rounded-panel border border-border bg-surface p-5 sm:p-6",
        className,
      )}
      aria-label={title}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          {description && (
            <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export function AnalysisEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
      {children}
    </p>
  );
}

export function AnalysisUnavailable() {
  return (
    <p
      role="status"
      className="rounded-panel border border-border bg-surface p-5 text-sm text-muted-foreground sm:p-6"
    >
      Os dados para esta análise estão indisponíveis. Recarregue a página para
      tentar novamente.
    </p>
  );
}

export function AnalysisLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={
        analysisControl + " -ml-3 w-fit text-accent-foreground hover:bg-accent"
      }
    >
      {children}
      <ArrowUpRight size={16} aria-hidden="true" />
    </Link>
  );
}

export function AnalysisAmount({
  value,
  hidden,
  animate = false,
  signed = false,
}: {
  value: string | null;
  hidden: boolean;
  animate?: boolean;
  signed?: boolean;
}) {
  if (value !== null && hidden)
    return (
      <span aria-label="Valor oculto" data-mask className="tracking-wider">
        ••••
      </span>
    );
  if (animate) {
    return (
      <AnimatedNumber
        value={value}
        format="currency"
        currency="BRL"
        signed={signed}
        unavailable="text"
      />
    );
  }
  return money(value, "BRL");
}

export function analysisNumber(
  value: string | number,
  maximumFractionDigits = 1,
) {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits }).format(
    typeof value === "string" ? (value as unknown as number) : value,
  );
}
