# راهنمای تنظیمات مدیر و استقرار (Admin & Deployment)

این سند تنظیمات سرور (`apps/api/.env`)، اتصال مدل‌های زبانی مختلف، راه‌اندازی در محیط توسعه و استقرار روی سرور Production (`C:\WarehouseOS`) را توضیح می‌دهد.

---

## ۱. متغیرهای محیطی (`apps/api/.env`)

| متغیر | مقادیر مجاز / توضیح | پیش‌فرض |
|---|---|---|
| `STUDIO_AGENT_PROVIDER` | `openai` \| `openai-compatible` \| `gemini` \| `anthropic` \| `webhook` \| `disabled` | `disabled` |
| `STUDIO_AGENT_MODEL` | نام مدل عمومی (مثلاً `gemini-3.5-flash-lite`، `gpt-4o-mini`، `claude-sonnet-4-20250514`، `qwen2.5:14b`) | وابسته به provider |
| `STUDIO_AGENT_DESIGN_MODEL` | مدل دقیق طراحی و توضیح پروژه (مثلاً `gemini-3.5-flash`) | برابر `STUDIO_AGENT_MODEL` |
| `STUDIO_AGENT_BASE_URL` | آدرس پایه API برای `openai-compatible` (مثل OpenRouter / Ollama / LM Studio) یا پروکسی اختصاصی | - |
| `STUDIO_AGENT_API_KEY` | کلید API (اگر خالی باشد به‌ترتیب از `OPENAI_API_KEY` / `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` می‌خواند) | - |
| `STUDIO_AGENT_WEBHOOK_URL` | آدرس وب‌هوک ایجنت بیرونی (فقط در حالت `webhook`) | - |
| `STUDIO_AGENT_WEBHOOK_SECRET` | کلید محرمانه برای امضای HMAC در هدر `X-Kardo-Signature` | - |
| `WEB_PUBLIC_URL` | آدرس پنل وب کاردو برای تولید لینک استودیو و لینک تأیید کارفرما | `http://localhost:3001` |
| `TELEGRAM_BOT_ENABLED` | `true` یا `false` (در فاز ۱ غیرفعال است) | `false` |
| `TELEGRAM_BOT_TOKEN` | توکن ربات تلگرام از BotFather | - |
| `TELEGRAM_WEBHOOK_SECRET` | رشته تصادفی برای اعتبارسنجی هدر `X-Telegram-Bot-Api-Secret-Token` | - |

---

## ۲. نمونه تنظیمات برای هر ارائه‌دهنده LLM

### الف) OpenAI
```env
STUDIO_AGENT_PROVIDER=openai
STUDIO_AGENT_MODEL=gpt-4o-mini
STUDIO_AGENT_API_KEY=sk-...
```

### ب) Google Gemini
> نکته: مدل `gemini-2.5-flash` برای کلیدهای جدید گوگل غیرفعال شده است؛ از `gemini-3.5-flash-lite` (عمومی) و `gemini-3.5-flash` (طراحی دقیق) استفاده کنید.

```env
STUDIO_AGENT_PROVIDER=gemini
STUDIO_AGENT_MODEL=gemini-3.5-flash-lite
STUDIO_AGENT_DESIGN_MODEL=gemini-3.5-flash
STUDIO_AGENT_API_KEY=AIza...
```

### ج) تنظیم کلید و مدل از داخل پنل (پیشنهادی)
به جای ویرایش فایل `.env`، ادمین می‌تواند مستقیم وارد مسیر **تنظیمات ← دستیار طراحی و MCP** (`/admin/settings?tab=studio-agent`) شود:
- انتخاب ارائه‌دهنده (`Gemini`، `OpenAI`، `OpenAI-Compatible`، `Anthropic`، `Webhook` یا `غیرفعال`)
- وارد کردن کلید API (به‌صورت رمزنگاری‌شده AES-256-GCM در جدول `AiProviderSetting` ذخیره می‌شود و فقط ۴ کاراکتر آخر نمایش داده می‌شود)
- دکمه **«تست اتصال»** برای بررسی زنده کلید و مدل
- دکمه **«دریافت مدل‌ها»** برای گرفتن فهرست مدل‌های مجاز از سرور ارائه‌دهنده
- تنظیم **نرخ تبدیل دلار به تومان**، **سقف بودجه ماهانه (تومان)** و ویرایش **جدول تعرفه مدل‌ها**
- نکته: تنظیمات ثبت‌شده در دیتابیس (پنل) همواره اولویت بالاتر از `.env` دارند.

