-- AlterTable: persistent atomic cron lock, round-robin cursor, alert state & baseline
ALTER TABLE "AutomationPreference"
ADD COLUMN "autoSyncLockId" VARCHAR(64),
ADD COLUMN "autoSyncLockExpiresAt" TIMESTAMPTZ(3),
ADD COLUMN "autoSyncCursorConnectionId" UUID,
ADD COLUMN "lastSyncAlertState" VARCHAR(32),
ADD COLUMN "lastSyncAlertAt" TIMESTAMPTZ(3),
ADD COLUMN "notificationBaselineAt" TIMESTAMPTZ(3);

-- AlterTable: wealth snapshot freshness & liabilities completeness tracking
ALTER TABLE "WealthHistorySnapshot"
ADD COLUMN "sourceObservedAt" TIMESTAMPTZ(3),
ADD COLUMN "liabilitiesComplete" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable: atomic delivery claim, retry backoff & expiration tracking
ALTER TABLE "NotificationDelivery"
ALTER COLUMN "attemptCount" SET DEFAULT 0,
ADD COLUMN "nextRetryAt" TIMESTAMPTZ(3),
ADD COLUMN "expiresAt" TIMESTAMPTZ(3),
ADD COLUMN "claimToken" VARCHAR(64),
ADD COLUMN "claimedAt" TIMESTAMPTZ(3),
ADD COLUMN "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "NotificationDelivery_userId_status_nextRetryAt_idx" ON "NotificationDelivery"("userId", "status", "nextRetryAt");
