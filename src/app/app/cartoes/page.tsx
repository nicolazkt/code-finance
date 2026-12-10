import {
  Facts,
  FinanceLink,
  Notice,
  surface,
} from "@/components/workspace/financial-ui";
import { PageHeading } from "@/components/workspace/page-parts";
import {
  civilDateLabel,
  creditUsage,
  money,
} from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  institutionName,
  listCards,
} from "@/server/data/financial-workspace.mts";

export const metadata = { title: "Cartões | Code Finance" };

export default async function CardsPage() {
  const { db, id } = await requireFinancialAccess();
  const cards = await financialRead(listCards(db, id));
  return (
    <>
      <PageHeading
        title="Cartões"
        description="Limites informados, últimos lançamentos e faturas por cartão."
      />
      {!cards.length && (
        <Notice title="Nenhum cartão registrado">
          A disponibilidade de cartões depende da cobertura da conexão.
        </Notice>
      )}
      <div className="grid gap-5 xl:grid-cols-2">
        {cards.map((card) => {
          const usage = creditUsage(
            card.creditLimit?.toString() ?? null,
            card.availableCreditLimit?.toString() ?? null,
            card.currency,
          );
          return (
            <section key={card.id} className={surface}>
              <h2>
                <FinanceLink
                  href={`/app/cartoes/${card.id}`}
                  label={card.name ?? "Cartão sem nome"}
                  detail={institutionName(card.connection)}
                />
              </h2>
              <div className="border-t border-border p-5">
                <Facts
                  entries={[
                    ["Limite total", money(card.creditLimit, card.currency)],
                    [
                      "Limite disponível",
                      money(card.availableCreditLimit, card.currency),
                    ],
                    [
                      "Limite utilizado",
                      usage ? money(usage.used, card.currency) : null,
                    ],
                    ["Utilização", usage ? usage.percent + "%" : null],
                    ["Vencimento informado", civilDateLabel(card.cycleDueDate)],
                    [
                      "Fechamento informado",
                      civilDateLabel(card.cycleCloseDate),
                    ],
                  ]}
                />
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
