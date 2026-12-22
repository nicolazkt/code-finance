"use client";

import { Badge } from "@/components/ui/badge";
import type { NanceRichCard } from "@/domain/finance/nance-cards.mts";
import { cn } from "@/lib/utils";

function formatCardMoney(value: string): string {
  const m = value.trim().match(/^(-?\s*)R\$\s*(-?\d+)\.(\d{2})$/);
  if (!m) return value;
  const neg = m[1].includes("-") || m[2].startsWith("-");
  const intDigits = m[2].replace(/^-/, "");
  const grouped = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}R$ ${grouped},${m[3]}`;
}

function formatCardSubtitle(value: string): string {
  return value.replace(
    /\b(\d{4})-(\d{2})-(\d{2})\b/g,
    (_all, y: string, m: string, d: string) => `${d}/${m}/${y}`,
  );
}

export function NanceRichCardList({
  cards,
  valuesHidden,
}: {
  cards: NanceRichCard[];
  valuesHidden: boolean;
}) {
  if (!cards.length) return null;

  return (
    <div className="space-y-2.5 pt-1">
      {cards.map((card, idx) => (
        <section
          key={`${card.kind}-${idx}`}
          aria-label={card.title}
          className="rounded-xl border border-border/80 bg-surface/90 p-3.5 shadow-2xs"
        >
          <header className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-tight text-foreground">
                {card.title}
              </p>
              {card.subtitle && (
                <p className="text-[0.7rem] text-muted-foreground">
                  {formatCardSubtitle(card.subtitle)}
                </p>
              )}
            </div>
            {card.badge && (
              <Badge
                tone={card.badgeTone ?? "neutral"}
                className="text-[0.66rem]"
              >
                {card.badge}
              </Badge>
            )}
          </header>

          {card.metrics && card.metrics.length > 0 && (
            <dl className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {card.metrics.map((m) => (
                <div
                  key={m.label}
                  className="min-w-0 rounded-lg bg-background/70 px-2 py-2"
                >
                  <dt className="text-[0.66rem] leading-tight text-muted-foreground">
                    {m.label}
                  </dt>
                  <dd
                    className={cn(
                      "mt-0.5 truncate text-xs font-semibold tabular-nums",
                      m.tone === "positive"
                        ? "text-positive"
                        : m.tone === "negative"
                          ? "text-negative"
                          : m.tone === "warning"
                            ? "text-warning"
                            : "text-foreground",
                    )}
                  >
                    {valuesHidden ? "•••" : formatCardMoney(m.value)}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {card.rows && card.rows.length > 0 && (
            <ul className="mt-3 divide-y divide-border/60">
              {card.rows.map((row, rIdx) => (
                <li
                  key={`${row.label}-${rIdx}`}
                  className="py-2 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-foreground">
                        {row.label}
                      </p>
                      {row.detail && (
                        <p className="truncate text-[0.68rem] text-muted-foreground">
                          {row.detail}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {row.badge && (
                        <Badge
                          tone={row.tone ?? "neutral"}
                          className="text-[0.64rem]"
                        >
                          {row.badge}
                        </Badge>
                      )}
                      <span className="text-xs font-semibold tabular-nums text-foreground">
                        {valuesHidden ? "•••" : formatCardMoney(row.value)}
                      </span>
                    </div>
                  </div>
                  {!valuesHidden &&
                    typeof row.barPercent === "number" &&
                    row.barPercent >= 0 && (
                      <div
                        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-primary/80 transition-[width] duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(2, row.barPercent))}%`,
                          }}
                        />
                      </div>
                    )}
                </li>
              ))}
            </ul>
          )}

          {card.footnote && (
            <p className="mt-2.5 text-[0.68rem] leading-relaxed text-muted-foreground">
              {card.footnote}
            </p>
          )}
        </section>
      ))}
    </div>
  );
}
