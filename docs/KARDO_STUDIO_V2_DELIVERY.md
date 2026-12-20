# گزارش تحویل و مستندسازی نهایی — استودیو درب و نمای کاردو (نسخه ۲)

**تاریخ:** ۱۴۰۵/۰۹/۲۶ (2026-12-16)  
**مخزن:** `C:\warehouse-os`  
**دامنهٔ تحویل:** تکمیل معماری مشترک موتور مهندسی، API و مهاجرت دیتابیس، رابط کاربری CAD استودیو (ورود آزاد و ویزارد ثبت سفارش)، آزمون‌های خودکار واحد/ادغام/مرورگر (Playwright E2E) و بنچمارک ۱۰۰ قطعه.

---

## ۱. خلاصهٔ اجرایی و تضمین ایمنی محیط عملیاتی

تمامی تغییرات این نسخه در مونو‌ریپوی توسعه (`C:\warehouse-os`) انجام شد و **هیچ‌گونه تغییری** در موارد زیر اعمال نگردید:
- محیط عملیاتی (`C:\WarehouseOS`) — کاملاً دست‌نخورده.
- کیت آپدیت (`C:\Users\K\Desktop\kardo-update-v2`) — کاملاً دست‌نخورده.
- اپلیکیشن اندروید (`apps/android` در دامنهٔ استودیو) — خارج از محدوده و دست‌نخورده.
- پایگاه دادهٔ عملیاتی (`warehouse_os` روی پورت `5432`) — کاملاً دست‌نخورده؛ تمامی آزمون‌های مهاجرت Prisma، تست‌های API و سناریوی زندهٔ Playwright E2E منحصراً روی پایگاه دادهٔ ایزولهٔ `warehouse_os_test` (در `127.0.0.1:5432`) اجرا شدند.
- هیچ دستور تولیدی واقعی، خروجی CNC فیزیکی، تغییر موجودی انبار یا ثبت سفارش عملیاتی انجام نشده است.

### دستاورد کلیدی معیار نهایی (بخش ۱۲)
در اجرای زندهٔ مرورگر واقعی (Headless Chromium + NestJS API + Next.js + PostgreSQL `warehouse_os_test` بدون خطای کنسول یا صفحه):
1. کاربر از صفحهٔ شروع ورود آزاد نمونهٔ **`KS11` (کافی‌بار کلاسیک)** را باز کرد.
2. طول کل را از `2000` به `2050mm` تغییر داد، نوع دیوارهٔ چپ را به `SINGLE_LAYER` تغییر داد و یک طبقهٔ جدید اضافه کرد.
3. در تب `قاب و بوم` روی شلف عملیات شیاردار فلوت (`FLUTED`) تعریف کرد و اثر آن را زنده در نمای ۳D WebGL، نقشهٔ ۲D و جدول BOM تولیدی (`۳۱` قلم قطعه و جزئیات برش) مشاهده نمود.
4. عنوان پروژه را ویرایش کرد، به صورت دستی ذخیره نمود، صفحه را بازخوانی (Reload) کرد و پروژه را با طول ذخیره‌شدهٔ **`2050mm`** بازیابی نمود.
5. از طرح ویرایش‌شدهٔ `KS11` یک الگوی شخصی مستقل (`USER_PERSONAL` با دستهٔ فنی `PARAMETRIC_ASSEMBLY` و کد `USR-PA-QUC1W-VKCN`) ذخیره کرد بدون آن‌که الگوهای پیش‌فرض کاردو (`KARDO_DEFAULT` `KS01`–`KS14`) تغییر کنند.
6. پروژه را به یک مشتری آزمایشی نسبت داد (**۰ سفارش ایجاد شد**) و سپس با تأیید کاربر و کلید یکتا به **دقیقاً ۱ سفارش یکتا** تبدیل کرد (ارسال تکراری دو درخواست هم‌زمان نیز همان سفارش یکتا را برگرداند).

---

## ۲. فهرست فایل‌های ایجادشده و تغییریافته (M1 تا M4)

### فاز M1 — موتور هندسه و برش (`@warehouse-os/wood-engine` در `packages/wood-engine`)
- `src/geometry/parametric/coordinates.ts`: دستگاه مختصات راست‌دست `RIGHT_HANDED_Y_UP_MM`، تبدیل مختصات محلی وجه به جهانی ۳D، توزیع مساوی با گردکردن بدون خطای تجمعی (`distributeEqualSpan`) و تفکیک ابعاد تمام‌شده/خام/برش.
- `src/geometry/parametric/schema.ts`: مدل نسخه‌دار `PARAMETRIC_ASSEMBLY_V1`، لایه‌های طراحی (`DesignLayer`)، اتصالات (`PartJointRelation` با `PART_A | PART_B | NEITHER`)، پیکربندی پشت‌کار (`BackPanelConfig`)، قیود (`ParametricConstraint`)، نگهداری و رفع تعارض تغییر دستی (`resolvePartOverrideConflict`)، تکثیر مجموعه با نگاشت مجدد شناسه‌ها (`duplicateParametricAssembly`) و تبدیل طرح دستی به پارامتریک.
- `src/geometry/parametric/material-standards.ts`: بانک متریال آزمایشی (`WoodMaterialProfile`)، نگاشت شناسه‌های قدیمی (`LEGACY_MATERIAL_MAP`)، تفکیک صریح متریال نامعتبر به `NEEDS_MAPPING` (بدون تبدیل بی‌صدا به MDF)، کنترل ضخامت مجاز (`validateMaterialThickness`)، وراثت تنظیمات پروژه (`projectSettingsV2Schema`, `resolveSettingWithInheritance`)، پیش‌نمایش اختلاف استاندارد (`previewStandardsDiff`)، کنترل ابعاد میز وکیوم/CNC (`checkVacuumAndCncBeds`) و فیلد اختیاری `supportedCncExportOps` روی استاندارد کارگاه.
- `src/geometry/parametric/solver.ts`: حل‌گر قطعی DAG (`solveParametricAssembly`)، حذف دوگانه‌شماری اتصالات معکوس، تشخیص چرخه و تعارض قفل (`CONSTRAINT_CYCLE`, `LOCK_CONFLICT`) با ذکر نام قطعات، تشخیص برخورد قطعات (`PART_COLLISION`) و مدیریت چرخهٔ کامل پشت‌کار (`NONE | INSET | OVERLAY | GROOVED`).
- `src/geometry/parametric-furniture.ts`: سازندهٔ ۱۲ جزئی کافی‌بار، دکور و جزیره (`buildParametricFurnitureAssembly`) شامل دیواره‌های تک‌لایه/حجمی/قوسی/آبشاری، تاج/پیشانی قوسی و پخ، پاخور، صفحهٔ رویی با پیش‌آمدگی ۴ سمت، تقسیم‌کننده‌ها و طبقات (از جمله شلف معلق)، درب و پنجرهٔ شیشه‌خور، کشوهای ۶ قطعه‌ای به‌همراه ریل، لاینر نوری ۶ ناحیه، جاگیلاسی ۳ حالته و تقسیم خودکار پشت‌کار بزرگ‌تر از `1830mm`.
- `src/geometry/surface/face-features.ts`: برش‌ها و سوراخ‌های وجه (`CIRCULAR_HOLE`, `RECT_CUTOUT`, `WINDOW_OPENING`, `CORNER_NOTCH_L`, `CORNER_CHAMFER`, `CORNER_FILLET`, `CUSTOM_POLYGON`)، تشخیص برخورد وجه روبرو و خودتقاطع چندضلعی، کنترل حداقل گوشت باقی‌مانده و ابزار، و کنترل قابلیت صادرکنندهٔ CNC (`checkCncExporterSupport` / `UNSUPPORTED_EXPORTER_OPERATION`).
- `src/manufacturing/sheet-packing.ts`: موتور چیدمان گیوتینی یکتا با محاسبهٔ دقیق میکرومتری (`marginMm: 0`، `kerfMm`، قفل رگه و چرخش).
- `src/templates/kardo-samples.ts`: ۱۴ نمونهٔ آمادهٔ `KS01`–`KS14` (`KARDO_BUILT_IN_SAMPLES`) و مولد پیش‌نمایش SVG واقعیِ هندسی (`generateSampleSvgPreview` با بیش از ۱ المان برداری دقیق برای هر ۱۴ کد).
- `src/studio-draft.ts`: اتصال سراسری موتورهای پارامتریک، ویژگی‌های وجه، کنترل میز وکیوم/CNC، متریال، `checkCncExporterSupport` در همهٔ انواع ردیف‌ها (`FLAT_PANEL`, `COLUMN`, `COMPOSITE_PROJECT`, `PARAMETRIC_ASSEMBLY`) و بهینه‌سازی کامپایل افزایشی (`compileStudioDraftIncremental`) با کش اعتبارسنجی ردیف‌به‌ردیف.
- `test/kardo-studio-t01-t20.test.mjs`، `test/e08-fuzz.test.mjs`، `test/r1-baseline.test.mjs`، `test/w2-domain04-fixes.test.mjs`، `test/gate2-m1-challenger.test.mjs`: پوشش کامل قراردادها، `T01`–`T18`، `T20`، `E08`، رگرسیون‌های `G-M1-01`..`G-M1-03` و آزمون‌های چالشگر (تراز پشت‌کار ۵ ضخامته نامتقارن و تقسیم پشت‌کار، `innerSpanMm` در دیوارهٔ قوسی/حجمی `KS12` و `checkCollisions` در `solver.ts` و `studio-draft.ts`).

