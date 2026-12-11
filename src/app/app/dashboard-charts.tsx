import { biggestAmount, shareOf } from "@/domain/finance/dashboard.mts";
import { money } from "@/domain/finance/presentation.mts";

const monthFormat = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  timeZone: "UTC",
});
const fullMonthFormat = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dayFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "UTC",
});
const fullDayFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "UTC",
});
const chartColors = ["bg-primary", "bg-accent-foreground/60"] as const;

function stamp(key: string, period: "month" | "day", full = false) {
  const date = new Date(
    (period === "month" ? key + "-01" : key) + "T00:00:00Z",
  );
  return (
    period === "month"
      ? full
        ? fullMonthFormat
        : monthFormat
      : full
        ? fullDayFormat
        : dayFormat
  )
    .format(date)
    .replace(/\.$/, "");
}

type Point = {
  key: string;
  first: string | null;
  second: string | null;
  result?: string | null;
};

export function ChartSeries({
  rows,
  labels,
  title,
  hidden,
  period,
}: {
  rows: Point[];
  labels: [string, string];
  title: string;
  hidden: boolean;
  period: "month" | "day";
}) {
  if (!rows.some((row) => row.first !== null || row.second !== null)) {
    return (
      <p className="text-sm text-muted-foreground">
        {period === "day"
          ? "Nenhuma data com cobertura comparável no período."
          : "Ainda não há dados para o comparativo mensal."}
      </p>
    );
  }
  if (hidden)
    return <p className="text-sm text-muted-foreground">Gráfico oculto.</p>;

  const displayed = rows.slice(-12);
  const scale = biggestAmount(
    displayed.flatMap((row) => [row.first, row.second]),
  );
  const signed = displayed.some(
    (row) => row.first?.startsWith("-") || row.second?.startsWith("-"),
  );
  const hasResult = rows.some((row) => row.result !== undefined);

  return (
    <figure className="min-w-0">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="text-sm font-medium text-foreground">{title}</span>
        <span className="flex flex-wrap gap-x-3 gap-y-1">
          {labels.map((value, index) => (
            <span key={value} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={chartColors[index] + " size-2 rounded-full"}
              />
              {value}
            </span>
          ))}
        </span>
      </figcaption>
      <div
        aria-hidden="true"
        className="mt-4 grid grid-flow-col auto-cols-fr items-end gap-1 sm:gap-2"
      >
        {displayed.map((row, index) => (
          <div key={row.key} className="min-w-0 text-center">
            <div className="relative flex h-24 justify-center gap-0.5 sm:h-32 sm:gap-1">
              <span
                className={
                  "absolute inset-x-0 border-t border-border " +
                  (signed ? "top-1/2" : "bottom-0")
                }
              />
              {[row.first, row.second].map((value, series) => {
                const size = value === null ? 0 : shareOf(value, scale);
                const anchor = value?.startsWith("-")
                  ? "top-1/2 rounded-b-sm"
                  : (signed ? "bottom-1/2" : "bottom-0") + " rounded-t-sm";
                return (
                  <span
                    key={series}
                    className="relative h-full w-[38%] max-w-7"
                  >
                    {size > 0 && (
                      <span
                        className={
                          chartColors[series] + " absolute inset-x-0 " + anchor
                        }
                        style={{
                          height: `${Math.max(1, size / (signed ? 2 : 1))}%`,
                        }}
                      />
                    )}
                  </span>
                );
              })}
            </div>
            <div className="mt-1 h-5 truncate text-[10px] text-muted-foreground sm:text-xs">
              <span
                className={
                  index % 2 && displayed.length > 6
                    ? "hidden sm:inline"
                    : undefined
                }
              >
                {stamp(row.key, period)}
              </span>
            </div>
          </div>
        ))}
      </div>
      <details className="mt-2 border-t border-border">
        <summary className="flex min-h-11 cursor-pointer items-center rounded-md text-sm font-medium text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          Ver valores por {period === "month" ? "mês" : "data"}
        </summary>
        <dl className="divide-y divide-border text-sm">
          {rows.map((row) => (
            <div
              key={row.key}
              className="grid gap-1 py-2.5 sm:grid-cols-[1fr_2fr] sm:gap-2"
            >
              <dt className="font-medium capitalize">
                {stamp(row.key, period, true)}
              </dt>
              <dd className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>
                  {labels[0]} · {money(row.first, "BRL")}
                </span>
                <span>
                  {labels[1]} · {money(row.second, "BRL")}
                </span>
                {hasResult && (
                  <span>Resultado · {money(row.result ?? null, "BRL")}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </figure>
  );
}

export function Distribution({
  items,
  hidden,
  empty,
}: {
  items: { name: string; amount: string | null }[];
  hidden: boolean;
  empty: string;
}) {
  const present = items.filter((item) => item.amount !== null);
  if (!present.length)
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  if (hidden)
    return (
      <p className="text-sm text-muted-foreground">Distribuição oculta.</p>
    );
  const scale = biggestAmount(items.map((row) => row.amount));
  const row = (item: (typeof items)[number]) => (
    <li key={item.name} className="min-w-0">
      <div className="mb-2 flex flex-wrap justify-between gap-1 text-sm">
        <span className="break-words font-medium">{item.name}</span>
        <span className="text-muted-foreground tabular-nums">
          {money(item.amount, "BRL")}
        </span>
      </div>
      {item.amount !== null && (
        <div
          aria-hidden="true"
          className="h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div
            className={
              "h-full rounded-full " +
              (item.amount.startsWith("-") ? "bg-negative/60" : "bg-primary")
            }
            style={{ width: `${shareOf(item.amount, scale)}%` }}
          />
        </div>
      )}
    </li>
  );
  return (
    <>
      <ul className="space-y-3">{items.slice(0, 6).map(row)}</ul>
      {items.length > 6 && (
        <details className="mt-2">
          <summary className="min-h-11 cursor-pointer content-center rounded-md text-sm font-medium text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            Ver distribuição completa
          </summary>
          <ul className="space-y-3">{items.slice(6).map(row)}</ul>
        </details>
      )}
    </>
  );
}
