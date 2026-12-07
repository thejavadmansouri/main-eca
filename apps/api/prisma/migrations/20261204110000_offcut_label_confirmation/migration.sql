-- Additive fields for physical offcut label confirmation.
-- Existing inventory history rows are preserved; every new column is nullable or defaulted.

ALTER TABLE "WoodOffcut"
  ADD COLUMN "coreMaterial" TEXT,
  ADD COLUMN "grainDirection" TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN "reservedForOrderId" TEXT,
  ADD COLUMN "reservedAt" TIMESTAMP(3),
  ADD COLUMN "consumedAt" TIMESTAMP(3),
  ADD COLUMN "consumedBy" TEXT,
  ADD COLUMN "consumptionRequestId" TEXT;

CREATE UNIQUE INDEX "WoodOffcut_consumptionRequestId_key"
  ON "WoodOffcut"("consumptionRequestId");

CREATE INDEX "WoodOffcut_reservedForOrderId_idx"
  ON "WoodOffcut"("reservedForOrderId");
