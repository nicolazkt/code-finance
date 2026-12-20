import type { Metadata } from "next";
import {
  AlertTriangle,
  Flag,
  GraduationCap,
  Plane,
  Shield,
  ShoppingBag,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/workspace/page-parts";
import { NanceInsight } from "@/components/workspace/nance-insight";
import {
  AnalysisAmount,
  AnalysisEmpty,
  AnalysisLink,
  AnalysisPanel,
} from "../experience-analysis-ui";
import { readExperiencePreferences } from "../experience-preferences";
import { requireFinancialAccess } from "@/server/auth/access";
import { readGoalsWorkspace } from "@/server/data/planning.mts";
import { goalKindLabels } from "@/domain/finance/goals.mts";
import { civilDateLabel } from "@/domain/finance/presentation.mts";
import {
  currentBrazilianDay,
  isoDay,
  movementDate,
} from "@/domain/finance/values.mts";
import {
  deleteGoalAction,
  deleteGoalContributionAction,
} from "../planning-actions";
import {
  CreateGoalForm,
  EditGoalForm,
  GoalContributionForm,
} from "./goal-forms";

export const metadata: Metadata = { title: "Metas | Code Finance" };

function GoalIcon({ icon }: { icon: string }) {
  switch (icon) {
    case "shield":
      return <Shield size={16} aria-hidden="true" />;
    case "shopping-bag":
      return <ShoppingBag size={16} aria-hidden="true" />;
    case "plane":
      return <Plane size={16} aria-hidden="true" />;
    case "graduation-cap":
      return <GraduationCap size={16} aria-hidden="true" />;
    case "trending-up":
      return <TrendingUp size={16} aria-hidden="true" />;
    default:
      return <Flag size={16} aria-hidden="true" />;
  }
}

const colorSwatches: Record<string, string> = {
  blue: "bg-primary/12 text-primary",
  emerald: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  amber: "bg-amber-500/12 text-amber-700 dark:text-amber-300",
  violet: "bg-violet-500/12 text-violet-700 dark:text-violet-300",
  rose: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
  slate: "bg-secondary text-foreground",
};

const statusLabel = {
  ACTIVE: { text: "Ativa", tone: "accent" as const },
  COMPLETED: { text: "Concluída", tone: "positive" as const },
  ARCHIVED: { text: "Arquivada", tone: "neutral" as const },
};

export default async function GoalsPage() {
  const owner = await requireFinancialAccess();
  const preferences = await readExperiencePreferences(owner.id);
  const hidden = preferences.hidden;
  const todayIso = isoDay(currentBrazilianDay());

  const data = hidden
    ? null
    : await readGoalsWorkspace(owner.db, owner.id, {
        healthTarget: preferences.healthTarget,
      });

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeading
          title="Metas"
          description="Planeje objetivos financeiros, registre aportes de planejamento e acompanhe prazos sem assumir rentabilidade fictícia."
        />
        <AnalysisLink href="/app/orcamentos">
          Ver planejamento mensal
        </AnalysisLink>
      </div>

      {!hidden &&
        data &&
        (() => {
          const activeGoal = data.summary.goals.find(
            (g) => g.status === "ACTIVE",
          );
          if (!activeGoal) return null;
          return (
            <NanceInsight
              className="mt-4"
              title={`Progresso de "${activeGoal.name}"`}
              summary={`Você já acumulou ${activeGoal.progressPercent}% desta meta. Pergunte ao Nance como acelerar o prazo ou simular novos aportes.`}
              actions={[
                {
                  label: "Simular prazo",
                  prompt: `Analise minha meta "${activeGoal.name}" e simule quanto tempo levo para concluí-la mantendo ou aumentando meu aporte mensal.`,
                },
              ]}
            />
          );
        })()}

      {hidden ? (
        <AnalysisPanel title="Privacidade ativa">
          <AnalysisEmpty>
            Mostre os valores no menu superior para consultar e gerenciar suas
            metas financeiras.
          </AnalysisEmpty>
        </AnalysisPanel>
      ) : !data ? (
        <AnalysisPanel title="Metas indisponíveis">
          <AnalysisEmpty>
            Não foi possível carregar suas metas agora.
          </AnalysisEmpty>
        </AnalysisPanel>
      ) : (
        <div className="space-y-5 sm:space-y-6">
          {/* Resumo das metas */}
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">Metas ativas</dt>
              <dd className="mt-1 text-lg font-semibold break-words tabular-nums sm:text-2xl">
                {data.summary.activeCount}
              </dd>
              <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
                {data.summary.completedCount} concluídas ·{" "}
                {data.summary.archivedCount} arquivadas
              </p>
            </div>
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Total acumulado (ativas)
              </dt>
              <dd className="mt-1 text-lg font-semibold break-words tabular-nums sm:text-2xl">
                <AnalysisAmount
                  value={data.summary.totalAccumulatedActive}
                  hidden={false}
                />
              </dd>
              {Number(data.summary.deduplicatedOverlapAmount) > 0 && (
                <p className="mt-0.5 text-[0.72rem] text-warning">
                  Deduplicado em{" "}
                  <AnalysisAmount
                    value={data.summary.deduplicatedOverlapAmount}
                    hidden={false}
                  />{" "}
                  por sobreposição
                </p>
              )}
            </div>
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Soma dos objetivos ativos
              </dt>
              <dd className="mt-1 text-lg font-semibold break-words tabular-nums sm:text-2xl">
                <AnalysisAmount
                  value={data.summary.totalTargetActive}
                  hidden={false}
                />
              </dd>
            </div>
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Aporte mensal sugerido
              </dt>
              <dd className="mt-1 text-lg font-semibold break-words tabular-nums sm:text-2xl">
                <AnalysisAmount
                  value={data.summary.totalPlannedMonthlyContribution}
                  hidden={false}
                />
              </dd>
              <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
                {data.summary.sharedCapacityExceeded &&
                data.summary.sharedCapacityShortfall ? (
                  <span className="text-warning">
                    Supera a economia observada em{" "}
                    <AnalysisAmount
                      value={data.summary.sharedCapacityShortfall}
                      hidden={false}
                    />
                    /mês
                  </span>
                ) : (
                  "Estimativa linear sem rentabilidade futura"
                )}
              </p>
            </div>
          </dl>

          {/* Alerta de sobreposição de recursos */}
          {data.summary.overlaps.length > 0 && (
            <section
              role="alert"
              className="rounded-panel border border-warning/40 bg-warning/10 p-4 text-sm"
            >
              <p className="flex items-center gap-2 font-semibold text-foreground">
                <AlertTriangle
                  size={16}
                  className="shrink-0 text-warning"
                  aria-hidden="true"
                />
                Sobreposição detectada em recursos vinculados
              </p>
              <ul className="mt-2 space-y-1 text-xs leading-relaxed text-muted-foreground">
                {data.summary.overlaps.map((item) => (
                  <li key={item.resourceKey}>
                    <strong className="text-foreground">
                      {item.resourceLabel}
                    </strong>{" "}
                    {item.kind === "bank-includes-investments" ? (
                      <>
                        vincula saldo bancário e investimento da mesma
                        instituição sem confirmação de separação de saldos entre{" "}
                        {item.goalNames.join(", ")} (sobreposição deduplicada:{" "}
                        <AnalysisAmount
                          value={item.excessAmount}
                          hidden={false}
                        />
                        ).
                      </>
                    ) : (
                      <>
                        possui saldo de{" "}
                        <AnalysisAmount
                          value={item.resourceBalance}
                          hidden={false}
                        />
                        , mas as metas {item.goalNames.join(", ")} alocam{" "}
                        <AnalysisAmount
                          value={item.totalAllocated}
                          hidden={false}
                        />{" "}
                        (excesso deduplicado de{" "}
                        <AnalysisAmount
                          value={item.excessAmount}
                          hidden={false}
                        />
                        ).
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Lista de metas */}
          {data.summary.goals.length === 0 ? (
            <AnalysisPanel title="Nenhuma meta criada ainda">
              <AnalysisEmpty>
                Crie sua primeira meta abaixo (como reserva de emergência,
                viagem ou compra planejada) para acompanhar aportes e prazos.
              </AnalysisEmpty>
            </AnalysisPanel>
          ) : (
            <div className="grid gap-4">
              {data.summary.goals.map((goal) => (
                <article
                  key={goal.id}
                  className="workspace-panel space-y-4 p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`grid size-10 shrink-0 place-items-center rounded-xl ${colorSwatches[goal.color] ?? colorSwatches.blue}`}
                      >
                        <GoalIcon icon={goal.icon} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
                            {goal.name}
                          </h2>
                          <Badge tone={statusLabel[goal.status].tone} dot>
                            {statusLabel[goal.status].text}
                          </Badge>
                          {goal.isOverdue && (
                            <Badge tone="negative" dot>
                              Prazo vencido
                            </Badge>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {goalKindLabels[
                              goal.kind as keyof typeof goalKindLabels
                            ] ?? "Objetivo"}
                          </span>
                        </div>
                        {goal.description && (
                          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                            {goal.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <form action={deleteGoalAction}>
                      <input type="hidden" name="goalId" value={goal.id} />
                      <Button
                        type="submit"
                        variant="ghost"
                        size="sm"
                        aria-label={`Excluir meta ${goal.name}`}
                        className="text-muted-foreground hover:text-negative"
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </Button>
                    </form>
                  </div>

                  {/* Progresso */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                      <span className="font-semibold tabular-nums">
                        <AnalysisAmount
                          value={goal.accumulatedAmount}
                          hidden={false}
                        />{" "}
                        <span className="font-normal text-muted-foreground">
                          de{" "}
                          <AnalysisAmount
                            value={goal.targetAmount}
                            hidden={false}
                          />
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-foreground tabular-nums">
                        {goal.progressPercent}% concluído
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`Progresso da meta ${goal.name}`}
                      aria-valuenow={goal.progressPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2.5 w-full overflow-hidden rounded-full bg-secondary"
                    >
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${goal.progressPercent}%` }}
                      />
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div className="rounded-xl bg-background p-3">
                      <dt className="text-muted-foreground">Faltam</dt>
                      <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                        <AnalysisAmount
                          value={goal.remainingAmount}
                          hidden={false}
                        />
                      </dd>
                    </div>
                    <div className="rounded-xl bg-background p-3">
                      <dt className="text-muted-foreground">Aporte sugerido</dt>
                      <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                        {goal.suggestedMonthlyContribution ? (
                          <>
                            <AnalysisAmount
                              value={goal.suggestedMonthlyContribution}
                              hidden={false}
                            />
                            /mês
                          </>
                        ) : (
                          "—"
                        )}
                      </dd>
                      {goal.exceedsSavingsCapacity && (
                        <p className="mt-0.5 text-[0.7rem] text-warning">
                          Acima da economia observada
                        </p>
                      )}
                    </div>
                    <div className="rounded-xl bg-background p-3">
                      <dt className="text-muted-foreground">Prazo</dt>
                      <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                        {goal.targetDate
                          ? civilDateLabel(movementDate(goal.targetDate))
                          : "Sem prazo"}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-background p-3">
                      <dt className="text-muted-foreground">
                        Projeção estimada
                      </dt>
                      <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                        {goal.projectionStatus === "completed"
                          ? "Objetivo concluído"
                          : goal.projectionStatus === "beyond-horizon"
                            ? "Acima de 50 anos"
                            : goal.projectedCompletionDate
                              ? `${goal.projectedCompletionDate} (${goal.projectedCompletionMonths}m)`
                              : "Sem base"}
                      </dd>
                      {goal.projectionBasis &&
                        goal.projectionStatus === "projected" && (
                          <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                            {goal.projectionBasis === "contributions"
                              ? "Pelo ritmo de aportes realizados"
                              : goal.sharesSavingsCapacity
                                ? "Pela poupança observada (compartilhada entre metas)"
                                : "Pela poupança observada"}
                          </p>
                        )}
                      {goal.projectionStatus === "beyond-horizon" && (
                        <p className="mt-0.5 text-[0.7rem] text-warning">
                          Ritmo atual excede o horizonte de 50 anos
                        </p>
                      )}
                    </div>
                  </dl>

                  {goal.linkedResourceLabel && (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Recurso vinculado:{" "}
                      <strong className="font-medium text-foreground">
                        {goal.linkedResourceLabel}
                      </strong>{" "}
                      (saldo alocado:{" "}
                      <AnalysisAmount
                        value={goal.linkedAllocatedAmount}
                        hidden={false}
                      />
                      {goal.linkedUnavailable
                        ? " · saldo indisponível — usando aportes independentes"
                        : " · base do progresso"}
                      {goal.hasResourceOverlap
                        ? " · atenção: sobreposição detectada"
                        : ""}
                      ).
                      {goal.contributionsExcludedToAvoidDoubleCount && (
                        <>
                          {" "}
                          Aportes registrados (
                          <AnalysisAmount
                            value={goal.contributedTotal}
                            hidden={false}
                          />
                          ) não são somados novamente ao saldo vinculado para
                          evitar dupla contagem.
                        </>
                      )}
                    </p>
                  )}

                  {Number(goal.scheduledContributionsTotal) > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Aportes futuros agendados:{" "}
                      <strong className="font-medium text-foreground">
                        <AnalysisAmount
                          value={goal.scheduledContributionsTotal}
                          hidden={false}
                        />
                      </strong>{" "}
                      (não contabilizados no progresso atual até a data
                      prevista).
                    </p>
                  )}

                  {goal.status === "ACTIVE" && (
                    <div className="border-t border-border pt-4">
                      <GoalContributionForm
                        goalId={goal.id}
                        todayIso={todayIso}
                      />
                    </div>
                  )}

                  {goal.recentContributions.length > 0 && (
                    <details className="rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs">
                      <summary className="cursor-pointer font-semibold text-foreground">
                        Histórico de aportes ({goal.recentContributions.length})
                      </summary>
                      <ul className="mt-2 divide-y divide-border">
                        {goal.recentContributions.map((c) => (
                          <li
                            key={c.id}
                            className="flex items-center justify-between gap-2 py-2"
                          >
                            <span className="text-muted-foreground">
                              {civilDateLabel(movementDate(c.date))}
                              {c.note ? ` · ${c.note}` : ""}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-foreground tabular-nums">
                                <AnalysisAmount
                                  value={c.amount}
                                  hidden={false}
                                />
                              </span>
                              <form action={deleteGoalContributionAction}>
                                <input
                                  type="hidden"
                                  name="contributionId"
                                  value={c.id}
                                />
                                <button
                                  type="submit"
                                  aria-label="Remover aporte"
                                  className="text-muted-foreground hover:text-negative"
                                >
                                  <Trash2 size={13} aria-hidden="true" />
                                </button>
                              </form>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}

                  <details className="rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs">
                    <summary className="cursor-pointer font-semibold text-foreground">
                      Editar detalhes ou alterar situação
                    </summary>
                    <div className="mt-3">
                      <EditGoalForm goal={goal} />
                    </div>
                  </details>
                </article>
              ))}
            </div>
          )}

          {/* Formulário de criação */}
          <AnalysisPanel
            title="Nova meta financeira"
            description="Configure valor, prazo opcional e, se desejar, vincule uma conta ou investimento existente."
          >
            <CreateGoalForm
              accounts={data.linkableAccounts}
              investments={data.linkableInvestments}
            />
          </AnalysisPanel>
        </div>
      )}
    </>
  );
}
