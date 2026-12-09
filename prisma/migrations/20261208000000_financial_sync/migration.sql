BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "DatabaseEnvironment" AS ENUM ('DEVELOPMENT', 'TEST', 'DEMO', 'PERSONAL');

-- CreateEnum
CREATE TYPE "DataSource" AS ENUM ('FIXTURE', 'PLUGGY', 'MANUAL');

-- CreateEnum
CREATE TYPE "Availability" AS ENUM ('UNKNOWN', 'AVAILABLE', 'UNAVAILABLE', 'ERROR', 'STALE', 'EXPIRED');

-- CreateEnum
CREATE TYPE "FinancialClass" AS ENUM ('INCOME', 'EXPENSE', 'INTERNAL_TRANSFER', 'BILL_PAYMENT', 'INVESTMENT_APPLICATION', 'INVESTMENT_REDEMPTION', 'REVERSAL', 'ADJUSTMENT', 'UNCLASSIFIED');

-- CreateEnum
CREATE TYPE "DecisionOrigin" AS ENUM ('NONE', 'PROVIDER', 'AUTOMATIC', 'RULE', 'MANUAL');

-- CreateEnum
CREATE TYPE "ReviewState" AS ENUM ('PENDING', 'CLASSIFIED', 'REVIEWED');

-- CreateEnum
CREATE TYPE "LinkKind" AS ENUM ('TRANSFER', 'REVERSAL');

