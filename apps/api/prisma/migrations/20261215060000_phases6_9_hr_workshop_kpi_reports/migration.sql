-- Phases 6-9: HR Attendance/Records/Policy + Leave/Advance Workflow Link + Shared Defect Dossier + Station Shift Handover & Memory
-- Additive and idempotent migration.

-- 1. PayrollSetting configurable policies
ALTER TABLE "PayrollSetting"
  ADD COLUMN IF NOT EXISTS "longTermLeaveThresholdDays" INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS "maxHourlyLeaveHoursPerDay" DOUBLE PRECISION NOT NULL DEFAULT 4,
  ADD COLUMN IF NOT EXISTS "shiftDefinitions" JSONB;

-- 2. EmployeeLeave workflow link & hourly/long-term fields
ALTER TABLE "EmployeeLeave"
  ADD COLUMN IF NOT EXISTS "startTime" TEXT,
  ADD COLUMN IF NOT EXISTS "endTime" TEXT,
  ADD COLUMN IF NOT EXISTS "isLongTerm" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "adminRequestId" TEXT;

-- 3. SalaryAdvance payout actor, notes & workflow link
ALTER TABLE "SalaryAdvance"
  ADD COLUMN IF NOT EXISTS "paidById" TEXT,
  ADD COLUMN IF NOT EXISTS "managerNotes" TEXT,
  ADD COLUMN IF NOT EXISTS "adminRequestId" TEXT;

-- 4. EmployeeAttendance
CREATE TABLE IF NOT EXISTS "EmployeeAttendance" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "workDate" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PRESENT',
  "checkInAt" TIMESTAMP(3),
  "checkOutAt" TIMESTAMP(3),
  "workedMinutes" INTEGER NOT NULL DEFAULT 0,
  "delayMinutes" INTEGER NOT NULL DEFAULT 0,
  "overtimeMinutes" INTEGER NOT NULL DEFAULT 0,
  "source" TEXT NOT NULL DEFAULT 'MANUAL',
  "notes" TEXT,
  "recordedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmployeeAttendance_pkey" PRIMARY KEY ("id")
);

-- 5. EmployeeProfileRecord (positive records, skills, training, structured notes)
CREATE TABLE IF NOT EXISTS "EmployeeProfileRecord" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "stationCode" TEXT,
  "level" TEXT,
  "eventDate" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "isConfidential" BOOLEAN NOT NULL DEFAULT false,
  "recordedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmployeeProfileRecord_pkey" PRIMARY KEY ("id")
);

