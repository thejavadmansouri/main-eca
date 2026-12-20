# Kardo Design Studio — Backend & Engine Contract Pack for Claude

این بسته شامل **کد کامل بک‌اند، مدل‌های دیتابیس، اسکیماهای موتور مهندسی و پل ارتباطی فرانت‌اند** برای **استودیو طراحی درب و نمای کاردو (Warehouse OS)** است و مخصوص آپلود در **Claude / Claude Projects** استخراج شده تا بدون شلوغ شدن کانتکست با بخش‌های غیرمرتبط کارگاه (انبار، رنگ، بسته‌بندی، PM و ...)، کل قرارداد واقعی بک‌اند استودیو در اختیار Claude باشد.

---

## 1. Architecture Overview

| Layer | Path in Monorepo | Stack | Role |
|---|---|---|---|
| **Backend API** | `apps/api/src/wood-industry/` | NestJS + Prisma + PostgreSQL | CRUD پیش‌نویس‌های استودیو، کامپایل سرور، ریویژن سفارش، قالب‌ها (`KS01`–`KS20`)، بانک متریال، تنظیمات مهندسی کارگاه |
| **Engineering Engine** | `packages/wood-engine/src/` | Pure TypeScript + Zod (`@warehouse-os/wood-engine`) | تک‌منبع حقیقت برای هندسه، BOM، DFM، Nesting، دوبل‌کاری، تاج/پاخور/زیرچراغی، ستون، قوس و سازنده پارامتریک |
| **Database Schema** | `apps/api/prisma/schema.prisma` | Prisma ORM (PostgreSQL) | `WoodOrderDraft`, `StudioTemplate`, `WoodMaterialProfile`, `WorkshopEngineeringSettings`, `ProductionOrderRevision`, `AssemblyPieceBinding`, `WoodOrderProfile` |
| **Frontend Studio** | `apps/web/src/components/wood/door-facade-studio/` + `apps/web/src/lib/` | Next.js + React + Tailwind (RTL Persian) | رابط کاربری استودیو که قرار است با حفظ ۱۰۰٪ سازگاری بک‌اند بازطراحی شود |

---

## 2. Files Included in This Pack

1. **`00-README-FOR-CLAUDE.md`** (this file) — نقشه معماری، فهرست کامل اندپوینت‌ها و قوانین قرارداد برای بازطراحی UI.
2. **`01-studio-controller-and-dtos.ts`** — تمامی روت‌های استودیو از `wood-industry.controller.ts` + تمام DTOهای ولیدیشن از `wood-industry.dto.ts`.
3. **`02-studio-service-backend.ts`** — پیاده‌سازی واقعی سرویس بک‌اند استودیو از `wood-industry.service.ts` (پیش‌نویس‌ها، اتصال مشتری، تبدیل به سفارش، کامپایل و همگام‌سازی ریویژن، قالب‌ها، بانک متریال، تنظیمات مهندسی و کالیبراسیون، پیش‌نمایش کامپایل).
4. **`03-prisma-studio-models.prisma`** — مدل‌های دقیق Prisma مرتبط با استودیو و ریویژن تولید.
5. **`04-wood-engine-contracts-and-schemas.ts`** — تمامی اسکیماهای Zod، اینترفیس‌ها و قراردادهای ورودی/خروجی `@warehouse-os/wood-engine` (شامل `StudioDraft` v2، هر ۶ نوع ردیف، `CanonicalOrderPlan`، استانداردهای کارگاه، رجیستری آپشن‌ها، دوبل‌کاری، تاج/پاخور/زیرچراغی و فهرست `KS01`–`KS20`).
6. **`05-frontend-api-bridge.ts`** — فایل‌های واقعی `apps/web/src/lib/studio-templates-api.ts` و `apps/web/src/lib/studio-free-entry-api.ts` که نشان می‌دهند فرانت‌اند فعلی چگونه با بک‌اند صحبت می‌کند.

---

## 3. Complete Studio HTTP API Surface (`/wood-industry/*`)

