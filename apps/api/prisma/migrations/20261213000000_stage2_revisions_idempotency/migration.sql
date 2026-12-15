-- Stage 2.0: Immutable ProductionOrderRevision history, idempotency, and stable studioRowId

ALTER TABLE "ProductionOrder"
  ADD COLUMN IF NOT EXISTS "currentRevisionNumber" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "activeRevisionId" TEXT;

ALTER TABLE "CuttingListItem"
  ADD COLUMN IF NOT EXISTS "studioRowId" TEXT;

CREATE INDEX IF NOT EXISTS "CuttingListItem_productionOrderId_studioRowId_idx"
  ON "CuttingListItem" ("productionOrderId", "studioRowId");

CREATE INDEX IF NOT EXISTS "CuttingListItem_productionOrderId_partIdKey_idx"
  ON "CuttingListItem" ("productionOrderId", "partIdKey");

CREATE TABLE IF NOT EXISTS "ProductionOrderRevision" (
  "id" TEXT NOT NULL,
  "productionOrderId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "idempotencyKey" TEXT,
  "payloadHash" TEXT NOT NULL,
  "engineSnapshot" JSONB NOT NULL,
  "engineSchemaVersion" INTEGER NOT NULL DEFAULT 2,
  "engineVersion" TEXT NOT NULL,
  "workshopStandardsSnapshot" JSONB NOT NULL,
  "responsePayload" JSONB,
  "dfmStatus" TEXT NOT NULL DEFAULT 'OK',
  "warningAcknowledged" BOOLEAN NOT NULL DEFAULT false,
  "warningAcknowledgedBy" TEXT,
  "warningAcknowledgmentNote" TEXT,
  "acknowledgedWarningCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "changedBy" TEXT,
  "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reason" TEXT NOT NULL,
  "previousRevisionId" TEXT,

  CONSTRAINT "ProductionOrderRevision_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductionOrderRevision_productionOrderId_fkey"
    FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProductionOrderRevision_previousRevisionId_fkey"
    FOREIGN KEY ("previousRevisionId") REFERENCES "ProductionOrderRevision"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProductionOrderRevision_productionOrderId_revisionNumber_key"
  ON "ProductionOrderRevision" ("productionOrderId", "revisionNumber");

-- Partial unique index allows multiple NULL idempotencyKey revisions while enforcing non-null idempotency
CREATE UNIQUE INDEX IF NOT EXISTS "ProductionOrderRevision_productionOrderId_idempotencyKey_key"
  ON "ProductionOrderRevision" ("productionOrderId", "idempotencyKey")
  WHERE "idempotencyKey" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "ProductionOrderRevision_productionOrderId_changedAt_idx"
  ON "ProductionOrderRevision" ("productionOrderId", "changedAt");

CREATE INDEX IF NOT EXISTS "ProductionOrderRevision_previousRevisionId_idx"
  ON "ProductionOrderRevision" ("previousRevisionId");
