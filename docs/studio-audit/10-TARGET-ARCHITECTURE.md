# ۱۰ • معماری هدف و مرز مسئولیت

مبنای تصمیم AGENTS.md، AI_HANDOVER.md، ARCHITECTURE.md، CHANGELOG.md، docs/TARGET_ARCHITECTURE.md، docs/KARDO_STUDIO_V2_DELIVERY.md، docs/KARDO_STUDIO_V2_MIGRATION.md و مجموعه docs/studio-agent است. گزارش تحویل M1–M4 و جدول T01–T20 مدرک تاریخی‌اند. وجود کد مسیر و اجرای فعلی جداگانه در ۰۱ و ۰۸ ثبت شد. نسخه migration مستند 20261215213000_kardo_studio_v2 است. اجرای migration یا تطبیق DB عملیاتی در دامنه نبود.

## قرارداد پیشنهادی با تکیه بر اجزای موجود

۱. ورودی جدول و Inspector، کشیدن و ترسیم، پیشنهاد اعتبارسنجی‌شده AI و نمونه الگو همگی به ویرایش شناسه‌دار همان StudioDraft با revision پایه برسند. وضعیت دوربین، انتخاب و preview در وب بماند. وضعیت فعال shape-studio-store فقط با تبدیل صریح و قابل undo به ردیف مهندسی متصل شود.

۲. عملیات روی یک پیش‌نویس ابتدا با schema و قواعد کارگاه بررسی، سپس از compileStudioDraftIncremental برای تجربه کاربر عبور کند. API با داده ذخیره‌شده و نسخه استاندارد همان پروژه compileStudioDraftToOrderPlan را اجرا کند. اختلاف نتایج با یک fixture و گزارش شناسه‌محور مشخص شود. محاسبه قطعی خارج از LLM و Three باقی بماند.

۳. CanonicalOrderPlan مرجع خروجی هندسی همان revision باشد. هزینه با نسخه نرخ و مقادیر همان plan، چیدمان با همان nestingParts و مدارک با همان logicalPieces و assemblyBindings ساخته شوند. snapshot تأییدشده تغییرناپذیر باشد. اصلاح طرح نیازمند بازنگری آشکار باشد.

۴. مرزهای Prisma شامل WoodOrderDraft، StudioTemplate، WoodMaterialProfile، StudioAgentSession و StudioAgentAuditLog در apps/api/prisma/schema.prisma هستند. تغییر پایگاه داده بدون migration و changelog ممنوع است. سفارش، ثبت موجودی و امور مالی طبق تراکنش و idempotency موجود باقی بمانند. دسترسی AI به تبدیل نهایی اضافه نشود.

## نقشه بدهی فنی

|ناحیه|شاهد|تصمیم پیشنهادی|
|---|---|---|
|برخورد تکراری|isBoxOverlap3D در engine و pair-relation-helpers|fixture مشترک قبل از استخراج تابع یکسان، به‌خصوص دوران و tolerance|
|حل بدنه|solveCabinetBoxUnit و buildParametricFurnitureAssembly و solveParametricAssembly|w2–3 نشان می‌دهند تنظیمات مشترک است، خروجی فیزیکی معادل را مقایسه کنید، حذف شتاب‌زده ممنوع|
|چیدمان|sheet-packing، optimizeMultiMaterial، optimizeFreeformNesting|قرارداد مشترک eligibility و post-check، حفظ وظیفه تخصصی متفاوت|
|مدل شکل|ShapeDocument و StudioRow و storeهای جدا|آزمون تبدیل دوطرفه با حفظ ID، لایه و override، عدم ذخیره دو تصمیم متناقض|
|نقشه|DXF شکل، DXF ورق، parser Blum و Freeform|داده مشترک واحد، datum، چرخش و کد bulge، ماتریس entityهای مجاز|
|محاسبه مبلغ|تخمین ورق AI و قیمت آزمایشی a5|تفکیک برآورد و قیمت مصوب با منبع نرخ و تاریخ|
|سرویس حجیم|wood-industry.service.ts مسیرهای 15633، 21413، 23589|مقایسه preview و convert و ساخت مستقیم با fixture واحد، یک کنترل release|
|کلاینت دیگر|test blum/src و apps/web/public/designer و scripts.sync:designer|مالکیت نسخه و مسیر build جداگانه بررسی شود، برابری با Studio فرض نشود|
|کارایی|۰۹ و محدودیت ۲۰۰ فرزند در Outliner|پروفایل و تست انتخاب پیش از تغییر مدل داده|

## تصمیم درباره کتابخانه

در وابستگی نصب‌شده makerjs 0.19.2 با شناسه مجوز Apache-2.0 در sheet-dxf-exporter.ts به‌صورت lazy وارد می‌شود. برای ارزیابی مسیر موجود هزینه اتصال پایین است. پشتیبانی رفت‌وبرگشت قوس، دقت واحد و هزینه حافظه ZIP هنوز به آزمون مستقل نیاز دارد. three 0.187.0 با شناسه MIT برای نمایش موجود مناسب است و نقش مرجع صحت برش را ندارد. هشدار CJS harness و هزینه ۲۵ هزار mesh در ۰۹ ثبت شده است. شناسه مجوز از package.json محلی خوانده شد، بررسی حقوقی مستقل انجام نشد.

برای شکاف B31 ابتدا بازخوانی کد ۴۲ و خطای صریح entity ناشناخته در adapter موجود سنجیده شود. فعلاً شواهدی برای تعویض کل kernel یا افزودن وابستگی جدید نیست. اگر آزمون کانتورهای پیچیده پس از اصلاح رد شد، هر گزینه باید با همین ۶۰ شکل، حفره، تقاطع، دقت نقطه مرزی، هزینه نگهداری، مجوز توزیع دسکتاپ، حجم bundle و زمان worker مقایسه شود.
