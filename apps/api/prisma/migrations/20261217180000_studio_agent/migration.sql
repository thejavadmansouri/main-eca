-- Additive migration: Kardo Studio Agent (WoodOrderDraft approval flow, AgentAccessToken, StudioAgentSession, StudioAgentAuditLog, Telegram links)

-- 1. Extend WoodOrderDraft
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "approvalStatus" TEXT NOT NULL DEFAULT 'DRAFT';
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "approvalTokenHash" TEXT;
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "approvalTokenExpiresAt" TIMESTAMP(3);
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "clientApprovedName" TEXT;
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "clientApprovedAt" TIMESTAMP(3);
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "clientSignature" TEXT;
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "clientNote" TEXT;
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "managerApprovedById" TEXT;
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "managerApprovedAt" TIMESTAMP(3);
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "managerNote" TEXT;
ALTER TABLE "WoodOrderDraft" ADD COLUMN IF NOT EXISTS "createdByAgent" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS "WoodOrderDraft_approvalTokenHash_key" ON "WoodOrderDraft"("approvalTokenHash");
CREATE INDEX IF NOT EXISTS "WoodOrderDraft_approvalStatus_idx" ON "WoodOrderDraft"("approvalStatus");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WoodOrderDraft_managerApprovedById_fkey') THEN
        ALTER TABLE "WoodOrderDraft"
        ADD CONSTRAINT "WoodOrderDraft_managerApprovedById_fkey"
        FOREIGN KEY ("managerApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 2. AgentAccessToken
CREATE TABLE IF NOT EXISTS "AgentAccessToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY['studio:read', 'studio:write']::TEXT[],
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentAccessToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AgentAccessToken_tokenHash_key" ON "AgentAccessToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "AgentAccessToken_userId_revokedAt_idx" ON "AgentAccessToken"("userId", "revokedAt");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AgentAccessToken_userId_fkey') THEN
        ALTER TABLE "AgentAccessToken"
        ADD CONSTRAINT "AgentAccessToken_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 3. StudioAgentSession
CREATE TABLE IF NOT EXISTS "StudioAgentSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'web',
    "draftId" TEXT,
    "messages" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioAgentSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "StudioAgentSession_userId_updatedAt_idx" ON "StudioAgentSession"("userId", "updatedAt");
CREATE INDEX IF NOT EXISTS "StudioAgentSession_draftId_idx" ON "StudioAgentSession"("draftId");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StudioAgentSession_userId_fkey') THEN
        ALTER TABLE "StudioAgentSession"
        ADD CONSTRAINT "StudioAgentSession_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 4. StudioAgentAuditLog
CREATE TABLE IF NOT EXISTS "StudioAgentAuditLog" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT,
    "userId" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "resultSummary" JSONB NOT NULL,
    "draftId" TEXT,
    "revisionBefore" INTEGER,
    "revisionAfter" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudioAgentAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "StudioAgentAuditLog_userId_createdAt_idx" ON "StudioAgentAuditLog"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "StudioAgentAuditLog_draftId_createdAt_idx" ON "StudioAgentAuditLog"("draftId", "createdAt");
CREATE INDEX IF NOT EXISTS "StudioAgentAuditLog_sessionId_idx" ON "StudioAgentAuditLog"("sessionId");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StudioAgentAuditLog_sessionId_fkey') THEN
        ALTER TABLE "StudioAgentAuditLog"
        ADD CONSTRAINT "StudioAgentAuditLog_sessionId_fkey"
        FOREIGN KEY ("sessionId") REFERENCES "StudioAgentSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StudioAgentAuditLog_userId_fkey') THEN
        ALTER TABLE "StudioAgentAuditLog"
        ADD CONSTRAINT "StudioAgentAuditLog_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 5. TelegramAccountLink
CREATE TABLE IF NOT EXISTS "TelegramAccountLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "telegramUserId" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramAccountLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TelegramAccountLink_userId_key" ON "TelegramAccountLink"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "TelegramAccountLink_telegramUserId_key" ON "TelegramAccountLink"("telegramUserId");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TelegramAccountLink_userId_fkey') THEN
        ALTER TABLE "TelegramAccountLink"
        ADD CONSTRAINT "TelegramAccountLink_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 6. TelegramLinkCode
CREATE TABLE IF NOT EXISTS "TelegramLinkCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramLinkCode_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TelegramLinkCode_code_key" ON "TelegramLinkCode"("code");
CREATE INDEX IF NOT EXISTS "TelegramLinkCode_userId_expiresAt_idx" ON "TelegramLinkCode"("userId", "expiresAt");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TelegramLinkCode_userId_fkey') THEN
        ALTER TABLE "TelegramLinkCode"
        ADD CONSTRAINT "TelegramLinkCode_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
