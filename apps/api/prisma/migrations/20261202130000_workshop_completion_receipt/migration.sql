ALTER TABLE "InventoryLog" ADD COLUMN "finishedOrderId" TEXT REFERENCES "ProductionOrder"("id") ON DELETE RESTRICT;
CREATE UNIQUE INDEX "InventoryLog_finishedOrderId_key" ON "InventoryLog"("finishedOrderId");
-- Only attribute legacy receipts when the packing event and a single ledger entry agree.
WITH candidates AS (
 SELECT o.id AS "orderId", min(l.id) AS "logId"
 FROM "ProductionOrder" o JOIN "InventoryLog" l
 ON l.note = 'رسید محصول بسته‌بندی‌شده سفارش ' || o.code
 AND l.action = 'IN' AND l."productId" = o."productId"
 WHERE EXISTS (SELECT 1 FROM "ProductionStageUpdate" s WHERE s."productionOrderId"=o.id AND s."stationCode"='READY_FOR_DELIVERY')
 GROUP BY o.id HAVING count(*)=1
)
UPDATE "InventoryLog" l SET "finishedOrderId"=c."orderId" FROM candidates c WHERE l.id=c."logId";