### د) Anthropic Claude
```env
STUDIO_AGENT_PROVIDER=anthropic
STUDIO_AGENT_MODEL=claude-sonnet-4-20250514
STUDIO_AGENT_API_KEY=sk-ant-...
```

### د) OpenRouter (یا هر سرویس OpenAI-Compatible)
```env
STUDIO_AGENT_PROVIDER=openai-compatible
STUDIO_AGENT_BASE_URL=https://openrouter.ai/api/v1
STUDIO_AGENT_MODEL=openai/gpt-4o-mini
STUDIO_AGENT_API_KEY=sk-or-...
```

### هـ) مدل محلی روی کامپیوتر/سرور (Ollama یا LM Studio)
برای Ollama (مدل باید از Tool Calling پشتیبانی کند، مثل `qwen2.5:14b` یا `llama3.1:8b`):
```env
STUDIO_AGENT_PROVIDER=openai-compatible
STUDIO_AGENT_BASE_URL=http://127.0.0.1:11434/v1
STUDIO_AGENT_MODEL=qwen2.5:14b
STUDIO_AGENT_API_KEY=ollama
```
برای LM Studio:
```env
STUDIO_AGENT_PROVIDER=openai-compatible
STUDIO_AGENT_BASE_URL=http://127.0.0.1:1234/v1
STUDIO_AGENT_MODEL=local-model
STUDIO_AGENT_API_KEY=lm-studio
```

### و) ایجنت بیرونی با Webhook (مثل n8n یا سرویس پایتون)
```env
STUDIO_AGENT_PROVIDER=webhook
STUDIO_AGENT_WEBHOOK_URL=http://localhost:5678/webhook/kardo-studio
STUDIO_AGENT_WEBHOOK_SECRET=my-strong-hmac-secret
```

---

## ۳. راه‌اندازی و ری‌استارت محیط توسعه

پس از تغییر `.env` یا کدها در `C:\warehouse-os`:
1. پکیج‌های مشترک را بیلد کنید:
   ```powershell
   npm run build:wood-engine
   npm run build:studio-agent-core
   ```
2. استک توسعه را با اسکریپت رسمی بالا بیاورید:
   ```powershell
   C:\warehouse-os\start-dev-stack.ps1
   ```

---

## ۴. مایگریشن دیتابیس و استقرار روی Production (`C:\WarehouseOS`)

> [!IMPORTANT]
> **نکته حیاتی درباره Prisma در این مخزن:**
> هم در توسعه و هم در Production همیشه از **`npx prisma migrate deploy`** استفاده کنید، **نه** `prisma migrate dev`.
> دلیل: فایل `0_baseline` در تاریخچه مایگریشن‌های قدیمی جدول `ProductionOrder` را نساخته است (هرچند در دیتابیس واقعی وجود دارد)، بنابراین `migrate dev` هنگام ساخت Shadow Database روی مایگریشن `20261119120000_workshop_sheet_receipts` با خطای `P3006 / P1014` متوقف می‌شود.

### گام‌های استقرار در Production (`C:\WarehouseOS`):
1. قبل از `prisma generate` در ویندوز، **حتماً سرویس/پروسه API (`node.exe`) را موقتاً متوقف کنید**؛ در غیر این صورت فایل `query_engine-windows.dll.node` قفل می‌ماند و `prisma generate` خطای `EPERM` می‌دهد.
2. مایگریشن جدید را اعمال و کلاینت پریزما را بازتولید کنید:
   ```powershell
   npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
   npm run db:generate
   ```
3. پکیج‌ها و اپلیکیشن‌ها را بیلد و سرور را مجدداً راه‌اندازی کنید:
   ```powershell
   npm run build
   ```
4. `WEB_PUBLIC_URL` را در `.env` سرور روی دامنه یا آی‌پی واقعی پنل وب تنظیم کنید (مثلاً `https://panel.example.com`) تا لینک‌های تأیید کارفرما آدرس صحیح داشته باشند.
