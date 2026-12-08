CREATE TABLE IF NOT EXISTS "VeneerStockItem" (
  "id" TEXT NOT NULL,
  "barcode" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "stockKind" TEXT NOT NULL DEFAULT 'PVC_MEMBRANE_ROLL',
  "colorCode" TEXT NOT NULL,
  "colorName" TEXT,
  "finishType" TEXT,
  "widthMm" DOUBLE PRECISION NOT NULL,
  "initialLengthMm" DOUBLE PRECISION NOT NULL,
  "remainingLengthMm" DOUBLE PRECISION NOT NULL,
  "thicknessMm" DOUBLE PRECISION NOT NULL DEFAULT 0.4,
  "leafCount" INTEGER,
  "remainingLeaves" INTEGER,
  "grainDirection" TEXT NOT NULL DEFAULT 'LENGTHWISE',
  "warehouseId" TEXT,
  "shelfLocation" TEXT,
  "lotNumber" TEXT,
  "unitPricePerSqM" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "lowStockThresholdMm" DOUBLE PRECISION NOT NULL DEFAULT 5000,
  "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VeneerStockItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "VeneerStockItem_barcode_key" ON "VeneerStockItem"("barcode");
CREATE INDEX IF NOT EXISTS "VeneerStockItem_barcode_idx" ON "VeneerStockItem"("barcode");
CREATE INDEX IF NOT EXISTS "VeneerStockItem_colorCode_idx" ON "VeneerStockItem"("colorCode");
CREATE INDEX IF NOT EXISTS "VeneerStockItem_stockKind_status_idx" ON "VeneerStockItem"("stockKind", "status");

CREATE TABLE IF NOT EXISTS "VeneerConsumptionLog" (
  "id" TEXT NOT NULL,
  "requestId" TEXT,
  "veneerStockId" TEXT NOT NULL,
  "productionOrderId" TEXT,
  "operatorUserId" TEXT,
  "operatorName" TEXT NOT NULL,
  "usedLengthMm" DOUBLE PRECISION NOT NULL,
  "usedLeaves" INTEGER,
  "remainingAfterMm" DOUBLE PRECISION NOT NULL,
  "partsCount" INTEGER NOT NULL DEFAULT 0,
  "netPiecesAreaSqM" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "grossConsumedAreaSqM" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "wastePercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "costAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "layoutSnapshot" JSONB,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VeneerConsumptionLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "VeneerConsumptionLog_requestId_key" ON "VeneerConsumptionLog"("requestId");
CREATE INDEX IF NOT EXISTS "VeneerConsumptionLog_veneerStockId_createdAt_idx" ON "VeneerConsumptionLog"("veneerStockId", "createdAt");
CREATE INDEX IF NOT EXISTS "VeneerConsumptionLog_productionOrderId_idx" ON "VeneerConsumptionLog"("productionOrderId");

DO $$ BEGIN
  ALTER TABLE "VeneerConsumptionLog" ADD CONSTRAINT "VeneerConsumptionLog_veneerStockId_fkey" FOREIGN KEY ("veneerStockId") REFERENCES "VeneerStockItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "VeneerConsumptionLog" ADD CONSTRAINT "VeneerConsumptionLog_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
