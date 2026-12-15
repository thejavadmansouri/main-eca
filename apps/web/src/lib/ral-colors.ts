/**
 * کاتالوگ استاندارد رنگ‌های RAL Classic، NCS (سوئد) و کالیته NOVA برای درب و یونیت کابینت.
 * شامل ۶ خانوادهٔ رنگی اصلی و پیشنهادهای سریع پرکاربرد کارگاهی.
 */

export type ColorSystem = "RAL" | "NCS" | "NOVA";

export type RalColorFamily =
  | "WHITE_CREAM"
  | "GREY_BLACK"
  | "BEIGE_BROWN"
  | "BLUE_TEAL"
  | "GREEN"
  | "RED_YELLOW";

export interface RalColorEntry {
  system: ColorSystem;
  ralCode: string;
  number: string;
  nameEn: string;
  nameFa: string;
  family: RalColorFamily;
  familyFa: string;
  hex: string;
  isPopularCabinet?: boolean;
}

export type ColorAssignmentMode = "UNASSIGNED" | "RAL" | "NCS" | "NOVA" | "CUSTOM";

export interface ColorAssignmentState {
  mode: ColorAssignmentMode;
  ralCode: string;
  colorNameFa: string;
  hex: string;
  note?: string;
}

export interface ColorSystemMeta {
  id: ColorSystem;
  labelFa: string;
  shortLabel: string;
  descriptionFa: string;
}

export const COLOR_SYSTEMS: ColorSystemMeta[] = [
  { id: "RAL", labelFa: "RAL کلاسیک", shortLabel: "RAL", descriptionFa: "کدهای ۴ رقمی استاندارد آلمان" },
  { id: "NCS", labelFa: "NCS سوئد", shortLabel: "NCS", descriptionFa: "سیستم رنگ طبیعی معماری و کابینت" },
  { id: "NOVA", labelFa: "کالیته NOVA", shortLabel: "NOVA", descriptionFa: "کدهای کالیته رنگ نوا (System Nova)" },
];

export interface RalFamilyMeta {
  id: RalColorFamily;
  labelFa: string;
  descriptionFa: string;
}

export const RAL_FAMILIES: RalFamilyMeta[] = [
  { id: "WHITE_CREAM", labelFa: "سفید و کرم", descriptionFa: "سفیدهای خالص، صدفی و کرم‌های روشن" },
  { id: "GREY_BLACK", labelFa: "طوسی و مشکی", descriptionFa: "طوسی‌های صنعتی، ذغالی و مشکی" },
  { id: "BEIGE_BROWN", labelFa: "بژ و قهوه‌ای", descriptionFa: "بژ، نسکافه‌ای، خاکی و قهوه‌ای" },
  { id: "BLUE_TEAL", labelFa: "آبی و فیروزه‌ای", descriptionFa: "آبی پاستلی، فولادی و سرمه‌ای" },
  { id: "GREEN", labelFa: "سبز", descriptionFa: "سبز مریم‌گلی، زیتونی و یشمی" },
  { id: "RED_YELLOW", labelFa: "زرد، نارنجی و قرمز", descriptionFa: "رنگ‌های گرم و تاکیدی" },
];

export const RAL_FAMILY_LABELS: Record<RalColorFamily, string> = {
  WHITE_CREAM: "سفید و کرم",
  GREY_BLACK: "طوسی و مشکی",
  BEIGE_BROWN: "بژ و قهوه‌ای",
  BLUE_TEAL: "آبی و فیروزه‌ای",
  GREEN: "سبز",
  RED_YELLOW: "زرد، نارنجی و قرمز",
};

export const FAMILY_DOT_HEX: Record<RalColorFamily, string> = {
  WHITE_CREAM: "#F5F2E8",
  GREY_BLACK: "#474A51",
  BEIGE_BROWN: "#B8A58E",
  BLUE_TEAL: "#3E5F8A",
  GREEN: "#587246",
  RED_YELLOW: "#CC4433",
};

const POPULAR_CABINET_NUMBERS = new Set([
  "9010",
  "9003",
  "9001",
  "9016",
  "1013",
  "7035",
  "7047",
  "7016",
  "7024",
  "7030",
  "9005",
  "1019",
]);

