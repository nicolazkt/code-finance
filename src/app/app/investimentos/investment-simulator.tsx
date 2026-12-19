"use client";

import { Calculator, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { fieldStyle } from "@/components/workspace/financial-ui";
import { composeIpcaPlusRate } from "@/domain/finance/investments-analytics.mts";
import { cn } from "@/lib/utils";

const currencyFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

type ScenarioKey =
  "cdi" | "ipca_plus" | "conservative" | "stress_negative" | "custom";

export function InvestmentSimulator({
  initialBalance,
  cdi12mPercent,
  ipca12mPercent,
}: {
  /** Only passed by the server when privacy mode is OFF */
  initialBalance: number;
  cdi12mPercent: number | null;
  ipca12mPercent: number | null;
}) {
  const ipcaPlus6 =
    ipca12mPercent !== null ? composeIpcaPlusRate(ipca12mPercent, 6) : null;

  const [startingAmount, setStartingAmount] = useState(
    Math.max(0, Math.round(initialBalance)),
  );
  const [monthlyContribution, setMonthlyContribution] = useState(500);
  const [months, setMonths] = useState(36);
  const [scenario, setScenario] = useState<ScenarioKey>(
    cdi12mPercent !== null ? "cdi" : "conservative",
  );
  const [customAnnualRate, setCustomAnnualRate] = useState(
    cdi12mPercent ?? 8.0,
  );
  const [fixedIncomeWeight, setFixedIncomeWeight] = useState(70);

  const annualRate = useMemo(() => {
    if (scenario === "cdi" && cdi12mPercent !== null) return cdi12mPercent;
    if (scenario === "ipca_plus" && ipcaPlus6 !== null) return ipcaPlus6;
    if (scenario === "conservative") return 8.0;
    if (scenario === "stress_negative") return -5.0;
    return Math.max(-30, Math.min(40, customAnnualRate));
  }, [scenario, cdi12mPercent, ipcaPlus6, customAnnualRate]);

  const projection = useMemo(() => {
    const monthlyRate = Math.pow(1 + annualRate / 100, 1 / 12) - 1;
    let total = Math.max(0, startingAmount);
    const contrib = Math.max(0, monthlyContribution);
    const totalContributed = total + contrib * months;

    for (let m = 0; m < months; m += 1) {
      total = Math.max(0, total * (1 + monthlyRate) + contrib);
    }
    const estimatedResult = total - totalContributed;
    const isNegative = estimatedResult < 0;
    const gainShare =
      !isNegative && total > 0
        ? Math.round((estimatedResult / total) * 100)
        : 0;
    return {
      finalBalance: total,
      totalContributed,
      estimatedResult,
      isNegative,
      gainShare,
    };
  }, [startingAmount, monthlyContribution, months, annualRate]);

  const variableWeight = 100 - fixedIncomeWeight;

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
              Simulador de aportes, estresse e alocação
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Projeção determinística <strong>hipotética e bruta</strong> (antes
            de IR, IOF e inflação futura), separando capital aportado de
            resultado financeiro — inclusive em cenários negativos.
          </p>
        </div>
        <Badge tone={annualRate < 0 ? "negative" : "neutral"}>
          {annualRate > 0 ? "+" : ""}
          {annualRate.toFixed(2).replace(".", ",")}% a.a. hipotético
        </Badge>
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
          <span>Cenário hipotético</span>
          <select
            value={scenario}
            onChange={(e) => setScenario(e.target.value as ScenarioKey)}
            className={fieldStyle}
          >
            {cdi12mPercent !== null && (
              <option value="cdi">
                CDI 12m BCB ({cdi12mPercent.toFixed(2).replace(".", ",")}% a.a.)
              </option>
            )}
            {ipcaPlus6 !== null && ipca12mPercent !== null && (
              <option value="ipca_plus">
                IPCA BCB + 6% composto ({ipcaPlus6.toFixed(2).replace(".", ",")}
                % a.a.)
              </option>
            )}
            <option value="conservative">
              Hipotético conservador (8,00% a.a.)
            </option>
            <option value="stress_negative">
              Estresse / queda (−5,00% a.a.)
            </option>
            <option value="custom">Taxa personalizada (−30% a +40%)</option>
          </select>
        </label>
      </div>

      {cdi12mPercent === null && ipca12mPercent === null && (
        <p className="text-xs text-muted-foreground">
          Referências oficiais de CDI e IPCA (BCB SGS) estão indisponíveis nesta
          consulta; apenas cenários explicitamente hipotéticos são exibidos.
        </p>
      )}

      {scenario === "custom" && (
        <label className="block max-w-xs space-y-1 text-xs font-medium text-muted-foreground">
          <span>Taxa anual hipotética (% a.a., aceita negativo)</span>
          <input
            type="number"
            min={-30}
            max={40}
            step={0.5}
            value={customAnnualRate}
            onChange={(e) => setCustomAnnualRate(Number(e.target.value) || 0)}
            className={fieldStyle}
          />
        </label>
      )}

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-background/70 p-3.5">
          <dt className="text-xs text-muted-foreground">Total aportado</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {currencyFmt.format(projection.totalContributed)}
          </dd>
          <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
            Capital próprio (inicial + {months} aportes)
          </p>
        </div>
        <div className="rounded-xl bg-background/70 p-3.5">
          <dt className="text-xs text-muted-foreground">
            {projection.isNegative
              ? "Perda hipotética estimada"
              : "Resultado hipotético bruto"}
          </dt>
          <dd
            className={cn(
              "mt-1 text-lg font-semibold tabular-nums",
              projection.isNegative ? "text-negative" : "text-positive",
            )}
          >
            {projection.estimatedResult > 0 ? "+" : ""}
            {currencyFmt.format(projection.estimatedResult)}
          </dd>
          <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
            {projection.isNegative
              ? "Simulação de cenário adverso"
              : `${projection.gainShare}% do total projetado`}
          </p>
        </div>
        <div className="rounded-xl border border-primary/25 bg-accent/40 p-3.5">
          <dt className="text-xs font-medium text-accent-foreground">
            Patrimônio final hipotético (bruto)
          </dt>
          <dd className="mt-1 text-lg font-semibold text-foreground tabular-nums">
            {currencyFmt.format(projection.finalBalance)}
          </dd>
          <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
            Antes de impostos, taxas e inflação futura
          </p>
        </div>
      </dl>

      <div className="space-y-2 border-t border-border/60 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label
            htmlFor="sim-allocation"
            className="font-medium text-foreground"
          >
            Simulação de alocação ilustrativa
          </label>
          <span className="text-muted-foreground tabular-nums">
            Renda fixa / liquidez: <strong>{fixedIncomeWeight}%</strong> (
            {currencyFmt.format(
              (projection.finalBalance * fixedIncomeWeight) / 100,
            )}
            ) · Variável / internacional: <strong>{variableWeight}%</strong> (
            {currencyFmt.format(
              (projection.finalBalance * variableWeight) / 100,
            )}
            )
          </span>
        </div>
        <input
          id="sim-allocation"
          type="range"
          min={0}
          max={100}
          step={5}
          value={fixedIncomeWeight}
          onChange={(e) => setFixedIncomeWeight(Number(e.target.value))}
          className="w-full accent-primary"
        />
      </div>
    </section>
  );
}

export function HiddenSimulatorNotice() {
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
        Mostre os valores no menu superior para simular aportes, cenários
        negativos e alocação. Nenhum valor patrimonial é enviado ao navegador
        enquanto a privacidade está ativa.
      </p>
    </section>
  );
}
