-- وضعیت خواندن کانال‌های چت به‌ازای هر کاربر (کرسر خواندن).
-- `InternalMessage.isRead` فقط برای پیام مستقیم معنا دارد؛ کانال عمومی یک فیلد
-- بولی مشترک ندارد. این جدول «آخرین لحظهٔ خوانده‌شدن» هر کاربر در هر کانال را
-- نگه می‌دارد تا شمارش خوانده‌نشده و badge زنگوله واقعی باشد.
CREATE TABLE IF NOT EXISTS "ChatReadState" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ChatReadState_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ChatReadState_userId_channelId_key" ON "ChatReadState"("userId", "channelId");
CREATE INDEX IF NOT EXISTS "ChatReadState_userId_idx" ON "ChatReadState"("userId");

-- شمارش خوانده‌نشده‌های پیام مستقیم روی این ایندکس انجام می‌شود.
CREATE INDEX IF NOT EXISTS "InternalMessage_recipientId_isRead_idx" ON "InternalMessage"("recipientId", "isRead");

DO $$ BEGIN
  ALTER TABLE "ChatReadState" ADD CONSTRAINT "ChatReadState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- نقطهٔ شروع: همهٔ پرسنل فعلی، کانال‌های موجود تا لحظهٔ استقرار را «خوانده‌شده» حساب
-- می‌کنند. بدون این کار، بعد از انتشار اولین نسخه، هر کاربر کل تاریخچهٔ چت را
-- خوانده‌نشده می‌دید (چون قبلاً کرسر خواندن وجود نداشت).
INSERT INTO "ChatReadState" ("id", "userId", "channelId", "lastReadAt", "updatedAt")
SELECT gen_random_uuid()::text, u."id", c."channelId", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "User" u
CROSS JOIN (
  SELECT DISTINCT "channelId"
  FROM "InternalMessage"
  WHERE "channelId" IS NOT NULL AND "recipientId" IS NULL
) c
ON CONFLICT ("userId", "channelId") DO NOTHING;