### فاز M2 — بک‌اند و پایگاه داده (`apps/api`)
- `prisma/schema.prisma` و `prisma/migrations/20261215213000_kardo_studio_v2/migration.sql`: افزودن مدل‌های `WoodMaterialProfile` و `WorkshopEngineeringSettings` و ستون‌های الحاقی سازگار با عقب روی `WoodOrderDraft` (`isFreeEntry`, `customerId`, `revision`, `convertedOrderId`, `convertedAt`)، `StudioTemplate` (`templateType`, `displayCategory`, `folderName`, `tags`, `isExperimental`) و `ProductionOrder` (`sourceDraftId`).
- `docs/KARDO_STUDIO_V2_MIGRATION.md`: مستند کامل مهاجرت افزایشی و اسکریپت بازگشت (Rollback) آزمایش‌شده روی `warehouse_os_test`.
- `src/wood-industry/wood-industry.controller.ts`، `wood-industry.service.ts`، `dto/wood-industry.dto.ts`: اندپوینت‌های بانک متریال و تطبیق، تنظیمات مهندسی نسخه‌دار و کالیبراسیون دارای RBAC (`ADMIN`/`MANAGER`)، پیش‌نمایش اختلاف استانداردها، seed تکرارپذیر ۱۴ نمونه (`studio-templates/seed-kardo-samples`) با نرمال‌سازی payload و حذف PII، کامپایل سمت سرور (`studio-compile`)، نسبت دادن مشتری به پیش‌نویس آزاد (`assign-customer` با بازگرداندن `revision` جدید) و تبدیل اتمیک به سفارش یکتا (`convert-to-order` با قفل تراکنشی `FOR UPDATE`، کلید یکتای `idempotencyKey` و پشتیبانی `projectTitle` اختیاری).
- `src/wood-industry/kardo-studio-v2.spec.ts`: آزمون‌های E02 (هم‌زمانی، بازگشت تراکنش در خطای میانی، RBAC)، E07 (تطابق موتور سرور و وب)، E10 (تنظیمات و متریال) و round-trip نمونه‌های `KS01`–`KS14`.

### فاز M3 — رابط کاربری CAD استودیو و تست‌های وب (`apps/web`)
- `src/app/admin/wood-industry/studio-preview/page.tsx` و `src/lib/studio-free-entry-api.ts`: صفحهٔ شروع ورود آزاد (`پروژه جدید`، `ادامه طراحی`، `از روی الگو`، `نمونه‌ها`)، شناسه و حافظهٔ مستقل هر پروژه، جداسازی توالی ذخیره (`saveSeqRef`) هنگام تغییر پروژه، ذخیرهٔ خودکار و دستی بدون حلقهٔ کاذب `revision`، همگام‌سازی دو تب با `BroadcastChannel` و رفع تعارض `409`، نسبت‌دادن مشتری، تبدیل اتمیک به سفارش و تب چیدمان/برش.
- `src/lib/studio-templates-api.ts` و `src/components/wood/door-facade-studio/StudioTemplatePickerDialog.tsx`: کتابخانهٔ ۳ سطحی الگوها با دسته‌بندی فنی و نمایشی، پوشه، برچسب، فیلتر و جستجوی فارسی، پیش‌نمایش SVG واقعی، ذخیرهٔ `PARAMETRIC_ASSEMBLY`/`DOOR_STYLE`/`FACE_CANVAS`/`COLUMN_PRESET`/`CURVE_PRESET` و اعمال در هر دو ورودی ورود آزاد و ویزارد سفارش.
- `src/components/wood/door-facade-studio/DoorFacadeStudio.tsx` و `src/components/layout/admin-topbar.tsx`: پوستهٔ سه‌پنلی قابل تغییر اندازه با ویرایش inline عنوان پروژه (`Enter` ثبت / `Escape` لغو)، نوار مسیر والد و همسایه‌ها، رفع سرریز افقی در عرض `1024px` و شش نمای واکنش‌گرا.
- `src/components/wood/door-facade-studio/ProjectDefaultsBar.tsx`، `MaterialPicker.tsx` و `WorkshopSettingsDrawer.tsx`: انتخاب‌گر جستجوپذیر متریال بدون تبدیل بی‌صدا به MDF، نشان وضعیت کالیبراسیون، ارث‌بری ورق و ابزار CNC در تنظیمات پروژه و ویرایش حدود میز وکیوم با ایجاد نسخهٔ جدید استاندارد.
- `src/components/wood/door-facade-studio/DesignLayersPanel.tsx` و `studio-store.ts`: لایه‌های سازه، نما، داخل، زیرسازی، اکسسوری و لایهٔ سفارشی، مخفی‌سازی صرفاً در صحنهٔ ۲D/۳D بدون تغییر BOM/قیمت، مسدودسازی کامل ویرایش قطعات قفل‌شده در جدول/پنل/درگ و عملیات `deleteRows`، `selectiveCopyRow` و قفل لت‌ها، انتقال قطعه بین لایه‌ها و پاک‌سازی لایهٔ غیرخالی.
- `src/components/wood/door-facade-studio/InspectorJointsTab.tsx`: نمایش اتصالات و طرح مقطع SVG زنده به همراه فرمول فارسی، ویرایش نوع اتصال، قطعهٔ کسرشونده (`PART_A | PART_B | NEITHER`)، لقی/زاویه/شیار، فرم افزودن اتصال جدید، وضعیت‌های پشت‌کار و بازیابی آخرین وضعیت معتبر.
- `src/components/wood/door-facade-studio/InspectorParametricAssemblyTab.tsx`: کنترل زندهٔ هر ۱۲ مؤلفهٔ کافی‌بار، دکور و جزیره (ابعاد کلی، دیواره‌های تک‌لایه/حجمی/قوسی/آبشاری، پیشانی قوسی/پخ/سفارشی، پشت‌کار و دید بیرونی، ناحیه‌های کاربری و درب/کشو، طبقات و تقسیم مساوی، تقسیم‌کننده‌ها، جاگیلاسی و لاینر، دکمهٔ ذخیره به‌عنوان الگو و رفع تعارض تغییر دستی).
- `src/components/wood/door-facade-studio/InspectorFaceCanvasTab.tsx`، `Stage2DBlueprintSvg.tsx`، `Stage2DSurfaceObjectsOverlay.tsx` و `three-scene-builder.ts`: ویرایشگر ۵ لایه (شامل مختصات رئوس چندضلعی سفارشی، مرجع لبه، روی/پشت کار، عمق کور/عبوری و لقی شیشه)، رندر سوراخ‌ها در ۲D و ۳D با `ExtrudeGeometry` و `Shape.holes`، و فارسی‌سازی کامل پیام‌های سطح.
- `src/components/wood/door-facade-studio/dfm-messages-fa.ts`، `StudioCommandGrid.tsx` و `StudioInspector.tsx`: فارسی‌سازی کامل هر `92/92` کد DFM موتور، حذف کدهای خام از رابط کاربری عادی، memoization ردیف‌های جدول (`CommandGridRow`) و بهینه‌سازی `commitDraft` برای عبور از بودجهٔ عملکرد ۱۰۰ قطعه (`E09`).
- `src/components/wood/door-facade-studio/__tests__/m3-studio-capabilities.test.tsx` و `m4-e2e-and-benchmark.test.tsx`: آزمون‌های `T16`, `T17`, `T19`, `E01` (همهٔ ۱۴ نمونه), `E03`, `E04`, `E09` و قابلیت‌های UI.

