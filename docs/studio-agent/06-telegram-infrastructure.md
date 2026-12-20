# زیرساخت ربات تلگرام (`06-telegram-infrastructure.md`)

در نسخه فعلی، ربات تلگرام به‌صورت **پیش‌فرض غیرفعال** است (`TELEGRAM_BOT_ENABLED=false`) اما تمام زیرساخت دیتابیس، آداپتور کانال و مسیر اتصال اکانت پیاده‌سازی شده است.

---

## وضعیت فعلی (چه چیزهایی آماده است؟)

1. **مدل‌های دیتابیس (`apps/api/prisma/schema.prisma`):**
   - `TelegramAccountLink`: نگاشت یک‌به-یک حساب کاربری کاردو به `telegramUserId` و `chatId`.
   - `TelegramLinkCode`: کد ۶ رقمی یک‌بارمصرف با انقضای ۱۰ دقیقه‌ای.
2. **آداپتور کانال (`apps/api/src/studio-agent/channels/telegram.adapter.ts`):**
   - پیاده‌سازی اینترفیس `ChatChannelAdapter`.
   - دستور `/link <6-digit-code>` برای اتصال امن اکانت تلگرام به کاربر لاگین‌شده کاردو.
   - هدایت پیام‌های متنی کاربران متصل‌شده به `AgentRunnerService` با `channel: "telegram"`.
   - مسیر وب‌هوک `POST /studio-agent/channels/telegram/webhook` که در حالت غیرفعال **HTTP 404** برمی‌گرداند.
3. **رابط تولید کد در پنل:**
   - در **تنظیمات ← دستیار طراحی و MCP** دکمه «تولید کد اتصال ۶ رقمی» با برچسب **«به‌زودی (زیرساخت آماده)»** قرار دارد.

---

## مراحل فعال‌سازی در آینده

1. **ساخت ربات در BotFather:**
   - در تلگرام به `@BotFather` پیام دهید، `/newbot` را بزنید و توکن ربات (`TELEGRAM_BOT_TOKEN`) را دریافت کنید.
2. **تنظیم متغیرهای `.env` در سرور (نیازمند آدرس HTTPS عمومی برای وب‌هوک):**
   ```env
   TELEGRAM_BOT_ENABLED=true
   TELEGRAM_BOT_TOKEN="123456:ABC-DEF..."
   TELEGRAM_WEBHOOK_SECRET="random-long-secret-string"
   ```
3. **ست‌کردن Webhook تلگرام:**
   ```bash
   curl -X POST "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://api.yourdomain.com/studio-agent/channels/telegram/webhook","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
   ```
4. **اتصال اکانت هر کاربر:**
   - کاربر وارد پنل کاردو ← تنظیمات ← دستیار طراحی و MCP می‌شود و کد ۶ رقمی می‌گیرد.
   - در تلگرام به ربات می‌فرستد: `/link 123456`.

---

## کارهای باقی‌مانده برای نسخه کامل تلگرام (آینده)
- پشتیبانی از دریافت **ویس فارسی** و تبدیل به متن با سرویس `apps/api/src/voice`.
- ارسال تصویر پیش‌نمایش رندرشده طرح همراه با دکمه‌های شیشه‌ای (Inline Keyboard) برای بازکردن لینک استودیو یا تولید لینک کارفرما.
- ارسال اعلان خودکار تلگرامی هنگام ثبت تأیید یا درخواست اصلاح توسط کارفرما.
