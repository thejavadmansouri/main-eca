# ۰۱ • ماتریس قابلیت‌ها

مبنای ممیزی شاخه studio-integration در 07237a60e28aa75ea3b0455af86ad1a5fc624dd0 به همراه تغییرات محلی گزارش ۰۰ است. هر ردیف یک قرارداد مستقل است. برای تفکیک دو ورودی DXF، دو مسیر nesting و تست ناپایدار ردیف مستقل وجود دارد. معیارها هدف پیشنهادی این ممیزی هستند.

بخش|وزن کل|امتیازدار / کل|وزن بررسی / کل داخلی|پوشش وزنی|امتیاز مشروط
---|---:|---:|---:|---:|---:
A مهندسی پارامتریک|22%|18/19|35/36|97.2%|57.1%
B CAD دوبعدی|8%|26/31|33/38|86.8%|48.5%
C مدل‌سازی سه‌بعدی|10%|12/18|22/28|78.6%|56.8%
D مبلمان و کابینت|16%|24/28|49/56|87.5%|63.3%
E اعتبارسنجی|10%|7/12|20/29|69.0%|61.3%
F مواد و قواعد|6%|12/15|23/27|85.2%|50.0%
G تولید و خروجی|16%|26/32|68/79|86.1%|58.5%
H هوش مصنوعی|6%|11/15|21/25|84.0%|64.3%
I تجربه کاربری|6%|19/21|28/30|93.3%|61.6%

وزن‌ها قضاوت مهندسی بر مبنای خطر تولید و مأموریت محصول‌اند. A+D+E+F+G مجموعاً ۷۰٪ برای مهندسی تا ساخت است. ۱۸٪ به ویرایش هندسی و ۱۲٪ به AI و UX اختصاص یافت. این تخصیص ارزیابی است، نه الزام تخصیص ساعت تیم. وزن داخلی P0 برابر ۳، P1 برابر ۲ و P2/P3 برابر ۱ است. سهم هر ردیف وزن بخش ضربدر وزن داخلی تقسیم بر کل وزن داخلی همان بخش است. امتیاز بخش و کل از مجموع حاصل‌ضرب سهم و نمره تقسیم بر مجموع سهم ردیف‌های امتیازدار به دست می‌آید. نسبت تعداد امتیازدار 155/191 و پوشش وزنی 86.61٪ است. حاصل مشروط 58.23٪ و سهم کسب‌شده از کل 50.43 واحد است. UNKNOWN در مخرج امتیاز مشروط نیست. این روش برآورد بلوغ شواهد است، نه درصد تست‌های موفق یا احتمال ساخت صحیح.

- COMPLETE معادل ۱۰۰ فقط برای معیار محدود همان ردیف. PARTIAL با ۲۵ برای زیرساخت موجود، ۵۰ برای یک مسیر محدود قابل استفاده و ۷۵ برای سناریوی اصلی آزمایش‌شده با محدودیت مهم. هیچ ردیفی با شواهد فعلی واجد ۹۰ (تأیید با محدودیت جزئی) فرض نشد.
- BROKEN با ۲۵ یعنی کارکرد پایه دیده شد اما مثال نقض یا شکست تکرارپذیری موجود است. این نمره مجوز خروجی نیست. MISSING با صفر فقط برای نبود قابل اثبات در قرارداد مشخص. UNVERIFIED بدون نمره است و علت در ستون شکاف آمده است.
- ستون تست به [دفتر ۰۸](08-TEST-RESULTS.md) با شناسه، فایل و نتیجه دقیق ارجاع می‌دهد. PASS ممکن است تنها زیرمسیر یا زمینه را بسنجد. v63 در suite ناموفق و در تکرار موفق بود. p و r بررسی مستقیم هستند. «—» یعنی تست مستقیم مرتبط شناسایی نشد. فایل ردیف نامعلوم یا غایب، محل بررسی قرارداد است. ستون شکاف محدودیت، عیب یا مدرک لازم را مشخص می‌کند. نبود عیب ثبت‌شده تضمین سلامت نیست.
- تلاش به نفرروز تخمینی مستقل شامل تست همان ردیف است. برای UNVERIFIED صرفاً هزینه کشف و تأیید است. جمع ساده به دلیل وابستگی و تست مشترک معتبر نیست. برآورد بسته‌های اجرایی در ۱۱ آمده است.

## A • مهندسی پارامتریک

وابستگی مشترک این ردیف‌ها StudioDraft، schema و شناسه است. نماد و فایل هر ردیف وابستگی مستقیم آن است.

ID|قابلیت|وضعیت|درصد|مسیر و نماد|تست|شکاف یا مرز شواهد|اولویت|نفرروز|معیار پذیرش
---|---|---|---:|---|---|---|---|---|---
A01|سلسله‌مراتب مونتاژ|PARTIAL|50|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `compileStudioDraftToOrderPlan`|w28,w275,v58|عمق بیشتر و حذف آبشاری|P1|4–12|هر فرزند در جابه‌جایی والد شناسه و تبدیل درست داشته باشد
A02|قطعه سفارشی|PARTIAL|75|[packages/wood-engine/src/geometry/parametric-furniture.ts](../../packages/wood-engine/src/geometry/parametric-furniture.ts) `furnitureCustomPartSchema`|w29,w207,v60|حذف در UI و حفظ اتصال|P1|2–6|قطعه دلخواه اضافه، اصلاح و حذف شود و BOM متناظر تغییر کند
A03|پارامتر نام‌دار کاربر|MISSING|0|[packages/wood-engine/src/geometry/parametric/schema.ts](../../packages/wood-engine/src/geometry/parametric/schema.ts) `parametricAssemblySpecSchema`|p11|فیلد آزاد در قرارداد قید نیست|P1|8–20|تعریف نام، واحد و دامنه برای پارامتر آزاد و ذخیره نسخه
A04|عبارت ریاضی در قید|MISSING|0|[packages/wood-engine/src/geometry/parametric/schema.ts](../../packages/wood-engine/src/geometry/parametric/schema.ts) `parametricConstraintSchema`|p8,p9|expression پذیرفته نمی‌شود|P1|8–20|عبارت طول با واحد سازگار محاسبه و تقسیم بر صفر رد شود
A05|وابستگی فرمول|MISSING|0|[packages/wood-engine/src/geometry/parametric/schema.ts](../../packages/wood-engine/src/geometry/parametric/schema.ts) `parametricConstraintKindSchema`|p9|نوع FORMULA وجود ندارد|P1|8–20|با تغییر ورودی، مصرف‌کنندگان فرمول به ترتیب بازمحاسبه شوند
A06|حل قید|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `solveParametricAssembly`|w83,w84,w89,p6|رفتار قیود ناسازگار چندگانه|P1|2–6|قیود ابعاد و فاصله روی یک بدنه و چند بدنه قابل ترکیب باشند
A07|گراف وابستگی اسکالر|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `solveParametricAssembly`|p6,p7,w84|مسیر کامل چرخه در UI|P1|2–6|ترتیب مستقل از ترتیب ورود و گزارش مسیر خطا
A08|بازمحاسبه افزایشی|PARTIAL|75|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `compileStudioDraftIncremental`|w105,w214,w220|برابری قیمت و DXF|P1|2–6|خروجی تغییر تکی و گروهی با compile کامل در تمام کانال‌ها برابر باشد
A09|تشخیص چرخه ALIGN دوطرفه KS10|COMPLETE|100|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `solveParametricAssembly`|p6|محدود به همین چرخه|P1|0|دو ارجاع متقابل xMm کد CONSTRAINT_CYCLE بدهند
A10|override دستی|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/schema.ts](../../packages/wood-engine/src/geometry/parametric/schema.ts) `resolvePartOverrideConflict`|w100,w213|تعارض همزمان دو ویرایش|P1|2–6|ویرایش محلی پس از تغییر ابعاد و تعویض الگو حفظ یا با تأیید اصلاح شود
A11|ارث‌بری|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `resolveSettingWithInheritance`|w202,w213,w263|بازگشایی بین نسخه‌ها|P1|2–6|صفر صریح و ارث‌بری از پروژه و کارگاه در ذخیره مجدد ثابت بمانند
A12|مختصات محلی|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/coordinates.ts](../../packages/wood-engine/src/geometry/parametric/coordinates.ts) `localFacePointToPartCenter3D`|w218,w254|آزمون رفت‌وبرگشت تمام وجوه|P1|2–6|مرکز و چهار گوشه هر وجه با تلرانس ۰٫۱ میلی‌متر قابل بازگشت باشند
A13|مختصات جهانی|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/coordinates.ts](../../packages/wood-engine/src/geometry/parametric/coordinates.ts) `localToWorldTransform`|w28,w218|چرخش مرکب عمیق|P1|2–6|قرارگیری همه فرزندان چرخیده با نقشه مونتاژ برابر باشد
A14|مونتاژ تودرتو|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/schema.ts](../../packages/wood-engine/src/geometry/parametric/schema.ts) `convertCompositeToParametric`|w28,w275|عمق سه سطح|P1|4–12|ویرایش سه سطح زیرمونتاژ بدون تغییر هویت فرزند
A15|قطعه قابل استفاده مجدد|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/schema.ts](../../packages/wood-engine/src/geometry/parametric/schema.ts) `duplicateParametricAssembly`|w264,a10|انتشار ویرایش در نمونه‌های پیوندی|P1|4–12|نمونه مستقل و نمونه پیوندی رفتار قابل پیش‌بینی داشته باشند
A16|الگوی نسخه‌دار|PARTIAL|75|[apps/api/prisma/schema.prisma](../../apps/api/prisma/schema.prisma) `StudioTemplate`|a10,a38|بازیابی تاریخچه کامل|P1|2–6|نسخه قبلی بازیابی شود و snapshot قبلی ثابت بماند
A17|قانون مهندسی کاربر|PARTIAL|50|[packages/wood-engine/src/workshop-standards/index.ts](../../packages/wood-engine/src/workshop-standards/index.ts) `workshopStandardsSchema`|w240,a7|تنظیمات محدود به schema|P2|4–12|قانون شرطی با پیام و اولویت برای کارگاه تعریف شود
A18|سازنده بصری قانون|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/WorkshopSettingsDrawer.tsx](../../apps/web/src/components/wood/door-facade-studio/WorkshopSettingsDrawer.tsx) `WorkshopSettingsDrawer`|—|ویرایش تنظیمات شاهد Rule Builder نیست|P2|1–4|شرط و عمل بدون کد ساخته، شبیه‌سازی و منتشر شوند
A19|رفع تعارض قید|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `solveParametricAssembly`|p7,w100,v136|اولویت قیود همزمان|P1|4–12|علت تعارض، گزینه اصلاح و حفظ قفل نمایش داده شود