### فاز M4 — آزمون سرتاسری مرورگر، تصاویر و مستند تحویل
- `apps/web/e2e/kardo-studio-v2.e2e.mjs`: سناریوی کامل Playwright روی `warehouse_os_test` شامل ورود، seed تکرارپذیر، بارگذاری از دیالوگ الگو در ورود آزاد و ویزارد سفارش، سفر کامل `KS11`، بررسی واکنش‌گرایی ۶ نما، کنترل‌های WCAG 2.2 AA و ثبت ۹ اسکرین‌شات بخش ۱۲.
- `docs/screenshots/after/01..09.png`: ۹ تصویر واقعی تأییدشده از اجرای مرورگر.
- `docs/KARDO_STUDIO_V2_DELIVERY.md`: همین سند تحویل.

### بررسی سازگاری دسکتاپ و پورتال
- `apps/desktop/src-tauri` (`Cargo.toml` / `lib.rs` / `project.rs`): مسیر `/admin/wood-industry` و دستورات خواندن/نوشتن پیش‌نویس JSON استودیو با `cargo check` بدون خطا (exit 0) تأیید شد.
- `apps/web/src/app/portal/**`: بدون تغییر ساختاری ناسازگار و سازگار در بررسی TypeScript وب.

---

## ۳. جدول تطبیق سه برگ یادداشت کاربر (`R10`)

### برگ ۱ — معماری پایه، متریال، چرخهٔ پروژه، اتصالات و لایه‌ها

| ردیف | نیازمندی برگ ۱ | مسیر دسترسی کاربر در کاردو UI | فایل‌های پیاده‌سازی | شناسهٔ تست / مدرک |
|---|---|---|---|---|
| ۱.۱ | مدل نسخه‌دار پروژه ← مجموعه ← قطعه ← وجه ← عملیات + حفظ `COMPOSITE_PROJECT` قدیمی | استودیو طراحی (`/admin/wood-industry/studio-preview`) و ویزارد سفارش گام ۲ | `packages/wood-engine/src/geometry/parametric/schema.ts`, `studio-draft.ts` | `T01`, `T20`, `R1 Baseline S1-S8` |
| ۱.۲ | شناسهٔ پایدار اجزا، حفظ تغییر دستی در تغییر اندازه، رفع تعارض و تکثیر با نگاشت شناسه | بازرس سمت چپ → تب «سازنده زنده» و ردیف‌های جدول پایین → دکمهٔ کپی ردیف | `packages/wood-engine/src/geometry/parametric-furniture.ts`, `schema.ts`, `InspectorParametricAssemblyTab.tsx` | `T20`, `E04` |
| ۱.۳ | واحد میلی‌متر و دستگاه مختصات ۳D (`RIGHT_HANDED_Y_UP_MM`) و تفکیک ابعاد تمام‌شده/خام/برش | نوار پیش‌فرض پروژه (`mm/cm`)، نمای ۳D و تب `BOM تولیدی` | `packages/wood-engine/src/geometry/parametric/coordinates.ts`, `three-scene-builder.ts` | `T01`, `T11`, `T18` |
| ۱.۴ | موتور واحد محاسبات، جلوگیری از کسر مضاعف ضخامت/لقی و حذف والد مونتاژی از برش ورق | تب `BOM تولیدی` در جدول پایین و صفحهٔ «چیدمان و برش» | `packages/wood-engine/src/studio-draft.ts`, `studio-wizard-adapter.ts`, `StudioBomTableTab.tsx` | `T01`, `T04`, `E07` |
| ۱.۵ | بانک متریال آزمایشی، انتخاب‌گر جستجوپذیر، ممنوعیت تبدیل بی‌صدا به MDF و کنترل ضخامت | نوار پیش‌فرض پروژه / پنل دیواره چپ و راست (`MaterialPicker`) | `material-standards.ts`, `MaterialPicker.tsx`, `wood-industry.service.ts` | `E10`, `R2 & R3 Engine Guards`, `m3-studio-capabilities.test.tsx` |
| ۱.۶ | تنظیمات نسخه‌دار کارگاه، RBAC کالیبراسیون، وراثت تنظیمات پروژه و پیش‌نمایش اختلاف | دکمهٔ «تنظیمات مهندسی» در نوار بالای استودیو (`WorkshopSettingsDrawer`) | `WorkshopSettingsDrawer.tsx`, `wood-industry.controller.ts`, `material-standards.ts` | `E10`, `kardo-studio-v2.spec.ts` |
| ۱.۷ | صفحهٔ شروع ورود آزاد (`پروژه جدید`, `ادامه طراحی`, `از روی الگو`, `نمونه‌ها`) و ویرایش عنوان | `/admin/wood-industry/studio-preview` → صفحهٔ شروع و هدر استودیو | `studio-preview/page.tsx`, `DoorFacadeStudio.tsx`, `studio-free-entry-api.ts` | `E01`, `E03`, `kardo-studio-v2.e2e.mjs` |
| ۱.۸ | ذخیرهٔ خودکار/دستی، تشخیص تعارض دو تب (`BroadcastChannel`), نسبت دادن مشتری و تبدیل یکتا به سفارش | دکمه‌های «ذخیره»، «نسبت دادن به مشتری» و «تبدیل به سفارش» در نوار بالای استودیو | `studio-preview/page.tsx`, `wood-industry.service.ts` (`assignCustomerToOrderDraft`, `convertOrderDraftToOrder`) | `E02`, `E03`, `kardo-studio-v2.e2e.mjs` |
| ۱.۹ | اتصالات بین دو قطعه (۸ نوع)، طرح مقطع زنده SVG، فرمول فارسی، حالت‌های پشت‌کار و تشخیص چرخه/برخورد | بازرس سمت چپ → تب «اتصالات» (`InspectorJointsTab`) | `solver.ts`, `InspectorJointsTab.tsx` | `T04`, `T07`, `E04`, `08-joints-panel.png` |
| ۱.۱۰ | لایه‌های طراحی (سازه، نما، داخل، زیرسازی، اکسسوری، سفارشی)، مخفی‌سازی صحنه‌محور و قفل ویرایش | جدول پایین → تب «لایه‌ها» (`DesignLayersPanel`) | `DesignLayersPanel.tsx`, `studio-store.ts`, `Stage2DBlueprintSvg.tsx`, `Stage2DSurfaceObjectsOverlay.tsx` | `E04`, `R2 & R3 Engine Guards`, `06-ks07-utility-cutouts-and-layers.png` |