### A. Order Drafts & Free-Entry Projects
| Method | Endpoint | Roles | Purpose |
|---|---|---|---|
| `GET` | `/wood-industry/order-drafts` | ADMIN, MANAGER, STAFF, SALES | فهرست پیش‌نویس‌ها (`mineOnly`, `scopeKey`, `isFreeEntry`) |
| `PUT` | `/wood-industry/order-drafts/autosave` | ADMIN, MANAGER, STAFF, SALES | ذخیره خودکار پیش‌نویس فعال |
| `DELETE` | `/wood-industry/order-drafts/autosave` | ADMIN, MANAGER, STAFF, SALES | پاک‌کردن autosave |
| `POST` | `/wood-industry/order-drafts/bulk-delete` | ADMIN, MANAGER, STAFF, SALES | حذف گروهی |
| `POST` | `/wood-industry/order-drafts/bulk-restore` | ADMIN, MANAGER, STAFF, SALES | بازیابی گروهی |
| `GET` | `/wood-industry/order-drafts/:id` | ADMIN, MANAGER, STAFF, SALES | دریافت کامل پیش‌نویس (`payload`, `engineSnapshot`, `revision`) |
| `POST` | `/wood-industry/order-drafts` | ADMIN, MANAGER, STAFF, SALES | ایجاد پیش‌نویس جدید / پروژه ورود آزاد (`isFreeEntry: true`) |
| `PATCH` | `/wood-industry/order-drafts/:id` | ADMIN, MANAGER, STAFF, SALES | به‌روزرسانی پیش‌نویس با کنترل `expectedRevision` (خطای `409 DRAFT_REVISION_CONFLICT`) |
| `PATCH` | `/wood-industry/order-drafts/:id/meta` | ADMIN, MANAGER, STAFF, SALES | ویرایش عنوان پروژه / یادداشت تحویل |
| `POST` | `/wood-industry/order-drafts/:id/assign-customer` | ADMIN, MANAGER, STAFF, SALES | نسبت‌دادن مشتری به پیش‌نویس آزمایشی |
| `POST` | `/wood-industry/order-drafts/:id/convert-to-order` | ADMIN, MANAGER, STAFF, SALES | تبدیل پیش‌نویس به سفارش تولید واقعی (`ProductionOrder`) + کامپایل خودکار |
| `POST` | `/wood-industry/order-drafts/:id/duplicate` | ADMIN, MANAGER, STAFF, SALES | کپی‌برداری از پیش‌نویس |
| `POST` | `/wood-industry/order-drafts/:id/restore` | ADMIN, MANAGER, STAFF, SALES | بازیابی پیش‌نویس حذف‌شده |
| `POST` | `/wood-industry/order-drafts/:id/lock` | ADMIN, MANAGER, STAFF, SALES | قفل ویرایش همزمان (TTL = 2 min) |
| `DELETE` | `/wood-industry/order-drafts/:id/lock` | ADMIN, MANAGER, STAFF, SALES | آزادسازی قفل ویرایش |
| `DELETE` | `/wood-industry/order-drafts/:id` | ADMIN, MANAGER, STAFF, SALES | حذف نرم پیش‌نویس |

### B. Server Compile, Order Sync & Revisions
| Method | Endpoint | Roles | Purpose |
|---|---|---|---|
| `POST` | `/wood-industry/studio-compile` | ADMIN, MANAGER, STAFF, SALES | کامپایل پیش‌نمایش سرور برای `StudioDraft` (خروجی: `CanonicalOrderPlan`، BOM، DFM، Nesting) |
| `POST` | `/wood-industry/orders/:id/compile-studio-draft` | Authenticated | کامپایل و همگام‌سازی تراکنشی `StudioDraft` با سفارش تولید + ایجاد `ProductionOrderRevision` |
| `GET` | `/wood-industry/orders/:id/revisions` | Authenticated | تاریخچه ریویژن‌های مهندسی سفارش |
| `DELETE` | `/wood-industry/orders/:id/studio-rows/:studioRowId` | Authenticated | حذف ایمن یک ردیف استودیو از سفارش تولید |
| `GET` | `/wood-industry/orders/:id/engine-snapshot` | Authenticated | دریافت آخرین Snapshot مهندسی سفارش |

### C. Studio Templates Library (3-Level: PROJECT / ROW / PART + Built-in `KS01`–`KS20`)
| Method | Endpoint | Roles | Purpose |
|---|---|---|---|
| `GET` | `/wood-industry/studio-templates` | ADMIN, MANAGER, STAFF, SALES | فهرست قالب‌ها با فیلتر `level`, `category`, `templateType`, `displayCategory`, `search` |
| `POST` | `/wood-industry/studio-templates` | ADMIN, MANAGER, STAFF, SALES | ذخیره الگوی جدید (با حذف خودکار PII مشتری و ولیدیشن اسکیمای موتور) |
| `PATCH` | `/wood-industry/studio-templates/:id` | ADMIN, MANAGER, STAFF, SALES | ویرایش الگو |
| `DELETE` | `/wood-industry/studio-templates/:id` | ADMIN, MANAGER, STAFF, SALES | غیرفعال‌سازی / حذف الگو |
| `POST` | `/wood-industry/studio-templates/seed-kardo-samples` | ADMIN, MANAGER | تزریق/بروزرسانی ۲۰ نمونه استاندارد کاردو (`KS01`–`KS20`) |

### D. Wood Material Bank (`WoodMaterialProfile`)
| Method | Endpoint | Roles | Purpose |
|---|---|---|---|
| `GET` | `/wood-industry/materials` | ADMIN, MANAGER, STAFF, SALES | فهرست بانک متریال (ورق‌های MDF، PVC، روکش، ابعاد مجاز، راه چوب، خمش) |
| `POST` | `/wood-industry/materials` | ADMIN, MANAGER | افزودن متریال جدید |
| `PATCH` | `/wood-industry/materials/:id` | ADMIN, MANAGER | ویرایش / نگاشت متریال به کالای انبار (`productId`) |
| `POST` | `/wood-industry/materials/resolve` | ADMIN, MANAGER, STAFF, SALES | نگاشت شناسه‌ها/کدهای متریال داخل `StudioDraft` |
| `POST` | `/wood-industry/materials/seed-defaults` | ADMIN, MANAGER | تزریق متریال‌های پایه آزمایشی |