## B • CAD دوبعدی

وابستگی مشترک این ردیف‌ها Polyarc و transforms است. نماد و فایل هر ردیف وابستگی مستقیم آن است.

ID|قابلیت|وضعیت|درصد|مسیر و نماد|تست|شکاف یا مرز شواهد|اولویت|نفرروز|معیار پذیرش
---|---|---|---:|---|---|---|---|---|---
B01|خط مستقل|UNVERIFIED|—|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `polyarcSegmentSchema`|—|قطعه خط داخل polyarc کافی نیست|P2|1–4|خط با ورود مختصات مستقل ایجاد و ذخیره شود
B02|Polyline|PARTIAL|50|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `polyarcGeomSchema`|w248,w252|ویرایش مسیر باز|P2|4–12|رئوس مسیر باز و بسته قابل ویرایش و بازخوانی باشند
B03|مستطیل|PARTIAL|50|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `CABINET_SHAPES_LIBRARY`|w247,w248|رسم روی بوم|P2|4–12|ترسیم آزاد با دو نقطه و تغییر ابعاد
B04|چندضلعی|PARTIAL|50|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `polyarcGeomSchema`|w248,w268|ورودی آزاد و تشخیص خودتقاطع|P2|4–12|ترسیم رأس‌به‌رأس و رد خودتقاطع
B05|دایره|PARTIAL|50|[packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts) `makeCenteredCirclePolyarc`|w254|تفاوت سوراخ و دایره مستقل|P2|4–12|مرکز و شعاع دقیق قابل ویرایش و صدور باشند
B06|قوس|PARTIAL|75|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `splitPolyarcSegment`|w248,w252|ورود مجدد DXF|P2|2–6|قوس سه‌نقطه‌ای و bulge پس از ذخیره و ورود مجدد ثابت بمانند
B07|Spline بومی|MISSING|0|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `polyarcSegmentSchema`|p10|قرارداد segment فقط bulge دارد|P2|8–20|کنترل‌پوینت و وزن spline بدون tessellation ذخیره شود
B08|Offset|PARTIAL|25|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `offsetPolyarcPoints`|w248|آزمون مستقیم offset لازم است|P2|6–15|فاصله ثابت برای قوس و گوشه مقعر بدون خودتقاطع
B09|Trim|UNVERIFIED|—|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `splitPolyarcSegment`|—|split شاهد دستور Trim نیست|P2|1–4|بخش بین دو تقاطع حذف و توپولوژی اصلاح شود
B10|Extend|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/shape-studio/ShapeStudioWorkspace.tsx](../../apps/web/src/components/wood/door-facade-studio/shape-studio/ShapeStudioWorkspace.tsx) `ShapeStudioWorkspace`|—|مسیر فرمان تأیید نشد|P2|1–4|امتداد خط و قوس تا مرز انتخابی
B11|Fillet|PARTIAL|50|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `applyVertexFillet`|w93,w239|تعامل ویرایش رأس آزاد|P2|4–12|شعاع مجاز مماس و شعاع غیرممکن رد شود
B12|Chamfer|PARTIAL|25|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `CABINET_SHAPES_LIBRARY`|w247|شکل ثابت جای دستور پخ را نمی‌گیرد|P2|6–15|پخ دو فاصله‌ای قابل ویرایش باشد
B13|Boolean دوبعدی|PARTIAL|50|[packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts) `solveShapeDocument`|w249,w250,w256|عملیات دامنه‌ای|P1|4–12|مساحت و سوراخ چند کانتور بعد از ترکیب و export حفظ شود
B14|Object Snap|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/BlueprintMeasure.tsx](../../apps/web/src/components/wood/door-facade-studio/BlueprintMeasure.tsx) `snapAxis`|v2,v3,v161|درخت کاری فقط محور پنل|P2|4–12|انتهای خط، وسط، تقاطع و مرکز قوس در زوم‌های مختلف قابل جذب باشد
B15|Align|PARTIAL|50|[packages/wood-engine/src/geometry/face-canvas.ts](../../packages/wood-engine/src/geometry/face-canvas.ts) `solveFaceCanvas`|w68,p6|تراز عمومی روی بوم|P2|4–12|دو لبه آزاد هم‌راستا شوند و قید باقی بماند
B16|Distribute|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/coordinates.ts](../../packages/wood-engine/src/geometry/parametric/coordinates.ts) `distributeEqualSpan`|w87,w89,v151|انتخاب عمومی|P2|4–12|فاصله مساوی بین سه انتخاب نامساوی
B17|اندازه‌گذاری|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/Stage2DBlueprintSvg.tsx](../../apps/web/src/components/wood/door-facade-studio/Stage2DBlueprintSvg.tsx) `Stage2DBlueprintSvg`|v2,v3,v292|اندازه‌گیری موقت|P2|4–12|اندازه وابسته با تغییر مدل و چاپ به‌روز شود
B18|Grid|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/Stage2DBlueprintSvg.tsx](../../apps/web/src/components/wood/door-facade-studio/Stage2DBlueprintSvg.tsx) `Stage2DBlueprintSvg`|—|الگوی تصویری ثابت|P2|1–4|خطوط با snap و واحد در چند بزرگنمایی منطبق باشند
B19|Guide|UNVERIFIED|—|[packages/wood-engine/src/geometry/face-canvas.ts](../../packages/wood-engine/src/geometry/face-canvas.ts) `solveFaceCanvas`|—|رفتار تعاملی|P2|1–4|راهنمای موقت قابل جابه‌جایی و حذف باشد
B20|لایه|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/schema.ts](../../packages/wood-engine/src/geometry/parametric/schema.ts) `designLayerSchema`|w228,v106,v176|قفل در تمام ورودی‌ها|P2|4–12|مخفی‌سازی و قفل روی انتخاب اثر کند و BOM ثابت بماند
B21|گروه|PARTIAL|50|[packages/wood-engine/src/manufacturing/assembly-groups.ts](../../packages/wood-engine/src/manufacturing/assembly-groups.ts) `solveAssemblyGroups`|w272|گروه تولید با گروه ترسیم متفاوت است|P2|4–12|گروه‌بندی و جداسازی انتخاب‌ها بدون جابه‌جایی
B22|Mirror|PARTIAL|75|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `mirrorPolyarc`|w248,w68|کنترل اثر روی یراق|P2|2–6|انعکاس دو بار مسیر و جهت قوس اولیه را بازگرداند
B23|Rotate|PARTIAL|75|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `transformPolyarc`|w255,v255|آزمون زنجیره‌ای|P2|2–6|چرخش کانتور و عملیات هم‌مرکز در خروجی صحیح باشد
B24|Scale|BROKEN|25|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `scalePolyarcToBox`|w252,p12,p14|ارتفاع ۸۸۶ به جای ۷۰۰|P0|3–10|تغییر مقیاس غیر یکنواخت هندسه قوس را معتبر نگه دارد
B25|Copy|PARTIAL|75|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `duplicateStudioRow`|w264,v142|کپی بین پروژه|P2|2–6|کپی با شناسه مستقل و ارجاع داخلی درست
B26|Array|PARTIAL|50|[packages/wood-engine/src/geometry/surface/positive-volumes.ts](../../packages/wood-engine/src/geometry/surface/positive-volumes.ts) `solvePositiveVolumes`|w224|فعلاً شاهد تکرار تیغه|P2|4–12|تکرار خطی و قطبی شیء دلخواه با فاصله و تعداد
B27|Undo|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/studio-store.ts](../../apps/web/src/components/wood/door-facade-studio/studio-store.ts) `createStudioStore`|v143,v163,v255|تاریخچه مشترک بین سند و سفارش|P2|2–6|بازگشت یک عملیات مرکب در تمام نماها
B28|Redo|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/studio-store.ts](../../apps/web/src/components/wood/door-facade-studio/studio-store.ts) `createStudioStore`|v163,v256|تاریخچه مشترک بین سند و سفارش|P2|2–6|تکرار و قطع شاخه تاریخچه بعد از ویرایش تازه
B29|ورود DXF|PARTIAL|75|[apps/web/src/components/wood/test-blum/dxf-importer.ts](../../apps/web/src/components/wood/test-blum/dxf-importer.ts) `parseBlumDxf`|v5,v7,v9|parser تخصصی Blum|P1|2–6|واحد، bulge و لایه در ورود فایل واقعی حفظ شود
B30|خروج DXF|PARTIAL|50|[packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts) `exportShapeDocumentDxf`|w252|آزمون موجود ساختار متن است|P1|4–12|فایل مستقل در parser دوم با ابعاد و layer یکسان باز شود
B31|بازخوانی قوس DXF آزاد|BROKEN|25|[apps/web/src/components/wood/test-blum/freeform-nesting.ts](../../apps/web/src/components/wood/test-blum/freeform-nesting.ts) `parseFreeformDxf`|p13|قوس بی‌هشدار به مستطیل تبدیل شد|P0|3–10|قوس خروجی با همان محدوده و جهت وارد یا صریحاً رد شود