### برگ ۲ — استانداردهای UX/UI، جدول ورود سریع، امکانات وجه و برش‌ها

| ردیف | نیازمندی برگ ۲ | مسیر دسترسی کاربر در کاردو UI | فایل‌های پیاده‌سازی | شناسهٔ تست / مدرک |
|---|---|---|---|---|
| ۲.۱ | حفظ هویت CAD کاردو، چیدمان سه‌پنلی قابل تغییر اندازه، تمام‌صفحه و خروج با `Escape` | محیط طراحی استودیو (ورود آزاد و ویزارد گام ۲) | `DoorFacadeStudio.tsx`, `StudioToolDockRight.tsx`, `cad-theme.ts` | `studio-grid-and-shell.test.tsx`, `02-ks11-classic-coffee-bar-studio.png` |
| ۲.۲ | مسیر بازگشت به والد و همسایه‌ها، همگام‌سازی انتخاب در ۲D/۳D/جدول/درخت | نوار breadcrumb زیر نوار پیش‌فرض پروژه و کلیک روی اجزا در ۲D/۳D/BOM | `DoorFacadeStudio.tsx`, `StudioStage2D.tsx`, `StudioViewer3D.tsx`, `StudioCommandGrid.tsx` | `02-ks11`, `03-ks12`, `04-ks13` |
| ۲.۳ | رابط فارسی و RTL، جداسازی جهت عبارات ابعادی (`dir="ltr"`)، حذف کدهای خام از خطاهای DFM | سراسر استودیو، نشانگر وضعیت DFM در جدول و تب «DFM و نسخه‌ها» | `dfm-messages-fa.ts`, `StudioCommandGrid.tsx`, `StudioInspector.tsx`, `InspectorFaceCanvasTab.tsx` | `09-dimensional-error-dfm.png`, `kardo-studio-v2.e2e.mjs` |
| ۲.۴ | جدول ورود سریع (حالت صریح `تخت` vs `حجمی L×D×H`)، فرمت قدیمی، رد صفر/منفی/مبهم و نشان فرمول وابسته | جدول پایین → تب «درخت طراحی لت‌ها» + انتخاب‌گر `تخت / حجمی` | `StudioCommandGrid.tsx`, `shorthand-parser.ts`, `StudioBottomBar.tsx` | `T19`, `07-command-grid-table.png` |
| ۲.۵ | استانداردهای WCAG 2.2 AA (کنتراست ≥ ۴٫۵:۱، نام دسترس‌پذیر دکمه‌ها، فوکوس صفحه‌کلید) و ۶ نمای واکنش‌گرا | تمامی صفحات استودیو و نوار بالای مدیریت | `DoorFacadeStudio.tsx`, `admin-topbar.tsx`, `studio-preview/page.tsx` | `kardo-studio-v2.e2e.mjs` (`78/78` دکمه، کنتراست `13.58:1`، ۶ نما با `docOverflow=0`) |
| ۲.۶ | ۴ لایهٔ سطح (کاتالوگ، عملیات CNC، لاینر/نوار استیل، اکسسوری مستقل) + لاینر روکار/توکار و شیار فلوت | بازرس سمت چپ → تب «قاب و بوم» (`InspectorFaceCanvasTab`) | `face-canvas.ts`, `machining-operations.ts`, `surface-elements.ts`, `InspectorFaceCanvasTab.tsx` | `T09`, `T10`, `T15`, `06-ks07-utility-cutouts-and-layers.png` |
| ۲.۷ | جاگیلاسی با عرض/عمق/ارتفاع/ریل/گام/شیار و ۳ حالت (یراق خریدنی، قطعه مستقل، ماشین‌کاری) | تب «قاب و بوم» (لایه ۴) و تب «سازنده زنده» بخش جاگیلاسی | `parametric-furniture.ts`, `InspectorFaceCanvasTab.tsx`, `InspectorParametricAssemblyTab.tsx` | `T15`, `KS11`, `KS14` |
| ۲.۸ | لایه ۵ وجه: سوراخ گرد، برش مستطیلی، پنجره شیشه‌خور، برش L، پخ، فیلت، چندضلعی و نمایش ۲D/۳D (`ExtrudeGeometry`) | بازرس سمت چپ → تب «قاب و بوم» → بخش «لایه ۵: برش‌ها، سوراخ‌ها و گوشه‌پخ» | `face-features.ts`, `InspectorFaceCanvasTab.tsx`, `Stage2DBlueprintSvg.tsx`, `three-scene-builder.ts` | `T09`, `T11`, `T12`, `E06`, `09-dimensional-error-dfm.png` |

### برگ ۳ — سازندهٔ ۱۲ جزئی، کتابخانه و ۱۴ نمونه (`KS01`–`KS14`)، برش ورق، میز وکیوم و عملکرد ۱۰۰ قطعه

