-- تکمیل CRM: بایگانی نرم لید، منبع/اولویت/تاریخ بستن، و شاخص‌های SLA تیکت
-- همهٔ ستون‌ها nullable یا دارای default هستند؛ داده‌ی موجود دست‌نخورده می‌ماند.

-- AlterTable
ALTER TABLE "CrmLead" ADD COLUMN     "source" TEXT,
ADD COLUMN     "priority" TEXT NOT NULL DEFAULT 'NORMAL',
ADD COLUMN     "expectedCloseDate" TIMESTAMP(3),
ADD COLUMN     "lostReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "CrmLead_archivedAt_idx" ON "CrmLead"("archivedAt");

-- AlterTable
ALTER TABLE "CustomerTicket" ADD COLUMN     "category" TEXT,
ADD COLUMN     "firstResponseAt" TIMESTAMP(3),
ADD COLUMN     "resolvedAt" TIMESTAMP(3),
ADD COLUMN     "closedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "CustomerTicketMessage" ADD COLUMN     "isInternal" BOOLEAN NOT NULL DEFAULT false;
