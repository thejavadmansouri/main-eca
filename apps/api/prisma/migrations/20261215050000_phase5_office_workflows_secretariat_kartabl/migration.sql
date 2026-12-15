-- Phase 5: Configurable Forms, Approval Workflows, Secretariat Correspondence & Warehouse-Independent Administrative Kartabl
-- Additive and idempotent migration.

CREATE TABLE IF NOT EXISTS "WorkflowTemplate" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "category" TEXT NOT NULL DEFAULT 'GENERAL',
  "confidentiality" TEXT NOT NULL DEFAULT 'NORMAL',
  "fieldSchema" JSONB,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkflowTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WorkflowStepTemplate" (
  "id" TEXT NOT NULL,
  "templateId" TEXT NOT NULL,
  "stepOrder" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "approverKind" TEXT NOT NULL,
  "approverRole" TEXT,
  "approverPermission" TEXT,
  "approverUserId" TEXT,
  "slaHours" INTEGER,
  "allowDelegate" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "WorkflowStepTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AdminRequest" (
  "id" TEXT NOT NULL,
  "requestNumber" TEXT NOT NULL,
  "templateId" TEXT,
  "category" TEXT NOT NULL DEFAULT 'GENERAL',
  "title" TEXT NOT NULL,
  "description" TEXT,
  "formData" JSONB,
  "confidentiality" TEXT NOT NULL DEFAULT 'NORMAL',
  "priority" TEXT NOT NULL DEFAULT 'NORMAL',
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "currentStepOrder" INTEGER NOT NULL DEFAULT 1,
  "version" INTEGER NOT NULL DEFAULT 1,
  "requesterUserId" TEXT NOT NULL,
  "subjectEmployeeId" TEXT,
  "departmentId" TEXT,
  "sourceType" TEXT,
  "sourceId" TEXT,
  "idempotencyKey" TEXT,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AdminRequestStep" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "stepOrder" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "approverKind" TEXT NOT NULL,
  "approverUserId" TEXT,
  "approverRole" TEXT,
  "approverPermission" TEXT,
  "delegatedToUserId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'WAITING',
  "decidedById" TEXT,
  "decidedAt" TIMESTAMP(3),
  "comment" TEXT,
  "dueAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminRequestStep_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AdminRequestHistory" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "stepOrder" INTEGER,
  "fromStatus" TEXT,
  "toStatus" TEXT,
  "reason" TEXT,
  "meta" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminRequestHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Correspondence" (
  "id" TEXT NOT NULL,
  "registryNumber" TEXT NOT NULL,
  "direction" TEXT NOT NULL DEFAULT 'INTERNAL',
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "confidentiality" TEXT NOT NULL DEFAULT 'NORMAL',
  "priority" TEXT NOT NULL DEFAULT 'NORMAL',
  "status" TEXT NOT NULL DEFAULT 'REGISTERED',
  "senderName" TEXT,
  "senderUserId" TEXT,
  "recipientName" TEXT,
  "departmentId" TEXT,
  "parentId" TEXT,
  "linkedRequestId" TEXT,
  "sourceType" TEXT,
  "sourceId" TEXT,
  "archiveCode" TEXT,
  "archivedAt" TIMESTAMP(3),
  "archivedById" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Correspondence_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CorrespondenceReferral" (
  "id" TEXT NOT NULL,
  "correspondenceId" TEXT NOT NULL,
  "fromUserId" TEXT NOT NULL,
  "toUserId" TEXT NOT NULL,
  "instruction" TEXT NOT NULL,
  "dueAt" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "seenAt" TIMESTAMP(3),
  "doneAt" TIMESTAMP(3),
  "responseNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CorrespondenceReferral_pkey" PRIMARY KEY ("id")
);

