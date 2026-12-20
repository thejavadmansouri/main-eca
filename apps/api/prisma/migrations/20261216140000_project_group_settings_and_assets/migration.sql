ALTER TABLE "ChatGroup" ADD COLUMN IF NOT EXISTS "projectSettings" JSONB;

CREATE TABLE IF NOT EXISTS "ProjectGroupAsset" (
  "id" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "dimensions" TEXT,
  "notes" TEXT,
  "attachmentId" TEXT,
  "attachmentUrl" TEXT,
  "fileName" TEXT,
  "mimeType" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ProjectGroupAsset_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProjectGroupAsset_groupId_kind_createdAt_idx"
  ON "ProjectGroupAsset"("groupId", "kind", "createdAt");

CREATE INDEX IF NOT EXISTS "ProjectGroupAsset_attachmentId_idx"
  ON "ProjectGroupAsset"("attachmentId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ProjectGroupAsset_groupId_fkey'
  ) THEN
    ALTER TABLE "ProjectGroupAsset"
      ADD CONSTRAINT "ProjectGroupAsset_groupId_fkey"
      FOREIGN KEY ("groupId") REFERENCES "ChatGroup"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ProjectGroupAsset_createdById_fkey'
  ) THEN
    ALTER TABLE "ProjectGroupAsset"
      ADD CONSTRAINT "ProjectGroupAsset_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "User"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