## C • مدل‌سازی سه‌بعدی

وابستگی مشترک این ردیف‌ها placement و مدل حل‌شده است. نماد و فایل هر ردیف وابستگی مستقیم آن است.

ID|قابلیت|وضعیت|درصد|مسیر و نماد|تست|شکاف یا مرز شواهد|اولویت|نفرروز|معیار پذیرش
---|---|---|---:|---|---|---|---|---|---
C01|دستکاری مستقیم 3D|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/StudioViewer3D.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioViewer3D.tsx) `StudioViewer3D`|v47|Orbit و انتخاب کافی نیست|P2|1–4|کشیدن جسم با gizmo مقدار پارامتر و BOM را اصلاح کند
C02|Extrusion نمایشی|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/three-scene-builder.ts](../../apps/web/src/components/wood/door-facade-studio/three-scene-builder.ts) `buildStudioScene`|v88,v103|صحت مش مقعر|P2|2–6|مش با سوراخ و لبه معتبر و ابعاد صحیح برای چند پروفیل تولید شود
C03|Push/Pull|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/StudioViewer3D.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioViewer3D.tsx) `StudioViewer3D`|—|تعامل تأیید نشد|P2|1–4|کشش وجه ضخامت یا حجم قابل ساخت را تغییر دهد
C04|حجم پارامتریک|PARTIAL|50|[packages/wood-engine/src/geometry/surface/positive-volumes.ts](../../packages/wood-engine/src/geometry/surface/positive-volumes.ts) `solvePositiveVolumes`|w221,w222,w230|محدود به انواع تعریف‌شده|P1|4–12|ابعاد، اتصال و قطعات هر حجم در BOM بازسازی شوند
C05|سطح منحنی|PARTIAL|75|[packages/wood-engine/src/geometry/column/fillet-solver.ts](../../packages/wood-engine/src/geometry/column/fillet-solver.ts) `solveRectFilleted`|w236,w238,w242,v38|سطح آزاد دو انحنا|P1|2–6|سطح، توسعه و زیرسازی برای شعاع‌های مرزی بر هم منطبق باشند
C06|Union سه‌بعدی|UNVERIFIED|—|[packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts) `solveShapeDocument`|w256|ADD لایه آزمون B-rep نیست|P2|1–4|حجم بسته اجتماع با حذف همپوشانی محاسبه شود
C07|Subtraction سه‌بعدی|PARTIAL|50|[packages/wood-engine/src/geometry/surface/face-features.ts](../../packages/wood-engine/src/geometry/surface/face-features.ts) `solveFaceFeatures`|v103,w254|محدود به ویژگی‌های تعریف‌شده|P1|4–12|حذف ماده عمق‌دار روی دو وجه در مش و عملیات یکسان باشد
C08|Intersection سه‌بعدی|UNVERIFIED|—|[packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts) `solveShapeDocument`|w256|INTERSECT لایه کافی نیست|P2|1–4|حجم اشتراک دو جسم چرخیده با مرجع هندسی برابر باشد
C09|تبدیل محلی|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/coordinates.ts](../../packages/wood-engine/src/geometry/parametric/coordinates.ts) `localToWorldTransform`|w218,w255|رفت‌وبرگشت چند سطح|P1|2–6|تغییر محور والد مرکز و جهت فرزند را حفظ کند
C10|جانمایی مونتاژ|PARTIAL|75|[packages/wood-engine/src/manufacturing/assembly-placement-3d.ts](../../packages/wood-engine/src/manufacturing/assembly-placement-3d.ts) `AssemblyPlacement3D`|w275,v58|بازبینی CNC پس از چرخش|P1|2–6|حرکت زیرمونتاژ به همه عملیات منتقل شود
C11|انتخاب وجه|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/scene-part-labels.ts](../../apps/web/src/components/wood/door-facade-studio/scene-part-labels.ts) `resolveParametricFaceKey`|v45,v63|ناپایداری v63|P1|4–12|انتخاب وجه در سه نما یک شناسه بدهد
C12|انتخاب لبه|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/Stage2DBlueprintSvg.tsx](../../apps/web/src/components/wood/door-facade-studio/Stage2DBlueprintSvg.tsx) `Stage2DBlueprintSvg`|v214,v242|شاهد 2D و Inspector|P2|4–12|انتخاب لبه 3D بر نوار همان لبه اثر کند
C13|انتخاب رأس 3D|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/StudioViewer3D.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioViewer3D.tsx) `StudioViewer3D`|—|شاهد مستقیم نیست|P2|1–4|انتخاب رأس، نمایش مختصات و ویرایش عددی
C14|مقطع|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/Stage2DCncSectionSvg.tsx](../../apps/web/src/components/wood/door-facade-studio/Stage2DCncSectionSvg.tsx) `Stage2DCncSectionSvg`|v245|مقطع عمومی 3D|P2|4–12|برش پویا با عمق عملیات همخوان باشد
C15|نمای انفجاری|PARTIAL|25|[apps/web/src/components/wood/door-facade-studio/three-scene-builder.ts](../../apps/web/src/components/wood/door-facade-studio/three-scene-builder.ts) `applySceneDisplayMode`|v47,r1|ساخت scene معمولی آزمون انفجار نیست|P2|6–15|باز و بسته شدن، ماتریس مدل و BOM را ثابت بگذارد
C16|برخورد ایستا|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `isBoxOverlap3D`|w82,v136|شرط فعال‌سازی و تقریب جعبه|P0|4–12|همه اجسام مستقل حتی بدون قید در حالت برخورد گزارش شوند
C17|اندازه‌گیری 3D|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/StudioViewer3D.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioViewer3D.tsx) `StudioViewer3D`|—|خط‌کش 2D کافی نیست|P2|1–4|فاصله دو رأس جهانی با تغییر دوربین ثابت بماند
C18|همگامی 2D و 3D|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/three-scene-builder.ts](../../apps/web/src/components/wood/door-facade-studio/three-scene-builder.ts) `buildStudioScene`|v45,v46,v63,v217|v63 در اجرای جمعی شکست خورد|P0|4–12|پس از ویرایش هر سه نما و highlight ثابت باشند

