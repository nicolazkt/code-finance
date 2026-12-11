import { PeriodToolbar } from "@/components/workspace/period-toolbar";
import type { CategoryPeriod } from "@/domain/finance/category-analysis.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
} from "@/domain/finance/values.mts";

export function categoryPeriodQuery(period: CategoryPeriod) {
  return new URLSearchParams({
    inicio: isoDay(period.from),
    fim: isoDay(period.to),
  }).toString();
}

export function CategoryPeriodFilter({
  path,
  period,
}: {
  path: string;
  period: CategoryPeriod | null;
}) {
  const today = currentBrazilianDay();
  const monthStart = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1),
  );
  const quarterStart = addDays(today, -89);
  const yearStart = addDays(today, -364);
  const todayIso = isoDay(today);

  const fromIso = period ? isoDay(period.from) : isoDay(monthStart);
  const toIso = period ? isoDay(period.to) : todayIso;

  const activePeriod =
    toIso === todayIso && fromIso === isoDay(monthStart)
      ? "month"
      : toIso === todayIso && fromIso === isoDay(quarterStart)
        ? "quarter"
        : toIso === todayIso && fromIso === isoDay(yearStart)
          ? "year"
          : "custom";

  const presetHref = (start: Date) =>
    `${path}?${new URLSearchParams({
      inicio: isoDay(start),
      fim: todayIso,
    }).toString()}`;

  return (
    <div className="mb-5">
      <PeriodToolbar
        ariaLabel="Período da análise de categorias"
        items={[
          { key: "month", label: "Este mês", href: path, scroll: false },
          {
            key: "quarter",
            label: "3 meses",
            href: presetHref(quarterStart),
            scroll: false,
          },
          {
            key: "year",
            label: "12 meses",
            href: presetHref(yearStart),
            scroll: false,
          },
        ]}
        activePeriod={activePeriod}
        action={path}
        from={fromIso}
        to={toIso}
        maxDate={todayIso}
      />
    </div>
  );
}
