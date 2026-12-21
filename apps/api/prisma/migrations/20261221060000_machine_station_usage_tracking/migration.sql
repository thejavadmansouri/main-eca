ALTER TABLE "Machine" ADD COLUMN IF NOT EXISTS "metersPerHour" DOUBLE PRECISION;
ALTER TABLE "MachineEvent" ADD COLUMN IF NOT EXISTS "sourceKey" TEXT;
ALTER TABLE "ToolEvent" ADD COLUMN IF NOT EXISTS "sourceKey" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "MachineEvent_machineId_sourceKey_key" ON "MachineEvent"("machineId", "sourceKey");
CREATE UNIQUE INDEX IF NOT EXISTS "ToolEvent_toolId_sourceKey_key" ON "ToolEvent"("toolId", "sourceKey");
