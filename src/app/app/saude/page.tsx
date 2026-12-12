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
  const {
    health,
    history,
    expenseEstimate,
    obligationsForecast,
    clarification,
  } = data ?? {};

  const assessmentLabels = {
    consolidated: { label: "Avaliação consolidada", tone: "positive" as const },
    estimated: { label: "Avaliação estimada", tone: "accent" as const },
    insufficient: { label: "Dados insuficientes", tone: "neutral" as const },
  };

  return (
    <>
      <PageHeading
        title="Saúde financeira"
        description="Entenda sua margem no mês, a estimativa de despesas, a liquidez disponível e a previsão dos próximos 30 dias."
      />
      {hidden ? (
        <AnalysisPanel title="Privacidade ativa">
          <AnalysisEmpty>
            Mostre os valores no menu para consultar os indicadores, a pontuação
            e as estimativas.
          </AnalysisEmpty>
        </AnalysisPanel>
      ) : !data ||
        !health ||
        !history ||
        !expenseEstimate ||
        !obligationsForecast ||
        !clarification ? (
        <AnalysisUnavailable />
      ) : (
        <div className="space-y-5 sm:space-y-6">
          <section
            aria-label="Resumo de saúde financeira"
            className="wealth-hero grid min-w-0 gap-5 rounded-panel border border-overview-border p-5 text-overview-text sm:grid-cols-[minmax(0,0.95fr)_minmax(0,1fr)] sm:p-7"
          >
            {(() => {
              const state = resolveHealthCharacterState(health.score, false);
              const meta = healthStateMeta[state];
              const assessment = assessmentLabels[health.assessmentState];
              return (
                <div className="flex min-w-0 items-center gap-4">
                  <HealthCharacter state={state} size={74} />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium text-overview-muted">
                      <Activity size={17} aria-hidden="true" />
                      Indicador Code Finance
                    </p>
                    <p className="mt-2 text-3xl leading-tight font-semibold tracking-tight tabular-nums sm:text-4xl">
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
                    {health.scoreRange && (
                      <p className="mt-1 text-xs font-medium text-overview-muted tabular-nums">
                        Faixa possível (incerteza): {health.scoreRange.min} a{" "}
                        {health.scoreRange.max} pontos
                      </p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {health.score !== null && (
                        <Badge tone={meta.tone} dot>
                          {health.label}
                        </Badge>
                      )}
                      <Badge
                        tone={assessment.tone}
                        className="border border-overview-border bg-white/10 text-overview-text"
                      >
                        {assessment.label}
                      </Badge>
                    </div>
                  </div>
                </div>
              );
            })()}
            <div className="self-center space-y-2.5 text-sm leading-relaxed text-overview-muted">
              <p>
                {health.assessmentState === "consolidated"
                  ? "Avaliação consolidada com base nos seis componentes ponderados e cobertura completa do histórico recente."
                  : health.assessmentState === "estimated"
                    ? `Nota calculada exclusivamente sobre os componentes conhecidos (${health.coverage.weightPercent}% dos pesos). A faixa possível reflete o intervalo algébrico dos componentes faltantes e a sensibilidade a lançamentos provisórios ou a esclarecer.`
                    : "Os indicadores observados já podem ser consultados abaixo. A pontuação estimada é liberada automaticamente a partir de 2 meses fechados e 70% de cobertura monetária."}
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-overview-text/90">
                <span>
                  Cobertura monetária:{" "}
                  <strong className="tabular-nums">
                    {health.coverage.monetaryPercent}%
                  </strong>
                </span>
                <span>
                  Pesos cobertos:{" "}
                  <strong className="tabular-nums">
                    {health.coverage.weightPercent}%
                  </strong>
                </span>
                <span>
                  Indicadores:{" "}
                  <strong className="tabular-nums">
                    {health.coverage.availableMetrics}/
                    {health.coverage.totalMetrics}
                  </strong>
                </span>
              </div>
              <p className="text-xs">
                Referência de {civilDateLabel(movementDate(data.reference))}. A
                nota reflete a situação financeira e a cobertura reflete a
                qualidade dos dados.
              </p>
            </div>
          </section>

          <AnalysisPanel
            title="Indicadores observados"
            description={`Base de ${civilDateLabel(movementDate(history.from))} a ${civilDateLabel(movementDate(history.through))} (${expenseEstimate.monthsUsed} ${expenseEstimate.monthsUsed === 1 ? "mês fechado" : "meses fechados"}).`}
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
              title="Estimativa automática de despesas"
              description={`Janela de até ${expenseEstimate.windowMonths} meses civis (${expenseEstimate.monthsUsed} completos) usando ${expenseEstimate.method === "median" ? "mediana" : "média"} mensal.`}
            >
              <dl className="grid gap-1 text-sm">
                {[
                  [
                    "Despesa líquida mensal (referência)",
                    expenseEstimate.netExpenseReference,
                  ],
                  [
                    "Média mensal de despesas líquidas",
                    expenseEstimate.netExpenseAverage,
                  ],
                  [
                    "Mediana mensal de despesas líquidas",
                    expenseEstimate.netExpenseMedian,
                  ],
                  [
                    "Despesas essenciais mensais",
                    expenseEstimate.essentialMonthly,
                  ],
                  [
                    "Despesas recorrentes detectadas",
                    expenseEstimate.recurringMonthly,
                  ],
                  [
                    "Despesas variáveis estimadas",
                    expenseEstimate.variableMonthly,
                  ],
                  [
                    "Capacidade estimada de poupança",
                    expenseEstimate.estimatedSavingsMonthly,
                  ],
                  [
                    "Liquidez imediata (contas bancárias)",
                    expenseEstimate.immediateLiquidity,
                  ],
                  [
                    "Investimentos potencialmente resgatáveis",
                    expenseEstimate.potentiallyRedeemableLiquidity,
                  ],
                  ...(expenseEstimate.lockedInvestmentsTotal
                    ? ([
                        [
                          "Investimentos com vencimento futuro (fora da liquidez)",
                          expenseEstimate.lockedInvestmentsTotal,
                        ],
                      ] as const)
                    : []),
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
                {expenseEstimate.reserveMonths !== null && (
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-b border-border py-2.5">
                    <dt className="max-w-xs text-muted-foreground">
                      Reserva imediata (meses de gastos essenciais)
                    </dt>
                    <dd className="font-medium tabular-nums">
                      {analysisNumber(expenseEstimate.reserveMonths, 1)} meses
                    </dd>
                  </div>
                )}
                {expenseEstimate.reserveMonthsWithRedeemable !== null && (
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-b border-border py-2.5">
                    <dt className="max-w-xs text-muted-foreground">
                      Reserva incluindo potencialmente resgatáveis
                    </dt>
                    <dd className="font-medium tabular-nums">
                      {analysisNumber(
                        expenseEstimate.reserveMonthsWithRedeemable,
                        1,
                      )}{" "}
                      meses
                    </dd>
                  </div>
                )}
              </dl>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {expenseEstimate.methodReason}
                {expenseEstimate.potentiallyRedeemableLiquidity
                  ? " O saldo imediato em conta é usado na pontuação da reserva. Valores em investimentos com resgate informado pelo provedor (posição atualizada e sem vencimento futuro) aparecem separadamente porque dependem do prazo de liquidação da instituição."
                  : ""}
              </p>
            </AnalysisPanel>

            <AnalysisPanel
              title="Previsão automática dos próximos 30 dias"
              description="Separa obrigações confirmadas, estimadas e despesas fixas projetadas sem duplicar faturas e compras."
            >
              <dl className="grid gap-1 text-sm">
                {[
                  ["Total previsto (30 dias)", obligationsForecast.total],
                  [
                    "Obrigações confirmadas",
                    obligationsForecast.confirmedTotal,
                  ],
                  ["Obrigações estimadas", obligationsForecast.estimatedTotal],
                  [
                    "Despesas recorrentes projetadas",
                    obligationsForecast.projectedTotal,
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

              {obligationsForecast.items.length > 0 && (
                <ul className="space-y-2 pt-1 text-xs">
                  {obligationsForecast.items.map((item, idx) => (
                    <li
                      key={`${item.label}-${idx}`}
                      className="flex items-start justify-between gap-3 rounded-lg bg-background px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">
                          {item.label}
                        </p>
                        <p className="text-muted-foreground">
                          {item.origin} · confiança {item.confidence}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums">
                        <AnalysisAmount value={item.amount} hidden={false} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {obligationsForecast.unconfirmedBillsCount > 0 && (
                <p className="rounded-lg bg-secondary/70 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                  Há {obligationsForecast.unconfirmedBillsCount}{" "}
                  {obligationsForecast.unconfirmedBillsCount === 1
                    ? "fatura a vencer"
                    : "faturas a vencer"}{" "}
                  (total original de{" "}
                  <strong className="font-semibold text-foreground tabular-nums">
                    <AnalysisAmount
                      value={obligationsForecast.unconfirmedBillsTotal}
                      hidden={false}
                    />
                  </strong>
                  ) sem confirmação de saldo ainda em aberto; esse valor não foi
                  somado automaticamente como dívida confirmada.
                </p>
              )}

              {obligationsForecast.unconfirmedLiabilitiesCount > 0 && (
                <p className="rounded-lg bg-secondary/70 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                  Há {obligationsForecast.unconfirmedLiabilitiesCount}{" "}
                  {obligationsForecast.unconfirmedLiabilitiesCount === 1
                    ? "empréstimo ou financiamento registrado"
                    : "empréstimos ou financiamentos registrados"}{" "}
                  (saldo total informado de{" "}
                  <strong className="font-semibold text-foreground tabular-nums">
                    <AnalysisAmount
                      value={obligationsForecast.unconfirmedLiabilitiesTotal}
                      hidden={false}
                    />
                  </strong>
                  ) sem valor de parcela de 30 dias informado separadamente; o
                  saldo total não foi somado como vencimento único do mês.
                </p>
              )}

              {obligationsForecast.total === null && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Ausência de registros não comprova ausência de obrigações.
                  Informe um valor (inclusive zero) caso queira confirmar seus
                  compromissos dos próximos 30 dias.
                </p>
              )}

              {obligationsForecast.manualOverride && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Ajuste manual registrado em{" "}
                  {civilDateLabel(obligationsForecast.manualOverride.date)}
                  {obligationsForecast.manualOverride.outdated
                    ? " (desatualizado há mais de 30 dias — previsão automática em vigor)."
                    : " (ativo como complemento manual)."}
                </p>
              )}

              <AnalysisLink href="/app/configuracoes#obrigacoes">
                Complementar obrigações manualmente (opcional)
              </AnalysisLink>
            </AnalysisPanel>
          </div>

          {(clarification.unresolvedOutflowsCount > 0 ||
            clarification.unresolvedInflowsCount > 0 ||
            clarification.unlinkedRefundsCount > 0 ||
            clarification.provisionalExpenseCount > 0) && (
            <AnalysisPanel
              title="Movimentações a esclarecer e provisórias no período"
              description="Entradas e saídas ambíguas ficam separadas; gastos provisórios (como PIX a terceiros) ampliam a faixa de incerteza até confirmação."
            >
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl bg-background p-3.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Saídas a esclarecer ({clarification.unresolvedOutflowsCount}
                    )
                  </dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">
                    <AnalysisAmount
                      value={clarification.unresolvedOutflowsTotal}
                      hidden={false}
                    />
                  </dd>
                </div>
                <div className="rounded-xl bg-background p-3.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Entradas a esclarecer (
                    {clarification.unresolvedInflowsCount})
                  </dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">
                    <AnalysisAmount
                      value={clarification.unresolvedInflowsTotal}
                      hidden={false}
                    />
                  </dd>
                </div>
                <div className="rounded-xl bg-background p-3.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Reembolsos sem vínculo ({clarification.unlinkedRefundsCount}
                    )
                  </dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">
                    <AnalysisAmount
                      value={clarification.unlinkedRefundsTotal}
                      hidden={false}
                    />
                  </dd>
                </div>
                <div className="rounded-xl bg-background p-3.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Gastos provisórios ({clarification.provisionalExpenseCount})
                  </dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">
                    <AnalysisAmount
                      value={clarification.provisionalExpenseTotal}
                      hidden={false}
                    />
                  </dd>
                </div>
              </dl>
              <AnalysisLink href="/app/transacoes?review=PENDING">
                Revisar lançamentos que precisam de atenção
              </AnalysisLink>
            </AnalysisPanel>
          )}

          <div className="grid items-start gap-4 sm:gap-5 xl:grid-cols-2">
            {health.missing.length > 0 && (
              <AnalysisPanel
                title={
                  health.assessmentState === "estimated"
                    ? "Como consolidar a avaliação"
                    : "O que falta para a pontuação"
                }
                description={`${health.coverage.availableMetrics} de ${health.coverage.totalMetrics} indicadores calculados (${health.coverage.weightPercent}% dos pesos).`}
              >
                <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
                  {health.missing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
                  {history.coveredAccounts < history.observedAccounts && (
                    <AnalysisLink href="/app/contas">
                      Configurar relação entre saldos e investimentos
                    </AnalysisLink>
                  )}
                  {health.coverage.monetaryPercent < 95 && (
                    <AnalysisLink href="/app/transacoes?review=PENDING">
                      Esclarecer movimentações pendentes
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
                A metodologia separa a qualidade dos dados (cobertura) da
                situação financeira (pontuação) em três níveis:
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong className="text-foreground">
                    Dados insuficientes:
                  </strong>{" "}
                  menos de 2 meses fechados, menos de 70% de cobertura monetária
                  ou menos de 55% dos pesos calculáveis.
                </li>
                <li>
                  <strong className="text-foreground">
                    Avaliação estimada:
                  </strong>{" "}
                  a partir de 2 meses fechados, 70% de cobertura monetária
                  (calculada somente sobre o fluxo econômico e ambíguo, sem
                  transferências ou aplicações) e 55% dos pesos (mínimo de 3
                  indicadores). A nota reflete exclusivamente os componentes
                  conhecidos; a faixa possível (`min`–`max`) mostra os limites
                  algébricos dos componentes faltantes (0 a 100) e a
                  sensibilidade a lançamentos provisórios e a esclarecer.
                </li>
                <li>
                  <strong className="text-foreground">
                    Avaliação consolidada:
                  </strong>{" "}
                  3 ou mais meses fechados, cobertura completa e todos os 6
                  indicadores disponíveis.
                </li>
              </ul>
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
