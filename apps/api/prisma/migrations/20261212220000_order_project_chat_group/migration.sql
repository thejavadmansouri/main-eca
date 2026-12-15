ALTER TABLE "ChatGroup" ADD COLUMN IF NOT EXISTS "productionOrderId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "ChatGroup_productionOrderId_key" ON "ChatGroup"("productionOrderId");
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ChatGroup_productionOrderId_fkey'
  ) THEN
    ALTER TABLE "ChatGroup"
      ADD CONSTRAINT "ChatGroup_productionOrderId_fkey"
      FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
