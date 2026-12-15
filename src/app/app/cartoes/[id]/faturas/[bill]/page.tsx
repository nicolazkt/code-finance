import { notFound } from "next/navigation";
import Link from "next/link";
import { readExperiencePreferences } from "../../../../experience-preferences";
import { moneyVisibility } from "../../../../money-visibility";
import { Badge } from "@/components/ui/badge";
import {
  BackLink,
  Facts,
  FinanceLink,
  Notice,
  surface,
  textLink,
} from "@/components/workspace/financial-ui";
import { InstitutionBadge } from "@/components/workspace/institution-badge";
import { PageHeading } from "@/components/workspace/page-parts";
import { resolveCreditCardBillStatus } from "@/domain/finance/credit-card-bills.mts";
import { civilDateLabel } from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  accountDisplayName,
  readBill,
} from "@/server/data/financial-workspace.mts";
import { resourceId } from "@/validation/financial-workspace.mts";

export const metadata = { title: "Fatura | Code Finance" };

export default async function BillPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; bill: string }>;
  searchParams: Promise<{ after?: string | string[] }>;
}) {
  const access = await requireFinancialAccess();
  const raw = await params;
  const id = resourceId.safeParse(raw.id);
  const billId = resourceId.safeParse(raw.bill);
  const after = resourceId.safeParse((await searchParams).after);
  if (!id.success || !billId.success) notFound();
  const [data, { hidden }] = await Promise.all([
    financialRead(
      readBill(access.db, access.id, id.data, billId.data, after.data),
    ),
    readExperiencePreferences(access.id),
  ]);
  if (!data) notFound();
  const money = moneyVisibility(hidden);
  const { bill, periods, rows, next } = data;
  const root = `/app/cartoes/${id.data}`;
  const index = periods.findIndex((item) => item.id === bill.id);
  const billStatus = resolveCreditCardBillStatus({
    dueDate: bill.dueDate,
    closeDate: bill.closeDate,
    totalAmount: bill.totalAmount,
    minimumPayment: bill.minimumPayment,
    currency: bill.currency,
    payments: bill.payments,
  });
  return (
    <>
      <BackLink href={root}>{accountDisplayName(bill.account)}</BackLink>
      <div className="mb-2 flex items-center gap-2.5">
        <InstitutionBadge
          name={bill.account.connection.institution}
          size="sm"
        />
        <span className="text-sm font-medium text-muted-foreground">
          {accountDisplayName(bill.account)}
        </span>
      </div>
      <PageHeading
        title="Fatura"
        description="Fatura disponibilizada pela instituição. O estado de pagamento depende dos dados da fonte."
      />
      <nav
        className="mb-4 flex flex-wrap gap-2"
        aria-label="Períodos da fatura"
      >
        {periods[index + 1] && (
          <Link
            className={textLink}
            href={`${root}/faturas/${periods[index + 1].id}`}
          >
            Fatura anterior
          </Link>
        )}
        {periods[index - 1] && (
          <Link
            className={textLink}
            href={`${root}/faturas/${periods[index - 1].id}`}
          >
            Fatura seguinte
          </Link>
        )}
      </nav>
      <div className="grid gap-5">
        <section className={surface + " p-5"} aria-label="Resumo da fatura">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Total informado</p>
            <Badge tone={billStatus.tone}>{billStatus.label}</Badge>
          </div>
          <p className="mt-2 text-3xl font-semibold tracking-tight wrap-anywhere tabular-nums">
            {money(bill.totalAmount, bill.currency)}
          </p>
          <p className="mt-1.5 mb-5 text-xs text-muted-foreground">
            {billStatus.explanation}
          </p>
          <Facts
            entries={[
              ["Situação", billStatus.label],
              ["Vencimento", civilDateLabel(bill.dueDate)],
              ["Fechamento", civilDateLabel(bill.closeDate)],
              ["Pagamento mínimo", money(bill.minimumPayment, bill.currency)],
            ]}
          />
        </section>
        <section className={surface + " p-5"}>
          <h2 className="text-lg font-semibold">Pagamentos registrados</h2>
          {bill.payments.length ? (
            <ul className="mt-2 divide-y divide-border">
              {bill.payments.map((payment, i) => (
                <li
                  key={i}
                  className="flex flex-wrap justify-between gap-2 py-3 text-sm"
                >
                  <span>
                    {civilDateLabel(payment.paymentDate)}
                    {payment.paymentMode && " · " + payment.paymentMode}
                  </span>
                  <span className="font-mono">
                    {money(payment.amount, payment.currency)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Nenhum pagamento recebido da fonte. O estado de pagamento é
              desconhecido.
            </p>
          )}
        </section>
        {rows.length > 0 ? (
          <section className={surface}>
            <div className="px-5 py-4">
              <h2 className="text-lg font-semibold">Lançamentos associados</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Inclui somente lançamentos vinculados à fatura nos dados
                importados.
              </p>
            </div>
            <ul className="divide-y divide-border border-t border-border">
              {rows.map((row) => (
                <li key={row.id}>
                  <FinanceLink
                    href={`/app/transacoes/${row.id}`}
                    label={row.description ?? "Lançamento sem descrição"}
                    detail={
                      civilDateLabel(row.movementDate) +
                      (!hidden && row.installmentNumber && row.totalInstallments
                        ? ` · Parcela ${row.installmentNumber} de ${row.totalInstallments}`
                        : "")
                    }
                    measure={money(row.amount, row.currency)}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <Notice title="Nenhum lançamento associado disponível">
            A ausência de vínculos recebidos pode refletir cobertura incompleta
            da fonte.
          </Notice>
        )}
        {next && (
          <Link
            className={textLink + " w-fit"}
            href={`${root}/faturas/${bill.id}?after=${next}`}
          >
            Próximos lançamentos
          </Link>
        )}
      </div>
    </>
  );
}
