-- ایندکس یونیک برای عکسِ ساحتهٔ سرویس (one-to-one)
CREATE UNIQUE INDEX "MachineServiceRun_photoAssetId_key" ON "MachineServiceRun"("photoAssetId");
