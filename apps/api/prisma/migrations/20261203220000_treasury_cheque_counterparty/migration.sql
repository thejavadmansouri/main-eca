-- چک‌های دستیِ خزانه: طرف حساب (مشتری/تأمین‌کننده) + حساب اسناد پرداختنی
ALTER TYPE "FixedAccount" ADD VALUE IF NOT EXISTS 'CHEQUES_PAYABLE';
ALTER TYPE "VoucherSourceType" ADD VALUE IF NOT EXISTS 'TREASURY_CHEQUE';

ALTER TABLE "Cheque"
  ADD COLUMN "customerId" TEXT,
  ADD COLUMN "supplierId" TEXT;

ALTER TABLE "Cheque"
  ADD CONSTRAINT "Cheque_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Cheque"
  ADD CONSTRAINT "Cheque_supplierId_fkey"
  FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Cheque_customerId_idx" ON "Cheque"("customerId");
CREATE INDEX "Cheque_supplierId_idx" ON "Cheque"("supplierId");
