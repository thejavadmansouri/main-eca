-- انواع سند تازه برای اتصال خزانه‌داری و دریافت‌های قرارداد پروژه به دفتر روزنامه.
ALTER TYPE "VoucherSourceType" ADD VALUE IF NOT EXISTS 'TREASURY_TRANSFER';
ALTER TYPE "VoucherSourceType" ADD VALUE IF NOT EXISTS 'PROJECT_PAYMENT';
