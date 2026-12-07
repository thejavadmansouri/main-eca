-- مشارکت همکاران در سفارش و ایستگاه کارگاهی (مسئول اصلی + کمک‌کار با نفر-دقیقه و درصد سهم)
ALTER TABLE "StationHandoverLog" ADD COLUMN "collaboratorsSnapshot" JSONB;

CREATE TABLE "StationCollaborator" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "stationCode" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "operatorName" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'HELPER',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "sharePercent" DOUBLE PRECISION,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "accumulatedMinutes" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "weightedPieces" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "rawPiecesCount" INTEGER NOT NULL DEFAULT 0,
    "addedByUserId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StationCollaborator_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StationCollaborator_productionOrderId_stationCode_userId_key"
    ON "StationCollaborator"("productionOrderId", "stationCode", "userId");

CREATE INDEX "StationCollaborator_productionOrderId_stationCode_status_idx"
    ON "StationCollaborator"("productionOrderId", "stationCode", "status");

CREATE INDEX "StationCollaborator_userId_status_idx"
    ON "StationCollaborator"("userId", "status");

ALTER TABLE "StationCollaborator"
    ADD CONSTRAINT "StationCollaborator_productionOrderId_fkey"
    FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StationCollaborator"
    ADD CONSTRAINT "StationCollaborator_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
