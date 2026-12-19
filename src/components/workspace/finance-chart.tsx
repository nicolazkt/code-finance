"use client";

import Link from "next/link";
import { useId, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { money } from "@/domain/finance/presentation.mts";

const colors = [
  "var(--chart-blue)",
  "var(--chart-green)",
  "var(--chart-orange)",
];
type Row = { label: string; values: (string | null)[]; href?: string };

export function FinanceChart({
  title,
  rows: inputRows,
  series,
  variant = "line",
  currency = "BRL",
}: {
  title: string;
  rows: Row[];
  series: { label: string }[];
  variant?: "line" | "bar";
  currency?: string;
}) {
  const id = useId();
  const [hiddenSeries, setHiddenSeries] = useState<string[]>([]);
  const [selected, select] = useState<string>();
  const hasObservedValue = (row: Row) =>
    row.values.some((value) => value !== null);
  const first = inputRows.findIndex(hasObservedValue);
  if (first === -1) {
    return (
      <p className="py-5 text-sm text-muted-foreground">
        Sem valores observados para este gráfico no período.
      </p>
    );
  }
  const rows =
    variant === "bar"
      ? inputRows.filter(hasObservedValue)
      : inputRows.slice(first, inputRows.findLastIndex(hasObservedValue) + 1);
  const compact = new Intl.NumberFormat("pt-BR", {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const Chart = variant === "bar" ? BarChart : LineChart;
  const navigable = rows.filter((row) => row.href);
  const plot = rows.map((row) => ({
    ...row,
    plotted: row.values.map((value) => (value === null ? null : Number(value))),
  }));
  return (
    <figure aria-labelledby={id} className="min-w-0 space-y-2">
      <figcaption id={id} className="text-sm font-semibold">
        {title}
      </figcaption>
      {series.length > 1 && (
        <div
          aria-label="Séries do gráfico"
          role="group"
          className="flex flex-wrap gap-x-2"
        >
          {series.map(({ label }, index) => (
            <button
              type="button"
              key={label}
              aria-pressed={!hiddenSeries.includes(label)}
              className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm hover:bg-secondary aria-pressed:font-medium aria-pressed:text-foreground aria-[pressed=false]:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() =>
                setHiddenSeries((previous) =>
                  previous.includes(label)
                    ? previous.filter((value) => value !== label)
                    : previous.length + 1 < series.length
                      ? [...previous, label]
                      : previous,
                )
              }
            >
              <span
                aria-hidden="true"
                className="size-2.5 rounded-full"
                style={{ backgroundColor: colors[index % colors.length] }}
              />
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="finance-chart h-56 w-full min-w-0 sm:h-65">
        <ResponsiveContainer
          width="100%"
          height="100%"
          minWidth={1}
          initialDimension={{ width: 320, height: 224 }}
        >
          <Chart
            title={title}
            accessibilityLayer
            data={plot}
            margin={{ top: 9, right: 14, bottom: 5, left: 3 }}
            onClick={
              navigable.length > 0
                ? ({ activeTooltipIndex }) => {
                    const href =
                      activeTooltipIndex === undefined
                        ? undefined
                        : rows[Number(activeTooltipIndex)]?.href;
                    if (href) select(href);
                  }
                : undefined
            }
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeDasharray="3 5"
            />
            <XAxis
              dataKey="label"
              minTickGap={18}
              tickMargin={10}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            />
            <YAxis
              width={47}
              tickCount={5}
              tickFormatter={(value: number) => compact.format(value)}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            />
            <ReferenceLine y={0} stroke="var(--border)" />
            <Tooltip
              formatter={(value, name, entry) => {
                const index = series.findIndex(({ label }) => name === label);
                const row = entry.payload as Row | undefined;
                return money(
                  row?.values[index] ?? (value == null ? null : String(value)),
                  currency,
                );
              }}
              contentStyle={{
                color: "var(--foreground)",
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
                borderRadius: "12px",
                fontSize: "0.875rem",
                boxShadow: "var(--shadow-panel)",
              }}
              labelStyle={{
                color: "var(--muted-foreground)",
                fontWeight: 600,
                marginBottom: "0.2rem",
              }}
              itemStyle={{ color: "var(--foreground)", fontWeight: 500 }}
              wrapperStyle={{
                zIndex: 30,
                pointerEvents: "none",
                maxWidth: "calc(100vw - 2rem)",
              }}
              allowEscapeViewBox={{ x: false, y: false }}
              cursor={
                variant === "bar"
                  ? {
                      fill: "var(--foreground)",
                      fillOpacity: 0.06,
                      stroke: "none",
                      radius: 6,
                    }
                  : {
                      stroke: "var(--muted-foreground)",
                      strokeOpacity: 0.35,
                      strokeWidth: 1.25,
                      strokeDasharray: "3 3",
                    }
              }
            />
            {series.map(({ label }, index) => {
              const color = colors[index % colors.length];
              const props = {
                name: label,
                dataKey: `plotted[${index}]`,
                hide: hiddenSeries.includes(label),
                animationDuration: 260,
              };
              return variant === "bar" ? (
                <Bar
                  key={label}
                  {...props}
                  fill={color}
                  radius={[5, 5, 0, 0]}
                  maxBarSize={26}
                />
              ) : (
                <Line
                  key={label}
                  {...props}
                  type="linear"
                  stroke={color}
                  strokeWidth={2.5}
                  activeDot={{ r: 5 }}
                  dot={rows.length < 8 ? { r: 3 } : false}
                />
              );
            })}
          </Chart>
        </ResponsiveContainer>
      </div>
      {navigable.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select
            aria-label="Selecionar item para detalhar"
            value={
              navigable.some((row) => row.href === selected) ? selected : ""
            }
            onChange={(event) => select(event.target.value)}
            className="min-h-11 max-w-full rounded-md border border-border bg-surface px-2"
          >
            <option value="">Selecionar para detalhar</option>
            {navigable.map((row, index) => (
              <option key={index} value={row.href}>
                {row.label}
              </option>
            ))}
          </select>
          {navigable.some((row) => row.href === selected) && selected && (
            <Link
              href={selected}
              className="p-2 font-medium text-accent-foreground underline underline-offset-4"
            >
              Abrir análise
            </Link>
          )}
        </div>
      )}
      <details className="text-sm text-muted-foreground">
        <summary className="w-fit cursor-pointer rounded-md py-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          Dados do gráfico
        </summary>
        <div className="max-w-full overflow-x-auto">
          <table className="w-full border-collapse text-start">
            <thead>
              <tr>
                <th scope="col" className="py-2 text-left">
                  Referência
                </th>
                {series.map(({ label }) => (
                  <th key={label} scope="col" className="p-2 text-right">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-medium">
                    {row.href ? (
                      <Link
                        className="text-accent-foreground underline underline-offset-4"
                        href={row.href}
                      >
                        {row.label}
                      </Link>
                    ) : (
                      row.label
                    )}
                  </th>
                  {series.map(({ label }, column) => (
                    <td
                      key={label}
                      className="px-2 py-2 text-right whitespace-nowrap tabular-nums"
                    >
                      {money(row.values[column] ?? null, currency)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