## D • مبلمان و کابینت

وابستگی مشترک این ردیف‌ها solver و قواعد کارگاه است. نماد و فایل هر ردیف وابستگی مستقیم آن است.

ID|قابلیت|وضعیت|درصد|مسیر و نماد|تست|شکاف یا مرز شواهد|اولویت|نفرروز|معیار پذیرش
---|---|---|---:|---|---|---|---|---|---
D01|بدنه کابینت|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `createCarcassAssemblySpec`|w82,w83,w85|تنوع گوشه و کنج|P1|2–6|تغییر ابعاد و نوع اتصال تمام قطعات را اصلاح کند
D02|لنگه در|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `solveParametricAssembly`|w86,v299|بازشو|P1|2–6|لقی و جهت لولا پس از تغییر عرض درست باشد
D03|کشو|PARTIAL|50|[packages/wood-engine/src/geometry/parametric-furniture.ts](../../packages/wood-engine/src/geometry/parametric-furniture.ts) `buildParametricFurnitureAssembly`|w87,w207,w250|کورس و مدل ریل|P1|4–12|پیشانی، جعبه، ریل و کورس با عمق هماهنگ باشند
D04|طبقه قابل تنظیم|PARTIAL|50|[packages/wood-engine/src/geometry/parametric-furniture.ts](../../packages/wood-engine/src/geometry/parametric-furniture.ts) `furnitureShelfSchema`|w89,w100|جای پین|P1|4–12|ارتفاع و ردیف سوراخ قابل تغییر باشد
D05|طبقه ثابت|PARTIAL|50|[packages/wood-engine/src/geometry/parametric-furniture.ts](../../packages/wood-engine/src/geometry/parametric-furniture.ts) `furnitureShelfSchema`|w82,w89|نوع اتصال و بار|P1|4–12|اتصال ثابت با عرض داخلی بازمحاسبه شود
D06|جداکننده|PARTIAL|50|[packages/wood-engine/src/geometry/parametric-furniture.ts](../../packages/wood-engine/src/geometry/parametric-furniture.ts) `furnitureDividerSchema`|w3,v60|حذف وابسته|P1|4–12|تغییر موقعیت عرض محفظه‌ها و برش را اصلاح کند
D07|پشت‌بند|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/schema.ts](../../packages/wood-engine/src/geometry/parametric/schema.ts) `backPanelConfigSchema`|w88|بازگشایی پس از تغییر|P1|2–6|تغییر حالت بدون باقی ماندن شیار قبلی انجام شود
D08|مهاربند سازه‌ای|UNVERIFIED|—|[packages/wood-engine/src/geometry/parametric-furniture.ts](../../packages/wood-engine/src/geometry/parametric-furniture.ts) `furnitureCustomPartSchema`|w29|قطعه آزاد مدل تکیه‌گاه نیست|P1|1–4|افزودن و حذف مهار دهانه مؤثر و BOM را تغییر دهد
D09|صفحه روی کابینت|PARTIAL|75|[packages/wood-engine/src/geometry/parametric-furniture.ts](../../packages/wood-engine/src/geometry/parametric-furniture.ts) `countertopCutoutSchema`|w95,w29|تداخل سینک و کشو|P1|2–6|پیش‌آمدگی و برش سینک با بدنه هماهنگ باشد
D10|پنل منحنی|PARTIAL|75|[packages/wood-engine/src/manufacturing/assembly-placement-3d.ts](../../packages/wood-engine/src/manufacturing/assembly-placement-3d.ts) `buildCurveArchPlacements3D`|w94,w219,w243|نمونه ساخت واقعی|P1|2–6|طول توسعه، لایه و درز در لیست برش حفظ شوند
D11|کاور هود|PARTIAL|75|[packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts) `solveShapeDocument`|w251,w253|فیت واقعی مدل دستگاه|P1|2–6|عرض ثابت، قفل دو طرف و فضای موتور رعایت شود
D12|ستون|PARTIAL|75|[packages/wood-engine/src/geometry/column/column-solver.ts](../../packages/wood-engine/src/geometry/column/column-solver.ts) `solveRedesignedColumn`|w4,w21,w217,v62|ناپایداری نمای انتخاب|P1|2–6|اتصال، پلیت و هر وجه با خروجی مونتاژ یکسان باشند
D13|تزئین و شیار|PARTIAL|75|[packages/wood-engine/src/geometry/surface/machining-operations.ts](../../packages/wood-engine/src/geometry/surface/machining-operations.ts) `solveMachiningOperations`|w91,w271,v215|کنترل نمونه کارگاه|P1|2–6|طرح فلوت و پروفیل در نما و ماشین‌کاری متناظر باشند
D14|محفظه سفارشی|PARTIAL|50|[packages/wood-engine/src/geometry/parametric-furniture.ts](../../packages/wood-engine/src/geometry/parametric-furniture.ts) `furnitureZoneSchema`|w207,v60|ادغام و ارجاع|P1|4–12|تقسیم نامتقارن و ادغام مجدد بدون از دست رفتن یراق
D15|گازور|PARTIAL|75|[packages/wood-engine/src/geometry/surface/face-features.ts](../../packages/wood-engine/src/geometry/surface/face-features.ts) `solveFaceFeatures`|w254,v299|سازگاری کاتالوگ|P1|2–6|قطر، عمق، سمت و محل سوراخ پس از mirror درست باشد
D16|ریل کشو|PARTIAL|25|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `solveParametricAssembly`|w250|مدل و سوراخ‌کاری ریل|P1|6–15|طول و فاصله نصب تابع SKU و عمق باشد
D17|دستگیره|UNVERIFIED|—|[packages/wood-engine/src/geometry/surface/face-features.ts](../../packages/wood-engine/src/geometry/surface/face-features.ts) `solveFaceFeatures`|—|کاتالوگ تأیید نشد|P2|1–4|گام پیچ و محل سوراخ به BOM یراق متصل باشند
D18|متعلقات|PARTIAL|50|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `collectOptionBomAccessories`|w96,a5|جایگزینی موجودی|P1|4–12|تعداد و SKU با BOM و قیمت مرتبط باشند
D19|نوار لبه|PARTIAL|75|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `computeEdgeBandConsumptionMm`|w276,v214,v245|منحنی و ضایعات واقعی|P1|2–6|طول و کسر چهار لبه در BOM و برش برابر باشد
D20|اتصالات|PARTIAL|75|[packages/wood-engine/src/geometry/column/joint-solver.ts](../../packages/wood-engine/src/geometry/column/joint-solver.ts) `solveColumnJoints`|w26,v152,v212,v213|اتصال بین زیرمونتاژها|P1|2–6|تغییر نوع اتصال کسورات و وضعیت قفل را حفظ کند
D21|ضخامت|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `solveParametricAssembly`|w83,w84,v151|تعویض همزمان جنس و ضخامت|P1|2–6|تغییر ضخامت در ویرایش گروهی با override سازگار باشد
D22|لقی|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/coordinates.ts](../../packages/wood-engine/src/geometry/parametric/coordinates.ts) `distributeEqualSpan`|w86,w87,v156|چند محور|P1|2–6|مجموع درزها و عرض‌ها دقیقاً دهانه را پر کند
D23|تلرانس|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `validateMaterialThickness`|w196,w258|تجمیع خطای مونتاژ|P0|4–12|تلرانس پروفیل در کنترل قطعه و خرید یکسان باشد
D24|رگه چوب|PARTIAL|75|[packages/wood-engine/src/manufacturing/sheet-packing.ts](../../packages/wood-engine/src/manufacturing/sheet-packing.ts) `packPartsOntoSheets`|w197,w281|تطبیق UI و موتور|P1|2–6|در تمام مسیرهای nesting جهت رگه محفوظ باشد
D25|جایگذاری یراق|PARTIAL|50|[packages/wood-engine/src/geometry/surface/face-features.ts](../../packages/wood-engine/src/geometry/surface/face-features.ts) `solveFaceFeatures`|w254,v291|یراق چندبخشی|P1|4–12|مرکز سوراخ و جهت یراق پس از چرخش صحیح باشد
D26|فضای حرکت در|UNVERIFIED|—|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `isBoxOverlap3D`|—|برخورد ایستا کافی نیست|P1|1–4|قوس بازشو با دیوار و دستگیره کنترل شود
D27|فضای حرکت کشو|UNVERIFIED|—|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `isBoxOverlap3D`|—|کورس دینامیک|P1|1–4|مسیر بازشدن کشو با در مجاور برخورد نکند
D28|مونتاژ از پروژه خالی|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/studio-store.ts](../../apps/web/src/components/wood/door-facade-studio/studio-store.ts) `createStudioStore`|v58,v59,v60,v290|سفر مرورگری کامل|P1|4–12|شروع خالی، افزودن و حذف، ادغام و بازگشایی بدون الگو

