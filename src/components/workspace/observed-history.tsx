import type { ReactNode } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ObservedAssetPoint } from "@/domain/finance/asset-observations.mts";
import { civilDateLabel } from "@/domain/finance/presentation.mts";
import { movementDate } from "@/domain/finance/values.mts";
import { FinanceChart } from "./finance-chart";
import { surface } from "./financial-ui";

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
        <SegmentedControl
          ariaLabel="Período do histórico"
          size="sm"
          ariaCurrent="true"
          activeKey={period}
          items={periods.map(({ value, label }) => {
            const query = new URLSearchParams();
            if (institution) query.set("institution", institution);
            if (value !== "all") query.set("history", value);
            return {
              key: value,
              label,
              href: path + (query.size ? "?" + query : "") + "#historico",
              scroll: false,
            };
          })}
        />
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
                <AnimatedNumber
                  value={current.value}
                  currency={currency}
                  format="currency"
                />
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
            <AnimatedNumber
              value={first.value}
              currency={currency}
              format="currency"
            />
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
    <div className="mt-4">
      <SegmentedControl
        ariaLabel="Instituição do histórico"
        size="sm"
        ariaCurrent="true"
        activeKey={active ?? ""}
        items={[{ id: "", label: "Todas as conexões" }, ...options].map(
          ({ id, label }) => {
            const query = new URLSearchParams();
            if (id) query.set("institution", id);
            if (period !== "all") query.set("history", period);
            return {
              key: id,
              label,
              href: path + (query.size ? "?" + query : "") + "#historico",
              scroll: false,
            };
          },
        )}
      />
    </div>
  );
}
