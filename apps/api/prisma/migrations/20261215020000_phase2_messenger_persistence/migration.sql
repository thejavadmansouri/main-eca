-- Phase 2: Server-authoritative Messenger persistence
-- Adds idempotency key (clientMessageId), structural replyToId, DM readAt receipt,
-- conversation mute & delivery cursor on ChatReadState, and server-side reactions,
-- pins, and bookmarks tables. Fully additive & backwards compatible.

-- 1. InternalMessage extensions
ALTER TABLE "InternalMessage"
  ADD COLUMN IF NOT EXISTS "clientMessageId" TEXT,
  ADD COLUMN IF NOT EXISTS "replyToId" TEXT,
  ADD COLUMN IF NOT EXISTS "readAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "InternalMessage_clientMessageId_key"
  ON "InternalMessage" ("clientMessageId");

CREATE INDEX IF NOT EXISTS "InternalMessage_replyToId_idx"
  ON "InternalMessage" ("replyToId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InternalMessage_replyToId_fkey'
  ) THEN
    ALTER TABLE "InternalMessage"
      ADD CONSTRAINT "InternalMessage_replyToId_fkey"
      FOREIGN KEY ("replyToId") REFERENCES "InternalMessage"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 2. ChatReadState extensions (delivery timestamp + mute)
ALTER TABLE "ChatReadState"
  ADD COLUMN IF NOT EXISTS "lastDeliveredAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "mutedUntil" TIMESTAMP(3);

-- 3. ChatMessageReaction
CREATE TABLE IF NOT EXISTS "ChatMessageReaction" (
  "id" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "emoji" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ChatMessageReaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ChatMessageReaction_messageId_fkey"
    FOREIGN KEY ("messageId") REFERENCES "InternalMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ChatMessageReaction_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ChatMessageReaction_messageId_userId_emoji_key"
  ON "ChatMessageReaction" ("messageId", "userId", "emoji");

CREATE INDEX IF NOT EXISTS "ChatMessageReaction_messageId_idx"
  ON "ChatMessageReaction" ("messageId");

CREATE INDEX IF NOT EXISTS "ChatMessageReaction_userId_idx"
  ON "ChatMessageReaction" ("userId");

-- 4. ChatMessagePin
CREATE TABLE IF NOT EXISTS "ChatMessagePin" (
  "id" TEXT NOT NULL,
  "conversationKey" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "pinnedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ChatMessagePin_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ChatMessagePin_messageId_fkey"
    FOREIGN KEY ("messageId") REFERENCES "InternalMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ChatMessagePin_pinnedById_fkey"
    FOREIGN KEY ("pinnedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ChatMessagePin_conversationKey_messageId_key"
  ON "ChatMessagePin" ("conversationKey", "messageId");

CREATE INDEX IF NOT EXISTS "ChatMessagePin_conversationKey_createdAt_idx"
  ON "ChatMessagePin" ("conversationKey", "createdAt");

CREATE INDEX IF NOT EXISTS "ChatMessagePin_messageId_idx"
  ON "ChatMessagePin" ("messageId");

-- 5. ChatMessageBookmark
CREATE TABLE IF NOT EXISTS "ChatMessageBookmark" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ChatMessageBookmark_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ChatMessageBookmark_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ChatMessageBookmark_messageId_fkey"
    FOREIGN KEY ("messageId") REFERENCES "InternalMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ChatMessageBookmark_userId_messageId_key"
  ON "ChatMessageBookmark" ("userId", "messageId");

CREATE INDEX IF NOT EXISTS "ChatMessageBookmark_userId_createdAt_idx"
  ON "ChatMessageBookmark" ("userId", "createdAt");

CREATE INDEX IF NOT EXISTS "ChatMessageBookmark_messageId_idx"
  ON "ChatMessageBookmark" ("messageId");
