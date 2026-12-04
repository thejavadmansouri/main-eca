-- سند درآمد قرارداد پروژه + شمارهٔ یکتای قرارداد
ALTER TYPE "VoucherSourceType" ADD VALUE IF NOT EXISTS 'PROJECT_CONTRACT';

ALTER TABLE "ProjectContract" ADD COLUMN "ledgerVersion" INTEGER NOT NULL DEFAULT 0;
CREATE SEQUENCE IF NOT EXISTS "project_contract_seq";
