CREATE TABLE "WorkshopServiceRate" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "unit" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL CHECK ("amount" >= 0),
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "WorkshopServiceRate_name_unit_key" ON "WorkshopServiceRate"("name", "unit");