## E • اعتبارسنجی

وابستگی مشترک این ردیف‌ها هندسه و پروفیل مواد است. نماد و فایل هر ردیف وابستگی مستقیم آن است.

ID|قابلیت|وضعیت|درصد|مسیر و نماد|تست|شکاف یا مرز شواهد|اولویت|نفرروز|معیار پذیرش
---|---|---|---:|---|---|---|---|---|---
E01|خیز پنل|UNVERIFIED|—|[packages/wood-engine/src/validation/dfm.ts](../../packages/wood-engine/src/validation/dfm.ts) `evaluateDfm`|—|مدل محاسبه تأیید نشد|P1|1–4|داده جنس، بار، شرایط مرزی و مرجع مستقل برای خیز موجود باشد
E02|حد دهانه طبقه|UNVERIFIED|—|[packages/wood-engine/src/geometry/parametric/solver.ts](../../packages/wood-engine/src/geometry/parametric/solver.ts) `solveParametricAssembly`|—|جدول دهانه معتبر پیدا نشد|P1|1–4|طبقه بلند بی‌تکیه‌گاه طبق قاعده مستند هشدار بگیرد
E03|توزیع بار|UNVERIFIED|—|[packages/wood-engine/src/validation/dfm.ts](../../packages/wood-engine/src/validation/dfm.ts) `evaluateDfm`|—|داده آزمون مستقل نیست|P1|1–4|بار متمرکز و گسترده با واحد و محل اعمال ثبت شود
E04|نیاز تکیه‌گاه|UNVERIFIED|—|[packages/wood-engine/src/geometry/parametric-furniture.ts](../../packages/wood-engine/src/geometry/parametric-furniture.ts) `furnitureShelfSchema`|—|گراف بار تأیید نشد|P1|1–4|قطع مسیر انتقال بار تشخیص داده شود
E05|پیشنهاد تقویت|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/studio-store.ts](../../apps/web/src/components/wood/door-facade-studio/studio-store.ts) `applyQuickFixToDraft`|—|Quick Fix عمومی|P2|1–4|پیشنهاد مهار با تأثیر روی برش و تأیید کاربر نمایش یابد
E06|سازگاری اتصال|PARTIAL|75|[packages/wood-engine/src/geometry/column/joint-solver.ts](../../packages/wood-engine/src/geometry/column/joint-solver.ts) `solveColumnJoints`|w5,w26,v213|اعتبارسنجی وابسته به جنس|P0|2–6|نوع اتصال ناممکن با علت مسدود شود
E07|حداقل ضخامت|PARTIAL|50|[packages/wood-engine/src/geometry/surface/surface-elements.ts](../../packages/wood-engine/src/geometry/surface/surface-elements.ts) `solveSurfaceElements`|w225,w239,v309|محدودیت مقاومت مستقل|P0|4–12|عمق و ضخامت باقی‌مانده برای هر جنس کنترل شود
E08|محدودیت جنس|PARTIAL|75|[packages/wood-engine/src/workshop-standards/index.ts](../../packages/wood-engine/src/workshop-standards/index.ts) `isMethodFeasibleForRadius`|w235,w240,w261|اعتبار داده کارگاهی|P0|2–6|شعاع نامعتبر و جنس بدون تأیید قابل آزادسازی نباشد
E09|برخورد ماشین‌کاری|PARTIAL|50|[packages/wood-engine/src/geometry/surface/surface-elements.ts](../../packages/wood-engine/src/geometry/surface/surface-elements.ts) `solveSurfaceElements`|w225,w226|تداخل سه‌بعدی کامل|P0|4–12|همپوشانی عملیات دو طرف و اجسام مجاور بررسی شود
E10|دسترسی ابزار|PARTIAL|50|[packages/wood-engine/src/geometry/surface/face-features.ts](../../packages/wood-engine/src/geometry/surface/face-features.ts) `checkCncExporterSupport`|w103,w227|مسیر و گیره|P0|4–12|قطر، عمق دسترسی و گیره ناسازگار مسدود شوند
E11|ساخت‌پذیری|PARTIAL|75|[packages/wood-engine/src/validation/dfm.ts](../../packages/wood-engine/src/validation/dfm.ts) `evaluateDfm`|w245,w267,w280,v326|اثبات در پایگاه داده مستقل|P0|2–6|خروجی مسدود به سفارش نرسد و هشدار ثبت شود
E12|مونتاژپذیری|PARTIAL|50|[packages/wood-engine/src/manufacturing/production-sequencer.ts](../../packages/wood-engine/src/manufacturing/production-sequencer.ts) `sequenceProductionRoute`|w33,w209,w273|مسیر فیزیکی ورود|P1|4–12|ترتیب نصب بدون چرخه و فضای ورود کافی باشد

## F • مواد و قواعد

وابستگی مشترک این ردیف‌ها کاتالوگ و نسخه کارگاه است. نماد و فایل هر ردیف وابستگی مستقیم آن است.

ID|قابلیت|وضعیت|درصد|مسیر و نماد|تست|شکاف یا مرز شواهد|اولویت|نفرروز|معیار پذیرش
---|---|---|---:|---|---|---|---|---|---
F01|MDF|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `woodMaterialProfileSchema`|w82,w102,a6|کالیبراسیون کارگاه|P1|2–6|پروفیل واقعی تأیید و ضخامت تا برش ردیابی شود
F02|HDF|PARTIAL|25|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `materialKindSchema`|w194|شاهد طبقه‌بندی|P1|6–15|پشت HDF با محدودیت و ضخامت مخصوص کنترل شود
F03|Plywood|PARTIAL|25|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `materialKindSchema`|w194|آزمون ماده واقعی|P1|6–15|جهت لایه و محدودیت خم در سفارش ثبت شود
F04|Particleboard|PARTIAL|50|[packages/wood-engine/src/offcut-matching/index.ts](../../packages/wood-engine/src/offcut-matching/index.ts) `normalizeCoreMaterial`|w194|محدودیت ابزار|P1|4–12|جایگزینی اشتباه با MDF و عملیات ناسازگار رد شود
F05|چوب طبیعی|PARTIAL|25|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `materialKindSchema`|w194|جزئیات رطوبت|P2|6–15|رگه و تغییر ابعاد با داده تأمین‌کننده لحاظ شود
F06|روکش|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `checkWorkshopMachineLimits`|w282|قیمت و پرت واقعی|P1|4–12|پرس و ضخامت روکش در مسیر و برش لحاظ شود
F07|هایگلاس|UNVERIFIED|—|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `woodMaterialProfileSchema`|—|پروفیل آزموده نشده|P2|1–4|وجه تزئینی و محدودیت ماشین‌کاری محافظت شود
F08|شیشه|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `materialKindSchema`|a5|سند سفارش تأمین‌کننده|P1|4–12|تفکیک شیشه در BOM و خرید با ابعاد درست
F09|فلز و یراق|PARTIAL|25|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `materialKindSchema`|w96|شاهد نوع و متعلقات|P2|6–15|پروفیل و یراق با طول، واحد و SKU واقعی جدا شوند
F10|محدودیت ماشین‌کاری جنس|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `checkWorkshopMachineLimits`|w240,w282|ماتریس سازگاری|P0|4–12|ترکیب ابزار، جنس و عملیات تأییدنشده رد شود
F11|استاندارد کارگاه|PARTIAL|75|[packages/wood-engine/src/workshop-standards/index.ts](../../packages/wood-engine/src/workshop-standards/index.ts) `workshopStandardsSchema`|a7,v223,v224,v225|اجرای مهاجرت واقعی|P1|2–6|نسخه، تأیید و اختلاف استاندارد روی سفارش قابل ردیابی باشد
F12|کاتالوگ یراق سفارشی|UNVERIFIED|—|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `collectOptionBomAccessories`|—|شاهد کاتالوگ کامل نیست|P1|1–4|SKU، سوراخ‌ها و جایگزین مجاز توسط مدیر تعریف شود
F13|قوانین تولید قابل تنظیم|PARTIAL|75|[packages/wood-engine/src/manufacturing/production-sequencer.ts](../../packages/wood-engine/src/manufacturing/production-sequencer.ts) `validateAndNormalizeCustomWorkflowSteps`|w273,a12|همگامی همه ایستگاه‌ها|P1|2–6|ترتیب ناسازگار رد و نسخه تنظیمات ثبت شود
F14|جایگزینی متریال|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `resolveMaterialReference`|v170,a6,w196|ارزیابی تغییر کامل|P1|4–12|اثر جایگزینی روی هندسه، قیمت و اعتبار تأیید نشان داده شود
F15|جایگزینی یراق|UNVERIFIED|—|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `collectOptionBomAccessories`|—|کاتالوگ و قواعد|P2|1–4|تعویض SKU سوراخ ناسازگار را تشخیص دهد

