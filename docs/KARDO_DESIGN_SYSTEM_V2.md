# سند ممیزی محصول و سیستم طراحی اختصاصی کاردو (Kardo Design System v2)

> **وضعیت:** مراحل ۱ تا ۴ کامل شد و با دادهٔ واقعی در مرورگر زنده راستی‌آزمایی گردید؛ در انتظار تأیید صریح کاربر برای ورود به مرحلهٔ ۵ (تعمیم مرحله‌ای).
> **محدودهٔ اثر فعلی:** فقط محیط ایزولهٔ پیش‌نمایش (`KARDO_DESIGN_PREVIEW_READONLY=1` و `NEXT_PUBLIC_KARDO_DESIGN_PREVIEW=1`). هیچ تغییری در سورس عملیاتی پیش‌فرض یا برنامهٔ تعمیم‌یافته اعمال نشده است.

---

## ۱. محیط، حفاظت از کار موجود و منشأ داده (فاز ۱)

### ۱.۱ وضعیت مخزن و ایزوله‌سازی
- **شاخهٔ فعلی Git:** `stabilization/kardo`
- **تغییرات قبلی کاربر (دست‌نخورده حفظ شدند):** ۱۲ فایل ویرایش‌شده در `apps/api/src/wood-industry/*` و `apps/web/src/components/wood/*` و `apps/web/src/lib/api.ts` / `types.ts` + ۲ فایل جدید `VacuumMembraneWorkspace.tsx` و `vacuum-roll-layout.ts`.
- **مسیرهای ممنوعه (دست‌نخورده):** `C:\WarehouseOS` و `C:\Users\K\Desktop\kardo-update-v2`.
- **ایزوله‌سازی پیش‌نمایش:**
  - سرور API پیش‌نمایش روی `127.0.0.1:3100` (متمایز از `:3000`).
  - سرور وب پیش‌نمایش روی `127.0.0.1:3101` با خروجی build مجزا (`NEXT_DIST_DIR=.next-design-preview`، متمایز از `:3001` و `.next`).
  - ثبت Service Worker در پیش‌نمایش غیرفعال شده است (`NEXT_PUBLIC_KARDO_DESIGN_PREVIEW === "1"`).

### ۱.۲ ممیزی امنیتی، اثرات جانبی و منشأ دیتابیس
- **یافتهٔ مهم منشأ داده:** در پیکربندی محلی فعلی، `apps/api/.env` و `C:\WarehouseOS\config\.env` هر دو به دیتابیس محلی `postgresql://...@127.0.0.1:5432/warehouse_os` اشاره می‌کنند. سرویس `postgresql-x64-17` روی پورت `5432` فعال است و پورت‌های `3000` / `3001` بسته بودند.
- **مقادیر کلّی واقعیِ مشاهده‌شده در `warehouse_os` (بدون افشای مشخصات مشتری):**
  - کاربران: ۷ کاربر فعال (۳ مدیر `ADMIN` و ۴ پرسنل `STAFF`)
  - کالاها: ۴۸ کالا (`Product`)، ۲۲ ردیف موجودی (`Inventory`)، ۶ انبار (`Warehouse`)، ۳۸ لاگ حرکت انبار (`InventoryLog`)
  - مشتریان و اسناد: ۱۶ مشتری (`Customer`)، ۲ رسید (`Receipt`)، ۱ فاکتور خرید (`PurchaseInvoice`)، ۹ سند حسابداری (`Voucher`)
  - کارگاه و تولید: ۱۵ ایستگاه کار (`Workstation`)، ۲ سفارش تولید (`ProductionOrder`)، ۱۱ پیش‌نویس (`WoodOrderDraft`)، ۵۰۴ لاگ اسکن خط تولید (`ProductionScanLog`)
  - وضعیت پیام‌رسانی و پشتیبان‌گیری خودکار: `SmsConfig` خالی، `EmailConfig` خالی، `BackupConfig` دارای ۰ ردیف فعال.
