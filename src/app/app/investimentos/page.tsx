import { readExperiencePreferences } from "../experience-preferences";
import { MaskedValue } from "../money-visibility";
import { Notice } from "@/components/workspace/financial-ui";
import { PageHeading } from "@/components/workspace/page-parts";
import {
  estimateCdbRetrospective,
  hasEligibleCdbForEstimation,
} from "@/domain/finance/cdb-retrospective.mts";
import { analyzeInvestmentsPortfolio } from "@/domain/finance/investments-analytics.mts";
import {
  formatIsoBr,
  resolveInvestmentsPeriod,
  sliceInvestmentHistoryForPeriod,
} from "@/domain/finance/investments-period.mts";
import {
  investmentCatalogState,
  investmentPortfolio,
} from "@/domain/finance/investments.mts";
import {
  civilDateLabel,
  money,
  timestampLabel,
} from "@/domain/finance/presentation.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
} from "@/domain/finance/values.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import { readInstitutionObservations } from "@/server/data/dashboard-observations.mts";
import {
  readInvestmentCalibrationSnapshots,
  readInvestmentPortfolio,
} from "@/server/data/investment-workspace.mts";
import {
  readDailyCdiSeries,
  readMarketBenchmarks,
} from "@/server/data/market-benchmarks.mts";
import { assetClass, connectionStatus } from "./investment-labels";
import { HiddenSimulatorNotice } from "./investment-simulator";
import { InvestmentsWorkspace } from "./investments-workspace";

export const metadata = { title: "Investimentos | Code Finance" };

