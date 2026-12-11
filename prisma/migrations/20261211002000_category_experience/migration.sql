ALTER TABLE "Category"
  ADD COLUMN "starterKey" TEXT,
  ADD COLUMN "parentId" UUID,
  ADD COLUMN "color" TEXT NOT NULL DEFAULT 'blue',
  ADD COLUMN "icon" TEXT NOT NULL DEFAULT 'tag';

ALTER TABLE "Category" ADD CONSTRAINT "Category_not_own_parent"
  CHECK ("parentId" IS DISTINCT FROM "id");

CREATE UNIQUE INDEX "Category_userId_starterKey_key" ON "Category"("userId", "starterKey");
CREATE INDEX "Category_userId_parentId_idx" ON "Category"("userId", "parentId");

ALTER TABLE "Category" ADD CONSTRAINT "Category_userId_parentId_fkey"
  FOREIGN KEY ("userId", "parentId") REFERENCES "Category"("userId", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Transaction" ADD COLUMN "categoryReason" TEXT;
CREATE INDEX "Transaction_userId_effectiveCategoryId_movementDate_idx"
  ON "Transaction"("userId", "effectiveCategoryId", "movementDate");
