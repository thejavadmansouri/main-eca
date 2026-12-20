-- Additive migration: After-Sales Follow-Up, Customer Club Auto-Enrollment & Dormancy Prioritization

-- 1. Extend Customer table
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "clubStatus" TEXT NOT NULL DEFAULT 'NOT_ENROLLED';
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "clubJoinedAt" TIMESTAMP(3);
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "lastActivityAt" TIMESTAMP(3);
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "lastFollowUpAt" TIMESTAMP(3);
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "lastSatisfactionScore" INTEGER;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "dormancyMutedUntil" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Customer_clubStatus_idx" ON "Customer"("clubStatus");
CREATE INDEX IF NOT EXISTS "Customer_lastActivityAt_idx" ON "Customer"("lastActivityAt");

-- 2. Extend CustomerClubSettings table
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "autoEnrollAfterInstall" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "sendAutoClubSms" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "installCompletionBonus" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "surveyBonusPoints" INTEGER NOT NULL DEFAULT 15;
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "reactivationBonusPoints" INTEGER NOT NULL DEFAULT 40;
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "dormantWarningDaysWholesale" INTEGER NOT NULL DEFAULT 45;
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "dormantCriticalDaysWholesale" INTEGER NOT NULL DEFAULT 90;
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "dormantWarningDaysRetail" INTEGER NOT NULL DEFAULT 90;
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "dormantCriticalDaysRetail" INTEGER NOT NULL DEFAULT 180;
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "postInstallFollowUpDelayHours" INTEGER NOT NULL DEFAULT 48;
ALTER TABLE "CustomerClubSettings" ADD COLUMN IF NOT EXISTS "reactivationCooldownDays" INTEGER NOT NULL DEFAULT 30;

-- 3. Create AfterSalesFollowUp table
CREATE TABLE IF NOT EXISTS "AfterSalesFollowUp" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "productionOrderId" TEXT,
  "installationOrderId" TEXT,
  "assignedUserId" TEXT,
  "autoTicketId" TEXT,
  "type" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "priority" TEXT NOT NULL DEFAULT 'NORMAL',
  "priorityScore" INTEGER NOT NULL DEFAULT 50,
  "dueAt" TIMESTAMP(3) NOT NULL,
  "completedAt" TIMESTAMP(3),
  "preferredInstallDate" TIMESTAMP(3),
  "siteReadyStatus" TEXT,
  "siteReadinessNotes" TEXT,
  "satisfactionScore" INTEGER,
  "qualityScore" INTEGER,
  "installerScore" INTEGER,
  "timelinessScore" INTEGER,
  "wouldRecommend" BOOLEAN,
  "feedbackComment" TEXT,
  "dissatisfactionReason" TEXT,
  "surveySubmittedVia" TEXT,
  "surveyBonusAwarded" BOOLEAN NOT NULL DEFAULT false,
  "outcome" TEXT,
  "outcomeNotes" TEXT,
  "nextFollowUpAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "AfterSalesFollowUp_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AfterSalesFollowUp_customerId_idx" ON "AfterSalesFollowUp"("customerId");
CREATE INDEX IF NOT EXISTS "AfterSalesFollowUp_type_status_idx" ON "AfterSalesFollowUp"("type", "status");
CREATE INDEX IF NOT EXISTS "AfterSalesFollowUp_dueAt_idx" ON "AfterSalesFollowUp"("dueAt");
CREATE INDEX IF NOT EXISTS "AfterSalesFollowUp_priorityScore_idx" ON "AfterSalesFollowUp"("priorityScore");
CREATE INDEX IF NOT EXISTS "AfterSalesFollowUp_productionOrderId_idx" ON "AfterSalesFollowUp"("productionOrderId");
CREATE INDEX IF NOT EXISTS "AfterSalesFollowUp_installationOrderId_idx" ON "AfterSalesFollowUp"("installationOrderId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AfterSalesFollowUp_customerId_fkey') THEN
    ALTER TABLE "AfterSalesFollowUp" ADD CONSTRAINT "AfterSalesFollowUp_customerId_fkey"
      FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AfterSalesFollowUp_productionOrderId_fkey') THEN
    ALTER TABLE "AfterSalesFollowUp" ADD CONSTRAINT "AfterSalesFollowUp_productionOrderId_fkey"
      FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AfterSalesFollowUp_installationOrderId_fkey') THEN
    ALTER TABLE "AfterSalesFollowUp" ADD CONSTRAINT "AfterSalesFollowUp_installationOrderId_fkey"
      FOREIGN KEY ("installationOrderId") REFERENCES "InstallationOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AfterSalesFollowUp_assignedUserId_fkey') THEN
    ALTER TABLE "AfterSalesFollowUp" ADD CONSTRAINT "AfterSalesFollowUp_assignedUserId_fkey"
      FOREIGN KEY ("assignedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AfterSalesFollowUp_autoTicketId_fkey') THEN
    ALTER TABLE "AfterSalesFollowUp" ADD CONSTRAINT "AfterSalesFollowUp_autoTicketId_fkey"
      FOREIGN KEY ("autoTicketId") REFERENCES "CustomerTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
