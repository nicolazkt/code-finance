-- CreateTable: owner-isolated Nance AI conversation history
CREATE TABLE "NanceConversation" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "NanceConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable: owner-isolated Nance AI chat messages (bounded context + rate-limit index)
CREATE TABLE "NanceMessage" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "role" VARCHAR(16) NOT NULL,
    "content" TEXT NOT NULL,
    "toolsUsed" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "moduleLinks" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NanceMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NanceConversation_userId_id_key" ON "NanceConversation"("userId", "id");

-- CreateIndex
CREATE INDEX "NanceConversation_userId_updatedAt_idx" ON "NanceConversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "NanceMessage_userId_conversationId_createdAt_idx" ON "NanceMessage"("userId", "conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "NanceMessage_userId_role_createdAt_idx" ON "NanceMessage"("userId", "role", "createdAt");

-- AddForeignKey
ALTER TABLE "NanceConversation" ADD CONSTRAINT "NanceConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NanceMessage" ADD CONSTRAINT "NanceMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NanceMessage" ADD CONSTRAINT "NanceMessage_userId_conversationId_fkey" FOREIGN KEY ("userId", "conversationId") REFERENCES "NanceConversation"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