const POPULAR_NCS_CODES = new Set([
  "S 0300-N",
  "S 0500-N",
  "S 0502-Y",
  "S 1002-Y",
  "S 1500-N",
  "S 2502-Y",
  "S 7500-N",
  "S 9000-N",
  "S 1505-Y20R",
  "S 2005-Y20R",
  "S 2005-Y50R",
  "S 7020-R90B",
  "S 2010-G30Y",
  "S 3010-G30Y",
]);

const POPULAR_NOVA_CODES = new Set([
  "F497",
  "F485",
  "F487",
  "G487",
  "H497",
  "N499",
  "Y500",
  "G484",
  "H484",
  "J484",
  "N439",
  "H449",
]);

function ral(
  number: string,
  nameEn: string,
  nameFa: string,
  family: RalColorFamily,
  hex: string,
): RalColorEntry {
  return {
    system: "RAL",
    ralCode: `RAL ${number}`,
    number,
    nameEn,
    nameFa,
    family,
    familyFa: RAL_FAMILY_LABELS[family],
    hex: hex.toUpperCase(),
    isPopularCabinet: POPULAR_CABINET_NUMBERS.has(number),
  };
}

function ncs(
  code: string,
  nameEn: string,
  nameFa: string,
  family: RalColorFamily,
  hex: string,
): RalColorEntry {
  return {
    system: "NCS",
    ralCode: `NCS ${code}`,
    number: code,
    nameEn,
    nameFa,
    family,
    familyFa: RAL_FAMILY_LABELS[family],
    hex: hex.toUpperCase(),
    isPopularCabinet: POPULAR_NCS_CODES.has(code),
  };
}

function nova(
  code: string,
  nameEn: string,
  nameFa: string,
  family: RalColorFamily,
  hex: string,
): RalColorEntry {
  return {
    system: "NOVA",
    ralCode: `NOVA ${code}`,
    number: code,
    nameEn,
    nameFa,
    family,
    familyFa: RAL_FAMILY_LABELS[family],
    hex: hex.toUpperCase(),
    isPopularCabinet: POPULAR_NOVA_CODES.has(code),
  };
}

