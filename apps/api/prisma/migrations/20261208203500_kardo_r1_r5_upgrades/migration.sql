-- Kardo R1-R5 Foundation Schema Upgrades

-- 1. Voucher enums
ALTER TYPE "FixedAccount" ADD VALUE IF NOT EXISTS 'STAFF_ADVANCE';
ALTER TYPE "FixedAccount" ADD VALUE IF NOT EXISTS 'OPERATING_EXPENSE';

ALTER TYPE "VoucherSourceType" ADD VALUE IF NOT EXISTS 'MANUAL';
ALTER TYPE "VoucherSourceType" ADD VALUE IF NOT EXISTS 'EMPLOYEE_RECEIPT';

-- 2. SmsConfig multi-provider fields
ALTER TABLE "SmsConfig"
  ADD COLUMN IF NOT EXISTS "apiUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "username" TEXT,
  ADD COLUMN IF NOT EXISTS "passwordEncrypted" TEXT,
  ADD COLUMN IF NOT EXISTS "patternCode" TEXT,
  ADD COLUMN IF NOT EXISTS "extraConfig" JSONB;

-- 3. UserNotificationPreference
CREATE TABLE IF NOT EXISTS "UserNotificationPreference" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,
  "soundEnabled" BOOLEAN NOT NULL DEFAULT true,
  "browserPushEnabled" BOOLEAN NOT NULL DEFAULT false,
  "smsAlertsEnabled" BOOLEAN NOT NULL DEFAULT false,
  "mutedTypes" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserNotificationPreference_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "UserNotificationPreference_userId_key" ON "UserNotificationPreference"("userId");

DO $$ BEGIN
  ALTER TABLE "UserNotificationPreference"
    ADD CONSTRAINT "UserNotificationPreference_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. Product rich technical attributes
ALTER TABLE "Product"
  ADD COLUMN IF NOT EXISTS "dimensions" TEXT,
  ADD COLUMN IF NOT EXISTS "material" TEXT,
  ADD COLUMN IF NOT EXISTS "color" TEXT,
  ADD COLUMN IF NOT EXISTS "thicknessMm" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "attributes" JSONB;

-- 5. Workstation & Machine separation + MachineServicePlan PM fields
ALTER TABLE "Workstation"
  ADD COLUMN IF NOT EXISTS "isDedicatedMachineStation" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Machine"
  ADD COLUMN IF NOT EXISTS "workstationId" TEXT,
  ADD COLUMN IF NOT EXISTS "hasOwnWorkstation" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "Machine_workstationId_idx" ON "Machine"("workstationId");

DO $$ BEGIN
  ALTER TABLE "Machine"
    ADD CONSTRAINT "Machine_workstationId_fkey"
    FOREIGN KEY ("workstationId") REFERENCES "Workstation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "MachineServicePlan"
  ADD COLUMN IF NOT EXISTS "oilSpec" TEXT,
  ADD COLUMN IF NOT EXISTS "partsToReplace" JSONB;

-- 6. Cheque Sayad status
ALTER TABLE "Cheque"
  ADD COLUMN IF NOT EXISTS "sayadStatus" TEXT NOT NULL DEFAULT 'UNREGISTERED';

-- 7. Receipt employee/staff cash-flow support
ALTER TABLE "Receipt"
  ALTER COLUMN "customerId" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "employeeId" TEXT,
  ADD COLUMN IF NOT EXISTS "receiptKind" TEXT NOT NULL DEFAULT 'CUSTOMER',
  ADD COLUMN IF NOT EXISTS "direction" TEXT NOT NULL DEFAULT 'IN',
  ADD COLUMN IF NOT EXISTS "reason" TEXT;

ALTER TABLE "Receipt" DROP CONSTRAINT IF EXISTS "Receipt_customerId_fkey";
DO $$ BEGIN
  ALTER TABLE "Receipt"
    ADD CONSTRAINT "Receipt_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "Receipt"
    ADD CONSTRAINT "Receipt_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "Receipt_employeeId_createdAt_idx" ON "Receipt"("employeeId", "createdAt");

-- 8. HR ruling types & EmployeeContract custom labels
ALTER TABLE "EmployeeContract"
  ADD COLUMN IF NOT EXISTS "customDecreeLabel" TEXT,
  ADD COLUMN IF NOT EXISTS "customContractLabel" TEXT;

CREATE TABLE IF NOT EXISTS "HrRulingType" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'DECREE',
  "isSystem" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "HrRulingType_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "HrRulingType_code_key" ON "HrRulingType"("code");
CREATE INDEX IF NOT EXISTS "HrRulingType_category_isActive_idx" ON "HrRulingType"("category", "isActive");

-- 9. CrmLead Voice-to-CRM transcript metadata
ALTER TABLE "CrmLead"
  ADD COLUMN IF NOT EXISTS "sourceTranscript" TEXT;
