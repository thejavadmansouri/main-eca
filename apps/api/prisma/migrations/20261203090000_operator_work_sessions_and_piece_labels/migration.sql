-- Piece label issue/reprint tracking. The base table existed only through
-- db push in some installations, so create it defensively before altering.
CREATE TABLE IF NOT EXISTS "PartBarcodePrintLog" (
  "id" TEXT NOT NULL,
  "partId" TEXT NOT NULL,
  "barcode" TEXT NOT NULL,
  "printedBy" TEXT NOT NULL,
  "userId" TEXT,
  "reason" TEXT NOT NULL DEFAULT 'INITIAL',
  "notes" TEXT,
  "printedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PartBarcodePrintLog_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "PartBarcodePrintLog"
  ADD COLUMN IF NOT EXISTS "action" TEXT NOT NULL DEFAULT 'REPRINT';
-- Legacy rows predate physical piece tracking, so their piece is unknown and
-- reserved as 0. New labels always pass an explicit piece >= 1.
ALTER TABLE "PartBarcodePrintLog"
  ADD COLUMN IF NOT EXISTS "pieceIndex" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PartBarcodePrintLog"
  ALTER COLUMN "pieceIndex" SET DEFAULT 1;
ALTER TABLE "PartBarcodePrintLog"
  ADD COLUMN IF NOT EXISTS "requestId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "PartBarcodePrintLog_requestId_key"
  ON "PartBarcodePrintLog"("requestId");
CREATE INDEX IF NOT EXISTS "PartBarcodePrintLog_partId_pieceIndex_idx"
  ON "PartBarcodePrintLog"("partId", "pieceIndex");
CREATE INDEX IF NOT EXISTS "PartBarcodePrintLog_partId_action_idx"
  ON "PartBarcodePrintLog"("partId", "action");
CREATE INDEX IF NOT EXISTS "PartBarcodePrintLog_barcode_idx"
  ON "PartBarcodePrintLog"("barcode");
CREATE INDEX IF NOT EXISTS "PartBarcodePrintLog_printedAt_idx"
  ON "PartBarcodePrintLog"("printedAt");

-- Persistent operator work sessions. One row is a start/finish interval and
-- requestId makes retries safe across network failures.
CREATE TABLE IF NOT EXISTS "OperatorWorkSession" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "productionOrderId" TEXT,
  "partId" TEXT,
  "stationCode" TEXT NOT NULL,
  "operatorUserId" TEXT,
  "operatorName" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "durationMinutes" DOUBLE PRECISION,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OperatorWorkSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "OperatorWorkSession_requestId_key"
  ON "OperatorWorkSession"("requestId");
CREATE INDEX IF NOT EXISTS "OperatorWorkSession_productionOrderId_stationCode_idx"
  ON "OperatorWorkSession"("productionOrderId", "stationCode");
CREATE INDEX IF NOT EXISTS "OperatorWorkSession_operatorUserId_status_idx"
  ON "OperatorWorkSession"("operatorUserId", "status");
CREATE INDEX IF NOT EXISTS "OperatorWorkSession_startedAt_idx"
  ON "OperatorWorkSession"("startedAt");

-- Add foreign keys only when the referenced legacy tables exist and the
-- constraint is not already present (db push may have created it).
DO $$
BEGIN
  IF to_regclass('public."PartBarcodePrintLog"') IS NOT NULL
     AND to_regclass('public."CuttingListItem"') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint WHERE conname = 'PartBarcodePrintLog_partId_fkey'
     ) THEN
    ALTER TABLE "PartBarcodePrintLog"
      ADD CONSTRAINT "PartBarcodePrintLog_partId_fkey"
      FOREIGN KEY ("partId") REFERENCES "CuttingListItem"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF to_regclass('public."ProductionOrder"') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint WHERE conname = 'OperatorWorkSession_productionOrderId_fkey'
     ) THEN
    ALTER TABLE "OperatorWorkSession"
      ADD CONSTRAINT "OperatorWorkSession_productionOrderId_fkey"
      FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF to_regclass('public."CuttingListItem"') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint WHERE conname = 'OperatorWorkSession_partId_fkey'
     ) THEN
    ALTER TABLE "OperatorWorkSession"
      ADD CONSTRAINT "OperatorWorkSession_partId_fkey"
      FOREIGN KEY ("partId") REFERENCES "CuttingListItem"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF to_regclass('public."User"') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint WHERE conname = 'OperatorWorkSession_operatorUserId_fkey'
     ) THEN
    ALTER TABLE "OperatorWorkSession"
      ADD CONSTRAINT "OperatorWorkSession_operatorUserId_fkey"
      FOREIGN KEY ("operatorUserId") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
