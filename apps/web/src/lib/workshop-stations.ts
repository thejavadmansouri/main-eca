import { normalizeRoutingStationCode } from "./piece-routing";

export type StationTone =
  | "blue"
  | "amber"
  | "violet"
  | "green"
  | "teal"
  | "rose"
  | "slate"
  | "cyan"
  | "orange";

export const CANONICAL_STATION_ORDER = [
  "SAW",
  "VENEER_PRESS",
  "EDGE",
  "CNC",
  "DRILL",
  "MITER",
  "SANDING",
  "GLUE",
  "VACUUM",
  "TRIM",
  "PAINT",
  "GLASS",
  "ASSM",
  "QC_PACK",
  "LOAD",
  "INST",
] as const;

export type CanonicalStationCode = (typeof CANONICAL_STATION_ORDER)[number];

export interface WorkshopStationMeta {
  code: string;
  nameFa: string;
  shortFa: string;
  helpFa: string;
  icon: string;
  tone: StationTone;
  order: number;
}

export const WORKSHOP_STATION_REGISTRY: WorkshopStationMeta[] = [
  {
    code: "SAW",
    nameFa: "برش ورق",
    shortFa: "برش",
    helpFa: "ورق‌های بزرگ طبق نقشه به قطعه‌های دقیق بریده می‌شوند.",
    icon: "Scissors",
    tone: "blue",
    order: 1,
  },
  {
    code: "VENEER_PRESS",
    nameFa: "پرس روکش",
    shortFa: "پرس روکش",
    helpFa: "روکش چوبی یا ملامینه روی مغزی قطعه پرس می‌شود.",
    icon: "Layers",
    tone: "amber",
    order: 2,
  },
  {
    code: "EDGE",
    nameFa: "نوار لبه",
    shortFa: "نوارکاری",
    helpFa: "لبه‌های مشخص‌شده قطعه با نوار پی‌وی‌سی پوشانده می‌شود.",
    icon: "Spline",
    tone: "cyan",
    order: 3,
  },
  {
    code: "CNC",
    nameFa: "سی‌ان‌سی و ابزار",
    shortFa: "سی‌ان‌سی",
    helpFa: "حکاکی، قوس، شیار و برش‌های خاص روی قطعه انجام می‌شود.",
    icon: "Cpu",
    tone: "violet",
    order: 4,
  },
  {
    code: "DRILL",
    nameFa: "سوراخ‌کاری و لولا",
    shortFa: "سوراخ‌کاری",
    helpFa: "جای لولا، ریل و اتصالات با دقت سوراخ‌کاری می‌شود.",
    icon: "CircleDot",
    tone: "slate",
    order: 5,
  },
  {
    code: "MITER",
    nameFa: "فارسی‌بر ۴۵ درجه",
    shortFa: "فارسی‌بر",
    helpFa: "لبه‌ها با زاویه دقیق ۴۵ درجه برای اتصال تمیز برش می‌خورند.",
    icon: "Triangle",
    tone: "orange",
    order: 6,
  },
  {
    code: "SANDING",
    nameFa: "سنباده و زیرسازی",
    shortFa: "سنباده",
    helpFa: "سطح قطعه پیش از روکش یا رنگ کاملاً صاف و آماده می‌شود.",
    icon: "Sparkles",
    tone: "amber",
    order: 7,
  },
  {
    code: "GLUE",
    nameFa: "چسب وکیوم",
    shortFa: "چسب وکیوم",
    helpFa: "چسب مخصوص وکیوم پیش از پرس روکش روی قطعه پاشیده می‌شود.",
    icon: "Droplets",
    tone: "teal",
    order: 8,
  },
  {
    code: "VACUUM",
    nameFa: "پرس وکیوم ممبران",
    shortFa: "وکیوم",
    helpFa: "روکش پی‌وی‌سی با حرارت و خلأ روی قطعه پرس می‌شود.",
    icon: "Wind",
    tone: "violet",
    order: 9,
  },
  {
    code: "TRIM",
    nameFa: "برش نهایی / تریم",
    shortFa: "تریم",
    helpFa: "برش نهایی، تریم لبه‌ها و اندازه‌گذاری دقیق پس از پرس روکش یا وکیوم انجام می‌شود.",
    icon: "Scissors",
    tone: "amber",
    order: 10,
  },
  {
    code: "PAINT",
    nameFa: "رنگ‌کاری",
    shortFa: "رنگ",
    helpFa: "رنگ، آستر و جلای نهایی در اتاق رنگ اجرا می‌شود.",
    icon: "Paintbrush",
    tone: "rose",
    order: 11,
  },
  {
    code: "GLASS",
    nameFa: "شیشه و آلومینیوم",
    shortFa: "شیشه و آلومینیوم",
    helpFa: "فریم آلومینیومی و شیشه درب‌ها و ویترین‌ها آماده می‌شوند.",
    icon: "Square",
    tone: "cyan",
    order: 12,
  },
  {
    code: "ASSM",
    nameFa: "مونتاژ یونیت",
    shortFa: "مونتاژ",
    helpFa: "قطعات آماده به هم بسته می‌شوند و بدنه اصلی شکل می‌گیرد.",
    icon: "Wrench",
    tone: "orange",
    order: 13,
  },
  {
    code: "QC_PACK",
    nameFa: "کنترل کیفیت و بسته‌بندی",
    shortFa: "کنترل کیفیت و بسته‌بندی",
    helpFa: "کیفیت نهایی چک می‌شود و قطعات برای ارسال بسته‌بندی می‌شوند.",
    icon: "PackageCheck",
    tone: "green",
    order: 14,
  },
  {
    code: "LOAD",
    nameFa: "بارگیری و ارسال",
    shortFa: "بارگیری",
    helpFa: "بسته‌های آماده تحویل به خودرو و مسیر ارسال منتقل می‌شوند.",
    icon: "Truck",
    tone: "blue",
    order: 15,
  },
  {
    code: "INST",
    nameFa: "نصب در محل",
    shortFa: "نصب",
    helpFa: "کابینت یا سفارش در محل مشتری نصب و تحویل نهایی می‌شود.",
    icon: "Home",
    tone: "green",
    order: 16,
  },
];

