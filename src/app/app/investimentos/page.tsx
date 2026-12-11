import {
  FinanceLink,
  Notice,
  surface,
} from "@/components/workspace/financial-ui";
import { PageHeading } from "@/components/workspace/page-parts";
import {
  investmentCatalogState,
  investmentPortfolio,
} from "@/domain/finance/investments.mts";
import {
  civilDateLabel,
  money,
  timestampLabel,
} from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import { readInvestmentPortfolio } from "@/server/data/investment-workspace.mts";
import { assetClass, connectionStatus } from "./investment-labels";

export const metadata = { title: "Investimentos | Code Finance" };

function Distribution({
  title,
  groups,
}: {
  title: string;
  groups: { name: string; total: string }[];
}) {
  return (
    <section className={surface}>
      <h3 className="px-5 py-4 text-base font-semibold tracking-tight">
        {title}
      </h3>
      <dl className="divide-y divide-border border-t border-border">
        {groups.map(({ name, total }) => (
          <div
            key={name}
            className="flex items-baseline justify-between gap-3 px-5 py-3 text-sm"
          >
            <dt className="min-w-0 wrap-anywhere">{name}</dt>
            <dd className="max-w-[50%] text-end font-mono wrap-anywhere tabular-nums">
              {money(total, "BRL")}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default async function InvestmentsPage() {
  const { db, id } = await requireFinancialAccess();
  const connections = await financialRead(readInvestmentPortfolio(db, id));
  const positions = connections.flatMap(({ name, investments, catalog }) =>
    investments.map((position) => ({
      ...position,
      institution: name,
      catalog,
    })),
  );
  const summary = investmentPortfolio(positions);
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
      <div className="grid gap-5">
        <section className={surface + " p-5 sm:p-6"}>
          <h2 className="text-sm font-medium text-muted-foreground">
            Saldo líquido disponível em reais
          </h2>
          <p className="mt-2 text-2xl leading-tight font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-4xl">
            {money(summary.total, "BRL")}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {summary.included > 0
              ? `Total parcial com ${summary.included} de ${positions.length} posições registradas.`
              : "Nenhum saldo líquido em reais disponível para compor o total."}
          </p>
          {(dateRange || summary.undated > 0) && (
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {dateRange && `${dateRange}. `}
              {summary.undated > 0 &&
                `${summary.undated} sem data de referência.`}
            </p>
          )}
        </section>

        {summary.included > 0 && (
          <section aria-labelledby="distribuicao-carteira">
            <h2
              id="distribuicao-carteira"
              className="mb-3 text-lg font-semibold tracking-tight"
            >
              Distribuição do saldo em reais
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              <Distribution
                title="Por instituição"
                groups={summary.byInstitution}
              />
              <Distribution title="Por classe" groups={summary.byClass} />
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
            <div className="grid gap-4">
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
                      <h3 className="text-base font-semibold tracking-tight wrap-anywhere">
                        {name}
                      </h3>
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
                                measure={money(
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
