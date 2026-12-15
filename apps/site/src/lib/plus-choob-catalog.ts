/**
 * کاتالوگ کامل ۳۴ مدل درب CNC «پلاس چوب» (`DN 2030` تا `DL 2098`).
 * هر ۳۴ مدل پس از بررسی بصری تصاویر کاتالوگ تأیید شده‌اند و همگی درب CNC یک‌تکه MDF هستند.
 */

export type PlusChoobSeries = "DN" | "DC" | "DE" | "DL";

export type PlusChoobDefaultFinish = "matte" | "semi_gloss" | "gloss";

export type KardoPlusChoobTemplateCode = "KD-CAB-DOOR-SHAKER-CNC" | "KD-DOOR-GROOVE-V";

export interface PlusChoobSeriesMeta {
  id: PlusChoobSeries;
  labelFa: string;
  shortLabelFa: string;
  descriptionFa: string;
  count: number;
}

export interface PlusChoobDoorEntry {
  id: string;
  code: string;
  numericCode: string;
  series: PlusChoobSeries;
  seriesLabelFa: string;
  maker: "پلاس چوب";
  titleFa: string;
  descriptionFa: string;
  isCnc: true;
  cncBadgeFa: string;
  cncEvidenceFa: string;
  thicknessesMm: number[];
  thicknessLabelFa: string;
  supportsPolyurethane: boolean;
  supportsMembrane: boolean;
  finishLabelFa: string;
  imagePath: string;
  studioStyleId: string;
  kardoTemplateCode: KardoPlusChoobTemplateCode;
  kardoTemplateParams: Record<string, number | string | boolean>;
  defaultFinish: PlusChoobDefaultFinish;
  defaultColorHex: string;
}

export const PLUS_CHOOB_SERIES_META: PlusChoobSeriesMeta[] = [
  {
    id: "DN",
    labelFa: "نئوکلاسیک و مدرن (DN)",
    shortLabelFa: "نئوکلاسیک DN",
    descriptionFa: "درب‌های شیکر قاب‌دار، لبه پخ و شیار محیطی ساده و مدرن",
    count: 11,
  },
  {
    id: "DC",
    labelFa: "کلاسیک ابزارخور (DC)",
    shortLabelFa: "کلاسیک DC",
    descriptionFa: "درب‌های کلاسیک چندپله، قاب دوبل، برجسته و فارسی‌خط CNC",
    count: 13,
  },
  {
    id: "DE",
    labelFa: "یورو استپ براق (DE)",
    shortLabelFa: "یورو براق DE",
    descriptionFa: "درب مدرن پله‌ای براق ۲۵ میلی‌متری با رنگ پلی‌اورتان",
    count: 1,
  },
  {
    id: "DL",
    labelFa: "خطی و شیاردار فلوت (DL)",
    shortLabelFa: "شیاردار DL",
    descriptionFa: "درب‌های شیار عمودی (فلوت و ریدینگ) و هفت‌وهشت CNC روی ورق ۲۵ و ۱۸ میل",
    count: 9,
  },
];

const SERIES_LABEL_BY_ID: Record<PlusChoobSeries, string> = {
  DN: "نئوکلاسیک و مدرن (DN)",
  DC: "کلاسیک ابزارخور (DC)",
  DE: "یورو استپ براق (DE)",
  DL: "خطی و شیاردار فلوت (DL)",
};

function glossFromFinish(finish: PlusChoobDefaultFinish): "MATTE" | "SATIN" | "GLOSS" {
  if (finish === "gloss") return "GLOSS";
  if (finish === "semi_gloss") return "SATIN";
  return "MATTE";
}

function coatingFromCapabilities(supportsPolyurethane: boolean, supportsMembrane: boolean): "POLYURETHANE" | "PVC_MEMBRANE" {
  return supportsPolyurethane ? "POLYURETHANE" : supportsMembrane ? "PVC_MEMBRANE" : "POLYURETHANE";
}

function shakerCncParams(opts: {
  frameWidth: number;
  grooveCount?: number;
  grooveMargin?: number;
  grooveWidth?: number;
  grooveProfile?: "RECT" | "V" | "ROUND";
  finish: PlusChoobDefaultFinish;
  supportsPolyurethane: boolean;
  supportsMembrane: boolean;
}): Record<string, number | string | boolean> {
  const fw = opts.frameWidth;
  return {
    frameWidth: fw,
    borderLeft: fw,
    borderTop: fw,
    borderRight: fw,
    borderBottom: fw,
    grooveCount: opts.grooveCount ?? 0,
    grooveDirection: "V",
    groovePitch: 0,
    grooveMargin: opts.grooveMargin ?? 20,
    grooveWidth: opts.grooveWidth ?? 6,
    grooveProfile: opts.grooveProfile ?? "RECT",
    cornerRadius: 0,
    coatingType: coatingFromCapabilities(opts.supportsPolyurethane, opts.supportsMembrane),
    glossLevel: glossFromFinish(opts.finish),
  };
}

