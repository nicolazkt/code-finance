CREATE TYPE "BalanceInvestmentTreatment" AS ENUM ('INCLUDES', 'EXCLUDES');

ALTER TABLE "Account" ADD COLUMN "balanceInvestmentTreatment" "BalanceInvestmentTreatment";

ALTER TABLE "BalanceSnapshot" ADD COLUMN "catalogToken" UUID;
ALTER TABLE "InvestmentSnapshot" ADD COLUMN "catalogToken" UUID;

CREATE TABLE "DashboardCatalogObservation" (
    "userId" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "step" "SyncStep" NOT NULL,
    "observedOn" DATE NOT NULL,
    "cohort" VARCHAR(64) NOT NULL,
    "value" DECIMAL(36,8),
    CONSTRAINT "DashboardCatalogObservation_pkey" PRIMARY KEY ("userId", "connectionId", "step", "observedOn"),
    CONSTRAINT "DashboardCatalogObservation_step_check" CHECK ("step" IN ('ACCOUNTS', 'INVESTMENTS'))
);

CREATE INDEX "DashboardCatalogObservation_userId_observedOn_idx" ON "DashboardCatalogObservation"("userId", "observedOn");

ALTER TABLE "DashboardCatalogObservation" ADD CONSTRAINT "DashboardCatalogObservation_userId_connectionId_fkey" FOREIGN KEY ("userId", "connectionId") REFERENCES "BankConnection"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
