-- Keep previous HR postings intact. Legacy keys are guarded by the reversal endpoint.
ALTER TYPE "VoucherSourceType" ADD VALUE 'PAYROLL_SALARY';
ALTER TYPE "VoucherSourceType" ADD VALUE 'PAYROLL_ADVANCE';
