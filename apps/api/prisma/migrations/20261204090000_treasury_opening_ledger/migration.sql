-- ماندهٔ افتتاحیهٔ خزانه و اتصال هر خط سند به حساب خزانه (برای تطبیق موجودی)
ALTER TYPE "FixedAccount" ADD VALUE IF NOT EXISTS 'OPENING_BALANCE';
ALTER TYPE "VoucherSourceType" ADD VALUE IF NOT EXISTS 'TREASURY_OPENING';

ALTER TABLE "VoucherLine" ADD COLUMN "treasuryAccountId" TEXT;

ALTER TABLE "VoucherLine"
  ADD CONSTRAINT "VoucherLine_treasuryAccountId_fkey"
  FOREIGN KEY ("treasuryAccountId") REFERENCES "TreasuryAccount"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "VoucherLine_treasuryAccountId_idx" ON "VoucherLine"("treasuryAccountId");
