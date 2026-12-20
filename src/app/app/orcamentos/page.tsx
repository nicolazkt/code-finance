import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Copy, PieChart, Sparkles, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/workspace/page-parts";
import { NanceInsight } from "@/components/workspace/nance-insight";
import { NANCE_IDENTITY, NanceAvatar } from "@/components/workspace/nance";
import {
  AnalysisAmount,
  AnalysisEmpty,
  AnalysisLink,
  AnalysisPanel,
  analysisNumber,
} from "../experience-analysis-ui";
import { readExperiencePreferences } from "../experience-preferences";
import { requireFinancialAccess } from "@/server/auth/access";
import { readIntegratedPlanning } from "@/server/data/planning.mts";
import { civilMonthSchema } from "@/validation/planning.mts";
import {
  applyBudgetSuggestionsAction,
  deleteCategoryBudgetAction,
  reusePreviousBudgetAction,
} from "../planning-actions";
import { CategoryBudgetForm, OverallBudgetForm } from "./budget-forms";

export const metadata: Metadata = { title: "Orçamentos | Code Finance" };

const statusMeta = {
  ok: { label: "Dentro do ritmo", tone: "positive" as const },
  "pace-warning": { label: "Ritmo acelerado", tone: "warning" as const },
  "near-limit": { label: "Perto do limite", tone: "warning" as const },
  exceeded: { label: "Ultrapassado", tone: "negative" as const },
};

const compatibilityMeta = {
  compatible: { label: "Planejamento compatível", tone: "positive" as const },
  tight: { label: "Margem apertada", tone: "warning" as const },
  "over-budget-risk": {
    label: "Risco de excesso no orçamento",
    tone: "warning" as const,
  },
  deficit: { label: "Risco de déficit", tone: "negative" as const },
  "insufficient-data": {
    label: "Base em construção",
    tone: "neutral" as const,
  },
};

