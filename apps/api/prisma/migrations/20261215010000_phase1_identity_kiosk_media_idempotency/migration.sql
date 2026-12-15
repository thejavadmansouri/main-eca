-- Phase 1: Identity hierarchy, shared-tablet kiosk operator PIN (DEC-02),
-- media uploader ownership for horizontal ACL, and offline product-request idempotency.
-- All columns are nullable / additive for zero-downtime compatibility with existing data.

-- 1. Department.managerUserId -> User(id)
ALTER TABLE "Department"
  ADD COLUMN IF NOT EXISTS "managerUserId" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Department_managerUserId_fkey'
  ) THEN
    ALTER TABLE "Department"
      ADD CONSTRAINT "Department_managerUserId_fkey"
      FOREIGN KEY ("managerUserId") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "Department_managerUserId_idx"
  ON "Department" ("managerUserId");

-- 2. Employee.supervisorUserId & Employee.kioskPinHash
ALTER TABLE "Employee"
  ADD COLUMN IF NOT EXISTS "supervisorUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "kioskPinHash" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Employee_supervisorUserId_fkey'
  ) THEN
    ALTER TABLE "Employee"
      ADD CONSTRAINT "Employee_supervisorUserId_fkey"
      FOREIGN KEY ("supervisorUserId") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "Employee_supervisorUserId_idx"
  ON "Employee" ("supervisorUserId");

-- 3. Asset.uploadedByUserId -> User(id)
ALTER TABLE "Asset"
  ADD COLUMN IF NOT EXISTS "uploadedByUserId" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Asset_uploadedByUserId_fkey'
  ) THEN
    ALTER TABLE "Asset"
      ADD CONSTRAINT "Asset_uploadedByUserId_fkey"
      FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "Asset_uploadedByUserId_idx"
  ON "Asset" ("uploadedByUserId");

-- 4. ProductCreationRequest.clientRequestId (@unique)
ALTER TABLE "ProductCreationRequest"
  ADD COLUMN IF NOT EXISTS "clientRequestId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "ProductCreationRequest_clientRequestId_key"
  ON "ProductCreationRequest" ("clientRequestId");
