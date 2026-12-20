# راهنمای توسعه‌دهندگان (`08-developer-guide.md`)

این راهنما نحوه توسعه پکیج `studio-agent-core`، افزودن ابزار جدید، افزودن Provider جدید LLM و افزودن کانال ارتباطی جدید را توضیح می‌دهد.

---

## ۱. افزودن ابزار جدید به استودیو و MCP

چون همه ابزارها به‌صورت متمرکز تعریف می‌شوند، با افزودن یک ابزار در ۳ نقطه زیر، همزمان در **چت‌باکس داخلی** و **سرور MCP** در دسترس خواهد بود:

1. **اسکیمای ابزار در `packages/studio-agent-core/src/tool-schemas.ts`:**
   - اسکیمای ورودی را با `zod` تعریف و در `STUDIO_TOOL_DEFINITIONS` ثبت کنید (نام ابزار را به `StudioToolName` اضافه کنید و `scope` را روی `studio:read` یا `studio:write` بگذارید).
   - منطق خالص تبدیل/محاسبه را (در صورت نیاز) داخل `packages/studio-agent-core/src/` بنویسید و `npm run build:studio-agent-core` و تست آن را اجرا کنید.
2. **اجرای ابزار در `apps/api/src/studio-agent/studio-tools.service.ts`:**
   - در `switch (toolName)` شاخه ابزار جدید را اضافه کنید، ورودی را با اسکیمای Zod parse کنید و در صورت تغییر پیش‌نویس، فیلد `draftChanged` را برگردانید تا چت و استودیو همگام شوند.
3. **مستندسازی و تست:**
   - تست واحد در `apps/api/src/studio-agent/studio-agent.spec.ts` اضافه کنید و جدول `docs/studio-agent/05-tools-reference.md` را به‌روزرسانی کنید.

---

## ۲. افزودن Provider جدید LLM

1. در `apps/api/src/studio-agent/providers/` یک کلاس پیاده‌سازی‌کننده اینترفیس `LlmProvider` (`chat(request: LlmChatRequest): Promise<LlmChatResponse>`) بسازید.
2. در `AgentRunnerService.getRuntimeConfig()` و `AgentRunnerService.buildProvider()` نام provider جدید را پشتیبانی کنید.
3. متغیرهای محیطی جدید را در `apps/api/.env.example` و `docs/studio-agent/03-admin-setup.md` مستند کنید.

---

## ۳. افزودن کانال ارتباطی جدید (مثلاً واتساپ یا پیام‌رسان داخلی)

1. اینترفیس `ChatChannelAdapter` در `apps/api/src/studio-agent/channels/channel-adapter.interface.ts` را پیاده‌سازی کنید.
2. پیام ورودی را پس از احراز هویت کاربر به `AgentRunnerService.runChat({ actor, channel: ..., message })` بفرستید و `reply` برگشتی را در کانال ارسال کنید.
3. نکته: برای هر کنترلر جدید در NestJS، نام کنترلر را در `domains` فایل `apps/api/src/auth/licensed-module.guard.ts` نگاشت کنید (مثلاً `'production'`) تا در نصب‌های دارای `KARDO_LICENSE_COMPANY_ID` مسدود نشود.
