/*
  Warnings:

  - نگهداری پیشگیرانهٔ ابزار (ToolMaintenance)، هزینهٔ رویدادها (cost) و
    realtime رویداد tool.changed برای پروندهٔ ابزار اضافه شد.

*/
-- AlterTable
ALTER TABLE "ToolEvent" ADD COLUMN     "cost" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "ToolMaintenance" (
    "id" TEXT NOT NULL,
    "toolId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "intervalType" TEXT NOT NULL,
    "intervalAmount" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "lastDoneAt" TIMESTAMP(3),
    "lastDoneUsage" DOUBLE PRECISION,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ToolMaintenance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ToolMaintenance_toolId_idx" ON "ToolMaintenance"("toolId");

-- CreateIndex
CREATE INDEX "ToolMaintenance_active_idx" ON "ToolMaintenance"("active");

-- AddForeignKey
ALTER TABLE "ToolMaintenance" ADD CONSTRAINT "ToolMaintenance_toolId_fkey" FOREIGN KEY ("toolId") REFERENCES "WorkshopTool"("id") ON DELETE CASCADE ON UPDATE CASCADE;
