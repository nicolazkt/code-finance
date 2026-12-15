import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  Car,
  CheckCircle2,
  Cloud,
  Code2,
  CreditCard,
  Dumbbell,
  FileText,
  Laptop,
  Layers,
  Music,
  Play,
  Repeat,
  RotateCcw,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tv,
  Wifi,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NANCE_IDENTITY, NanceAvatar } from "@/components/workspace/nance";
import { PageHeading } from "@/components/workspace/page-parts";
import { NanceInsight } from "@/components/workspace/nance-insight";
import { civilDateLabel } from "@/domain/finance/presentation.mts";
import {
  subscriptionCadenceLabels,
  subscriptionCategoryLabels,
  subscriptionStateLabels,
  type DetectedSubscription,
  type SubscriptionState,
} from "@/domain/finance/subscriptions.mts";
import { movementDate } from "@/domain/finance/values.mts";
import { requireFinancialAccess } from "@/server/auth/access";
import { readSubscriptionsWorkspace } from "@/server/data/subscriptions.mts";
import { quickSubscriptionStatusAction } from "../always-on-actions";
import {
  AnalysisAmount,
  AnalysisEmpty,
  AnalysisLink,
  AnalysisPanel,
  analysisNumber,
} from "../experience-analysis-ui";
import { readExperiencePreferences } from "../experience-preferences";
import { SubscriptionOverrideForm } from "./subscription-controls";

export const metadata: Metadata = {
  title: "Assinaturas e recorrências | Code Finance",
};

function ServiceIcon({ iconKey }: { iconKey: string }) {
  switch (iconKey) {
    case "music":
      return <Music size={17} aria-hidden="true" />;
    case "tv":
      return <Tv size={17} aria-hidden="true" />;
    case "play":
      return <Play size={17} aria-hidden="true" />;
    case "cloud":
      return <Cloud size={17} aria-hidden="true" />;
    case "sparkles":
      return <Sparkles size={17} aria-hidden="true" />;
    case "smartphone":
      return <Smartphone size={17} aria-hidden="true" />;
    case "laptop":
      return <Laptop size={17} aria-hidden="true" />;
    case "layers":
      return <Layers size={17} aria-hidden="true" />;
    case "file-text":
      return <FileText size={17} aria-hidden="true" />;
    case "code":
      return <Code2 size={17} aria-hidden="true" />;
    case "car":
      return <Car size={17} aria-hidden="true" />;
    case "shopping-bag":
      return <ShoppingBag size={17} aria-hidden="true" />;
    case "dumbbell":
      return <Dumbbell size={17} aria-hidden="true" />;
    case "wifi":
      return <Wifi size={17} aria-hidden="true" />;
    case "zap":
      return <Zap size={17} aria-hidden="true" />;
    default:
      return <Repeat size={17} aria-hidden="true" />;
  }
}

const stateTone: Record<
  SubscriptionState,
  "positive" | "accent" | "warning" | "neutral"
> = {
  confirmed: "positive",
  detected: "accent",
  expected_soon: "accent",
  possible: "neutral",
  not_yet_observed: "warning",
  possibly_ended: "warning",
  ended_by_user: "neutral",
  ignored: "neutral",
};

