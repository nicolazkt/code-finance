"use client";

import { Calculator, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { fieldStyle } from "@/components/workspace/financial-ui";
import { cn } from "@/lib/utils";

const currencyFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

type ScenarioKey = "cdi" | "ipca_plus" | "conservative" | "custom";

export function InvestmentSimulator({
  initialBalance,
  cdi12mPercent,
  ipca12mPercent,
  hidden,
}: {
  initialBalance: number;
  cdi12mPercent: number | null;
  ipca12mPercent: number | null;
  hidden: boolean;
}) {
  const defaultAnnualRate = cdi12mPercent ?? 10.5;
  const [startingAmount, setStartingAmount] = useState(
    Math.max(0, Math.round(initialBalance)),
  );
  const [monthlyContribution, setMonthlyContribution] = useState(500);
  const [months, setMonths] = useState(36);
  const [scenario, setScenario] = useState<ScenarioKey>(
    cdi12mPercent !== null ? "cdi" : "conservative",
  );
  const [customAnnualRate, setCustomAnnualRate] = useState(defaultAnnualRate);

  const annualRate = useMemo(() => {
    if (scenario === "cdi") return cdi12mPercent ?? 10.5;
    if (scenario === "ipca_plus") return (ipca12mPercent ?? 4.5) + 6;
    if (scenario === "conservative") return 8.0;
    return Math.max(0, Math.min(40, customAnnualRate));
  }, [scenario, cdi12mPercent, ipca12mPercent, customAnnualRate]);

  const projection = useMemo(() => {
    const monthlyRate = Math.pow(1 + annualRate / 100, 1 / 12) - 1;
    let total = Math.max(0, startingAmount);
    const contrib = Math.max(0, monthlyContribution);
    const totalContributed = total + contrib * months;

    for (let m = 0; m < months; m += 1) {
      total = total * (1 + monthlyRate) + contrib;
    }
    const estimatedGain = Math.max(0, total - totalContributed);
    const gainShare = total > 0 ? Math.round((estimatedGain / total) * 100) : 0;
    return {
      finalBalance: total,
      totalContributed,
      estimatedGain,
      gainShare,
    };
  }, [startingAmount, monthlyContribution, months, annualRate]);

  if (hidden) {
    return (
      <section className="workspace-panel space-y-2">
        <div className="flex items-center gap-2">
          <Calculator
            size={16}
            className="text-muted-foreground"
            aria-hidden="true"
          />
          <h2 className="text-base font-semibold tracking-tight">
            Simulador de aportes e cenários
          </h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Mostre os valores no menu superior para simular aportes mensais e
          cenários de diversificação.
        </p>
      </section>
    );
  }

  return (
    <section className="workspace-panel space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <SlidersHorizontal
              size={16}
              className="text-primary"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Simulador de aportes e cenários
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Projeção determinística separando capital aportado de juros
            compostos hipotéticos. Não representa promessa ou garantia de
            retorno.
          </p>
        </div>
        <Badge tone="neutral">{annualRate.toFixed(2)}% a.a. hipotético</Badge>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          <span>Patrimônio inicial (R$)</span>
          <input
            type="number"
            min={0}
            step={100}
            value={startingAmount}
            onChange={(e) => setStartingAmount(Number(e.target.value) || 0)}
            className={fieldStyle}
          />
        </label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          <span>Aporte mensal (R$)</span>
          <input
            type="number"
            min={0}
            step={50}
            value={monthlyContribution}
            onChange={(e) =>
              setMonthlyContribution(Number(e.target.value) || 0)
            }
            className={fieldStyle}
          />
        </label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          <span>Prazo (meses)</span>
          <select
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            className={fieldStyle}
          >
            <option value={12}>12 meses (1 ano)</option>
            <option value={24}>24 meses (2 anos)</option>
            <option value={36}>36 meses (3 anos)</option>
            <option value={60}>60 meses (5 anos)</option>
            <option value={120}>120 meses (10 anos)</option>
          </select>
        </label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          <span>Cenário de referência</span>
          <select
            value={scenario}
            onChange={(e) => setScenario(e.target.value as ScenarioKey)}
            className={fieldStyle}
          >
            <option value="cdi">
              {cdi12mPercent !== null
                ? `100% CDI observado (${cdi12mPercent.toFixed(2)}% a.a.)`
                : "Referência CDI (10,50% a.a.)"}
            </option>
            <option value="ipca_plus">
              {ipca12mPercent !== null
                ? `IPCA 12m + 6% (${(ipca12mPercent + 6).toFixed(2)}% a.a.)`
                : "Inflação + 6% (10,50% a.a.)"}
            </option>
            <option value="conservative">Conservador (8,00% a.a.)</option>
            <option value="custom">Taxa personalizada</option>
          </select>
        </label>
      </div>

      {scenario === "custom" && (
        <label className="block max-w-xs space-y-1 text-xs font-medium text-muted-foreground">
          <span>Taxa anual hipotética (% a.a.)</span>
          <input
            type="number"
            min={0}
            max={40}
            step={0.25}
            value={customAnnualRate}
            onChange={(e) => setCustomAnnualRate(Number(e.target.value) || 0)}
            className={fieldStyle}
          />
        </label>
      )}

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border/70 bg-background/70 p-3.5">
          <dt className="text-xs text-muted-foreground">Total aportado</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {currencyFmt.format(projection.totalContributed)}
          </dd>
          <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
            Capital próprio (inicial + {months} aportes)
          </p>
        </div>
        <div className="rounded-xl border border-border/70 bg-background/70 p-3.5">
          <dt className="text-xs text-muted-foreground">
            Juros hipotéticos estimados
          </dt>
          <dd className="mt-1 text-lg font-semibold text-positive tabular-nums">
            +{currencyFmt.format(projection.estimatedGain)}
          </dd>
          <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
            {projection.gainShare}% do total projetado
          </p>
        </div>
        <div className="rounded-xl border border-primary/25 bg-accent/40 p-3.5">
          <dt className="text-xs font-medium text-accent-foreground">
            Patrimônio final hipotético
          </dt>
          <dd className="mt-1 text-lg font-semibold text-foreground tabular-nums">
            {currencyFmt.format(projection.finalBalance)}
          </dd>
          <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
            Bruto, antes de IR e inflação futura
          </p>
        </div>
      </dl>

      <div className="space-y-1.5">
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className={cn("h-full bg-primary transition-all")}
            style={{ width: `${Math.max(0, 100 - projection.gainShare)}%` }}
          />
          <div
            className="h-full bg-positive transition-all"
            style={{ width: `${projection.gainShare}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[0.7rem] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-primary" /> Capital aportado
            ({100 - projection.gainShare}%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-positive" /> Juros compostos
            hipotéticos ({projection.gainShare}%)
          </span>
        </div>
      </div>
    </section>
  );
}
