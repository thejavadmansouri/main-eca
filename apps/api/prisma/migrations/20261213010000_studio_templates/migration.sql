-- Wave 1 Milestone 2.1B: 3-Level Studio Presets / Templates

CREATE TABLE IF NOT EXISTS "StudioTemplate" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "nameFa" TEXT NOT NULL,
  "descriptionFa" TEXT,
  "level" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "schemaVersion" INTEGER NOT NULL DEFAULT 1,
  "payload" JSONB NOT NULL,
  "ownerUserId" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "StudioTemplate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudioTemplate_ownerUserId_fkey"
    FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "StudioTemplate_code_key"
  ON "StudioTemplate" ("code");

CREATE INDEX IF NOT EXISTS "StudioTemplate_level_category_isActive_idx"
  ON "StudioTemplate" ("level", "category", "isActive");

CREATE INDEX IF NOT EXISTS "StudioTemplate_ownerUserId_idx"
  ON "StudioTemplate" ("ownerUserId");
