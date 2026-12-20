-- Additive migration for AI provider settings, editable model pricing (USD -> Toman), and AI/quick-answer usage logs.

CREATE TABLE IF NOT EXISTS "AiProviderSetting" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'gemini',
    "model" TEXT NOT NULL DEFAULT 'gemini-3.5-flash-lite',
    "designModel" TEXT DEFAULT 'gemini-3.5-flash',
    "baseUrl" TEXT,
    "apiKeyEnc" TEXT,
    "apiKeyLast4" TEXT,
    "webhookUrl" TEXT,
    "webhookSecretEnc" TEXT,
    "usdToTomanRate" DOUBLE PRECISION NOT NULL DEFAULT 100000,
    "monthlyBudgetToman" DOUBLE PRECISION,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastTestedAt" TIMESTAMP(3),
    "lastTestOk" BOOLEAN,
    "lastTestMessage" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiProviderSetting_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AiModelPrice" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "inputPer1mUsd" DOUBLE PRECISION NOT NULL,
    "outputPer1mUsd" DOUBLE PRECISION NOT NULL,
    "notes" TEXT,
    "isEstimated" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiModelPrice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AiUsageLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionId" TEXT,
    "draftId" TEXT,
    "source" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "intent" TEXT,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "thoughtsTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "costToman" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "exchangeRate" DOUBLE PRECISION NOT NULL DEFAULT 100000,
    "durationMs" INTEGER,
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUsageLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AiProviderSetting_isActive_updatedAt_idx" ON "AiProviderSetting"("isActive", "updatedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "AiModelPrice_provider_model_key" ON "AiModelPrice"("provider", "model");
CREATE INDEX IF NOT EXISTS "AiUsageLog_userId_createdAt_idx" ON "AiUsageLog"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "AiUsageLog_draftId_createdAt_idx" ON "AiUsageLog"("draftId", "createdAt");
CREATE INDEX IF NOT EXISTS "AiUsageLog_sessionId_idx" ON "AiUsageLog"("sessionId");
CREATE INDEX IF NOT EXISTS "AiUsageLog_createdAt_idx" ON "AiUsageLog"("createdAt");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AiProviderSetting_updatedById_fkey') THEN
        ALTER TABLE "AiProviderSetting" ADD CONSTRAINT "AiProviderSetting_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AiUsageLog_userId_fkey') THEN
        ALTER TABLE "AiUsageLog" ADD CONSTRAINT "AiUsageLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AiUsageLog_sessionId_fkey') THEN
        ALTER TABLE "AiUsageLog" ADD CONSTRAINT "AiUsageLog_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudioAgentSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AiUsageLog_draftId_fkey') THEN
        ALTER TABLE "AiUsageLog" ADD CONSTRAINT "AiUsageLog_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "WoodOrderDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

INSERT INTO "AiModelPrice" ("id", "provider", "model", "displayName", "inputPer1mUsd", "outputPer1mUsd", "notes", "isEstimated", "updatedAt")
VALUES
    ('price-gemini-3-5-flash-lite', 'gemini', 'gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite (پیشنهادی عمومی)', 0.10, 0.40, 'نرخ برآوردی اولیه — از پنل قابل ویرایش است', true, CURRENT_TIMESTAMP),
    ('price-gemini-3-5-flash', 'gemini', 'gemini-3.5-flash', 'Gemini 3.5 Flash (طراحی دقیق)', 0.30, 2.50, 'نرخ برآوردی اولیه — از پنل قابل ویرایش است', true, CURRENT_TIMESTAMP),
    ('price-gemini-3-flash-preview', 'gemini', 'gemini-3-flash-preview', 'Gemini 3 Flash Preview', 0.50, 3.00, 'نرخ برآوردی اولیه — از پنل قابل ویرایش است', true, CURRENT_TIMESTAMP),
    ('price-gemini-3-1-pro-preview', 'gemini', 'gemini-3.1-pro-preview', 'Gemini 3.1 Pro Preview', 1.25, 10.00, 'نرخ برآوردی اولیه — از پنل قابل ویرایش است', true, CURRENT_TIMESTAMP),
    ('price-openai-gpt-4o-mini', 'openai', 'gpt-4o-mini', 'GPT-4o mini', 0.15, 0.60, 'نرخ رسمی هر ۱ میلیون توکن', false, CURRENT_TIMESTAMP),
    ('price-openai-gpt-4-1-mini', 'openai', 'gpt-4.1-mini', 'GPT-4.1 mini', 0.40, 1.60, 'نرخ رسمی هر ۱ میلیون توکن', false, CURRENT_TIMESTAMP),
    ('price-openai-gpt-4-1', 'openai', 'gpt-4.1', 'GPT-4.1', 2.00, 8.00, 'نرخ رسمی هر ۱ میلیون توکن', false, CURRENT_TIMESTAMP),
    ('price-anthropic-haiku-4-5', 'anthropic', 'claude-haiku-4-5', 'Claude Haiku 4.5', 1.00, 5.00, 'نرخ رسمی هر ۱ میلیون توکن', false, CURRENT_TIMESTAMP),
    ('price-anthropic-sonnet-4', 'anthropic', 'claude-sonnet-4-20250514', 'Claude Sonnet 4', 3.00, 15.00, 'نرخ رسمی هر ۱ میلیون توکن', false, CURRENT_TIMESTAMP)
ON CONFLICT ("provider", "model") DO NOTHING;
