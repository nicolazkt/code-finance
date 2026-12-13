import type { Metadata } from "next";
import { Info, Lightbulb } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { IntelligenceNav } from "@/components/workspace/intelligence-nav";
import { resolveNanceState } from "@/components/workspace/nance";
import { PageHeading } from "@/components/workspace/page-parts";
import { civilDateLabel, money } from "@/domain/finance/presentation.mts";
import type {
  InsightEvidence,
  IntelligenceInsight,
} from "@/domain/finance/experience-intelligence.mts";
import { movementDate } from "@/domain/finance/values.mts";
import { requireFinancialAccess } from "@/server/auth/access";
import { readExperienceIntelligence } from "@/server/data/experience-analytics.mts";
import { readIntegratedPlanning } from "@/server/data/planning.mts";
import { readSubscriptionsWorkspace } from "@/server/data/subscriptions.mts";
import {
  AnalysisEmpty,
  AnalysisLink,
  AnalysisPanel,
  AnalysisUnavailable,
  analysisControl,
  analysisNumber,
} from "../experience-analysis-ui";
import {
  dismissExperienceInsight,
  restoreExperienceInsights,
} from "../experience-actions";
import { readExperiencePreferences } from "../experience-preferences";
import { InsightFormButton } from "./insight-form-button";

export const metadata: Metadata = { title: "Insights | Code Finance" };

const tabs = [
  { key: "all", label: "Todos" },
  { key: "financial", label: "Financeiros" },
  { key: "quality", label: "Qualidade dos dados" },
] as const;

function evidenceValue({ value, unit }: InsightEvidence) {
  if (unit === "money") return money(value, "BRL");
  if (unit === "percent") return `${analysisNumber(value)}%`;
  if (unit === "months") return `${analysisNumber(value)} meses`;
  return value;
}

function InsightCard({ insight }: { insight: IntelligenceInsight }) {
  const quality = insight.kind === "quality";
  const Icon = quality ? Info : Lightbulb;
  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-panel border border-border bg-surface p-5 sm:p-6">
      <header>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
          <Badge tone={quality ? "neutral" : "accent"}>
            <Icon size={13} aria-hidden="true" />
            {quality ? "Qualidade dos dados" : "Financeiro"}
          </Badge>
          <time dateTime={insight.reference}>
            {civilDateLabel(movementDate(insight.reference))}
          </time>
        </div>
        <h2 className="wrap-anywhere text-lg leading-tight font-semibold tracking-tight sm:text-xl">
          {insight.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {insight.reason}
        </p>
      </header>
      <dl className="space-y-2 border-y border-border py-3 text-sm">
        {insight.evidence.map((evidence) => (
          <div
            key={evidence.label}
            className="flex flex-wrap justify-between gap-x-4 gap-y-0.5"
          >
            <dt className="wrap-anywhere text-muted-foreground">
              {evidence.label}
            </dt>
            <dd className="wrap-anywhere font-medium tabular-nums">
              {evidenceValue(evidence)}
            </dd>
          </div>
        ))}
      </dl>
      <div className="space-y-1 text-xs leading-relaxed text-muted-foreground">
        <p>
          <strong className="font-semibold text-foreground">Comparação</strong>{" "}
          · {insight.comparison}
        </p>
        <p>
          <strong className="font-semibold text-foreground">Cobertura</strong> ·{" "}
          {insight.coverage}
        </p>
      </div>
      <div className="mt-auto flex flex-wrap items-end justify-between gap-2">
        <AnalysisLink href={insight.href}>{insight.action}</AnalysisLink>
        <form action={dismissExperienceInsight}>
          <input type="hidden" name="insight" value={insight.key} />
          <InsightFormButton
            className={`${analysisControl} text-muted-foreground hover:bg-accent disabled:opacity-60`}
            pendingLabel="Dispensando…"
          >
            Dispensar
          </InsightFormButton>
        </form>
      </div>
    </article>
  );
}

export default async function InsightsPage({
  searchParams,
}: PageProps<"/app/insights">) {
  const owner = await requireFinancialAccess();
  const preferences = await readExperiencePreferences(owner.id);
  const { tipo } = await searchParams;
  const requested = tabs.find(({ key }) => key === tipo)?.key;
  const filter = requested ?? preferences.insightDisplay;
  const hidden = preferences.hidden;
  const shouldRead = !hidden && filter !== "off";
  const [intelligence, planning, subsData] = shouldRead
    ? await Promise.all([
        readExperienceIntelligence(owner.db, owner.id, {
          healthTarget: preferences.healthTarget,
        }).catch(() => null),
        readIntegratedPlanning(owner.db, owner.id, {
          healthTarget: preferences.healthTarget,
        }).catch(() => null),
        readSubscriptionsWorkspace(owner.db, owner.id).catch(() => null),
      ])
    : [null, null, null];
  const allInsights = [
    ...(subsData?.insights ?? []),
    ...(planning?.insights ?? []),
    ...(intelligence?.insights ?? []),
  ];
  const dismissed = new Set(preferences.dismissedInsights);
  const visible = allInsights.filter(
    (insight) =>
      (filter === "all" || insight.kind === filter) &&
      !dismissed.has(insight.key),
  );
  const hasDismissed = allInsights.some(({ key }) => dismissed.has(key));

  const nanceState = resolveNanceState(
    intelligence?.health.score ?? null,
    hidden,
  );

  return (
    <>
      <IntelligenceNav active="insights" nanceState={nanceState} />
      <PageHeading
        title="Insights"
        description="Observações determinísticas que Nance identifica a partir das suas contas, gastos, orçamentos e metas."
      />
      <div className="space-y-5 sm:space-y-6">
        {hidden ? (
          <AnalysisPanel title="Privacidade ativa">
            <AnalysisEmpty>
              Mostre os valores no menu para consultar as observações
              financeiras.
            </AnalysisEmpty>
          </AnalysisPanel>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SegmentedControl
                ariaLabel="Tipo de insight"
                activeKey={filter === "off" ? null : filter}
                items={tabs.map(({ key, label }) => ({
                  key,
                  label,
                  href: `/app/insights?tipo=${key}`,
                  scroll: false,
                }))}
              />
              <AnalysisLink href="/app/configuracoes">
                Preferências de insights
              </AnalysisLink>
            </div>
            <div
              key={filter}
              className="workspace-tab-panel min-h-[14rem] space-y-5"
            >
              {filter === "off" ? (
                <AnalysisPanel title="Insights desativados por padrão">
                  <AnalysisEmpty>
                    Escolha um tipo acima para consultar as observações desta
                    vez.
                  </AnalysisEmpty>
                </AnalysisPanel>
              ) : !intelligence ? (
                <AnalysisUnavailable />
              ) : visible.length === 0 ? (
                <AnalysisPanel title="Nenhuma observação neste recorte">
                  <AnalysisEmpty>
                    A central mostra observações quando há evidência suficiente
                    e deixa de exibir as que você dispensou.
                  </AnalysisEmpty>
                </AnalysisPanel>
              ) : (
                <div
                  className="grid min-w-0 gap-4 lg:grid-cols-2"
                  aria-label="Observações recentes"
                >
                  {visible.map((insight) => (
                    <InsightCard key={insight.key} insight={insight} />
                  ))}
                </div>
              )}
              {hasDismissed && (
                <form action={restoreExperienceInsights}>
                  <InsightFormButton
                    className={`${analysisControl} border border-border bg-surface hover:bg-accent disabled:opacity-60`}
                    pendingLabel="Restaurando…"
                  >
                    Restaurar insights dispensados
                  </InsightFormButton>
                </form>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
