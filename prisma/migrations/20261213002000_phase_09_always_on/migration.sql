-- Phase 09: Always On (Additive schema for automation preferences, daily wealth history,
-- subscription overrides, persistent notifications, Web Push subscriptions, and deliveries)

CREATE TABLE "AutomationPreference" (
    "userId" UUID NOT NULL,
    "autoSyncEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lastAutoSyncRunAt" TIMESTAMPTZ(3),
    "lastAutoSyncStatus" VARCHAR(32),
    "lastAutoSyncSummary" JSONB,
    "pushEnabled" BOOLEAN NOT NULL DEFAULT false,
    "notifySubscriptions" BOOLEAN NOT NULL DEFAULT true,
    "notifyBills" BOOLEAN NOT NULL DEFAULT true,
    "notifyBudgets" BOOLEAN NOT NULL DEFAULT true,
    "notifyGoals" BOOLEAN NOT NULL DEFAULT true,
    "notifySync" BOOLEAN NOT NULL DEFAULT true,
    "notifySyncSuccess" BOOLEAN NOT NULL DEFAULT false,
    "notifyIntelligence" BOOLEAN NOT NULL DEFAULT true,
    "dailyDigestEnabled" BOOLEAN NOT NULL DEFAULT false,
    "quietHoursEnabled" BOOLEAN NOT NULL DEFAULT true,
    "quietHoursStart" INTEGER NOT NULL DEFAULT 22,
    "quietHoursEnd" INTEGER NOT NULL DEFAULT 8,
    "detailedPushAllowed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AutomationPreference_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "WealthHistorySnapshot" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "observedOn" DATE NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'BRL',
    "bankBalanceTotal" DECIMAL(36,8),
    "investmentsTotal" DECIMAL(36,8),
    "knownLiabilitiesTotal" DECIMAL(36,8),
    "knownAssetsTotal" DECIMAL(36,8),
    "estimatedNetWealth" DECIMAL(36,8),
    "coveredConnections" INTEGER NOT NULL DEFAULT 0,
    "totalConnections" INTEGER NOT NULL DEFAULT 0,
    "cohort" VARCHAR(64) NOT NULL,
    "hasOverlap" BOOLEAN NOT NULL DEFAULT false,
    "isStale" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WealthHistorySnapshot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SubscriptionOverride" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "signature" VARCHAR(180) NOT NULL,
    "customName" VARCHAR(80),
    "categoryKind" VARCHAR(32),
    "cadenceOverride" VARCHAR(24),
    "statusOverride" VARCHAR(24),
    "note" VARCHAR(240),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SubscriptionOverride_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AppNotification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "dedupeKey" VARCHAR(180) NOT NULL,
    "category" VARCHAR(32) NOT NULL,
    "severity" VARCHAR(16) NOT NULL DEFAULT 'info',
    "title" VARCHAR(140) NOT NULL,
    "body" VARCHAR(360) NOT NULL,
    "privateTitle" VARCHAR(140) NOT NULL,
    "privateBody" VARCHAR(240) NOT NULL,
    "href" VARCHAR(180) NOT NULL,
    "entityRef" VARCHAR(120),
    "readAt" TIMESTAMPTZ(3),
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppNotification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PushSubscriptionRecord" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "endpointHash" VARCHAR(64) NOT NULL,
    "p256dh" VARCHAR(255) NOT NULL,
    "auth" VARCHAR(128) NOT NULL,
    "deviceLabel" VARCHAR(80) NOT NULL DEFAULT 'Dispositivo',
    "userAgentSummary" VARCHAR(120),
    "lastDeliveredAt" TIMESTAMPTZ(3),
    "lastFailureCode" INTEGER,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PushSubscriptionRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationDelivery" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "notificationId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "status" VARCHAR(24) NOT NULL,
    "httpStatus" INTEGER,
    "attemptCount" INTEGER NOT NULL DEFAULT 1,
    "deliveredAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WealthHistorySnapshot_userId_observedOn_key" ON "WealthHistorySnapshot"("userId", "observedOn");
CREATE INDEX "WealthHistorySnapshot_userId_observedOn_idx" ON "WealthHistorySnapshot"("userId", "observedOn");

CREATE UNIQUE INDEX "SubscriptionOverride_userId_signature_key" ON "SubscriptionOverride"("userId", "signature");
CREATE INDEX "SubscriptionOverride_userId_statusOverride_idx" ON "SubscriptionOverride"("userId", "statusOverride");

CREATE UNIQUE INDEX "AppNotification_userId_id_key" ON "AppNotification"("userId", "id");
CREATE UNIQUE INDEX "AppNotification_userId_dedupeKey_key" ON "AppNotification"("userId", "dedupeKey");
CREATE INDEX "AppNotification_userId_archivedAt_createdAt_idx" ON "AppNotification"("userId", "archivedAt", "createdAt");
CREATE INDEX "AppNotification_userId_readAt_idx" ON "AppNotification"("userId", "readAt");

CREATE UNIQUE INDEX "PushSubscriptionRecord_userId_id_key" ON "PushSubscriptionRecord"("userId", "id");
CREATE UNIQUE INDEX "PushSubscriptionRecord_userId_endpointHash_key" ON "PushSubscriptionRecord"("userId", "endpointHash");
CREATE INDEX "PushSubscriptionRecord_userId_revokedAt_idx" ON "PushSubscriptionRecord"("userId", "revokedAt");

CREATE UNIQUE INDEX "NotificationDelivery_notificationId_subscriptionId_key" ON "NotificationDelivery"("notificationId", "subscriptionId");
CREATE INDEX "NotificationDelivery_userId_createdAt_idx" ON "NotificationDelivery"("userId", "createdAt");

ALTER TABLE "AutomationPreference" ADD CONSTRAINT "AutomationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WealthHistorySnapshot" ADD CONSTRAINT "WealthHistorySnapshot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubscriptionOverride" ADD CONSTRAINT "SubscriptionOverride_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppNotification" ADD CONSTRAINT "AppNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PushSubscriptionRecord" ADD CONSTRAINT "PushSubscriptionRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_userId_notificationId_fkey" FOREIGN KEY ("userId", "notificationId") REFERENCES "AppNotification"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_userId_subscriptionId_fkey" FOREIGN KEY ("userId", "subscriptionId") REFERENCES "PushSubscriptionRecord"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
