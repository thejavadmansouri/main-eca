-- AlterTable
ALTER TABLE "ProductionOrder" ADD COLUMN IF NOT EXISTS "customerId" TEXT;
ALTER TABLE "ProductionOrder" ADD COLUMN IF NOT EXISTS "referrerId" TEXT;
ALTER TABLE "ProductionOrder" ADD COLUMN IF NOT EXISTS "projectOrigin" TEXT DEFAULT 'DIRECT';

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ProductionOrder_customerId_idx" ON "ProductionOrder"("customerId");
CREATE INDEX IF NOT EXISTS "ProductionOrder_referrerId_idx" ON "ProductionOrder"("referrerId");
CREATE INDEX IF NOT EXISTS "ProductionOrder_projectOrigin_idx" ON "ProductionOrder"("projectOrigin");

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ProductionOrder_customerId_fkey'
  ) THEN
    ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ProductionOrder_referrerId_fkey'
  ) THEN
    ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
