-- CreateTable: atomic, history-independent rate limit, concurrency lock & daily provider budget
CREATE TABLE "NanceUsageQuota" (
    "userId" UUID NOT NULL,
    "windowStart" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "windowCount" INTEGER NOT NULL DEFAULT 0,
    "dailyDay" VARCHAR(10) NOT NULL DEFAULT '',
    "dailyCalls" INTEGER NOT NULL DEFAULT 0,
    "activeLockId" VARCHAR(64),
    "activeLockExpiresAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "NanceUsageQuota_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "NanceUsageQuota" ADD CONSTRAINT "NanceUsageQuota_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
