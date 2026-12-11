import type { BalanceInvestmentTreatment } from "../../domain/finance/wealth.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";

export async function updateBalanceInvestmentTreatment(
  db: PrismaClient,
  userId: string,
  id: string,
  treatment: BalanceInvestmentTreatment | null,
) {
  const { count } = await db.account.updateMany({
    where: { userId, id, type: "BANK" },
    data: { balanceInvestmentTreatment: treatment },
  });
  return count === 1;
}
