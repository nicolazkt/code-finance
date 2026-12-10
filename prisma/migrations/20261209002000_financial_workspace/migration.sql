BEGIN;

ALTER TABLE "BankConnection" ADD COLUMN "displayName" VARCHAR(80);
CREATE INDEX "Transaction_userId_movementDate_id_idx"
  ON "Transaction" ("userId", "movementDate", "id");
CREATE INDEX "Transaction_userId_billId_movementDate_id_idx"
  ON "Transaction" ("userId", "billId", "movementDate", "id");

COMMIT;
