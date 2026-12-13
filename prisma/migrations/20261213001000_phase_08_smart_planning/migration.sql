-- CreateEnum
CREATE TYPE "GoalStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "MonthlyBudget" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'BRL',
    "overallLimit" DECIMAL(24,8),
    "note" VARCHAR(240),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MonthlyBudget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetCategoryLimit" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "budgetId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "limitAmount" DECIMAL(24,8) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BudgetCategoryLimit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialGoal" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(240),
    "kind" VARCHAR(32) NOT NULL DEFAULT 'custom',
    "icon" VARCHAR(32) NOT NULL DEFAULT 'flag',
    "color" VARCHAR(16) NOT NULL DEFAULT 'blue',
    "currency" VARCHAR(3) NOT NULL DEFAULT 'BRL',
    "targetAmount" DECIMAL(24,8) NOT NULL,
    "targetDate" DATE,
    "status" "GoalStatus" NOT NULL DEFAULT 'ACTIVE',
    "linkedAccountId" UUID,
    "linkedInvestmentId" UUID,
    "linkedAllocationAmount" DECIMAL(24,8),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FinancialGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoalContribution" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "goalId" UUID NOT NULL,
    "amount" DECIMAL(24,8) NOT NULL,
    "contributionDate" DATE NOT NULL,
    "note" VARCHAR(180),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoalContribution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MonthlyBudget_userId_id_key" ON "MonthlyBudget"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MonthlyBudget_userId_month_key" ON "MonthlyBudget"("userId", "month");

-- CreateIndex
CREATE INDEX "MonthlyBudget_userId_month_idx" ON "MonthlyBudget"("userId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetCategoryLimit_userId_budgetId_categoryId_key" ON "BudgetCategoryLimit"("userId", "budgetId", "categoryId");

-- CreateIndex
CREATE INDEX "BudgetCategoryLimit_userId_categoryId_idx" ON "BudgetCategoryLimit"("userId", "categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialGoal_userId_id_key" ON "FinancialGoal"("userId", "id");

-- CreateIndex
CREATE INDEX "FinancialGoal_userId_status_idx" ON "FinancialGoal"("userId", "status");

-- CreateIndex
CREATE INDEX "FinancialGoal_userId_linkedAccountId_idx" ON "FinancialGoal"("userId", "linkedAccountId");

-- CreateIndex
CREATE INDEX "FinancialGoal_userId_linkedInvestmentId_idx" ON "FinancialGoal"("userId", "linkedInvestmentId");

-- CreateIndex
CREATE INDEX "GoalContribution_userId_goalId_contributionDate_idx" ON "GoalContribution"("userId", "goalId", "contributionDate");

-- AddForeignKey
ALTER TABLE "MonthlyBudget" ADD CONSTRAINT "MonthlyBudget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetCategoryLimit" ADD CONSTRAINT "BudgetCategoryLimit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetCategoryLimit" ADD CONSTRAINT "BudgetCategoryLimit_userId_budgetId_fkey" FOREIGN KEY ("userId", "budgetId") REFERENCES "MonthlyBudget"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetCategoryLimit" ADD CONSTRAINT "BudgetCategoryLimit_userId_categoryId_fkey" FOREIGN KEY ("userId", "categoryId") REFERENCES "Category"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialGoal" ADD CONSTRAINT "FinancialGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialGoal" ADD CONSTRAINT "FinancialGoal_userId_linkedAccountId_fkey" FOREIGN KEY ("userId", "linkedAccountId") REFERENCES "Account"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialGoal" ADD CONSTRAINT "FinancialGoal_userId_linkedInvestmentId_fkey" FOREIGN KEY ("userId", "linkedInvestmentId") REFERENCES "Investment"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalContribution" ADD CONSTRAINT "GoalContribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalContribution" ADD CONSTRAINT "GoalContribution_userId_goalId_fkey" FOREIGN KEY ("userId", "goalId") REFERENCES "FinancialGoal"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
