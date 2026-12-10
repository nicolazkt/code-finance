import { notFound } from "next/navigation";
import Link from "next/link";
import {
  BackLink,
  Facts,
  surface,
  textLink,
} from "@/components/workspace/financial-ui";
import { PageHeading } from "@/components/workspace/page-parts";
import {
  accountSubtypeLabel,
  accountTypeLabel,
  money,
} from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  getAccount,
  institutionName,
} from "@/server/data/financial-workspace.mts";
import { resourceId } from "@/validation/financial-workspace.mts";

export const metadata = { title: "Detalhes da conta | Code Finance" };

export default async function AccountPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const access = await requireFinancialAccess();
  const id = resourceId.safeParse((await params).id);
  if (!id.success) notFound();
  const row = await financialRead(
    getAccount(access.db, access.id, id.data, false),
  );
  if (!row) notFound();

  return (
    <>
      <BackLink href="/app/contas">Contas</BackLink>
      <PageHeading
        title={row.name ?? "Conta sem nome"}
        description={institutionName(row.connection)}
      />
      <section className={surface + " p-5 sm:p-6"} aria-label="Dados da conta">
        <p className="text-sm text-muted-foreground">Saldo informado</p>
        <p className="my-3 text-3xl font-semibold tracking-tight wrap-anywhere sm:text-4xl">
          {money(row.balance, row.currency)}
        </p>
        <div className="mt-5 border-t border-border pt-5">
          <Facts
            entries={[
              ["Tipo", accountTypeLabel(row.type)],
              ["Subtipo", accountSubtypeLabel(row.subtype)],
              ["Moeda", row.currency],
              [
                "Saldo automaticamente investido",
                money(row.automaticallyInvestedBalance, row.currency),
              ],
              [
                "Limite de cheque especial contratado",
                money(row.overdraftContractedLimit, row.currency),
              ],
              [
                "Cheque especial utilizado",
                money(row.overdraftUsedLimit, row.currency),
              ],
              [
                "Cheque especial não contratado",
                money(row.unarrangedOverdraftAmount, row.currency),
              ],
            ]}
          />
        </div>
      </section>
      <Link
        href={`/app/transacoes?account=${row.id}`}
        className={"mt-4 " + textLink}
      >
        Ver movimentações desta conta
      </Link>
    </>
  );
}