export const RAL_COLORS: RalColorEntry[] = [
  // سفید و کرم (Whites & Creams)
  ral("9001", "Cream", "کرم سفید", "WHITE_CREAM", "#FDF4E3"),
  ral("9002", "Grey white", "سفید طوسی", "WHITE_CREAM", "#E7EBDA"),
  ral("9003", "Signal white", "سفید یخچالی", "WHITE_CREAM", "#F4F4F4"),
  ral("9010", "Pure white", "سفید خالص", "WHITE_CREAM", "#FFFFFF"),
  ral("9016", "Traffic white", "سفید ترافیکی", "WHITE_CREAM", "#F6F6F6"),
  ral("9018", "Papyrus white", "سفید پاپیروس", "WHITE_CREAM", "#CFD3CD"),
  ral("1013", "Oyster white", "سفید صدفی (استخوانی)", "WHITE_CREAM", "#EAE6CA"),
  ral("1015", "Light ivory", "عاجی روشن", "WHITE_CREAM", "#E6D690"),

  // طوسی و مشکی (Greys & Blacks)
  ral("7001", "Silver grey", "طوسی نقره‌ای", "GREY_BLACK", "#8A9597"),
  ral("7004", "Signal grey", "طوسی سیگنال", "GREY_BLACK", "#969992"),
  ral("7011", "Iron grey", "طوسی آهنی", "GREY_BLACK", "#434B4D"),
  ral("7012", "Basalt grey", "طوسی بازالت", "GREY_BLACK", "#4E5754"),
  ral("7015", "Slate grey", "طوسی سنگی تیره", "GREY_BLACK", "#434750"),
  ral("7016", "Anthracite grey", "طوسی ذغالی (آنتراسیت)", "GREY_BLACK", "#293133"),
  ral("7021", "Black grey", "مشکی طوسی", "GREY_BLACK", "#23282B"),
  ral("7024", "Graphite grey", "طوسی گرافیت", "GREY_BLACK", "#474A51"),
  ral("7030", "Stone grey", "طوسی سنگی", "GREY_BLACK", "#8B8C7A"),
  ral("7032", "Pebble grey", "طوسی ریگ (گرمی)", "GREY_BLACK", "#B8B799"),
  ral("7035", "Light grey", "طوسی روشن (صنعتی)", "GREY_BLACK", "#D7D7D7"),
  ral("7037", "Dusty grey", "طوسی دودی", "GREY_BLACK", "#7D7F7D"),
  ral("7038", "Agate grey", "طوسی عقیق", "GREY_BLACK", "#B5B8B1"),
  ral("7039", "Quartz grey", "طوسی کوارتز", "GREY_BLACK", "#6C6960"),
  ral("7040", "Window grey", "طوسی پنجره", "GREY_BLACK", "#9DA1AA"),
  ral("7047", "Telegrey 4", "طوسی خیلی روشن (تله‌گری)", "GREY_BLACK", "#D0D0D0"),
  ral("9004", "Signal black", "مشکی سیگنال", "GREY_BLACK", "#282828"),
  ral("9005", "Jet black", "مشکی جت (پرکلاغی)", "GREY_BLACK", "#0A0A0A"),
  ral("9011", "Graphite black", "مشکی گرافیتی", "GREY_BLACK", "#1C1C1C"),
  ral("9017", "Traffic black", "مشکی ترافیکی", "GREY_BLACK", "#1E1E1E"),

  // بژ، قهوه‌ای و نسکافه‌ای (Beiges & Browns)
  ral("1001", "Beige", "بژ کلاسیک", "BEIGE_BROWN", "#C2B078"),
  ral("1011", "Brown beige", "بژ قهوه‌ای", "BEIGE_BROWN", "#8A6642"),
  ral("1019", "Grey beige", "کرم خاکی (گرژ)", "BEIGE_BROWN", "#9E9764"),
  ral("8001", "Ochre brown", "قهوه‌ای اخرایی", "BEIGE_BROWN", "#955F20"),
  ral("8003", "Clay brown", "قهوه‌ای سفالی", "BEIGE_BROWN", "#734222"),
  ral("8011", "Nut brown", "قهوه‌ای فندقی", "BEIGE_BROWN", "#5B3A29"),
  ral("8014", "Sepia brown", "قهوه‌ای سپیا", "BEIGE_BROWN", "#382C1E"),
  ral("8017", "Chocolate brown", "قهوه‌ای شکلاتی", "BEIGE_BROWN", "#45322E"),
  ral("8019", "Grey brown", "قهوه‌ای دودی", "BEIGE_BROWN", "#403A3A"),
  ral("8025", "Pale brown", "نسکافه‌ای روشن", "BEIGE_BROWN", "#755C48"),

  // آبی و فیروزه‌ای (Blues & Teals)
  ral("5002", "Ultramarine blue", "آبی لاجوردی", "BLUE_TEAL", "#20214F"),
  ral("5003", "Sapphire blue", "سرمه‌ای یاقوتی", "BLUE_TEAL", "#1D1E33"),
  ral("5007", "Brilliant blue", "آبی درخشان", "BLUE_TEAL", "#3E5F8A"),
  ral("5011", "Steel blue", "آبی فولادی", "BLUE_TEAL", "#232C3F"),
  ral("5014", "Pigeon blue", "آبی کبوتری", "BLUE_TEAL", "#606E8C"),
  ral("5024", "Pastel blue", "آبی پاستلی", "BLUE_TEAL", "#5D9B9B"),

  // سبز (Greens)
  ral("6005", "Moss green", "سبز خزه‌ای", "GREEN", "#2F4538"),
  ral("6009", "Fir green", "سبز کاج", "GREEN", "#31372B"),
  ral("6011", "Reseda green", "سبز مریم‌گلی", "GREEN", "#587246"),
  ral("6019", "Pastel green", "سبز پاستلی روشن", "GREEN", "#BDECB6"),
  ral("6021", "Pale green", "سبز کمرنگ", "GREEN", "#89AC76"),
  ral("6034", "Pastel turquoise", "فیروزه‌ای پاستلی", "GREEN", "#7FB5B5"),

  // زرد، نارنجی و قرمز (Yellows & Reds)
  ral("1003", "Signal yellow", "زرد سیگنال", "RED_YELLOW", "#F9A800"),
  ral("1023", "Traffic yellow", "زرد ترافیکی", "RED_YELLOW", "#FAD201"),
  ral("2002", "Vermilion", "نارنجی شنگرفی", "RED_YELLOW", "#CB2821"),
  ral("3003", "Ruby red", "قرمز یاقوتی", "RED_YELLOW", "#9B111E"),
  ral("3005", "Wine red", "زرشکی شرابی", "RED_YELLOW", "#5E2129"),
  ral("3015", "Light pink", "صورتی روشن", "RED_YELLOW", "#EA899A"),
  ral("3020", "Traffic red", "قرمز ترافیکی", "RED_YELLOW", "#CC0605"),
];

