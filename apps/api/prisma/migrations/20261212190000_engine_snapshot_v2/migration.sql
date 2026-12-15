-- Deliverable 1C: Additive Snapshot v2 persistence columns

ALTER TABLE "ProductionOrder"
  ADD COLUMN IF NOT EXISTS "engineSnapshot" JSONB,
  ADD COLUMN IF NOT EXISTS "engineSchemaVersion" INTEGER;

ALTER TABLE "CuttingListItem"
  ADD COLUMN IF NOT EXISTS "partIdKey" TEXT;

ALTER TABLE "WoodOrderDraft"
  ADD COLUMN IF NOT EXISTS "engineSnapshot" JSONB,
  ADD COLUMN IF NOT EXISTS "engineSchemaVersion" INTEGER;
