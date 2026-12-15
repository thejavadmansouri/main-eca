-- Phase 4: Central Notification Bulletins, Revisions, Per-Recipient State, Comments, and Stable Computed Alert Lifecycle Policy
-- Additive and idempotent migration (preserves all existing data).

ALTER TABLE "StaffNotification"
  ADD COLUMN IF NOT EXISTS "bulletinId" TEXT;

CREATE TABLE IF NOT EXISTS "NotificationBulletin" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'ANNOUNCEMENT',
  "linkUrl" TEXT,
  "sourceType" TEXT,
  "sourceId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
  "currentVersion" INTEGER NOT NULL DEFAULT 1,
  "audienceScope" TEXT NOT NULL DEFAULT 'ALL',
  "targetDepartmentIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "targetRoles" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "targetUserIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "requiresAck" BOOLEAN NOT NULL DEFAULT false,
  "allowComments" BOOLEAN NOT NULL DEFAULT true,
  "isPinned" BOOLEAN NOT NULL DEFAULT false,
  "createdById" TEXT NOT NULL,
  "updatedById" TEXT,
  "retractedAt" TIMESTAMP(3),
  "retractedById" TEXT,
  "retractReason" TEXT,
  "restoredAt" TIMESTAMP(3),
  "restoredById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationBulletin_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NotificationBulletinRevision" (
  "id" TEXT NOT NULL,
  "bulletinId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "action" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "linkUrl" TEXT,
  "audienceSnapshot" JSONB,
  "reason" TEXT,
  "actorUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationBulletinRevision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NotificationBulletinRecipient" (
  "id" TEXT NOT NULL,
  "bulletinId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "readAt" TIMESTAMP(3),
  "readVersion" INTEGER NOT NULL DEFAULT 0,
  "acknowledgedAt" TIMESTAMP(3),
  "acknowledgedVersion" INTEGER NOT NULL DEFAULT 0,
  "dismissedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationBulletinRecipient_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NotificationBulletinComment" (
  "id" TEXT NOT NULL,
  "bulletinId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "bulletinVersion" INTEGER NOT NULL DEFAULT 1,
  "isDeleted" BOOLEAN NOT NULL DEFAULT false,
  "deletedAt" TIMESTAMP(3),
  "deletedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationBulletinComment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SystemAlertState" (
  "id" TEXT NOT NULL,
  "alertKey" TEXT NOT NULL,
  "scope" TEXT NOT NULL DEFAULT 'GLOBAL',
  "userId" TEXT NOT NULL DEFAULT '',
  "route" TEXT,
  "title" TEXT,
  "status" TEXT NOT NULL DEFAULT 'HIDDEN',
  "fingerprint" TEXT,
  "reason" TEXT,
  "actorUserId" TEXT,
  "hiddenAt" TIMESTAMP(3),
  "restoredAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SystemAlertState_pkey" PRIMARY KEY ("id")
);

-- Foreign Keys (idempotent via pg_constraint checks)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffNotification_bulletinId_fkey') THEN
    ALTER TABLE "StaffNotification"
      ADD CONSTRAINT "StaffNotification_bulletinId_fkey"
      FOREIGN KEY ("bulletinId") REFERENCES "NotificationBulletin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletin_createdById_fkey') THEN
    ALTER TABLE "NotificationBulletin"
      ADD CONSTRAINT "NotificationBulletin_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletin_updatedById_fkey') THEN
    ALTER TABLE "NotificationBulletin"
      ADD CONSTRAINT "NotificationBulletin_updatedById_fkey"
      FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletin_retractedById_fkey') THEN
    ALTER TABLE "NotificationBulletin"
      ADD CONSTRAINT "NotificationBulletin_retractedById_fkey"
      FOREIGN KEY ("retractedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletin_restoredById_fkey') THEN
    ALTER TABLE "NotificationBulletin"
      ADD CONSTRAINT "NotificationBulletin_restoredById_fkey"
      FOREIGN KEY ("restoredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletinRevision_bulletinId_fkey') THEN
    ALTER TABLE "NotificationBulletinRevision"
      ADD CONSTRAINT "NotificationBulletinRevision_bulletinId_fkey"
      FOREIGN KEY ("bulletinId") REFERENCES "NotificationBulletin"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletinRevision_actorUserId_fkey') THEN
    ALTER TABLE "NotificationBulletinRevision"
      ADD CONSTRAINT "NotificationBulletinRevision_actorUserId_fkey"
      FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletinRecipient_bulletinId_fkey') THEN
    ALTER TABLE "NotificationBulletinRecipient"
      ADD CONSTRAINT "NotificationBulletinRecipient_bulletinId_fkey"
      FOREIGN KEY ("bulletinId") REFERENCES "NotificationBulletin"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletinRecipient_userId_fkey') THEN
    ALTER TABLE "NotificationBulletinRecipient"
      ADD CONSTRAINT "NotificationBulletinRecipient_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletinComment_bulletinId_fkey') THEN
    ALTER TABLE "NotificationBulletinComment"
      ADD CONSTRAINT "NotificationBulletinComment_bulletinId_fkey"
      FOREIGN KEY ("bulletinId") REFERENCES "NotificationBulletin"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletinComment_authorId_fkey') THEN
    ALTER TABLE "NotificationBulletinComment"
      ADD CONSTRAINT "NotificationBulletinComment_authorId_fkey"
      FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationBulletinComment_deletedById_fkey') THEN
    ALTER TABLE "NotificationBulletinComment"
      ADD CONSTRAINT "NotificationBulletinComment_deletedById_fkey"
      FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SystemAlertState_actorUserId_fkey') THEN
    ALTER TABLE "SystemAlertState"
      ADD CONSTRAINT "SystemAlertState_actorUserId_fkey"
      FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Indexes
CREATE INDEX IF NOT EXISTS "StaffNotification_bulletinId_idx" ON "StaffNotification"("bulletinId");
CREATE INDEX IF NOT EXISTS "NotificationBulletin_status_createdAt_idx" ON "NotificationBulletin"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "NotificationBulletin_isPinned_updatedAt_idx" ON "NotificationBulletin"("isPinned", "updatedAt");
CREATE INDEX IF NOT EXISTS "NotificationBulletin_sourceType_sourceId_idx" ON "NotificationBulletin"("sourceType", "sourceId");
CREATE UNIQUE INDEX IF NOT EXISTS "NotificationBulletinRevision_bulletinId_version_key" ON "NotificationBulletinRevision"("bulletinId", "version");
CREATE INDEX IF NOT EXISTS "NotificationBulletinRevision_bulletinId_createdAt_idx" ON "NotificationBulletinRevision"("bulletinId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "NotificationBulletinRecipient_bulletinId_userId_key" ON "NotificationBulletinRecipient"("bulletinId", "userId");
CREATE INDEX IF NOT EXISTS "NotificationBulletinRecipient_userId_isActive_idx" ON "NotificationBulletinRecipient"("userId", "isActive");
CREATE INDEX IF NOT EXISTS "NotificationBulletinRecipient_bulletinId_isActive_idx" ON "NotificationBulletinRecipient"("bulletinId", "isActive");
CREATE INDEX IF NOT EXISTS "NotificationBulletinComment_bulletinId_createdAt_idx" ON "NotificationBulletinComment"("bulletinId", "createdAt");
CREATE INDEX IF NOT EXISTS "NotificationBulletinComment_authorId_idx" ON "NotificationBulletinComment"("authorId");
CREATE UNIQUE INDEX IF NOT EXISTS "SystemAlertState_alertKey_scope_userId_key" ON "SystemAlertState"("alertKey", "scope", "userId");
CREATE INDEX IF NOT EXISTS "SystemAlertState_scope_status_idx" ON "SystemAlertState"("scope", "status");
CREATE INDEX IF NOT EXISTS "SystemAlertState_userId_status_idx" ON "SystemAlertState"("userId", "status");
CREATE INDEX IF NOT EXISTS "SystemAlertState_route_scope_status_idx" ON "SystemAlertState"("route", "scope", "status");
