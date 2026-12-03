/**
 * کاتالوگ تصویری آرشام دکور — مدل‌های درب/نمای کابینت استخراج‌شده از
 * https://arshamdecor.com/cabinet/ برای استفاده در گام دوم سفارش (طراحی با کتابخانه).
 *
 * هر ورودی به یک الگوی موجود کاردو (baseCode) وصل می‌شود تا پیش‌نمایش پارامتریک،
 * DXF و برگهٔ عملیات از همان هندسهٔ کاردو ساخته شوند. تصویر کارت، تصویر «تک‌درب»
 * (یا بازسازی نمایشی آن) است؛ عکس آشپزخانهٔ مرجع در referenceImages حفظ می‌شود.
 *
 * منبع: REFERENCE_IMAGE (عکس پروژهٔ آرشام دکور) — بازتوزیع تصویر خام مجاز نیست؛
 * فقط لینک مرجع در نرم‌افزار نگه داشته می‌شود.
 */
import type { FacadeStyle, ParamValue, ProductFamily } from "./design-library/types";

export type ArshamImageStatus =
  | "OBSERVED_SINGLE_DOOR" // تصویر تک‌درب مستقیم در عکس دیده شد
  | "RECONSTRUCTED_DISPLAY" // بازسازی نمایشی از عکس مرجع
  | "REVIEW_PENDING"; // نیازمند بازبینی (علت در reviewNote)

export interface ArshamCatalogEntry {
  code: string;
  baseCode: string;
  nameFa: string;
  family: ProductFamily;
  style: FacadeStyle;
  /** تصویر تک‌قطعهٔ کارت (مسیر عمومی یا URL). در صورت نبود، از referenceImages[0] استفاده می‌شود. */
  image?: string;
  imageStatus: ArshamImageStatus;
  /** عکس‌های آشپزخانهٔ مرجع (پروژه) */
  referenceImages: string[];
  /** صفحهٔ پروژهٔ منبع */
  sourceUrl: string;
  tags: string[];
  description: string;
  params?: Record<string, ParamValue>;
  reviewNote?: string;
  /** مشخصات قابل مشاهده (برای شناسنامه) */
  observedSpecs?: string[];
}

const M = (u: string) => u;

