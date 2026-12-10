import type { Environment } from "../src/config/database.mts";
import type {
  FinancialClass,
  PrismaClient,
} from "../src/generated/prisma/client.mts";
import { ownerHandle } from "../src/server/auth/identity.mts";
import { currentBrazilianMonth } from "../src/domain/finance/presentation.mts";
import { movementDate } from "../src/domain/finance/values.mts";
import { assertDatabaseProfile } from "../src/server/data/database.mts";
import { addStarterCategories } from "../src/server/data/financial-decisions.mts";

export async function seedDevelopmentWorkspace(
  db: PrismaClient,
  environment: Environment,
) {
  if (environment !== "development")
    throw new Error("development-fixtures-only");
  await assertDatabaseProfile(db, "development");
  const owner = await db.user.findUnique({
    where: { handle: ownerHandle },
    select: { id: true, authEmail: true },
  });
  if (!owner?.authEmail) throw new Error("fixture-owner-not-provisioned");
  const userId = owner.id;
  const monthStart = movementDate(currentBrazilianMonth().from);
  const day = (offset: number, date: number) =>
    new Date(
      Date.UTC(
        monthStart.getUTCFullYear(),
        monthStart.getUTCMonth() + offset,
        date,
      ),
    );
  const period = (offset: number) => day(offset, 1).toISOString().slice(0, 7);
  await addStarterCategories(db, userId);

  await db.$transaction(
    async (tx) => {
      const connection = (
        externalId: string,
        institution: string,
        availability: "AVAILABLE" | "STALE",
      ) => {
        const key = { userId, source: "FIXTURE" as const, externalId };
        return tx.bankConnection.upsert({
          where: { userId_source_externalId: key },
          update: {},
          create: {
            ...key,
            institution,
            availability,
            consentExpiresAt: day(2, 1),
            institutionUpdatedAt: day(0, 5),
            lastSuccessfulSyncAt: day(0, 5),
          },
          select: { id: true },
        });
      };
      const [aurora, horizonte] = await Promise.all([
        connection("workspace-aurora", "Banco Aurora · Fictício", "AVAILABLE"),
        connection(
          "workspace-horizonte",
          "Banco Horizonte · Fictício",
          "STALE",
        ),
      ]);
      const account = (
        connectionId: string,
        externalId: string,
        name: string,
        type: "BANK" | "CREDIT",
        currency: string,
        balance: string | null,
      ) => {
        const key = { userId, connectionId, externalId };
        return tx.account.upsert({
          where: { userId_connectionId_externalId: key },
          update: {},
          create: {
            ...key,
            name,
            type,
            currency,
            balance,
            availability: "AVAILABLE",
            ...(type === "BANK"
              ? {
                  subtype: "CHECKING_ACCOUNT",
                  automaticallyInvestedBalance: balance === null ? null : "150",
                  overdraftContractedLimit: currency === "BRL" ? "750" : null,
                }
              : {
                  subtype: "CREDIT_CARD",
                  creditLimit: "4500",
                  availableCreditLimit: "3180.40",
                  cycleDueDate: day(0, 18),
                  cycleCloseDate: day(0, 10),
                }),
          },
          select: { id: true },
        });
      };
      const [primary, secondary, foreign, card] = await Promise.all([
        account(
          aurora.id,
          "workspace-current",
          "Corrente Aurora",
          "BANK",
          "BRL",
          "2480.52",
        ),
        account(
          horizonte.id,
          "workspace-daily",
          "Conta Horizonte",
          "BANK",
          "BRL",
          "-125.41",
        ),
        account(
          horizonte.id,
          "workspace-global",
          "Conta Internacional",
          "BANK",
          "USD",
          null,
        ),
        account(
          aurora.id,
          "workspace-card",
          "Aurora Platinum",
          "CREDIT",
          "BRL",
          null,
        ),
      ]);

      for (const offset of [-2, -1, 0]) {
        const month = period(offset);
        const key = {
          userId,
          accountId: card.id,
          externalId: "workspace-bill-" + month,
        };
        const bill = await tx.creditCardBill.upsert({
          where: { userId_accountId_externalId: key },
          update: {},
          create: {
            ...key,
            currency: "BRL",
            dueDate: day(offset, 18),
            closeDate: offset === -2 ? null : day(offset, 10),
            totalAmount: offset === -2 ? null : "735.30",
            minimumPayment: offset === 0 ? null : "97.10",
          },
          select: { id: true },
        });
        const movement = (
          accountId: string,
          ref: string,
          description: string,
          amount: string,
          classification: FinancialClass,
          date: number,
          currency = "BRL",
        ) => ({
          userId,
          accountId,
          externalId: "workspace-" + ref + "-" + month,
          description,
          amount,
          classification,
          movementDate: day(offset, date),
          currency,
          reviewState:
            classification === "UNCLASSIFIED"
              ? ("PENDING" as const)
              : ("CLASSIFIED" as const),
          classificationOrigin: "AUTOMATIC" as const,
        });
        await tx.transaction.createMany({
          skipDuplicates: true,
          data: [
            movement(
              primary.id,
              "salary",
              "Salário mensal",
              "3890.40",
              "INCOME",
              4,
            ),
            {
              ...movement(
                primary.id,
                "market",
                "Mercado da Praça",
                "-249.79",
                "EXPENSE",
                6,
              ),
              originalCategory: "Supermercado",
              paymentMethod: "PIX",
            },
            movement(
              primary.id,
              "transfer-out",
              "Transferência enviada",
              "-500",
              "UNCLASSIFIED",
              5,
            ),
            movement(
              secondary.id,
              "transfer-in",
              "Transferência recebida",
              "500",
              "UNCLASSIFIED",
              5,
            ),
            movement(
              secondary.id,
              "pending",
              "Recebimento a revisar",
              "98.91",
              "UNCLASSIFIED",
              7,
            ),
            movement(
              foreign.id,
              "foreign",
              "Recebimento internacional",
              "32.10",
              "INCOME",
              7,
              "USD",
            ),
            {
              ...movement(
                card.id,
                "installment",
                "Cadeira de trabalho",
                "225.30",
                "EXPENSE",
                6,
              ),
              billId: bill.id,
              installmentNumber: offset + 3,
              totalInstallments: 4,
              installmentTotalAmount: "901.20",
              billForecastDate: month,
            },
            {
              ...movement(
                card.id,
                "reversal",
                "Estorno papelaria",
                "-35.00",
                "REVERSAL",
                7,
              ),
              billId: bill.id,
              operationType: "ESTORNO",
            },
            {
              ...movement(
                primary.id,
                "bill-pay",
                "Pagamento de fatura",
                "-735.30",
                "BILL_PAYMENT",
                8,
              ),
              operationType: "PAGAMENTO_FATURA",
            },
            {
              ...movement(
                card.id,
                "bill-credit",
                "Crédito de pagamento",
                "-735.30",
                "BILL_PAYMENT",
                8,
              ),
              billId: bill.id,
              operationType: "PAGAMENTO_FATURA",
            },
            ...(offset === 0
              ? [
                  {
                    ...movement(
                      card.id,
                      "forecast",
                      "Assinatura de estudos",
                      "39.90",
                      "EXPENSE",
                      8,
                    ),
                    billForecastDate: period(1),
                  },
                ]
              : []),
          ],
        });
        if (offset < 0)
          await tx.billPayment.createMany({
            skipDuplicates: true,
            data: [
              {
                userId,
                billId: bill.id,
                externalId: "workspace-payment-" + month,
                paymentDate: day(offset, 19),
                amount: "735.30",
                currency: "BRL",
                paymentMode: "PIX",
              },
            ],
          });
      }
    },
    { timeout: 15000 },
  );
}