export const NCS_COLORS: RalColorEntry[] = [
  // سفید و کرم
  ncs("S 0300-N", "Arctic White", "سفید یخی خالص", "WHITE_CREAM", "#F8F8F6"),
  ncs("S 0500-N", "Pure Neutral White", "سفید خنثی مات", "WHITE_CREAM", "#F1EFEB"),
  ncs("S 0502-Y", "Scandinavian Off-White", "سفید استخوانی گرم", "WHITE_CREAM", "#F3EFE3"),
  ncs("S 0502-G50Y", "Soft Chalk White", "سفید گچی لطیف", "WHITE_CREAM", "#F0EFE7"),
  ncs("S 0505-Y20R", "Vanilla Cream", "کرم وانیلی روشن", "WHITE_CREAM", "#F3E7D3"),
  ncs("S 1002-Y", "Warm Grey White", "سفید طوسی گرم", "WHITE_CREAM", "#E4E1D6"),
  ncs("S 1005-Y20R", "Almond Ivory", "عاجی بادامی", "WHITE_CREAM", "#E4D8C4"),
  ncs("S 1005-Y50R", "Soft Silk Cream", "کرم ابریشمی روشن", "WHITE_CREAM", "#E5D7CE"),

  // طوسی و مشکی
  ncs("S 1000-N", "Pale Fog Grey", "طوسی مه‌آلود خیلی روشن", "GREY_BLACK", "#E0E0DD"),
  ncs("S 1500-N", "Light Studio Grey", "طوسی روشن استودیویی", "GREY_BLACK", "#D2D2CF"),
  ncs("S 2000-N", "Soft Silver Grey", "طوسی نقره‌ای ملایم", "GREY_BLACK", "#C5C5C2"),
  ncs("S 2500-N", "Classic Mid Grey", "طوسی میانه کلاسیک", "GREY_BLACK", "#B5B5B2"),
  ncs("S 2502-Y", "Warm Stone Grey", "طوسی سنگی گرم", "GREY_BLACK", "#B8B5AA"),
  ncs("S 3500-N", "Concrete Grey", "طوسی بتنی", "GREY_BLACK", "#9E9E9B"),
  ncs("S 4500-N", "Urban Ash Grey", "طوسی خاکستر شهری", "GREY_BLACK", "#878784"),
  ncs("S 5500-N", "Slate Graphite", "طوسی سربی", "GREY_BLACK", "#6F6F6D"),
  ncs("S 6500-N", "Deep Steel Grey", "طوسی فولادی تیره", "GREY_BLACK", "#575756"),
  ncs("S 7500-N", "Charcoal Grey", "طوسی ذغالی مات", "GREY_BLACK", "#424241"),
  ncs("S 8000-N", "Dark Anthracite", "آنتراسیت تیره", "GREY_BLACK", "#363635"),
  ncs("S 8500-N", "Carbon Black", "مشکی کربنی", "GREY_BLACK", "#2B2B2A"),
  ncs("S 9000-N", "Deep Matte Black", "مشکی سوپرمات", "GREY_BLACK", "#1D1D1C"),

  // بژ و قهوه‌ای
  ncs("S 1502-Y", "Linen Sand", "بژ کتانی روشن", "BEIGE_BROWN", "#D3CFC2"),
  ncs("S 1505-Y20R", "Light Champagne", "شامپاینی روشن", "BEIGE_BROWN", "#D5C8B4"),
  ncs("S 2005-Y20R", "Sandstone Greige", "گرژ شنی", "BEIGE_BROWN", "#C5B8A5"),
  ncs("S 2005-Y50R", "Cashmere Taupe", "کشمیر نئوکلاسیک", "BEIGE_BROWN", "#C6B8AE"),
  ncs("S 3005-Y20R", "Warm Greige", "گرژ گرم", "BEIGE_BROWN", "#ADA08E"),
  ncs("S 3005-Y50R", "Cappuccino Taupe", "کاپوچینویی مات", "BEIGE_BROWN", "#AE9E95"),
  ncs("S 4005-Y20R", "Mushroom Beige", "بژ قارچی", "BEIGE_BROWN", "#978A79"),
  ncs("S 4010-Y30R", "Warm Latte", "لاته گرم", "BEIGE_BROWN", "#947F6B"),
  ncs("S 5010-Y30R", "Mocha Brown", "قهوه‌ای موکا", "BEIGE_BROWN", "#7B6653"),
  ncs("S 6010-Y50R", "Roasted Cocoa", "کاکائویی برشته", "BEIGE_BROWN", "#665246"),
  ncs("S 7010-Y50R", "Espresso Brown", "قهوه‌ای اسپرسو", "BEIGE_BROWN", "#4E3D34"),
  ncs("S 8005-Y50R", "Dark Umber", "قهوه‌ای دودی تیره", "BEIGE_BROWN", "#3A312C"),

  // آبی و فیروزه‌ای
  ncs("S 1010-B", "Ice Mist Blue", "آبی یخی مه‌آلود", "BLUE_TEAL", "#CFDCE0"),
  ncs("S 2010-B", "Powder Blue", "آبی پودری", "BLUE_TEAL", "#B4C5CB"),
  ncs("S 3020-B", "Nordic Slate Blue", "آبی نوردیک", "BLUE_TEAL", "#8BA7B5"),
  ncs("S 4020-B10G", "Fjord Teal", "آبی فیوردی", "BLUE_TEAL", "#6B8C95"),
  ncs("S 5020-R90B", "Denim Steel Blue", "آبی جین فولادی", "BLUE_TEAL", "#556C7E"),
  ncs("S 6020-B10G", "Deep Petrol", "آبی نفتی مات", "BLUE_TEAL", "#395C66"),
  ncs("S 7020-R90B", "Midnight Navy", "سرمه‌ای نیمه‌شب", "BLUE_TEAL", "#263B50"),
  ncs("S 8010-R90B", "Dark Ink Blue", "آبی جوهری تیره", "BLUE_TEAL", "#1E2B38"),

  // سبز
  ncs("S 1010-G30Y", "Pale Mint Sage", "سبز نعنایی روشن", "GREEN", "#DCE2D4"),
  ncs("S 2010-G30Y", "Soft Sage", "سبز مریم‌گلی روشن", "GREEN", "#C3CCB9"),
  ncs("S 3010-G30Y", "Classic Sage Green", "سبز مریم‌گلی کابینتی", "GREEN", "#A7B29C"),
  ncs("S 4010-G30Y", "Olive Grey", "سبز زیتونی دودی", "GREEN", "#8F9984"),
  ncs("S 5010-G30Y", "Deep Moss Olive", "زیتونی تیره", "GREEN", "#747F6A"),
  ncs("S 6020-G10Y", "Forest Pine", "سبز جنگلی", "GREEN", "#3D5B47"),
  ncs("S 7010-G10Y", "Dark Hunter Green", "سبز کاج تیره", "GREEN", "#36473C"),
  ncs("S 7020-B70G", "Deep Emerald Teal", "سبز یشمی تیره", "GREEN", "#1E4642"),

  // زرد، نارنجی و قرمز
  ncs("S 1020-Y20R", "Buttercream Yellow", "کره‌ای گرم", "RED_YELLOW", "#F2D5A5"),
  ncs("S 2030-Y20R", "Honey Mustard", "خردلی عسلی", "RED_YELLOW", "#DFB071"),
  ncs("S 3030-Y50R", "Soft Terracotta", "تراکوتای ملایم", "RED_YELLOW", "#C7886E"),
  ncs("S 4030-Y70R", "Rust Clay", "سفالی آجری", "RED_YELLOW", "#AC6B58"),
  ncs("S 3020-Y90R", "Dusty Rose", "رز دودی مات", "RED_YELLOW", "#B88B8C"),
  ncs("S 5040-R", "Bordeaux Red", "زرشکی بوردو", "RED_YELLOW", "#7F2D33"),
];

