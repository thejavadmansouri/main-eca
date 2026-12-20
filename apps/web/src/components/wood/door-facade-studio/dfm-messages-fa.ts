import type { DfmIssue } from '@warehouse-os/wood-engine';

export interface TranslatedDfmIssueFa {
  titleFa: string;
  detailFa: string;
  fixFa: string;
  severityFa: string;
}

const CALIBRATION_KEY_LABELS_FA: Record<string, string> = {
  cncBedLimits: 'محدودیت میز CNC',
  sheetLimits: 'ابعاد ورق مرجع',
  materialLimits: 'محدودیت متریال و خمش',
  slotClearanceMm: 'لقی شیار مونتاژ',
  kerfRemainingSkinMm: 'پوسته باقی‌مانده شیار خم (کِرف)',
  adhesiveMm: 'ضخامت لایه چسب',
  veneerMm: 'ضخامت روکش',
  minRadiusMm: 'حداقل شعاع خمش',
  thicknessToleranceMm: 'تلرانس ضخامت ورق',
  standardStudWidthMm: 'عرض قید استاندارد',
  minEdgeBearingMm: 'حداقل تکیه‌گاه لبه',
};

function extractUncalibratedLabelsFa(message: string): string[] {
  const parenMatch = message.match(/\(([^)]+)\)/);
  if (!parenMatch?.[1]) return [];
  return parenMatch[1]
    .split(',')
    .map(k => k.trim())
    .filter(Boolean)
    .map(k => CALIBRATION_KEY_LABELS_FA[k] ?? k);
}

/**
 * Calibration reminders should appear in the Workshop Calibration status badge/drawer,
 * not as noisy per-order / per-row blocking warnings in the main workspace.
 */
export function isCalibrationOnlyIssue(issue: DfmIssue): boolean {
  return issue.code === 'UNVERIFIED_WORKSHOP_STANDARDS';
}

/**
 * An empty draft cannot be compiled for factory production yet,
 * so when there are 0 rows we show a calm empty-state CTA instead of a red error counter.
 */
export function isEmptyDraftOnlyIssue(issue: DfmIssue, rowsCount: number): boolean {
  return (
    rowsCount === 0 &&
    issue.code === 'INVALID_DIMENSIONS' &&
    issue.anchor?.field === 'rows'
  );
}

/**
 * Actionable DFM issues shown in the bottom bar & inspector counters.
 */
export function filterActionableDfmIssues(
  issues: readonly DfmIssue[],
  rowsCount: number,
): DfmIssue[] {
  return issues.filter(
    issue => !isCalibrationOnlyIssue(issue) && !isEmptyDraftOnlyIssue(issue, rowsCount),
  );
}

