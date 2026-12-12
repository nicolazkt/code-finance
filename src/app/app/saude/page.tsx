import type { Metadata } from "next";
import { Activity, ArrowUpRight } from "lucide-react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Badge } from "@/components/ui/badge";
import {
  HealthCharacter,
  healthStateMeta,
  resolveHealthCharacterState,
} from "@/components/workspace/health-character";
import { PageHeading } from "@/components/workspace/page-parts";
import { civilDateLabel } from "@/domain/finance/presentation.mts";
import { movementDate } from "@/domain/finance/values.mts";
import { requireFinancialAccess } from "@/server/auth/access";
import { readExperienceIntelligence } from "@/server/data/experience-analytics.mts";
import {
  AnalysisAmount,
  AnalysisEmpty,
  AnalysisLink,
  AnalysisPanel,
  AnalysisUnavailable,
  analysisNumber,
} from "../experience-analysis-ui";
import { readExperiencePreferences } from "../experience-preferences";

export const metadata: Metadata = { title: "Saúde financeira | Code Finance" };

export default async function HealthPage() {
  const owner = await requireFinancialAccess();
  const { hidden, healthTarget } = await readExperiencePreferences(owner.id);
  const data = hidden
    ? null
    : await readExperienceIntelligence(owner.db, owner.id, {
        healthTarget,
      }).catch(() => null);
  const { health, history } = data ?? {};

  return (
    <>
      <PageHeading
        title="Saúde financeira"
        description="Entenda sua margem no mês, a liquidez disponível e os compromissos observados."
      />
      {hidden ? (
        <AnalysisPanel title="Privacidade ativa">
          <AnalysisEmpty>
            Mostre os valores no menu para consultar os indicadores e a
            pontuação.
          </AnalysisEmpty>
        </AnalysisPanel>
      ) : !data || !health || !history ? (
        <AnalysisUnavailable />
      ) : (
        <div className="space-y-5 sm:space-y-6">
          <section
            aria-label="Resumo de saúde financeira"
            className="wealth-hero grid min-w-0 gap-5 rounded-panel border border-overview-border p-5 text-overview-text sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)] sm:p-7"
          >
            {(() => {
              const state = resolveHealthCharacterState(health.score, false);
              const meta = healthStateMeta[state];
              return (
                <div className="flex min-w-0 items-center gap-4">
                  <HealthCharacter state={state} size={74} />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium text-overview-muted">
                      <Activity size={17} aria-hidden="true" />
                      Indicador Code Finance
                    </p>
                    <p className="mt-2.5 text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
                      {health.score === null ? (
                        meta.label
                      ) : (
                        <>
                          <AnimatedNumber
                            value={health.score}
                            format="integer"
                          />
                          <span className="ml-2 text-xl font-normal text-overview-muted">
                            / 100
                          </span>
                        </>
                      )}
                    </p>
                    {health.score !== null && (
                      <div className="mt-2">
                        <Badge tone={meta.tone} dot>
                          {health.label}
                        </Badge>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
            <div className="self-center text-sm leading-relaxed text-overview-muted">
              <p>
                {health.score === null
                  ? "Os indicadores observados já podem ser consultados. A pontuação é liberada quando a cobertura atende aos critérios da metodologia."
                  : "A pontuação resume as dimensões cobertas pelos dados desta análise."}
              </p>
              <p className="mt-2">
                Referência de {civilDateLabel(movementDate(data.reference))}. O
                indicador serve para acompanhamento pessoal e não representa
                avaliação de crédito.
              </p>
            </div>
          </section>
          <AnalysisPanel
            title="Indicadores observados"
            description={`Base de ${civilDateLabel(movementDate(history.from))} a ${civilDateLabel(movementDate(history.through))} para médias de renda e despesa.`}
          >
            <dl className="grid min-w-0 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 xl:grid-cols-3">
              {health.metrics.map((metric) => (
                <div
                  key={metric.key}
                  className="min-w-0 space-y-2 bg-surface p-4"
                >
                  <dt className="text-sm font-medium">{metric.label}</dt>
                  <dd className="wrap-anywhere text-xl font-semibold tracking-tight tabular-nums">
                    {metric.value === null ? (
                      <span className="text-base font-medium text-muted-foreground">
                        Indisponível
                      </span>
                    ) : metric.unit === "BRL" ? (
                      <AnalysisAmount value={metric.value} hidden={false} />
                    ) : (
                      `${analysisNumber(metric.value, 2)}${metric.unit === "%" ? "%" : " meses"}`
                    )}
                  </dd>
                  <dd className="text-xs leading-relaxed text-muted-foreground">
                    {metric.formula}
                  </dd>
                </div>
              ))}
            </dl>
          </AnalysisPanel>
          <div className="grid items-start gap-4 sm:gap-5 xl:grid-cols-2">
            <AnalysisPanel
              title="Dados utilizados"
              description={`${health.comparableMonths} de 3 meses fechados com receitas e despesas observadas. ${history.coveredAccounts} de ${history.observedAccounts} contas bancárias observadas com saldo elegível para liquidez.`}
            >
              <dl className="grid gap-1 text-sm">
                {[
                  ["Renda média mensal", history.income],
                  ["Despesa líquida média mensal", history.expense],
                  ["Gastos essenciais médios", history.essential],
                  ["Saldo bancário com liquidez conhecida", history.liquidity],
                  [
                    "Obrigações registradas com vencimento em 30 dias",
                    history.obligations,
                  ],
                  [
                    history.confirmation
                      ? `Estimativa confirmada em ${civilDateLabel(history.confirmation.date)}`
                      : "Estimativa confirmada das obrigações",
                    history.confirmation?.amount ?? null,
                  ],
                  [
                    "Despesas recorrentes mensais detectadas",
                    history.recurring,
                  ],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-b border-border py-2.5"
                  >
                    <dt className="max-w-xs text-muted-foreground">{label}</dt>
                    <dd className="font-medium tabular-nums">
                      <AnalysisAmount value={value} hidden={false} />
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm leading-relaxed text-muted-foreground">
                A estimativa informada pelo titular substitui o subtotal das
                obrigações registradas nesta análise. A confirmação vale por
                sete dias.
              </p>
            </AnalysisPanel>
            <div className="grid gap-4 sm:gap-5">
              {health.missing.length > 0 && (
                <AnalysisPanel
                  title="O que falta para a pontuação"
                  description={`${health.metrics.filter((m) => m.value !== null).length} de ${health.metrics.length} indicadores já estão calculados. Resolva as pendências abaixo para liberar a pontuação completa.`}
                >
                  <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
                    {health.missing.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
                    {!history.confirmation && (
                      <AnalysisLink href="/app/configuracoes#obrigacoes">
                        Confirmar obrigações dos próximos 30 dias
                      </AnalysisLink>
                    )}
                    {history.coveredAccounts < history.observedAccounts && (
                      <AnalysisLink href="/app/contas">
                        Configurar relação entre saldos e investimentos
                      </AnalysisLink>
                    )}
                    {!health.coverageSufficient && (
                      <AnalysisLink href="/app/transacoes?review=PENDING">
                        Revisar movimentações pendentes
                      </AnalysisLink>
                    )}
                  </div>
                </AnalysisPanel>
              )}
              {health.metrics.some(({ recommendation }) => recommendation) && (
                <AnalysisPanel title="Onde agir">
                  <ul className="divide-y divide-border">
                    {health.metrics.flatMap(
                      ({ key, label, recommendation, href }) =>
                        recommendation
                          ? [
                              <li key={key} className="pt-3 first:pt-0">
                                <h3 className="text-sm font-medium">{label}</h3>
                                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                                  {recommendation}
                                </p>
                                <AnalysisLink href={href}>
                                  Ver dados relacionados
                                </AnalysisLink>
                              </li>,
                            ]
                          : [],
                    )}
                  </ul>
                </AnalysisPanel>
              )}
            </div>
          </div>
          <details className="group rounded-panel border border-border bg-surface p-5 sm:p-6">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              Como a pontuação é calculada
              <ArrowUpRight
                size={17}
                aria-hidden="true"
                className="motion-safe:transition-transform group-open:rotate-90"
              />
            </summary>
            <div className="mt-3 space-y-4 text-sm leading-relaxed text-muted-foreground">
              <p>
                O cálculo usa três meses civis encerrados, os saldos recentes
                das contas acompanhadas e as obrigações registradas para os
                próximos 30 dias. Cada componente recebe uma nota de 0 a 100,
                ponderada pela importância abaixo.
              </p>
              <dl className="grid gap-2 sm:grid-cols-2">
                {health.metrics.map(
                  ({ key, label, target, weight, scoring }) => (
                    <div key={key} className="rounded-lg bg-accent/40 p-3">
                      <dt className="font-medium text-foreground">
                        {label} · {weight}% do indicador
                      </dt>
                      <dd>Referência de {target.toLowerCase()}</dd>
                      <dd>{scoring}</dd>
                    </div>
                  ),
                )}
              </dl>
              <p>
                A classificação é Atenção abaixo de 45, Em construção de 45 a
                69, Equilibrada de 70 a 84 e Sólida a partir de 85.
              </p>
              <AnalysisLink href="/app/configuracoes">
                Ajustar a meta de reserva
              </AnalysisLink>
            </div>
          </details>
        </div>
      )}
    </>
  );
}
