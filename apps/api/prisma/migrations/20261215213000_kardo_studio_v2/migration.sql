-- Kardo Door & Facade Studio v2 (Milestone M2-Part 1)
-- Strictly additive, backward-compatible migration + non-destructive backfill.

-- 1. WoodMaterialProfile: Engineering metadata linked optionally 1:1 to Product
CREATE TABLE IF NOT EXISTS "WoodMaterialProfile" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "nameFa" TEXT NOT NULL,
  "productId" TEXT,
  "mappingStatus" TEXT NOT NULL DEFAULT 'EXPERIMENTAL',
  "materialKind" TEXT NOT NULL,
  "nominalThicknessMm" DOUBLE PRECISION NOT NULL,
  "actualThicknessMm" DOUBLE PRECISION,
  "allowedSheetSizes" JSONB NOT NULL,
  "hasGrain" BOOLEAN NOT NULL DEFAULT false,
  "defaultGrain" TEXT NOT NULL DEFAULT 'NONE',
  "allowRotation" BOOLEAN NOT NULL DEFAULT true,
  "veneerType" TEXT,
  "colorCode" TEXT,
  "bendable" BOOLEAN NOT NULL DEFAULT false,
  "minBendRadiusMm" DOUBLE PRECISION,
  "curveMethodLimits" JSONB,
  "isExperimental" BOOLEAN NOT NULL DEFAULT true,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "WoodMaterialProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WoodMaterialProfile_code_key"
  ON "WoodMaterialProfile" ("code");

CREATE UNIQUE INDEX IF NOT EXISTS "WoodMaterialProfile_productId_key"
  ON "WoodMaterialProfile" ("productId");

CREATE INDEX IF NOT EXISTS "WoodMaterialProfile_materialKind_isActive_idx"
  ON "WoodMaterialProfile" ("materialKind", "isActive");

CREATE INDEX IF NOT EXISTS "WoodMaterialProfile_mappingStatus_idx"
  ON "WoodMaterialProfile" ("mappingStatus");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WoodMaterialProfile_productId_fkey') THEN
    ALTER TABLE "WoodMaterialProfile"
      ADD CONSTRAINT "WoodMaterialProfile_productId_fkey"
      FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 2. WorkshopEngineeringSettings: Versioned workshop limits, tools & calibration status
CREATE TABLE IF NOT EXISTS "WorkshopEngineeringSettings" (
  "id" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "isExperimental" BOOLEAN NOT NULL DEFAULT true,
  "calibrationStatus" TEXT NOT NULL DEFAULT 'DEFAULT',
  "calibratedAt" TIMESTAMP(3),
  "calibratedById" TEXT,
  "calibrationNote" TEXT,
  "settingsJson" JSONB NOT NULL,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "WorkshopEngineeringSettings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WorkshopEngineeringSettings_version_key"
  ON "WorkshopEngineeringSettings" ("version");

CREATE INDEX IF NOT EXISTS "WorkshopEngineeringSettings_isActive_version_idx"
  ON "WorkshopEngineeringSettings" ("isActive", "version");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WorkshopEngineeringSettings_calibratedById_fkey') THEN
    ALTER TABLE "WorkshopEngineeringSettings"
      ADD CONSTRAINT "WorkshopEngineeringSettings_calibratedById_fkey"
      FOREIGN KEY ("calibratedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 3. WoodOrderDraft: Free-entry isolation, customer assignment, optimistic revision & conversion tracking
ALTER TABLE "WoodOrderDraft"
  ADD COLUMN IF NOT EXISTS "isFreeEntry" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "customerId" TEXT,
  ADD COLUMN IF NOT EXISTS "revision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "convertedOrderId" TEXT,
  ADD COLUMN IF NOT EXISTS "convertedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "WoodOrderDraft_isFreeEntry_createdById_deletedAt_idx"
  ON "WoodOrderDraft" ("isFreeEntry", "createdById", "deletedAt");

CREATE INDEX IF NOT EXISTS "WoodOrderDraft_customerId_idx"
  ON "WoodOrderDraft" ("customerId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WoodOrderDraft_customerId_fkey') THEN
    ALTER TABLE "WoodOrderDraft"
      ADD CONSTRAINT "WoodOrderDraft_customerId_fkey"
      FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WoodOrderDraft_convertedOrderId_fkey') THEN
    ALTER TABLE "WoodOrderDraft"
      ADD CONSTRAINT "WoodOrderDraft_convertedOrderId_fkey"
      FOREIGN KEY ("convertedOrderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. StudioTemplate: Separate technical type from display category, folder, tags & experimental marker
ALTER TABLE "StudioTemplate"
  ADD COLUMN IF NOT EXISTS "templateType" TEXT,
  ADD COLUMN IF NOT EXISTS "displayCategory" TEXT,
  ADD COLUMN IF NOT EXISTS "folderName" TEXT,
  ADD COLUMN IF NOT EXISTS "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "isExperimental" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "StudioTemplate_displayCategory_isActive_idx"
  ON "StudioTemplate" ("displayCategory", "isActive");

-- Non-destructive backfill of templateType from legacy category
UPDATE "StudioTemplate"
  SET "templateType" = "category"
  WHERE "templateType" IS NULL;

-- 5. ProductionOrder: Optional unique trace link back to originating WoodOrderDraft
ALTER TABLE "ProductionOrder"
  ADD COLUMN IF NOT EXISTS "sourceDraftId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "ProductionOrder_sourceDraftId_key"
  ON "ProductionOrder" ("sourceDraftId");
