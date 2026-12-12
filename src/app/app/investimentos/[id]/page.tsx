import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { readExperiencePreferences } from "../../experience-preferences";
import { moneyVisibility, valueVisibility } from "../../money-visibility";
import { FinancialForm } from "@/components/workspace/financial-form";
import {
  BackLink,
  Facts,
  Field,
  Notice,
  fieldStyle,
  surface,
} from "@/components/workspace/financial-ui";
import { InstitutionBadge } from "@/components/workspace/institution-badge";
import { PageHeading } from "@/components/workspace/page-parts";
import { updateInvestmentLiquidity } from "../../finance-actions";
import { ObservedHistory } from "@/components/workspace/observed-history";
import { observedPositionSeries } from "@/domain/finance/asset-observations.mts";
import { investmentCatalogState } from "@/domain/finance/investments.mts";
import {
  civilDateLabel,
  timestampLabel,
} from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import { assetHistoryPeriod } from "@/server/data/dashboard-observations.mts";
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
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ history?: string | string[] }>;
}) {
  const access = await requireFinancialAccess();
  const id = resourceId.safeParse((await params).id);
  if (!id.success) notFound();
  const period = assetHistoryPeriod((await searchParams).history);
  const [position, { hidden }] = await Promise.all([
    financialRead(readInvestment(access.db, access.id, id.data, period)),
    readExperiencePreferences(access.id),
  ]);
  if (!position) notFound();
  const money = moneyVisibility(hidden);
  const quantity = (value: Parameters<typeof quantityLabel>[0]) =>
    valueVisibility(hidden, quantityLabel(value));
  const rate = (value: Parameters<typeof rateLabel>[0]) =>
    valueVisibility(hidden, rateLabel(value));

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
      <div className="mb-4 flex items-center gap-3.5">
        <InstitutionBadge name={institutionName(connection)} size="lg" />
        <PageHeading
          title={position.name ?? "Investimento sem nome"}
          description={`${institutionName(connection)} · ${assetClass(position.type, position.subtype)}`}
        />
      </div>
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
              [
                "Condição de liquidez",
                position.liquidityCondition === "IMMEDIATE"
                  ? "Liquidez imediata confirmada"
                  : position.liquidityCondition === "REDEEMABLE"
                    ? "Potencialmente resgatável (confirmada)"
                    : position.liquidityCondition === "LOCKED"
                      ? "Bloqueado / em carência (confirmada)"
                      : "Não confirmada",
              ],
              ["Quantidade", quantity(position.quantity)],
              ["Preço unitário", money(position.unitPrice, currency)],
              ["Data da posição", civilDateLabel(position.positionDate)],
              ["Data de compra", civilDateLabel(position.purchaseDate)],
              ["Data de emissão", civilDateLabel(position.issueDate)],
              ["Vencimento", civilDateLabel(position.dueDate)],
              ["Emissor informado", position.issuer],
              ["Situação informada", positionStatus(position.status)],
            ]}
          />
          <div className="mt-5 border-t border-border pt-4">
            <h3 className="mb-1 text-sm font-semibold">
              Confirmar condição de liquidez (opcional)
            </h3>
            <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
              Uma data de vencimento futura não comprova bloqueio em CDBs com
              liquidez diária, assim como o valor para resgate não garante D+0.
              Se desejar, confirme a liquidez desta posição para a reserva
              financeira — sua escolha é preservada nas sincronizações.
            </p>
            <FinancialForm
              action={updateInvestmentLiquidity}
              label="Salvar condição de liquidez"
            >
              <input type="hidden" name="id" value={position.id} />
              <Field label="Liquidez desta posição">
                <select
                  name="liquidityCondition"
                  className={fieldStyle}
                  defaultValue={position.liquidityCondition ?? "UNKNOWN"}
                  key={position.liquidityCondition ?? "UNKNOWN"}
                >
                  <option value="UNKNOWN">
                    Não confirmada (usar regra conservadora)
                  </option>
                  <option value="IMMEDIATE">
                    Liquidez imediata (resgate diário D+0)
                  </option>
                  <option value="REDEEMABLE">
                    Potencialmente resgatável (prazo D+1 ou superior)
                  </option>
                  <option value="LOCKED">
                    Bloqueado / carência até o vencimento
                  </option>
                </select>
              </Field>
            </FinancialForm>
          </div>
        </InvestmentSection>

        <ObservedHistory
          title="Histórico observado"
          description="Posições líquidas registradas nas sincronizações para este ativo."
          empty="Nenhuma posição na moeda deste ativo foi observada no período."
          hidden={hidden}
          points={hidden ? [] : observedPositionSeries(snapshots, currency)}
          currency={currency ?? undefined}
          path={`/app/investimentos/${position.id}`}
          period={period}
        />

        <div className="grid gap-5 lg:grid-cols-2">
          <InvestmentSection title="Remuneração contratada">
            <Facts
              entries={[
                ["Indexador", valueVisibility(hidden, position.indexer)],
                ["Taxa contratada", rate(position.contractedRate)],
                ["Taxa fixa anual", rate(position.fixedAnnualRate)],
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
                ["Rentabilidade anual", rate(position.observedAnnualRate)],
                ["Último mês", rate(position.observedMonthlyRate)],
                ["Últimos 12 meses", rate(position.observedTwelveMonthRate)],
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
                      ["Quantidade", quantity(movement.quantity)],
                      [
                        "Preço unitário",
                        money(movement.unitPrice, movement.currency),
                      ],
                      ["Taxa acordada", rate(movement.agreedRate)],
                      [
                        "Percentual do indexador",
                        rate(movement.indexerPercentage),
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

        {!hidden && snapshots.length > 0 && (
          <details className={surface}>
            <summary className="flex min-h-11 cursor-pointer items-center rounded-xl px-5 py-4 text-sm font-semibold text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring sm:px-6">
              Ver registros da posição
            </summary>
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
          </details>
        )}
      </div>
    </>
  );
}
