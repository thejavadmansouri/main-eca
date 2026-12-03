CREATE TABLE "WorkshopSheetReceipt" (
  "id" TEXT PRIMARY KEY,
  "orderId" TEXT NOT NULL REFERENCES "ProductionOrder"("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "issueId" TEXT REFERENCES "WorkshopSheetReceipt"("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "inventoryLogId" TEXT REFERENCES "InventoryLog"("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "offcutId" TEXT REFERENCES "WoodOffcut"("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "lengthMm" INTEGER NOT NULL CHECK ("lengthMm" > 0),
  "widthMm" INTEGER NOT NULL CHECK ("widthMm" > 0),
  "thicknessMm" DOUBLE PRECISION NOT NULL CHECK ("thicknessMm" > 0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (num_nonnulls("inventoryLogId", "offcutId") = 1),
  CHECK ("offcutId" IS NULL OR "issueId" IS NOT NULL)
);
CREATE UNIQUE INDEX "WorkshopSheetReceipt_inventoryLogId_key" ON "WorkshopSheetReceipt"("inventoryLogId");
CREATE UNIQUE INDEX "WorkshopSheetReceipt_offcutId_key" ON "WorkshopSheetReceipt"("offcutId");
CREATE INDEX "WorkshopSheetReceipt_orderId_createdAt_idx" ON "WorkshopSheetReceipt"("orderId", "createdAt");
CREATE INDEX "WorkshopSheetReceipt_issueId_idx" ON "WorkshopSheetReceipt"("issueId");