| ردیف | نیازمندی برگ ۳ | مسیر دسترسی کاربر در کاردو UI | فایل‌های پیاده‌سازی | شناسهٔ تست / مدرک |
|---|---|---|---|---|
| ۳.۱ | سازندهٔ زندهٔ ۱۲ جزئی کافی‌بار، دکور و جزیره + پیش‌آمدگی‌های مستقل و دیواره‌های آبشاری/قوسی/حجمی | بازرس سمت چپ → تب «سازنده زنده» (`InspectorParametricAssemblyTab`) | `parametric-furniture.ts`, `InspectorParametricAssemblyTab.tsx` | `T13`, `T14`, `T20`, `02-ks11`, `03-ks12`, `04-ks13` |
| ۳.۲ | محور افقی ستون/تیر (`KS09`) با حفظ طول برش، قیدهای محلی و چرخش بردار رگه/وجه | تب «سازنده زنده» (هنگام انتخاب `COLUMN`) یا تب «ستون / قوس» | `column-solver.ts`, `assembly-placement-3d.ts`, `InspectorParametricAssemblyTab.tsx` | `T18` |
| ۳.۳ | کتابخانهٔ `StudioTemplate` با ۶+ دسته، جستجو، پوشه، برچسب، تصویر SVG واقعی و تفکیک `KARDO_DEFAULT` / `USER_PERSONAL` | صفحهٔ شروع («از روی الگو») و دکمهٔ کتابخانهٔ الگوها در نوار ابزار راست | `studio-templates-api.ts`, `StudioTemplatePickerDialog.tsx`, `wood-industry.service.ts` | `E01`, `G-M1-02`, `kardo-studio-v2.spec.ts` |
| ۳.۴ | ۱۴ نمونهٔ استاندارد `KS01`–`KS14` قابل درج و ویرایش در هر دو ورودی (ورود آزاد و ویزارد ثبت سفارش) | ۱) شروع آزاد ← «نمونه‌ها» ۲) آیکون کتابخانه الگوها در ورود آزاد و گام ۲ ویزارد | `kardo-samples.ts`, `wood-industry.service.ts`, `studio-preview/page.tsx`, `StudioToolDockRight.tsx` | `KS01-KS14`, `E01`, `01-studio-start-screen.png`, `05-order-wizard-with-studio.png` |
| ۳.۵ | موتور چیدمان ورق با `margin=0`, `kerf`, عدم چرخش اجباری و کنترل ابعاد میز وکیوم/CNC | تب بالای صفحه ← «چیدمان و برش» (`NestingPanel`) و نشانگر DFM | `sheet-packing.ts`, `material-standards.ts`, `nesting-engine.ts` | `T16`, `T17` |
| ۳.۶ | بودجهٔ عملکرد ۱۰۰ قطعه، عدم رشد بی‌مهار منابع ۳D و ایزوله‌سازی خطای ذخیره/بازگشت | محیط استودیو در پروژه‌های بزرگ و جابه‌جایی پروژه‌ها | `studio-draft.ts`, `studio-store.ts`, `StudioCommandGrid.tsx`, `StudioViewer3D.tsx` | `E03`, `E09` (`singleEditIncremental = 42.8ms`) |

---

## ۴. مسیر دسترسی و مشخصات هر ۱۴ نمونهٔ کاردو (`KS01`–`KS14`)

تمامی ۱۴ نمونه از **هر دو مسیر رابط کاربری** در دسترس‌اند (و همگی با نشان `آزمایشی` در کتابخانه ذخیره و بدون تغییرپذیری `KARDO_DEFAULT` ارائه می‌شوند):
- **مسیر اول (صفحهٔ شروع ورود آزاد):** منوی کناری ← «استودیو طراحی (ورود مستقیم)» (`/admin/wood-industry/studio-preview`) ← کارت «نمونه‌ها (KS01–KS14)» ← انتخاب هر کارت `KS01` تا `KS14`.
- **مسیر دوم (دیالوگ الگوها در ورود آزاد و ویزارد ثبت سفارش):**
  - در ورود آزاد: دکمهٔ «از روی الگو» در صفحهٔ شروع یا آیکون بوکمارک (`کتابخانه الگوها`) در نوار ابزار راست استودیو.
  - در ویزارد سفارش: «کارگاه چوب و پروژه‌ها» ← دکمهٔ «ثبت سفارش جدید» (`/admin/wood-industry?newOrder=1`) ← گام ۱ (انتخاب نوع مراجعه و مشتری و عنوان) ← دکمهٔ «ادامه» ← گام ۲ تب «استودیو درب و نما» ← آیکون `کتابخانه الگوها` در نوار ابزار راست.

| کد | نام در کتابخانه | دستهٔ فنی (`templateType`) | دستهٔ نمایشی / پوشه | ابعاد و مشخصات کلیدی (mm) |
|---|---|---|---|---|
| `KS01` | درب سادهٔ مات | `DOOR_STYLE` | درب و نمای تخت / درب و نما | `498×718×18`، رگهٔ عمودی، پوشش مات آزمایشی |
| `KS02` | درب قاب‌دار شیکر | `DOOR_STYLE` | درب و نمای تخت / درب و نما | `596×716×18`، ۴ حاشیهٔ `70`، بوم میانی `456×576`، مدل قاب قابل تغییر |
| `KS03` | درب ویترینی شیشه‌خور | `DOOR_STYLE` | درب و نمای تخت / درب و نما | `496×896×18`، قاب `60`، بازشوی `376×776`، شیشهٔ مجزای `372×772` با لقی `2` |
| `KS04` | نمای فلوت عمودی | `FACE_CANVAS` | درب و نمای تخت / درب و نما | `600×900×18`، `28` شیار عرض `6`، گام `20`، اولین مرکز `30`، حاشیه بالا/پایین `40` |
| `KS05` | پنل نامتقارن | `FACE_CANVAS` | پنل نامتقارن / پنل نامتقارن | `900×720×18`، بوم چپ `300`، جداکننده `20`، بوم راست `580`، لاینر عمودی در `600` |
| `KS06` | نمای فیلت‌دار | `FACE_CANVAS` | لبه فیلت‌دار / لبه فیلت‌دار | `800×400×18`، دو گوشهٔ بالا `R40`، دو گوشهٔ پایین قائم |
| `KS07` | پنل پشت تأسیسات | `FACE_CANVAS` | پنل تأسیسات / پنل تأسیسات | `1200×600×18`، سوراخ عبوری قطر `60` در `(150,120)` و بازشوی `140×80` در `(750,120)` |
| `KS08` | ستون عمودی چهاروجه | `COLUMN_PRESET` | ستون عمودی / ستون عمودی | مقطع خارجی `300×300`، ارتفاع `2400`، ورق `18`، فارسی قائم، ۲ قید در `600` و `1800`، یک وجه شیاردار |
| `KS09` | تیرک افقی دکور | `COLUMN_PRESET` | ستون افقی / ستون افقی | مقطع `250×200`، طول محوری `1800`، ۴ وجه، ۲ قید در `300` و `1500`، وجه زیرین قابل انتخاب |
| `KS10` | بدنهٔ مرجع کتابخانه | `PARAMETRIC_ASSEMBLY` | دکور و کتابخانه / کتابخانه و بدنه | `1200×450×900`، ورق `18`، سقف و کف بین دیواره‌ها، ۲ طبقه عمق `420`، بدون پشت و درب (`T01`) |
| `KS11` | کافی‌بار کلاسیک | `PARAMETRIC_ASSEMBLY` | کافی‌بار / کافی‌بار | `2000×600×2400`، پشتی دکوراتیو، ۳ شلف (`18/25/36`)، ۲ کشو، درب شیشه‌خور، جاگیلاسی، لاینر زیر شلف |
| `KS12` | کافی‌بار قوسی نامتقارن | `PARAMETRIC_ASSEMBLY` | کافی‌بار / کافی‌بار | `2200×600×2400`، دیوارهٔ چپ قوسی `R200`، راست حجمی `250`، پیشانی قوسی دهانه `1400` و خیز `250` |
| `KS13` | جزیرهٔ آشپزخانه | `PARAMETRIC_ASSEMBLY` | جزیره آشپزخانه / جزیره آشپزخانه | صفحه `2200×900×36`، ارتفاع نهایی `900`، پاخور `100`، پیش‌آمدگی ۵۰/۵۰/۳۰/۲۷۰، کمد و ۳ کشو |
| `KS14` | دکور باز با شلف و جاگیلاسی | `PARAMETRIC_ASSEMBLY` | دکور / دکور | `1400×400×2100`، بدون پشت، جداکنندهٔ میانی، شلف‌ها در `900` و `1400`، جاگیلاسی ۳۶۰×۲۴۰×۳۲ و لاینر روکار |

