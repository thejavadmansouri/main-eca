-- Deliverable 1B.3: Physical-piece SUB_ASSEMBLY & concurrency-safe AssemblyPieceBinding

-- 1. Additive fields on CuttingListItem
ALTER TABLE "CuttingListItem"
  ADD COLUMN IF NOT EXISTS "partKind" TEXT NOT NULL DEFAULT 'COMPONENT',
  ADD COLUMN IF NOT EXISTS "materialRole" TEXT,
  ADD COLUMN IF NOT EXISTS "sheetNestable" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "materialCostExempt" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "replacesPieceBarcode" TEXT;

CREATE INDEX IF NOT EXISTS "CuttingListItem_partKind_idx"
  ON "CuttingListItem" ("partKind");

-- 2. AssemblyPieceBinding table
CREATE TABLE IF NOT EXISTS "AssemblyPieceBinding" (
  "id" TEXT NOT NULL,
  "productionOrderId" TEXT NOT NULL,
  "parentItemId" TEXT NOT NULL,
  "parentPieceIndex" INTEGER NOT NULL,
  "parentPieceBarcode" TEXT NOT NULL,
  "childItemId" TEXT,
  "childPieceIndex" INTEGER,
  "childPieceBarcode" TEXT,
  "bindingMode" TEXT NOT NULL DEFAULT 'STRICT_SLOT_BINDING',
  "slotId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'RESERVED',
  "replacesPieceBarcode" TEXT,
  "boundAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "AssemblyPieceBinding_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssemblyPieceBinding_productionOrderId_fkey"
    FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AssemblyPieceBinding_parentItemId_fkey"
    FOREIGN KEY ("parentItemId") REFERENCES "CuttingListItem"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AssemblyPieceBinding_childItemId_fkey"
    FOREIGN KEY ("childItemId") REFERENCES "CuttingListItem"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Non-unique lookup indexes
CREATE INDEX IF NOT EXISTS "AssemblyPieceBinding_productionOrderId_idx"
  ON "AssemblyPieceBinding" ("productionOrderId");
CREATE INDEX IF NOT EXISTS "AssemblyPieceBinding_parentItemId_parentPieceIndex_idx"
  ON "AssemblyPieceBinding" ("parentItemId", "parentPieceIndex");
CREATE INDEX IF NOT EXISTS "AssemblyPieceBinding_parentPieceBarcode_idx"
  ON "AssemblyPieceBinding" ("parentPieceBarcode");
CREATE INDEX IF NOT EXISTS "AssemblyPieceBinding_childItemId_childPieceIndex_idx"
  ON "AssemblyPieceBinding" ("childItemId", "childPieceIndex");
CREATE INDEX IF NOT EXISTS "AssemblyPieceBinding_childPieceBarcode_idx"
  ON "AssemblyPieceBinding" ("childPieceBarcode");
CREATE INDEX IF NOT EXISTS "AssemblyPieceBinding_status_idx"
  ON "AssemblyPieceBinding" ("status");

-- Partial unique indexes (allow REPLACED/DETACHED history while guaranteeing atomic concurrency exclusivity)
CREATE UNIQUE INDEX IF NOT EXISTS "AssemblyPieceBinding_active_child_uq"
  ON "AssemblyPieceBinding" ("childPieceBarcode")
  WHERE "childPieceBarcode" IS NOT NULL AND "status" IN ('RESERVED', 'CONSUMED_IN_ASSEMBLY');

CREATE UNIQUE INDEX IF NOT EXISTS "AssemblyPieceBinding_active_slot_uq"
  ON "AssemblyPieceBinding" ("parentPieceBarcode", "slotId")
  WHERE "slotId" IS NOT NULL AND "status" IN ('RESERVED', 'CONSUMED_IN_ASSEMBLY');
