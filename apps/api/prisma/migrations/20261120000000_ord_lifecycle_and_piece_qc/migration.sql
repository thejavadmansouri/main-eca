-- AlterTable: ProductionOrder
ALTER TABLE "ProductionOrder" ADD COLUMN IF NOT EXISTS "deliveryDestination" TEXT DEFAULT 'NOT_SPECIFIED';
ALTER TABLE "ProductionOrder" ADD COLUMN IF NOT EXISTS "deliveryAddress" TEXT;
ALTER TABLE "ProductionOrder" ADD COLUMN IF NOT EXISTS "requiredServices" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ProductionOrder" ADD COLUMN IF NOT EXISTS "initialMaterials" JSONB;

-- AlterTable: CuttingListItem
ALTER TABLE "CuttingListItem" ADD COLUMN IF NOT EXISTS "pieceStatuses" JSONB;

-- AlterTable: StationHandoverLog
ALTER TABLE "StationHandoverLog" ADD COLUMN IF NOT EXISTS "pieceIndex" INTEGER DEFAULT 1;
ALTER TABLE "StationHandoverLog" ADD COLUMN IF NOT EXISTS "disposition" TEXT;