export const NOVA_COLORS: RalColorEntry[] = [
  // سفید و کرم
  nova("F497", "Nova Pure Paper", "سفید کاغذی مات", "WHITE_CREAM", "#F5F5F2"),
  nova("F485", "Nova Milk Cream", "سفید شیری کرم", "WHITE_CREAM", "#F1EDE4"),
  nova("F487", "Nova Soft Alabaster", "سفید مرمرین روشن", "WHITE_CREAM", "#ECECE7"),
  nova("F484", "Nova Warm Cotton", "کرم پنبه‌ای", "WHITE_CREAM", "#F3EFE6"),
  nova("F459", "Nova Soft Vanilla", "وانیلا روشن نوا", "WHITE_CREAM", "#F2EAD9"),
  nova("F466", "Nova Ivory Whisper", "عاجی صدفی نوا", "WHITE_CREAM", "#EEECE5"),
  nova("G497", "Nova Cloud White", "سفید ابری", "WHITE_CREAM", "#E8E8E4"),
  nova("G485", "Nova Warm Linen", "کرم کتانی نوا", "WHITE_CREAM", "#E7DFD1"),

  // طوسی و مشکی
  nova("G487", "Nova Pale Pebble", "طوسی ریگ روشن", "GREY_BLACK", "#DCDCD6"),
  nova("H497", "Nova Light Ash", "طوسی خاکستری روشن", "GREY_BLACK", "#D0D1CD"),
  nova("H487", "Nova Warm Silver", "طوسی نقره‌ای گرم", "GREY_BLACK", "#C7C6BF"),
  nova("J497", "Nova Neutral Mist", "طوسی مه‌آلود خنثی", "GREY_BLACK", "#B5B6B2"),
  nova("J487", "Nova Putty Grey", "طوسی کرمی", "GREY_BLACK", "#B4B1A9"),
  nova("K497", "Nova Stone Slate", "طوسی سنگی میانه", "GREY_BLACK", "#9A9B98"),
  nova("K487", "Nova Taupe Stone", "طوسی خاکی نوا", "GREY_BLACK", "#9C988F"),
  nova("L497", "Nova Industrial Grey", "طوسی صنعتی", "GREY_BLACK", "#7E807D"),
  nova("M497", "Nova Graphite Smoke", "طوسی دودی گرافیت", "GREY_BLACK", "#646664"),
  nova("N497", "Nova Iron Charcoal", "ذغالی آهنی", "GREY_BLACK", "#4C4E4E"),
  nova("N499", "Nova Deep Anthracite", "آنتراسیت عمیق نوا", "GREY_BLACK", "#383A3B"),
  nova("Y498", "Nova Obsidian Grey", "مشکی ذغالی", "GREY_BLACK", "#2B2C2D"),
  nova("Y500", "Nova Jet Matte", "مشکی مطلق نوا", "GREY_BLACK", "#1C1D1E"),

  // بژ و قهوه‌ای
  nova("F483", "Nova Silk Sand", "بژ شنی روشن", "BEIGE_BROWN", "#EBE1D3"),
  nova("G484", "Nova Light Cashmere", "کشمیر روشن نوا", "BEIGE_BROWN", "#DFD5C6"),
  nova("H484", "Nova Classic Cashmere", "کشمیر کلاسیک نوا", "BEIGE_BROWN", "#CFC3B2"),
  nova("J484", "Nova Warm Taupe", "نسکافه‌ای خاکی نوا", "BEIGE_BROWN", "#BDB09E"),
  nova("K484", "Nova Hazel Beige", "بژ فندقی", "BEIGE_BROWN", "#A59784"),
  nova("L484", "Nova Cafe Latte", "کافه لاته", "BEIGE_BROWN", "#8D7E6B"),
  nova("M484", "Nova Smoked Walnut", "گردویی دودی", "BEIGE_BROWN", "#776856"),
  nova("N484", "Nova Dark Mocha", "موکای تیره", "BEIGE_BROWN", "#5E4F40"),
  nova("V484", "Nova Bitter Chocolate", "شکلات تلخ", "BEIGE_BROWN", "#46392E"),
  nova("X487", "Nova Warm Greige", "گرژ خنثی نوا", "BEIGE_BROWN", "#AFA79C"),

  // آبی و فیروزه‌ای
  nova("F436", "Nova Sky Whisper", "آبی آسمانی بسیار روشن", "BLUE_TEAL", "#DCE4E8"),
  nova("G436", "Nova Misty Horizon", "آبی مه‌آلود", "BLUE_TEAL", "#C4D2D9"),
  nova("H436", "Nova Nordic Ice", "آبی یخی نوردیک", "BLUE_TEAL", "#A7BAC4"),
  nova("J436", "Nova Harbor Blue", "آبی بندری", "BLUE_TEAL", "#88A1AD"),
  nova("L436", "Nova Slate Teal", "آبی سربی پترول", "BLUE_TEAL", "#64808F"),
  nova("M436", "Nova Deep Aegean", "آبی اژه تیره", "BLUE_TEAL", "#466373"),
  nova("N439", "Nova Royal Navy", "سرمه‌ای رویال نوا", "BLUE_TEAL", "#2D4156"),
  nova("S431", "Nova Abyss Blue", "سرمه‌ای عمیق", "BLUE_TEAL", "#223042"),

  // سبز
  nova("F449", "Nova Morning Dew", "سبز شبنمی روشن", "GREEN", "#DFEAE0"),
  nova("G449", "Nova Soft Pistachio", "پسته‌ای ملایم", "GREEN", "#C7D6C8"),
  nova("H449", "Nova Botanical Sage", "سبز مریم‌گلی نوا", "GREEN", "#AEBFA9"),
  nova("J449", "Nova Eucalyptus", "سبز اکالیپتوس", "GREEN", "#91A48D"),
  nova("L449", "Nova Olive Leaf", "سبز برگ زیتون", "GREEN", "#6F846D"),
  nova("M442", "Nova Cypress Green", "سبز سرو", "GREEN", "#4A6150"),
  nova("N442", "Nova Deep Jade", "یشمی عمیق نوا", "GREEN", "#2F4A41"),

  // زرد، نارنجی و قرمز
  nova("F396", "Nova Pale Wheat", "گندمی روشن", "RED_YELLOW", "#F5E5B8"),
  nova("H396", "Nova Warm Ochre", "زرد اخرایی ملایم", "RED_YELLOW", "#E2C27E"),
  nova("J405", "Nova Blush Clay", "کرم گلبهی سفالی", "RED_YELLOW", "#D6A68E"),
  nova("L405", "Nova Warm Terracotta", "تراکوتا نوا", "RED_YELLOW", "#B97A63"),
  nova("M420", "Nova Antique Rose", "رز آنتیک", "RED_YELLOW", "#B3888A"),
  nova("N405", "Nova Merlot Wine", "زرشکی مرلو", "RED_YELLOW", "#7B3338"),
];