export default async function InvestmentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    institution?: string | string[];
    periodo?: string | string[];
    inicio?: string | string[];
    fim?: string | string[];
    history?: string | string[];
    estimativa?: string | string[];
  }>;
}) {
  const { db, id } = await requireFinancialAccess();
  const [{ hidden }, filters] = await Promise.all([
    readExperiencePreferences(id),
    searchParams,
  ]);

  // Strict privacy guard on the server: when values are hidden, short-circuit BEFORE
  // reading portfolio, observations, calibration snapshots, or daily CDI series.
  if (hidden) {
    return (
      <>
        <PageHeading
          title="Investimentos"
          description="Patrimônio investido, carteira e análises."
        />
        <div className="space-y-4">
          <section className="wealth-hero rounded-[1.5rem] border border-overview-border/70 p-5 text-overview-text sm:p-6">
            <p className="text-xs font-medium tracking-wide text-overview-muted uppercase">
              Total investido
            </p>
            <p className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              <MaskedValue />
            </p>
            <p className="mt-3 text-xs text-overview-muted">
              Mostre os valores no menu superior para visualizar gráficos,
              carteira e análises de investimentos.
            </p>
          </section>
          <HiddenSimulatorNotice />
        </div>
      </>
    );
  }

  const connections = await financialRead(readInvestmentPortfolio(db, id));
  const today = currentBrazilianDay();
  const todayIso = isoDay(today);
  const universalPeriod = resolveInvestmentsPeriod(filters, today);
  const rawEstimativa = Array.isArray(filters.estimativa)
    ? filters.estimativa[0]
    : filters.estimativa;
  const estimationEnabled = rawEstimativa === "1";
  const institutions = connections
    .filter(({ source }) => source === "PLUGGY" || source === "FIXTURE")
    .map(({ id: connId, name }) => ({ id: connId, label: name }));
  const institution = institutions.find(
    ({ id: connectionId }) => connectionId === filters.institution,
  );
  const history = await financialRead(
    readInstitutionObservations(
      db,
      id,
      institution
        ? [institution.id]
        : institutions.map(({ id: connectionId }) => connectionId),
      "INVESTMENTS",
      "all",
    ),
  );
  const positions = connections.flatMap(
    ({
      id: connId,
      name,
      availability,
      investments,
      catalog,
      movementCheckpoints,
    }) =>
      investments.map((position) => {
        const movCp = movementCheckpoints.get(position.id);
        const throughIso = movCp?.throughDate
          ? isoDay(movCp.throughDate)
          : null;
        const fromIso = movCp?.throughDate
          ? isoDay(addDays(movCp.throughDate, -365))
          : null;
        return {
          ...position,
          connectionId: connId,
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

  const scopedPositions = institution
    ? positions.filter(({ connectionId }) => connectionId === institution.id)
    : positions;
  const summary = investmentPortfolio(scopedPositions);
  const allHistoryPoints = (history?.points ?? []).map((pt) => ({
    dateIso: pt.day,
    totalBalance: pt.value,
  }));
  const brlMovementDatesIso = scopedPositions.flatMap((p) =>
    (p.movements ?? [])
      .filter((m) => !m.currency || m.currency.toUpperCase() === "BRL")
      .map((m) => isoDay(m.movementDate)),
  );
  const slicedHistory = sliceInvestmentHistoryForPeriod(
    allHistoryPoints,
    universalPeriod,
    brlMovementDatesIso,
  );
  const historyPoints = slicedHistory.points;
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
    isPeriodScoped: universalPeriod.key !== "all",
  });

  const observedCoverageLabel =
    slicedHistory.observedFromIso && slicedHistory.observedToIso
      ? slicedHistory.observedFromIso === slicedHistory.observedToIso
        ? formatIsoBr(slicedHistory.observedFromIso)
        : `${formatIsoBr(slicedHistory.observedFromIso)} a ${formatIsoBr(slicedHistory.observedToIso)}`
      : null;

  const calculatedRangeLabel = analytics.returnWindow
    ? `${formatIsoBr(analytics.returnWindow.fromIso)} a ${formatIsoBr(analytics.returnWindow.toIso)}`
    : null;

  const benchmarkWindow = universalPeriod.fromIso
    ? { fromIso: universalPeriod.fromIso, toIso: universalPeriod.toIso }
    : (analytics.returnWindow ??
      (slicedHistory.observedFromIso && slicedHistory.observedToIso
        ? {
            fromIso: slicedHistory.observedFromIso,
            toIso: slicedHistory.observedToIso,
          }
        : undefined));
  const hasEligibleCdb = hasEligibleCdbForEstimation(scopedPositions);

  // Lazy opt-in loading: ONLY fetch calibration snapshots and BCB SGS 12 daily CDI
  // when the user explicitly activates `?estimativa=1` AND at least one CDB is eligible.
  const shouldLoadEstimation = estimationEnabled && hasEligibleCdb;
  const eligibleCdbPositions = shouldLoadEstimation
    ? scopedPositions.filter((p) => hasEligibleCdbForEstimation([p]))
    : [];
  const earliestCdbStartIso = shouldLoadEstimation
    ? (eligibleCdbPositions
        .flatMap((p) => [
          ...(p.purchaseDate ? [isoDay(p.purchaseDate)] : []),
          ...p.movements.map((m) => isoDay(m.movementDate)),
        ])
        .sort()[0] ?? null)
    : null;

  const [benchmarks, dailyCdiRates, calibrationSnapshots] = await Promise.all([
    readMarketBenchmarks(benchmarkWindow),
    shouldLoadEstimation && earliestCdbStartIso
      ? readDailyCdiSeries(earliestCdbStartIso, todayIso)
      : Promise.resolve(null),
    shouldLoadEstimation && eligibleCdbPositions.length > 0
      ? financialRead(
          readInvestmentCalibrationSnapshots(
            db,
            id,
            eligibleCdbPositions.map((p) => p.id),
          ),
        )
      : Promise.resolve(null),
  ]);

  const estimatedRetrospective = shouldLoadEstimation
    ? estimateCdbRetrospective({
        positions: scopedPositions.map((p) => ({
          id: p.id,
          connectionId: p.connectionId,
          type: p.type,
          subtype: p.subtype,
          status: p.status,
          currency: p.currency,
          indexer: p.indexer,
          contractedRate: p.contractedRate,
          fixedAnnualRate: p.fixedAnnualRate,
          amountOriginal: p.amountOriginal,
          balance: p.balance,
          positionDate: p.positionDate,
          purchaseDate: p.purchaseDate,
          dueDate: p.dueDate,
          movementsWindow: p.movementsWindow,
          movements: p.movements,
          snapshots: calibrationSnapshots?.get(p.id) ?? [],
        })),
        dailyCdiRates,
        periodFromIso: universalPeriod.fromIso,
        periodToIso: universalPeriod.toIso,
      })
    : null;
  const cdiDisplay = benchmarks.cdiPeriod ?? benchmarks.cdi12m;
  const cdiScope: "period" | "12m" | null = benchmarks.cdiPeriod
    ? "period"
    : benchmarks.cdi12m
      ? "12m"
      : null;
  const ipcaDisplay = benchmarks.ipcaPeriod ?? benchmarks.ipca12m;
  const ipcaScope: "period" | "12m" | null = benchmarks.ipcaPeriod
    ? "period"
    : benchmarks.ipca12m
      ? "12m"
      : null;

  const dateRangeLabel =
    summary.dateFrom && summary.dateTo
      ? summary.dateFrom.getTime() === summary.dateTo.getTime()
        ? `Posições de ${civilDateLabel(summary.dateFrom)}`
        : `${civilDateLabel(summary.dateFrom)} a ${civilDateLabel(summary.dateTo)}`
      : null;

  const scopedConnections = institution
    ? connections.filter((c) => c.id === institution.id)
    : connections;

  const groups = scopedConnections.map((connection) => {
    const { catalog, investments, name } = connection;
    const sourceState = connectionStatus(connection);
    const coverageBase =
      catalog?.availability === "AVAILABLE" && catalog.catalogToken
        ? "Catálogo atualizado"
        : catalog?.availability === "ERROR" ||
            catalog?.availability === "UNAVAILABLE"
          ? "Consulta indisponível"
          : "Cobertura não confirmada";
    const coverageLabel = [
      coverageBase,
      catalog?.lastSuccessAt && timestampLabel(catalog.lastSuccessAt),
      sourceState,
    ]
      .filter(Boolean)
      .join(" · ");

    return {
      id: connection.id,
      name,
      coverageLabel,
      positions: investments.map((position) => {
        const catalogState = investmentCatalogState({
          ...position,
          catalog,
        });
        return {
          id: position.id,
          name: position.name ?? "Investimento sem nome",
          classLabel: assetClass(position.type, position.subtype),
          dateLabel: position.positionDate
            ? civilDateLabel(position.positionDate)
            : null,
          catalogNote: catalogState === "previous" ? "Catálogo anterior" : null,
          balanceLabel: money(position.balance, position.currency),
          currency: position.currency,
          performance: analytics.positionPerformance[position.id] ?? null,
        };
      }),
    };
  });

  return (
    <>
      <PageHeading
        title="Investimentos"
        description="Patrimônio investido, carteira e análises."
      />
      {connections.length === 0 ? (
        <Notice title="Nenhuma posição registrada">
          As posições aparecem aqui após a importação de uma conexão com
          cobertura de investimentos.
        </Notice>
      ) : (
        <InvestmentsWorkspace
          period={universalPeriod}
          todayIso={todayIso}
          observedCoverageLabel={observedCoverageLabel}
          calculatedRangeLabel={calculatedRangeLabel}
          usedOpeningAnchor={slicedHistory.usedOpeningAnchor}
          selectedInstitutionId={institution?.id ?? null}
          selectedInstitutionLabel={institution?.label ?? null}
          institutions={institutions}
          totalBalance={summary.total}
          includedPositions={summary.included}
          totalPositions={scopedPositions.length}
          dateRangeLabel={dateRangeLabel}
          undatedCount={summary.undated}
          capitalSource={analytics.capitalSource}
          netInvestedCapital={analytics.netInvestedCapital}
          originalCapitalTotal={analytics.originalCapitalTotal}
          originalCapitalCoverageCount={analytics.originalCapitalCoverageCount}
          periodNetFlows={analytics.periodNetFlows}
          returnWindow={analytics.returnWindow}
          nominalGain={analytics.nominalGain}
          returnPercent={analytics.returnPercent}
          returnMethodology={analytics.returnMethodology}
          returnLimitationNote={analytics.returnLimitationNote}
          closedPositions={analytics.closedPositions}
          staleOrUnavailablePositions={analytics.staleOrUnavailablePositions}
          evolution={analytics.evolution}
          monthlyGains={analytics.monthlyGains}
          monthlyGainsGaps={analytics.monthlyGainsGaps}
          hasEligibleCdb={hasEligibleCdb}
          estimationEnabled={estimationEnabled}
          estimatedRetrospective={estimatedRetrospective}
          cdi={cdiDisplay}
          cdiScope={cdiScope}
          ipca={ipcaDisplay}
          ipcaScope={ipcaScope}
          cdi12mPercent={benchmarks.cdi12mPercent}
          ipca12mPercent={benchmarks.ipca12mPercent}
          byClass={analytics.byClass}
          byInstitution={analytics.byInstitution}
          concentration={analytics.concentration}
          liquidity={analytics.liquidity}
          maturities={analytics.maturities}
          foreignExposure={analytics.foreignExposure}
          groups={groups}
        />
      )}
    </>
  );
}