function grooveVParams(opts: {
  grooveCount: number;
  grooveWidth: number;
  grooveMargin?: number;
  grooveProfile: "RECT" | "V" | "ROUND";
  finish: PlusChoobDefaultFinish;
  supportsPolyurethane: boolean;
  supportsMembrane: boolean;
}): Record<string, number | string | boolean> {
  return {
    frameWidth: 0,
    borderLeft: 0,
    borderTop: 0,
    borderRight: 0,
    borderBottom: 0,
    grooveCount: opts.grooveCount,
    grooveDirection: "V",
    groovePitch: 0,
    grooveMargin: opts.grooveMargin ?? 25,
    grooveWidth: opts.grooveWidth,
    grooveProfile: opts.grooveProfile,
    cornerRadius: 0,
    coatingType: coatingFromCapabilities(opts.supportsPolyurethane, opts.supportsMembrane),
    glossLevel: glossFromFinish(opts.finish),
  };
}

function makeDoor(
  input: Omit<PlusChoobDoorEntry, "id" | "numericCode" | "seriesLabelFa" | "maker" | "isCnc" | "imagePath">,
): PlusChoobDoorEntry {
  const numericCode = input.code.replace(/[^0-9]/g, "");
  const id = `${input.series.toLowerCase()}-${numericCode}`;
  return {
    id,
    numericCode,
    seriesLabelFa: SERIES_LABEL_BY_ID[input.series],
    maker: "پلاس چوب",
    isCnc: true,
    imagePath: `/doors/plus-choob/${id}.webp`,
    ...input,
  };
}

