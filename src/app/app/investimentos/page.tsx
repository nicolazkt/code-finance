import { readExperiencePreferences } from "../experience-preferences";
import { MaskedValue, moneyVisibility } from "../money-visibility";
import { Badge } from "@/components/ui/badge";
import { AnimatedNumber } from "@/components/ui/animated-number";
import {
  FinanceLink,
  Notice,
  surface,
} from "@/components/workspace/financial-ui";
import { InstitutionBadge } from "@/components/workspace/institution-badge";
import { NanceInsight } from "@/components/workspace/nance-insight";
import { PageHeading } from "@/components/workspace/page-parts";
import { FinanceChart } from "@/components/workspace/finance-chart";
import {
  ObservationInstitutionPicker,
  ObservedHistory,
} from "@/components/workspace/observed-history";
import { analyzeInvestmentsPortfolio } from "@/domain/finance/investments-analytics.mts";
import {
  investmentCatalogState,
  investmentPortfolio,
} from "@/domain/finance/investments.mts";
import {
  civilDateLabel,
  timestampLabel,
} from "@/domain/finance/presentation.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
} from "@/domain/finance/values.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  assetHistoryPeriod,
  readInstitutionObservations,
} from "@/server/data/dashboard-observations.mts";
import { readInvestmentPortfolio } from "@/server/data/investment-workspace.mts";
import { readMarketBenchmarks } from "@/server/data/market-benchmarks.mts";
import { assetClass, connectionStatus } from "./investment-labels";
import {
  HiddenSimulatorNotice,
  InvestmentSimulator,
} from "./investment-simulator";

export const metadata = { title: "Investimentos | Code Finance" };