## G • تولید و خروجی

وابستگی مشترک این ردیف‌ها plan و snapshot است. نماد و فایل هر ردیف وابستگی مستقیم آن است.

ID|قابلیت|وضعیت|درصد|مسیر و نماد|تست|شکاف یا مرز شواهد|اولویت|نفرروز|معیار پذیرش
---|---|---|---:|---|---|---|---|---|---
G01|BOM|PARTIAL|75|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `compileStudioDraftToOrderPlan`|w208,w212,a5,r1|تطبیق مستقل تمام فایل‌ها|P0|2–6|تعداد، واحد و شناسه هر قطعه با سفارش و DXF منطبق باشد
G02|ابعاد نهایی|PARTIAL|75|[packages/wood-engine/src/geometry/parametric/coordinates.ts](../../packages/wood-engine/src/geometry/parametric/coordinates.ts) `computePartDimensionBreakdown`|w82,w85,v291|بازخوانی نقشه|P0|2–6|ابعاد نهایی در نما، API و نقشه مستقل یکی باشد
G03|ابعاد خام|PARTIAL|75|[packages/wood-engine/src/manufacturing/cut-dimensions.ts](../../packages/wood-engine/src/manufacturing/cut-dimensions.ts) `calculateCutDimensions`|w108,w274|نمونه واقعی|P0|2–6|خام لایه‌ها با اضافه‌های پرس یک بار محاسبه شود
G04|ابعاد برش|PARTIAL|75|[packages/wood-engine/src/manufacturing/cut-dimensions.ts](../../packages/wood-engine/src/manufacturing/cut-dimensions.ts) `calculateCutDimensions`|w215,w258,v291|صحت خروجی مستقل|P0|2–6|گرد کردن و کسورات در همه خروجی‌ها برابر باشد
G05|لیست برش|PARTIAL|75|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `CanonicalOrderPlan`|w212,v61,v327|خروجی قابل تبادل|P0|2–6|جمع تعداد و ابعاد با BOM و فایل تحویل تطبیق یابد
G06|Nesting تفکیک جنس در helper|BROKEN|25|[packages/wood-engine/src/manufacturing/sheet-packing.ts](../../packages/wood-engine/src/manufacturing/sheet-packing.ts) `packPartsOntoSheets`|p1,v19|دو جنس روی یک ورق در helper|P0|3–10|دو جنس یا ضخامت متفاوت جدا یا رد شوند
G07|Kerf در helper|BROKEN|25|[packages/wood-engine/src/manufacturing/sheet-packing.ts](../../packages/wood-engine/src/manufacturing/sheet-packing.ts) `packPartsOntoSheets`|w98,p5|kerf منفی همپوشانی ایجاد کرد|P0|3–10|فاصله غیرمنفی و بدون همپوشانی اجباری باشد
G08|جهت رگه در چیدمان|PARTIAL|50|[packages/wood-engine/src/manufacturing/sheet-packing.ts](../../packages/wood-engine/src/manufacturing/sheet-packing.ts) `packCanonicalNestingParts`|w98,w197|آزمون مستقل جهت در هر دو موتور|P0|4–12|قفل رگه در تعویض ورق و چرخش رعایت شود
G09|مصرف پرت|PARTIAL|75|[packages/wood-engine/src/offcut-matching/index.ts](../../packages/wood-engine/src/offcut-matching/index.ts) `evaluateOffcutFit`|w20,w193,w196,w197|رزرو اتمیک دو سفارش|P1|2–6|پرت مناسب تنها یک بار تخصیص داده شود
G10|محاسبه نوار|PARTIAL|75|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `computeEdgeBandConsumptionMm`|w276,v214|گردکردن و پرت|P1|2–6|طول هر نوع نوار با جمع لبه‌های فعال برابر باشد
G11|شرح عملیات CNC|PARTIAL|75|[packages/wood-engine/src/geometry/surface/machining-operations.ts](../../packages/wood-engine/src/geometry/surface/machining-operations.ts) `solveMachiningOperations`|w103,w270,v217|تطبیق پرونده واقعی|P0|2–6|نوع، وجه، واحد و عمق عملیات تا برگه کار حفظ شود
G12|مختصات حفاری|PARTIAL|75|[packages/wood-engine/src/geometry/surface/face-features.ts](../../packages/wood-engine/src/geometry/surface/face-features.ts) `solveFaceFeatures`|w254,v299|تست بازخوانی فایل|P0|2–6|سوراخ جلو و پشت پس از flip و چرخش صحیح باشد
G13|شیار|PARTIAL|75|[packages/wood-engine/src/geometry/surface/machining-operations.ts](../../packages/wood-engine/src/geometry/surface/machining-operations.ts) `solveMachiningOperations`|w88,v217|فایل نهایی|P0|2–6|عمق و مختصات شیار با مقطع برابر باشد
G14|Pocket|PARTIAL|75|[packages/wood-engine/src/geometry/surface/face-features.ts](../../packages/wood-engine/src/geometry/surface/face-features.ts) `solveFaceFeatures`|w227,w254,v216|کنترل مستقل ابزار|P0|2–6|عمق و شعاع ابزار در جیب کور رعایت شود
G15|نقشه فنی اندازه‌دار|PARTIAL|25|[apps/web/src/components/wood/labels/CncPartDrawing.tsx](../../apps/web/src/components/wood/labels/CncPartDrawing.tsx) `CncPartDrawing`|v291|نمای 2D شاهد چاپ نیست|P1|6–15|چاپ مقیاس‌دار با واحد، تلرانس و شماره بازنگری تولید شود
G16|دستور مونتاژ|UNVERIFIED|—|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `CanonicalAssemblyBinding`|w33|رابطه داخلی سند نیست|P1|1–4|ترتیب و جهت اتصال با شماره قطعه در سند باشد
G17|برچسب|PARTIAL|25|[apps/web/src/components/wood/labels/PieceLabel50.tsx](../../apps/web/src/components/wood/labels/PieceLabel50.tsx) `PieceLabel50`|a16|اسکن و چاپ واقعی|P1|6–15|QR و ابعاد روی چاپ با snapshot یکسان باشد
G18|مسیر تولید|PARTIAL|75|[packages/wood-engine/src/manufacturing/production-sequencer.ts](../../packages/wood-engine/src/manufacturing/production-sequencer.ts) `sequenceProductionRoute`|w209,w273|سابقه واقعی ایستگاه|P1|2–6|ترتیب وابسته به فرآیند و بازکاری بدون چرخه باشد
G19|تخصیص ایستگاه|PARTIAL|50|[packages/wood-engine/src/geometry/parametric/material-standards.ts](../../packages/wood-engine/src/geometry/parametric/material-standards.ts) `checkWorkshopMachineLimits`|w280,w282|ظرفیت و نوبت|P1|4–12|ایستگاه فعال و سازگار برای قطعه رزرو شود
G20|زمان تولید|UNVERIFIED|—|[apps/api/src/wood-industry/machine-usage-calculator.ts](../../apps/api/src/wood-industry/machine-usage-calculator.ts) `computeUsageDeltaForUnit`|—|مصرف دستگاه معادل زمان دقیق نیست|P2|1–4|برآورد با زمان مشاهده‌شده کالیبره شود
G21|کنترل کیفیت|UNVERIFIED|—|[apps/api/src/wood-industry/quality-kpi.service.ts](../../apps/api/src/wood-industry/quality-kpi.service.ts) `getWorkshopQualityKpis`|—|شاهد KPI|P1|1–4|رد و بازکاری هر شناسه در گردش واقعی ثبت شود
G22|اتصال موجودی|PARTIAL|50|[apps/api/src/inventory-operation/inventory-operation.service.ts](../../apps/api/src/inventory-operation/inventory-operation.service.ts) `InventoryOperationService`|a6,a18,v170|DB واقعی و rollback|P0|4–12|حرکت واقعی فقط یک بار و با InventoryLog تراز ثبت شود
G23|هزینه|PARTIAL|50|[apps/api/src/wood-industry/wood-industry.service.ts](../../apps/api/src/wood-industry/wood-industry.service.ts) `compileStudioDraftPreview`|a5,a18|قیمت آزمایشی|P1|4–12|نرخ، پرت، یراق و زمان با snapshot قیمت ثابت گردند
G24|DXF لایه‌بندی|PARTIAL|50|[apps/web/src/components/wood/test-blum/sheet-dxf-exporter.ts](../../apps/web/src/components/wood/test-blum/sheet-dxf-exporter.ts) `buildSingleSheetDxf`|w252,v9|دو مسیر صادرکننده|P0|4–12|لایه عملیات، واحد و جهت با parser مستقل تأیید شوند
G25|نقشه هر قطعه|UNVERIFIED|—|[apps/web/src/components/wood/labels/CncPartDrawing.tsx](../../apps/web/src/components/wood/labels/CncPartDrawing.tsx) `CncPartDrawing`|—|فاقد آزمون بسته خروجی|P1|1–4|برای هر piece نسخه مستقل قابل چاپ ساخته شود
G26|خروجی Cutting List|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/StudioBomTableTab.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioBomTableTab.tsx) `StudioBomTableTab`|v61,v327|شاهد داخلی|P1|4–12|تبادل فایل بدون گم شدن شناسه و تعداد
G27|خروجی BOM|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/StudioOrderSummaryTable.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioOrderSummaryTable.tsx) `buildOrderSummaryRows`|a5,w212|خلاصه سفارش کافی نیست|P1|4–12|فایل بازخوانی شده با BOM canonical یکسان باشد
G28|فهرست یراق|PARTIAL|50|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `collectOptionBomAccessories`|a5,w96|فایل مستقل|P1|4–12|یراق به تفکیک SKU و جمع کل صادر شود
G29|مستندات مونتاژ|UNVERIFIED|—|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `CanonicalAssemblyBinding`|—|تحویل سند اثبات نشد|P1|1–4|بسته تصویری مونتاژ بر اساس revision صادر شود
G30|دستور تولید|UNVERIFIED|—|[packages/wood-engine/src/manufacturing/production-sequencer.ts](../../packages/wood-engine/src/manufacturing/production-sequencer.ts) `sequenceProductionRoute`|w273|مسیر داخلی|P1|1–4|برگه کار به تفکیک ایستگاه و نسخه صادر شود
G31|اعتبار ورودی چیدمان|BROKEN|25|[packages/wood-engine/src/manufacturing/sheet-packing.ts](../../packages/wood-engine/src/manufacturing/sheet-packing.ts) `packPartsOntoSheets`|p2,p3,p4|عرض منفی و صفر و تعداد اعشاری پذیرفته شد|P0|3–10|عرض و ارتفاع مثبت و تعداد صحیح اجباری باشد
G32|تفکیک در wizard|PARTIAL|75|[apps/web/src/components/wood/test-blum/nesting-engine.ts](../../apps/web/src/components/wood/test-blum/nesting-engine.ts) `optimizeMultiMaterial`|v19,v21,v29,v327|پاریتی با helper|P0|2–6|همه مواد، ضخامت‌ها و معافیت‌ها قبل از چیدمان تفکیک شوند