-- CreateEnum
CREATE TYPE "RunState" AS ENUM ('RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'CONSENT_EXPIRED', 'AUTH_FAILED');

-- CreateEnum
CREATE TYPE "SyncStep" AS ENUM ('ACCOUNTS', 'BILLS', 'TRANSACTIONS', 'INVESTMENTS', 'INVESTMENT_TRANSACTIONS');

-- CreateTable
CREATE TABLE "DatabaseProfile" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "environment" "DatabaseEnvironment" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DatabaseProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "handle" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankConnection" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "source" "DataSource" NOT NULL,
    "externalId" TEXT NOT NULL,
    "institution" TEXT,
    "providerStatus" TEXT,
    "availability" "Availability" NOT NULL DEFAULT 'UNKNOWN',
    "consentExpiresAt" TIMESTAMPTZ(3),
    "institutionUpdatedAt" TIMESTAMPTZ(3),
    "lastSuccessfulSyncAt" TIMESTAMPTZ(3),
    "syncLeaseToken" UUID,
    "syncLeaseUntil" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BankConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "subtype" TEXT,
    "name" TEXT,
    "currency" VARCHAR(3),
    "balance" DECIMAL(24,8),
    "creditLimit" DECIMAL(24,8),
    "availableCreditLimit" DECIMAL(24,8),
    "automaticallyInvestedBalance" DECIMAL(24,8),
    "overdraftContractedLimit" DECIMAL(24,8),
    "overdraftUsedLimit" DECIMAL(24,8),
    "unarrangedOverdraftAmount" DECIMAL(24,8),
    "cycleDueDate" DATE,
    "cycleCloseDate" DATE,
    "availability" "Availability" NOT NULL DEFAULT 'UNKNOWN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CategorizationRule" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "operationType" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CategorizationRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "movementDate" DATE NOT NULL,
    "movementAt" TIMESTAMPTZ(3),
    "amount" DECIMAL(24,8) NOT NULL,
    "currency" VARCHAR(3),
    "amountInAccountCurrency" DECIMAL(24,8),
    "balance" DECIMAL(24,8),
    "originalType" TEXT,
    "status" TEXT,
    "description" TEXT,
    "originalCategory" TEXT,
    "originalCategoryId" TEXT,
    "operationType" TEXT,
    "paymentMethod" TEXT,
    "paymentReference" TEXT,
    "providerId" TEXT,
    "providerCode" TEXT,
    "providerCreatedAt" TIMESTAMPTZ(3),
    "providerUpdatedAt" TIMESTAMPTZ(3),
    "installmentNumber" INTEGER,
    "totalInstallments" INTEGER,
    "installmentTotalAmount" DECIMAL(24,8),
    "billForecastDate" VARCHAR(7),
    "billPostDate" DATE,
    "purchaseAt" TIMESTAMPTZ(3),
    "billExternalId" TEXT,
    "billId" UUID,
    "effectiveCategoryId" UUID,
    "categoryOrigin" "DecisionOrigin" NOT NULL DEFAULT 'NONE',
    "classification" "FinancialClass" NOT NULL DEFAULT 'UNCLASSIFIED',
    "classificationOrigin" "DecisionOrigin" NOT NULL DEFAULT 'NONE',
    "reviewState" "ReviewState" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransactionLink" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "LinkKind" NOT NULL,
    "fromTransactionId" UUID NOT NULL,
    "toTransactionId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TransactionLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditCardBill" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "dueDate" DATE,
    "closeDate" DATE,
    "currency" VARCHAR(3),
    "totalAmount" DECIMAL(24,8),
    "minimumPayment" DECIMAL(24,8),
    "allowsInstallments" BOOLEAN,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CreditCardBill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillPayment" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "billId" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "paymentDate" DATE,
    "amount" DECIMAL(24,8),
    "currency" VARCHAR(3),
    "valueType" TEXT,
    "paymentMode" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BillPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Investment" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "subtype" TEXT,
    "name" TEXT,
    "issuer" TEXT,
    "status" TEXT,
    "currency" VARCHAR(3),
    "amountOriginal" DECIMAL(24,8),
    "amount" DECIMAL(24,8),
    "balance" DECIMAL(24,8),
    "amountWithdrawal" DECIMAL(24,8),
    "amountProfit" DECIMAL(24,8),
    "quantity" DECIMAL(30,12),
    "unitPrice" DECIMAL(30,12),
    "contractedRate" DECIMAL(20,10),
    "fixedAnnualRate" DECIMAL(20,10),
    "observedAnnualRate" DECIMAL(20,10),
    "observedMonthlyRate" DECIMAL(20,10),
    "observedTwelveMonthRate" DECIMAL(20,10),
    "indexer" TEXT,
    "positionDate" DATE,
    "purchaseDate" DATE,
    "issueDate" DATE,
    "dueDate" DATE,
    "availability" "Availability" NOT NULL DEFAULT 'UNKNOWN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Investment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestmentTransaction" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "investmentId" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "movementDate" DATE NOT NULL,
    "movementAt" TIMESTAMPTZ(3),
    "tradeDate" DATE,
    "originalType" TEXT NOT NULL,
    "movementType" TEXT,
    "amount" DECIMAL(24,8),
    "netAmount" DECIMAL(24,8),
    "currency" VARCHAR(3),
    "quantity" DECIMAL(30,12),
    "unitPrice" DECIMAL(30,12),
    "agreedRate" DECIMAL(20,10),
    "indexerPercentage" DECIMAL(20,10),
    "classification" "FinancialClass" NOT NULL DEFAULT 'UNCLASSIFIED',
    "reviewState" "ReviewState" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "InvestmentTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Liability" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "connectionId" UUID,
    "source" "DataSource" NOT NULL DEFAULT 'MANUAL',
    "reference" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "currency" VARCHAR(3),
    "balance" DECIMAL(24,8),
    "principal" DECIMAL(24,8),
    "dueDate" DATE,
    "availability" "Availability" NOT NULL DEFAULT 'UNKNOWN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Liability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BalanceSnapshot" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "observedOn" DATE NOT NULL,
    "balance" DECIMAL(24,8) NOT NULL,
    "automaticallyInvestedBalance" DECIMAL(24,8),
    "currency" VARCHAR(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BalanceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestmentSnapshot" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "investmentId" UUID NOT NULL,
    "observedOn" DATE NOT NULL,
    "positionDate" DATE,
    "balance" DECIMAL(24,8),
    "amount" DECIMAL(24,8),
    "amountWithdrawal" DECIMAL(24,8),
    "quantity" DECIMAL(30,12),
    "unitPrice" DECIMAL(30,12),
    "currency" VARCHAR(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "InvestmentSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncRun" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "state" "RunState" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),
    "processed" INTEGER NOT NULL DEFAULT 0,
    "issues" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SyncRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncCheckpoint" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "step" "SyncStep" NOT NULL,
    "scope" TEXT NOT NULL DEFAULT '',
    "availability" "Availability" NOT NULL DEFAULT 'UNKNOWN',
    "issue" TEXT,
    "throughDate" DATE,
    "windowFrom" DATE,
    "windowTo" DATE,
    "cursor" TEXT,
    "cursorHashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "lastSuccessAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SyncCheckpoint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_handle_key" ON "User"("handle");

-- CreateIndex
CREATE UNIQUE INDEX "BankConnection_userId_id_key" ON "BankConnection"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BankConnection_userId_source_externalId_key" ON "BankConnection"("userId", "source", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Account_userId_id_key" ON "Account"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Account_userId_connectionId_externalId_key" ON "Account"("userId", "connectionId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_userId_id_key" ON "Category"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Category_userId_name_key" ON "Category"("userId", "name");

-- CreateIndex
CREATE INDEX "CategorizationRule_userId_enabled_priority_idx" ON "CategorizationRule"("userId", "enabled", "priority");

-- CreateIndex
CREATE UNIQUE INDEX "CategorizationRule_userId_name_key" ON "CategorizationRule"("userId", "name");

-- CreateIndex
CREATE INDEX "Transaction_userId_accountId_movementDate_idx" ON "Transaction"("userId", "accountId", "movementDate");

-- CreateIndex
CREATE INDEX "Transaction_userId_accountId_billExternalId_idx" ON "Transaction"("userId", "accountId", "billExternalId");

-- CreateIndex
CREATE INDEX "Transaction_userId_reviewState_movementDate_idx" ON "Transaction"("userId", "reviewState", "movementDate");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_userId_id_key" ON "Transaction"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_userId_accountId_externalId_key" ON "Transaction"("userId", "accountId", "externalId");

-- CreateIndex
CREATE INDEX "TransactionLink_userId_toTransactionId_idx" ON "TransactionLink"("userId", "toTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "TransactionLink_userId_kind_fromTransactionId_toTransaction_key" ON "TransactionLink"("userId", "kind", "fromTransactionId", "toTransactionId");

-- CreateIndex
CREATE INDEX "CreditCardBill_userId_accountId_dueDate_idx" ON "CreditCardBill"("userId", "accountId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "CreditCardBill_userId_id_key" ON "CreditCardBill"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CreditCardBill_userId_accountId_id_key" ON "CreditCardBill"("userId", "accountId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CreditCardBill_userId_accountId_externalId_key" ON "CreditCardBill"("userId", "accountId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "BillPayment_userId_billId_externalId_key" ON "BillPayment"("userId", "billId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Investment_userId_id_key" ON "Investment"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Investment_userId_connectionId_externalId_key" ON "Investment"("userId", "connectionId", "externalId");

-- CreateIndex
CREATE INDEX "InvestmentTransaction_userId_investmentId_movementDate_idx" ON "InvestmentTransaction"("userId", "investmentId", "movementDate");

-- CreateIndex
CREATE UNIQUE INDEX "InvestmentTransaction_userId_investmentId_externalId_key" ON "InvestmentTransaction"("userId", "investmentId", "externalId");

-- CreateIndex
CREATE INDEX "Liability_userId_availability_idx" ON "Liability"("userId", "availability");

-- CreateIndex
CREATE UNIQUE INDEX "Liability_userId_source_reference_key" ON "Liability"("userId", "source", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "BalanceSnapshot_userId_accountId_observedOn_key" ON "BalanceSnapshot"("userId", "accountId", "observedOn");

-- CreateIndex
CREATE UNIQUE INDEX "InvestmentSnapshot_userId_investmentId_observedOn_key" ON "InvestmentSnapshot"("userId", "investmentId", "observedOn");

-- CreateIndex
CREATE INDEX "SyncRun_userId_connectionId_startedAt_idx" ON "SyncRun"("userId", "connectionId", "startedAt");

-- CreateIndex
CREATE INDEX "SyncRun_userId_connectionId_state_idx" ON "SyncRun"("userId", "connectionId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "SyncCheckpoint_userId_connectionId_step_scope_key" ON "SyncCheckpoint"("userId", "connectionId", "step", "scope");

-- AddForeignKey
ALTER TABLE "BankConnection" ADD CONSTRAINT "BankConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_connectionId_fkey" FOREIGN KEY ("userId", "connectionId") REFERENCES "BankConnection"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategorizationRule" ADD CONSTRAINT "CategorizationRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategorizationRule" ADD CONSTRAINT "CategorizationRule_userId_categoryId_fkey" FOREIGN KEY ("userId", "categoryId") REFERENCES "Category"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_userId_accountId_fkey" FOREIGN KEY ("userId", "accountId") REFERENCES "Account"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_userId_accountId_billId_fkey" FOREIGN KEY ("userId", "accountId", "billId") REFERENCES "CreditCardBill"("userId", "accountId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_userId_effectiveCategoryId_fkey" FOREIGN KEY ("userId", "effectiveCategoryId") REFERENCES "Category"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionLink" ADD CONSTRAINT "TransactionLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionLink" ADD CONSTRAINT "TransactionLink_userId_fromTransactionId_fkey" FOREIGN KEY ("userId", "fromTransactionId") REFERENCES "Transaction"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionLink" ADD CONSTRAINT "TransactionLink_userId_toTransactionId_fkey" FOREIGN KEY ("userId", "toTransactionId") REFERENCES "Transaction"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditCardBill" ADD CONSTRAINT "CreditCardBill_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditCardBill" ADD CONSTRAINT "CreditCardBill_userId_accountId_fkey" FOREIGN KEY ("userId", "accountId") REFERENCES "Account"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillPayment" ADD CONSTRAINT "BillPayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillPayment" ADD CONSTRAINT "BillPayment_userId_billId_fkey" FOREIGN KEY ("userId", "billId") REFERENCES "CreditCardBill"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Investment" ADD CONSTRAINT "Investment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Investment" ADD CONSTRAINT "Investment_userId_connectionId_fkey" FOREIGN KEY ("userId", "connectionId") REFERENCES "BankConnection"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentTransaction" ADD CONSTRAINT "InvestmentTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentTransaction" ADD CONSTRAINT "InvestmentTransaction_userId_investmentId_fkey" FOREIGN KEY ("userId", "investmentId") REFERENCES "Investment"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Liability" ADD CONSTRAINT "Liability_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Liability" ADD CONSTRAINT "Liability_userId_connectionId_fkey" FOREIGN KEY ("userId", "connectionId") REFERENCES "BankConnection"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BalanceSnapshot" ADD CONSTRAINT "BalanceSnapshot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BalanceSnapshot" ADD CONSTRAINT "BalanceSnapshot_userId_accountId_fkey" FOREIGN KEY ("userId", "accountId") REFERENCES "Account"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentSnapshot" ADD CONSTRAINT "InvestmentSnapshot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentSnapshot" ADD CONSTRAINT "InvestmentSnapshot_userId_investmentId_fkey" FOREIGN KEY ("userId", "investmentId") REFERENCES "Investment"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncRun" ADD CONSTRAINT "SyncRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncRun" ADD CONSTRAINT "SyncRun_userId_connectionId_fkey" FOREIGN KEY ("userId", "connectionId") REFERENCES "BankConnection"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncCheckpoint" ADD CONSTRAINT "SyncCheckpoint_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncCheckpoint" ADD CONSTRAINT "SyncCheckpoint_userId_connectionId_fkey" FOREIGN KEY ("userId", "connectionId") REFERENCES "BankConnection"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Additional invariants shared by all writers.
ALTER TABLE "DatabaseProfile" ADD CONSTRAINT "database_profile_singleton" CHECK ("id" = 1);
ALTER TABLE "Transaction" ADD CONSTRAINT "transaction_forecast_month"
  CHECK ("billForecastDate" IS NULL OR "billForecastDate" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "BankConnection" ADD CONSTRAINT "connection_consistent_lease"
  CHECK (("syncLeaseUntil" IS NULL) = ("syncLeaseToken" IS NULL));
ALTER TABLE "SyncCheckpoint" ADD CONSTRAINT "checkpoint_consistent_window"
  CHECK (("windowFrom" IS NULL) = ("windowTo" IS NULL)
    AND ("windowFrom" IS NULL OR "windowFrom" <= "windowTo")
    AND ("cursor" IS NULL OR "windowFrom" IS NOT NULL));
ALTER TABLE "TransactionLink" ADD CONSTRAINT "transaction_link_distinct_endpoints"
  CHECK ("fromTransactionId" <> "toTransactionId");

COMMIT;