export default async function InvestmentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    institution?: string | string[];
    history?: string | string[];
  }>;
}) {
  const { db, id } = await requireFinancialAccess();
  const [connections, { hidden }, filters] = await Promise.all([
    financialRead(readInvestmentPortfolio(db, id)),
    readExperiencePreferences(id),
    searchParams,
  ]);
  const displayMoney = moneyVisibility(hidden);
  const period = assetHistoryPeriod(filters.history);
  const institutions = connections
    .filter(({ source }) => source === "PLUGGY" || source === "FIXTURE")
    .map(({ id, name }) => ({ id, label: name }));
  const institution = institutions.find(
    ({ id: connectionId }) => connectionId === filters.institution,
  );
  const history = hidden
    ? null
    : await financialRead(
        readInstitutionObservations(
          db,
          id,
          institution
            ? [institution.id]
            : institutions.map(({ id: connectionId }) => connectionId),
          "INVESTMENTS",
          period,
        ),
      );
  const today = currentBrazilianDay();
  const positions = connections.flatMap(
    ({ id, name, availability, investments, catalog, movementCheckpoints }) =>
      investments.map((position) => {
        const movCp = movementCheckpoints.get(position.id);
        const throughIso = movCp?.throughDate
          ? isoDay(movCp.throughDate)
          : null;
        // synchronization.mts delimita a janela inicial em 365 dias (target.initialDays);
        // um checkpoint AVAILABLE comprova apenas essa janela sincronizada, nunca desde a aquisição.
        const fromIso = movCp?.throughDate
          ? isoDay(addDays(movCp.throughDate, -365))
          : null;
        return {
          ...position,
          connectionId: id,
          institution: name,
          catalog,
          movementsWindow: {
            available: movCp?.availability === "AVAILABLE",
            fromIso,
            throughIso,
          },
          availability: ["EXPIRED", "ERROR", "UNAVAILABLE"].includes(
            availability,
          )
            ? availability
            : position.availability,
          balance:
            ["EXPIRED", "ERROR", "UNAVAILABLE"].includes(availability) ||
            (position.positionDate && position.positionDate > today)
              ? null
              : position.balance,
        };
      }),
  );
  // Mesmo universo de ativos para snapshots, movimentações, distribuição e indicadores
  const scopedPositions = institution
    ? positions.filter(({ connectionId }) => connectionId === institution.id)
    : positions;
  const summary = investmentPortfolio(scopedPositions);
  const historyPoints = (history?.points ?? []).map((pt) => ({
    dateIso: pt.day,
    totalBalance: pt.value,
  }));
  const analytics = analyzeInvestmentsPortfolio({
    positions: scopedPositions.map((p) => ({
      id: p.id,
      connectionId: p.connectionId,
      name: p.name ?? "Investimento sem nome",
      institution: p.institution,
      type: p.type,
      subtype: p.subtype,
      status: p.status,
      availability: p.availability,
      catalogToken: p.catalogToken,
      catalog: p.catalog,
      currency: p.currency,
      balance: p.balance,
      amountOriginal: p.amountOriginal,
      amountProfit: p.amountProfit,
      amountWithdrawal: p.amountWithdrawal,
      liquidityCondition: p.liquidityCondition,
      purchaseDate: p.purchaseDate,
      dueDate: p.dueDate,
      positionDate: p.positionDate,
      indexer: p.indexer,
      contractedRate: p.contractedRate,
      fixedAnnualRate: p.fixedAnnualRate,
      observedTwelveMonthRate: p.observedTwelveMonthRate,
      movementsWindow: p.movementsWindow,
      movements: p.movements,
    })),
    today,
    historyPoints,
  });
  const benchmarkWindow =
    analytics.returnWindow ??
    (historyPoints.length >= 2
      ? {
          fromIso: historyPoints[0]!.dateIso,
          toIso: historyPoints[historyPoints.length - 1]!.dateIso,
        }
      : undefined);
  const benchmarks = hidden
    ? {
        cdi12m: null,
        ipca12m: null,
        cdiPeriod: null,
        ipcaPeriod: null,
        cdi12mPercent: null,
        ipca12mPercent: null,
        source: "Banco Central do Brasil (SGS)" as const,
        available: false,
      }
    : await readMarketBenchmarks(benchmarkWindow);
  const cdiDisplay = benchmarks.cdiPeriod ?? benchmarks.cdi12m;
  const ipcaDisplay = benchmarks.ipcaPeriod ?? benchmarks.ipca12m;
  const concentrationLabel =
    analytics.concentration.level === "concentrated"
      ? "Concentrada"
      : analytics.concentration.level === "moderate"
        ? "Moderada"
        : analytics.concentration.level === "diversified"
          ? "Diversificada"
          : "Indisponível";
  const concentrationTone =
    analytics.concentration.level === "concentrated"
      ? ("warning" as const)
      : analytics.concentration.level === "diversified"
        ? ("positive" as const)
        : ("neutral" as const);
  const current =
    !hidden && institution
      ? investmentPortfolio(
          positions.filter(
            ({ connectionId }) => connectionId === institution.id,
          ),
        )
      : null;
  const dateRange =
    summary.dateFrom &&
    summary.dateTo &&
    (summary.dateFrom.getTime() === summary.dateTo.getTime()
      ? `Posições de ${civilDateLabel(summary.dateFrom)}`
      : `Posições de ${civilDateLabel(summary.dateFrom)} a ${civilDateLabel(summary.dateTo)}`);

  return (
    <>
      <PageHeading
        title="Investimentos"
        description="Acompanhe a carteira importada e consulte o histórico de cada posição."
      />
      <div className="grid gap-4 sm:gap-5">
        <div
          className={
            institutions.length > 0
              ? "grid items-stretch gap-4 sm:gap-5 xl:grid-cols-12"
              : "grid gap-4 sm:gap-5"
          }
        >
          <section
            className={
              "wealth-hero flex h-full flex-col justify-between rounded-panel border border-overview-border p-5 text-overview-text sm:p-6 " +
              (institutions.length > 0 ? "xl:col-span-4" : "")
            }
          >
            <div>
              <h2 className="text-sm font-medium text-overview-muted">
                Posição atual em reais
              </h2>
              <p className="mt-2.5 text-3xl leading-tight font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-4xl">
                {hidden ? (
                  <MaskedValue />
                ) : (
                  <AnimatedNumber
                    value={summary.total}
                    currency="BRL"
                    format="currency"
                    unavailable="text"
                  />
                )}
              </p>
            </div>
            <div className="mt-4 border-t border-overview-border pt-3">
              <p className="text-sm leading-relaxed text-overview-muted">
                {summary.included > 0
                  ? `Total parcial com ${summary.included} de ${positions.length} posições registradas.`
                  : "Nenhum saldo líquido em reais disponível para compor o total."}
              </p>
              {(dateRange || summary.undated > 0) && (
                <p className="mt-1 text-xs leading-relaxed text-overview-muted/85">
                  {dateRange && `${dateRange}. `}
                  {summary.undated > 0 &&
                    `${summary.undated} sem data de referência.`}
                </p>
              )}
            </div>
          </section>

          {institutions.length > 0 && (
            <div className="min-w-0 xl:col-span-8">
              <ObservedHistory
                title="Evolução dos investimentos"
                description="Posições líquidas em reais observadas em dias com o mesmo conjunto de ativos."
                empty={
                  history?.catalogDays
                    ? "Os registros do período têm cobertura incompleta ou vieram de carteiras com composição diferente. Consulte o histórico de uma conexão ou posição."
                    : "Ainda não há catálogos comparáveis neste período. Abra uma posição para consultar as observações já registradas."
                }
                hidden={hidden}
                points={history?.points ?? []}
                current={
                  current?.total != null
                    ? { value: current.total, known: current.included }
                    : null
                }
                path="/app/investimentos"
                period={period}
                institution={institution?.id}
              >
                <ObservationInstitutionPicker
                  options={institutions}
                  active={institution?.id}
                  path="/app/investimentos"
                  period={period}
                />
              </ObservedHistory>
            </div>
          )}
        </div>

        {!hidden && summary.included > 0 && (
          <section aria-labelledby="desempenho-carteira" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="desempenho-carteira"
                className="text-lg font-semibold tracking-tight"
              >
                Capital, retorno e benchmarks
                {institution ? ` · ${institution.label}` : ""}
              </h2>
              {benchmarks.available && (
                <span className="text-xs text-muted-foreground">
                  {benchmarks.source}
                </span>
              )}
            </div>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="workspace-panel p-4">
                <dt className="text-xs text-muted-foreground">
                  {analytics.capitalSource === "movements"
                    ? "Capital líquido aportado"
                    : "Capital original observado"}
                </dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">
                  {analytics.netInvestedCapital !== null ? (
                    <AnimatedNumber
                      value={analytics.netInvestedCapital}
                      currency="BRL"
                      format="currency"
                      unavailable="text"
                    />
                  ) : (
                    <span className="text-base font-medium text-muted-foreground">
                      Indisponível
                    </span>
                  )}
                </dd>
                <p className="mt-1 text-[0.72rem] leading-relaxed text-muted-foreground">
                  {analytics.capitalSource === "movements"
                    ? `Aportes: ${displayMoney(analytics.contributedTotal, "BRL")} · Resgates: ${displayMoney(analytics.redeemedTotal, "BRL")}`
                    : analytics.capitalSource === "original_amount"
                      ? `Baseado em amountOriginal (${analytics.capitalCoverageCount} de ${analytics.includedPositions} posições).`
                      : "A instituição não enviou histórico de aportes ou valor original."}
                </p>
              </div>

              <div className="workspace-panel p-4">
                <dt className="text-xs text-muted-foreground">
                  Ganho / perda nominal
                </dt>
                <dd
                  className={
                    "mt-1 text-xl font-semibold tabular-nums " +
                    (analytics.nominalGain !== null
                      ? Number(analytics.nominalGain) >= 0
                        ? "text-positive"
                        : "text-negative"
                      : "text-muted-foreground")
                  }
                >
                  {analytics.nominalGain !== null ? (
                    <>
                      {Number(analytics.nominalGain) > 0 ? "+" : ""}
                      <AnimatedNumber
                        value={analytics.nominalGain}
                        currency="BRL"
                        format="currency"
                        unavailable="text"
                      />
                    </>
                  ) : (
                    <span className="text-base font-medium">Indisponível</span>
                  )}
                </dd>
                <p className="mt-1 text-[0.72rem] leading-relaxed text-muted-foreground">
                  {analytics.returnMethodology === "modified_dietz"
                    ? "Descontando aportes e resgates observados."
                    : analytics.returnMethodology === "original_capital"
                      ? "Diferença sobre valor original aplicado."
                      : analytics.returnMethodology === "provider_profit"
                        ? "Rendimento acumulado reportado pelo emissor."
                        : "Requer histórico completo de aportes ou valor original."}
                </p>
              </div>

              <div className="workspace-panel p-4">
                <dt className="text-xs text-muted-foreground">
                  Rentabilidade acumulada
                </dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">
                  {analytics.returnPercent !== null ? (
                    <span
                      className={
                        analytics.returnPercent >= 0
                          ? "text-positive"
                          : "text-negative"
                      }
                    >
                      {analytics.returnPercent > 0 ? "+" : ""}
                      {analytics.returnPercent.toFixed(2).replace(".", ",")}%
                    </span>
                  ) : (
                    <span className="text-base font-medium text-muted-foreground">
                      Indisponível
                    </span>
                  )}
                </dd>
                <p className="mt-1 text-[0.72rem] leading-relaxed text-muted-foreground">
                  {analytics.returnMethodology === "modified_dietz"
                    ? "Método Modified Dietz (ponderado por fluxo)."
                    : "Nunca contabiliza novos aportes como rendimento."}
                </p>
              </div>

              <div className="workspace-panel p-4">
                <dt className="text-xs text-muted-foreground">
                  Benchmarks oficiais (BCB SGS)
                </dt>
                <dd className="mt-1 space-y-1 text-sm font-semibold tabular-nums">
                  <div className="flex flex-wrap items-baseline justify-between gap-1">
                    <span>
                      CDI:{" "}
                      {cdiDisplay
                        ? `${cdiDisplay.percent.toFixed(2).replace(".", ",")}%`
                        : "Indisponível"}
                    </span>
                    {cdiDisplay && (
                      <span className="text-[0.68rem] font-normal text-muted-foreground">
                        {cdiDisplay.fromDate} a {cdiDisplay.toDate}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-1">
                    <span>
                      IPCA:{" "}
                      {ipcaDisplay
                        ? `${ipcaDisplay.percent.toFixed(2).replace(".", ",")}%`
                        : "Indisponível"}
                    </span>
                    {ipcaDisplay && (
                      <span className="text-[0.68rem] font-normal text-muted-foreground">
                        {ipcaDisplay.fromDate} a {ipcaDisplay.toDate}
                      </span>
                    )}
                  </div>
                </dd>
                <p className="mt-1 text-[0.72rem] leading-relaxed text-muted-foreground">
                  {benchmarks.available
                    ? "Cada índice exibe seu próprio intervalo mensal oficial."
                    : "Consulta pública ao BCB SGS indisponível no momento."}
                </p>
              </div>
            </dl>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {analytics.returnLimitationNote}
              {analytics.closedPositions > 0 &&
                ` ${analytics.closedPositions} posição(ões) encerrada(s) excluída(s) do saldo ativo.`}
              {analytics.staleOrUnavailablePositions > 0 &&
                ` ${analytics.staleOrUnavailablePositions} posição(ões) sem saldo disponível ou de catálogo anterior fora do total.`}
            </p>

            {analytics.evolution.some(
              (pt) => pt.cumulativeNetCapital !== null,
            ) && (
              <FinanceChart
                title="Patrimônio observado vs. capital líquido aportado"
                variant="line"
                series={[
                  { label: "Patrimônio" },
                  { label: "Capital aportado" },
                ]}
                rows={analytics.evolution.map((pt) => ({
                  label: pt.dateIso.split("-").reverse().slice(0, 2).join("/"),
                  values: [pt.patrimony, pt.cumulativeNetCapital ?? "0"],
                }))}
              />
            )}

            <NanceInsight
              title={
                analytics.concentration.level === "concentrated" &&
                analytics.concentration.topAsset
                  ? `Carteira concentrada em ${analytics.concentration.topAsset.name}`
                  : "Análise informativa da carteira"
              }
              summary={
                analytics.concentration.level === "concentrated" &&
                analytics.concentration.topAsset
                  ? `Seu maior ativo concentra ${analytics.concentration.topAsset.percent}% da posição em reais, com ${analytics.liquidity.confirmedImmediatePercent}% em liquidez imediata confirmada.`
                  : `Você possui ${analytics.includedPositions} posições em reais com ${analytics.liquidity.confirmedImmediatePercent}% em liquidez imediata confirmada. Pergunte ao Nance sobre concentração, prazos e exposição.`
              }
              actions={[
                {
                  label: "Analisar carteira com o Nance",
                  prompt:
                    "Analise de forma informativa a composição, concentração, liquidez confirmada, exposição cambial e prazos dos meus investimentos atuais sem fazer recomendações de compra ou venda.",
                },
              ]}
            />
          </section>
        )}

        {!hidden && summary.included > 0 && (
          <section
            aria-labelledby="risco-liquidez-vencimentos"
            className="grid gap-4 lg:grid-cols-2"
          >
            <div className="workspace-panel space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="risco-liquidez-vencimentos"
                  className="text-base font-semibold tracking-tight"
                >
                  Concentração, liquidez e exposição
                </h2>
                <Badge tone={concentrationTone}>{concentrationLabel}</Badge>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-background/70 p-3">
                  <dt className="text-xs text-muted-foreground">Maior ativo</dt>
                  <dd className="mt-1 truncate font-semibold">
                    {analytics.concentration.topAsset
                      ? `${analytics.concentration.topAsset.percent}%`
                      : "—"}
                  </dd>
                  <p className="truncate text-[0.7rem] text-muted-foreground">
                    {analytics.concentration.topAsset?.name ?? "Indisponível"}
                  </p>
                </div>
                <div className="rounded-xl bg-background/70 p-3">
                  <dt className="text-xs text-muted-foreground">
                    Maior instituição
                  </dt>
                  <dd className="mt-1 truncate font-semibold">
                    {analytics.concentration.topInstitution
                      ? `${analytics.concentration.topInstitution.percent}%`
                      : "—"}
                  </dd>
                  <p className="truncate text-[0.7rem] text-muted-foreground">
                    {analytics.concentration.topInstitution?.name ??
                      "Indisponível"}
                  </p>
                </div>
              </dl>
              <div className="space-y-2 border-t border-border/70 pt-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    Liquidez imediata confirmada
                  </span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {displayMoney(
                      analytics.liquidity.confirmedImmediateAmount,
                      "BRL",
                    )}{" "}
                    ({analytics.liquidity.confirmedImmediatePercent}%)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    Resgatável informado (liquidez não confirmada)
                  </span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {displayMoney(
                      analytics.liquidity.potentiallyWithdrawableAmount,
                      "BRL",
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    No vencimento (confirmado)
                  </span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {displayMoney(
                      analytics.liquidity.confirmedAtMaturityAmount,
                      "BRL",
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    Condição de liquidez não informada
                  </span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {displayMoney(analytics.liquidity.uninformedAmount, "BRL")}
                  </span>
                </div>
                {analytics.foreignExposure.length > 0 && (
                  <div className="border-t border-border/60 pt-2">
                    <p className="font-medium text-foreground">
                      Exposição em moeda estrangeira (separada de BRL)
                    </p>
                    <ul className="mt-1 space-y-1 text-muted-foreground">
                      {analytics.foreignExposure.map((fx) => (
                        <li
                          key={fx.currency}
                          className="flex items-center justify-between gap-2"
                        >
                          <span>
                            {fx.currency} ({fx.count} posição(ões))
                          </span>
                          <span className="font-semibold text-foreground tabular-nums">
                            {displayMoney(fx.total, fx.currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            <div className="workspace-panel space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-tight">
                  Agenda de vencimentos
                </h2>
                <span className="text-xs text-muted-foreground">
                  {analytics.maturities.upcoming.length} com data futura
                </span>
              </div>
              <dl className="grid grid-cols-3 gap-2.5 text-center text-xs">
                <div className="rounded-xl bg-background/70 p-2.5">
                  <dt className="text-muted-foreground">Até 90 dias</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {displayMoney(
                      analytics.maturities.buckets.upTo90Days.amount,
                      "BRL",
                    )}
                  </dd>
                </div>
                <div className="rounded-xl bg-background/70 p-2.5">
                  <dt className="text-muted-foreground">Até 12 meses</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {displayMoney(
                      analytics.maturities.buckets.upTo12Months.amount,
                      "BRL",
                    )}
                  </dd>
                </div>
                <div className="rounded-xl bg-background/70 p-2.5">
                  <dt className="text-muted-foreground">+12 meses</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {displayMoney(
                      analytics.maturities.buckets.over12Months.amount,
                      "BRL",
                    )}
                  </dd>
                </div>
              </dl>
              {analytics.maturities.upcoming.length > 0 ? (
                <ul className="divide-y divide-border/70 border-t border-border/70 text-xs">
                  {analytics.maturities.upcoming.slice(0, 4).map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          {m.name}
                        </p>
                        <p className="truncate text-[0.7rem] text-muted-foreground">
                          {m.institution} · vence em {m.dueDateIso} (
                          {m.daysRemaining}d)
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {displayMoney(m.balance, "BRL")}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="border-t border-border/70 pt-3 text-xs text-muted-foreground">
                  Nenhuma posição com data de vencimento futura registrada pela
                  instituição.
                </p>
              )}
            </div>
          </section>
        )}

        {!hidden && summary.included > 0 && (
          <section aria-labelledby="distribuicao-carteira">
            <h2
              id="distribuicao-carteira"
              className="mb-3 text-lg font-semibold tracking-tight"
            >
              Distribuição do saldo em reais
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              <FinanceChart
                title="Por instituição"
                variant="bar"
                series={[{ label: "Saldo líquido" }]}
                rows={summary.byInstitution.map(({ name, total }) => ({
                  label: name,
                  values: [total],
                }))}
              />
              <FinanceChart
                title="Por classe"
                variant="bar"
                series={[{ label: "Saldo líquido" }]}
                rows={summary.byClass.map(({ name, total }) => ({
                  label: name,
                  values: [total],
                }))}
              />
            </div>
          </section>
        )}

        {hidden ? (
          <HiddenSimulatorNotice />
        ) : (
          <InvestmentSimulator
            initialBalance={summary.total ? Number(summary.total) : 0}
            cdi12mPercent={benchmarks.cdi12mPercent}
            ipca12mPercent={benchmarks.ipca12mPercent}
          />
        )}

        {connections.length ? (
          <section aria-labelledby="posicoes-carteira">
            <h2
              id="posicoes-carteira"
              className="mb-3 text-lg font-semibold tracking-tight"
            >
              Posições registradas
            </h2>
            <div
              className={
                connections.length > 1
                  ? "grid items-start gap-4 xl:grid-cols-2"
                  : "grid gap-4"
              }
            >
              {connections.map((connection) => {
                const { catalog, investments, name } = connection;
                const sourceState = connectionStatus(connection);
                const coverage =
                  catalog?.availability === "AVAILABLE" && catalog.catalogToken
                    ? "Catálogo consultado"
                    : catalog?.availability === "ERROR" ||
                        catalog?.availability === "UNAVAILABLE"
                      ? "Consulta de posições indisponível"
                      : "Cobertura de posições não confirmada";
                return (
                  <section key={connection.id} className={surface}>
                    <div className="px-5 py-4">
                      <div className="flex items-center gap-2.5">
                        <InstitutionBadge name={name} size="sm" />
                        <h3 className="text-base font-semibold tracking-tight wrap-anywhere">
                          {name}
                        </h3>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {coverage}
                        {catalog?.lastSuccessAt &&
                          ` · Última leitura em ${timestampLabel(catalog.lastSuccessAt)}`}
                        {sourceState && ` · ${sourceState}`}
                      </p>
                    </div>
                    {investments.length ? (
                      <ul className="divide-y divide-border border-t border-border">
                        {investments.map((position) => {
                          const catalogState = investmentCatalogState({
                            ...position,
                            catalog,
                          });
                          const detail = [
                            assetClass(position.type, position.subtype),
                            position.positionDate &&
                              civilDateLabel(position.positionDate),
                            catalogState === "previous" &&
                              "Registro de catálogo anterior",
                          ]
                            .filter(Boolean)
                            .join(" · ");
                          return (
                            <li key={position.id}>
                              <FinanceLink
                                href={`/app/investimentos/${position.id}`}
                                label={position.name ?? "Investimento sem nome"}
                                detail={detail}
                                measure={displayMoney(
                                  position.balance,
                                  position.currency,
                                )}
                              />
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="border-t border-border px-5 py-4 text-sm text-muted-foreground">
                        Nenhuma posição registrada nesta conexão.
                      </p>
                    )}
                  </section>
                );
              })}
            </div>
          </section>
        ) : (
          <Notice title="Nenhuma posição registrada">
            As posições aparecem aqui após a importação de uma conexão com
            cobertura de investimentos.
          </Notice>
        )}
      </div>
    </>
  );
}
