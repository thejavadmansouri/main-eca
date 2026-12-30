# ۰۳ • ممیزی هندسه

## یافته اول • تغییر ابعاد قوس هنگام Stretch

در `packages/wood-engine/src/geometry/shape-composer/shape-library.ts:504–528`، scalePolyarcToBox رأس‌ها را در دو محور مستقل ضرب می‌کند ولی مقدار bulge را ثابت نگه می‌دارد. کشش ناهمسان یک قوس دایره‌ای عموماً بیضی می‌سازد. ثابت ماندن bulge نسبت خیز به وتر را ثابت نگاه می‌دارد. برای arch_semi، وتر ۱۱۰۰ و قدر مطلق bulge برابر ۱ است. خیز ۵۵۰ به پایه ۳۳۶ اضافه می‌شود. ارتفاع ۸۸۶ به جای ۷۰۰ است. حتی قبل از DXF، computePolyarcBounds بازه y از −۳۵۰ تا ۵۳۶ را گزارش کرد. این اختلاف گردکردن نیست.

در p14، برای هر عضو CABINET_SHAPES_LIBRARY، نتیجه computePolyarcBounds(scalePolyarcToBox(shape.geom,w,h)) با w و h مقایسه شد. شرط پرچم افزایش هر بُعد بیش از ۰٫۱ میلی‌متر است. این آستانه غربالگری پیشنهادی است. همه موارد لزوماً عیب یکسانی ندارند، بعضی presetها از ابتدا در محدوده واحد نیستند.

- ۱۱۰۰×۷۰۰، تعداد ۱۶ از ۶۰ — arch_semi, arch_segmental, arch_horseshoe, cab_island_end, cab_double_round, cab_quarter_250, cab_fillet_100, hood_semi, door_rounded, door_arch_top, door_arch_both, cut_handle_rect, cut_sink, cut_hob, cut_socket, cut_vent.
- ۷۰۰×۱۱۰۰، تعداد ۱۴ — arch_three_center, arch_asym_left, arch_asym_right, cab_double_round, cab_quarter_250, cab_fillet_100, door_rounded, cnt_one_round, cut_handle_capsule, cut_handle_rect, cut_sink, cut_hob, cut_socket, cut_vent.
- ۷۰۰×۷۰۰، تعداد ۹ — arch_three_center, arch_asym_left, arch_asym_right, cab_double_round, door_arch_top, door_arch_both, cnt_one_round, cut_handle_capsule, cut_vent.

معیار رفع B24 تعیین روشن سیاست حفظ شعاع، بازسازی با خیز هدف یا رد حالت غیرممکن است. در تولید، اختلاف باید پیش از تأیید گزارش شود. نمونه‌های قدیمی را بدون انتخاب کاربر با سیاست تازه بازمحاسبه نکنید.

## یافته دوم • از بین رفتن قوس در تبادل

در p13 همان سند SHAPE_CANVAS با depthMm=18 و layers خالی از `shape-boolean-solver.ts:701` با exportShapeDocumentDxf صادر شد. در HEADER واحد ۴ و در ENTITIES یک LWPOLYLINE بسته از نوع SHAPE_BASE با چهار رأس و کد ۴۲ برابر ۱ بود. آزمون w252 وجود کد ۴۲ و EOF را می‌سنجد. `apps/web/src/components/wood/test-blum/freeform-nesting.ts:1017` در parseFreeformDxf آن را به نقاط (0,0)، (1100,0)، (1100,336)، (0,336) تبدیل کرد. مساحت هندسی موتور 844002.96 و مستطیل ورودی 369600 میلی‌متر مربع است. اختلاف 474402.96 می‌تواند چیدمان را نامعتبر کند. این آزمایش اتصال دستی دو تابع است. استفاده خودکار در سفارش واقعی ثابت نشد. parser تخصصی Blum مسیر دیگری است.

راه پذیرش B31 حفظ جهت، extents، سوراخ و واحد با parser مستقل یا رد صریح entity پشتیبانی‌نشده پیش از nesting است. برای تقریب، سقف خطای chord با کارگاه تعیین شود. فایل ورودی به عنوان مرجع حفظ شود.

## مختصات، نمایش و برخورد

- `geometry/parametric/coordinates.ts:4` قرارداد mm، دقت µm، مرکز قطعه، Y بالا، +Z جلو، XYZ و datum جلوی پایین چپ را تعیین می‌کند. در `test-blum/sheet-dxf-exporter.ts:55` مبدا پایین‌چپ با sheetH−y و بالا‌چپ با −y نگاشت می‌شود. تبدیل دوباره یا حذف آن ریسک است. آزمون چهار گوشه، حفره پشت نامتقارن، دوران ۹۰ و mirror دوبار لازم است.
- `three-scene-builder.ts:3011` مش را در buildStudioScene می‌سازد. v103 و v217 سوراخ و شیار را می‌سنجند. مش ExtrudeGeometry و exploded مدرک صحت solid یا عملیات بولی عمومی نیستند. شکل‌های ADD، SUBTRACT و INTERSECT در w256 عملیات دامنه‌ای هستند.
- `studio-draft.ts:7722` بررسی برخورد را برای CARCASS یا وجود constraints فعال می‌کند. `geometry/parametric/solver.ts:1429` برخورد خواهرها را با جعبه بررسی می‌کند. `pair-relation-helpers.ts:35,163` آزمون مشابه با تلرانس ۰٫۵ دارد. برابری این دو برای دوران و تماس مرزی نامعلوم است. خطر منفی کاذب در مونتاژ آزاد بی‌قید و مثبت کاذب در منحنی وجود دارد. آزمون بعدی جفت قطعه با برخورد معلوم، تماس بدون نفوذ و قوس بازشوی لولا است.
- خانواده‌های حل موجود شامل curve-arch، column، surface، parametric و shape-composer هستند. تفاوت دامنه به‌تنهایی دلیل حذف یا جایگزینی موتور نیست. جزئیات و مسیر کامل هر نماد در ۰۱ آمده است.