- **لایهٔ دوگانهٔ حفاظت فقط‌خواندنی در پیش‌نمایش:**
  1. **دیوارهٔ سطح نشست و گارد API (`apps/api/src/common/preview-read-only.ts`):**
     - فعال فقط با `KARDO_DESIGN_PREVIEW_READONLY=1`.
     - غیرفعال‌سازی کامل `ScheduleModule.forRoot()` (همهٔ ۸ `@Cron` از جمله یادآور نوبت، پیامک، ایمیل، پشتیبان‌گیری خودکار و جست‌وجوی تصویر متوقف می‌شوند).
     - غیرفعال‌سازی `SYNC_ROLE` و تمام `onModuleInit`های تغییردهنده در `AuthService`، `AppointmentsModule`، `SmsModule` و `WoodIndustryService`.
     - مسدودسازی تمام درخواست‌های `POST` / `PUT` / `PATCH` / `DELETE` با پاسخ صریح `403 Forbidden` و کد `PREVIEW_READ_ONLY` (به‌جز `POST /auth/login` و `POST /auth/logout` که در این حالت نشست را فقط در حافظه مدیریت می‌کنند تا جدول `User.activeSessionId` تغییر نکند و نشست واقعی کاربر جای دیگر بیرون نیفتد).
  2. **دیوارهٔ سطح اتصال دیتابیس:** اتصال PostgreSQL پیش‌نمایش با پارامتر `options=-c default_transaction_read_only=on` باز می‌شود تا حتی در سطح موتور دیتابیس امکان `INSERT`/`UPDATE`/`DELETE` وجود نداشته باشد.

