import Link from "next/link";
import type { ReactNode } from "react";
import type { ObservedAssetPoint } from "@/domain/finance/asset-observations.mts";
import { civilDateLabel, money } from "@/domain/finance/presentation.mts";
import { movementDate } from "@/domain/finance/values.mts";
import { FinanceChart } from "./finance-chart";
import { surface, textLink } from "./financial-ui";

type Period = "all" | "90" | "365";
const periods = [
  { value: "all", label: "Todo o histórico" },
  { value: "90", label: "90 dias" },
  { value: "365", label: "365 dias" },
] as const;

export function ObservedHistory({
  title,
  description,
  empty,
  hidden,
  points,
  currency = "BRL",
  path,
  period,
  institution,
  current,
  children,
}: {
  title: string;
  description: string;
  empty: string;
  hidden: boolean;
  points: ObservedAssetPoint[];
  currency?: string;
  path: string;
  period: Period;
  institution?: string;
  current?: { value: string; known: number } | null;
  children?: ReactNode;
}) {
  const [first] = points;
  return (
    <section
      id="historico"
      className={surface + " scroll-mt-24 p-5 sm:p-6"}
      aria-labelledby="historico-titulo"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="historico-titulo"
            className="text-lg font-semibold tracking-tight"
          >
            {title}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            {description}
          </p>
        </div>
        <nav aria-label="Período do histórico" className="flex flex-wrap gap-1">
          {periods.map(({ value, label }) => {
            const query = new URLSearchParams();
            if (institution) query.set("institution", institution);
            if (value !== "all") query.set("history", value);
            return (
              <Link
                key={value}
                href={path + (query.size ? "?" + query : "") + "#historico"}
                aria-current={period === value ? "true" : undefined}
                className={
                  textLink +
                  (period === value ? " bg-accent text-accent-foreground" : "")
                }
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </header>
      {children}
      {hidden ? (
        <p className="mt-4 text-sm text-muted-foreground">Valores ocultos.</p>
      ) : !first ? (
        <div className="mt-4 grid gap-3">
          {current && (
            <div className="rounded-xl bg-muted p-4">
              <p className="text-sm text-muted-foreground">
                Posição atual informada · {current.known}{" "}
                {current.known === 1 ? "saldo observado" : "saldos observados"}
              </p>
              <p className="mt-1 text-2xl font-semibold tracking-tight wrap-anywhere tabular-nums">
                {money(current.value, currency)}
              </p>
            </div>
          )}
          <p className="text-sm text-muted-foreground">{empty}</p>
        </div>
      ) : points.length === 1 ? (
        <div className="mt-5 rounded-xl bg-muted p-4">
          <p className="text-sm text-muted-foreground">
            Primeira observação do período ·{" "}
            {civilDateLabel(movementDate(first.day))}
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight wrap-anywhere tabular-nums">
            {money(first.value, currency)}
          </p>
        </div>
      ) : (
        <div className="mt-4">
          <FinanceChart
            title={title}
            currency={currency}
            rows={points.map(({ day, value }) => ({
              label: civilDateLabel(movementDate(day)),
              values: [value],
            }))}
            series={[{ label: "Saldo observado" }]}
          />
        </div>
      )}
    </section>
  );
}

export function ObservationInstitutionPicker({
  options,
  active,
  path,
  period,
}: {
  options: { id: string; label: string }[];
  active?: string;
  path: string;
  period: Period;
}) {
  if (options.length < 2) return null;
  return (
    <nav
      aria-label="Instituição do histórico"
      className="mt-4 flex flex-wrap gap-1"
    >
      {[{ id: "", label: "Todas as conexões" }, ...options].map(
        ({ id, label }) => {
          const query = new URLSearchParams();
          if (id) query.set("institution", id);
          if (period !== "all") query.set("history", period);
          return (
            <Link
              key={id}
              href={path + (query.size ? "?" + query : "") + "#historico"}
              aria-current={(active ?? "") === id ? "true" : undefined}
              className={
                textLink +
                ((active ?? "") === id
                  ? " bg-accent text-accent-foreground"
                  : "")
              }
            >
              {label}
            </Link>
          );
        },
      )}
    </nav>
  );
}
