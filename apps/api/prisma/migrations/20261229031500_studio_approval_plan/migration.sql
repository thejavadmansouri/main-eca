-- Existing approvals lack a verifiable engineering baseline. Do not backfill them.
ALTER TABLE "WoodOrderDraft" ADD COLUMN "managerApprovedPlanHash" TEXT;
