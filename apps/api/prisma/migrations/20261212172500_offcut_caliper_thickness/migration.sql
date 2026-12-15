-- AlterTable
ALTER TABLE "WoodOffcut"
  ALTER COLUMN "thicknessMm" DROP NOT NULL,
  ALTER COLUMN "thicknessMm" DROP DEFAULT,
  ADD COLUMN IF NOT EXISTS "nominalThicknessMm" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "measuredThicknessMm" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "measurementStatus" TEXT NOT NULL DEFAULT 'NOMINAL_ONLY',
  ADD COLUMN IF NOT EXISTS "isBendable" BOOLEAN NOT NULL DEFAULT false;

UPDATE "WoodOffcut"
SET "nominalThicknessMm" = "thicknessMm",
    "measurementStatus" = 'NOMINAL_ONLY'
WHERE "thicknessMm" IS NOT NULL AND "nominalThicknessMm" IS NULL;

UPDATE "WoodOffcut"
SET "measurementStatus" = 'UNVERIFIED'
WHERE "thicknessMm" IS NULL AND "nominalThicknessMm" IS NULL AND "measuredThicknessMm" IS NULL;