const REGISTRY_BY_CODE = new Map<string, WorkshopStationMeta>(
  WORKSHOP_STATION_REGISTRY.map((item) => [item.code, item]),
);

const LEGACY_STATION_ALIASES: Record<string, CanonicalStationCode> = {
  CUTTING: "SAW",
  CUT: "SAW",
  WOOD_CUT: "SAW",
  PRESS: "VENEER_PRESS",
  VENEER: "VENEER_PRESS",
  PRESS_VENEER: "VENEER_PRESS",
  EDGE_BANDING: "EDGE",
  PVC: "EDGE",
  CNC1: "CNC",
  CNC2: "CNC",
  CNC_DRILLING: "CNC",
  SAND: "SANDING",
  VACUUM_GLUE: "GLUE",
  TRIMMING: "TRIM",
  FINAL_TRIM: "TRIM",
  PAINTING: "PAINT",
  FINISHING: "PAINT",
  COLOR: "PAINT",
  GLASS_ALUMINUM: "GLASS",
  ALUMINUM: "GLASS",
  ASSEMBLY: "ASSM",
  QC_PACKING: "QC_PACK",
  PACKING: "QC_PACK",
  PACK: "QC_PACK",
  READY_FOR_DELIVERY: "LOAD",
  READY_TO_INSTALL: "LOAD",
  DELIVERY: "LOAD",
  LOAD_DELIVERY: "LOAD",
  INSTALLATION: "INST",
  INSTALLED: "INST",
};

const UNKNOWN_STATION_META: WorkshopStationMeta = {
  code: "UNKNOWN",
  nameFa: "ایستگاه کارگاه",
  shortFa: "ایستگاه کارگاه",
  helpFa: "مرحله ساخت در کارگاه",
  icon: "Layers",
  tone: "slate",
  order: 999,
};

export const STATION_TONE_CLASSES: Record<
  StationTone,
  { badge: string; dot: string; border: string }