const CODE_TITLES_FA: Record<string, string> = {
  SHEET_LIMIT_MISSING: 'ابعاد ورق مرجع تعریف نشده است',
  EXCEEDS_SHEET_LIMIT: 'ابعاد قطعه بزرگ‌تر از ورق خام است',
  EXCEEDS_CNC_BED_LIMIT: 'ابعاد قطعه بزرگ‌تر از میز دستگاه CNC است',
  CURVE_MIN_RADIUS: 'شعاع خم کمتر از حداقل مجاز متریال است',
  RADIUS_BELOW_MATERIAL_MIN: 'شعاع خم کمتر از حد مجاز یا متریال غیرقابل‌خمش است',
  CURVE_INVALID_SPEC: 'مشخصات هندسی قوس نامعتبر است',
  CURVE_RADIUS_TOO_SMALL_FOR_SKIN: 'شعاع برای ضخامت پوسته انتخابی بیش از حد تند است',
  INVALID_DIMENSIONS: 'ابعاد واردشده نامعتبر یا ناسازگار است',
  NON_POSITIVE_CUT_DIMENSION: 'ابعاد برش قطعه صفر یا منفی است',
  INTERIOR_CLEAR_SPACE_TOO_SMALL: 'فضای مفید داخلی کمتر از حداقل مجاز است',
  HINGE_GROOVE_INTERFERENCE: 'تداخل عمق شیار رویه با کاسه لولا یا پخ لبه',
  SEAM_STAGGER_BELOW_WORKSHOP_MIN: 'فاصله جابه‌جایی درز لایه‌ها کمتر از استاندارد کارگاه است',
  SEAM_STAGGER_VIOLATION: 'فاصله درز لایه‌های پوسته کمتر از حداقل مجاز است',
  SEAM_NO_VALID_STUD: 'ستونک مناسب برای تکیه‌گاه درز پیدا نشد',
  SEAM_EXCEEDS_USEFUL_SHEET: 'طول قطعه پوسته از طول مفید ورق بیشتر است',
  SLOT_THICKNESS_UNVERIFIED: 'ضخامت واقعی ورق برای شیار دقیق CNC با کولیس تأیید نشده است',
  SLOT_REVALIDATION_REQUIRED: 'شیار مونتاژ CNC پس از تغییر متریال نیاز به بازبینی دارد',
  UNVERIFIED_WORKSHOP_STANDARDS: 'استانداردهای کارگاهی روی مقادیر پیش‌فرض (کالیبره‌نشده) هستند',
  POLYGON_NOT_CLOSED: 'چندضلعی ستون بسته نیست یا خطای بسته‌شدن دارد',
  POLYGON_SELF_INTERSECTION: 'اضلاع چندضلعی ستون یکدیگر را قطع می‌کنند',
  POLYGON_SELF_INTERSECTING: 'اضلاع چندضلعی ستون یکدیگر را قطع می‌کنند',
  POLYGON_CLOSURE_ERROR: 'خطای بسته‌شدن حلقه ستون از حد مجاز بیشتر است',
  FRAME_EXCEEDS_PANEL: 'مجموع حاشیه قاب از ابعاد کلی پنل بزرگ‌تر است',
  OPTION_CONFLICT: 'تضاد بین دو گزینه انتخاب‌شده',
  COLUMN_INVALID_SPEC: 'مشخصات ستون ناقص یا نامعتبر است',
  METHOD_NOT_ALLOWED_FOR_RADIUS: 'روش ساخت انتخاب‌شده برای این شعاع یا متریال مجاز نیست',
  OPEN_BACK_CORNER_FILLET_INVALID: 'در ستون پشت‌باز، گوشه‌های پشت باید تیز (SHARP) باشند',
  FILLET_SUM_EXCEEDS_EDGE: 'مجموع شعاع یا پخ گوشه‌ها از طول ضلع مستطیل بیشتر است',
  THICKNESS_COLLAPSE: 'ضخامت دیواره فضای داخلی ستون را از بین می‌برد',
  BULKHEAD_COLLAPSE: 'ابعاد بک‌هد داخلی پس از کسر لقی غیرمثبت است',
  REMAINING_WEB_BELOW_MIN: 'ضخامت گوشت باقی‌مانده ورق کمتر از حداقل استاندارد کارگاه است',
  REMAINING_WEB_EXHAUSTED: 'عمق تجمعی ماشین‌کاری از ضخامت ورق عبور کرده است',
  BEVEL_INTERFERENCE: 'تداخل شیار/لاینر با پخ فارسی‌بر لبه قطعه',
  SURFACE_ELEMENT_OUT_OF_BOUNDS: 'موقعیت یا عرض عنصر سطحی از محدوده پنل خارج است',
  SURFACE_ELEMENT_INVALID_REF_EDGE: 'جهت (عمودی/افقی) با لبه مرجع انتخاب‌شده هم‌خوان نیست',
  SURFACE_MARGINS_EXCEED_PANEL: 'مجموع حاشیه‌های طرح سطح از ابعاد پنل بیشتر است',
  SURFACE_INVALID_SPEC: 'مشخصات لایه‌های سطح نامعتبر است',
  CONFLICTING_GROUP_MITER_TIMING: 'زمان فارسی‌بر در گروه تولیدی با سایر لت‌ها ناسازگار است',
  CONFLICTING_GROUP_INTEGRITY_MODE: 'حالت یکپارچگی لت‌ها در گروه تولیدی یکسان نیست',
  MONOLITHIC_BLANK_NON_ADJACENT: 'لت‌های بلنک یکپارچه باید در زنجیره مجاور هم باشند',
  MONOLITHIC_BLANK_SPEC_MISMATCH: 'مشخصات متریال، ضخامت یا پوشش لت‌های بلنک یکپارچه یکسان نیست',
  INVALID_STATION_ORDER: 'ترتیب ایستگاه‌های تولید با قواعد فیزیکی کارگاه سازگار نیست',
  COMPOSITE_PROJECT_INVALID_SPEC: 'مشخصات پروژه ترکیبی نامعتبر است',
  LOCK_CONFLICT: 'تداخل قفل قطعه یا لایه با قید یا اتصال',
  CONSTRAINT_CYCLE: 'حلقه بسته در قیود هندسی قطعات',
  CONSTRAINT_CONFLICT: 'تعارض در قیود هندسی قطعات',
  JOINT_CONFLICT: 'تعارض در تنظیمات اتصال بین دو قطعه',
  MISSING_REFERENCE_PART: 'قطعه مرجع در مجموعه پارامتریک یافت نشد',
  PART_COLLISION: 'برخورد و هم‌پوشانی سه‌بعدی بین قطعات سازه',
  PART_OVERRIDE_CONFLICT: 'تعارض تغییر دستی قطعه با ابعاد جدید مجموعه',
  NEGATIVE_OR_ZERO_DIMENSION: 'مقدار بعد یا ضخامت صفر یا منفی است',
  SCHEMA_VERSION_MISMATCH: 'نسخه ساختار ذخیره با نسخه فعلی استودیو هم‌خوان نیست',
  UNSUPPORTED_SCHEMA_VERSION: 'نسخه ساختار ذخیره پشتیبانی نمی‌شود',
  PARAMETRIC_INVALID_SPEC: 'مشخصات سازه پارامتریک ناقص یا نامعتبر است',
  HOLE_OUT_OF_BOUNDS: 'موقعیت یا قطر سوراخ از محدوده پنل خارج است',
  RECT_OUT_OF_BOUNDS: 'برش مستطیلی یا پنجره از لبه پنل خارج شده است',
  CORNER_MODIFIER_EXCEEDS_EDGE: 'پخ، گردی یا برش گوشه از طول ضلع مجاز بیشتر است',
  POLYGON_OUT_OF_BOUNDS: 'رأس‌های چندضلعی برش از محدوده پنل خارج شده‌اند',
  POLYGON_INVALID: 'هندسه چندضلعی برش معتبر نیست یا خودمتقاطع است',
  FEATURE_TOOL_LIMIT: 'ابعاد برش یا سوراخ کمتر از حداقل قطر ابزار CNC است',
  FEATURE_REMAINING_WEB: 'گوشت باقی‌مانده زیر برش/شیار کمتر از حد ایمن است',
  OPPOSING_FACE_COLLISION: 'تداخل ماشین‌کاری رو و پشت در یک ناحیه پنل',
  FRONT_BACK_THROUGH_COLLISION: 'سوراخ‌شدن ورق در تداخل ماشین‌کاری جلو و پشت',
  FRONT_BACK_THIN_WEB: 'نازک‌شدن گوشت باقی‌مانده بین جلو و پشت ورق',
  POSITIVE_VOLUME_OUT_OF_BOUNDS: 'حجم برجسته (+Z) از محدوده پنل خارج است',
  POSITIVE_VOLUME_INVALID_GEOMETRY: 'ابعاد قاب زهوار یا میله‌های برجسته معتبر نیست',
  POSITIVE_OVER_THROUGH_CUTOUT: 'قرارگیری حجم برجسته روی برش عبوری پنل',
  TOOL_RADIUS_EXCEEDS_CORNER: 'شعاع گوشه حفره کمتر از شعاع تیغ فرز کارگاه است',
  UNSUPPORTED_EXPORTER_OPERATION: 'عملیات CNC توسط خروجی دستگاه کارگاه پشتیبانی نمی‌شود',
  EDGE_BAND_MIN_PART_SIZE: 'ابعاد قطعه از حداقل قابل نوارکاری دستگاه لبه کمتر است',
  EXCEEDS_VACUUM_BED_LIMIT: 'ابعاد قطعه با اضافه‌سایز از میز وکیوم کارگاه بزرگ‌تر است',
  BELOW_VACUUM_MIN_SIZE: 'ابعاد قطعه کمتر از حداقل مجاز میز وکیوم کارگاه است',
  EXCEEDS_VACUUM_MAX_THICKNESS: 'ضخامت قطعه از سقف کارگیر میز وکیوم بیشتر است',
  BELOW_CNC_MIN_SIZE: 'ابعاد قطعه کمتر از حداقل مجاز دستگاه CNC کارگاه است',
  EXCEEDS_CNC_MAX_THICKNESS: 'ضخامت قطعه از حداکثر کارگیر (Z) دستگاه CNC بیشتر است',
  EXCEEDS_VENEER_PRESS_LIMIT: 'ابعاد قطعه با اضافه‌سایز از میز پرس روکش بزرگ‌تر است',
  BELOW_VENEER_PRESS_MIN_SIZE: 'ابعاد قطعه کمتر از حداقل مجاز پرس روکش است',
  EXCEEDS_VENEER_PRESS_MAX_THICKNESS: 'ضخامت قطعه از دهانه مجاز پرس روکش بیشتر است',
  EXCEEDS_PAINT_BOOTH_LIMIT: 'ابعاد قطعه از ظرفیت کابین رنگ کارگاه بزرگ‌تر است',
  EXCEEDS_PAINT_BOOTH_MAX_THICKNESS: 'ضخامت یا ارتفاع قطعه از حد مجاز کابین رنگ بیشتر است',
  EXCEEDS_SAW_MAX_CUT_LENGTH: 'طول برش قطعه از حداکثر کورس اره پنل‌بر بیشتر است',
  BELOW_SAW_MIN_STRIP_WIDTH: 'پهنای برش کمتر از حداقل نوار ایمن اره پنل‌بر است',
  BELOW_EDGE_BANDER_MIN_DIM: 'ابعاد قطعه از حداقل قابل تغذیه دستگاه لبه‌چسبان کمتر است',
  EXCEEDS_EDGE_BANDER_MAX_THICKNESS: 'ضخامت قطعه از حداکثر کارگیر لبه‌چسبان بیشتر است',
  BELOW_EDGE_BANDER_MIN_THICKNESS: 'ضخامت قطعه از حداقل مجاز لبه‌چسبان کمتر است',
  EXCEEDS_EDGE_BANDER_MAX_TAPE: 'ضخامت نوار لبه از حداکثر نوار مجاز لبه‌چسبان بیشتر است',
  NO_ACTIVE_MACHINE: 'هیچ دستگاه فعالی برای این فرآیند در کارگاه فعال نیست',
  VACUUM_BED_LIMIT_MISSING: 'ابعاد میز وکیوم در استانداردهای کارگاه ثبت نشده است',
  CNC_BED_LIMIT_MISSING: 'ابعاد میز CNC در استانداردهای کارگاه ثبت نشده است',
  UNRESOLVED_MATERIAL_PROFILE: 'شناسه متریال در بانک متریال کارگاه تطبیق داده نشده است',
  MATERIAL_THICKNESS_MISMATCH: 'ضخامت انتخاب‌شده با متریال ورق هم‌خوان نیست',
  INCOMPATIBLE_MATERIAL_THICKNESS: 'ضخامت انتخاب‌شده با متریال ورق هم‌خوان نیست',
  INSUFFICIENT_WORKSHOP_DATA: 'اطلاعات استاندارد کارگاه برای این فرآیند کامل نیست',
  BACK_PANEL_MANUAL_OPS_REMOVED: 'عملیات دستی پشت‌کار به دلیل حذف پشت‌کار پاک می‌شود',
  INVALID_FEATURE_SPEC: 'مشخصات المان ماشین‌کاری (سوراخ یا برش) نامعتبر است',
  FEATURE_OUT_OF_BOUNDS: 'موقعیت سوراخ یا برش از محدوده پنل خارج شده است',
  TOOL_RADIUS_INFEASIBLE: 'شعاع گوشه برش با قطر ابزار CNC هم‌خوان نیست',
  BLIND_DEPTH_EXCEEDS_THICKNESS: 'عمق برش غیرعبوری از ضخامت ورق بیشتر یا مساوی است',
  CORNER_MODIFIERS_EXCEED_EDGE: 'مجموع پخ یا گردی گوشه‌های مجاور از طول ضلع بیشتر است',
  FEATURE_GROOVE_COLLISION: 'تداخل سوراخ یا برش با شیار پشت‌کار یا قاب محیطی',
  CANVAS_DIVIDERS_EXCEED_SPAN: 'مجموع عرض جداکننده‌های قاب از فضای مفید داخلی بیشتر است',
  CANVAS_INVALID_SPEC: 'مشخصات قاب و تقسیم‌بندی نواحی پنل نامعتبر است',
  CANVAS_MARGINS_EXCEED_FACE: 'مجموع حاشیه‌های قاب از ابعاد کلی پنل بزرگ‌تر است',
  CANVAS_OUT_OF_BOUNDS: 'نواحی یا جداکننده‌های بوم از محدوده پنل خارج شده‌اند',
  CANVAS_SYMMETRY_ASYMMETRIC_MARGINS: 'در حالت تقارن قاب، حاشیه‌های روبه‌رو باید برابر باشند',
  CANVAS_ZONES_OVERFLOW: 'مجموع اندازه نواحی ثابت و درصدی از فضای مفید قاب بیشتر است',
  FLUTED_OUT_OF_BOUNDS: 'محدوده شیارهای فلوت از ابعاد مفید پنل خارج شده است',
  GLASS_CUTOUT_PANEL_TOO_SMALL: 'ابعاد ناحیه شیشه‌خور از حداقل مجاز برش کوچکتر است',
  CORNER_RADIUS_EXCEEDS_PANEL: 'شعاع گردی گوشه از نصف کوتاه‌ترین ضلع پنل بیشتر است',
  BEND_DIRECTION_INCOMPATIBLE: 'جهت خم انتخاب‌شده با راستای راه چوب و متریال سازگار نیست',
  GRAIN_ORIENTATION_INCOMPATIBLE: 'راستای راه چوب با جهت خم یا طول پنل هم‌خوان نیست',
  MATERIAL_NOT_BENDABLE: 'متریال انتخاب‌شده قابلیت خم‌پذیری برای قوس ندارد',
  CURVE_CHORD_EXCEEDS_DIAMETER: 'دهانه مستقیم قوس از دو برابر شعاع انتخاب‌شده بزرگ‌تر است',
  CURVE_PANEL_LENGTH_TOO_SHORT: 'طول قوس برای تشکیل شعاع و خیز مشخص‌شده کافی نیست',
  INVALID_SKIN_SPEC: 'مشخصات پوسته چندلایه قوس ناقص یا نامعتبر است',
  KERF_PITCH_TOO_TIGHT: 'فاصله گام شیارهای خم (کِرف) بیش از حد نزدیک است',
  RADIUS_BELOW_SKIN_STACK: 'شعاع خم برای مجموع ضخامت پوسته‌های انتخابی بیش از حد کوچک است',
  INVALID_SEAM_POLICY: 'تنظیمات درز و اتصال لایه‌های قوس نامعتبر است',
  SEAM_PLACEMENT_INFEASIBLE: 'موقعیت مجاز برای جای‌گذاری درز لایه‌ها روی قیدها یافت نشد',
  CHAMFER_SUM_EXCEEDS_EDGE: 'مجموع پخ دو گوشه مجاور از طول ضلع بیشتر شده است',
  COLUMN_CAP_EXCEEDS_HEIGHT: 'ارتفاع صفحه بالا یا پایین ستون با ارتفاع کل ستون ناسازگار است',
  COLUMN_PLATE_Z_OVERLAP: 'تداخل ارتفاعی صفحات تاج، پایه یا قید میانی ستون',
  JOINT_DEDUCTION_NON_POSITIVE: 'عرض خالص لت پس از کسر ضخامت اتصال غیرمثبت است',
  MANUAL_LOCK_WIDTH_EXHAUSTED: 'مجموع عرض لت‌های قفل‌شده از کل عرض ستون بیشتر است',
  MITER_ANGLE_INFEASIBLE: 'زاویه فارسی‌بر با ضخامت و هندسه اتصال قابل اجرا نیست',
  POLYGON_DEGENERATE: 'مساحت یا اضلاع چندضلعی ستون صفر یا مخدوش است',
  POLYGON_INWARD_OFFSET_COLLAPSED: 'ضخامت دیواره باعث فروپاشی فضای داخلی چندضلعی شده است',
  DUPLICATE_STUDIO_ROW_ID: 'شناسه تکراری بین ردیف‌های سفارش در استودیو یافت شد',
  INVALID_ALLOWANCE: 'مقدار اضافه‌سایز پرس، کالیبره CNC یا نوار لبه نامعتبر است',
  INVALID_STATION_CODE: 'کد ایستگاه تولید در مسیر ساخت معتبر نیست',
  INVALID_STORED_DIMENSIONS: 'ابعاد ذخیره‌شده ردیف در استودیو معتبر نیست',
  INVALID_STUDIO_DRAFT: 'ساختار پیش‌نویس استودیو کامل یا معتبر نیست',
  OPTION_DEPENDENCY_MISSING: 'پیش‌نیاز مهندسی یکی از گزینه‌های انتخاب‌شده فعال نیست',
  OPTION_ROW_KIND_INVALID: 'گزینه انتخاب‌شده با نوع ردیف سازگار نیست',
  OPTION_SCHEMA_VERSION_MISMATCH: 'نسخه ساختار گزینه‌های ردیف با نسخه فعلی هم‌خوان نیست',
  OPTION_SCOPE_INVALID: 'دامنه اعمال گزینه (پروژه یا ردیف) معتبر نیست',
  OPTION_UNREGISTERED: 'شناسه گزینه در فهرست مهندسی کارگاه ثبت نشده است',
  OPTION_VALUE_INVALID: 'مقدار واردشده برای یکی از گزینه‌ها خارج از محدوده مجاز است',
  PLATE_EDGE_BANDING_UNSUPPORTED_EDGE: 'نوار لبه روی لبه‌ای تعریف شده که برای این صفحه پشتیبانی نمی‌شود',
  PLATE_EDGE_OVERRIDE_OUT_OF_RANGE: 'مقدار تغییر دستی نوار لبه صفحه خارج از بازه مجاز است',
  DOUBLING_INVALID_SPEC: 'مشخصات دوبل‌کاری قطعه نامعتبر است',
  DOUBLING_EDGE_STRIP_EXCEEDS_WIDTH: 'پهنای تریشه دوبل لبه‌ای با عرض قطعه برابری یا از آن عبور کرده است',
  TRIM_INVALID_SPEC: 'مشخصات قطعه خطی (تاج / پاخور / زیرچراغی) نامعتبر است',
  TRIM_STICK_EXCEEDS_VACUUM_BED: 'طول شاخه وکیوم از طول مفید میز وکیوم کارگاه بیشتر است',
  TRIM_BODY_HEIGHT_NON_POSITIVE: 'ارتفاع کل تاج پس از کسر روتاجی و زیرتاجی برای بدنه کافی نیست',
  TRIM_EXPOSED_UNDERSIDE: 'پیش‌آمدگی تاج جلوتر از یونیت بدون زیرتاجی باعث بازماندن دید زیر تاج می‌شود',
  TRIM_VACUUM_UNDERCUT_SPLIT: 'به‌دلیل پیش‌آمدگی روتاجی/ابزار در وکیوم PVC، قطعات باید جداگانه پرس شوند',
  TRIM_COVER_DEPTH_TOO_SMALL: 'عمق مفید کفی‌پوش زیرکابینت کمتر از ۴۰ میلی‌متر است',
  TRIM_FLANGE_WIDTH_INVALID: 'عرض پله باله لاینر فلت باید بزرگ‌تر از عرض کانال داخلی باشد',
  TRIM_FLANGE_DEPTH_INVALID: 'عمق پله باله لاینر فلت باید کمتر از عمق کل کانال لاینر باشد',
  TRIM_LINER_OUT_OF_BOUNDS: 'موقعیت کانال لاینر از محدوده عمق کفی‌پوش خارج شده است',
  TRIM_LINER_EDGE_CLEARANCE_LOW: 'فاصله کانال لاینر تا لبه کفی‌پوش کمتر از ۱۰ میلی‌متر است',
  TRIM_COVER_WEB_MARGINAL: 'گوشت باقی‌مانده ورق زیر شیار لاینر لب‌مرز است (پیشنهاد ورق ۱۸ یا ۲۵ میل)',
  TRIM_MOLDER_BELOW_MIN_FEED_LENGTH: 'طول قطعه برای تغذیه ایمن دستگاه مولدر یا گندگی کوتاه‌تر از حداقل مجاز است',
  TRIM_MOLDER_EXCEEDS_MAX_WIDTH: 'عرض قطعه از دهانه مجاز دستگاه مولدر کارگاه بیشتر است',
  TRIM_MOLDER_EXCEEDS_MAX_THICKNESS: 'ضخامت قطعه از حداکثر ارتفاع دهانه مولدر و گندگی بیشتر است',
  TRIM_MOLDER_UNKNOWN_CUTTERHEAD: 'کد کله‌فرز انتخاب‌شده در فهرست تیغه‌های مولدر کارگاه ثبت نشده است',
};

