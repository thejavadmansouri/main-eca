# کاردو (Kardo / Warehouse OS)

[![CI](https://github.com/thejavadmansouri/main-eca/actions/workflows/ci.yml/badge.svg)](https://github.com/thejavadmansouri/main-eca/actions/workflows/ci.yml)

**کاردو (Warehouse OS)** یک monorepo برای مدیریت یکپارچه انبار (WMS)، فروش و صندوق (POS)، حسابداری دوبل، صنعت چوب و CNC (**Kardo Studio**)، اپلیکیشن اپراتور اندروید و کلاینت دسکتاپ است.

> **معماری استقرار:** Node.js + PostgreSQL (VPS / PaaS). **WordPress نیست.**

## ساختار مخزن (NPM Workspaces)

| مسیر | توضیح |
|---|---|
| `apps/api` | بک‌اند **NestJS** (پورت پیش‌فرض `:3000`) و **Prisma ORM** (`apps/api/prisma/schema.prisma`) |
| `apps/web` | پنل وب **Next.js (App Router)**، صندوق POS و **Kardo Studio** (پورت پیش‌فرض `:3001`) |
| `apps/desktop` | کلاینت دسکتاپ **Tauri v2** |
| `apps/android` | اپلیکیشن اپراتور و کارگاه (**Kotlin**) |
| `apps/site` | سایت عمومی |
| `packages/wood-engine` | موتور هندسه، کابینت، CNC و محاسبات تولید (`@warehouse-os/wood-engine`) |
| `packages/studio-agent-core` | هسته مشترک ایجنت طراحی استودیو (`@warehouse-os/studio-agent-core`) |
| `packages/kardo-studio-mcp` | سرور **MCP** برای اتصال هر ایجنت هوش مصنوعی به استودیو ([docs/studio-agent](docs/studio-agent/README.md)) |
| `packages/shared-types` | تایپ‌های مشترک TypeScript |
| `.agents/skills` | مهارت‌های تخصصی و UI برای ایجنت‌های هوش مصنوعی |
| `.githooks` | گارد امنیتی `pre-commit` و `pre-push` (جلوگیری از پوش سکرت، `.env`، باینری و فایل > 5MB) |
| `.github/workflows/ci.yml` | پایپ‌لاین CI (اعتبارسنجی Prisma، تایپ‌چک، تست‌ها، بیلد و lint) |
| `.devcontainer/devcontainer.json` | راه‌اندازی آماده برای **GitHub Codespaces** |

## شروع سریع (Cross-Platform)

```bash
git clone git@github.com:thejavadmansouri/main-eca.git
cd main-eca
git config core.hooksPath .githooks
npm ci --no-audit --fund=false
npm run db:generate
```

فایل‌های تنظیمات محلی (هرگز فایل‌های `.env` واقعی را کامیت نکنید):

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
# ساخت JWT_SECRET یکتا:
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

اجرای محیط توسعه:

```bash
npm run dev:api   # http://localhost:3000
npm run dev:web   # http://localhost:3001
```

## کار با هر ایجنت از هر جای دنیا

این مخزن به‌گونه‌ای تنظیم شده که هر ایجنت (Antigravity، Claude Code، OpenAI Codex، GitHub Copilot، Cursor، Gemini CLI، Google Jules و...) بلافاصله با قوانین پروژه هماهنگ شود:

- **[AGENTS.md](AGENTS.md)** — مرجع واحد قوانین معماری، دستورات و workflow گیت
- **[CLAUDE.md](CLAUDE.md)**، **[GEMINI.md](GEMINI.md)** و **[.github/copilot-instructions.md](.github/copilot-instructions.md)** — ارجاع خودکار به `AGENTS.md`
- **GitHub Codespaces:** در گیت‌هاب روی **Code → Codespaces → Create codespace on main** کلیک کنید؛ Node 22، `gh` CLI، `.githooks`، `npm ci` و `prisma generate` خودکار انجام می‌شوند.
- **Kardo Studio MCP:** برای اتصال ایجنت‌های طراحی به استودیو، [docs/studio-agent/README.md](docs/studio-agent/README.md) را ببینید.

## دستورات بررسی و تست

```bash
npx prisma validate                          # اعتبارسنجی schema.prisma
npm run typecheck                            # تایپ‌چک همه ورک‌اسپیس‌های TS
npm run test:wood-engine                     # تست موتور چوب و CNC
npm run test:studio-agent-core               # تست هسته ایجنت استودیو
npm test --workspace=@warehouse-os/kardo-studio-mcp
npm run test:api -- --testPathIgnorePatterns=realdb   # تست‌های واحد API (Jest، بدون نیاز به DB)
npm run test:web                             # تست‌های واحد Web (Vitest / jsdom)
npm run build                                # بیلد کامل ورک‌اسپیس‌ها
```

## قوانین طلایی معماری و امنیت

جزئیات کامل در [AI_HANDOVER.md](AI_HANDOVER.md)، [ARCHITECTURE.md](ARCHITECTURE.md) و [.githooks/README.md](.githooks/README.md):

1. فقط `InventoryOperationService` مجاز به تغییر موجودی انبار است.
2. هر تغییر موجودی باید یک رکورد `InventoryLog` ثبت کند.
3. `Product` فیلد `quantity` ندارد؛ موجودی فقط در `Inventory` به ازای `(productId, locationId)` ذخیره می‌شود.
4. فایل‌های رسانه‌ای در storage خارجی‌اند و در DB فقط metadata/path داخل `Asset` می‌نشیند.
5. رکوردهای اصلی با **Soft Delete** (`deletedAt` / `isActive`) مدیریت می‌شوند.
6. تمام عملیات مالی و انبار داخل `prisma.$transaction` (با `idempotencyKey` در موارد حساس) اجرا می‌شوند.
7. `CustomerLedger` به‌صورت append-only است و اسناد حسابداری باید موازنه باشند (`SUM(lines.amount) === 0`).
8. هرگز `--no-verify` را بدون دلیل مستند و تأیید استفاده نکنید و هیچ سکرت، دامپ دیتابیس یا فایل آرشیوی کامیت نکنید.