function SubscriptionCard({ sub }: { sub: DetectedSubscription }) {
  return (
    <article className="workspace-panel space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
            <ServiceIcon iconKey={sub.iconKey} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold tracking-tight text-foreground">
                {sub.displayName}
              </h3>
              <Badge tone={stateTone[sub.state]} dot>
                {subscriptionStateLabels[sub.state]}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {subscriptionCategoryLabels[sub.categoryKind]} ·{" "}
                {subscriptionCadenceLabels[sub.cadence]}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {sub.accountName} ({sub.institution}) · Última cobrança em{" "}
              {civilDateLabel(movementDate(sub.lastChargeDate))}
              {sub.nextExpectedDate
                ? ` · Próxima estimada: ${civilDateLabel(movementDate(sub.nextExpectedDate))}`
                : ""}
            </p>
            {sub.note && (
              <p className="mt-1 text-xs text-foreground/85">{sub.note}</p>
            )}
          </div>
        </div>

        <div className="text-right">
          <p className="text-lg font-semibold text-foreground tabular-nums">
            <AnalysisAmount value={sub.lastAmount} hidden={false} />
          </p>
          <p className="text-[0.72rem] text-muted-foreground tabular-nums">
            {sub.cadence !== "monthly" ? (
              <>
                Equiv. mensal:{" "}
                <AnalysisAmount value={sub.monthlyEquivalent} hidden={false} />
              </>
            ) : (
              <>
                Anual:{" "}
                <AnalysisAmount value={sub.annualEquivalent} hidden={false} />
              </>
            )}
          </p>
        </div>
      </div>

      {/* Alertas contextuais */}
      {(sub.priceChange || sub.possibleDuplicate || sub.cardChangeDetected) && (
        <div className="flex flex-wrap gap-2 text-xs">
          {sub.priceChange && (
            <Badge
              tone={
                sub.priceChange.direction === "increase"
                  ? "warning"
                  : "positive"
              }
            >
              {sub.priceChange.direction === "increase"
                ? `Aumento de +${analysisNumber(sub.priceChange.percent, 1)}%`
                : `Redução de ${analysisNumber(sub.priceChange.percent, 1)}%`}{" "}
              (antes R$ {analysisNumber(sub.priceChange.previous, 2)})
            </Badge>
          )}
          {sub.possibleDuplicate && (
            <Badge tone="warning">
              <AlertTriangle size={12} aria-hidden="true" />
              Possível cobrança repetida em intervalo curto
            </Badge>
          )}
          {sub.cardChangeDetected && (
            <Badge tone="accent">
              <CreditCard size={12} aria-hidden="true" />
              Mudou de {sub.previousAccountName ?? "outro meio"} para{" "}
              {sub.accountName}
            </Badge>
          )}
        </div>
      )}

      {/* Ações rápidas não invasivas */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs">
        {sub.state !== "confirmed" &&
          sub.state !== "ended_by_user" &&
          sub.state !== "ignored" && (
            <form action={quickSubscriptionStatusAction}>
              <input type="hidden" name="signature" value={sub.signature} />
              <input type="hidden" name="statusOverride" value="confirmed" />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="gap-1.5"
              >
                <CheckCircle2 size={13} aria-hidden="true" />
                Confirmar
              </Button>
            </form>
          )}
        {sub.state !== "ignored" && (
          <form action={quickSubscriptionStatusAction}>
            <input type="hidden" name="signature" value={sub.signature} />
            <input type="hidden" name="statusOverride" value="ignored" />
            <Button type="submit" variant="ghost" size="sm">
              Ignorar
            </Button>
          </form>
        )}
        {sub.hasOverride && (
          <form action={quickSubscriptionStatusAction}>
            <input type="hidden" name="signature" value={sub.signature} />
            <input type="hidden" name="statusOverride" value="restore" />
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              className="gap-1 text-muted-foreground"
            >
              <RotateCcw size={13} aria-hidden="true" />
              Restaurar automático
            </Button>
          </form>
        )}
      </div>

      {/* Histórico mês a mês com link para transações originais */}
      <details className="rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs">
        <summary className="cursor-pointer font-semibold text-foreground">
          Histórico de cobranças observadas ({sub.charges.length})
        </summary>
        <ul className="mt-2 divide-y divide-border">
          {sub.charges.slice(0, 12).map((charge) => (
            <li
              key={charge.transactionId}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <div className="min-w-0">
                <Link
                  href={`/app/transacoes/${charge.transactionId}`}
                  className="font-medium text-foreground hover:text-primary hover:underline"
                >
                  {civilDateLabel(movementDate(charge.date))} ·{" "}
                  {charge.description}
                </Link>
                <p className="text-[0.7rem] text-muted-foreground">
                  {charge.accountName} · {charge.institution}
                </p>
              </div>
              <span className="shrink-0 font-semibold text-foreground tabular-nums">
                <AnalysisAmount value={charge.amount} hidden={false} />
              </span>
            </li>
          ))}
        </ul>
      </details>

      {/* Edição avançada / ajuste local */}
      <details className="rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs">
        <summary className="cursor-pointer font-semibold text-foreground">
          Renomear, ajustar periodicidade ou encerrar localmente
        </summary>
        <div className="mt-3">
          <SubscriptionOverrideForm
            signature={sub.signature}
            displayName={sub.displayName}
            categoryKind={sub.categoryKind}
            cadence={sub.cadence}
            note={sub.note}
          />
          <p className="mt-2 text-[0.7rem] text-muted-foreground">
            As alterações ficam salvas localmente e sobrevivem a novas
            sincronizações. O Code Finance não realiza cancelamentos reais junto
            aos serviços.
          </p>
        </div>
      </details>
    </article>
  );
}

export default async function SubscriptionsPage() {
  const owner = await requireFinancialAccess();
  const { hidden } = await readExperiencePreferences(owner.id);

  const data = hidden
    ? null
    : await readSubscriptionsWorkspace(owner.db, owner.id);
  const analysis = data?.analysis;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeading
          title="Assinaturas e recorrências"
          description="Detecção automática de assinaturas digitais, serviços recorrentes e contas fixas, separados de compras parceladas."
        />
        <AnalysisLink href="/app/orcamentos">
          Ver planejamento mensal
        </AnalysisLink>
      </div>

      {hidden ? (
        <AnalysisPanel title="Privacidade ativa">
          <AnalysisEmpty>
            Mostre os valores no menu superior para consultar suas assinaturas,
            próximas cobranças e histórico de preços.
          </AnalysisEmpty>
        </AnalysisPanel>
      ) : !analysis ? (
        <AnalysisPanel title="Assinaturas indisponíveis">
          <AnalysisEmpty>
            Não foi possível analisar as recorrências neste momento.
          </AnalysisEmpty>
        </AnalysisPanel>
      ) : (
        <div className="space-y-5 sm:space-y-6">
          {/* Sugestão contextual orientada aos dados reais de assinaturas */}
          {analysis.active.length > 0 &&
            (() => {
              const changed = analysis.active.find(
                (s) => s.priceChange?.direction === "increase",
              );
              const title = changed
                ? changed.priceChange?.reason === "fx_variation"
                  ? `Variação cambial observada em ${changed.displayName}`
                  : `Aumento recente em ${changed.displayName}`
                : `${analysis.active.length} recorrências ativas monitoradas`;
              const summary = changed
                ? changed.priceChange?.reason === "fx_variation"
                  ? `O valor em BRL variou ${changed.priceChange.percent}% pelo câmbio (mantendo o preço original na moeda da cobrança).`
                  : `A última cobrança subiu ${changed.priceChange?.percent}% frente ao ciclo anterior.`
                : "Simule o impacto anual de revisar ou encerrar alguma recorrência sem alterar dados reais.";
              return (
                <NanceInsight
                  title={title}
                  summary={summary}
                  actions={[
                    {
                      label: "Revisar com o Nance",
                      prompt: changed
                        ? `Analise a assinatura ${changed.displayName} e o impacto das minhas assinaturas no orçamento anual.`
                        : "Quais das minhas assinaturas ativas mais pesam no ano e qual seria a economia ao revisar?",
                    },
                  ]}
                />
              );
            })()}
          {/* KPIs principais */}
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Assinaturas digitais / mês
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                <AnalysisAmount
                  value={analysis.digitalMonthlyEquivalent}
                  hidden={false}
                />
              </dd>
              <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                {analysis.digitalCount}{" "}
                {analysis.digitalCount === 1
                  ? "serviço digital"
                  : "serviços digitais"}
              </p>
            </div>
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Equivalente anual (digitais)
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                <AnalysisAmount
                  value={analysis.digitalAnnualEquivalent}
                  hidden={false}
                />
              </dd>
              <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                Projeção mensalizada estimada
              </p>
            </div>
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Outras recorrências / mês
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                <AnalysisAmount
                  value={analysis.otherRecurringMonthlyEquivalent}
                  hidden={false}
                />
              </dd>
              <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                Contas fixas e mensalidades
              </p>
            </div>
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Próximas cobranças (30d)
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                <AnalysisAmount
                  value={analysis.upcomingNext30DaysTotal}
                  hidden={false}
                />
              </dd>
              <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                {analysis.upcomingNext30DaysCount} previstas no calendário
              </p>
            </div>
            <div className="workspace-panel col-span-2 p-4 lg:col-span-1">
              <dt className="text-xs text-muted-foreground">
                Alterações de preço
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                {analysis.priceChangesCount}
              </dd>
              <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                Parcelas à parte:{" "}
                <AnalysisAmount
                  value={analysis.installmentsMonthlyTotal}
                  hidden={false}
                />
                /mês
              </p>
            </div>
          </dl>

          {/* Agenda das próximas cobranças */}
          <AnalysisPanel
            title="Agenda de próximas cobranças (30 dias)"
            description="Estimativa baseada nas datas e valores das últimas cobranças efetivadas. Cobranças em cartões com fatura aberta são marcadas para evitar dupla contagem no fluxo de caixa."
            action={
              <Badge tone="neutral">
                <CalendarClock size={13} aria-hidden="true" />
                {analysis.upcomingCharges.length} previstas
              </Badge>
            }
          >
            {analysis.upcomingCharges.length === 0 ? (
              <AnalysisEmpty>
                Nenhuma cobrança recorrente prevista nos próximos 30 dias com o
                histórico atual.
              </AnalysisEmpty>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {analysis.upcomingCharges.map((item) => (
                  <li
                    key={`${item.signature}-${item.estimatedDate}`}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-background text-muted-foreground">
                        <ServiceIcon iconKey={item.iconKey} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          {item.displayName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Prevista para{" "}
                          {civilDateLabel(movementDate(item.estimatedDate))} ·{" "}
                          {item.accountName}
                          {item.alreadyBilledOnCard
                            ? " · já considerada na fatura do cartão"
                            : ""}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-semibold text-foreground tabular-nums">
                      <AnalysisAmount
                        value={item.estimatedAmount}
                        hidden={false}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </AnalysisPanel>

          {/* Lista principal de assinaturas e recorrências */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold tracking-tight">
                Serviços identificados ({analysis.activeCount})
              </h2>
              <p className="text-xs text-muted-foreground">
                Total mensal equivalente (digitais + fixas):{" "}
                <strong className="font-semibold text-foreground tabular-nums">
                  <AnalysisAmount
                    value={analysis.totalRecurringMonthlyEquivalent}
                    hidden={false}
                  />
                </strong>
              </p>
            </div>

            {analysis.active.length === 0 ? (
              <AnalysisPanel title="Nenhuma assinatura recorrente confirmada ainda">
                <div className="flex items-center gap-3.5">
                  <NanceAvatar state="building" size={44} />
                  <AnalysisEmpty>
                    Assim que o histórico reunir ciclos suficientes de cobranças
                    regulares, o {NANCE_IDENTITY.name} listará suas assinaturas
                    aqui automaticamente — sem exigir cadastro manual.
                  </AnalysisEmpty>
                </div>
              </AnalysisPanel>
            ) : (
              <div className="grid gap-4">
                {analysis.active.map((sub) => (
                  <SubscriptionCard key={sub.signature} sub={sub} />
                ))}
              </div>
            )}
          </section>

          {/* Área secundária: Possíveis assinaturas */}
          {analysis.possible.length > 0 && (
            <details className="rounded-panel border border-border bg-surface p-5">
              <summary className="cursor-pointer text-sm font-semibold text-foreground">
                Possíveis assinaturas em observação ({analysis.possible.length})
              </summary>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Cobranças de marcas conhecidas vistas apenas uma vez (inclusive
                possíveis planos anuais) ou padrões ainda em formação. Confirme
                somente se desejar promovê-las para a lista principal.
              </p>
              <div className="mt-4 grid gap-4">
                {analysis.possible.map((sub) => (
                  <SubscriptionCard key={sub.signature} sub={sub} />
                ))}
              </div>
            </details>
          )}

          {/* Compras parceladas (estritamente separadas de assinaturas permanentes!) */}
          {analysis.installments.length > 0 && (
            <AnalysisPanel
              title="Compras parceladas ativas (separadas das assinaturas)"
              description="Parcelas temporárias possuem número finito de cobranças e nunca são contabilizadas como assinaturas permanentes."
            >
              <ul className="divide-y divide-border text-sm">
                {analysis.installments.map((inst) => (
                  <li
                    key={inst.key}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/app/transacoes/${inst.latestTransactionId}`}
                        className="truncate font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {inst.label}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        Parcela {inst.currentInstallment} de{" "}
                        {inst.totalInstallments} (restam{" "}
                        {inst.remainingInstallments}) · {inst.accountName}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">
                      <AnalysisAmount
                        value={inst.installmentAmount}
                        hidden={false}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </AnalysisPanel>
          )}

          {/* Encerradas ou ignoradas */}
          {analysis.endedOrIgnored.length > 0 && (
            <details className="rounded-panel border border-border bg-surface p-5">
              <summary className="cursor-pointer text-sm font-semibold text-foreground">
                Possivelmente encerradas ou ignoradas (
                {analysis.endedOrIgnored.length})
              </summary>
              <div className="mt-4 grid gap-4">
                {analysis.endedOrIgnored.map((sub) => (
                  <SubscriptionCard key={sub.signature} sub={sub} />
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </>
  );
}
