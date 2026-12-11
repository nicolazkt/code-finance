BEGIN;

ALTER TABLE "CategorizationRule"
  ALTER COLUMN "categoryId" DROP NOT NULL,
  ADD COLUMN "classification" "FinancialClass",
  ADD COLUMN "accountType" TEXT,
  ADD COLUMN "amountSign" TEXT,
  ADD CONSTRAINT "CategorizationRule_target_check"
    CHECK ("categoryId" IS NOT NULL OR "classification" IS NOT NULL),
  ADD CONSTRAINT "CategorizationRule_accountType_check"
    CHECK ("accountType" IN ('BANK', 'CREDIT')),
  ADD CONSTRAINT "CategorizationRule_amountSign_check"
    CHECK ("amountSign" IN ('POSITIVE', 'NEGATIVE'));

ALTER TABLE "Transaction" ADD COLUMN "cardPaymentType" TEXT;

COMMIT;