export const ALL_STANDARD_COLORS: RalColorEntry[] = [
  ...RAL_COLORS,
  ...NCS_COLORS,
  ...NOVA_COLORS,
];

export const RAL_COLOR_MAP: Record<string, RalColorEntry> = Object.fromEntries(
  RAL_COLORS.map((c) => [c.ralCode, c]),
);

export const STANDARD_COLOR_MAP: Record<string, RalColorEntry> = Object.fromEntries(
  ALL_STANDARD_COLORS.map((c) => [c.ralCode, c]),
);

const NOVA_SHORT_CODES = new Set(NOVA_COLORS.map((c) => c.number));

export const SUGGESTED_CABINET_CODES = [
  "RAL 9010",
  "RAL 9003",
  "RAL 9001",
  "RAL 7035",
  "RAL 7016",
  "NCS S 0502-Y",
  "NCS S 2005-Y50R",
  "NOVA F497",
] as const;

export const DEFAULT_UNASSIGNED_COLOR_STATE: ColorAssignmentState = {
  mode: "UNASSIGNED",
  ralCode: "",
  colorNameFa: "",
  hex: "",
};

const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;

export function isValidHex(hex: string): boolean {
  return typeof hex === "string" && HEX_PATTERN.test(hex.trim());
}

export function isLightHex(hex: string): boolean {
  if (!isValidHex(hex)) return false;
  const clean = hex.trim().slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 175;
}

