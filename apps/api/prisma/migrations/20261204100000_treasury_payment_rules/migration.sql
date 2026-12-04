-- نگاشت روش پرداخت به حساب خزانه + امکان انتخاب حساب در هر پرداخت

CREATE TABLE "TreasuryPaymentRule" (
    "method" "PaymentMethod" NOT NULL,
    "treasuryAccountId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TreasuryPaymentRule_pkey" PRIMARY KEY ("method")
);

ALTER TABLE "Payment" ADD COLUMN "treasuryAccountId" TEXT;
ALTER TABLE "ReceiptPayment" ADD COLUMN "treasuryAccountId" TEXT;

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_treasuryAccountId_fkey"
  FOREIGN KEY ("treasuryAccountId") REFERENCES "TreasuryAccount"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ReceiptPayment"
  ADD CONSTRAINT "ReceiptPayment_treasuryAccountId_fkey"
  FOREIGN KEY ("treasuryAccountId") REFERENCES "TreasuryAccount"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TreasuryPaymentRule"
  ADD CONSTRAINT "TreasuryPaymentRule_treasuryAccountId_fkey"
  FOREIGN KEY ("treasuryAccountId") REFERENCES "TreasuryAccount"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Payment_treasuryAccountId_idx" ON "Payment"("treasuryAccountId");
CREATE INDEX "ReceiptPayment_treasuryAccountId_idx" ON "ReceiptPayment"("treasuryAccountId");
CREATE INDEX "TreasuryPaymentRule_treasuryAccountId_idx" ON "TreasuryPaymentRule"("treasuryAccountId");
