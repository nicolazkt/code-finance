import type { Metadata } from "next";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Badge } from "@/components/ui/badge";
import { FinanceChart } from "@/components/workspace/finance-chart";
import { IntelligenceNav } from "@/components/workspace/intelligence-nav";
import {
  NANCE_IDENTITY,
  NanceAvatar,
  nanceStateMeta,
  resolveNanceState,
} from "@/components/workspace/nance";
import { PageHeading } from "@/components/workspace/page-parts";
import { buildHealthAttentionUrl } from "@/domain/finance/classification-confidence.mts";
import { civilDateLabel } from "@/domain/finance/presentation.mts";
import { movementDate } from "@/domain/finance/values.mts";
import { requireFinancialAccess } from "@/server/auth/access";
import { readExperienceIntelligence } from "@/server/data/experience-analytics.mts";
import { HealthCommitmentForm } from "../configuracoes/health-commitment-form";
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

function monthLabel(ym: string) {
  const [year, month] = ym.split("-");
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, 1));
  return new Intl.DateTimeFormat("pt-BR", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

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
    spendingForecast,
    monthlyHistory,
    clarification,
  } = data ?? {};

  const assessmentLabels = {
    consolidated: { label: "Avaliação consolidada", tone: "positive" as const },
    estimated: { label: "Avaliação estimada", tone: "accent" as const },
    insufficient: { label: "Dados insuficientes", tone: "neutral" as const },
  };

  const navState = resolveNanceState(health?.score ?? null, hidden);

  return (
    <>
      <IntelligenceNav active="saude" nanceState={navState} />
      <PageHeading
        title="Saúde financeira"
        description="A leitura completa do Nance sobre o seu momento financeiro, gastos habituais, próximo mês e reserva."
      />
      {hidden ? (
        <AnalysisPanel title="Privacidade ativa">
          <AnalysisEmpty>
            Mostre os valores no menu para consultar sua avaliação, previsões e
            reserva financeira.
          </AnalysisEmpty>
        </AnalysisPanel>
      ) : !data ||
        !health ||
        !history ||
        !expenseEstimate ||
        !obligationsForecast ||
        !spendingForecast ||
        !monthlyHistory ||
        !clarification ? (
        <AnalysisUnavailable />
      ) : (
        <div className="space-y-5 sm:space-y-6">
          {/* 1. Seu resumo financeiro */}
          <section
            aria-label="Seu resumo financeiro"
            className="wealth-hero grid min-w-0 gap-5 rounded-panel border border-overview-border p-5 text-overview-text sm:grid-cols-[minmax(0,0.95fr)_minmax(0,1fr)] sm:p-7"
          >
            {(() => {
              const state = resolveNanceState(health.score, false);
              const meta = nanceStateMeta[state];
              const assessment = assessmentLabels[health.assessmentState];
              const tierLabel =
                health.assessmentState === "estimated" &&
                health.scoreBandCrossesTier &&
                health.rangeMinLabel &&
                health.rangeMaxLabel
                  ? `${health.rangeMinLabel} a ${health.rangeMaxLabel}`
                  : health.label;
              return (
                <div className="flex min-w-0 items-center gap-4">
                  <NanceAvatar state={state} size={74} />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium text-overview-muted">
                      <Activity size={17} aria-hidden="true" />
                      {NANCE_IDENTITY.name} · Seu resumo financeiro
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
                        Faixa possível: {health.scoreRange.min} a{" "}
                        {health.scoreRange.max} pontos
                      </p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {health.score !== null && (
                        <Badge
                          tone={
                            health.scoreBandCrossesTier ? "accent" : meta.tone
                          }
                          dot
                        >
                          {tierLabel}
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
            <div className="self-center space-y-3 text-sm leading-relaxed text-overview-muted">
              <p>
                {health.assessmentState === "consolidated"
                  ? "Seus dados dos últimos meses fechados estão completos e sustentam uma avaliação consolidada."
                  : health.assessmentState === "estimated"
                    ? `Avaliação estimada sobre ${health.coverage.weightPercent}% dos pesos conhecidos (${expenseEstimate.monthsUsed} meses fechados). A faixa mostra o impacto máximo de lançamentos provisórios ou ainda a esclarecer.`
                    : "Os indicadores já calculados aparecem abaixo. A nota estimada será liberada automaticamente quando houver 2 meses fechados e 70% de cobertura econômica."}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {health.metrics
                  .filter((m) => m.value !== null && !m.recommendation)
                  .slice(0, 2)
                  .map((m) => (
                    <div
                      key={m.key}
                      className="flex items-start gap-2 rounded-xl border border-overview-border/60 bg-white/5 px-3 py-2 text-xs"
                    >
                      <CheckCircle2
                        size={14}
                        className="mt-0.5 shrink-0 text-emerald-300"
                        aria-hidden="true"
                      />
                      <span className="text-overview-text">
                        <strong>{m.label}:</strong>{" "}
                        {m.unit === "BRL" ? (
                          <AnalysisAmount value={m.value} hidden={false} />
                        ) : m.value !== null ? (
                          `${analysisNumber(m.value, 1)}${m.unit === "%" ? "%" : " meses"}`
                        ) : (
                          "—"
                        )}
                      </span>
                    </div>
                  ))}
                {health.metrics
                  .filter((m) => m.recommendation !== null)
                  .slice(0, 2)
                  .map((m) => (
                    <div
                      key={m.key}
                      className="flex items-start gap-2 rounded-xl border border-overview-border/60 bg-white/5 px-3 py-2 text-xs"
                    >
                      <ShieldAlert
                        size={14}
                        className="mt-0.5 shrink-0 text-amber-300"
                        aria-hidden="true"
                      />
                      <span className="text-overview-text">
                        <strong>Atenção em {m.label.toLowerCase()}</strong>
                      </span>
                    </div>
                  ))}
              </div>
              <p className="text-xs">
                Referência de {civilDateLabel(movementDate(data.reference))} ·
                janela de {civilDateLabel(movementDate(history.from))} a{" "}
                {civilDateLabel(movementDate(history.through))}.
              </p>
            </div>
          </section>

          {/* 2. Quanto você ganha e gasta */}
          <AnalysisPanel
            title="Quanto você ganha e gasta"
            description={`Base consistente de ${expenseEstimate.monthsUsed} ${expenseEstimate.monthsUsed === 1 ? "mês fechado" : "meses fechados"} (${civilDateLabel(movementDate(history.from))} a ${civilDateLabel(movementDate(history.through))}).`}
          >
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl bg-background p-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Renda mensal observada
                </dt>
                <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">
                  <AnalysisAmount value={history.income} hidden={false} />
                </dd>
              </div>
              <div className="rounded-xl bg-background p-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Despesas mensais observadas
                </dt>
                <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">
                  <AnalysisAmount
                    value={expenseEstimate.netExpenseAverage}
                    hidden={false}
                  />
                </dd>
                {expenseEstimate.expenseRange && (
                  <p className="mt-1 text-[0.72rem] text-muted-foreground tabular-nums">
                    Faixa:{" "}
                    <AnalysisAmount
                      value={expenseEstimate.expenseRange.min}
                      hidden={false}
                    />{" "}
                    a{" "}
                    <AnalysisAmount
                      value={expenseEstimate.expenseRange.max}
                      hidden={false}
                    />
                  </p>
                )}
              </div>
              <div className="rounded-xl bg-background p-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Gasto mensal habitual
                </dt>
                <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">
                  <AnalysisAmount
                    value={expenseEstimate.netExpenseReference}
                    hidden={false}
                  />
                </dd>
                <p className="mt-1 text-[0.72rem] text-muted-foreground">
                  {expenseEstimate.method === "median"
                    ? "Mediana (suaviza mês atípico)"
                    : "Média do período"}
                </p>
              </div>
              <div className="rounded-xl bg-background p-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Economia mensal observada
                </dt>
                <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">
                  <AnalysisAmount
                    value={expenseEstimate.estimatedSavingsMonthly}
                    hidden={false}
                  />
                </dd>
              </div>
            </dl>

            {expenseEstimate.cardCoverageGapMonthly &&
              expenseEstimate.complementaryExpenseEstimate &&
              expenseEstimate.cardCoverageGapNote && (
                <p className="rounded-xl border border-border bg-secondary/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                  <strong className="font-semibold text-foreground">
                    {expenseEstimate.cardCoverageGapKind === "untracked-cards"
                      ? "Pagamentos de fatura sem compras de cartão importadas:"
                      : "Possível lacuna de cobertura de cartões:"}
                  </strong>{" "}
                  {expenseEstimate.cardCoverageGapNote} Diferença média
                  observada no ciclo de{" "}
                  <strong className="text-foreground tabular-nums">
                    <AnalysisAmount
                      value={expenseEstimate.cardCoverageGapMonthly}
                      hidden={false}
                    />
                  </strong>
                  /mês (referência complementar sem dupla contagem:{" "}
                  <strong className="text-foreground tabular-nums">
                    <AnalysisAmount
                      value={expenseEstimate.complementaryExpenseEstimate}
                      hidden={false}
                    />
                  </strong>
                  /mês).
                </p>
              )}

            {monthlyHistory.length >= 2 && (
              <div className="pt-2">
                <FinanceChart
                  title="Receitas e despesas por mês fechado"
                  variant="bar"
                  series={[{ label: "Receitas" }, { label: "Despesas" }]}
                  rows={monthlyHistory.map((point) => ({
                    label: monthLabel(point.month),
                    values: [point.income, point.expense],
                  }))}
                />
              </div>
            )}
          </AnalysisPanel>

          {/* 3. Seu próximo mês + 4. Sua segurança financeira */}
          <div className="grid items-start gap-4 sm:gap-5 xl:grid-cols-2">
            <AnalysisPanel
              title="Seu próximo mês"
              description="Separa compromissos conhecidos de gastos variáveis projetados pelo seu histórico."
            >
              <div className="rounded-xl bg-background p-4">
                <p className="text-xs font-medium text-muted-foreground">
                  Previsão de desembolsos (próximos 30 dias)
                </p>
                <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                  <AnalysisAmount
                    value={spendingForecast.totalExpected}
                    hidden={false}
                  />
                </p>
                {spendingForecast.range && (
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    Intervalo estimado:{" "}
                    <AnalysisAmount
                      value={spendingForecast.range.min}
                      hidden={false}
                    />{" "}
                    a{" "}
                    <AnalysisAmount
                      value={spendingForecast.range.max}
                      hidden={false}
                    />
                  </p>
                )}
                {spendingForecast.consumptionForecastTotal && (
                  <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                    Previsão de consumo (recorrentes, parcelas e variáveis):{" "}
                    <strong className="font-semibold text-foreground">
                      <AnalysisAmount
                        value={spendingForecast.consumptionForecastTotal}
                        hidden={false}
                      />
                    </strong>
                  </p>
                )}
              </div>

              <dl className="grid gap-1 text-sm">
                {[
                  [
                    spendingForecast.manualOverride &&
                    !spendingForecast.manualOverride.outdated
                      ? "Compromissos financeiros (total manual ativo)"
                      : "Compromissos financeiros (confirmados, parcelas e recorrentes)",
                    spendingForecast.hasConfirmedCommitments
                      ? spendingForecast.commitmentsTotal
                      : null,
                  ],
                  [
                    spendingForecast.includesCardBillDisbursement ||
                    (spendingForecast.manualOverride &&
                      !spendingForecast.manualOverride.outdated)
                      ? "Gastos variáveis diretos em conta (sem duplicar fatura)"
                      : "Gastos variáveis projetados (dia a dia)",
                    spendingForecast.includesCardBillDisbursement ||
                    (spendingForecast.manualOverride &&
                      !spendingForecast.manualOverride.outdated)
                      ? spendingForecast.projectedCashVariableTotal
                      : spendingForecast.projectedVariableTotal,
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
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Compromissos e recorrências identificados
                  </h3>
                  <ul className="space-y-1.5 text-xs">
                    {obligationsForecast.items.map((item, idx) => (
                      <li
                        key={`${item.label}-${idx}`}
                        className="flex items-start justify-between gap-3 rounded-lg bg-background px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-foreground">
                            {item.label}
                          </p>
                          <p className="text-muted-foreground">{item.origin}</p>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums">
                          <AnalysisAmount value={item.amount} hidden={false} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {spendingForecast.variableBreakdown.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Principais categorias variáveis esperadas
                  </h3>
                  <ul className="divide-y divide-border rounded-xl border border-border bg-background px-3 text-xs">
                    {spendingForecast.variableBreakdown.map((cat) => (
                      <li
                        key={cat.label}
                        className="flex items-center justify-between gap-3 py-2"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-foreground">
                            {cat.label}
                          </span>
                          <span className="ml-1.5 text-muted-foreground">
                            (~{cat.frequencyPerMonth}x/mês)
                          </span>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums">
                          <AnalysisAmount
                            value={cat.monthlyAverage}
                            hidden={false}
                          />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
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
                  ) sem saldo em aberto confirmado; não somada como dívida
                  confirmada.
                </p>
              )}

              {obligationsForecast.unconfirmedLiabilitiesCount > 0 && (
                <p className="rounded-lg bg-secondary/70 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                  Há {obligationsForecast.unconfirmedLiabilitiesCount}{" "}
                  empréstimo(s) com saldo total informado de{" "}
                  <strong className="font-semibold text-foreground tabular-nums">
                    <AnalysisAmount
                      value={obligationsForecast.unconfirmedLiabilitiesTotal}
                      hidden={false}
                    />
                  </strong>{" "}
                  sem parcela mensal separada; o saldo total não foi somado como
                  vencimento único de 30 dias.
                </p>
              )}

              <details className="rounded-xl border border-border bg-background p-3.5">
                <summary className="flex min-h-9 cursor-pointer items-center justify-between text-sm font-semibold text-foreground">
                  Ajustes da previsão financeira (opcional)
                  <ArrowUpRight size={15} aria-hidden="true" />
                </summary>
                <div className="mt-3">
                  <HealthCommitmentForm
                    embedded
                    confirmed={
                      obligationsForecast.manualOverride
                        ? civilDateLabel(
                            obligationsForecast.manualOverride.date,
                          )
                        : null
                    }
                  />
                </div>
              </details>
            </AnalysisPanel>

            <AnalysisPanel
              title="Sua segurança financeira"
              description="Diferencia dinheiro imediatamente disponível, investimentos potencialmente resgatáveis e posições bloqueadas."
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-background p-4">
                  <p className="text-xs font-medium text-muted-foreground">
                    Reserva imediata
                  </p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                    {expenseEstimate.reserveMonths !== null
                      ? `${analysisNumber(expenseEstimate.reserveMonths, 1)} meses`
                      : "Indisponível"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Meta atual: {healthTarget}{" "}
                    {healthTarget === 1 ? "mês" : "meses"}
                  </p>
                </div>
                <div className="rounded-xl bg-background p-4">
                  <p className="text-xs font-medium text-muted-foreground">
                    Incluindo potencialmente resgatáveis
                  </p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                    {expenseEstimate.reserveMonthsWithRedeemable !== null
                      ? `${analysisNumber(expenseEstimate.reserveMonthsWithRedeemable, 1)} meses`
                      : "—"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Sujeito ao prazo de resgate do emissor
                  </p>
                </div>
              </div>

              <dl className="grid gap-1 text-sm">
                {[
                  [
                    "Liquidez imediata (contas + posições D+0 confirmadas)",
                    expenseEstimate.immediateLiquidity,
                  ],
                  [
                    "Investimentos potencialmente resgatáveis",
                    expenseEstimate.potentiallyRedeemableLiquidity,
                  ],
                  ...(expenseEstimate.zeroWithdrawalInvestmentsTotal
                    ? ([
                        [
                          "Investimentos com saque informado igual a zero",
                          expenseEstimate.zeroWithdrawalInvestmentsTotal,
                        ],
                      ] as const)
                    : []),
                  ...(expenseEstimate.unknownLiquidityTotal
                    ? ([
                        [
                          "Investimentos com liquidez não confirmada",
                          expenseEstimate.unknownLiquidityTotal,
                        ],
                      ] as const)
                    : []),
                  ...(expenseEstimate.lockedInvestmentsTotal
                    ? ([
                        [
                          "Recursos bloqueados / em carência confirmados",
                          expenseEstimate.lockedInvestmentsTotal,
                        ],
                      ] as const)
                    : []),
                  [
                    expenseEstimate.reserveDenominatorKind === "habitual"
                      ? "Base mensal usada na reserva (gasto habitual)"
                      : "Base mensal usada na reserva (gastos essenciais)",
                    expenseEstimate.reserveDenominator,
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

              {expenseEstimate.reserveDenominatorNote && (
                <p className="rounded-lg bg-secondary/70 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                  {expenseEstimate.reserveDenominatorNote}
                </p>
              )}

              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <AnalysisLink href="/app/investimentos">
                  Confirmar liquidez por investimento
                </AnalysisLink>
                <AnalysisLink href="/app/configuracoes#financeiro">
                  Ajustar meta de reserva
                </AnalysisLink>
              </div>
            </AnalysisPanel>
          </div>

          {/* 5. Onde você pode melhorar */}
          <AnalysisPanel
            title="Onde você pode melhorar"
            description="Ações objetivas com impacto real na sua saúde financeira ou na precisão da avaliação."
          >
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                {health.metrics.some(({ recommendation }) => recommendation) ? (
                  <ul className="divide-y divide-border rounded-xl border border-border bg-background px-4">
                    {health.metrics.flatMap(
                      ({ key, label, recommendation, href }) =>
                        recommendation
                          ? [
                              <li key={key} className="py-3">
                                <h3 className="text-sm font-semibold">
                                  {label}
                                </h3>
                                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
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
                ) : (
                  <p className="rounded-xl bg-background p-4 text-sm text-muted-foreground">
                    Nenhum indicador calculado apresenta alerta crítico no
                    período analisado.
                  </p>
                )}
              </div>

              <div className="space-y-3">
                {(clarification.unresolvedOutflowsCount > 0 ||
                  clarification.unresolvedInflowsCount > 0 ||
                  clarification.unlinkedRefundsCount > 0 ||
                  clarification.provisionalExpenseCount > 0) && (
                  <div className="rounded-xl border border-border bg-background p-4 space-y-3">
                    <h3 className="text-sm font-semibold">
                      Lançamentos que influenciam esta análise
                    </h3>
                    <dl className="grid grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <dt className="text-muted-foreground">
                          Saídas a esclarecer (
                          {clarification.unresolvedOutflowsCount})
                        </dt>
                        <dd className="mt-0.5 font-semibold tabular-nums">
                          <AnalysisAmount
                            value={clarification.unresolvedOutflowsTotal}
                            hidden={false}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">
                          Entradas a esclarecer (
                          {clarification.unresolvedInflowsCount})
                        </dt>
                        <dd className="mt-0.5 font-semibold tabular-nums">
                          <AnalysisAmount
                            value={clarification.unresolvedInflowsTotal}
                            hidden={false}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">
                          Reembolsos sem vínculo (
                          {clarification.unlinkedRefundsCount})
                        </dt>
                        <dd className="mt-0.5 font-semibold tabular-nums">
                          <AnalysisAmount
                            value={clarification.unlinkedRefundsTotal}
                            hidden={false}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">
                          Gastos provisórios (
                          {clarification.provisionalExpenseCount})
                        </dt>
                        <dd className="mt-0.5 font-semibold tabular-nums">
                          <AnalysisAmount
                            value={clarification.provisionalExpenseTotal}
                            hidden={false}
                          />
                        </dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
                      {clarification.unresolvedOutflowsCount +
                        clarification.unresolvedInflowsCount >
                        0 && (
                        <AnalysisLink
                          href={buildHealthAttentionUrl(
                            history.from,
                            history.through,
                            "health",
                          )}
                        >
                          Esclarecer{" "}
                          {clarification.unresolvedOutflowsCount +
                            clarification.unresolvedInflowsCount}{" "}
                          lançamentos deste período
                        </AnalysisLink>
                      )}
                      {clarification.unlinkedRefundsCount > 0 && (
                        <AnalysisLink
                          href={buildHealthAttentionUrl(
                            history.from,
                            history.through,
                            "unlinked-refunds",
                          )}
                        >
                          Revisar {clarification.unlinkedRefundsCount}{" "}
                          reembolsos sem vínculo
                        </AnalysisLink>
                      )}
                      {clarification.provisionalExpenseCount > 0 && (
                        <AnalysisLink
                          href={buildHealthAttentionUrl(
                            history.from,
                            history.through,
                            "provisional",
                          )}
                        >
                          Revisar {clarification.provisionalExpenseCount}{" "}
                          provisórios
                        </AnalysisLink>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </AnalysisPanel>

          {/* Detalhes técnicos, indicadores completos e metodologia (recolhidos por padrão) */}
          <details className="group rounded-panel border border-border bg-surface p-5 sm:p-6">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-sm text-base font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              Indicadores completos, qualidade dos dados e metodologia
              <ArrowUpRight
                size={17}
                aria-hidden="true"
                className="motion-safe:transition-transform group-open:rotate-90"
              />
            </summary>
            <div className="mt-4 space-y-5 text-sm leading-relaxed text-muted-foreground">
              {/* Cobertura dos dados corretamente dimensionada pela cobertura (nunca pela nota!) */}
              <div className="space-y-2 rounded-xl bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">
                    Cobertura econômica dos dados:{" "}
                    <span className="tabular-nums">
                      {health.coverage.monetaryPercent}%
                    </span>
                  </span>
                  <span className="tabular-nums">
                    {health.coverage.availableMetrics}/
                    {health.coverage.totalMetrics} indicadores ·{" "}
                    {health.coverage.weightPercent}% dos pesos ·{" "}
                    {history.coveredAccounts}/{history.observedAccounts} contas
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Cobertura econômica dos dados"
                  aria-valuenow={health.coverage.monetaryPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-2 w-full overflow-hidden rounded-full bg-secondary"
                >
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{
                      width: `${Math.max(0, Math.min(100, health.coverage.monetaryPercent))}%`,
                    }}
                  />
                </div>
                {spendingForecast.backtest && (
                  <p className="text-xs">
                    Referência retrospectiva simplificada (
                    {monthLabel(spendingForecast.backtest.month)}
                    ): projeção de{" "}
                    <strong className="text-foreground tabular-nums">
                      <AnalysisAmount
                        value={spendingForecast.backtest.predicted}
                        hidden={false}
                      />
                    </strong>{" "}
                    vs. observado de{" "}
                    <strong className="text-foreground tabular-nums">
                      <AnalysisAmount
                        value={spendingForecast.backtest.actual}
                        hidden={false}
                      />
                    </strong>{" "}
                    (diferença de {spendingForecast.backtest.errorPercent}%).{" "}
                    {spendingForecast.backtest.modelNote}
                  </p>
                )}
              </div>

              <dl className="grid min-w-0 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 xl:grid-cols-3">
                {health.metrics.map((metric) => (
                  <div
                    key={metric.key}
                    className="min-w-0 space-y-1.5 bg-background p-4"
                  >
                    <dt className="text-sm font-medium text-foreground">
                      {metric.label} · {metric.weight}%
                    </dt>
                    <dd className="wrap-anywhere text-lg font-semibold tracking-tight text-foreground tabular-nums">
                      {metric.value === null ? (
                        <span className="text-sm font-medium text-muted-foreground">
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

              <p className="text-xs">
                A classificação é Atenção (0–44), Em construção (45–69),
                Equilibrada (70–84) e Sólida (85–100). A nota estimada usa
                exclusivamente componentes conhecidos e exibe o intervalo
                algébrico dos pesos faltantes e dos lançamentos provisórios ou a
                esclarecer. O indicador serve apenas para acompanhamento
                pessoal.
              </p>
            </div>
          </details>
        </div>
      )}
    </>
  );
}
