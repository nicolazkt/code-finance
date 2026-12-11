BEGIN;

ALTER TABLE "CategorizationRule"
  ADD COLUMN "originalCategory" TEXT,
  ADD COLUMN "merchantName" TEXT,
  ADD COLUMN "description" TEXT;

ALTER TABLE "Transaction" ADD COLUMN "merchantName" TEXT;

-- The previous review form stored an explicit empty category as NONE.
UPDATE "Transaction"
SET "categoryOrigin" = 'MANUAL'
WHERE "categoryOrigin" = 'NONE'
  AND "effectiveCategoryId" IS NULL
  AND "classificationOrigin" = 'MANUAL';

COMMIT;