---

## ۵. خروجی واقعی لیست قطعات (BOM / Cutlist) از اجرای موتور و E2E

### الف) خروجی `KS10` (بدنهٔ مرجع کتابخانه — فراخوانی زندهٔ `POST /wood-industry/studio-compile`)
تعداد کل اقلام BOM: **`7` ردیف** (`1` والد مونتاژی غیرورق + `6` قطعهٔ ورقی قابل چیدمان)، مساحت خام یک‌روی کل: **`2.83536 m²`** (`T01`):

| کد قطعه (`partKey`) | نام قطعه | نوع (`partKind`) | چیدمان ورق | ابعاد تمام‌شده (`mm`) | ابعاد برش (`mm`) | تعداد | مسیر ایستگاه‌ها |
|---|---|---|---|---|---|---|---|
| `parametric-assembly` | بدنهٔ مرجع کتابخانه | `SUB_ASSEMBLY` | خیر (`false`) | `1200 × 900` | `1200 × 900` | `1` | `ASSM → QC_PACK` |
| `side-left` | دیواره چپ | `COMPONENT` | بله (`true`) | `900 × 450` | `900 × 450` | `1` | `SAW → ASSM → QC_PACK` |
| `side-right` | دیواره راست | `COMPONENT` | بله (`true`) | `900 × 450` | `900 × 450` | `1` | `SAW → ASSM → QC_PACK` |
| `top-panel` | سقف بدنه | `COMPONENT` | بله (`true`) | `1164 × 450` | `1164 × 450` | `1` | `SAW → ASSM → QC_PACK` |
| `bottom-panel` | کف بدنه | `COMPONENT` | بله (`true`) | `1164 × 450` | `1164 × 450` | `1` | `SAW → ASSM → QC_PACK` |
| `shelf-1` | طبقه 1 | `COMPONENT` | بله (`true`) | `1164 × 420` | `1164 × 420` | `1` | `SAW → ASSM → QC_PACK` |
| `shelf-2` | طبقه 2 | `COMPONENT` | بله (`true`) | `1164 × 420` | `1164 × 420` | `1` | `SAW → ASSM → QC_PACK` |

### ب) خروجی `KS11` ویرایش‌شده در سفر کاربر E2E (طول `2050mm` + دیواره چپ `SINGLE_LAYER` + طبقه ۴ + فلوت روی طبقه ۱)
تعداد کل اقلام کامپایل‌شده در جدول BOM زنده: **`31` ردیف** (گزیدهٔ اقلام اصلی و تفکیک شیشه/یراق/مصرفی):

| کد قطعه (`partKey`) | شرح در BOM استودیو | ابعاد تمام‌شده (`mm`) | ابعاد برش (`mm`) | تعداد | مسیر ایستگاه‌ها |
|---|---|---|---|---|---|
| `parametric-assembly` | کافی‌بار کلاسیک (والد مونتاژی) | `2050 × 2300` | `2050 × 2300` | `1` | `ASSM → QC_PACK` |
| `plinth` | پاخور | `2050 × 100` | `2050 × 100` | `1` | `SAW → CNC → ASSM → QC_PACK` |
| `side-left` / `side-right` | دیواره چپ / دیواره راست | `2300 × 600` | `2300 × 600` | `2 × 1` | `SAW → ASSM → QC_PACK` |
| `top-panel` / `bottom-panel` | سقف بدنه / کف بدنه | `2014 × 600` | `2014 × 600` | `2 × 1` | `SAW → ASSM → QC_PACK` |
| `divider-center-div` | جداکننده ۱ | `1432 × 600` | `1432 × 600` | `1` | `SAW → ASSM → QC_PACK` |
| `zone-z-left-door-1` / `-2` | درب شیشه‌خور ۱-۱ / ۱-۲ | `501×828` و `500×828` | `501×828` و `500×828` | `2 × 1` | `SAW → CNC → ASSM → QC_PACK` |
| `glass-part-...-1` / `-2` | شیشه بازشوی ویترینی (جدا از MDF) | `364 × 704` | `364 × 704` | `2 × 1` | `GLASS → QC_PACK` |
| `zone-z-right-drawer-1/2-*` | پیشانی (`1003×412/411`)، بدنه‌ها، پشتی، کف کشو ۱ و ۲ | متناسب با کشو (`6` قطعه/کشو) | متناسب | `2 × 5` | `SAW → ASSM → QC_PACK` |
| `zone-z-right-drawer-1/2-slides` | ریل کشو ۱ و ۲ (یراق) | `26 × 550` | `26 × 550` | `2 × 1` | `ASSM → QC_PACK` |
| `shelf-sh-1` | طبقه ۱ (دارای عملیات `FLUTED`) | `1007 × 580` | `1007 × 580` | `1` | `SAW → CNC → ASSM → QC_PACK` |
| `shelf-sh-2` / `shelf-sh-3` | طبقه ۲ / طبقه ۳ | `1007 × 580` | `1007 × 580` | `2 × 1` | `SAW → ASSM → QC_PACK` |
| `shelf-sh-mxpqui75` | طبقه ۴ اضافه‌شده توسط کاربر | `2014 × 600` | `2014 × 600` | `1` | `SAW → ASSM → QC_PACK` |
| `consumable-...-liner-under-sh-1` | لاینر نوری توکار (`CONSUMABLE`) | `14 × 1007` | `14 × 1007` | `1` | `ASSM → QC_PACK` |
| `stemware-rack-1` | جاگیلاسی ۱ (`HARDWARE_ACCESSORY`) | `360 × 240` | `360 × 240` | `1` | `ASSM → QC_PACK` |
| `back-panel-lower` / `upper` | پشتی پایین / پشتی بالا (تقسیم >1830mm) | `2014×850` و `2014×1414` | `2014×850` و `2014×1414` | `2 × 1` | `SAW → ASSM → QC_PACK` |

---

## ۶. ماتریس نتایج آزمون‌ها (`T01`–`T20` و `E01`–`E10`) و مقایسهٔ قبل و بعد

### الف) خلاصهٔ مقایسهٔ قبل و بعد آزمون‌ها، نوع‌سنجی و بنچمارک

