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
        fixFa:
          'مختصات، حاشیه‌ها و جهت/لبه مرجع عنصر سطحی را درون ابعاد پنل اصلاح کنید.',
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
      return {
        titleFa,
        severityFa,
        detailFa:
          'یکی از ابعاد ورودی یا فضای خالی داخلی قطعه صفر، منفی یا خارج از محدوده مجاز است.',
        fixFa:
          'طول، عرض و ضخامت ردیف‌های استودیو را بررسی و با اعداد مثبت معتبر اصلاح کنید.',
      };
    default:
      return {
        titleFa,
        severityFa,
        detailFa: issue.message,
        fixFa:
          'در «استودیو درب و نما» تب کنترل مهندسی (DFM) را باز کرده و پارامتر مرتبط را اصلاح یا تأیید نمایید.',
      };
  }
}
