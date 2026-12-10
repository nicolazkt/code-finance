import { notFound } from "next/navigation";
import {
  BackLink,
  FinanceLink,
  Notice,
  surface,
} from "@/components/workspace/financial-ui";
import { PageHeading } from "@/components/workspace/page-parts";
import { civilDateLabel, money } from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  institutionName,
  readCard,
} from "@/server/data/financial-workspace.mts";
import { resourceId } from "@/validation/financial-workspace.mts";

export const metadata = { title: "Faturas do cartão | Code Finance" };

export default async function CardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const access = await requireFinancialAccess();
  const id = resourceId.safeParse((await params).id);
  if (!id.success) notFound();
  const data = await financialRead(readCard(access.db, access.id, id.data));
  if (!data) notFound();
  const { card, bills, recent, forecasts } = data;
  return (
    <>
      <BackLink href="/app/cartoes">Cartões</BackLink>
      <PageHeading
        title={card.name ?? "Cartão sem nome"}
        description={institutionName(card.connection)}
      />
      <div className="grid gap-5">
        {bills.length ? (
          <section className={surface}>
            <h2 className="px-5 py-4 text-lg font-semibold">
              Faturas informadas
            </h2>
            <ul className="divide-y divide-border border-t border-border">
              {bills.map((bill) => (
                <li key={bill.id}>
                  <FinanceLink
                    href={`/app/cartoes/${card.id}/faturas/${bill.id}`}
                    label={
                      bill.dueDate
                        ? "Vence em " + civilDateLabel(bill.dueDate)
                        : "Fatura sem vencimento informado"
                    }
                    detail={
                      bill.closeDate
                        ? "Fechamento em " + civilDateLabel(bill.closeDate)
                        : "Fechamento indisponível"
                    }
                    measure={money(bill.totalAmount, bill.currency)}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <Notice title="Nenhuma fatura disponível">
            A fonte pode ter cobertura parcial para este cartão.
          </Notice>
        )}
        {forecasts.length > 0 && (
          <Notice title="Previsões de fatura">
            Períodos informados em lançamentos sem fatura vinculada:{" "}
            {forecasts
              .map(({ billForecastDate }) => billForecastDate)
              .join(", ")}
            .
          </Notice>
        )}
        {recent.length ? (
          <section className={surface}>
            <h2 className="px-5 py-4 text-lg font-semibold">
              Compras recentes classificadas
            </h2>
            <ul className="divide-y divide-border border-t border-border">
              {recent.map((row) => (
                <li key={row.id}>
                  <FinanceLink
                    href={`/app/transacoes/${row.id}`}
                    label={row.description ?? "Compra sem descrição"}
                    detail={
                      civilDateLabel(row.movementDate) +
                      (row.installmentNumber && row.totalInstallments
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
          <Notice title="Nenhuma compra classificada disponível">
            A fonte ou a classificação local pode ter cobertura parcial.
          </Notice>
        )}
      </div>
    </>
  );
}