export const PLUS_CHOOB_DOORS: PlusChoobDoorEntry[] = [
  // ───────── سری DN: نئوکلاسیک و مدرن (۱۱ مدل) ─────────
  makeDoor({
    code: "DN 2030",
    series: "DN",
    titleFa: "درب قاب‌دار شیکر ساده (گوشه تیز)",
    descriptionFa: "درب کرم مات با قاب تمیز ۹۰ درجه و پاکت‌تراشی دقیق وسط، مناسب آشپزخانه نئوکلاسیک و مدرن.",
    cncBadgeFa: "درب CNC (قاب شیکر)",
    cncEvidenceFa: "گودبرداری مستطیلی (پاکت CNC) با گوشه‌های ۹۰ درجه و پله ظریف داخلی",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "shaker",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 65,
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#EAE3D5",
  }),
  makeDoor({
    code: "DN 2031",
    series: "DN",
    titleFa: "درب شیار محیطی گوشه‌گرد مینیمال",
    descriptionFa: "درب ساده با یک شیار ظریف دور تا دور و گوشه‌های داخلی گرد، مناسب سبک مدرن و وکیوم.",
    cncBadgeFa: "درب CNC (شیار محیطی)",
    cncEvidenceFa: "شیار محیطی گردگوشه حکاکی‌شده با CNC دور صفحهٔ میانی",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: true,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران و رنگ پلی‌اورتان",
    studioStyleId: "minimal_vacuum",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 50,
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#8E9296",
  }),
  makeDoor({
    code: "DN 2032",
    series: "DN",
    titleFa: "درب شیکر پخ‌دار ۴۵ درجه",
    descriptionFa: "درب سفید طوسی روشن با قاب پهن و لبه داخلی شیب‌دار (پخ ۴۵ درجه).",
    cncBadgeFa: "درب CNC (شیکر پخ‌دار)",
    cncEvidenceFa: "لبه داخلی پخ‌خورده با تیغ V شکل CNC دور پنل گود وسط",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: true,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران و رنگ پلی‌اورتان",
    studioStyleId: "shaker",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 70,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#EAECEF",
  }),
  makeDoor({
    code: "DN 2033",
    series: "DN",
    titleFa: "درب وکیوم شیکر گوشه‌گرد نرم",
    descriptionFa: "درب با قاب نرم و گوشه‌های داخلی گرد، طراحی‌شده مخصوص روکش ممبران و وکیوم.",
    cncBadgeFa: "درب CNC (مخصوص ممبران)",
    cncEvidenceFa: "پاکت‌تراشی CNC با گوشه داخلی گرد و پله نرم برای پرس وکیوم PVC",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: false,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران",
    studioStyleId: "roman_vacuum",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 65,
      grooveProfile: "ROUND",
      finish: "matte",
      supportsPolyurethane: false,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#ECE6DB",
  }),
  makeDoor({
    code: "DN 2034",
    series: "DN",
    titleFa: "درب شیکر کم‌عمق گوشه‌گرد",
    descriptionFa: "درب طوسی روشن تمیز با قاب ظریف و گودی ملایم در وسط، مناسب آشپزخانه روشن.",
    cncBadgeFa: "درب CNC (شیکر گوشه‌گرد)",
    cncEvidenceFa: "پاکت‌تراشی کم‌عمق CNC با انحنای ملایم در چهار گوشه داخلی",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: true,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران و رنگ پلی‌اورتان",
    studioStyleId: "shaker",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 60,
      grooveProfile: "ROUND",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#D9DDE0",
  }),
  makeDoor({
    code: "DN 2035",
    series: "DN",
    titleFa: "درب شیکر خط‌دار طرح چوب ۵تکه",
    descriptionFa: "درب یک‌تکه که با خط‌اندازی CNC شبیه درب‌های چوبی ۵ تکه با ستون‌های عمودی دیده می‌شود.",
    cncBadgeFa: "درب CNC (شیکر خط‌دار)",
    cncEvidenceFa: "پاکت مرکزی CNC به‌همراه شیارهای عمودی روی قاب برای القای نمای ۵تکه",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "shaker",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 65,
      grooveCount: 2,
      grooveMargin: 20,
      grooveWidth: 4,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#ECE5D8",
  }),
  makeDoor({
    code: "DN 2036",
    series: "DN",
    titleFa: "درب شیکر قاب پهن ۱۸ میل",
    descriptionFa: "درب با قاب پهن و لبه داخلی پخ‌دار تمیز روی ورق ۱۸ میلی‌متر مخصوص رنگ پلی‌اورتان.",
    cncBadgeFa: "درب CNC (قاب پهن)",
    cncEvidenceFa: "ابزارزنی پخ پله‌ای داخلی CNC روی MDF ضخامت ۱۸ میلی‌متر",
    thicknessesMm: [18],
    thicknessLabelFa: "18MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "shaker",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 75,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#E6E8EA",
  }),
  makeDoor({
    code: "DN 2037",
    series: "DN",
    titleFa: "درب خط دور با دستگیره مخفی مربعی",
    descriptionFa: "درب مدرن با یک خط ظریف حاشیه و جای دستگیره مربعی فرورفته در پایین درب (بدون دستگیره بیرونی).",
    cncBadgeFa: "درب CNC (دستگیره توکار)",
    cncEvidenceFa: "شیار خطی حاشیه + پاکت مربعی دستگیره مخفی تراشیده با CNC",
    thicknessesMm: [18],
    thicknessLabelFa: "18MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "inset_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 45,
      grooveCount: 1,
      grooveMargin: 20,
      grooveWidth: 4,
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#7AA1A8",
  }),
  makeDoor({
    code: "DN 2038",
    series: "DN",
    titleFa: "درب قاب باریک پخ بیرونی ۲۵ میل",
    descriptionFa: "درب ضخیم ۲۵ میل با قاب حاشیه باریک و پخ ۴۵ درجه بیرونی و صفحه وسط کاملاً صاف.",
    cncBadgeFa: "درب CNC (پخ ۲۵ میل)",
    cncEvidenceFa: "تراش پخ بیرونی ۴۵ درجه و کادر ظریف محیطی CNC روی ورق ۲۵ میلی‌متر",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "inset_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 25,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#E3E6E8",
  }),
  makeDoor({
    code: "DN 2039",
    series: "DN",
    titleFa: "درب نئوکلاسیک لبه برجسته ۲۵ میل",
    descriptionFa: "درب ۲۵ میل با قاب پهن و یک لبه پله‌دار ظریف دور صفحه وسط، قابل اجرا با رنگ یا ممبران.",
    cncBadgeFa: "درب CNC (پله داخلی)",
    cncEvidenceFa: "ابزارزنی پله‌ای برجسته در مرز قاب و پنل وسط با دستگاه CNC",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران و رنگ پلی‌اورتان",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 70,
      grooveCount: 2,
      grooveMargin: 18,
      grooveWidth: 6,
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#EFECE6",
  }),
  makeDoor({
    code: "DN 2040",
    series: "DN",
    titleFa: "درب قاب دوبل ممبران طرح چوب",
    descriptionFa: "درب با شیار بیرونی، پخ پله‌ای و دو خط ظریف داخلی، مناسب روکش ممبران طرح چوب گردویی.",
    cncBadgeFa: "درب CNC (قاب دوبل ممبران)",
    cncEvidenceFa: "ابزار دوپله کلاسیک-مدرن CNC زیر روکش ممبران طرح چوب",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: false,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 70,
      grooveCount: 2,
      grooveMargin: 20,
      grooveWidth: 5,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: false,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#8B674B",
  }),

  // ───────── سری DC: کلاسیک ابزارخور (۱۳ مدل) ─────────
  makeDoor({
    code: "DC 2050",
    series: "DC",
    titleFa: "درب کلاسیک قاب پخ‌دار طوسی",
    descriptionFa: "درب کلاسیک با خط حاشیه، پخ پهن و شیار داخلی قاب، مخصوص روکش ممبران.",
    cncBadgeFa: "درب CNC (ابزار کلاسیک)",
    cncEvidenceFa: "چند مرحله ابزارزنی CNC برای ایجاد پخ پهن و شیار داخلی قاب کلاسیک",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: false,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 75,
      grooveCount: 2,
      grooveMargin: 20,
      grooveWidth: 6,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: false,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#8D9094",
  }),
  makeDoor({
    code: "DC 2051",
    series: "DC",
    titleFa: "درب کلاسیک خط‌مورب گوشه (فارسی)",
    descriptionFa: "درب کلاسیک با خطوط مورب ۴۵ درجه در چهار گوشه قاب و ابزار داخلی ظریف.",
    cncBadgeFa: "درب CNC (خط مورب گوشه)",
    cncEvidenceFa: "حکاکی خطوط فارسی ۴۵ درجه در گوشه‌ها + قاب ابزارخور CNC",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: false,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 75,
      grooveCount: 2,
      grooveMargin: 20,
      grooveWidth: 5,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: false,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#EBE6DC",
  }),
  makeDoor({
    code: "DC 2052",
    series: "DC",
    titleFa: "درب کلاسیک سه‌پله کرم",
    descriptionFa: "درب کلاسیک با پخ پهن و سه خط پله‌ای تو در تو در حاشیه قاب داخلی.",
    cncBadgeFa: "درب CNC (ابزار سه‌پله)",
    cncEvidenceFa: "ابزارزنی چندپاس CNC با سه ردیف پله و شیار تو در تو",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: false,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 80,
      grooveCount: 3,
      grooveMargin: 18,
      grooveWidth: 5,
      finish: "matte",
      supportsPolyurethane: false,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#D8CFC2",
  }),
  makeDoor({
    code: "DC 2053",
    series: "DC",
    titleFa: "درب کلاسیک پخ پهن و دو خط داخلی",
    descriptionFa: "درب کلاسیک نقره‌ای‌طوسی با شیب پهن قاب و دو خط تمیز داخلی، قابل اجرا با رنگ یا ممبران.",
    cncBadgeFa: "درب CNC (پخ کلاسیک)",
    cncEvidenceFa: "شیب‌تراشی پهن CNC به‌همراه کانال دوتایی داخلی دور پنل",
    thicknessesMm: [18, 16],
    thicknessLabelFa: "18MM/16MM",
    supportsPolyurethane: true,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران و رنگ پلی‌اورتان",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 75,
      grooveCount: 2,
      grooveMargin: 20,
      grooveWidth: 6,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#A7ABA8",
  }),
  makeDoor({
    code: "DC 2054",
    series: "DC",
    titleFa: "درب کلاسیک قاب گلدانی ۲۵ میل",
    descriptionFa: "درب سفید ۲۵ میل با حاشیه ابزارخور عمیق و قاب فرورفته مجلل.",
    cncBadgeFa: "درب CNC (قاب عمیق ۲۵ میل)",
    cncEvidenceFa: "ابزارزنی عمیق چندپله CNC روی MDF ۲۵ میلی‌متری",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران و رنگ پلی‌اورتان",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 80,
      grooveCount: 2,
      grooveMargin: 20,
      grooveWidth: 6,
      grooveProfile: "ROUND",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#F2F3F4",
  }),
  makeDoor({
    code: "DC 2055",
    series: "DC",
    titleFa: "درب کلاسیک چندپله سفید مات",
    descriptionFa: "درب کلاسیک با پله‌های مستطیلی تو در تو و خط ظریف میانی، قابل ساخت در ضخامت ۱۶، ۱۸ و ۲۵ میل.",
    cncBadgeFa: "درب CNC (پله مستطیلی)",
    cncEvidenceFa: "تراش پله‌های مستطیلی تو در تو با دقت CNC",
    thicknessesMm: [25, 18, 16],
    thicknessLabelFa: "25MM/18MM/16MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 75,
      grooveCount: 2,
      grooveMargin: 18,
      grooveWidth: 5,
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#F1F2F3",
  }),
  makeDoor({
    code: "DC 2056",
    series: "DC",
    titleFa: "درب کلاسیک پنل برجسته ۲۵ میل",
    descriptionFa: "درب کلاسیک ۲۵ میل با قاب ابزارخور بیرونی، کانال تخت و صفحه وسط برجسته.",
    cncBadgeFa: "درب CNC (برجسته کلاسیک)",
    cncEvidenceFa: "ابزارزنی پروفیل برجسته وسط (Raised Panel) با تیغ فرم CNC روی ۲۵ میل",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "raised_panel",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 80,
      grooveCount: 2,
      grooveMargin: 20,
      grooveWidth: 8,
      grooveProfile: "ROUND",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#EFECE5",
  }),
  makeDoor({
    code: "DC 2057",
    series: "DC",
    titleFa: "درب کلاسیک با نوار طلایی دکوراتیو",
    descriptionFa: "درب سفید ۲۵ میل با قاب ابزارخور و جای شیار مخصوص نوار طلایی براق دور پنل وسط.",
    cncBadgeFa: "درب CNC (نوار طلایی)",
    cncEvidenceFa: "ابزار قاب کلاسیک به‌همراه شیار جای نوار طلایی تراشیده با CNC",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 75,
      grooveCount: 2,
      grooveMargin: 18,
      grooveWidth: 8,
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#F4F4F2",
  }),
  makeDoor({
    code: "DC 2058",
    series: "DC",
    titleFa: "درب کلاسیک دوشیاره طوسی ۲۵ میل",
    descriptionFa: "درب طوسی روشن ۲۵ میل با قاب پله‌ای تمیز و دو شیار موازی در لبه داخلی.",
    cncBadgeFa: "درب CNC (دوشیاره پله‌ای)",
    cncEvidenceFa: "دو ردیف ابزار پله‌ای و شیار موازی CNC در قاب داخلی",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 75,
      grooveCount: 2,
      grooveMargin: 18,
      grooveWidth: 6,
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#DDE0E2",
  }),
  makeDoor({
    code: "DC 2059",
    series: "DC",
    titleFa: "درب کلاسیک برجسته دوخط حاشیه ۲۵ میل",
    descriptionFa: "درب ۲۵ میل با دو خط ابزار روی قاب بیرونی، پخ عریض و صفحه وسط برجسته.",
    cncBadgeFa: "درب CNC (برجسته دوخط)",
    cncEvidenceFa: "حکاکی دو خط حاشیه + ابزار پخ و پنل برجسته CNC روی ورق ۲۵ میل",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "raised_panel",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 80,
      grooveCount: 2,
      grooveMargin: 20,
      grooveWidth: 6,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#EDEAE2",
  }),
  makeDoor({
    code: "DC 2060",
    series: "DC",
    titleFa: "درب کلاسیک عاجی براق ۲۵ میل",
    descriptionFa: "درب کلاسیک با رنگ پلی‌اورتان براق عاجی، قاب پله‌ای و پنل پخ‌دار لوکس.",
    cncBadgeFa: "درب CNC (کلاسیک براق)",
    cncEvidenceFa: "ابزارزنی پله‌ای قاب کلاسیک CNC با پوشش پلی‌اورتان براق",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 75,
      grooveCount: 2,
      grooveMargin: 18,
      grooveWidth: 6,
      grooveProfile: "ROUND",
      finish: "gloss",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "gloss",
    defaultColorHex: "#F3EEDB",
  }),
  makeDoor({
    code: "DC 2061",
    series: "DC",
    titleFa: "درب کلاسیک قاب پخ ظریف (۱۶ تا ۲۵ میل)",
    descriptionFa: "درب سفید گرم کلاسیک با خط ظریف بیرون قاب، پخ ملایم و شیار داخلی.",
    cncBadgeFa: "درب CNC (کلاسیک همه‌کاره)",
    cncEvidenceFa: "شیار محیطی بیرونی + ابزار پخ کلاسیک CNC برای ضخامت‌های ۱۶/۱۸/۲۵ میل",
    thicknessesMm: [25, 18, 16],
    thicknessLabelFa: "25MM/18MM/16MM",
    supportsPolyurethane: true,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران و رنگ پلی‌اورتان",
    studioStyleId: "double_frame",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 70,
      grooveCount: 2,
      grooveMargin: 20,
      grooveWidth: 5,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#F2EFE9",
  }),
  makeDoor({
    code: "DC 2062",
    series: "DC",
    titleFa: "درب کلاسیک چندرگه با پنل برجسته",
    descriptionFa: "درب سفید با حاشیه چندرگه (راه‌راه پله‌ای) روی قاب و پنل برجسته در مرکز.",
    cncBadgeFa: "درب CNC (قاب چندرگه)",
    cncEvidenceFa: "ابزارزنی چندرگه روی قاب + پنل وسط برجسته با دستگاه CNC",
    thicknessesMm: [25, 18, 16],
    thicknessLabelFa: "25MM/18MM/16MM",
    supportsPolyurethane: true,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران و رنگ پلی‌اورتان",
    studioStyleId: "raised_panel",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 80,
      grooveCount: 3,
      grooveMargin: 18,
      grooveWidth: 5,
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#F3F4F5",
  }),

  // ───────── سری DE: یورو استپ براق (۱ مدل) ─────────
  makeDoor({
    code: "DE 2070",
    series: "DE",
    titleFa: "درب یورو مدرن پله‌ای براق ۲۵ میل",
    descriptionFa: "درب سفید براق ۲۵ میل با قاب پهن صاف و یک پله تمیز در مرز صفحه میانی.",
    cncBadgeFa: "درب CNC (یورو پله‌ای)",
    cncEvidenceFa: "پاکت‌تراشی دقیق پله داخلی با CNC روی ورق ۲۵ میل پلی‌اورتان براق",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "shaker",
    kardoTemplateCode: "KD-CAB-DOOR-SHAKER-CNC",
    kardoTemplateParams: shakerCncParams({
      frameWidth: 70,
      finish: "gloss",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "gloss",
    defaultColorHex: "#F6F7F8",
  }),

  // ───────── سری DL: خطی و شیاردار فلوت (۹ مدل) ─────────
  makeDoor({
    code: "DL 2090",
    series: "DL",
    titleFa: "درب شیار پهن نیم‌گرد براق (فلوت درشت)",
    descriptionFa: "درب کرم براق ۲۵ میل با شیارهای عمودی پهن و نیم‌گرد (موج نرم)، مناسب جزیره و درب دکوراتیو.",
    cncBadgeFa: "درب CNC (فلوت پهن)",
    cncEvidenceFa: "شیارهای عمودی پهن با تیغ سرگرد (Ball-Nose) CNC روی ۲۵ میل",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "fluted",
    kardoTemplateCode: "KD-DOOR-GROOVE-V",
    kardoTemplateParams: grooveVParams({
      grooveCount: 8,
      grooveWidth: 18,
      grooveMargin: 25,
      grooveProfile: "ROUND",
      finish: "gloss",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "gloss",
    defaultColorHex: "#EFECE3",
  }),
  makeDoor({
    code: "DL 2091",
    series: "DL",
    titleFa: "درب شیار نیم‌گرد ذغالی مات",
    descriptionFa: "درب ذغالی مات ۲۵ میل با شیارهای عمودی نیم‌گرد متوسط و فاصله منظم.",
    cncBadgeFa: "درب CNC (فلوت متوسط)",
    cncEvidenceFa: "شیارهای عمودی منظم تراشیده با تیغ سرگرد CNC روی MDF ۲۵ میل",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "fluted",
    kardoTemplateCode: "KD-DOOR-GROOVE-V",
    kardoTemplateParams: grooveVParams({
      grooveCount: 10,
      grooveWidth: 14,
      grooveMargin: 25,
      grooveProfile: "ROUND",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#484B4E",
  }),
  makeDoor({
    code: "DL 2092",
    series: "DL",
    titleFa: "درب شیار ریز فشرده مشکی براق",
    descriptionFa: "درب مشکی براق ۲۵ میل با شیارهای عمودی ریز و پرشمار در تمام سطح.",
    cncBadgeFa: "درب CNC (شیار ریز فشرده)",
    cncEvidenceFa: "شیارزنی عمودی با گام ریز و پرتعداد توسط CNC روی ورق ۲۵ میل",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "fluted",
    kardoTemplateCode: "KD-DOOR-GROOVE-V",
    kardoTemplateParams: grooveVParams({
      grooveCount: 12,
      grooveWidth: 8,
      grooveMargin: 20,
      grooveProfile: "V",
      finish: "gloss",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "gloss",
    defaultColorHex: "#17181A",
  }),
  makeDoor({
    code: "DL 2093",
    series: "DL",
    titleFa: "درب کرکره‌ای خطی تخت (اسلت)",
    descriptionFa: "درب طوسی گرم با نوارهای عمودی رویه تخت و شیارهای مستطیلی واضح، قابل ساخت در ۲۵ و ۱۸ میل.",
    cncBadgeFa: "درب CNC (شیار مستطیلی)",
    cncEvidenceFa: "شیارهای عمودی مستطیلی موازی (طرح کرکره/اسلت یک‌تکه) با CNC",
    thicknessesMm: [25, 18],
    thicknessLabelFa: "25MM/18MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "fluted",
    kardoTemplateCode: "KD-DOOR-GROOVE-V",
    kardoTemplateParams: grooveVParams({
      grooveCount: 8,
      grooveWidth: 12,
      grooveMargin: 25,
      grooveProfile: "RECT",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#8F8E8A",
  }),
  makeDoor({
    code: "DL 2094",
    series: "DL",
    titleFa: "درب شیار مورب هفت‌وهشت و قاب نیزه‌ای",
    descriptionFa: "درب طوسی تیره ۲۵ میل با شیارهای مورب دوطرفه و یک کادر نوک‌تیز کشیده در مرکز.",
    cncBadgeFa: "درب CNC (هفت‌وهشت خاص)",
    cncEvidenceFa: "شیارهای مورب چندزاویه + گودبرداری نوک‌تیز مرکزی با دستگاه CNC",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "fluted",
    kardoTemplateCode: "KD-DOOR-GROOVE-V",
    kardoTemplateParams: grooveVParams({
      grooveCount: 8,
      grooveWidth: 10,
      grooveMargin: 25,
      grooveProfile: "V",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#43494E",
  }),
  makeDoor({
    code: "DL 2095",
    series: "DL",
    titleFa: "درب فلوت مقعر آبی‌طوسی نیمه‌براق",
    descriptionFa: "درب آبی‌طوسی ۲۵ میل با شیارهای قاشقی (مقعر) عمودی در سرتاسر سطح.",
    cncBadgeFa: "درب CNC (فلوت قاشقی)",
    cncEvidenceFa: "شیارزنی قاشقی مقعر عمودی با فرز سرگرد CNC روی ۲۵ میل",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "fluted",
    kardoTemplateCode: "KD-DOOR-GROOVE-V",
    kardoTemplateParams: grooveVParams({
      grooveCount: 10,
      grooveWidth: 14,
      grooveMargin: 25,
      grooveProfile: "ROUND",
      finish: "semi_gloss",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "semi_gloss",
    defaultColorHex: "#7E8F9C",
  }),
  makeDoor({
    code: "DL 2096",
    series: "DL",
    titleFa: "درب نی‌نما محدب (ریدینگ باریک)",
    descriptionFa: "درب آبی دودی ۲۵ میل با برآمدگی‌های عمودی نیم‌استوانه‌ای باریک (طرح نی‌نما).",
    cncBadgeFa: "درب CNC (ریدینگ محدب)",
    cncEvidenceFa: "ابزارزنی پروفیل محدب باریک عمودی با فرز فرم CNC روی ورق ۲۵ میل",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "fluted",
    kardoTemplateCode: "KD-DOOR-GROOVE-V",
    kardoTemplateParams: grooveVParams({
      grooveCount: 12,
      grooveWidth: 10,
      grooveMargin: 20,
      grooveProfile: "ROUND",
      finish: "semi_gloss",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "semi_gloss",
    defaultColorHex: "#6E879E",
  }),
  makeDoor({
    code: "DL 2097",
    series: "DL",
    titleFa: "درب فلوت باریک بژ صورتی (رنگ و ممبران)",
    descriptionFa: "درب با شیارهای عمودی باریک و نرم، مناسب اجرا با روکش ممبران و رنگ پلی‌اورتان روی ۲۵ یا ۱۸ میل.",
    cncBadgeFa: "درب CNC (فلوت باریک)",
    cncEvidenceFa: "شیارهای عمودی باریک با لبه نرم مناسب پرس ممبران یا رنگ CNC",
    thicknessesMm: [25, 18],
    thicknessLabelFa: "25MM/18MM",
    supportsPolyurethane: true,
    supportsMembrane: true,
    finishLabelFa: "روکش ممبران و رنگ پلی‌اورتان",
    studioStyleId: "fluted",
    kardoTemplateCode: "KD-DOOR-GROOVE-V",
    kardoTemplateParams: grooveVParams({
      grooveCount: 12,
      grooveWidth: 10,
      grooveMargin: 20,
      grooveProfile: "ROUND",
      finish: "matte",
      supportsPolyurethane: true,
      supportsMembrane: true,
    }),
    defaultFinish: "matte",
    defaultColorHex: "#D8B8A8",
  }),
  makeDoor({
    code: "DL 2098",
    series: "DL",
    titleFa: "درب خطی ذوزنقه‌ای سبز طوسی ۲۵ میل",
    descriptionFa: "درب طوسی مایل به سبز ۲۵ میل با نوارهای عمودی صاف و شیارهای پخ‌دار منظم.",
    cncBadgeFa: "درب CNC (خطی ذوزنقه‌ای)",
    cncEvidenceFa: "شیارهای عمودی منظم با مقطع ذوزنقه‌ای/تخت تراشیده با CNC",
    thicknessesMm: [25],
    thicknessLabelFa: "25MM",
    supportsPolyurethane: true,
    supportsMembrane: false,
    finishLabelFa: "رنگ پلی‌اورتان",
    studioStyleId: "fluted",
    kardoTemplateCode: "KD-DOOR-GROOVE-V",
    kardoTemplateParams: grooveVParams({
      grooveCount: 10,
      grooveWidth: 12,
      grooveMargin: 25,
      grooveProfile: "RECT",
      finish: "semi_gloss",
      supportsPolyurethane: true,
      supportsMembrane: false,
    }),
    defaultFinish: "semi_gloss",
    defaultColorHex: "#A3ACA7",
  }),
];

export const PLUS_CHOOB_DOOR_BY_CODE: Record<string, PlusChoobDoorEntry> = Object.fromEntries(
  PLUS_CHOOB_DOORS.map((door) => [door.code, door]),
);

export function normalizePlusChoobCode(code: string | undefined | null): string {
  const raw = String(code || "").trim().toUpperCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
  if (!raw) return "";
  const match = raw.match(/^(DN|DC|DE|DL)\s*(\d{4})$/);
  if (match) return `${match[1]} ${match[2]}`;
  return raw;
}

export function getPlusChoobDoorByCode(code: string | undefined | null): PlusChoobDoorEntry | undefined {
  if (!code) return undefined;
  const normalized = normalizePlusChoobCode(code);
  if (PLUS_CHOOB_DOOR_BY_CODE[normalized]) return PLUS_CHOOB_DOOR_BY_CODE[normalized];
  const digits = String(code).replace(/[^0-9]/g, "");
  if (digits.length === 4) {
    return PLUS_CHOOB_DOORS.find((d) => d.numericCode === digits);
  }
  return undefined;
}

export function filterPlusChoobDoors(options: {
  series?: PlusChoobSeries | "ALL";
  query?: string;
  thicknessMm?: number;
  finish?: "ALL" | "POLYURETHANE" | "MEMBRANE";
} = {}): PlusChoobDoorEntry[] {
  const series = options.series ?? "ALL";
  const q = String(options.query || "").trim().toLowerCase();
  const thicknessMm = options.thicknessMm;
  const finish = options.finish ?? "ALL";

  return PLUS_CHOOB_DOORS.filter((door) => {
    if (series !== "ALL" && door.series !== series) return false;
    if (thicknessMm && !door.thicknessesMm.includes(thicknessMm)) return false;
    if (finish === "POLYURETHANE" && !door.supportsPolyurethane) return false;
    if (finish === "MEMBRANE" && !door.supportsMembrane) return false;
    if (!q) return true;
    return (
      door.code.toLowerCase().includes(q) ||
      door.id.toLowerCase().includes(q) ||
      door.numericCode.includes(q) ||
      door.titleFa.toLowerCase().includes(q) ||
      door.descriptionFa.toLowerCase().includes(q) ||
      door.seriesLabelFa.toLowerCase().includes(q) ||
      door.finishLabelFa.toLowerCase().includes(q) ||
      door.cncBadgeFa.toLowerCase().includes(q)
    );
  });
}

export function resolvePlusChoobImageUrl(entryOrPath: Pick<PlusChoobDoorEntry, "imagePath"> | string): string {
  return typeof entryOrPath === "string" ? entryOrPath : entryOrPath.imagePath;
}
