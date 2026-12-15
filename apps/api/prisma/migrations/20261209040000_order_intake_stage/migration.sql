-- Order intake lifecycle stages, proforma metadata, salePrice / depositRequired,
-- idempotency key (clientRequestId), and lostReason on ProductionOrder.

DO $$ BEGIN
  CREATE TYPE "IntakeStage" AS ENUM (
    'AWAITING_MEASUREMENT',
    'ESTIMATE',
    'READY_TO_QUOTE',
    'QUOTED',
    'CONFIRMED',
    'RELEASED',
    'LOST'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "ProductionOrder"
  ADD COLUMN IF NOT EXISTS "intakeStage" "IntakeStage",
  ADD COLUMN IF NOT EXISTS "isProforma" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "quoteValidUntil" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "salePrice" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "depositRequired" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "clientRequestId" TEXT,
  ADD COLUMN IF NOT EXISTS "lostReason" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "ProductionOrder_clientRequestId_key"
  ON "ProductionOrder"("clientRequestId");

CREATE INDEX IF NOT EXISTS "ProductionOrder_intakeStage_idx"
  ON "ProductionOrder"("intakeStage");

UPDATE "ProductionOrder"
SET "intakeStage" = CASE
  WHEN "status" <> 'DRAFT' THEN 'RELEASED'::"IntakeStage"
  WHEN ("initialMaterials"->>'technicalReadinessStatus') = 'NEEDS_MEASUREMENT' THEN 'AWAITING_MEASUREMENT'::"IntakeStage"
  WHEN ("initialMaterials"->>'technicalReadinessStatus') = 'PRELIMINARY_ESTIMATE' THEN 'ESTIMATE'::"IntakeStage"
  ELSE 'READY_TO_QUOTE'::"IntakeStage"
END
WHERE "intakeStage" IS NULL;