## H • هوش مصنوعی

وابستگی مشترک این ردیف‌ها schema ابزار، مجوز و revision است. نماد و فایل هر ردیف وابستگی مستقیم آن است.

ID|قابلیت|وضعیت|درصد|مسیر و نماد|تست|شکاف یا مرز شواهد|اولویت|نفرروز|معیار پذیرش
---|---|---|---:|---|---|---|---|---|---
H01|درخواست فارسی|UNVERIFIED|—|[apps/api/src/studio-agent/studio-tools.service.ts](../../apps/api/src/studio-agent/studio-tools.service.ts) `buildDraftPromptSnapshot`|s5|شبیه‌سازی ورودی ابزار، بدون LLM زنده|P2|1–4|پرامپت فارسی با ابهام و اعداد محلی به طرح تأییدشده برسد
H02|تولید مونتاژ پارامتریک|PARTIAL|75|[packages/studio-agent-core/src/parametric-builder.ts](../../packages/studio-agent-core/src/parametric-builder.ts) `buildParametricFurnitureDraft`|s1,s2,s5,a43|ارزیابی مستقل متن|P1|2–6|ورودی ابزار چندجزئی با DFM و بازبینی انسانی ذخیره شود
H03|ویرایش با AI|PARTIAL|75|[packages/studio-agent-core/src/parametric-builder.ts](../../packages/studio-agent-core/src/parametric-builder.ts) `applyParametricFurniturePatch`|s8,s10,a41,a42|تعارض چند جلسه|P1|2–6|ویرایش نسخه معتبر فقط قطعات هدف را تغییر دهد
H04|آگاهی از زمینه|PARTIAL|50|[apps/api/src/studio-agent/studio-tools.service.ts](../../apps/api/src/studio-agent/studio-tools.service.ts) `buildDraftPromptSnapshot`|a41,s10|حافظه چندنوبتی|P2|4–12|مرجع ضمیر و قطعه فعال پس از تغییر نسخه درست حل شود
H05|تفسیر قواعد|PARTIAL|50|[packages/studio-agent-core/src/parametric-builder.ts](../../packages/studio-agent-core/src/parametric-builder.ts) `buildConfigFromCreateInput`|s12|آزمون زنده|P1|4–12|قواعد جاری کارگاه حتی در درخواست متناقض مقدم باشند
H06|پیشنهاد طراحی|UNVERIFIED|—|[apps/api/src/studio-agent/studio-tools.service.ts](../../apps/api/src/studio-agent/studio-tools.service.ts) `StudioToolsService`|—|کیفیت پیشنهاد سنجیده نشد|P2|1–4|دو گزینه معتبر با علت و اثر بر هزینه ارائه شود
H07|کشف خطا|PARTIAL|50|[packages/studio-agent-core/src/summarize.ts](../../packages/studio-agent-core/src/summarize.ts) `summarizeCompiledDraft`|s7,a41|تطبیق کامل گزارش|P1|4–12|کد و شناسه تمام خطاها با موتور یکی باشد
H08|تحلیل ساخت‌پذیری|PARTIAL|50|[apps/api/src/studio-agent/studio-tools.service.ts](../../apps/api/src/studio-agent/studio-tools.service.ts) `executeTool`|s5,a42|بازخوانی پاسخ نهایی|P1|4–12|DFM قطعی و منشأ استاندارد در پاسخ باقی بماند
H09|بهینه‌سازی ماده|PARTIAL|25|[apps/api/src/studio-agent/studio-tools.service.ts](../../apps/api/src/studio-agent/studio-tools.service.ts) `executeTool`|s6|تخمین مساحت ورق استاندارد|P2|6–15|پیشنهاد با nesting واقعی و رگه ارزیابی شود
H10|بهینه‌سازی هزینه|UNVERIFIED|—|[apps/api/src/studio-agent/studio-tools.service.ts](../../apps/api/src/studio-agent/studio-tools.service.ts) `executeTool`|—|تخمین قیمت کافی نیست|P2|1–4|دو راهکار هم‌ارز با نرخ معتبر مقایسه شوند
H11|اصلاح پیشنهادی|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/studio-store.ts](../../apps/web/src/components/wood/door-facade-studio/studio-store.ts) `applyQuickFixToDraft`|v298|شاهد Quick Fix دستی|P2|1–4|AI تغییر را با diff و تأیید انسانی به نسخه صحیح اعمال کند
H12|MCP|PARTIAL|75|[packages/kardo-studio-mcp/bin/kardo-studio-mcp.mjs](../../packages/kardo-studio-mcp/bin/kardo-studio-mcp.mjs) `resolveBridgeConfig`|m1,a47|تبادل بیرونی آزمایش نشده|P1|2–6|کلاینت واقعی و سرور در نشست محدود خطای صحیح برگردانند
H13|پوشش ابزار|PARTIAL|75|[packages/studio-agent-core/src/tool-schemas.ts](../../packages/studio-agent-core/src/tool-schemas.ts) `STUDIO_TOOL_DEFINITIONS`|s6,a39,a43|ماتریس کامل ابزار به عملیات|P2|2–6|تمام عملیات مجاز دارای schema و کنترل دسترسی باشند
H14|تأیید انسانی|PARTIAL|50|[apps/api/src/studio-agent/studio-tools.service.ts](../../apps/api/src/studio-agent/studio-tools.service.ts) `managerApproveDraft`|a39,a44,a45|مسیر کامل تا تبدیل تأیید نشد|P0|4–12|تأیید به revision متصل و پس از ویرایش باطل شود
H15|محدوده فهرست ابزار تولید|COMPLETE|100|[packages/studio-agent-core/src/tool-schemas.ts](../../packages/studio-agent-core/src/tool-schemas.ts) `STUDIO_TOOL_DEFINITIONS`|a39|صرفاً آزمون فهرست|P0|0|هیچ ابزار تبدیل یا مجوز تولید در فهرست آزمایش‌شده نباشد