function monthDisplay(month: string) {
  const [y, m] = month.split("-").map(Number);
  const formatted = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string | string[] }>;
}) {
  const owner = await requireFinancialAccess();
  const preferences = await readExperiencePreferences(owner.id);
  const rawMonth = (await searchParams).mes;
  const parsedMonth = civilMonthSchema.safeParse(
    Array.isArray(rawMonth) ? rawMonth[0] : rawMonth,
  );
  const hidden = preferences.hidden;

  const planning = hidden
    ? null
    : await readIntegratedPlanning(owner.db, owner.id, {
        month: parsedMonth.success ? parsedMonth.data : undefined,
        healthTarget: preferences.healthTarget,
      });

  const budgets = planning?.budgets;
  const evalData = budgets?.evaluation;
  const suggestion = budgets?.suggestion;
  const overview = planning?.overview;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeading
          title="Orçamentos"
          description="Defina limites mensais gerais e por categoria, acompanhe o ritmo de gastos e veja a compatibilidade com seu planejamento."
        />
        {budgets && (
          <nav
            aria-label="Selecionar mês do orçamento"
            className="mb-4 inline-flex max-w-full items-center gap-1 rounded-xl border border-border bg-surface p-1 sm:mb-0"
          >
            <Link
              href={`/app/orcamentos?mes=${shiftMonth(budgets.selectedMonth, -1)}`}
              className="inline-flex min-h-9 items-center rounded-[0.55rem] px-2.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-3"
            >
              Mês anterior
            </Link>
            <span className="min-w-28 rounded-[0.55rem] bg-accent px-3 py-1.5 text-center text-xs font-semibold text-accent-foreground">
              {monthDisplay(budgets.selectedMonth)}
            </span>
            <Link
              href={`/app/orcamentos?mes=${shiftMonth(budgets.selectedMonth, 1)}`}
              className="inline-flex min-h-9 items-center rounded-[0.55rem] px-2.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-3"
            >
              Próximo mês
            </Link>
          </nav>
        )}
      </div>

      {!hidden &&
        evalData &&
        (() => {
          const pressured = evalData.categories.find(
            (c) =>
              c.status === "exceeded" ||
              c.status === "near-limit" ||
              c.status === "pace-warning",
          );
          if (!pressured && evalData.overallLimit === null) {
            return null;
          }
          return (
            <NanceInsight
              className="mt-4"
              title={
                pressured
                  ? `Atenção ao orçamento de ${pressured.categoryName}`
                  : "Ritmo do orçamento mensal"
              }
              summary={
                pressured
                  ? `${pressured.categoryName} já consumiu ${pressured.percentUsed ?? 0}% do limite definido para ${monthDisplay(budgets!.selectedMonth)}.`
                  : `Acompanhe com o Nance se o ritmo atual de ${monthDisplay(budgets!.selectedMonth)} cabe na sua projeção mensal.`
              }
              actions={[
                {
                  label: "Analisar ritmo",
                  prompt: pressured
                    ? `Analise meus gastos em ${pressured.categoryName} neste mês e sugira ajustes para respeitar o orçamento.`
                    : "Analise meu orçamento deste mês e diga se o ritmo de gastos está compatível com minha renda.",
                },
              ]}
            />
          );
        })()}

      {hidden ? (
        <AnalysisPanel title="Privacidade ativa">
          <AnalysisEmpty>
            Mostre os valores no menu superior para consultar e editar seus
            orçamentos mensais.
          </AnalysisEmpty>
        </AnalysisPanel>
      ) : !budgets || !evalData || !suggestion || !overview ? (
        <AnalysisPanel title="Orçamentos indisponíveis">
          <AnalysisEmpty>
            Não foi possível carregar os dados de orçamento agora.
          </AnalysisEmpty>
        </AnalysisPanel>
      ) : (
        <div className="space-y-5 sm:space-y-6">
          {/* Planejamento mensal integrado */}
          <AnalysisPanel
            title="Planejamento mensal integrado"
            description={overview.summaryText}
            action={
              <Badge tone={compatibilityMeta[overview.compatibility].tone} dot>
                {compatibilityMeta[overview.compatibility].label}
              </Badge>
            }
          >
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              <div className="rounded-xl bg-background p-3.5">
                <dt className="text-xs text-muted-foreground">
                  Renda mensal observada
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  <AnalysisAmount
                    value={overview.observedMonthlyIncome}
                    hidden={false}
                  />
                </dd>
              </div>
              <div className="rounded-xl bg-background p-3.5">
                <dt className="text-xs text-muted-foreground">
                  Margem do plano (orçamento + metas)
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  <AnalysisAmount
                    value={overview.plannedMargin}
                    hidden={false}
                  />
                </dd>
                <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                  {overview.planDeficitRisk
                    ? "Plano acima da renda observada"
                    : overview.overallBudgetLimit
                      ? "Teto definido + aportes planejados"
                      : "Defina um orçamento geral"}
                </p>
              </div>
              <div className="rounded-xl bg-background p-3.5">
                <dt className="text-xs text-muted-foreground">
                  Margem realista (projeção + metas)
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  <AnalysisAmount
                    value={overview.realisticMargin}
                    hidden={false}
                  />
                </dd>
                <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                  {overview.realisticDeficitRisk
                    ? "Risco de déficit no ritmo atual"
                    : overview.budgetOverrunRisk &&
                        overview.projectedBudgetOverrun
                      ? `Projeção excede orçamento em R$ ${analysisNumber(overview.projectedBudgetOverrun, 2)}`
                      : "Ritmo atual de consumo + metas"}
                </p>
              </div>
              <div className="rounded-xl bg-background p-3.5">
                <dt className="text-xs text-muted-foreground">
                  Aportes planejados (metas)
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  <AnalysisAmount
                    value={overview.plannedGoalContributions}
                    hidden={false}
                  />
                </dd>
              </div>
              <div className="rounded-xl bg-background p-3.5">
                <dt className="text-xs text-muted-foreground">
                  Compromissos conhecidos (30d)
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  <AnalysisAmount
                    value={overview.knownCommitments}
                    hidden={false}
                  />
                </dd>
              </div>
              <div className="rounded-xl bg-background p-3.5">
                <dt className="text-xs text-muted-foreground">
                  Desembolso previsto (30d)
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  <AnalysisAmount
                    value={overview.projectedDisbursements}
                    hidden={false}
                  />
                </dd>
                <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                  Fluxo de caixa separado do consumo mensal
                </p>
              </div>
            </dl>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Compatibilidade do plano e projeção realista são exibidas
              separadamente e nunca somam orçamento com desembolsos previstos:
              assim um ritmo acima do limite definido sempre aparece como risco
              real.
            </p>
            {Number(evalData.unresolvedOutflowsInMonth) > 0 && (
              <p className="rounded-xl border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-xs leading-relaxed text-foreground">
                Há{" "}
                <strong className="font-semibold">
                  <AnalysisAmount
                    value={evalData.unresolvedOutflowsInMonth}
                    hidden={false}
                  />
                </strong>{" "}
                em saídas ainda não classificadas neste mês
                {evalData.monthCoveragePercent !== null
                  ? ` (cobertura atual de ${evalData.monthCoveragePercent}%)`
                  : ""}
                . Valores sem classificação não são tratados como zero gasto na
                projeção.
              </p>
            )}
          </AnalysisPanel>

          {/* Sugestões inteligentes do Nance + reutilização do mês anterior */}
          {((evalData.overallLimit === null &&
            evalData.categories.length === 0 &&
            (suggestion.suggestedOverall !== null ||
              suggestion.suggestedCategories.length > 0)) ||
            budgets.hasPreviousBudget) && (
            <section className="rounded-panel border border-primary/25 bg-accent/35 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <NanceAvatar state="building" size={40} />
                  <div className="min-w-0 space-y-1">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Sparkles
                        size={15}
                        className="text-primary"
                        aria-hidden="true"
                      />
                      Sugestões iniciais do {NANCE_IDENTITY.name}
                    </p>
                    <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                      {suggestion.note}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {budgets.hasPreviousBudget && (
                    <form action={reusePreviousBudgetAction}>
                      <input
                        type="hidden"
                        name="fromMonth"
                        value={budgets.previousMonth}
                      />
                      <input
                        type="hidden"
                        name="toMonth"
                        value={budgets.selectedMonth}
                      />
                      <Button
                        type="submit"
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                      >
                        <Copy size={14} aria-hidden="true" />
                        Reutilizar mês anterior
                      </Button>
                    </form>
                  )}
                  {(suggestion.suggestedOverall !== null ||
                    suggestion.suggestedCategories.length > 0) && (
                    <form action={applyBudgetSuggestionsAction}>
                      <input
                        type="hidden"
                        name="month"
                        value={budgets.selectedMonth}
                      />
                      <input
                        type="hidden"
                        name="overallLimit"
                        value={suggestion.suggestedOverall ?? ""}
                      />
                      <input
                        type="hidden"
                        name="itemsJson"
                        value={JSON.stringify(
                          suggestion.suggestedCategories.map((c) => ({
                            categoryId: c.categoryId,
                            limitAmount: c.suggestedLimit,
                          })),
                        )}
                      />
                      <Button type="submit" variant="primary" size="sm">
                        Aceitar sugestões para este mês
                      </Button>
                    </form>
                  )}
                </div>
              </div>

              {suggestion.suggestedCategories.length > 0 && (
                <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {suggestion.suggestedOverall && (
                    <div className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs">
                      <p className="font-medium text-muted-foreground">
                        Orçamento geral sugerido
                      </p>
                      <p className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
                        <AnalysisAmount
                          value={suggestion.suggestedOverall}
                          hidden={false}
                        />
                      </p>
                    </div>
                  )}
                  {suggestion.suggestedCategories.slice(0, 5).map((item) => (
                    <div
                      key={item.categoryId}
                      className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs"
                    >
                      <p className="truncate font-medium text-muted-foreground">
                        {item.categoryName}
                      </p>
                      <p className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
                        <AnalysisAmount
                          value={item.suggestedLimit}
                          hidden={false}
                        />
                      </p>
                      <p className="text-[0.7rem] text-muted-foreground tabular-nums">
                        Média histórica:{" "}
                        <AnalysisAmount
                          value={item.historicalAverage}
                          hidden={false}
                        />
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Orçamento geral do mês */}
          <AnalysisPanel
            title="Orçamento mensal geral"
            description={
              evalData.isCurrentMonth
                ? `Dia ${evalData.daysElapsed} de ${evalData.daysInMonth} (${evalData.expectedPacePercent}% do mês decorrido). Pagamentos de fatura, transferências e investimentos ficam fora dos gastos.`
                : "Consolidado de despesas líquidas efetivadas em BRL no mês selecionado (incluindo estornos conciliados)."
            }
            action={
              evalData.overallStatus ? (
                <Badge tone={statusMeta[evalData.overallStatus].tone} dot>
                  {statusMeta[evalData.overallStatus].label}
                </Badge>
              ) : undefined
            }
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl bg-background p-3.5">
                <p className="text-xs text-muted-foreground">Gasto no mês</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  <AnalysisAmount value={evalData.totalSpent} hidden={false} />
                </p>
                <p className="mt-0.5 text-[0.72rem] text-muted-foreground tabular-nums">
                  Confirmados:{" "}
                  <AnalysisAmount
                    value={evalData.confirmedSpent}
                    hidden={false}
                  />{" "}
                  · Provisórios:{" "}
                  <AnalysisAmount
                    value={evalData.provisionalSpent}
                    hidden={false}
                  />
                </p>
              </div>
              <div className="rounded-xl bg-background p-3.5">
                <p className="text-xs text-muted-foreground">Limite definido</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  <AnalysisAmount
                    value={evalData.overallLimit}
                    hidden={false}
                  />
                </p>
                <p className="mt-0.5 text-[0.72rem] text-muted-foreground tabular-nums">
                  {evalData.percentUsed !== null
                    ? `${evalData.percentUsed}% utilizado`
                    : "Sem teto definido"}
                </p>
              </div>
              <div className="rounded-xl bg-background p-3.5">
                <p className="text-xs text-muted-foreground">Restante</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  <AnalysisAmount value={evalData.remaining} hidden={false} />
                </p>
                <p className="mt-0.5 text-[0.72rem] text-muted-foreground tabular-nums">
                  Fora de categorias orçadas:{" "}
                  <AnalysisAmount
                    value={evalData.unbudgetedSpent}
                    hidden={false}
                  />
                </p>
              </div>
              <div className="rounded-xl bg-background p-3.5">
                <p className="text-xs text-muted-foreground">
                  Projeção de encerramento
                </p>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  <AnalysisAmount
                    value={evalData.projectedTotal}
                    hidden={false}
                  />
                </p>
                <p className="mt-0.5 text-[0.72rem] text-muted-foreground tabular-nums">
                  {evalData.projectedOverrun &&
                  Number(evalData.projectedOverrun) > 0 ? (
                    <>
                      Possível excesso:{" "}
                      <AnalysisAmount
                        value={evalData.projectedOverrun}
                        hidden={false}
                      />
                    </>
                  ) : (
                    "Sem excesso projetado"
                  )}
                </p>
              </div>
            </div>

            {evalData.percentUsed !== null && (
              <div className="space-y-1.5">
                <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className={
                      evalData.overallStatus === "exceeded"
                        ? "h-full rounded-full bg-negative"
                        : evalData.overallStatus === "near-limit" ||
                            evalData.overallStatus === "pace-warning"
                          ? "h-full rounded-full bg-warning"
                          : "h-full rounded-full bg-primary"
                    }
                    style={{ width: `${Math.min(100, evalData.percentUsed)}%` }}
                  />
                  {evalData.isCurrentMonth && (
                    <span
                      aria-hidden="true"
                      title={`Ritmo esperado: ${evalData.expectedPacePercent}%`}
                      className="absolute inset-y-0 w-0.5 bg-foreground/60"
                      style={{ left: `${evalData.expectedPacePercent}%` }}
                    />
                  )}
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Uso atual: {evalData.percentUsed}% · Marcador de ritmo
                  esperado: {evalData.expectedPacePercent}%
                </p>
              </div>
            )}

            <div className="border-t border-border pt-4">
              <OverallBudgetForm
                month={budgets.selectedMonth}
                currentLimit={evalData.overallLimit}
                currentNote={evalData.note}
              />
            </div>
          </AnalysisPanel>

          {/* Limites por categoria */}
          <AnalysisPanel
            title="Limites por categoria"
            description="Categorias principais somam automaticamente suas subcategorias sem duplicar o total do mês."
          >
            {evalData.subcategoryOverlapWarning && (
              <p className="flex items-start gap-2 rounded-xl border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-xs text-foreground">
                <AlertTriangle
                  size={15}
                  className="mt-0.5 shrink-0 text-warning"
                  aria-hidden="true"
                />
                Há limites simultâneos em categoria principal e subcategoria. A
                soma dos limites evita contagem dupla, mas o consumo da
                subcategoria aparece refletido nos dois itens.
              </p>
            )}

            {evalData.categories.length === 0 ? (
              <AnalysisEmpty>
                Nenhum limite por categoria configurado para{" "}
                {monthDisplay(budgets.selectedMonth)}. Adicione abaixo ou aceite
                as sugestões iniciais do {NANCE_IDENTITY.name}.
              </AnalysisEmpty>
            ) : (
              <ul className="space-y-3">
                {evalData.categories.map((cat) => (
                  <li
                    key={cat.limitId}
                    className="rounded-xl border border-border bg-background p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <PieChart
                            size={15}
                            className="shrink-0 text-accent-foreground"
                            aria-hidden="true"
                          />
                          <h3 className="text-sm font-semibold text-foreground">
                            {cat.categoryName}
                          </h3>
                          <Badge tone={statusMeta[cat.status].tone} dot>
                            {statusMeta[cat.status].label}
                          </Badge>
                          {cat.includesSubcategories && (
                            <span className="text-[0.7rem] text-muted-foreground">
                              inclui subcategorias
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                          <strong className="font-semibold text-foreground">
                            <AnalysisAmount value={cat.spent} hidden={false} />
                          </strong>{" "}
                          de <AnalysisAmount value={cat.limit} hidden={false} />{" "}
                          ({cat.percentUsed}%) · Restante:{" "}
                          <AnalysisAmount
                            value={cat.remaining}
                            hidden={false}
                          />
                        </p>
                      </div>
                      <form action={deleteCategoryBudgetAction}>
                        <input
                          type="hidden"
                          name="limitId"
                          value={cat.limitId}
                        />
                        <Button
                          type="submit"
                          variant="ghost"
                          size="sm"
                          aria-label={`Remover limite de ${cat.categoryName}`}
                          className="text-muted-foreground hover:text-negative"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </Button>
                      </form>
                    </div>

                    <div className="relative mt-2.5 h-2 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className={
                          cat.status === "exceeded"
                            ? "h-full rounded-full bg-negative"
                            : cat.status === "near-limit" ||
                                cat.status === "pace-warning"
                              ? "h-full rounded-full bg-warning"
                              : "h-full rounded-full bg-primary"
                        }
                        style={{ width: `${Math.min(100, cat.percentUsed)}%` }}
                      />
                      {evalData.isCurrentMonth && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 w-0.5 bg-foreground/50"
                          style={{ left: `${evalData.expectedPacePercent}%` }}
                        />
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap justify-between gap-2 text-[0.72rem] text-muted-foreground tabular-nums">
                      <span>
                        Confirmados:{" "}
                        <AnalysisAmount
                          value={cat.confirmedSpent}
                          hidden={false}
                        />{" "}
                        · Provisórios:{" "}
                        <AnalysisAmount
                          value={cat.provisionalSpent}
                          hidden={false}
                        />
                      </span>
                      <span>
                        Projeção:{" "}
                        <AnalysisAmount
                          value={cat.projectedTotal}
                          hidden={false}
                        />
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="border-t border-border pt-4">
              <CategoryBudgetForm
                month={budgets.selectedMonth}
                categories={budgets.categories}
              />
            </div>
          </AnalysisPanel>

          {/* Histórico de orçamentos */}
          {budgets.history.length > 0 && (
            <AnalysisPanel
              title="Histórico de orçamentos"
              description="Consulte meses anteriores ou reutilize um plano existente."
              action={
                <AnalysisLink href="/app/relatorios">
                  Ver relatórios e exportar CSV
                </AnalysisLink>
              }
            >
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {budgets.history.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`/app/orcamentos?mes=${item.month}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm hover:bg-secondary"
                    >
                      <span className="font-medium capitalize">
                        {monthDisplay(item.month)}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {item.overallLimit ? (
                          <AnalysisAmount
                            value={item.overallLimit}
                            hidden={false}
                          />
                        ) : (
                          `${analysisNumber(item.categoryCount, 0)} cat.`
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </AnalysisPanel>
          )}
        </div>
      )}
    </>
  );
}
