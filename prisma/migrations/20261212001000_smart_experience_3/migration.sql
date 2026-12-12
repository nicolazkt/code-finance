-- Additive migration for Smart Experience 3.0
-- Preserves original Pluggy account/card names separately from owner-defined friendly displayName
-- and stores optional owner-confirmed liquidityCondition per investment position.

ALTER TABLE "Account" ADD COLUMN "displayName" VARCHAR(80);
ALTER TABLE "Investment" ADD COLUMN "liquidityCondition" VARCHAR(16);
