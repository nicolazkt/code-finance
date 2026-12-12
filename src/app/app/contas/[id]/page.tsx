import { notFound } from "next/navigation";
import Link from "next/link";
import { readExperiencePreferences } from "../../experience-preferences";
import { MaskedValue, moneyVisibility } from "../../money-visibility";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { AccountRenameForm } from "@/components/workspace/account-rename-form";
import { FinancialForm } from "@/components/workspace/financial-form";
import {
  BackLink,
  Facts,
  Field,
  fieldStyle,
  surface,
  textLink,
} from "@/components/workspace/financial-ui";
import { InstitutionBadge } from "@/components/workspace/institution-badge";
import { PageHeading } from "@/components/workspace/page-parts";
import { ObservedHistory } from "@/components/workspace/observed-history";
import { observedPositionSeries } from "@/domain/finance/asset-observations.mts";
import {
  accountSubtypeLabel,
  accountTypeLabel,
} from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  assetHistoryPeriod,
  readAccountObservations,
} from "@/server/data/dashboard-observations.mts";
import {
  accountDisplayName,
  getAccount,
  institutionName,
} from "@/server/data/financial-workspace.mts";
import { resourceId } from "@/validation/financial-workspace.mts";
import { saveBalanceInvestmentTreatment } from "./wealth-actions";

export const metadata = { title: "Detalhes da conta | Code Finance" };

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ history?: string | string[] }>;
}) {
  const access = await requireFinancialAccess();
  const id = resourceId.safeParse((await params).id);
  if (!id.success) notFound();
  const [row, { hidden }, filters] = await Promise.all([
    financialRead(getAccount(access.db, access.id, id.data, false)),
    readExperiencePreferences(access.id),
    searchParams,
  ]);
  if (!row) notFound();
  const displayMoney = moneyVisibility(hidden);
  const period = assetHistoryPeriod(filters.history);
  const snapshots =
    !hidden && row.type === "BANK"
      ? await financialRead(
          readAccountObservations(access.db, access.id, id.data, period),
        )
      : [];

  return (
    <>
      <BackLink href="/app/contas">Contas</BackLink>
      <div className="mb-4 space-y-3">
        <div className="flex items-center gap-3.5">
          <InstitutionBadge name={institutionName(row.connection)} size="lg" />
          <PageHeading
            title={accountDisplayName(row)}
            description={institutionName(row.connection)}
          />
        </div>
        <AccountRenameForm
          accountId={row.id}
          currentDisplayName={row.displayName}
          originalName={row.name}
          kind="account"
        />
      </div>
      <section className={surface + " p-5 sm:p-6"} aria-label="Dados da conta">
        <p className="text-sm text-muted-foreground">Saldo informado</p>
        <p className="my-3 text-3xl font-semibold tracking-tight wrap-anywhere sm:text-4xl">
          {hidden ? (
            <MaskedValue />
          ) : (
            <AnimatedNumber
              value={row.balance?.toString() ?? null}
              currency={row.currency}
              format="currency"
              unavailable="text"
            />
          )}
        </p>
        <div className="mt-5 border-t border-border pt-5">
          <Facts
            entries={[
              ["Tipo", accountTypeLabel(row.type)],
              ["Subtipo", accountSubtypeLabel(row.subtype)],
              ["Moeda", row.currency],
              [
                "Saldo automaticamente investido",
                displayMoney(row.automaticallyInvestedBalance, row.currency),
              ],
              [
                "Limite de cheque especial contratado",
                displayMoney(row.overdraftContractedLimit, row.currency),
              ],
              [
                "Cheque especial utilizado",
                displayMoney(row.overdraftUsedLimit, row.currency),
              ],
              [
                "Cheque especial não contratado",
                displayMoney(row.unarrangedOverdraftAmount, row.currency),
              ],
            ]}
          />
        </div>
      </section>
      {row.type === "BANK" && (
        <div className="mt-5">
          <ObservedHistory
            title="Saldo observado"
            description="Saldos registrados para esta conta nas sincronizações."
            empty="Nenhum saldo na moeda desta conta foi observado no período."
            hidden={hidden}
            points={observedPositionSeries(snapshots, row.currency)}
            currency={row.currency ?? undefined}
            path={`/app/contas/${row.id}`}
            period={period}
          />
        </div>
      )}
      {row.type === "BANK" && (
        <section
          aria-labelledby="tratamento-saldo-titulo"
          className={surface + " mt-4 p-5 sm:p-6"}
        >
          <h2
            id="tratamento-saldo-titulo"
            className="text-lg font-semibold tracking-tight"
          >
            Tratamento do saldo no patrimônio
          </h2>
          <p
            id="tratamento-saldo-ajuda"
            className="mt-2 mb-4 max-w-prose text-sm leading-relaxed text-muted-foreground"
          >
            Confira no extrato da instituição se o saldo da conta incorpora as
            posições de investimento desta conexão. Se apenas parte das posições
            estiver incluída ou se houver dúvida, mantenha a opção desconhecida.
          </p>
          <FinancialForm
            action={saveBalanceInvestmentTreatment.bind(null, row.id)}
            label="Salvar tratamento do saldo"
          >
            <div className="max-w-md">
              <Field label="Relação do saldo com os investimentos">
                <select
                  aria-describedby="tratamento-saldo-ajuda"
                  className={fieldStyle}
                  name="treatment"
                  defaultValue={row.balanceInvestmentTreatment ?? ""}
                >
                  <option value="">Desconhecida</option>
                  <option value="INCLUDES">
                    Inclui todas as posições desta conexão
                  </option>
                  <option value="EXCLUDES">
                    Exclui as posições desta conexão
                  </option>
                </select>
              </Field>
            </div>
          </FinancialForm>
        </section>
      )}
      <Link
        href={`/app/transacoes?account=${row.id}`}
        className={"mt-4 " + textLink}
      >
        Ver movimentações desta conta
      </Link>
    </>
  );
}