> = {
  blue: {
    badge:
      "bg-[#007aff]/10 text-[#005ecb] border-[#007aff]/20 dark:bg-[#007aff]/20 dark:text-[#66b0ff] dark:border-[#007aff]/30",
    dot: "bg-[#007aff]",
    border: "border-[#007aff]/25",
  },
  amber: {
    badge:
      "bg-[#b25000]/10 text-[#9c4500] border-[#b25000]/20 dark:bg-[#b25000]/20 dark:text-[#ffb340] dark:border-[#b25000]/30",
    dot: "bg-[#b25000]",
    border: "border-[#b25000]/25",
  },
  violet: {
    badge:
      "bg-[#7c3aed]/10 text-[#6d28d9] border-[#7c3aed]/20 dark:bg-[#7c3aed]/20 dark:text-[#c4b5fd] dark:border-[#7c3aed]/30",
    dot: "bg-[#7c3aed]",
    border: "border-[#7c3aed]/25",
  },
  green: {
    badge:
      "bg-[#248a3d]/10 text-[#1d7232] border-[#248a3d]/20 dark:bg-[#248a3d]/20 dark:text-[#4cd964] dark:border-[#248a3d]/30",
    dot: "bg-[#248a3d]",
    border: "border-[#248a3d]/25",
  },
  teal: {
    badge:
      "bg-[#0d9488]/10 text-[#0f766e] border-[#0d9488]/20 dark:bg-[#0d9488]/20 dark:text-[#5eead4] dark:border-[#0d9488]/30",
    dot: "bg-[#0d9488]",
    border: "border-[#0d9488]/25",
  },
  rose: {
    badge:
      "bg-[#d70015]/10 text-[#b80012] border-[#d70015]/20 dark:bg-[#d70015]/20 dark:text-[#ff6961] dark:border-[#d70015]/30",
    dot: "bg-[#d70015]",
    border: "border-[#d70015]/25",
  },
  slate: {
    badge:
      "bg-black/[0.05] text-[#48484a] border-black/[0.1] dark:bg-white/[0.1] dark:text-[#d1d1d6] dark:border-white/[0.15]",
    dot: "bg-[#6e6e73]",
    border: "border-black/[0.12] dark:border-white/[0.14]",
  },
  cyan: {
    badge:
      "bg-[#0284c7]/10 text-[#0369a1] border-[#0284c7]/20 dark:bg-[#0284c7]/20 dark:text-[#7dd3fc] dark:border-[#0284c7]/30",
    dot: "bg-[#0284c7]",
    border: "border-[#0284c7]/25",
  },
  orange: {
    badge:
      "bg-[#ea580c]/10 text-[#c2410c] border-[#ea580c]/20 dark:bg-[#ea580c]/20 dark:text-[#fdba74] dark:border-[#ea580c]/30",
    dot: "bg-[#ea580c]",
    border: "border-[#ea580c]/25",
  },
};

export function normalizeWorkshopStationCode(code?: string | null): string {
  const raw = String(code ?? "").trim();
  if (!raw) return "";
  const upper = raw.toUpperCase();
  if (REGISTRY_BY_CODE.has(upper)) return upper;
  if (LEGACY_STATION_ALIASES[upper]) return LEGACY_STATION_ALIASES[upper];
  const fromRouting = normalizeRoutingStationCode(raw);
  if (REGISTRY_BY_CODE.has(fromRouting)) return fromRouting;
  if (LEGACY_STATION_ALIASES[fromRouting]) return LEGACY_STATION_ALIASES[fromRouting];
  return upper;
}

export function getStationMeta(code?: string | null): WorkshopStationMeta {
  const normalized = normalizeWorkshopStationCode(code);
  if (!normalized) return UNKNOWN_STATION_META;
  return REGISTRY_BY_CODE.get(normalized) ?? {
    ...UNKNOWN_STATION_META,
    code: normalized,
  };
}

export function stationLabelFa(code?: string | null): string {
  return getStationMeta(code).nameFa;
}

export function stationShortFa(code?: string | null): string {
  return getStationMeta(code).shortFa;
}
