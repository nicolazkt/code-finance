import { createHash } from "node:crypto";
import { catalogObservation } from "../../domain/finance/asset-observations.mts";
import type { Prisma } from "../../generated/prisma/client.mts";
import type { ConnectionOwner } from "./financial-records.mts";

export async function storeDashboardObservation(
  tx: Prisma.TransactionClient,
  scope: ConnectionOwner,
  step: "ACCOUNTS" | "INVESTMENTS",
  observedOn: Date,
  catalogToken: string,
) {
  const select = {
    id: true,
    currency: true,
    snapshots: {
      where: { observedOn, catalogToken },
      select: { balance: true },
      take: 1,
    },
  } as const;
  const rows =
    step === "ACCOUNTS"
      ? await tx.account.findMany({
          where: { ...scope, catalogToken, type: "BANK" },
          select,
        })
      : await tx.investment.findMany({
          where: {
            ...scope,
            catalogToken,
            OR: [
              { status: null },
              { status: { notIn: ["PENDING", "TOTAL_WITHDRAWAL"] } },
            ],
          },
          select: {
            ...select,
            snapshots: {
              ...select.snapshots,
              where: {
                ...select.snapshots.where,
                OR: [
                  { positionDate: null },
                  { positionDate: { lte: observedOn } },
                ],
              },
            },
          },
        });
  const { members, value } = catalogObservation(
    rows.map(({ id, currency, snapshots }) => ({
      id,
      currency,
      amount: snapshots[0]?.balance ?? null,
    })),
  );
  const key = { ...scope, step, observedOn };
  const data = {
    value,
    cohort: createHash("sha256").update(JSON.stringify(members)).digest("hex"),
  };
  await tx.dashboardCatalogObservation.upsert({
    where: { userId_connectionId_step_observedOn: key },
    create: { ...key, ...data },
    update: data,
  });
}
