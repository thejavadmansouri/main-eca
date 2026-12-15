-- فاز C پیام‌رسان: پیوست واقعی روی دیسک + گروه‌های کاری دیتابیسی.
--
-- ChatAttachment: جایگزین base64 داخل ستون JSON پیام. خودِ فایل روی دیسک
-- (storage/chat) است و فقط متادیتا اینجا نگه داشته می‌شود.
CREATE TABLE IF NOT EXISTS "ChatAttachment" (
  "id" TEXT NOT NULL,
  "uploaderId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "bytes" INTEGER NOT NULL,
  "storagePath" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChatAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ChatAttachment_uploaderId_idx" ON "ChatAttachment"("uploaderId");
CREATE INDEX IF NOT EXISTS "ChatAttachment_createdAt_idx" ON "ChatAttachment"("createdAt");

DO $$ BEGIN
  ALTER TABLE "ChatAttachment" ADD CONSTRAINT "ChatAttachment_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- گروه کاری سفارشی (قبلاً فقط localStorage کلاینت بود).
CREATE TABLE IF NOT EXISTS "ChatGroup" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "icon" TEXT NOT NULL DEFAULT '👥',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ChatGroup_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ChatGroup_createdById_idx" ON "ChatGroup"("createdById");

DO $$ BEGIN
  ALTER TABLE "ChatGroup" ADD CONSTRAINT "ChatGroup_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ChatGroupMember" (
  "groupId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChatGroupMember_pkey" PRIMARY KEY ("groupId", "userId")
);

CREATE INDEX IF NOT EXISTS "ChatGroupMember_userId_idx" ON "ChatGroupMember"("userId");

DO $$ BEGIN
  ALTER TABLE "ChatGroupMember" ADD CONSTRAINT "ChatGroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ChatGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ChatGroupMember" ADD CONSTRAINT "ChatGroupMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
