-- Additive migration: Shift Checklists (templates, items, assignees, daily runs, run items)

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ShiftChecklistTrigger') THEN
        CREATE TYPE "ShiftChecklistTrigger" AS ENUM ('SHIFT_START', 'SHIFT_END', 'MID_SHIFT', 'CUSTOM');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ShiftChecklistTargetMode') THEN
        CREATE TYPE "ShiftChecklistTargetMode" AS ENUM ('ALL', 'CUSTOM');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ShiftChecklistRunStatus') THEN
        CREATE TYPE "ShiftChecklistRunStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED');
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ShiftChecklistTemplate" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "trigger" "ShiftChecklistTrigger" NOT NULL DEFAULT 'SHIFT_START',
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "targetMode" "ShiftChecklistTargetMode" NOT NULL DEFAULT 'ALL',
    "targetRoles" "Role"[] DEFAULT ARRAY[]::"Role"[],
    "targetStationCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "targetDepartmentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "targetJobTitles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isMandatory" BOOLEAN NOT NULL DEFAULT true,
    "showOnMobile" BOOLEAN NOT NULL DEFAULT true,
    "showOnStationTablet" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftChecklistTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ShiftChecklistTemplate_isActive_deletedAt_trigger_sortOrder_idx"
    ON "ShiftChecklistTemplate"("isActive", "deletedAt", "trigger", "sortOrder");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ShiftChecklistTemplate_createdById_fkey') THEN
        ALTER TABLE "ShiftChecklistTemplate"
        ADD CONSTRAINT "ShiftChecklistTemplate_createdById_fkey"
        FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ShiftChecklistTemplateItem" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "requiresNote" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftChecklistTemplateItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ShiftChecklistTemplateItem_templateId_sortOrder_idx"
    ON "ShiftChecklistTemplateItem"("templateId", "sortOrder");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ShiftChecklistTemplateItem_templateId_fkey') THEN
        ALTER TABLE "ShiftChecklistTemplateItem"
        ADD CONSTRAINT "ShiftChecklistTemplateItem_templateId_fkey"
        FOREIGN KEY ("templateId") REFERENCES "ShiftChecklistTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ShiftChecklistTemplateAssignee" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "userId" TEXT,
    "employeeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftChecklistTemplateAssignee_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ShiftChecklistTemplateAssignee_templateId_idx"
    ON "ShiftChecklistTemplateAssignee"("templateId");
CREATE INDEX IF NOT EXISTS "ShiftChecklistTemplateAssignee_userId_idx"
    ON "ShiftChecklistTemplateAssignee"("userId");
CREATE INDEX IF NOT EXISTS "ShiftChecklistTemplateAssignee_employeeId_idx"
    ON "ShiftChecklistTemplateAssignee"("employeeId");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ShiftChecklistTemplateAssignee_templateId_fkey') THEN
        ALTER TABLE "ShiftChecklistTemplateAssignee"
        ADD CONSTRAINT "ShiftChecklistTemplateAssignee_templateId_fkey"
        FOREIGN KEY ("templateId") REFERENCES "ShiftChecklistTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ShiftChecklistTemplateAssignee_userId_fkey') THEN
        ALTER TABLE "ShiftChecklistTemplateAssignee"
        ADD CONSTRAINT "ShiftChecklistTemplateAssignee_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ShiftChecklistTemplateAssignee_employeeId_fkey') THEN
        ALTER TABLE "ShiftChecklistTemplateAssignee"
        ADD CONSTRAINT "ShiftChecklistTemplateAssignee_employeeId_fkey"
        FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ShiftChecklistRun" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "workDate" TEXT NOT NULL,
    "actorKey" TEXT NOT NULL,
    "userId" TEXT,
    "employeeId" TEXT,
    "stationUserId" TEXT,
    "actorName" TEXT NOT NULL,
    "stationCode" TEXT,
    "deviceType" TEXT NOT NULL DEFAULT 'MOBILE',
    "trigger" "ShiftChecklistTrigger" NOT NULL,
    "status" "ShiftChecklistRunStatus" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftChecklistRun_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ShiftChecklistRun_templateId_workDate_actorKey_key"
    ON "ShiftChecklistRun"("templateId", "workDate", "actorKey");
CREATE INDEX IF NOT EXISTS "ShiftChecklistRun_workDate_trigger_status_idx"
    ON "ShiftChecklistRun"("workDate", "trigger", "status");
CREATE INDEX IF NOT EXISTS "ShiftChecklistRun_userId_workDate_idx"
    ON "ShiftChecklistRun"("userId", "workDate");
CREATE INDEX IF NOT EXISTS "ShiftChecklistRun_employeeId_workDate_idx"
    ON "ShiftChecklistRun"("employeeId", "workDate");
CREATE INDEX IF NOT EXISTS "ShiftChecklistRun_stationCode_workDate_idx"
    ON "ShiftChecklistRun"("stationCode", "workDate");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ShiftChecklistRun_templateId_fkey') THEN
        ALTER TABLE "ShiftChecklistRun"
        ADD CONSTRAINT "ShiftChecklistRun_templateId_fkey"
        FOREIGN KEY ("templateId") REFERENCES "ShiftChecklistTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ShiftChecklistRun_userId_fkey') THEN
        ALTER TABLE "ShiftChecklistRun"
        ADD CONSTRAINT "ShiftChecklistRun_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ShiftChecklistRun_employeeId_fkey') THEN
        ALTER TABLE "ShiftChecklistRun"
        ADD CONSTRAINT "ShiftChecklistRun_employeeId_fkey"
        FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ShiftChecklistRunItem" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "templateItemId" TEXT,
    "titleSnapshot" TEXT NOT NULL,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "checked" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "checkedAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ShiftChecklistRunItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ShiftChecklistRunItem_runId_templateItemId_key"
    ON "ShiftChecklistRunItem"("runId", "templateItemId");
CREATE INDEX IF NOT EXISTS "ShiftChecklistRunItem_runId_sortOrder_idx"
    ON "ShiftChecklistRunItem"("runId", "sortOrder");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ShiftChecklistRunItem_runId_fkey') THEN
        ALTER TABLE "ShiftChecklistRunItem"
        ADD CONSTRAINT "ShiftChecklistRunItem_runId_fkey"
        FOREIGN KEY ("runId") REFERENCES "ShiftChecklistRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ShiftChecklistRunItem_templateItemId_fkey') THEN
        ALTER TABLE "ShiftChecklistRunItem"
        ADD CONSTRAINT "ShiftChecklistRunItem_templateItemId_fkey"
        FOREIGN KEY ("templateItemId") REFERENCES "ShiftChecklistTemplateItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
