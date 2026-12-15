import { readExperiencePreferences } from "../experience-preferences";
import { MaskedValue, moneyVisibility } from "../money-visibility";
import { AnimatedNumber } from "@/components/ui/animated-number";
import {
  Facts,
  FinanceLink,
  Notice,
  surface,
} from "@/components/workspace/financial-ui";
import { InstitutionBadge } from "@/components/workspace/institution-badge";
import { NanceInsight } from "@/components/workspace/nance-insight";
import { PageHeading } from "@/components/workspace/page-parts";
import { civilDateLabel, creditUsage } from "@/domain/finance/presentation.mts";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";
import {
  accountDisplayName,
  institutionName,
  listCards,
} from "@/server/data/financial-workspace.mts";

export const metadata = { title: "Cartões | Code Finance" };

export default async function CardsPage() {
  const { db, id } = await requireFinancialAccess();
  const [cards, { hidden }] = await Promise.all([
    financialRead(listCards(db, id)),
    readExperiencePreferences(id),
  ]);
  const money = moneyVisibility(hidden);
  return (
    <>
      <PageHeading
        title="Cartões"
        description="Limites informados, últimos lançamentos e faturas por cartão."
      />
      {cards.length > 0 && (
        <NanceInsight
          className="mb-5"
          title="Acompanhe ciclos e parcelamentos com o Nance"
          summary="Revise a situação de cada fatura (aberta, fechada aguardando pagamento ou paga) e veja o peso dos parcelamentos nos próximos meses."
          actions={[
            {
              label: "Analisar faturas",
              prompt:
                "Qual a situação atual das minhas faturas de cartão e quais parcelamentos vencem nos próximos meses?",
            },
          ]}
        />
      )}
      {!cards.length && (
        <Notice title="Nenhum cartão registrado">
          A disponibilidade de cartões depende da cobertura da conexão.
        </Notice>
      )}
      <div className="grid gap-5 xl:grid-cols-2">
        {cards.map((card) => {
          const usage = hidden
            ? null
            : creditUsage(
                card.creditLimit?.toString() ?? null,
                card.availableCreditLimit?.toString() ?? null,
                card.currency,
              );
          return (
            <section key={card.id} className={surface}>
              <div className="flex items-center gap-3 pl-5">
                <InstitutionBadge
                  name={institutionName(card.connection)}
                  size="md"
                />
                <h2 className="min-w-0 flex-1">
                  <FinanceLink
                    href={`/app/cartoes/${card.id}`}
                    label={accountDisplayName(card)}
                    detail={institutionName(card.connection)}
                  />
                </h2>
              </div>
              <div className="grid gap-4 border-t border-border p-5">
                <div>
                  <p className="text-sm text-muted-foreground">
                    Limite disponível
                  </p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight wrap-anywhere tabular-nums">
                    {hidden ? (
                      <MaskedValue />
                    ) : (
                      <AnimatedNumber
                        value={card.availableCreditLimit?.toString() ?? null}
                        currency={card.currency}
                        format="currency"
                        unavailable="text"
                      />
                    )}
                  </p>
                </div>
                {usage && (
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                      <span className="text-muted-foreground">
                        Utilização do limite
                      </span>
                      <span className="font-medium tabular-nums">
                        {usage.percent}%
                      </span>
                    </div>
                    <meter
                      className="mt-2 block h-2 w-full accent-accent-foreground"
                      min={0}
                      max={100}
                      value={Number(usage.percent.replace(",", "."))}
                      aria-label="Utilização do limite"
                    />
                  </div>
                )}
                <Facts
                  entries={[
                    ["Limite total", money(card.creditLimit, card.currency)],
                    [
                      "Limite utilizado",
                      hidden
                        ? money(null, null)
                        : usage
                          ? money(usage.used, card.currency)
                          : null,
                    ],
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