export const CONSTRUCTION_METHOD_LABELS_FA: Record<string, string> = {
  AUTO: 'انتخاب خودکار (AUTO)',
  SOLID_MACHINED: 'تراش CNC یکپارچه (SOLID_MACHINED)',
  SOLID_LAMINATED: 'لمینیت ضخیم CNC (SOLID_LAMINATED)',
  '5+3': 'پوسته دولایه ۵+۳',
  '3+3+3': 'پوسته سه‌لایه ۳+۳+۳',
  'Kerf 16+3': 'شیارخور ۱۶+۳ (Kerf)',
  SEGMENTED_FACETED: 'لت‌دار چندوجهی (SEGMENTED_FACETED)',
};

export function formatDfmIssueFa(issue: DfmIssue): TranslatedDfmIssueFa {
  const titleFa = CODE_TITLES_FA[issue.code] ?? 'هشدار کنترل مهندسی تولید';
  const severityFa = issue.severity === 'BLOCKED' ? 'خطای مسدودکننده' : 'هشدار مهندسی';

  switch (issue.code) {
    case 'UNVERIFIED_WORKSHOP_STANDARDS': {
      const labels = extractUncalibratedLabelsFa(issue.message);
      const listText =
        labels.length > 0
          ? `پارامترهای زیر هنوز روی مقادیر پیش‌فرض کارخانه هستند و کالیبراسیون کارگاهی برایشان ثبت نشده است: ${labels.join('، ')}.`
          : 'پارامترهای استاندارد کارگاه هنوز روی مقادیر پیش‌فرض کارخانه هستند و تأیید کارگاهی برایشان ثبت نشده است.';
      return {
        titleFa,
        severityFa,
        detailFa: listText,
        fixFa:
          'برای حذف دائمی این هشدار، در نوار بالای «استودیو درب و نما» روی دکمه زرد «پیش‌فرض کارخانه (DEFAULT)» کلیک کنید تا به «تأیید کارگاهی» تغییر کند؛ یا اگر همین مقادیر پیش‌فرض مورد تأیید است، دکمه «تأیید هشدارها و ادامه ثبت سفارش» را در پایین همین پنجره بزنید.',
      };
    }
    case 'SHEET_LIMIT_MISSING':
      return {
        titleFa,
        severityFa,
        detailFa:
          'ابعاد ورق برای متریال این لایه در استاندارد کارگاه تعریف نشده است.',
        fixFa:
          'در تنظیمات متریال ردیف استودیو، یک متریال استاندارد یا ورق مرجع دارای ابعاد مشخص انتخاب کنید.',
      };
    case 'EXCEEDS_SHEET_LIMIT':
      return {
        titleFa,
        severityFa,
        detailFa:
          'ابعاد برش نهایی این قطعه از ابعاد مفید ورق خام تعریف‌شده بزرگ‌تر است.',
        fixFa:
          'ابعاد قطعه را کاهش دهید، ورق بزرگ‌تر انتخاب کنید، یا قطعه را با درز استاندارد چندتکه کنید.',
      };
    case 'EXCEEDS_CNC_BED_LIMIT':
      return {
        titleFa,
        severityFa,
        detailFa:
          'ابعاد قطعه از محدوده قابل‌ماشین‌کاری میز CNC کارگاه بزرگ‌تر است.',
        fixFa:
          'ابعاد قطعه را در محدوده میز CNC قرار دهید یا آن را به قطعات کوچک‌تر تقسیم کنید.',
      };
    case 'HINGE_GROOVE_INTERFERENCE':
      return {
        titleFa,
        severityFa,
        detailFa:
          'مجموع عمق شیار ابزار روی نما و عمق کاسه لولا در پشت درب، گوشت کافی در مغز ورق باقی نمی‌گذارد یا با پخ لبه تداخل دارد.',
        fixFa:
          'در تب بازرس مهندسی استودیو، ضخامت ورق را افزایش دهید (مثلاً از ۱۸ به ۲۲ یا ۲۵ میلی‌متر) یا عمق شیار ابزار/کاسه لولا را کم کنید.',
      };
    case 'CURVE_INVALID_SPEC':
      return {
        titleFa,
        severityFa,
        detailFa:
          'پارامترهای هندسی قوس (وتر، خیز، شعاع یا طول صاف ابتدا/انتها) با یکدیگر سازگار نیستند.',
        fixFa:
          'در بخش تنظیمات قوس استودیو، مقادیر وتر و خیز یا شعاع را اصلاح کنید تا هندسه قوس معتبر شود.',
      };
    case 'CURVE_MIN_RADIUS':
    case 'RADIUS_BELOW_MATERIAL_MIN':
    case 'CURVE_RADIUS_TOO_SMALL_FOR_SKIN':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.message && issue.code === 'RADIUS_BELOW_MATERIAL_MIN'
            ? `شعاع قوس انتخاب‌شده از حداقل مجاز در استاندارد کارگاه کمتر است (${issue.message}).`
            : 'شعاع قوس انتخاب‌شده از حداقل شعاع مجاز خمش برای این متریال یا ضخامت پوسته تندتر است.',
        fixFa:
          'شعاع قوس را بزرگ‌تر کنید یا از روش ساخت جایگزین مجاز (مانند لمینیت ضخیم CNC، تراش یکپارچه یا لت‌دار چندوجهی) استفاده کنید.',
      };
    case 'SEAM_STAGGER_BELOW_WORKSHOP_MIN':
    case 'SEAM_STAGGER_VIOLATION':
      return {
        titleFa,
        severityFa,
        detailFa:
          'فاصله جابه‌جایی درز بین لایه‌های متوالی پوسته کمتر از حداقل استاندارد (۳۰۰ میلی‌متر) است.',
        fixFa:
          'محل درز لایه‌ها را حداقل ۳۰۰ میلی‌متر نسبت به یکدیگر جابه‌جا کنید یا فاصله قیدها را تنظیم نمایید.',
      };
    case 'SEAM_NO_VALID_STUD':
      return {
        titleFa,
        severityFa,
        detailFa:
          'در محل تلاقی درز پوسته، قید یا ستونک پشتیبان مناسبی قرار نگرفته است.',
        fixFa:
          'فاصله قیدهای کلاف را طوری تنظیم کنید که درز ورق دقیقاً روی مرکز ستونک قرار بگیرد.',
      };
    case 'SEAM_EXCEEDS_USEFUL_SHEET':
      return {
        titleFa,
        severityFa,
        detailFa:
          'طول بازشده پوسته قوس از طول مفید ورق خام بیشتر است.',
        fixFa:
          'تعداد تکه‌های پوسته (درزگیری روی قید) را افزایش دهید یا از ورق با طول بیشتر استفاده کنید.',
      };
    case 'SLOT_THICKNESS_UNVERIFIED':
      return {
        titleFa,
        severityFa,
        detailFa:
          'برای برش شیار فاق‌وزبانه دقیق CNC، ضخامت واقعی ورق هنوز با کولیس اندازه‌گیری و تأیید نشده است.',
        fixFa:
          'ضخامت واقعی ورق را با کولیس اندازه بگیرید و در مشخصات ضخامت متریال ثبت کنید.',
      };
    case 'SLOT_REVALIDATION_REQUIRED':
      return {
        titleFa,
        severityFa,
        detailFa:
          'پس از تغییر تخصیص ورق یا ضخامت، عرض شیارهای مونتاژ CNC نیاز به محاسبه و تأیید مجدد دارد.',
        fixFa:
          'در تب بازرس مهندسی استودیو، بازبینی مجدد اتصالات شیاری را اجرا کنید.',
      };
    case 'FRAME_EXCEEDS_PANEL':
      return {
        titleFa,
        severityFa,
        detailFa:
          'مجموع عرض حاشیه‌های قاب (بالا/پایین یا چپ/راست) از کل عرض یا ارتفاع پنل بیشتر شده است.',
        fixFa:
          'حاشیه‌های قاب را کوچک‌تر کنید یا ابعاد کل درب/پنل را افزایش دهید.',
      };
    case 'OPTION_CONFLICT':
      return {
        titleFa,
        severityFa,
        detailFa:
          'دو ویژگی ناسازگار هم‌زمان برای این ردیف انتخاب شده‌اند (مثلاً شبکه شیشه‌خور هم‌زمان با لوور/زهوار سراسری).',
        fixFa:
          'در تب گزینه‌های استودیو یکی از دو گزینه متضاد را غیرفعال کنید.',
      };
    case 'METHOD_NOT_ALLOWED_FOR_RADIUS':
      return {
        titleFa,
        severityFa,
        detailFa: issue.message || 'روش ساخت انتخاب‌شده با محدودیت شعاع یا متریال در استاندارد کارگاه هم‌خوانی ندارد.',
        fixFa:
          'از دکمه‌های روش جایگزین پیشنهادی (مانند SOLID_LAMINATED، SOLID_MACHINED یا SEGMENTED_FACETED) استفاده کنید یا شعاع گوشه را افزایش دهید.',
      };
    case 'OPEN_BACK_CORNER_FILLET_INVALID':
    case 'FILLET_SUM_EXCEEDS_EDGE':
    case 'THICKNESS_COLLAPSE':
    case 'BULKHEAD_COLLAPSE':
      return {
        titleFa,
        severityFa,
        detailFa: issue.message,
        fixFa:
          'شعاع گوشه‌ها، ضخامت دیواره یا حالت پشت‌باز را طوری اصلاح کنید که اضلاع و فضای داخلی ستون معتبر باقی بماند.',
      };
    case 'REMAINING_WEB_BELOW_MIN':
    case 'REMAINING_WEB_EXHAUSTED':
      return {
        titleFa,
        severityFa,
        detailFa: issue.message || 'ضخامت گوشت باقی‌مانده ورق پس از کسر عمق شیار یا لاینر کمتر از حداقل مجاز است.',
        fixFa:
          'عمق شیار/لاینر نوری را کاهش دهید یا ضخامت ورق پنل/لت را افزایش دهید.',
      };
    case 'BEVEL_INTERFERENCE':
      return {
        titleFa,
        severityFa,
        detailFa: issue.message || 'فاصله عنصر سطحی از لبه فارسی‌بر کمتر از حداقل ایمن برای عمق شیار است.',
        fixFa:
          'فاصله از لبه (offsetMm) را افزایش دهید یا عمق شیار را کمتر کنید.',
      };
    case 'SURFACE_ELEMENT_OUT_OF_BOUNDS':
    case 'SURFACE_ELEMENT_INVALID_REF_EDGE':
    case 'SURFACE_MARGINS_EXCEED_PANEL':
    case 'SURFACE_INVALID_SPEC':
      return {
        titleFa,
        severityFa,
        detailFa: issue.message,
        fixFa: 'مقادیر فاصله و ابعاد را در بخش «حجم مثبت (+) و منفی (−)» اصلاح کنید.',
      };
    case 'FRONT_BACK_THROUGH_COLLISION':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.message ||
          'حفره یا شیار وجه جلو و پشت در یک نقطه هم‌پوشانی دارند و ضخامت ورق را کاملاً سوراخ می‌کنند.',
        fixFa:
          'در بخش حجم مثبت و منفی، موقعیت (X/Y) یکی از حجم‌ها را جابه‌جا کنید، عمق آن‌ها را کاهش دهید، یا ضخامت ورق را بیشتر کنید.',
      };
    case 'FRONT_BACK_THIN_WEB':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.message ||
          'گوشت باقی‌مانده در ناحیه هم‌پوشانی ماشین‌کاری جلو و پشت کمتر از حداقل ایمن کارگاه است.',
        fixFa:
          'عمق حفره/شیار را کمتر کنید یا ورق ضخیم‌تر انتخاب کنید.',
      };
    case 'POSITIVE_VOLUME_OUT_OF_BOUNDS':
    case 'POSITIVE_VOLUME_INVALID_GEOMETRY':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.message ||
          'ابعاد یا موقعیت حجم برجسته (+Z) از محدوده پنل خارج شده یا حاشیه‌ها فضای داخلی را بسته‌اند.',
        fixFa:
          'مختصات، عرض/ارتفاع یا حاشیهٔ قاب را داخل ابعاد پنل تنظیم کنید.',
      };
    case 'POSITIVE_OVER_THROUGH_CUTOUT':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.message ||
          'این حجم مثبت (+Z) روی بخشی از برش عبوری یا پنجرهٔ پنل قرار گرفته است.',
        fixFa:
          'موقعیت حجم برجسته را جابه‌جا کنید یا با طراح مونتاژ مطمئن شوید روی تکیه‌گاه قرار می‌گیرد.',
      };
    case 'TOOL_RADIUS_EXCEEDS_CORNER':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.message ||
          'شعاع گوشهٔ داخلی حفره از شعاع تیغ فرز کارگاه کوچک‌تر است و به‌صورت گرد ماشین‌کاری می‌شود.',
        fixFa:
          'شعاع گوشه را حداقل برابر نصف قطر تیغ CNC تنظیم کنید.',
      };
    case 'POLYGON_NOT_CLOSED':
    case 'POLYGON_SELF_INTERSECTION':
    case 'POLYGON_SELF_INTERSECTING':
    case 'POLYGON_CLOSURE_ERROR':
    case 'COLUMN_INVALID_SPEC':
      return {
        titleFa,
        severityFa,
        detailFa:
          'مختصات یا اضلاع مقطع ستون بسته نشده یا با یکدیگر تقاطع نامعتبر دارند.',
        fixFa:
          'در تنظیمات هندسه ستون استودیو، زوایا و طول اضلاع مقطع ستون را اصلاح کنید.',
      };
    case 'INVALID_DIMENSIONS':
    case 'NON_POSITIVE_CUT_DIMENSION':
    case 'INTERIOR_CLEAR_SPACE_TOO_SMALL':
    case 'NEGATIVE_OR_ZERO_DIMENSION':
      return {
        titleFa,
        severityFa,
        detailFa:
          'یکی از ابعاد ورودی، ضخامت یا فضای خالی داخلی قطعه صفر، منفی یا خارج از محدوده مجاز است.',
        fixFa:
          'طول، عرض، عمق و ضخامت قطعات و ردیف‌های استودیو را بررسی و با اعداد مثبت معتبر اصلاح کنید.',
      };
    case 'LOCK_CONFLICT':
      return {
        titleFa,
        severityFa,
        detailFa:
          'ویرایش یا قید هندسی به یک قطعه یا لایه قفل‌شده برخورد کرده است و امکان تغییر خودکار وجود ندارد.',
        fixFa:
          'قفل قطعه یا لایه مرتبط را در درخت ساختار پروژه باز کنید یا قید متعارض را در تب اتصالات اصلاح نمایید.',
      };
    case 'CONSTRAINT_CYCLE':
    case 'CONSTRAINT_CONFLICT':
    case 'JOINT_CONFLICT':
    case 'MISSING_REFERENCE_PART':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'CONSTRAINT_CYCLE'
            ? 'بین دو یا چند قطعه حلقه قید وابسته ایجاد شده و حلگر پارامتریک نمی‌تواند ترتیب محاسبه را تعیین کند.'
            : issue.code === 'MISSING_REFERENCE_PART'
              ? 'قطعه مرجع معرفی‌شده در قید یا اتصال در ساختار فعلی وجود ندارد.'
              : 'تنظیمات اتصال یا قید بین قطعات با یکدیگر هم‌خوانی ندارند.',
        fixFa:
          'در تب «اتصالات و قیود»، قید یا اتصال متعارض را حذف یا اصلاح کنید یا دکمه «بازگشت به آخرین وضعیت معتبر» را بزنید.',
      };
    case 'PART_COLLISION':
      return {
        titleFa,
        severityFa,
        detailFa:
          'دو یا چند قطعه در فضای سه‌بعدی سازه با هم هم‌پوشانی و تداخل فیزیکی دارند.',
        fixFa:
          'موقعیت یا ابعاد دیواره‌ها، طبقات و جداکننده‌ها را اصلاح کنید تا قطعات با هم برخورد نکنند.',
      };
    case 'PART_OVERRIDE_CONFLICT':
      return {
        titleFa,
        severityFa,
        detailFa:
          'مقدار دستی ثبت‌شده روی یکی از قطعات با ابعاد کلی جدید مجموعه در تعارض است.',
        fixFa:
          'در تب «سازنده زنده»، وضعیت قطعه را به حالت پارامتریک بازگردانید یا مقدار دستی آن را اصلاح کنید.',
      };
    case 'SCHEMA_VERSION_MISMATCH':
    case 'UNSUPPORTED_SCHEMA_VERSION':
    case 'PARAMETRIC_INVALID_SPEC':
      return {
        titleFa,
        severityFa,
        detailFa:
          'ساختار داده یا نسخه فایل پروژه با قالب استاندارد استودیو کاردو سازگار نیست.',
        fixFa:
          'فایل را با نسخه به‌روزرسانی‌شده باز کنید یا مقادیر پایه سازه پارامتریک را دوباره ثبت نمایید.',
      };
    case 'INVALID_FEATURE_SPEC':
      return {
        titleFa,
        severityFa,
        detailFa:
          'پارامترهای هندسی یکی از سوراخ‌ها، برش‌ها یا پنجره‌های روی پنل (ابعاد، مختصات یا رأس‌ها) معتبر نیست.',
        fixFa:
          'در تب «قاب و بوم» (لایه ۵)، مقادیر قطر، عرض، ارتفاع و مختصات المان را با مقادیر مثبت و معتبر اصلاح کنید.',
      };
    case 'FEATURE_OUT_OF_BOUNDS':
      return {
        titleFa,
        severityFa,
        detailFa:
          'مرکز یا محیط سوراخ یا برش تعریف‌شده از لبه‌های برش‌خورده پنل بیرون زده یا در حاشیه ایمن جای نمی‌گیرد.',
        fixFa:
          'در تب «قاب و بوم» (لایه ۵)، مختصات X/Y یا ابعاد سوراخ/برش را طوری تنظیم کنید که کاملاً داخل ابعاد پنل قرار گیرد.',
      };
    case 'TOOL_RADIUS_INFEASIBLE':
      return {
        titleFa,
        severityFa,
        detailFa:
          'شعاع قوس گوشه یا قطر برش انتخاب‌شده با حداقل قطر ابزار فرز CNC کارگاه قابل اجرا نیست.',
        fixFa:
          'شعاع گوشه یا قطر سوراخ را افزایش دهید یا از تیغه CNC با قطر کوچک‌تر در تنظیمات پروژه استفاده کنید.',
      };
    case 'BLIND_DEPTH_EXCEEDS_THICKNESS':
      return {
        titleFa,
        severityFa,
        detailFa:
          'عمق برش غیرعبوری (کور) واردشده از ضخامت کل ورق بیشتر یا مساوی آن است و باعث سوراخ‌شدن کامل پنل می‌شود.',
        fixFa:
          'عمق برش غیرعبوری را کمتر از ضخامت ورق و با حفظ گوشت باقی‌مانده ایمن تنظیم کنید یا حالت را روی برش عبوری قرار دهید.',
      };
    case 'CORNER_MODIFIERS_EXCEED_EDGE':
      return {
        titleFa,
        severityFa,
        detailFa:
          'مجموع طول پخ، گردی یا برش‌های دو گوشه مجاور روی یک ضلع از کل طول آن ضلع پنل بیشتر شده است.',
        fixFa:
          'اندازه پخ، گردی یا برش گوشه را در تب «قاب و بوم» (لایه ۵) کاهش دهید تا با یکدیگر تداخل نداشته باشند.',
      };
    case 'FEATURE_GROOVE_COLLISION':
      return {
        titleFa,
        severityFa,
        detailFa:
          'محل سوراخ یا برش تعریف‌شده با مسیر شیار قاب یا شیار پشت‌کار در آن ناحیه تداخل دارد.',
        fixFa:
          'مختصات سوراخ/برش را جابه‌جا کنید یا حاشیه قاب/عمق شیار را طوری تنظیم کنید که هم‌پوشانی نداشته باشند.',
      };
    case 'HOLE_OUT_OF_BOUNDS':
    case 'RECT_OUT_OF_BOUNDS':
    case 'CORNER_MODIFIER_EXCEEDS_EDGE':
    case 'POLYGON_OUT_OF_BOUNDS':
    case 'POLYGON_INVALID':
      return {
        titleFa,
        severityFa,
        detailFa:
          'برش، سوراخ، چندضلعی یا تغییر گوشه از ابعاد پنل خارج شده یا هندسه بسته/معتبری ندارد.',
        fixFa:
          'در تب «قاب و بوم» (لایه ۵)، مختصات، ابعاد و شعاع/پخ گوشه را درون محدوده پنل تنظیم کنید.',
      };
    case 'FEATURE_TOOL_LIMIT':
    case 'FEATURE_REMAINING_WEB':
    case 'OPPOSING_FACE_COLLISION':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'OPPOSING_FACE_COLLISION'
            ? 'ماشین‌کاری روی سطح جلو و پشت در یک ناحیه تداخل دارد و ورق را سوراخ یا تضعیف می‌کند.'
            : issue.code === 'FEATURE_TOOL_LIMIT'
              ? 'قطر سوراخ یا شعاع برش از حداقل قطر تیغه CNC مجاز کمتر است.'
              : 'ضخامت گوشت باقی‌مانده ورق زیر حفره یا برش غیرعبوری کمتر از حداقل ایمن کارگاه است.',
        fixFa:
          'عمق ماشین‌کاری را کاهش دهید، ضخامت ورق را افزایش دهید یا محل برش روی و پشت را جابه‌جا کنید.',
      };
    case 'UNSUPPORTED_EXPORTER_OPERATION':
      return {
        titleFa,
        severityFa,
        detailFa:
          'یکی از عملیات ماشین‌کاری تعریف‌شده در لیست عملیات پشتیبانی‌شده دستگاه CNC کارگاه وجود ندارد.',
        fixFa:
          'نوع عملیات سطحی را به عملیات مجاز تغییر دهید یا قابلیت خروجی دستگاه را در تنظیمات کارگاه ثبت کنید.',
      };
    case 'EXCEEDS_VACUUM_BED_LIMIT':
      return {
        titleFa,
        severityFa,
        detailFa:
          'ابعاد قطعه وکیوم/ممبران (همراه با اضافه‌سایز هر لبه) از ظرفیت میز وکیوم کارگاه بیشتر است.',
        fixFa:
          'ابعاد قطعه را کوچک‌تر کنید، قابلیت چرخش را بررسی نمایید یا قطعه را چندتکه بسازید.',
      };
    case 'VACUUM_BED_LIMIT_MISSING':
    case 'CNC_BED_LIMIT_MISSING':
    case 'INSUFFICIENT_WORKSHOP_DATA':
      return {
        titleFa,
        severityFa,
        detailFa:
          'حداقل ابعاد میز کارگاه (وکیوم یا CNC) در تنظیمات مهندسی کارگاه وارد نشده است.',
        fixFa:
          'از نوار بالا پنجره «تنظیمات مهندسی» را باز کرده و ابعاد میز کارگاه را ثبت کنید.',
      };
    case 'UNRESOLVED_MATERIAL_PROFILE':
      return {
        titleFa,
        severityFa,
        detailFa:
          'متریال انتخاب‌شده در بانک متریال کارگاه شناسایی نشد و نمی‌تواند به‌صورت خودکار جایگزین شود.',
        fixFa:
          'از انتخابگر متریال یک ورق معتبر و تطبیق‌یافته از لیست متریال‌های کارگاه انتخاب کنید.',
      };
    case 'MATERIAL_THICKNESS_MISMATCH':
    case 'INCOMPATIBLE_MATERIAL_THICKNESS':
      return {
        titleFa,
        severityFa,
        detailFa:
          'ضخامت قطعه با ضخامت‌های مجاز تعریف‌شده برای متریال انتخابی هم‌خوانی ندارد.',
        fixFa:
          'ضخامت قطعه را با ضخامت استاندارد متریال یکسان کنید یا متریال با ضخامت مناسب برگزینید.',
      };
    case 'BACK_PANEL_MANUAL_OPS_REMOVED':
      return {
        titleFa,
        severityFa,
        detailFa:
          'با تغییر حالت پشت‌کار به «بدون پشت‌کار»، عملیات دستی ثبت‌شده روی قطعه پشتی حذف خواهند شد.',
        fixFa:
          'در صورت نیاز به حفظ عملیات دستی، حالت پشت‌کار را روی توکار، روکار یا شیاردار قرار دهید.',
      };
    case 'CANVAS_DIVIDERS_EXCEED_SPAN':
    case 'CANVAS_MARGINS_EXCEED_FACE':
    case 'CANVAS_ZONES_OVERFLOW':
    case 'CANVAS_OUT_OF_BOUNDS':
      return {
        titleFa,
        severityFa,
        detailFa:
          'جمع حاشیه‌ها، جداکننده‌ها یا ابعاد ثابت نواحی در قاب و بوم از اندازه مفید پنل بیشتر شده است.',
        fixFa:
          'در تب «قاب و بوم» مقدار حاشیه‌های چهار طرف یا ضخامت قید جداکننده را کاهش دهید و حداقل یک ناحیه شناور باقی بگذارید.',
      };
    case 'CANVAS_INVALID_SPEC':
    case 'CANVAS_SYMMETRY_ASYMMETRIC_MARGINS':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'CANVAS_SYMMETRY_ASYMMETRIC_MARGINS'
            ? 'حالت تقارن قاب فعال است اما مقادیر حاشیه بالا/پایین یا چپ/راست با هم برابر نیستند.'
            : 'تعریف ساختار قاب، تقسیم‌بندی یا نواحی بوم روی این سطح معتبر نیست.',
        fixFa:
          issue.code === 'CANVAS_SYMMETRY_ASYMMETRIC_MARGINS'
            ? 'حاشیه‌های متناظر را برابر کنید یا گزینه تقارن قاب را در تب «قاب و بوم» خاموش نمایید.'
            : 'تنظیمات نواحی بوم را بررسی کرده یا یک الگوی استاندارد از بخش الگوها اعمال کنید.',
      };
    case 'FLUTED_OUT_OF_BOUNDS':
    case 'GLASS_CUTOUT_PANEL_TOO_SMALL':
    case 'CORNER_RADIUS_EXCEEDS_PANEL':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'FLUTED_OUT_OF_BOUNDS'
            ? 'شروع یا حاشیه شیارهای فلوت از محدوده ایمن پنل خارج شده است.'
            : issue.code === 'GLASS_CUTOUT_PANEL_TOO_SMALL'
              ? 'اندازه ناحیه شیشه‌خور پس از کسر قاب از حداقل ابعاد قابل ساخت کمتر شده است.'
              : 'شعاع گردی گوشه از نصف کوتاه‌ترین ضلع پنل یا کلاف بزرگ‌تر است.',
        fixFa:
          'در تب «قاب و بوم»، حاشیه‌ها، ابعاد ناحیه یا شعاع گوشه را متناسب با ابعاد پنل کوچک‌تر کنید.',
      };
    case 'BEND_DIRECTION_INCOMPATIBLE':
    case 'GRAIN_ORIENTATION_INCOMPATIBLE':
    case 'MATERIAL_NOT_BENDABLE':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'MATERIAL_NOT_BENDABLE'
            ? 'متریال انتخاب‌شده برای ساخت قوس یا ستون خم قابلیت خمش‌پذیری ندارد.'
            : 'جهت راه چوب یا راستای خمش با ضخامت و نوع ورق انتخاب‌شده سازگار نیست.',
        fixFa:
          'متریال قابل خمش مناسب انتخاب کنید یا جهت راه ورق و روش ساخت را در بخش تنظیمات قوس اصلاح نمایید.',
      };
    case 'CURVE_CHORD_EXCEEDS_DIAMETER':
    case 'CURVE_PANEL_LENGTH_TOO_SHORT':
    case 'INVALID_SKIN_SPEC':
    case 'KERF_PITCH_TOO_TIGHT':
    case 'RADIUS_BELOW_SKIN_STACK':
    case 'INVALID_SEAM_POLICY':
    case 'SEAM_PLACEMENT_INFEASIBLE':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'CURVE_CHORD_EXCEEDS_DIAMETER'
            ? 'طول دهانه مستقیم از قطر دایره متناظر (دو برابر شعاع) بزرگ‌تر است و چنین قوسی هندسی ندارد.'
            : issue.code === 'KERF_PITCH_TOO_TIGHT'
              ? 'فاصله بین شیارهای پشت‌کار برای خمش کِرف کمتر از حداقل مجاز کارگاه است و خطر شکستگی دارد.'
              : issue.code === 'RADIUS_BELOW_SKIN_STACK'
                ? 'شعاع قوس نسبت به مجموع ضخامت لایه‌های روکش بیش از حد تند است.'
                : issue.code === 'SEAM_PLACEMENT_INFEASIBLE' || issue.code === 'INVALID_SEAM_POLICY'
                  ? 'چینش درز لایه‌های پوسته با موقعیت قیدهای عمودی و حداقل فاصله استاندارد هم‌خوان نیست.'
                  : 'مشخصات هندسی، طول یا لایه‌بندی پوسته قوس با قواعد تولید سازگار نیست.',
        fixFa:
          'در تب «ستون و قوس» شعاع، طول دهانه یا روش ساخت پوسته را اصلاح کنید و جابه‌جایی درز روی قیدها را بازبینی نمایید.',
      };
    case 'CHAMFER_SUM_EXCEEDS_EDGE':
    case 'COLUMN_CAP_EXCEEDS_HEIGHT':
    case 'COLUMN_PLATE_Z_OVERLAP':
    case 'JOINT_DEDUCTION_NON_POSITIVE':
    case 'MANUAL_LOCK_WIDTH_EXHAUSTED':
    case 'MITER_ANGLE_INFEASIBLE':
    case 'POLYGON_DEGENERATE':
    case 'POLYGON_INWARD_OFFSET_COLLAPSED':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'COLUMN_CAP_EXCEEDS_HEIGHT' || issue.code === 'COLUMN_PLATE_Z_OVERLAP'
            ? 'ضخامت یا تراز ارتفاعی صفحات بالا، پایین یا قیدهای داخلی ستون با یکدیگر یا با ارتفاع کل تداخل دارد.'
            : issue.code === 'MANUAL_LOCK_WIDTH_EXHAUSTED'
              ? 'جمع عرض لت‌های قفل‌شده از عرض کل تعریف‌شده ستون بیشتر شده و برای لت‌های آزاد فضایی نمانده است.'
              : issue.code === 'JOINT_DEDUCTION_NON_POSITIVE' || issue.code === 'MITER_ANGLE_INFEASIBLE'
                ? 'کسر اتصال یا زاویه فارسی‌بر بین لت‌ها باعث صفر یا منفی‌شدن عرض برش یا زاویه غیرقابل اجرا شده است.'
                : 'هندسه چندضلعی، پخ گوشه‌ها یا ضخامت دیواره ستون فضای مفید داخلی را از بین برده است.',
        fixFa:
          'در تب «ستون و قوس» یا «اتصالات و قیود»، عرض لت‌ها، زاویه پخ، ضخامت صفحات و کسر اتصال‌ها را متناسب با ابعاد کل تنظیم کنید.',
      };
    case 'DUPLICATE_STUDIO_ROW_ID':
    case 'INVALID_ALLOWANCE':
    case 'INVALID_STATION_CODE':
    case 'INVALID_STORED_DIMENSIONS':
    case 'INVALID_STUDIO_DRAFT':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'INVALID_ALLOWANCE'
            ? 'مقدار اضافه‌سایز پرس، کالیبره CNC یا ضخامت نوار لبه منفی یا خارج از بازه مجاز است.'
            : issue.code === 'INVALID_STATION_CODE'
              ? 'در مسیر ساخت سفارشی کد ایستگاه نامعتبر ثبت شده است.'
              : 'اطلاعات ابعادی یا شناسه‌های ردیف در پیش‌نویس استودیو ناسازگار است.',
        fixFa:
          'مقادیر ابعاد و اضافه‌سایزهای نوار بالا یا جدول قطعات را با اعداد مثبت و معتبر اصلاح کنید.',
      };
    case 'OPTION_DEPENDENCY_MISSING':
    case 'OPTION_ROW_KIND_INVALID':
    case 'OPTION_SCHEMA_VERSION_MISMATCH':
    case 'OPTION_SCOPE_INVALID':
    case 'OPTION_UNREGISTERED':
    case 'OPTION_VALUE_INVALID':
    case 'PLATE_EDGE_BANDING_UNSUPPORTED_EDGE':
    case 'PLATE_EDGE_OVERRIDE_OUT_OF_RANGE':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'PLATE_EDGE_BANDING_UNSUPPORTED_EDGE' || issue.code === 'PLATE_EDGE_OVERRIDE_OUT_OF_RANGE'
            ? 'تنظیم نوار لبه روی صفحه بالا یا پایین ستون برای لبه غیرمجاز یا با ضخامت نامعتبر ثبت شده است.'
            : 'یکی از گزینه‌های مهندسی انتخاب‌شده (یا مقدار/پیش‌نیاز آن) با نوع ردیف و قوانین کارگاه هم‌خوان نیست.',
        fixFa:
          'در تب «گزینه‌ها» یا مدیر صفحات ستون، مقدار یا نوار لبه مرتبط را به مقدار مجاز بازگردانید یا بازنشانی کنید.',
      };
    case 'COMPOSITE_PROJECT_INVALID_SPEC':
    case 'CONFLICTING_GROUP_INTEGRITY_MODE':
    case 'CONFLICTING_GROUP_MITER_TIMING':
    case 'INVALID_STATION_ORDER':
    case 'MONOLITHIC_BLANK_NON_ADJACENT':
    case 'MONOLITHIC_BLANK_SPEC_MISMATCH':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'INVALID_STATION_ORDER'
            ? 'ترتیب ایستگاه‌های مسیر ساخت با توالی فیزیکی فرآیندهای کارگاه (مانند روکش، فارسی‌بر و رنگ) هم‌خوان نیست.'
            : issue.code === 'COMPOSITE_PROJECT_INVALID_SPEC'
              ? 'ساختار زیرردیف‌ها در پروژه ترکیبی کامل یا معتبر نیست.'
              : 'لت‌های عضو یک گروه تولیدی یا بلانک یکپارچه باید مجاور هم بوده و مشخصات متریال، ضخامت، یکپارچگی و زمان فارسی‌بر یکسان داشته باشند.',
        fixFa:
          'در جدول درختی لت‌ها، لت‌های هم‌گروه را یکدست کنید یا مسیر ساخت را مطابق توالی استاندارد کارگاه اصلاح نمایید.',
      };
    case 'DOUBLING_INVALID_SPEC':
    case 'DOUBLING_EDGE_STRIP_EXCEEDS_WIDTH':
      return {
        titleFa,
        severityFa,
        detailFa:
          issue.code === 'DOUBLING_EDGE_STRIP_EXCEEDS_WIDTH'
            ? 'پهنای تریشه دوبل لبه‌ای با کل عرض قطعه برابر یا بزرگ‌تر است؛ در این حالت دوبل سرتاسری (FULL_LAMINATION) به‌صرفه‌تر و اصولی‌تر است.'
            : 'تنظیمات دوبل‌کاری (تعداد لایه‌ها، ضخامت یا عرض تریشه) معتبر نیست.',
        fixFa:
          'در پنل ویژگی‌های دوبل‌کاری، عرض تریشه را کوچک‌تر از عرض قطعه بگذارید یا حالت دوبل سرتاسری را انتخاب کنید.',
      };
    case 'TRIM_INVALID_SPEC':
    case 'TRIM_STICK_EXCEEDS_VACUUM_BED':
    case 'TRIM_BODY_HEIGHT_NON_POSITIVE':
    case 'TRIM_EXPOSED_UNDERSIDE':
    case 'TRIM_VACUUM_UNDERCUT_SPLIT':
    case 'TRIM_COVER_DEPTH_TOO_SMALL':
    case 'TRIM_FLANGE_WIDTH_INVALID':
    case 'TRIM_FLANGE_DEPTH_INVALID':
    case 'TRIM_LINER_OUT_OF_BOUNDS':
    case 'TRIM_LINER_EDGE_CLEARANCE_LOW':
    case 'TRIM_COVER_WEB_MARGINAL':
    case 'TRIM_MOLDER_BELOW_MIN_FEED_LENGTH':
    case 'TRIM_MOLDER_EXCEEDS_MAX_WIDTH':
    case 'TRIM_MOLDER_EXCEEDS_MAX_THICKNESS':
    case 'TRIM_MOLDER_UNKNOWN_CUTTERHEAD': {
      const detailMap: Record<string, string> = {
        TRIM_INVALID_SPEC: 'ساختار ورودی یا متراژ شاخه‌های قطعه خطی کامل یا معتبر نیست.',
        TRIM_STICK_EXCEEDS_VACUUM_BED: 'طول شاخه انتخابی برای روکش وکیوم PVC از طول مفید میز وکیوم کارگاه بزرگ‌تر است.',
        TRIM_BODY_HEIGHT_NON_POSITIVE: 'در حالت مبنای ارتفاع کل (OVERALL_FACE)، کسر ضخامت روتاجی و زیرتاجی عملاً ارتفاع برش بدنه اصلی را از بین برده است.',
        TRIM_EXPOSED_UNDERSIDE: 'آفست جلوآمدن تاج از لبه یونیت (+mm) بدون داشتن زیرتاجی یا پشت‌تاجی زیرین باعث دید باز در زیر تاج می‌شود.',
        TRIM_VACUUM_UNDERCUT_SPLIT: 'به‌علت وجود پیش‌آمدگی روتاجی یا زاویه آندرکات، امکان وکیوم یک‌تکه پس از مونتاژ وجود ندارد و قطعات به‌صورت مجزا وکیوم سپس در ایستگاه ASSM مونتاژ می‌شوند.',
        TRIM_COVER_DEPTH_TOO_SMALL: 'عمق مفید کفی‌پوش زیرکابینت پس از کسر عقب‌نشینی پشت از ۴۰ میلی‌متر کمتر شده است.',
        TRIM_FLANGE_WIDTH_INVALID: 'پهنای پله بیرونی (Flange) در شیار فلت دوپله باید از پهنای کانال داخلی لاینر بیشتر باشد.',
        TRIM_FLANGE_DEPTH_INVALID: 'عمق پله بیرونی (Flange) باید از عمق کل شیار لاینر کمتر باشد.',
        TRIM_LINER_OUT_OF_BOUNDS: 'موقعیت کانال لاینر از جلو یا پشت از محدوده عمق پنل کفی‌پوش بیرون زده است.',
        TRIM_LINER_EDGE_CLEARANCE_LOW: 'فاصله شیار لاینر تا لبه جلو یا عقب کفی‌پوش کمتر از ۱۰ میلی‌متر است و ریسک شکست لبه دارد.',
        TRIM_COVER_WEB_MARGINAL: 'پس از کسر عمق شیار لاینر روی ورق ۱۶ میل، تنها حدود ۴ میلی‌متر گوشت باقی می‌ماند.',
        TRIM_MOLDER_BELOW_MIN_FEED_LENGTH: 'تغذیه قطعات کوتاه‌تر از حداقل استاندارد (معمولاً ۴۰۰mm) در دستگاه مولدر و گندگی خطرناک و خارج از تلرانس غلتک‌های تغذیه است.',
        TRIM_MOLDER_EXCEEDS_MAX_WIDTH: 'پهنای این پروفیل (مثلاً کفی‌پوش عریض) از حداکثر عرض کارگیر دستگاه مولدر کارگاه بیشتر است و باید با ورق و CNC ساخته شود.',
        TRIM_MOLDER_EXCEEDS_MAX_THICKNESS: 'ضخامت قطعه از حداکثر ارتفاع دهانه گندگی/مولدر عبور کرده است.',
        TRIM_MOLDER_UNKNOWN_CUTTERHEAD: 'کد تیغه واردشده در کاتالوگ استاندارد کله‌فرزهای مولدر کارگاه یافت نشد.',
      };
      const fixMap: Record<string, string> = {
        TRIM_STICK_EXCEEDS_VACUUM_BED: 'طول شاخه را مطابق سقف میز وکیوم کاهش دهید یا فیلد طول ترجیحی را خالی بگذارید تا موتور خودکار شاخه‌بندی کند.',
        TRIM_BODY_HEIGHT_NON_POSITIVE: 'ارتفاع کل نما را افزایش دهید یا مبنای اندازه را روی «ارتفاع بدنه اصلی» بگذارید.',
        TRIM_EXPOSED_UNDERSIDE: 'زیرتاجی (نوار جداگانه یا L یکپارچه) را فعال کنید یا آفست را روی ۰ یا عقب‌نشینی منفی تنظیم نمایید.',
        TRIM_VACUUM_UNDERCUT_SPLIT: 'این مسیر تولید عادی وکیوم است؛ در ایستگاه ASSM پس از وکیوم قطعات را چسب‌کاری و مونتاژ کنید یا پوشش را روی رنگ پلی‌اورتان بگذارید.',
        TRIM_COVER_WEB_MARGINAL: 'برای استحکام بهتر، ضخامت کفی‌پوش را به ۱۸ یا ۲۵ میلی‌متر تغییر دهید یا لاینر کم‌عمق‌تر (۸–۱۰ میل) انتخاب کنید.',
        TRIM_MOLDER_BELOW_MIN_FEED_LENGTH: 'طول قطعه را به حداقل طول تغذیه ایمن دستگاه برسانید یا چند تکه را یک‌پارچه مولدر زده و پس از آن برش اره بزنید.',
        TRIM_MOLDER_EXCEEDS_MAX_WIDTH: 'روش تولید را از «مولدر و گندگی» به «تولید از ورق + CNC» تغییر دهید یا عرض پروفیل را در حد دهانه مولدر کاهش دهید.',
        TRIM_MOLDER_EXCEEDS_MAX_THICKNESS: 'ضخامت نهایی را کاهش دهید یا از دو قطعه مجزای مولدر با چسب‌کاری استفاده کنید.',
        TRIM_MOLDER_UNKNOWN_CUTTERHEAD: 'یکی از کدهای استاندارد کله‌فرز مولدر را از فهرست انتخاب کنید یا تیغه سفارشی را در تنظیمات کارگاه ثبت نمایید.',
      };
      return {
        titleFa,
        severityFa,
        detailFa: detailMap[issue.code] ?? 'تنظیمات مهندسی قطعه خطی نیازمند اصلاح است.',
        fixFa:
          fixMap[issue.code] ??
          'در پنل سمت چپ (پیکربندی تاج، پاخور و زیرچراغی) مقادیر ابعاد، لاینر و پروفیل را بررسی و اصلاح کنید.',
      };
    }
    case 'NO_ACTIVE_MACHINE':
    case 'BELOW_CNC_MIN_SIZE':
    case 'EXCEEDS_CNC_MAX_THICKNESS':
    case 'BELOW_VACUUM_MIN_SIZE':
    case 'EXCEEDS_VACUUM_MAX_THICKNESS':
    case 'EXCEEDS_VENEER_PRESS_LIMIT':
    case 'BELOW_VENEER_PRESS_MIN_SIZE':
    case 'EXCEEDS_VENEER_PRESS_MAX_THICKNESS':
    case 'EXCEEDS_PAINT_BOOTH_LIMIT':
    case 'EXCEEDS_PAINT_BOOTH_MAX_THICKNESS':
    case 'EXCEEDS_SAW_MAX_CUT_LENGTH':
    case 'BELOW_SAW_MIN_STRIP_WIDTH':
    case 'BELOW_EDGE_BANDER_MIN_DIM':
    case 'EXCEEDS_EDGE_BANDER_MAX_THICKNESS':
    case 'BELOW_EDGE_BANDER_MIN_THICKNESS':
    case 'EXCEEDS_EDGE_BANDER_MAX_TAPE': {
      const detailMap: Record<string, string> = {
        NO_ACTIVE_MACHINE: 'دستگاه‌های ثبت‌شده برای این ایستگاه همگی غیرفعال شده‌اند و هیچ میز فعالی برای اجرای قطعه وجود ندارد.',
        BELOW_CNC_MIN_SIZE: 'ابعاد قطعه از حداقل ابعاد قابل مهار روی میزهای CNC فعال کارگاه کوچک‌تر است.',
        EXCEEDS_CNC_MAX_THICKNESS: 'ضخامت قطعه از حداکثر ارتفاع کارگیر (Z) دستگاه‌های CNC فعال کارگاه بیشتر است.',
        BELOW_VACUUM_MIN_SIZE: 'ابعاد قطعه از حداقل مجاز میز وکیوم کارگاه کوچک‌تر است.',
        EXCEEDS_VACUUM_MAX_THICKNESS: 'ضخامت قطعه از حداکثر کارگیر میز وکیوم کارگاه بیشتر است.',
        EXCEEDS_VENEER_PRESS_LIMIT: 'ابعاد قطعه به‌همراه اضافه‌سایز روکش از ظرفیت میز پرس‌های روکش فعال کارگاه بزرگ‌تر است.',
        BELOW_VENEER_PRESS_MIN_SIZE: 'ابعاد قطعه از حداقل ابعاد قابل پرس روی دستگاه‌های روکش کارگاه کوچک‌تر است.',
        EXCEEDS_VENEER_PRESS_MAX_THICKNESS: 'ضخامت قطعه از حداکثر دهانه پرس روکش کارگاه بیشتر است.',
        EXCEEDS_PAINT_BOOTH_LIMIT: 'ابعاد قطعه از ظرفیت کابین رنگ فعال کارگاه بزرگ‌تر است.',
        EXCEEDS_PAINT_BOOTH_MAX_THICKNESS: 'ضخامت قطعه از حد مجاز کابین رنگ کارگاه بیشتر است.',
        EXCEEDS_SAW_MAX_CUT_LENGTH: 'طول یا عرض برش قطعه از حداکثر کورس اره پنل‌بر کارگاه بزرگ‌تر است.',
        BELOW_SAW_MIN_STRIP_WIDTH: 'پهنای برش از حداقل عرض ایمن نواربری در اره پنل‌بر کمتر است.',
        BELOW_EDGE_BANDER_MIN_DIM: 'طول یا عرض قطعه از حداقل ابعاد قابل تغذیه در دستگاه لبه‌چسبان کارگاه کمتر است.',
        EXCEEDS_EDGE_BANDER_MAX_THICKNESS: 'ضخامت قطعه از حداکثر کارگیر دستگاه لبه‌چسبان کارگاه بیشتر است.',
        BELOW_EDGE_BANDER_MIN_THICKNESS: 'ضخامت قطعه از حداقل مجاز دستگاه لبه‌چسبان کارگاه کمتر است.',
        EXCEEDS_EDGE_BANDER_MAX_TAPE: 'ضخامت نوار لبه انتخاب‌شده از حداکثر ضخامت قابل اجرا توسط دستگاه لبه‌چسبان بیشتر است.',
      };
      const fixMap: Record<string, string> = {
        NO_ACTIVE_MACHINE: 'در صفحه «تنظیمات ← محدودیت‌های کارگاه و دستگاه‌ها»، حداقل یک دستگاه مناسب را فعال کنید.',
        EXCEEDS_SAW_MAX_CUT_LENGTH: 'ابعاد قطعه را کوچک‌تر کنید، درز مونتاژی اضافه نمایید یا ظرفیت اره را در تنظیمات کارگاه بررسی کنید.',
        BELOW_SAW_MIN_STRIP_WIDTH: 'عرض قطعه را افزایش دهید یا برش را با قید موقت/دوبل انجام دهید.',
        BELOW_EDGE_BANDER_MIN_DIM: 'قطعه را به‌صورت بلانک بزرگ‌تر برش داده سپس پس از نوارکاری تقسیم کنید یا نوار لبه این لبه را حذف نمایید.',
      };
      return {
        titleFa,
        severityFa,
        detailFa: detailMap[issue.code] ?? 'پارامترهای قطعه با محدودیت دستگاه‌های ثبت‌شده کارگاه سازگار نیست.',
        fixFa:
          fixMap[issue.code] ??
          'ابعاد قطعه یا لیست دستگاه‌ها و محدودیت‌ها را در «تنظیمات ← محدودیت‌های کارگاه و دستگاه‌ها» بررسی و اصلاح کنید.',
      };
    }
    default:
      return {
        titleFa,
        severityFa,
        detailFa: 'یکی از پارامترهای مهندسی این بخش نیازمند بازبینی با استانداردهای کارگاه است.',
        fixFa:
          'در «استودیو درب و نما» تب کنترل مهندسی (DFM) را باز کرده و پارامتر مرتبط را اصلاح یا تأیید نمایید.',
      };
  }
}
