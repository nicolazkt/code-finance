import { notFound } from "next/navigation";
import { readExperiencePreferences } from "../../experience-preferences";
import { moneyVisibility } from "../../money-visibility";
import { Badge } from "@/components/ui/badge";
import { AccountRenameForm } from "@/components/workspace/account-rename-form";
import {
  BackLink,
  FinanceLink,
  Notice,
  surface,
} from "@/components/workspace/financial-ui";
import { InstitutionBadge } from "@/components/workspace/institution-badge";
import { PageHeading } from "@/components/workspace/page-parts";
import { resolveCreditCardBillStatus } from "@/domain/finance/credit-card-bills.mts";
import { civilDateLabel } from "@/domain/finance/presentation.mts";
import { currentBrazilianDay } from "@/domain/finance/values.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  accountDisplayName,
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
  const [data, { hidden }] = await Promise.all([
    financialRead(readCard(access.db, access.id, id.data)),
    readExperiencePreferences(access.id),
  ]);
  if (!data) notFound();
  const money = moneyVisibility(hidden);
  const { card, bills, recent, forecasts } = data;
  const today = currentBrazilianDay();
  const upcoming = bills.findLast(({ dueDate }) => dueDate && dueDate >= today);
  return (
    <>
      <BackLink href="/app/cartoes">Cartões</BackLink>
      <div className="mb-4 space-y-3">
        <div className="flex items-center gap-3.5">
          <InstitutionBadge name={institutionName(card.connection)} size="lg" />
          <PageHeading
            title={accountDisplayName(card)}
            description={institutionName(card.connection)}
          />
        </div>
        <AccountRenameForm
          accountId={card.id}
          currentDisplayName={card.displayName}
          originalName={card.name}
          kind="card"
        />
      </div>
      <div className="grid gap-5">
        {upcoming &&
          (() => {
            const upStatus = resolveCreditCardBillStatus({
              dueDate: upcoming.dueDate,
              closeDate: upcoming.closeDate,
              totalAmount: upcoming.totalAmount,
              minimumPayment: upcoming.minimumPayment,
              currency: upcoming.currency,
              payments: upcoming.payments,
              today,
            });
            return (
              <section className={surface}>
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
                  <h2 className="text-sm font-medium text-muted-foreground">
                    Próximo vencimento informado
                  </h2>
                  <Badge tone={upStatus.tone}>{upStatus.label}</Badge>
                </div>
                <FinanceLink
                  href={`/app/cartoes/${card.id}/faturas/${upcoming.id}`}
                  label={civilDateLabel(upcoming.dueDate)}
                  detail={upStatus.explanation}
                  measure={money(upcoming.totalAmount, upcoming.currency)}
                />
              </section>
            );
          })()}
        {bills.length ? (
          <section className={surface}>
            <h2 className="px-5 py-4 text-lg font-semibold">
              Faturas informadas
            </h2>
            <ul className="divide-y divide-border border-t border-border">
              {bills.map((bill) => {
                const billStatus = resolveCreditCardBillStatus({
                  dueDate: bill.dueDate,
                  closeDate: bill.closeDate,
                  totalAmount: bill.totalAmount,
                  minimumPayment: bill.minimumPayment,
                  currency: bill.currency,
                  payments: bill.payments,
                  today,
                });
                return (
                  <li key={bill.id}>
                    <FinanceLink
                      href={`/app/cartoes/${card.id}/faturas/${bill.id}`}
                      label={
                        bill.dueDate
                          ? "Vence em " + civilDateLabel(bill.dueDate)
                          : "Fatura sem vencimento informado"
                      }
                      detail={`${billStatus.label} · ${
                        bill.closeDate
                          ? "Fechamento em " + civilDateLabel(bill.closeDate)
                          : "Fechamento indisponível"
                      }`}
                      measure={money(bill.totalAmount, bill.currency)}
                    />
                  </li>
                );
              })}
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
          <Notice title="Nenhuma compra classificada disponível">
            A fonte ou a classificação local pode ter cobertura parcial.
          </Notice>
        )}
      </div>
    </>
  );
}
