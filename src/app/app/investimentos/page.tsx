import { readExperiencePreferences } from "../experience-preferences";
import { MaskedValue, moneyVisibility } from "../money-visibility";
import { AnimatedNumber } from "@/components/ui/animated-number";
import {
  FinanceLink,
  Notice,
  surface,
} from "@/components/workspace/financial-ui";
import { InstitutionBadge } from "@/components/workspace/institution-badge";
import { PageHeading } from "@/components/workspace/page-parts";
import { FinanceChart } from "@/components/workspace/finance-chart";
import {
  ObservationInstitutionPicker,
  ObservedHistory,
} from "@/components/workspace/observed-history";
import {
  investmentCatalogState,
  investmentPortfolio,
} from "@/domain/finance/investments.mts";
import {
  civilDateLabel,
  timestampLabel,
} from "@/domain/finance/presentation.mts";
import { currentBrazilianDay } from "@/domain/finance/values.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  assetHistoryPeriod,
  readInstitutionObservations,
} from "@/server/data/dashboard-observations.mts";
import { readInvestmentPortfolio } from "@/server/data/investment-workspace.mts";
import { assetClass, connectionStatus } from "./investment-labels";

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
    ({ id, name, availability, investments, catalog }) =>
      investments.map((position) => ({
        ...position,
        connectionId: id,
        institution: name,
        catalog,
        balance:
          ["EXPIRED", "ERROR", "UNAVAILABLE"].includes(availability) ||
          (position.positionDate && position.positionDate > today)
            ? null
            : position.balance,
      })),
  );
  const summary = investmentPortfolio(positions);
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
