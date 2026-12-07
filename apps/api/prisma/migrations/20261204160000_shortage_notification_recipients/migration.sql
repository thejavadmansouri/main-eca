-- گیرندگان اعلان کسری که مدیر در تنظیمات انتخاب می‌کند.
-- خالی یعنی رفتار قدیمی: SHORTAGE_NOTIFICATION_USER_IDS و بعد نقش‌ها/مجوز خرید.
ALTER TABLE "ShopSettings" ADD COLUMN     "shortageNotificationUserIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
