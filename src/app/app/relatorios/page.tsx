import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { FinanceChart } from "@/components/workspace/finance-chart";
import { PageHeading } from "@/components/workspace/page-parts";
import { PeriodToolbar } from "@/components/workspace/period-toolbar";
import {
  AnalysisAmount,
  AnalysisEmpty,
  AnalysisLink,
  AnalysisPanel,
  analysisNumber,
} from "../experience-analysis-ui";
import { readExperiencePreferences } from "../experience-preferences";
import { requireFinancialAccess } from "@/server/auth/access";
import {
  readFinancialReportWorkspace,
  readReportScopeMetadata,
} from "@/server/data/planning.mts";
import { civilDateLabel } from "@/domain/finance/presentation.mts";
import { currentBrazilianDay, isoDay } from "@/domain/finance/values.mts";
import { CsvExportPanel } from "./csv-export-panel";

export const metadata: Metadata = { title: "Relatórios | Code Finance" };

const reportPeriods = {
  month: "Este mês",
  quarter: "3 meses",
  year: "12 meses",
} as const;

function monthShort(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    periodo?: string | string[];
    inicio?: string | string[];
    fim?: string | string[];
    instituicao?: string | string[];
  }>;
}) {
  const owner = await requireFinancialAccess();
  const preferences = await readExperiencePreferences(owner.id);
  const hidden = preferences.hidden;
  const params = await searchParams;
  const single = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const periodo = single(params.periodo) ?? "year";
  const inicio = single(params.inicio);
  const fim = single(params.fim);
  const instituicao = single(params.instituicao);

  const [workspace, hiddenScope] = hidden
    ? [
        null,
        await readReportScopeMetadata(owner.db, owner.id, {
          periodo,
          inicio,
          fim,
          instituicao,
        }),
      ]
    : [
        await readFinancialReportWorkspace(owner.db, owner.id, {
          periodo,
          inicio,
          fim,
          instituicao,
          healthTarget: preferences.healthTarget,
        }),
        null,
      ];

  const report = workspace?.report;
  const budgetEval = workspace?.planning.budgets.evaluation;
  const periodBudgets = workspace?.periodBudgets ?? [];
  const goalsSummary = workspace?.planning.goals.summary;
  const intelligence = workspace?.planning.intelligence;
  const activePeriodLabel = workspace
    ? `${civilDateLabel(workspace.range.from)} a ${civilDateLabel(workspace.range.to)}`
    : hiddenScope
      ? `${civilDateLabel(hiddenScope.range.from)} a ${civilDateLabel(hiddenScope.range.to)}`
      : periodo;
  const activeInstitutionLabel =
    workspace?.selectedInstitutionLabel ??
    hiddenScope?.selectedInstitutionLabel ??
    "Todas as instituições";

  const baseParams = (nextPeriodo?: string, nextInst?: string | null) => {
    const sp = new URLSearchParams();
    sp.set("periodo", nextPeriodo ?? periodo);
    if (nextPeriodo === undefined && inicio && fim) {
      sp.set("inicio", inicio);
      sp.set("fim", fim);
    }
    const inst = nextInst === undefined ? instituicao : nextInst;
    if (inst) sp.set("instituicao", inst);
    return `/app/relatorios?${sp.toString()}`;
  };

  return (
    <>
      <PageHeading
        title="Relatórios"
        description="Resumo mensal, evolução da poupança, categorias, orçamentos, metas, patrimônio observado e exportação CSV."
      />

      {workspace && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-muted-foreground">
            {civilDateLabel(workspace.range.from)} a{" "}
            {civilDateLabel(workspace.range.to)} ·{" "}
            {report?.transactionCount ?? 0} lançamentos classificados em BRL
          </p>
          <PeriodToolbar
            ariaLabel="Período do relatório"
            items={Object.entries(reportPeriods).map(([key, label]) => ({
              key,
              label,
              href: baseParams(key),
              scroll: false,
            }))}
            activePeriod={workspace.range.period}
            action="/app/relatorios"
            from={workspace.from}
            to={workspace.to}
            maxDate={isoDay(currentBrazilianDay())}
            hiddenParams={instituicao ? [["instituicao", instituicao]] : []}
          />
        </div>
      )}

      {workspace && workspace.institutions.length > 1 && (
        <div className="mb-5 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-muted-foreground">
            Instituição:
          </span>
          <Link
            href={baseParams(undefined, null)}
            className={
              !workspace.selectedInstitution
                ? "rounded-full bg-accent px-3 py-1.5 font-semibold text-accent-foreground"
                : "rounded-full border border-border bg-surface px-3 py-1.5 text-muted-foreground hover:text-foreground"
            }
          >
            Todas
          </Link>
          {workspace.institutions.map((inst) => (
            <Link
              key={inst.id}
              href={baseParams(undefined, inst.id)}
              className={
                workspace.selectedInstitution === inst.id
                  ? "rounded-full bg-accent px-3 py-1.5 font-semibold text-accent-foreground"
                  : "rounded-full border border-border bg-surface px-3 py-1.5 text-muted-foreground hover:text-foreground"
              }
            >
              {inst.label}
            </Link>
          ))}
        </div>
      )}

      {hidden ? (
        <div className="space-y-5">
          <AnalysisPanel title="Privacidade ativa">
            <AnalysisEmpty>
              Os gráficos e totais financeiros ficam ocultos enquanto o modo de
              privacidade estiver ativado.
            </AnalysisEmpty>
          </AnalysisPanel>
          <AnalysisPanel
            title="Exportação CSV protegida"
            description="Para proteger sua privacidade, a exportação exige confirmação explícita coerente com o recorte selecionado quando os valores estão ocultos."
          >
            <CsvExportPanel
              hidden
              periodo={hiddenScope?.range.period ?? periodo}
              inicio={
                hiddenScope?.range.period === "custom"
                  ? hiddenScope.from
                  : undefined
              }
              fim={
                hiddenScope?.range.period === "custom"
                  ? hiddenScope.to
                  : undefined
              }
              instituicao={hiddenScope?.selectedInstitution ?? null}
              periodLabel={activePeriodLabel}
              institutionLabel={activeInstitutionLabel}
            />
          </AnalysisPanel>
        </div>
      ) : !workspace || !report || !budgetEval || !goalsSummary ? (
        <AnalysisPanel title="Relatório indisponível">
          <AnalysisEmpty>
            Não foi possível gerar o relatório para o período solicitado.
          </AnalysisEmpty>
        </AnalysisPanel>
      ) : (
        <div className="space-y-5 sm:space-y-6">
          {/* 1. Resumo do período */}
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Receitas líquidas
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                <AnalysisAmount value={report.totalIncome} hidden={false} />
              </dd>
            </div>
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Despesas líquidas
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                <AnalysisAmount value={report.totalExpense} hidden={false} />
              </dd>
            </div>
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Saldo do período
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                <AnalysisAmount value={report.netResult} hidden={false} />
              </dd>
            </div>
            <div className="workspace-panel p-4">
              <dt className="text-xs text-muted-foreground">
                Taxa de poupança
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                {report.savingsRatePercent !== null
                  ? `${analysisNumber(report.savingsRatePercent, 1)}%`
                  : "Indisponível"}
              </dd>
            </div>
          </dl>

          {/* 2. Comparação mensal e evolução da poupança */}
          <AnalysisPanel
            title="Comparação entre meses e capacidade de poupança"
            description="Somente lançamentos efetivados e classificados em BRL (excluindo faturas, transferências e aplicações)."
          >
            {report.monthlySeries.length >= 2 ? (
              <FinanceChart
                title="Receitas e despesas por mês no relatório"
                variant="bar"
                series={[{ label: "Receitas" }, { label: "Despesas" }]}
                rows={report.monthlySeries.map((row) => ({
                  label: monthShort(row.month),
                  values: [row.income, row.expense],
                }))}
              />
            ) : (
              <AnalysisEmpty>
                Selecione um período com dois ou mais meses observados para
                visualizar o gráfico comparativo.
              </AnalysisEmpty>
            )}

            {report.monthlySeries.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-left text-xs">
                  <thead className="border-b border-border text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Mês</th>
                      <th className="py-2 px-3 text-right font-medium">
                        Receitas
                      </th>
                      <th className="py-2 px-3 text-right font-medium">
                        Despesas
                      </th>
                      <th className="py-2 px-3 text-right font-medium">
                        Resultado
                      </th>
                      <th className="py-2 pl-3 text-right font-medium">
                        Poupança
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border tabular-nums">
                    {report.monthlySeries.map((row) => (
                      <tr key={row.month}>
                        <td className="py-2.5 pr-3 font-medium capitalize">
                          {monthShort(row.month)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <AnalysisAmount value={row.income} hidden={false} />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <AnalysisAmount value={row.expense} hidden={false} />
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">
                          <AnalysisAmount value={row.savings} hidden={false} />
                        </td>
                        <td className="py-2.5 pl-3 text-right text-muted-foreground">
                          {row.savingsRatePercent !== null
                            ? `${analysisNumber(row.savingsRatePercent, 1)}%`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AnalysisPanel>

          {/* 3. Distribuição por categoria + Despesas recorrentes */}
          <div className="grid gap-5 xl:grid-cols-2">
            <AnalysisPanel
              title="Distribuição por categoria"
              description="Participação das despesas efetivadas no período selecionado."
              action={
                <AnalysisLink href="/app/despesas">
                  Analisar despesas
                </AnalysisLink>
              }
            >
              {report.categories.length === 0 ? (
                <AnalysisEmpty>
                  Nenhuma despesa classificada no período.
                </AnalysisEmpty>
              ) : (
                <ul className="divide-y divide-border text-sm">
                  {report.categories.slice(0, 10).map((cat) => (
                    <li
                      key={cat.category}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          {cat.category}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {cat.count} lançamentos · {cat.sharePercent}%
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums">
                        <AnalysisAmount value={cat.amount} hidden={false} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </AnalysisPanel>

            <AnalysisPanel
              title="Orçamentos, metas e patrimônio observado"
              description="Cada bloco abaixo identifica explicitamente se respeita o filtro ativo ou possui escopo consolidado independente."
            >
              <dl className="grid gap-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2">
                  <dt className="text-muted-foreground">
                    Execução do orçamento ({budgetEval.month})
                    <span className="block text-[0.7rem] text-muted-foreground/80">
                      Escopo: mês final do período
                      {periodBudgets.length > 1
                        ? ` (${periodBudgets.length} meses com orçamento no período)`
                        : ""}{" "}
                      · consolidado de todas as instituições
                    </span>
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    {budgetEval.percentUsed !== null
                      ? `${budgetEval.percentUsed}%`
                      : "Sem teto geral"}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2">
                  <dt className="text-muted-foreground">
                    Metas ativas ({goalsSummary.activeCount})
                    <span className="block text-[0.7rem] text-muted-foreground/80">
                      Escopo independente: metas globais atuais (todas as
                      instituições)
                    </span>
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    <AnalysisAmount
                      value={goalsSummary.totalAccumulatedActive}
                      hidden={false}
                    />{" "}
                    /{" "}
                    <AnalysisAmount
                      value={goalsSummary.totalTargetActive}
                      hidden={false}
                    />
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2">
                  <dt className="text-muted-foreground">
                    Despesas recorrentes estimadas/mês
                    <span className="block text-[0.7rem] text-muted-foreground/80">
                      Escopo independente: janelas fechadas consolidadas
                    </span>
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    <AnalysisAmount
                      value={
                        intelligence?.expenseEstimate.recurringMonthly ?? null
                      }
                      hidden={false}
                    />
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2">
                  <dt className="text-muted-foreground">
                    Saldo em contas observado (BRL)
                    <span className="block text-[0.7rem] text-muted-foreground/80">
                      Fotografia atual (sem filtro de período) ·{" "}
                      {activeInstitutionLabel}
                    </span>
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    <AnalysisAmount
                      value={workspace.observedAccountsBalance}
                      hidden={false}
                    />
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <dt className="text-muted-foreground">
                    Investimentos observados (BRL)
                    <span className="block text-[0.7rem] text-muted-foreground/80">
                      Fotografia atual (sem filtro de período) ·{" "}
                      {activeInstitutionLabel}
                    </span>
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    <AnalysisAmount
                      value={workspace.observedInvestmentsBalance}
                      hidden={false}
                    />
                  </dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-3 pt-1">
                <Badge tone="neutral">
                  Patrimônio observado · sem série fictícia
                </Badge>
                <AnalysisLink href="/app/orcamentos">Orçamentos</AnalysisLink>
                <AnalysisLink href="/app/metas">Metas</AnalysisLink>
              </div>
            </AnalysisPanel>
          </div>

          {/* 4. Exportação CSV */}
          <AnalysisPanel
            title="Exportar relatório em CSV"
            description="Baixe os dados do recorte selecionado com colunas explícitas de escopo, codificação UTF-8 e proteção contra CSV injection."
          >
            <CsvExportPanel
              hidden={false}
              periodo={workspace.range.period}
              inicio={
                workspace.range.period === "custom" ? workspace.from : undefined
              }
              fim={
                workspace.range.period === "custom" ? workspace.to : undefined
              }
              instituicao={workspace.selectedInstitution}
              periodLabel={activePeriodLabel}
              institutionLabel={activeInstitutionLabel}
            />
          </AnalysisPanel>
        </div>
      )}
    </>
  );
}