| بررسی | فرمان | وضعیت **قبل از تکمیل (Baseline)** | وضعیت **پس از تکمیل (نهایی)** |
|---|---|---|---|
| ساخت موتور چوب و برنامه‌ها | `npm run build:wood-engine`, `build:api`, `build:web` | FAIL / ناقص پیش از تکمیل | **PASS** (هر سه بیلد موفق با exit 0؛ خروجی وب `85/85` صفحه استاتیک + standalone) |
| تست واحد موتور (`T01`–`T18`, `T20`, `E08`) | `npm run test:wood-engine` | PASS (`157 / 157`) | **PASS (`164 / 164` در `3.01s`)** (+`test/gate2-m1-challenger.test.mjs` شامل تراز پشت‌کار ۵ ضخامته نامتقارن، `innerSpanMm` در `KS12` و `checkCollisions`) |
| نوع‌سنجی سرتاسری (`typecheck`) | `npm run typecheck` (`wood-engine`, `api`, `web`) | FAIL (`3` خطا در `m4-e2e-and-benchmark.test.tsx`) | **PASS (exit 0 در همهٔ فضاهای کاری — از جمله `typecheck:web` با ۰ خطا)** |
| تست API کارگاه چوب (`warehouse_os_test`) | `npm run test:api -- --testPathPatterns="wood-industry" --runInBand` | PASS (`40/40` فایل، `414/414` تست) | **PASS (`40/40` فایل، `422/422` تست)** |
| تست‌های وب استودیو و کارگاه چوب | `npm run test:web -- --maxWorkers=2 src/components/wood/door-facade-studio src/app/admin/wood-industry src/lib/studio-templates-api.test.ts` | FAIL (`23/27` فایل؛ `4` فایل با خطای timeout و `E09`) | **PASS (`27/27` فایل، `187/187` تست در `77.00s`)** (شامل ترجمهٔ `92/92` کد DFM در `dfm-messages-fa.ts`، قفل `deleteRows`/`selectiveCopyRow`/لت‌ها و جداسازی `saveSeqRef` در تغییر پروژه) |
| تست‌های موتور طراح (`test:designer`) | `npm run test:designer` | PASS | **PASS (`302 / 302` در `12.37s`)** |
| بنچمارک ۱۰۰ قطعه (`E09`) | `m4-e2e-and-benchmark.test.tsx` | FAIL (`1604.4ms` با `--maxWorkers=1` و `1210.8ms` با `--maxWorkers=2` > `1000ms`) | **PASS (`singleEditIncremental = 42.8ms`، `initialCompile = 121.9ms`، `3dBuild = 22.0ms`، `recomputed=1, reused=99`؛ >۲۳ برابر زیر بودجهٔ `1000ms`)** |
| سازگاری دسکتاپ Tauri | `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml` | PASS (exit 0) | **PASS** (exit 0 در `13.12s`، بدون تغییر ناسازگار) |
| تست زندهٔ Playwright E2E (`warehouse_os_test`) | `node apps/web/e2e/kardo-studio-v2.e2e.mjs` | FAIL (timeout ورود + مسیر ناموجود `/orders/new` + ۴ اسکرین‌شات غایب) | **PASS (exit 0، `3m50s`، `consoleErrors=0`، `pageErrors=0`، ۶ نما `docOverflow=0`، ۹/۹ تصویر)** |

### ب) وضعیت تک‌تک تست‌های `T01`–`T20` و `E01`–`E10`

- `T01` تا `T18` و `T20`: همه در `packages/wood-engine/test/kardo-studio-t01-t20.test.mjs` با دقت ≤ `0.01mm` و داده‌های مستقل **PASS**.
- `T19`: در `apps/web/src/components/wood/door-facade-studio/__tests__/m3-studio-capabilities.test.tsx` (حالت `FLAT` در برابر `VOLUME`، رد صفر/منفی/`NaN`/`Infinity` و هشدار ابهام) **PASS**.
- `E01`: درج پارامتریک هر ۱۴ کد `KS01`–`KS14` در `m4-e2e-and-benchmark.test.tsx` + بارگذاری از `StudioTemplatePickerDialog` در ورود آزاد (`KS10`) و ویزارد ثبت سفارش (`KS02`) در `kardo-studio-v2.e2e.mjs` بدون خطای کنسول و بدون تغییر الگوی مرجع **PASS**.
- `E02`: در `apps/api/src/wood-industry/kardo-studio-v2.spec.ts` (۳ تست: نسبت دادن مشتری، تبدیل هم‌زمان، بازگشت خطای میانی، RBAC) + مسیر زنده در `kardo-studio-v2.e2e.mjs` (`orderDeltaAfterAssign=0`, `orderDeltaAfterConvert=1`) **PASS**.
- `E03`: در `m4-e2e-and-benchmark.test.tsx` (خطای شبکه بدون نمایش دروغین «ذخیره شد» + جداسازی تاریخچهٔ `undoStack` هنگام تغییر پروژه) + ذخیره/بازیابی پس از reload در `kardo-studio-v2.e2e.mjs` **PASS**.
- `E04`: در `kardo-studio-t01-t20.test.mjs` + `m4-e2e-and-benchmark.test.tsx` (مخفی‌سازی لایه فقط در صحنه بدون تغییر BOM/چیدمان، مسدودسازی ویرایش قطعهٔ قفل‌شده، تکثیر با بازنگاشت شناسه‌ها، تشخیص چرخهٔ نام‌دار قید و بازیابی) **PASS**.
- `E05`: در `packages/wood-engine/test/r1-baseline.test.mjs` (حفظ `FROM/TO/NEITHER` در `COMPOSITE_STRIPS` و `PREV/CURR/NEITHER` در `STAVE_CHAIN` و حفظ خروجی خط مبنای S1–S8) **PASS**.
- `E06`: در `kardo-studio-t01-t20.test.mjs` (چندضلعی خودمتقاطع، عمق کور بیش از ضخامت، برخورد وجه روبرو، `checkCncExporterSupport` / `UNSUPPORTED_EXPORTER_OPERATION`) **PASS**.
- `E07`: در `apps/api/src/wood-industry/kardo-studio-v2.spec.ts` (تطابق ۱۰۰٪ `studio-compile` سرور با موتور وب و شبیه نبودن خطا) **PASS**.
- `E08`: در `packages/wood-engine/test/e08-fuzz.test.mjs` (بذر `20261215` برای `120` ترکیب معتبر + ۳ ترکیب نامعتبر + بازگشت دقیق ابعاد) **PASS**.
- `E09`: در `m4-e2e-and-benchmark.test.tsx` (`initialCompile=121.9ms`, `3dBuild=22.0ms`, `singleEditIncremental=42.8ms`, `recomputed=1`, `reused=99`, حفظ فوکوس و پاک‌سازی منابع Three.js) **PASS**.
- `E10`: در `kardo-studio-v2.spec.ts` + `material-standards.ts` (۵ ضخامت، وراثت تنظیمات، مادهٔ حذف‌شده، نسخه‌گذاری استاندارد و عدم بازتفسیر پروژهٔ ذخیره‌شده) **PASS**.

### ج) خروجی کنترل واکنش‌گرایی و دسترس‌پذیری WCAG 2.2 AA در Playwright E2E
- `1280×720`: `docOverflow = 0px` (`studioWidth = 936px`، دکمه‌های ضروری دیده می‌شوند)
- `1366×768`: `docOverflow = 0px` (`studioWidth = 1022px`)
- `1920×1080`: `docOverflow = 0px` (`studioWidth = 1576px`)
- `1024×768`: `docOverflow = 0px` (`studioWidth = 680px`)
- `768×1024` (تبلت): `docOverflow = 0px` (`studioWidth = 720px`)
- `1280×720 @ zoom 200%`: `docOverflow = 0px` (`studioWidth = 592px`)
- **WCAG 2.2 AA:** تمامی `78` دکمهٔ داخل `door-facade-studio` دارای نام دسترس‌پذیر معتبر (`missingAccessibleNameCount = 0`)، نسبت کنتراست تیتر هدر `13.58:1` (بسیار بالاتر از حداقل `4.5:1`) و تمرکز صفحه‌کلید (`focusTestId = studio-manual-save-btn`) تأیید شد.

---

## ۷. اسکرین‌شات‌های قبل و بعد (صرفاً دادهٔ آزمایشی بدون PII)