export function normalizeColorCode(input: string): string {
  const raw = String(input || "").trim().toUpperCase().replace(/\s+/g, " ");
  if (!raw) return "";
  if (/^\d{4}$/.test(raw)) return `RAL ${raw}`;
  const ralMatch = raw.match(/^RAL\s*-?\s*(\d{4})$/);
  if (ralMatch) return `RAL ${ralMatch[1]}`;

  const ncsMatch = raw.match(/^(?:NCS\s*-?\s*)?(?:S\s*)?(\d{4}-[A-Z0-9]+)$/);
  if (ncsMatch) return `NCS S ${ncsMatch[1]}`;

  const novaMatch = raw.match(/^NOVA\s*-?\s*([A-Z]\d{3})$/);
  if (novaMatch) return `NOVA ${novaMatch[1]}`;
  if (/^[A-Z]\d{3}$/.test(raw) && NOVA_SHORT_CODES.has(raw)) return `NOVA ${raw}`;

  return raw;
}

export function normalizeRalCode(input: string): string {
  return normalizeColorCode(input);
}

export function findStandardColor(codeOrNumber: string | undefined | null): RalColorEntry | undefined {
  if (!codeOrNumber) return undefined;
  const normalized = normalizeColorCode(codeOrNumber);
  return STANDARD_COLOR_MAP[normalized];
}

