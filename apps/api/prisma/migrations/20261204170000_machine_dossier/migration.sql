/*
  Warnings:

  - پروندهٔ دستگاه (Machine Dossier): مدل Machine، برنامهٔ سرویس دوره‌ای
    (MachineServicePlan) با چک‌لیست، سابقهٔ اجرا (MachineServiceRun) با عکس و
    هزینه، دفتر رویداد (MachineEvent)، اتصال تیغ به دستگاه و عکس دستگاه.

*/
-- AlterEnum
ALTER TYPE "AssetType" ADD VALUE 'MACHINE_IMAGE';

-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "machineId" TEXT;

-- AlterTable
ALTER TABLE "WorkshopTool" ADD COLUMN     "machineId" TEXT;

-- CreateTable
CREATE TABLE "Machine" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "stationCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "brand" TEXT,
    "serialNumber" TEXT,
    "location" TEXT,
    "supplier" TEXT,
    "purchasePrice" DOUBLE PRECISION,
    "purchaseDate" TIMESTAMP(3),
    "currentUsage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "usageUnit" TEXT NOT NULL DEFAULT 'HOURS',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Machine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineServicePlan" (
    "id" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'OTHER',
    "intervalType" TEXT NOT NULL,
    "intervalAmount" DOUBLE PRECISION NOT NULL,
    "checklist" JSONB,
    "responsibleId" TEXT,
    "note" TEXT,
    "lastDoneAt" TIMESTAMP(3),
    "lastDoneUsage" DOUBLE PRECISION,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "MachineServicePlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineServiceRun" (
    "id" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "planId" TEXT,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "cost" DOUBLE PRECISION,
    "checklist" JSONB,
    "photoAssetId" TEXT,
    "technician" TEXT,
    "userId" TEXT,
    "doneAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MachineServiceRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineEvent" (
    "id" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" DOUBLE PRECISION,
    "cost" DOUBLE PRECISION,
    "note" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MachineEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Machine_code_key" ON "Machine"("code");

-- CreateIndex
CREATE INDEX "Machine_stationCode_idx" ON "Machine"("stationCode");

-- CreateIndex
CREATE INDEX "Machine_status_idx" ON "Machine"("status");

-- CreateIndex
CREATE INDEX "MachineServicePlan_machineId_idx" ON "MachineServicePlan"("machineId");

-- CreateIndex
CREATE INDEX "MachineServicePlan_active_idx" ON "MachineServicePlan"("active");

-- CreateIndex
CREATE INDEX "MachineServiceRun_machineId_doneAt_idx" ON "MachineServiceRun"("machineId", "doneAt");

-- CreateIndex
CREATE INDEX "MachineServiceRun_planId_idx" ON "MachineServiceRun"("planId");

-- CreateIndex
CREATE INDEX "MachineEvent_machineId_createdAt_idx" ON "MachineEvent"("machineId", "createdAt");

-- CreateIndex
CREATE INDEX "MachineEvent_type_idx" ON "MachineEvent"("type");

-- CreateIndex
CREATE INDEX "Asset_machineId_idx" ON "Asset"("machineId");

-- CreateIndex
CREATE INDEX "WorkshopTool_machineId_idx" ON "WorkshopTool"("machineId");

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkshopTool" ADD CONSTRAINT "WorkshopTool_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineServicePlan" ADD CONSTRAINT "MachineServicePlan_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineServiceRun" ADD CONSTRAINT "MachineServiceRun_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineServiceRun" ADD CONSTRAINT "MachineServiceRun_photoAssetId_fkey" FOREIGN KEY ("photoAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineServiceRun" ADD CONSTRAINT "MachineServiceRun_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MachineServicePlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineEvent" ADD CONSTRAINT "MachineEvent_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
