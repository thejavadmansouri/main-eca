-- Catch-up migration for ChequeStatus enum values and Machine.code index
-- that existed in schema.prisma without a corresponding migration file.
-- Idempotent so existing installations apply cleanly without side effects.

ALTER TYPE "ChequeStatus" ADD VALUE IF NOT EXISTS 'PASSED';
ALTER TYPE "ChequeStatus" ADD VALUE IF NOT EXISTS 'RETURNED';
ALTER TYPE "ChequeStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

CREATE INDEX IF NOT EXISTS "Machine_code_idx" ON "Machine"("code");