### الف) اسکرین‌شات‌های خط مبنای قبل (`docs/screenshots/before/`)
1. `docs/screenshots/before/01-kardo-admin-wood-industry.png` — صفحهٔ اصلی «کارگاه ساخت و تولید» پیش از تغییرات نسخهٔ ۲.
2. `docs/screenshots/before/02-order-wizard.png` — گام اول ویزارد ثبت سفارش پیش از یکپارچه‌سازی کتابخانهٔ جدید.
3. `docs/screenshots/before/03-studio-preview.png` — وضعیت قبلی صفحهٔ پیش‌نمایش استودیو (باز شدن مستقیم با ۴ ردیف نمونهٔ ثابت بدون صفحهٔ شروع).

### ب) اسکرین‌شات‌های واقعی پس از تکمیل (`docs/screenshots/after/`)
1. `docs/screenshots/after/01-studio-start-screen.png` (`173,025 B`) — صفحهٔ شروع ورود آزاد با چهار مسیر «پروژه جدید»، «ادامه طراحی»، «از روی الگو» و کارت‌های ۱۴ نمونهٔ `KS01`–`KS14`.
2. `docs/screenshots/after/02-ks11-classic-coffee-bar-studio.png` (`209,699 B`) — کافی‌بار کلاسیک `KS11` ویرایش‌شده (`2050mm`) با نمای زندهٔ ۳D WebGL، برچسب `سازنده پارامتریک`، بازرس ۱۲ جزئی و جدول تجمیع برش‌لیست/BOM (`31` قلم).
3. `docs/screenshots/after/03-ks12-curved-arch-studio.png` (`205,347 B`) — کافی‌بار قوسی نامتقارن `KS12` در نمای ۳D همراه با کنترل‌های دیوارهٔ قوسی/حجمی و پیشانی قوسی.
4. `docs/screenshots/after/04-ks13-kitchen-island-studio.png` (`209,206 B`) — جزیرهٔ آشپزخانه `KS13` با صفحهٔ پیش‌آمدهٔ ۴ سمت و پاخور در نمای ۳D و بازرس ۱۲ جزئی.
5. `docs/screenshots/after/05-order-wizard-with-studio.png` (`136,626 B`) — گام دوم ویزارد ثبت سفارش (`/admin/wood-industry?newOrder=1`) با استودیو درب و نما و درج زندهٔ `KS02` از `StudioTemplatePickerDialog` و نشانگرهای `سالم` و `تأیید مهندسی`.
6. `docs/screenshots/after/06-ks07-utility-cutouts-and-layers.png` (`203,537 B`) — پنل تأسیسات `KS07` با سوراخ دایره‌ای و بازشوی مستطیلی در لایه ۵ و تب مدیریت لایه‌ها.
7. `docs/screenshots/after/07-command-grid-table.png` (`217,444 B`) — نمای جدول `CommandGrid` در حالت «ورود سریع» با ردیف `KS11`، برچسب‌های فارسی `سازنده پارامتریک` و `ساختار پارامتریک (۲۷ قطعه)` و جزئیات بازشدهٔ BOM تولیدی (`31` قلم).
8. `docs/screenshots/after/08-joints-panel.png` (`196,984 B`) — پنل اتصالات روی `KS10` با نشانگر `سازنده پارامتریک` و `سالم`، نمای برش مهندسی SVG زنده (`j-top-left` با `کسر: 18mm`)، فرمول فارسی `توکار (کسر ضخامت از عضو)` و تنظیمات پشت‌کار.
9. `docs/screenshots/after/09-dimensional-error-dfm.png` (`216,391 B`) — خطای ابعادی `KS07` هنگام انتقال مرکز سوراخ به `x=20` (خروج ۱۰ میلی‌متری از لبه) همراه با نشانگر `خطای مهندسی` و پیام فارسی صریح خطای `FEATURE_OUT_OF_BOUNDS` («موقعیت سوراخ یا برش از محدوده پنل خارج شده است: مرکز یا محیط سوراخ یا برش تعریف‌شده از لبه‌های برش‌خورده پنل بیرون زده یا در حاشیه ایمن جای نمی‌گیرد.») بدون نمایش کد انگلیسی خام.

---

## ۸. وضعیت مهاجرت دیتابیس و نحوهٔ بازگشت (Migration & Rollback)

مهاجرت `20261215213000_kardo_studio_v2` کاملاً افزایشی است و جزئیات کامل آن در `docs/KARDO_STUDIO_V2_MIGRATION.md` ثبت شده است:
- روی پایگاه دادهٔ ایزولهٔ `warehouse_os_test` با `prisma validate`، `prisma migrate deploy` و `prisma migrate status` (۱۳۶ مهاجرت به‌روز) تأیید شده است.
- اسکریپت کامل بازگشت (حذف امن جدول‌های `WoodMaterialProfile` و `WorkshopEngineeringSettings` و ستون‌های الحاقی روی `WoodOrderDraft`, `StudioTemplate`, `ProductionOrder` بدون آسیب به داده‌های قبلی) در `docs/KARDO_STUDIO_V2_MIGRATION.md` اجرا و بازیابی مجدد آن آزموده شده است.
- تا زمانی که تصمیم به استقرار روی محیط عملیاتی گرفته نشود، دیتابیس `warehouse_os` بدون تغییر باقی می‌ماند.

---

## ۹. محدودیت‌های باقی‌مانده و هشدارهای دادهٔ آزمایشی

1. **آزمایشی بودن متریال‌ها و استانداردهای کارگاهی (`EXPERIMENTAL` / `DEFAULT`):**
   - هر ۱۴ نمونهٔ `KS01`–`KS14`، پروفایل‌های اولیهٔ `WoodMaterialProfile` و حدود پیش‌فرض کارگاه (`WorkshopEngineeringSettings`) دارای وضعیت `EXPERIMENTAL` / `DEFAULT` هستند و **تأیید کارگاهی یا کالیبراسیون با کولیس ندارند**.
   - پیش از استفاده در تولید واقعی، مدیر یا سرپرست کارگاه (`ADMIN`/`MANAGER`) باید اندازه‌های واقعی تیغ اره، میز CNC و وکیوم، ضخامت واقعی ورق‌ها (با کولیس) و اتصال هر پروفایل به کالای واقعی انبار (`Product`) را ثبت و کالیبره کند.
2. **عدم اجرای خروجی فیزیکی CNC یا تغییر موجودی انبار:**
   - مطابق قواعد ایمنی مأموریت، هیچ فایل تولیدی واقعی به دستگاه CNC ارسال نشده و هیچ سند انباری/حسابداری واقعی صادر نشده است.
3. **تأیید بیلد، نوع‌سنجی و جمع‌بندی نهایی:**
   - روی درخت نهایی، `npm run typecheck` در تمام فضاهای کاری (`wood-engine`, `api`, `web`) با ۰ خطا پاس شده، و بیلدهای `npm run build:api` و `npm run build:web` (`85/85` صفحه استاتیک و standalone)، تست واحد موتور (`164/164` با احتساب `test/gate2-m1-challenger.test.mjs`)، موتور طراح (`302/302`)، `test:api` کارگاه چوب (`40/40` فایل، `422/422` تست روی `warehouse_os_test`)، `test:web` استودیو و کارگاه چوب (`27/27` فایل، `187/187` تست)، `cargo check` دسکتاپ Tauri و سناریوی کامل Playwright E2E همگی با موفقیت کامل پاس شده‌اند؛ دروازهٔ نهایی (`Gate 1`) اجرای کامل کل مجموعه را روی همین درخت نهایی ثبت می‌کند و در صورت استقرار روی سرور مقصد، اجرای `prisma migrate deploy` در پنجرهٔ نگهداری کارگاه انجام شود.