export function findRalColor(codeOrNumber: string | undefined | null): RalColorEntry | undefined {
  return findStandardColor(codeOrNumber);
}

export function getPopularCabinetRalColors(): RalColorEntry[] {
  return RAL_COLORS.filter((c) => c.isPopularCabinet);
}

export function getSuggestedCabinetColors(): RalColorEntry[] {
  return SUGGESTED_CABINET_CODES.map((code) => STANDARD_COLOR_MAP[code]).filter(
    (entry): entry is RalColorEntry => Boolean(entry),
  );
}

function matchesColorQuery(entry: RalColorEntry, query: string): boolean {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  const normalizedQ = q.replace(/^(?:ral|ncs|nova)\s*/i, "").replace(/^s\s+/i, "");
  return (
    entry.ralCode.toLowerCase().includes(q) ||
    entry.number.toLowerCase().includes(normalizedQ) ||
    entry.system.toLowerCase().includes(q) ||
    entry.nameFa.toLowerCase().includes(q) ||
    entry.nameEn.toLowerCase().includes(q) ||
    entry.familyFa.toLowerCase().includes(q)
  );
}

export function filterStandardColors(options: {
  system?: ColorSystem | "ALL";
  family?: RalColorFamily | "ALL" | "POPULAR";
  query?: string;
} = {}): RalColorEntry[] {
  const system = options.system ?? "ALL";
  const family = options.family ?? "ALL";
  const q = String(options.query || "").trim().toLowerCase();

  return ALL_STANDARD_COLORS.filter((entry) => {
    if (system !== "ALL" && entry.system !== system) return false;
    if (family === "POPULAR" && !entry.isPopularCabinet) return false;
    if (family !== "ALL" && family !== "POPULAR" && entry.family !== family) return false;
    return matchesColorQuery(entry, q);
  });
}

export function filterRalColors(options: {
  family?: RalColorFamily | "ALL" | "POPULAR";
  query?: string;
} = {}): RalColorEntry[] {
  return filterStandardColors({
    system: "RAL",
    family: options.family,
    query: options.query,
  });
}