## I • تجربه کاربری

وابستگی مشترک این ردیف‌ها store و plan است. نماد و فایل هر ردیف وابستگی مستقیم آن است.

ID|قابلیت|وضعیت|درصد|مسیر و نماد|تست|شکاف یا مرز شواهد|اولویت|نفرروز|معیار پذیرش
---|---|---|---:|---|---|---|---|---|---
I01|شروع مبتدی|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/DoorFacadeStudio.tsx](../../apps/web/src/components/wood/door-facade-studio/DoorFacadeStudio.tsx) `DoorFacadeStudio`|v290|آزمون کاربر واقعی|P2|1–4|کاربر تازه‌کار یک سفارش معتبر بدون کمک ایجاد کند
I02|کاربر حرفه‌ای|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/StudioCommandGrid.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioCommandGrid.tsx) `StudioCommandGrid`|v230,v242|زمان‌سنجی کاربر|P2|4–12|ده ردیف با صفحه کلید بدون اتلاف تمرکز ثبت شوند
I03|شروع خالی|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/StudioStage2D.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioStage2D.tsx) `StudioStage2D`|v290,v58|سناریوی کامل|P1|4–12|از سند خالی بدون الگو به مونتاژ ذخیره‌شده برسد
I04|انتخاب الگو|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/StudioTemplatePickerDialog.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioTemplatePickerDialog.tsx) `StudioTemplatePickerDialog`|v105,v115,a10|کتابخانه بزرگ|P2|2–6|انتخاب، ویرایش و بازگشایی بدون تغییر اصل
I05|کتابخانه قطعات|PARTIAL|50|[packages/wood-engine/src/geometry/shape-composer/shape-library.ts](../../packages/wood-engine/src/geometry/shape-composer/shape-library.ts) `CABINET_SHAPES_LIBRARY`|w247,v254|شکل آماده با قطعه مهندسی متفاوت است|P2|4–12|قطعه شخصی با جست‌وجو و نسخه قابل درج باشد
I06|Drag and drop|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/Stage2DSurfaceObjectsOverlay.tsx](../../apps/web/src/components/wood/door-facade-studio/Stage2DSurfaceObjectsOverlay.tsx) `Stage2DSurfaceObjectsSvgLayer`|v161,v309|شاهد جابه‌جایی روی سطح|P2|4–12|کشیدن قطعه از کتابخانه تا بوم با snap و undo
I07|میانبرها|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/DoorFacadeStudio.tsx](../../apps/web/src/components/wood/door-facade-studio/DoorFacadeStudio.tsx) `DoorFacadeStudio`|v163,v164,v165,v167|پوشش همه فرمان‌ها|P2|2–6|در صفحه‌کلید فارسی و فیلد متن تداخل نداشته باشند
I08|Inspector|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/StudioInspector.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioInspector.tsx) `StudioInspector`|v198,v199,v203,v268|پروژه حجیم|P2|2–6|با تغییر انتخاب فقط ویژگی معتبر دیده شود
I09|ورود جدولی|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/StudioCommandGrid.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioCommandGrid.tsx) `StudioCommandGrid`|v230,v231,v245|داده مخلوط بزرگ|P2|2–6|paste و ویرایش انبوه با پیام خطای سلول کار کند
I10|انتخاب چندتایی|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/StudioOutliner.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioOutliner.tsx) `StudioOutliner`|v151,v152,v153|انتخاب بین نما|P2|2–6|چند انتخاب قفل‌دار در نمای ترکیبی یکسان باشد
I11|ویرایش گروهی|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/studio-store.ts](../../apps/web/src/components/wood/door-facade-studio/studio-store.ts) `createStudioStore`|v141,v151,v152|مجموعه ناهمگن|P1|2–6|تغییر گروهی فقط فیلد هدف و یک undo ایجاد کند
I12|منوی زمینه|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/StudioContextMenu.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioContextMenu.tsx) `StudioContextMenu`|v43|لمس و فوکوس|P2|4–12|برای ماوس، صفحه‌کلید و لمس قابل دسترسی باشد
I13|تاریخچه|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/studio-store.ts](../../apps/web/src/components/wood/door-facade-studio/studio-store.ts) `createStudioStore`|v48,v135|ماندگاری میان جلسات|P2|4–12|تاریخچه بین پروژه‌ها نشت نکند و نقطه بازگشت روشن باشد
I14|Undo/Redo صفحه‌کلید|COMPLETE|100|[apps/web/src/components/wood/door-facade-studio/DoorFacadeStudio.tsx](../../apps/web/src/components/wood/door-facade-studio/DoorFacadeStudio.tsx) `DoorFacadeStudio`|v163,v164,v165,v166,v167|فقط فرمان‌های آزموده|P2|0|Ctrl+Z و Ctrl+Y و Cmd با چیدمان فارسی، حفظ ورودی و پاکسازی listener
I15|Autosave|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/studio-store.ts](../../apps/web/src/components/wood/door-facade-studio/studio-store.ts) `createStudioStore`|v135,a20,a27|قطعی شبکه واقعی|P0|2–6|پاسخ دیررس، چند تب و قطعی باعث بازنویسی نشوند
I16|Revision|PARTIAL|75|[packages/wood-engine/src/snapshots.ts](../../packages/wood-engine/src/snapshots.ts) `reviseOrderSnapshot`|w30,a15,a20,a26|رقابت واقعی DB|P0|2–6|نسخه قدیمی رد، snapshot ثابت و بازیابی مجاز باشد
I17|فارسی RTL|PARTIAL|50|[apps/web/src/components/wood/door-facade-studio/StudioNumberInput.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioNumberInput.tsx) `StudioNumberInput`|v164,v292,v324|بازدید تصویری|P2|4–12|ارقام، واحد و جهت در فرم و چاپ در سه اندازه خوانا باشند
I18|توضیح خطا|PARTIAL|75|[apps/web/src/components/wood/door-facade-studio/InspectorDfmRevisionsTab.tsx](../../apps/web/src/components/wood/door-facade-studio/InspectorDfmRevisionsTab.tsx) `InspectorDfmRevisionsTab`|v270,v298,v324,v326|همه کدهای خطا|P2|2–6|پیام فارسی به قطعه و پیش‌نمایش اصلاح متصل باشد
I19|Responsive|UNVERIFIED|—|[apps/web/src/components/wood/door-facade-studio/DoorFacadeStudio.tsx](../../apps/web/src/components/wood/door-facade-studio/DoorFacadeStudio.tsx) `DoorFacadeStudio`|—|مرورگر احراز هویت شده نیست|P2|1–4|در عرض‌های 390، 768 و 1440 کنترل حیاتی پوشیده نشود
I20|کارایی پروژه حجیم|PARTIAL|50|[packages/wood-engine/src/studio-draft.ts](../../packages/wood-engine/src/studio-draft.ts) `compileStudioDraftIncremental`|v137,r1|فقط CPU و RSS|P1|4–12|p95 ورودی، نرخ فریم و حافظه برای چهار اندازه اندازه‌گیری شوند
I21|پایداری آزمون سه نما|BROKEN|25|[apps/web/src/components/wood/door-facade-studio/StudioViewer3D.tsx](../../apps/web/src/components/wood/door-facade-studio/StudioViewer3D.tsx) `StudioViewer3D`|v63|۱ شکست جمعی، دو اجرای مجدد موفق|P0|1–3|سناریوی ۳ در اجرای مشترک و منفرد پایدار بماند