### E. Workshop Engineering Settings & Calibration
| Method | Endpoint | Roles | Purpose |
|---|---|---|---|
| `GET` | `/wood-industry/engineering-settings` | ADMIN, MANAGER, STAFF, SALES | دریافت نسخه فعال استانداردهای کارگاه (ابعاد ورق، تیغه‌های CNC، میز CNC/وکیوم، مولدر/گندگی، تلرانس‌ها) |
| `PUT` | `/wood-industry/engineering-settings` | ADMIN, MANAGER | ذخیره نسخه جدید استانداردهای کارگاه |
| `POST` | `/wood-industry/engineering-settings/calibrate` | ADMIN, MANAGER | تایید کالیبراسیون رسمی کارگاه (`CALIBRATED`) |
| `POST` | `/wood-industry/engineering-settings/preview-upgrade` | ADMIN, MANAGER, STAFF, SALES | پیش‌نمایش اثر ارتقای استانداردها روی یک `StudioDraft` |

---

## 4. Supported `StudioRowKind` Values (All 6)

1. **`FLAT_PANEL`** — درب ساده، قاب‌دار شیکر، ویترینی شیشه‌خور، فلوت، پنل نامتقارن، فیلت‌دار و پنل تأسیسات (`FaceCanvas` + `SurfaceSpec`).
2. **`COLUMN`** — ستون عمودی / تیرک افقی چهاروجه با کنترل هر وجه، اتصالات فارسی/لب‌روی‌لب و فیلت.
3. **`CURVE_ARCH`** — قوس و نماهای خمشی با کنترل شعاع خمش و روش ساخت.
4. **`COMPOSITE_PROJECT`** — پروژه مرکب چندجزئی با زیرقطعات و اتصالات.
5. **`PARAMETRIC_ASSEMBLY`** — سازنده پارامتریک (کافی‌بار، جزیره آشپزخانه، دکور باز با شلف/جاگیلاسی، کتابخانه، کمد) با پشتیبانی از اتصال واقعی تاج/پاخور/زیرچراغی.
6. **`LINEAR_TRIM`** — مجموعه خطی مرکب شامل:
   - `CROWN` (تاج با بدنه اصلی، روتاجی/دوبل، پشت‌تاجی، زیرتاجی، آفست `±mm` و مبنای ارتفاع)
   - `PLINTH` (پاخور با دوبل اختیاری، لاینر نوری و نوار آب‌بندی)
   - `UNDER_LIGHT_STRIP` (زیرچراغی تریشه‌ای ۱۶ تا ۶۰ میلی‌متر)
   - `UNDER_LIGHT_COVER` (زیرچراغی کفی‌پوش تمام‌عمق با کانال لاینر یک‌پله/دوپله فلت و سوراخ خروج سیم)
   - پشتیبانی از روش تولید `CNC_SHEET` و `MOLDER_PLANER` (مولدر و گندگی).

### Built-in Kardo Samples (`KS01`–`KS20`)
- `KS01`–`KS07`: Flat doors & facades (مات، شیکر، ویترینی، فلوت، نامتقارن، فیلت‌دار، پشت تأسیسات)
- `KS08`–`KS09`: Columns & horizontal beams
- `KS10`–`KS14`: Parametric assemblies (کتابخانه، کافی‌بار کلاسیک، کافی‌بار قوسی، جزیره، دکور با جاگیلاسی)
- `KS15`–`KS20`: Linear trim styles (تاج سه‌پله ۱۵ متری، تاج کلاسیک روتاجی‌دوبل ۳۲ میل، تاج وکیوم PVC، پاخور دوبل+لاینر، زیرچراغی تریشه‌ای، زیرچراغی کفی‌پوش لاینر فلت دوپله)

---

## 5. Strict Rules for Redesigning the Studio UI

When redesigning the Kardo Design Studio frontend based on this backend pack:
1. **Do NOT break any API contract** — keep all endpoint paths (`/wood-industry/*`), request DTO shapes, `expectedRevision` optimistic locking, and `StudioDraft` (`draftVersion: 2`) JSON structures 100% compatible.
2. **Use `@warehouse-os/wood-engine` as the single source of truth** for geometry, BOM, DFM findings (`OK` / `WARNING` / `BLOCKED`), and nesting — never re-implement manufacturing math in UI components.
3. **Millimeter precision & Persian RTL CAD UX** — all dimensions are in millimeters (`mm`), UI is Persian (`dir="rtl"`), clean CAD-grade hierarchy (unified Outliner with per-layer visibility eye toggles, context-sensitive Inspector without tab clutter, live 2D/3D + cross-section viewports, fast command grid, and workshop settings/material bank drawers).
4. **Preserve every capability exposed by the backend**: free-entry drafts, assign customer, convert-to-order, revision history, 3-level templates (`KS01`–`KS20`), material bank mapping, engineering settings & calibration, per-part/per-face editing, doubling, and `LINEAR_TRIM` (`CNC_SHEET` + `MOLDER_PLANER`).