-- 6. DefectDossier & DefectDossierEvent
CREATE TABLE IF NOT EXISTS "DefectDossier" (
  "id" TEXT NOT NULL,
  "dossierNumber" TEXT NOT NULL,
  "productionOrderId" TEXT NOT NULL,
  "partId" TEXT,
  "pieceIndex" INTEGER,
  "pieceBarcode" TEXT,
  "discoveryStationCode" TEXT NOT NULL,
  "originStationCode" TEXT,
  "reworkTargetStationCode" TEXT,
  "symptomCode" TEXT NOT NULL,
  "rootCause" TEXT NOT NULL DEFAULT 'UNKNOWN',
  "severity" TEXT NOT NULL DEFAULT 'MEDIUM',
  "status" TEXT NOT NULL DEFAULT 'REPORTED',
  "attributionStatus" TEXT NOT NULL DEFAULT 'UNCONFIRMED',
  "reporterUserId" TEXT NOT NULL,
  "executorUserId" TEXT,
  "collaboratorUserIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "reviewerUserId" TEXT,
  "responsibleUserId" TEXT,
  "description" TEXT NOT NULL,
  "evidencePhotos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "evidenceSummary" TEXT,
  "resolutionNote" TEXT,
  "disposition" TEXT,
  "reworkMinutes" INTEGER NOT NULL DEFAULT 0,
  "materialScrapCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "reworkLaborCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "overheadCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "totalDefectCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "costCurrency" TEXT NOT NULL DEFAULT 'RIAL',
  "hasEvidence" BOOLEAN NOT NULL DEFAULT false,
  "linkedHandoverLogId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "resolvedAt" TIMESTAMP(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DefectDossier_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DefectDossierEvent" (
  "id" TEXT NOT NULL,
  "dossierId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "fromStatus" TEXT,
  "toStatus" TEXT,
  "previousResponsibleUserId" TEXT,
  "newResponsibleUserId" TEXT,
  "previousRootCause" TEXT,
  "newRootCause" TEXT,
  "note" TEXT,
  "meta" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DefectDossierEvent_pkey" PRIMARY KEY ("id")
);

-- 7. StationShiftHandover & StationMemoryNote
CREATE TABLE IF NOT EXISTS "StationShiftHandover" (
  "id" TEXT NOT NULL,
  "stationCode" TEXT NOT NULL,
  "shiftDate" TIMESTAMP(3) NOT NULL,
  "shiftCode" TEXT NOT NULL DEFAULT 'MORNING',
  "outgoingUserId" TEXT NOT NULL,
  "incomingUserId" TEXT,
  "wipSummary" TEXT,
  "downtimeMinutes" INTEGER NOT NULL DEFAULT 0,
  "downtimeReason" TEXT,
  "issuesNote" TEXT,
  "solutionNote" TEXT,
  "mediaUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
  "acknowledgedAt" TIMESTAMP(3),
  "acknowledgedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StationShiftHandover_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "StationMemoryNote" (
  "id" TEXT NOT NULL,
  "stationCode" TEXT NOT NULL,
  "entryType" TEXT NOT NULL DEFAULT 'EXPERIENCE',
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "productionOrderId" TEXT,
  "machineId" TEXT,
  "downtimeMinutes" INTEGER NOT NULL DEFAULT 0,
  "mediaUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "isPinned" BOOLEAN NOT NULL DEFAULT false,
  "authorUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StationMemoryNote_pkey" PRIMARY KEY ("id")
);

-- Foreign Keys (idempotent)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SalaryAdvance_paidById_fkey') THEN
    ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EmployeeAttendance_employeeId_fkey') THEN
    ALTER TABLE "EmployeeAttendance" ADD CONSTRAINT "EmployeeAttendance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EmployeeAttendance_recordedById_fkey') THEN
    ALTER TABLE "EmployeeAttendance" ADD CONSTRAINT "EmployeeAttendance_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EmployeeProfileRecord_employeeId_fkey') THEN
    ALTER TABLE "EmployeeProfileRecord" ADD CONSTRAINT "EmployeeProfileRecord_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EmployeeProfileRecord_recordedById_fkey') THEN
    ALTER TABLE "EmployeeProfileRecord" ADD CONSTRAINT "EmployeeProfileRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DefectDossier_productionOrderId_fkey') THEN
    ALTER TABLE "DefectDossier" ADD CONSTRAINT "DefectDossier_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DefectDossier_partId_fkey') THEN
    ALTER TABLE "DefectDossier" ADD CONSTRAINT "DefectDossier_partId_fkey" FOREIGN KEY ("partId") REFERENCES "CuttingListItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DefectDossier_reporterUserId_fkey') THEN
    ALTER TABLE "DefectDossier" ADD CONSTRAINT "DefectDossier_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DefectDossier_executorUserId_fkey') THEN
    ALTER TABLE "DefectDossier" ADD CONSTRAINT "DefectDossier_executorUserId_fkey" FOREIGN KEY ("executorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DefectDossier_reviewerUserId_fkey') THEN
    ALTER TABLE "DefectDossier" ADD CONSTRAINT "DefectDossier_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DefectDossier_responsibleUserId_fkey') THEN
    ALTER TABLE "DefectDossier" ADD CONSTRAINT "DefectDossier_responsibleUserId_fkey" FOREIGN KEY ("responsibleUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DefectDossierEvent_dossierId_fkey') THEN
    ALTER TABLE "DefectDossierEvent" ADD CONSTRAINT "DefectDossierEvent_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "DefectDossier"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DefectDossierEvent_actorUserId_fkey') THEN
    ALTER TABLE "DefectDossierEvent" ADD CONSTRAINT "DefectDossierEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StationShiftHandover_outgoingUserId_fkey') THEN
    ALTER TABLE "StationShiftHandover" ADD CONSTRAINT "StationShiftHandover_outgoingUserId_fkey" FOREIGN KEY ("outgoingUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StationShiftHandover_incomingUserId_fkey') THEN
    ALTER TABLE "StationShiftHandover" ADD CONSTRAINT "StationShiftHandover_incomingUserId_fkey" FOREIGN KEY ("incomingUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StationShiftHandover_acknowledgedById_fkey') THEN
    ALTER TABLE "StationShiftHandover" ADD CONSTRAINT "StationShiftHandover_acknowledgedById_fkey" FOREIGN KEY ("acknowledgedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StationMemoryNote_productionOrderId_fkey') THEN
    ALTER TABLE "StationMemoryNote" ADD CONSTRAINT "StationMemoryNote_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StationMemoryNote_authorUserId_fkey') THEN
    ALTER TABLE "StationMemoryNote" ADD CONSTRAINT "StationMemoryNote_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Unique & lookup indexes
CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeLeave_adminRequestId_key" ON "EmployeeLeave"("adminRequestId");
CREATE UNIQUE INDEX IF NOT EXISTS "SalaryAdvance_adminRequestId_key" ON "SalaryAdvance"("adminRequestId");
CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeAttendance_employeeId_workDate_key" ON "EmployeeAttendance"("employeeId", "workDate");
CREATE INDEX IF NOT EXISTS "EmployeeAttendance_workDate_idx" ON "EmployeeAttendance"("workDate");
CREATE INDEX IF NOT EXISTS "EmployeeAttendance_status_idx" ON "EmployeeAttendance"("status");
CREATE INDEX IF NOT EXISTS "EmployeeProfileRecord_employeeId_kind_idx" ON "EmployeeProfileRecord"("employeeId", "kind");
CREATE INDEX IF NOT EXISTS "EmployeeProfileRecord_eventDate_idx" ON "EmployeeProfileRecord"("eventDate");
CREATE UNIQUE INDEX IF NOT EXISTS "DefectDossier_dossierNumber_key" ON "DefectDossier"("dossierNumber");
CREATE INDEX IF NOT EXISTS "DefectDossier_productionOrderId_status_idx" ON "DefectDossier"("productionOrderId", "status");
CREATE INDEX IF NOT EXISTS "DefectDossier_discoveryStationCode_idx" ON "DefectDossier"("discoveryStationCode");
CREATE INDEX IF NOT EXISTS "DefectDossier_originStationCode_idx" ON "DefectDossier"("originStationCode");
CREATE INDEX IF NOT EXISTS "DefectDossier_responsibleUserId_attributionStatus_idx" ON "DefectDossier"("responsibleUserId", "attributionStatus");
CREATE INDEX IF NOT EXISTS "DefectDossier_pieceBarcode_idx" ON "DefectDossier"("pieceBarcode");
CREATE INDEX IF NOT EXISTS "DefectDossier_createdAt_idx" ON "DefectDossier"("createdAt");
CREATE INDEX IF NOT EXISTS "DefectDossierEvent_dossierId_createdAt_idx" ON "DefectDossierEvent"("dossierId", "createdAt");
CREATE INDEX IF NOT EXISTS "StationShiftHandover_stationCode_shiftDate_idx" ON "StationShiftHandover"("stationCode", "shiftDate");
CREATE INDEX IF NOT EXISTS "StationShiftHandover_status_idx" ON "StationShiftHandover"("status");
CREATE INDEX IF NOT EXISTS "StationMemoryNote_stationCode_entryType_idx" ON "StationMemoryNote"("stationCode", "entryType");
CREATE INDEX IF NOT EXISTS "StationMemoryNote_createdAt_idx" ON "StationMemoryNote"("createdAt");
