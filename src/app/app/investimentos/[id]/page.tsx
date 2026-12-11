import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  BackLink,
  Facts,
  Notice,
  surface,
} from "@/components/workspace/financial-ui";
import { PageHeading } from "@/components/workspace/page-parts";
import { investmentCatalogState } from "@/domain/finance/investments.mts";
import {
  civilDateLabel,
  money,
  timestampLabel,
} from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import { institutionName } from "@/server/data/financial-workspace.mts";
import { readInvestment } from "@/server/data/investment-workspace.mts";
import { resourceId } from "@/validation/financial-workspace.mts";
import {
  assetClass,
  connectionStatus,
  investmentMovementLabel,
  positionStatus,
  quantityLabel,
  rateLabel,
} from "../investment-labels";

export const metadata = { title: "Posição de investimento | Code Finance" };

function InvestmentSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={surface + " p-5 sm:p-6"}>
      <h2 className="mb-4 text-lg font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

export default async function InvestmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const access = await requireFinancialAccess();
  const id = resourceId.safeParse((await params).id);
  if (!id.success) notFound();
  const position = await financialRead(
    readInvestment(access.db, access.id, id.data),
  );
  if (!position) notFound();

  const { connection, currency, movements, snapshots } = position;
  const catalog =
    connection.checkpoints.find(({ step }) => step === "INVESTMENTS") ?? null;
  const movementCoverage = connection.checkpoints.find(
    ({ step }) => step === "INVESTMENT_TRANSACTIONS",
  );
  const catalogState = investmentCatalogState({ ...position, catalog });
  const sourceState = connectionStatus(connection);
  const freshness = [
    sourceState,
    catalogState === "previous" && "Registro de catálogo anterior",
    catalogState === "incomplete" &&
      "O catálogo atual de posições está incompleto",
    catalogState === "unconfirmed" && "Cobertura de posições não confirmada",
    catalog?.lastSuccessAt &&
      `Última leitura do catálogo em ${timestampLabel(catalog.lastSuccessAt)}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <BackLink href="/app/investimentos">Investimentos</BackLink>
      <PageHeading
        title={position.name ?? "Investimento sem nome"}
        description={`${institutionName(connection)} · ${assetClass(position.type, position.subtype)}`}
      />
      <div className="grid gap-5">
        <InvestmentSection title="Posição informada">
          {freshness && (
            <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
              {freshness}
            </p>
          )}
          <Facts
            entries={[
              ["Saldo líquido", money(position.balance, currency)],
              ["Valor bruto", money(position.amount, currency)],
              [
                "Valor originalmente aplicado",
                money(position.amountOriginal, currency),
              ],
              [
                "Disponível para resgate",
                money(position.amountWithdrawal, currency),
              ],
              ["Prazo de liquidez", "Indisponível"],
              ["Quantidade", quantityLabel(position.quantity)],
              ["Preço unitário", money(position.unitPrice, currency)],
              ["Data da posição", civilDateLabel(position.positionDate)],
              ["Data de compra", civilDateLabel(position.purchaseDate)],
              ["Data de emissão", civilDateLabel(position.issueDate)],
              ["Vencimento", civilDateLabel(position.dueDate)],
              ["Emissor informado", position.issuer],
              ["Situação informada", positionStatus(position.status)],
            ]}
          />
        </InvestmentSection>

        <div className="grid gap-5 lg:grid-cols-2">
          <InvestmentSection title="Remuneração contratada">
            <Facts
              entries={[
                ["Indexador", position.indexer],
                ["Taxa contratada", rateLabel(position.contractedRate)],
                ["Taxa fixa anual", rateLabel(position.fixedAnnualRate)],
              ]}
            />
          </InvestmentSection>
          <InvestmentSection title="Rentabilidade informada">
            <Facts
              entries={[
                [
                  "Resultado líquido acumulado",
                  money(position.amountProfit, currency),
                ],
                ["Rentabilidade anual", rateLabel(position.observedAnnualRate)],
                ["Último mês", rateLabel(position.observedMonthlyRate)],
                [
                  "Últimos 12 meses",
                  rateLabel(position.observedTwelveMonthRate),
                ],
              ]}
            />
          </InvestmentSection>
        </div>

        {movements.length > 0 ? (
          <section className={surface}>
            <div className="px-5 py-4 sm:px-6">
              <h2 className="text-lg font-semibold tracking-tight">
                Movimentações importadas
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Cobertura parcial da fonte.
                {movementCoverage?.throughDate &&
                  ` Último período consultado até ${civilDateLabel(movementCoverage.throughDate)}.`}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Os valores brutos e líquidos referem-se à operação inteira.
                Rendimentos são exibidos quando a fonte os identifica.
              </p>
            </div>
            <ul className="divide-y divide-border border-t border-border">
              {movements.map((movement) => (
                <li key={movement.id} className="px-5 py-4 sm:px-6">
                  <h3 className="text-sm font-semibold">
                    {investmentMovementLabel(
                      movement.originalType,
                      movement.classification,
                    )}
                  </h3>
                  <p className="mt-1 mb-3 text-xs text-muted-foreground">
                    {civilDateLabel(movement.movementDate)}
                    {movement.movementType === "CREDIT" &&
                      " · Entrada na posição"}
                    {movement.movementType === "DEBIT" && " · Saída da posição"}
                  </p>
                  <Facts
                    entries={[
                      [
                        "Valor bruto da operação",
                        money(movement.amount, movement.currency),
                      ],
                      [
                        "Valor líquido da operação",
                        money(movement.netAmount, movement.currency),
                      ],
                      ["Liquidação", civilDateLabel(movement.tradeDate)],
                      ["Quantidade", quantityLabel(movement.quantity)],
                      [
                        "Preço unitário",
                        money(movement.unitPrice, movement.currency),
                      ],
                      ["Taxa acordada", rateLabel(movement.agreedRate)],
                      [
                        "Percentual do indexador",
                        rateLabel(movement.indexerPercentage),
                      ],
                    ]}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <Notice title="Nenhuma movimentação registrada">
            {movementCoverage?.availability === "ERROR" ||
            movementCoverage?.availability === "UNAVAILABLE"
              ? "A consulta de movimentações está indisponível."
              : "A cobertura do histórico depende da fonte e do período consultado."}
          </Notice>
        )}

        {snapshots.length > 0 ? (
          <section className={surface}>
            <div className="px-5 py-4 sm:px-6">
              <h2 className="text-lg font-semibold tracking-tight">
                Histórico observado
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Saldos registrados nos dias em que houve observação.
              </p>
            </div>
            <ul className="divide-y divide-border border-t border-border">
              {snapshots.map((snapshot) => (
                <li key={snapshot.id} className="px-5 py-4 sm:px-6">
                  <h3 className="mb-3 text-sm font-semibold">
                    Observação de {civilDateLabel(snapshot.observedOn)}
                  </h3>
                  <Facts
                    entries={[
                      [
                        "Saldo líquido",
                        money(snapshot.balance, snapshot.currency),
                      ],
                      [
                        "Valor bruto",
                        money(snapshot.amount, snapshot.currency),
                      ],
                      [
                        "Data da posição",
                        civilDateLabel(snapshot.positionDate),
                      ],
                    ]}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <Notice title="Nenhuma observação histórica registrada">
            O histórico depende das posições observadas pela sincronização.
          </Notice>
        )}
      </div>
    </>
  );
}