### ۱.۳ وضعیت اسکیل‌های طراحی (`Kardo-UI-Skills.md`)
- **۱۸ اسکیل نصب‌شده در پروژه (`C:\warehouse-os\.agents\skills\`):** `design-system-patterns`، `visual-design-foundations`، `tailwind-design-system`، `shadcn`، `web-component-design`، `vercel-composition-patterns`، `i18n`، `ux-writing`، `interaction-design`، `responsive-design`، `kpi-dashboard-design`، `uxui-audit`، `accessibility-compliance`، `screen-reader-testing`، `vercel-react-best-practices`، `webapp-testing`، `mobile-android-design`، `edge-to-edge`.
- **۱ اسکیل موجود قبلی در سطح کاربر (حفظ‌شده بدون بازنویسی):** `web-design-guidelines` (`C:\Users\K\.gemini\config\skills\web-design-guidelines\SKILL.md`).
- **۱ اسکیل غایب در مخزن مبدأ:** `react-hook-form-zod` از مخزن `jezweb/claude-skills` (کامیت `e60cb4e`) حذف شده است؛ بدون نصب جایگزین گزارش شد.

---

## ۲. ممیزی کل محصول پیش از طراحی (فاز ۲)

### ۲.۱ فهرست پوشش سطوح رابط کاربری (شمارش از روی سورس)

| سطح / اپلیکیشن | فریم‌ورک و مسیر سورس | تعداد دقیق صفحات / نماها | وضعیت سورس / خروجی | وضعیت بررسی فعلی |
|---|---|---|---|---|
| **پنل وب کاردو** (`apps/web`) | Next.js 16 + React 19 + Tailwind v4 (`:3001`) | **۱۰۲** `page.tsx` (**۸۲** ایستا + **۲۰** پویا) و **۳** `layout.tsx`: ۸۶ مسیر `/admin/*`، ۸ مسیر `/worker/*`، ۸ مسیر عمومی/ورود/پرتال | سورس اصلی فعال | بررسی کامل سورس + آمادهٔ بازبینی زنده پس از لاگین |
| **سایت فروشگاهی** (`apps/site`) | Next.js 16 + React 19 + Tailwind v4 (`:3002`) | **۲۹** `page.tsx` (**۲۵** ایستا + **۴** پویا) + ۲ `route.ts` | سورس اصلی فعال | بررسی کامل ساختار مسیرها از روی سورس |
| **اپ اندروید اپراتور** (`apps/android`) | Kotlin + Jetpack Compose + Material 3 | **۲۶** `*Screen.kt` (همگی در `OperatorNavGraph.kt`) + ۱۱ کامپوننت در `ui/components/` | سورس اصلی فعال | بررسی تم و کامپوننت‌ها از روی سورس (نیازمند دستگاه/امولاتور برای اجرا) |
| **برنامهٔ دسکتاپ فروشنده** (`apps/desktop`) | Tauri v2 + نمای وب `apps/web` + آفلاین استودیو | ۴ پنجره (`main`, `workspace`, `setup`, `studio`) + ۲ فایل اختصاصی (`workspace.html`, `setup.html`) | سورس فعال (`apps/desktop/dist` خروجی build است) | بررسی کامل پیکربندی از روی سورس (یادداشت: `lib.rs` به `mod project` اشاره دارد که فایل `project.rs` موجود نیست) |
| **استودیوی طراحی سه‌بعدی** (`test blum` + `apps/designer-desktop`) | React 19 + Vite 8 + Three.js + Tauri v2 | استودیو CAD/BOM تک‌برنامه‌ای با `@warehouse-os/wood-engine` | `test blum/` سورس فعال؛ `apps/web/public/designer/` و `dist/` خروجی تولیدشده (غیرقابل ویرایش مستقیم) | بررسی کامل ساختار سورس و تفکیک خروجی |
| **بایگانی / نمونهٔ آزمایشی** | `storefront/`، `test muse/`، `previews/`، `promo/` | ماکاپ‌ها و آزمایش‌های ایستا | **غیرفعال / آزمایشی** — خارج از دامنهٔ تعمیم | تفکیک‌شده از سورس اصلی |

### ۲.۲ الگوهای خوب موجود (حفظ‌شدنی در تمام مراحل)
1. **فونت بومی خودمیزبان (`Vazirmatn Variable`)** با زیرمجموعه‌بندی `arabic`/`latin` و ویژگی `ss01` و تفکیک `.nums-fa` / `.nums-en`.
2. **زیرساخت خوانایی پشت پیشخوان (`UiScaleProvider`)** شامل `--ui-scale`، حالت کنتراست بالا (`[data-contrast="high"]`)، چگالی سه‌گانهٔ صندوق (`normal`/`compact`/`ultra`) و میانبرهای `Ctrl+Alt+↑/↓/0/C`.
3. **پوستهٔ چاپی جداگانه (`@media print`)** که مقیاس صفحه و حاشیهٔ چاپ فاکتور/برچسب را مستقل از مقیاس UI نگه می‌دارد.
4. **کنترل‌های تخصصی دامنه:** `MoneyInput` (حفظ مکان‌نما، جداساز هزارگان و واحد تومان/ریال)، `JalaliDateInput` و `JalaliDateRangePicker`، `PageHeader` دارای ابزارهای همگانی چاپ/PDF/اکسل، و `AdminSidebar` با حالت‌های کاری و سنجاق شخصی.
5. **سرعت عملیات صندوق (`/admin/pos`):** فهرست کاتالوگ درون‌حافظه (`usePosCatalog`)، تب‌های هم‌زمان سبد خرید، میانبرهای `F2–F9` و ته‌رنگ ستون‌های سند (کِرم / نعنایی / صورتی برای تعداد).

### ۲.۳ جدول مشکلات شناسایی‌شده (مبنای طراحی سیستم جدید)

| شناسه | دامنه / مسیر | اثر روی کاربر | شدت (Nielsen 0–4) | علت مشترک | راه اصلاح در Kardo DS v2 | معیار پذیرش |
|---|---|---|---|---|---|---|
| **UX-01** | کل برنامه (`globals.css` + `button.tsx` + `badge.tsx`) | رنگ برند `#38B2AC` روی پس‌زمینهٔ سفید کنتراست زیر `3:1` دارد و در `hover` دکمه به رنگ آبی اپل (`#0066d6`) می‌پرد | **3 (اساسی)** | ترکیب توکن‌های ناهمگون `Apple HIG` و `#38B2AC` و ارجاع مستقیم `--apple-blue-hover` در `button.tsx` | تعریف فیروزه‌ای مهندسی‌شده کاردو `#0F766E` (نسبت `5.45:1` روی سفید و با متن سفید) و `#2DD4BF` در تم تیره + یکدست‌سازی همهٔ حالت‌های hover/tint | کنتراست متن روی دکمه و برچسب ≥ `4.5:1`؛ نبود پرش رنگ به آبی اپل در hover |
| **UX-02** | `admin/inventory/page.tsx` (`TabsTrigger`) و تب‌های سگمنتی | تب «کاردکس کالا» حتی وقتی غیرفعال است پس‌زمینه و حاشیهٔ `primary` دارد و کاربر گمان می‌کند همین تب فعال است | **2 (متوسط)** | استایل دستی روی `TabsTrigger` در صفحهٔ انبار برخلاف الگوی تب‌ها | قوانین یکدست `[data-slot="tabs-trigger"][data-state="active"|"inactive"]` با خط نشانگر پایین فیروزه‌ای روی تب فعال | فقط تب واقعاً فعال برجسته دیده شود |
| **UX-03** | جداول عملیاتی (`table.tsx`، `wms-stock-table.tsx`، `receipts/page.tsx`) | در عرض `1366` و `768`، فاصلهٔ ستون چک‌باکس در RTL نامتوازن (`pr-0`) است و هدر جدول تمایز پس‌زمینهٔ کافی از بدنه ندارد | **2 (متوسط)** | استفاده از `pr-0` فیزیکی به‌جای `padding-inline-end` منطقی و شفاف‌بودن پس‌زمینهٔ `th` | پس‌زمینهٔ متمایز `--kardo-table-head`، ردیف‌های متراکم، فاصله‌گذاری منطقی RTL و پیمایش افقی محصور در `[data-slot="table-container"]` | بدون سرریز صفحه در ۳۹۰–۱۴۴۰px؛ هدر جدول از ردیف‌ها متمایز باشد |
| **UX-04** | فرم‌های دکمه و فیلد ورودی (`button.tsx`, `input.tsx`, `card.tsx`) | دکمه‌های کاملاً قرصی (`rounded-full`) در کنار کارت‌های `18px` و فیلدهای `10px` حس نرم‌افزار ERP دقیق و یکپارچه نمی‌دهند | **1 (تزئینی/انسجام)** | تقلید نامتجانس از iOS/macOS روی فرم‌های متراکم سازمانی | هندسهٔ سازمانی منسجم: `8px` برای دکمه/ورودی/تب، `12px` برای کارت و جدول، `6px` برای برچسب وضعیت | یکپارچگی شعاع گوشه در داشبورد، انبار، دریافت و پرداخت و صندوق |
| **UX-05** | `PageHeader` و `AdminTopbar` | در ارتفاع‌های معمول لپ‌تاپ (`1366×768`) هدر بزرگ صفحه‌ها حدود ۱۵۰px از ارتفاع جدول را اشغال می‌کند | **2 (متوسط)** | padding زیاد و کارت شیشه‌ای بلند بالای هر صفحه | فشرده‌سازی هدفمند `PageHeader` با نوار شروع فیروزه‌ای `3px` و نوار بالای `48px` بدون حذف هیچ دکمه یا اطلاعات | افزایش فضای مفید دید ردیف‌های جدول در `1366×768` با حفظ تمام ابزارها |
| **UX-06** | `/admin/shop-floor` (`components/production/ui.tsx`) | استفاده از رنگ‌های سخت‌کد `#ffffff`, `#1d1d1f`, `#007aff` و دکمه‌های کوچک در عرض موبایل (`390px`) | **2 (متوسط)** | استایل سخت‌کد در `ProdCard` بدون اتصال کامل به توکن‌های کاردو | نگاشت به توکن‌های معنایی (`--card`, `--border`, `--primary`) و حداقل هدف لمسی `≥40–44px` در موبایل | خوانایی کامل در هر دو تم روشن/تیره و کار لمسی راحت در عرض ۳۹۰px |
| **UX-07** | عبارات ترکیبی فارسی/لاتین (`nums-en`, `code`, بارکدها) | احتمال به‌هم‌ریختگی جهت بارکد یا اعداد منفی هنگام نمایش یا کپی در متن RTL | **2 (متوسط)** | نبود `unicode-bidi: isolate` عمومی روی کدهای فنی و شناسه | اعمال `direction: ltr; unicode-bidi: isolate; font-variant-numeric: tabular-nums` روی `.nums-en` و `code` | نمایش و کپی صحیح بارکدها و کدهای لاتین داخل جملهٔ فارسی |

---

## ۳. سیستم طراحی اختصاصی کاردو — Kardo Design System v2 (فاز ۳)

### ۳.۱ پالت و توکن‌های معنایی (تأییدشده برای WCAG 2.2 AA)

| توکن | نقش معنایی | حالت روشن (`Light`) | کنتراست روشن | حالت تیره (`Dark`) | کنتراست تیره |
|---|---|---|---|---|---|
| `--primary` / `--kardo-brand-turquoise` | اقدام اصلی، فوکوس، مکان فعال | `#0F766E` (متن سفید `#FFFFFF`) | **5.45:1** | `#2DD4BF` (متن `#042422`) | **10.8:1** |
| `--kardo-brand-turquoise-hover` | حالت شناور اقدام اصلی | `#0D645E` | **6.85:1** | `#5EEAD4` | **13.1:1** |
| `--background` | بوم پس‌زمینهٔ پنل | `#F4F6F8` | — | `#0E1114` | — |
| `--card` | سطح کارت، جدول، فرم | `#FFFFFF` | — | `#151A1F` | — |
| `--foreground` | متن اصلی و اعداد | `#0F172A` | **17.4:1** | `#F1F5F9` | **16.1:1** |
| `--muted-foreground` | برچسب ستون، توضیح، متادیتا | `#475569` | **7.5:1** | `#94A3B8` | **7.1:1** |
| `--border` / `--separator` | خط جداکنندهٔ سطوح و ردیف‌ها | `#DCE3EA` / `#E2E8F0` | — | `rgba(148,163,184,0.20)` | — |
| `--success` | تأییدشده، وصول‌شده، موجود | `#15803D` (متن سفید) | **5.13:1** | `#4ADE80` (`#052E16`) | **10.3:1** |
| `--warning` | حساب باز، نقطه سفارش، احتیاط | `#B45309` (متن سفید) | **5.02:1** | `#FBBF24` (`#271A00`) | **11.1:1** |
| `--destructive` | باطل، برگشتی، کسری بحرانی، حذف | `#C81E1E` (متن سفید) | **5.85:1** | `#F87171` (`#2B0707`) | **6.9:1** |
| `--info` | فعال، حواله، در جریان | `#0369A1` (متن سفید) | **5.81:1** | `#38BDF8` (`#082F49`) | **7.8:1** |

> **قانون منع انتقال معنا صرفاً با رنگ:** تمام برچسب‌های وضعیت، هشدارها و دکمه‌های خطا علاوه بر رنگ، متن دقیق فارسی و/یا آیکون معنادار دارند.
> **حفظ کنتراست بالا و مقیاس:** `[data-contrast="high"]` و `--ui-scale` روی ریشه حفظ و تقویت می‌شوند؛ `@media (prefers-reduced-motion: reduce)` تمام انیمیشن‌ها را به حداقل آنی می‌رساند.

### ۳.۲ تایپوگرافی، هندسه و تراکم
- **فونت:** `Vazirmatn Variable` (عربی/فارسی + لاتین)، `font-feature-settings: "ss01"`، اعداد هم‌عرض (`tabular-nums`).
- **مقیاس متن:** عنوان صفحه `18px–20px` (وزن 700)، عنوان کارت `15px` (وزن 600)، جدول/ورودی/دکمه `13px`، هدر جدول و برچسب `12px` (وزن 600–700). ارتفاع خط بدنه `1.6`.
- **شعاع گوشه‌ها:** کارت و جدول `12px` (`0.75rem`)، دکمه/ورودی/تب `8px` (`0.5rem`)، برچسب وضعیت `6px` (`0.375rem`)، دکمه‌های آیکونی گرد `9999px`.
- **ارتفاع کنترل‌ها:** وب دسکتاپ `36px` (`h-9`) و `32px` (`h-8`)، صندوق فشرده/خیلی‌فشرده `24px`/`20px` (حفظ‌شده)، موبایل/کارگاه `≥44px`، اندروید `48dp–56dp`.
- **نقاط شکست:** `1440px` (دسکتاپ عریض)، `1366px` (لپ‌تاپ استاندارد فروشگاه)، `768px` (تبلت)، `390px` (موبایل اپراتور).

### ۳.۳ قواعد اجزای مشترک و ۵ حالت اجباری
1. **`PageHeader`**: حداکثر یک اقدام اصلی (`primary`) در هر نما، نوار شروع فیروزه‌ای `3px`، مسیر دسته‌بندی منو (`sectionTitle`)، و نوار ابزار همگانی چاپ/PDF/اکسل/اعلان.
2. **`ListToolbar` و فیلترها**: جست‌وجوی فوری/صریح کنار انتخابگر انبار/وضعیت، همراه با `ActiveFilters` قابل حذف تک‌تک.
3. **جداول داده (`Table` / `KardoDataTable`)**: هدر متمایز `--kardo-table-head`، پیمایش افقی محصور در ظرف جدول، ستون‌های مالی راست‌چین با `tabular-nums` و حفظ ته‌رنگ‌های سه‌گانهٔ `.col-cream / .col-mint / .col-pink` در جدول اقلام POS.
4. **`StatusBadge`**: نگاشت متمرکز وضعیت فاکتور، پیش‌فاکتور و چک؛ تغییر یا افزودن هر وضعیت فقط در منبع واحد.
5. **`MoneyInput` و `JalaliDateInput`**: حفظ واحد تومان/ریال و تقویم جلالی بدون تغییر در دادهٔ ارسالی یا محاسبات گردکردن.
6. **۵ حالت الزامی هر صفحه:** بارگذاری (اسکلت/اسپینر با ارتفاع پایدار)، خالی (پیام راهنما + اقدام پیشنهادی)، خطا (`role="alert"` + دکمهٔ تلاش مجدد)، قطع ارتباط (`ConnectionBanner`)، و دسترسی محدود (پیام صریح بدون شکست چیدمان).

### ۳.۴ معادل بومی Android Jetpack Compose / Material 3 (برای مرحلهٔ ۵ پس از تأیید)
- **`Color.kt`:** `KardoPrimaryLight = Color(0xFF0F766E)`, `KardoOnPrimaryLight = Color.White`, `KardoPrimaryDark = Color(0xFF2DD4BF)`, `KardoOnPrimaryDark = Color(0xFF042422)`, `KardoBackgroundLight = Color(0xFFF4F6F8)`, `KardoSurfaceLight = Color.White`, `KardoBackgroundDark = Color(0xFF0E1114)`, `KardoSurfaceDark = Color(0xFF151A1F)`, `KardoSuccess = Color(0xFF15803D)`, `KardoWarning = Color(0xFFB45309)`, `KardoDanger = Color(0xFFC81E1E)`.
- **`Dimens.kt` & `edge-to-edge`:** حداقل ارتفاع دکمهٔ اصلی `56.dp`، هدف لمسی `≥48.dp`، شعاع کارت `12.dp`، دکمه `8.dp`، و رعایت `WindowInsets.safeDrawing` / `imePadding()` روی تمام دکمه‌های پایین صفحه تا زیر کیبورد یا نوار ناوبری پنهان نشوند.

---

## ۴. راهنمای بازگشت (Rollback)

تمام تغییرات فعلی پیش‌فرض **خاموش** هستند و برای بازگشت کامل کافی است:
1. اجرای `powershell -File scripts/stop-design-preview.ps1` برای توقف پروسه‌های پورت `3100` و `3101`.
2. حذف فایل‌های جدید پیش‌نمایش و بازگرداندن فایل‌های ویرایش‌شده (فقط در زمان نیاز به پاک‌سازی):
   - حذف: `apps/api/src/common/preview-read-only.ts`، `apps/web/src/styles/kardo-design-preview.css`، `apps/web/src/components/design-preview/kardo-design-preview-bar.tsx`، `scripts/start-design-preview.ps1`، `scripts/stop-design-preview.ps1`، `docs/KARDO_DESIGN_SYSTEM_V2.md` و پوشهٔ کش `.next-design-preview`.
   - `git checkout --` روی فایل‌های ویرایش‌شدهٔ پیش‌نمایش (`app.module.ts`, `main.ts`, `auth.service.ts`, `jwt.strategy.ts`, `appointments.module.ts`, `sms.module.ts`, `wood-industry.service.ts`, `next.config.ts`, `sw-register.tsx`, `globals.css`, `layout.tsx`).
