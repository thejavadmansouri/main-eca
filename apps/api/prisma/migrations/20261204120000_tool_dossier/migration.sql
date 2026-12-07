/*
  Warnings:

  - پرونده ابزار (Tool Dossier): فیلدهای شناسنامه، واحد کنتور، عکس (Asset) و
    جدول تاریخچهٔ رویدادها (ToolEvent) برای مدل WorkshopTool اضافه شد.

*/
-- AlterEnum
ALTER TYPE "AssetType" ADD VALUE 'TOOL_IMAGE';

-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "workshopToolId" TEXT;

-- AlterTable
ALTER TABLE "WorkshopTool" ADD COLUMN     "unit" TEXT NOT NULL DEFAULT 'METERS',
ADD COLUMN     "serialNumber" TEXT,
ADD COLUMN     "barcode" TEXT,
ADD COLUMN     "brand" TEXT,
ADD COLUMN     "category" TEXT,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "supplier" TEXT,
ADD COLUMN     "purchasePrice" DOUBLE PRECISION,
ADD COLUMN     "purchaseDate" TIMESTAMP(3),
ADD COLUMN     "assignedToEmployeeId" TEXT;

-- CreateTable
CREATE TABLE "ToolEvent" (
    "id" TEXT NOT NULL,
    "toolId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" DOUBLE PRECISION,
    "note" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ToolEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ToolEvent_toolId_createdAt_idx" ON "ToolEvent"("toolId", "createdAt");

-- CreateIndex
CREATE INDEX "ToolEvent_type_idx" ON "ToolEvent"("type");

-- CreateIndex
CREATE INDEX "Asset_workshopToolId_idx" ON "Asset"("workshopToolId");

-- CreateIndex
CREATE INDEX "WorkshopTool_assignedToEmployeeId_idx" ON "WorkshopTool"("assignedToEmployeeId");

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_workshopToolId_fkey" FOREIGN KEY ("workshopToolId") REFERENCES "WorkshopTool"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkshopTool" ADD CONSTRAINT "WorkshopTool_assignedToEmployeeId_fkey" FOREIGN KEY ("assignedToEmployeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolEvent" ADD CONSTRAINT "ToolEvent_toolId_fkey" FOREIGN KEY ("toolId") REFERENCES "WorkshopTool"("id") ON DELETE CASCADE ON UPDATE CASCADE;