-- Foreign Keys (idempotent)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WorkflowTemplate_createdById_fkey') THEN
    ALTER TABLE "WorkflowTemplate" ADD CONSTRAINT "WorkflowTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WorkflowStepTemplate_templateId_fkey') THEN
    ALTER TABLE "WorkflowStepTemplate" ADD CONSTRAINT "WorkflowStepTemplate_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "WorkflowTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WorkflowStepTemplate_approverUserId_fkey') THEN
    ALTER TABLE "WorkflowStepTemplate" ADD CONSTRAINT "WorkflowStepTemplate_approverUserId_fkey" FOREIGN KEY ("approverUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminRequest_templateId_fkey') THEN
    ALTER TABLE "AdminRequest" ADD CONSTRAINT "AdminRequest_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "WorkflowTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminRequest_requesterUserId_fkey') THEN
    ALTER TABLE "AdminRequest" ADD CONSTRAINT "AdminRequest_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminRequest_subjectEmployeeId_fkey') THEN
    ALTER TABLE "AdminRequest" ADD CONSTRAINT "AdminRequest_subjectEmployeeId_fkey" FOREIGN KEY ("subjectEmployeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminRequest_departmentId_fkey') THEN
    ALTER TABLE "AdminRequest" ADD CONSTRAINT "AdminRequest_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminRequestStep_requestId_fkey') THEN
    ALTER TABLE "AdminRequestStep" ADD CONSTRAINT "AdminRequestStep_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AdminRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminRequestStep_approverUserId_fkey') THEN
    ALTER TABLE "AdminRequestStep" ADD CONSTRAINT "AdminRequestStep_approverUserId_fkey" FOREIGN KEY ("approverUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminRequestStep_delegatedToUserId_fkey') THEN
    ALTER TABLE "AdminRequestStep" ADD CONSTRAINT "AdminRequestStep_delegatedToUserId_fkey" FOREIGN KEY ("delegatedToUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminRequestStep_decidedById_fkey') THEN
    ALTER TABLE "AdminRequestStep" ADD CONSTRAINT "AdminRequestStep_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminRequestHistory_requestId_fkey') THEN
    ALTER TABLE "AdminRequestHistory" ADD CONSTRAINT "AdminRequestHistory_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AdminRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminRequestHistory_actorUserId_fkey') THEN
    ALTER TABLE "AdminRequestHistory" ADD CONSTRAINT "AdminRequestHistory_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Correspondence_senderUserId_fkey') THEN
    ALTER TABLE "Correspondence" ADD CONSTRAINT "Correspondence_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Correspondence_departmentId_fkey') THEN
    ALTER TABLE "Correspondence" ADD CONSTRAINT "Correspondence_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Correspondence_parentId_fkey') THEN
    ALTER TABLE "Correspondence" ADD CONSTRAINT "Correspondence_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Correspondence"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Correspondence_linkedRequestId_fkey') THEN
    ALTER TABLE "Correspondence" ADD CONSTRAINT "Correspondence_linkedRequestId_fkey" FOREIGN KEY ("linkedRequestId") REFERENCES "AdminRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Correspondence_archivedById_fkey') THEN
    ALTER TABLE "Correspondence" ADD CONSTRAINT "Correspondence_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Correspondence_createdById_fkey') THEN
    ALTER TABLE "Correspondence" ADD CONSTRAINT "Correspondence_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CorrespondenceReferral_correspondenceId_fkey') THEN
    ALTER TABLE "CorrespondenceReferral" ADD CONSTRAINT "CorrespondenceReferral_correspondenceId_fkey" FOREIGN KEY ("correspondenceId") REFERENCES "Correspondence"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CorrespondenceReferral_fromUserId_fkey') THEN
    ALTER TABLE "CorrespondenceReferral" ADD CONSTRAINT "CorrespondenceReferral_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CorrespondenceReferral_toUserId_fkey') THEN
    ALTER TABLE "CorrespondenceReferral" ADD CONSTRAINT "CorrespondenceReferral_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS "WorkflowTemplate_code_key" ON "WorkflowTemplate"("code");
CREATE INDEX IF NOT EXISTS "WorkflowTemplate_category_isActive_idx" ON "WorkflowTemplate"("category", "isActive");
CREATE UNIQUE INDEX IF NOT EXISTS "WorkflowStepTemplate_templateId_stepOrder_key" ON "WorkflowStepTemplate"("templateId", "stepOrder");
CREATE INDEX IF NOT EXISTS "WorkflowStepTemplate_templateId_idx" ON "WorkflowStepTemplate"("templateId");
CREATE UNIQUE INDEX IF NOT EXISTS "AdminRequest_requestNumber_key" ON "AdminRequest"("requestNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "AdminRequest_idempotencyKey_key" ON "AdminRequest"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "AdminRequest_status_createdAt_idx" ON "AdminRequest"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "AdminRequest_requesterUserId_status_idx" ON "AdminRequest"("requesterUserId", "status");
CREATE INDEX IF NOT EXISTS "AdminRequest_sourceType_sourceId_idx" ON "AdminRequest"("sourceType", "sourceId");
CREATE INDEX IF NOT EXISTS "AdminRequest_departmentId_idx" ON "AdminRequest"("departmentId");
CREATE UNIQUE INDEX IF NOT EXISTS "AdminRequestStep_requestId_stepOrder_key" ON "AdminRequestStep"("requestId", "stepOrder");
CREATE INDEX IF NOT EXISTS "AdminRequestStep_status_approverUserId_idx" ON "AdminRequestStep"("status", "approverUserId");
CREATE INDEX IF NOT EXISTS "AdminRequestStep_status_delegatedToUserId_idx" ON "AdminRequestStep"("status", "delegatedToUserId");
CREATE INDEX IF NOT EXISTS "AdminRequestStep_status_approverRole_idx" ON "AdminRequestStep"("status", "approverRole");
CREATE INDEX IF NOT EXISTS "AdminRequestHistory_requestId_createdAt_idx" ON "AdminRequestHistory"("requestId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "Correspondence_registryNumber_key" ON "Correspondence"("registryNumber");
CREATE INDEX IF NOT EXISTS "Correspondence_status_createdAt_idx" ON "Correspondence"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "Correspondence_direction_createdAt_idx" ON "Correspondence"("direction", "createdAt");
CREATE INDEX IF NOT EXISTS "Correspondence_parentId_idx" ON "Correspondence"("parentId");
CREATE INDEX IF NOT EXISTS "Correspondence_departmentId_idx" ON "Correspondence"("departmentId");
CREATE INDEX IF NOT EXISTS "CorrespondenceReferral_toUserId_status_idx" ON "CorrespondenceReferral"("toUserId", "status");
CREATE INDEX IF NOT EXISTS "CorrespondenceReferral_correspondenceId_createdAt_idx" ON "CorrespondenceReferral"("correspondenceId", "createdAt");
