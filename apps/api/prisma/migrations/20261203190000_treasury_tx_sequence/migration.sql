-- شمارهٔ یکتای تراکنش‌های خزانه از سکانس دیتابیس تولید می‌شود تا در درخواست‌های
-- هم‌زمان یا پس از حذف رکورد، شمارهٔ تکراری (نقض unique) رخ ندهد.
CREATE SEQUENCE IF NOT EXISTS "treasury_transaction_seq";