export const ARSHAM_CATALOG: ArshamCatalogEntry[] = [
  {
    code: "ARSHAM-MOD-FLAT-HIGLOSS-WHITE",
    baseCode: "KD-DOOR-FLAT",
    nameFa: "درب تخت های‌گلاس سفید براق (مدرن)",
    family: "CABINET",
    style: "FLAT",
    // image: "/arsham/arsham-mod-flat-higloss-white.png", // بازسازی نمایشی — تصویر تولید نشد (موجودی ناکافی)؛ کارت از پیش‌نمایش هندسی کاردو استفاده می‌کند
    imageStatus: "RECONSTRUCTED_DISPLAY",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/06/white-polished-cabinet-9.jpeg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/modern-cabinet/glass-cabinet/",
    tags: ["مدرن", "های گلاس", "تخت", "سفید"],
    description: "نمای تخت براق بدون قاب؛ جنس های‌گلاس/پلی‌گلاس.",
    params: { glossLevel: "HIGH_GLOSS" },
    observedSpecs: ["قاب: ندارد (تخت)", "سطح: براق اکریلیکی", "جهت رگه: عمودی"],
    reviewNote: "تصویر کارت بازسازی نمایشی است؛ عکس مرجع نگه داشته شده.",
  },
  {
    code: "ARSHAM-MOD-FLAT-TWOTONE-BLACKBROWN",
    baseCode: "KD-DOOR-FLAT",
    nameFa: "درب تخت دو رنگ مشکی-قهوه‌ای (مدرن)",
    family: "CABINET",
    style: "FLAT",
    imageStatus: "REVIEW_PENDING",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/09/cabinet1403-min-scaled.jpg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/modern-cabinet/",
    tags: ["مدرن", "دو رنگ", "تخت"],
    description: "نمای تخت دو رنگ؛ تفاوت رنگ به‌تنهایی مدل جدید نمی‌سازد.",
    observedSpecs: ["قاب: ندارد (تخت)", "دو رنگ: مشکی + قهوه‌ای"],
    reviewNote: "فقط یک لنگهٔ کامل در عکس آشپزخانه قابل تشخیص نبود؛ نیازمند بازبینی.",
  },
  {
    code: "ARSHAM-MOD-GROOVE-V-MDF",
    baseCode: "KD-DOOR-GROOVE-V",
    nameFa: "درب شیاردار عمودی ام‌دی‌اف (مدرن)",
    family: "CABINET",
    style: "GROOVE_V",
    // image: "/arsham/arsham-mod-groove-v-mdf.png",
    imageStatus: "RECONSTRUCTED_DISPLAY",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/06/The-outstanding-Faramid-MDF-cabinet-1.jpeg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/modern-cabinet/mdf-cabinet/",
    tags: ["مدرن", "شیاردار", "عمودی", "MDF"],
    description: "شیارهای عمودی روی نمای تخت؛ تعداد/جهت شیار قابل مشاهده.",
    params: { grooveCount: 3, grooveDirection: "V" },
    observedSpecs: ["شیار: عمودی", "تعداد: برآورد ۳", "قاب: ندارد"],
  },
  {
    code: "ARSHAM-MOD-SLAT-LOUVER",
    baseCode: "KD-DOOR-SLAT",
    nameFa: "درب میله‌ای / لوور (مدرن)",
    family: "CABINET",
    style: "LOUVER_SLAT",
    // image: "/arsham/arsham-mod-slat-louver.png",
    imageStatus: "RECONSTRUCTED_DISPLAY",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/05/شوروم-آرشام-دکور-در-تهران-8-min.jpg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/modern-cabinet/",
    tags: ["مدرن", "لوور", "میله‌ای"],
    description: "آرایش میله‌های عمودی با فاصلهٔ برابر.",
    params: { slatCount: 8, slatWidth: 45, slatGap: 8 },
    observedSpecs: ["میله: عمودی", "آرایش: برابر", "قاب: دارد"],
  },
  {
    code: "ARSHAM-MOD-GLASS-FRAME",
    baseCode: "KD-DOOR-GLASS",
    nameFa: "درب قاب‌دار شیشه‌خور (مدرن)",
    family: "CABINET",
    style: "GLASS",
    // image: "/arsham/arsham-mod-glass-frame.png",
    imageStatus: "RECONSTRUCTED_DISPLAY",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/09/کابینت-شاه-نشین-های-گلاس.jpg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/modern-cabinet/glass-cabinet/",
    tags: ["مدرن", "شیشه‌خور", "قاب"],
    description: "قاب پیرامونی با بازشوی شیشه‌ای؛ تقسیمات شیشهٔ مستطیلی.",
    params: { glass: true, rows: 1, cols: 1 },
    observedSpecs: ["شیشه: مستطیلی", "قاب: ساده", "تقسیم: ۱×۱"],
  },
  {
    code: "ARSHAM-NEO-SHAKER-CNC-POLYURETHANE",
    baseCode: "KD-CAB-DOOR-SHAKER-CNC",
    nameFa: "درب قاب‌دار یک‌تکه CNC پلی‌اورتان (نئوکلاسیک)",
    family: "CABINET",
    style: "SHAKER_CNC",
    image: "/arsham/arsham-neo-shaker-cnc.png",
    imageStatus: "RECONSTRUCTED_DISPLAY",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/06/Neoclassic-polyurethane-cabinet-2.jpeg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/neo-classic/polyurethane-cabinet/",
    tags: ["نئوکلاسیک", "پلی اورتان", "CNC", "قاب‌دار"],
    description: "قاب یک‌تکه CNC با پنل فرورفته؛ جنس پلی‌اورتان.",
    params: { frameWidth: 70 },
    observedSpecs: ["قاب: یک‌تکه CNC", "پنل: فرورفته", "جنس: پلی‌اورتان"],
  },
  {
    code: "ARSHAM-NEO-SHAKER-VACUUM",
    baseCode: "KD-DOOR-SHAKER",
    nameFa: "درب شیکر مونتاژی وکیوم (نئوکلاسیک)",
    family: "CABINET",
    style: "SHAKER",
    imageStatus: "REVIEW_PENDING",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/05/شوروم-آرشام-درکور-در-چالوس-2-min.jpg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/neo-classic/vacuum-cabinet/",
    tags: ["نئوکلاسیک", "وکیوم", "شیکر"],
    description: "شیکر مونتاژی ۵ تکه با روکش PVC وکیوم.",
    observedSpecs: ["قاب: مونتاژی ۵ تکه", "روکش: PVC وکیوم"],
    reviewNote: "زاویهٔ عکس پرسپکتیو شدید دارد؛ نیاز به اصلاح پرسپکتیو.",
  },
  {
    code: "ARSHAM-NEO-DOUBLE-FRAME-POLISHED",
    baseCode: "KD-DOOR-DOUBLE-FRAME",
    nameFa: "درب قاب دوبل پولیشی (نئوکلاسیک)",
    family: "CABINET",
    style: "DOUBLE_FRAME",
    imageStatus: "REVIEW_PENDING",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2021/10/photo1704225458.jpeg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/neo-classic/polishing-cabinet/",
    tags: ["نئوکلاسیک", "پولیشی", "قاب دوبل"],
    description: "قاب دوبل با منبت/قوس تزئینی؛ جنس پلی‌اورتان + پولیش.",
    observedSpecs: ["قاب: دوبل", "منبت/قوس: دارد", "پولیش: براق"],
    reviewNote: "جزئیات منبت در عکس آشپزخانه کامل خوانا نیست.",
  },
  {
    code: "ARSHAM-CLASSIC-MEMBRANE-CNC",
    baseCode: "KD-DOOR-DOUBLE-FRAME",
    nameFa: "درب ممبران CNC (کلاسیک)",
    family: "CABINET",
    style: "DOUBLE_FRAME",
    imageStatus: "REVIEW_PENDING",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/06/White-membrane-cabinet-1.jpeg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/classic-cabinet/memberan-cabinet/",
    tags: ["کلاسیک", "ممبران", "CNC"],
    description: "حکاکی CNC روی ام‌دی‌اف با روکش PVC ممبران.",
    observedSpecs: ["حکاکی: CNC", "روکش: PVC ممبران", "سبک: کلاسیک"],
  },
  {
    code: "ARSHAM-CLASSIC-WOOD-CARVED",
    baseCode: "KD-DOOR-ARCH-CROWN",
    nameFa: "درب تمام چوب منبت‌کاری (کلاسیک)",
    family: "CABINET",
    style: "ARCH_CROWN",
    imageStatus: "REVIEW_PENDING",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/04/کابینت-کلاسیک-11.jpeg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/classic-cabinet/wooden-cabinet/",
    tags: ["کلاسیک", "تمام چوب", "منبت", "تاج"],
    description: "درب تمام چوب با تاج قوسی و منبت.",
    observedSpecs: ["جنس: تمام چوب", "تاج: قوسی", "منبت: دارد"],
  },
  {
    code: "ARSHAM-CLASSIC-VENEER-SHAKER",
    baseCode: "KD-DOOR-SHAKER",
    nameFa: "درب روکش چوب شیکر (کلاسیک)",
    family: "CABINET",
    style: "SHAKER",
    imageStatus: "REVIEW_PENDING",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/10/Wood-veneer-cabinet-scaled.jpg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/classic-cabinet/cabinet-with-wood-veneer/",
    tags: ["کلاسیک", "روکش چوب", "شیکر"],
    description: "شیکر مونتاژی با روکش چوب طبیعی.",
    observedSpecs: ["قاب: شیکر", "روکش: چوب طبیعی"],
  },
  {
    code: "ARSHAM-DECOR-COLUMN-FLUTED",
    baseCode: "KD-CAB-DECOR-COLUMN",
    nameFa: "ستون تزئینی شیاردار بین یونیت‌ها",
    family: "CABINET",
    style: "DECOR_COLUMN",
    // image: "/arsham/arsham-decor-column-fluted.png",
    imageStatus: "RECONSTRUCTED_DISPLAY",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/05/شوروم-آرشام-دکور-در-تهران-3-min.jpg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/",
    tags: ["ستون تزئینی", "بین یونیت", "شیاردار", "CNC"],
    description: "عضو مستقل عمودی بین دو یونیت؛ شیار سطحی پرتی تولید نمی‌کند.",
    params: { grooveCount: 3, grooveDirection: "V" },
    observedSpecs: ["شیار: عمودی", "تعداد: ۳", "عضو عمودی قاب شیکر نیست"],
  },
  {
    code: "ARSHAM-DRAWER-FRONT-GROOVED",
    baseCode: "KD-DRAWER-FRONT",
    nameFa: "پیشانی کشو شیاردار افقی",
    family: "CABINET",
    style: "GROOVE_H",
    imageStatus: "REVIEW_PENDING",
    referenceImages: [
      M("https://arshamdecor.com/wp-content/uploads/2023/12/کابینت-آشپزخانه-بزرگ-سبک-مدرن-9.jpg"),
    ],
    sourceUrl: "https://arshamdecor.com/cabinet/modern-cabinet/",
    tags: ["کشو", "پیشانی", "شیاردار", "افقی"],
    description: "پیشانی کشو مستقل با شیار افقی.",
    params: { grooveCount: 4, grooveDirection: "H" },
    observedSpecs: ["شیار: افقی", "پیشانی کشو مستقل"],
    reviewNote: "پیشانی کشو در عکس‌ها کمتر به‌صورت تک‌لنگه دیده می‌شود.",
  },
];

export function arshamSourceLabel() {
  return "آرشام دکور (کاتالوگ تصویری)";
}
