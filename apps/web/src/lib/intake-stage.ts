import type { OrderIntakeStage } from "@/lib/types";

export interface IntakeStageMeta {
  stage: OrderIntakeStage;
  label: string;
  badgeVariant: "default" | "secondary" | "destructive" | "outline";
  badgeClass: string;
  title: string;
  description: string;
  nextActionLabel: string;
  getNextActionHref: (orderId: string) => string;
}

export const INTAKE_STAGE_META: Record<OrderIntakeStage, IntakeStageMeta> = {
  AWAITING_MEASUREMENT: {
    stage: "AWAITING_MEASUREMENT",
    label: "در انتظار اندازه‌گیری",
    badgeVariant: "outline",
    badgeClass:
      "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
    title: "درخواست ثبت شد؛ منتظر اندازه‌گیری در محل پروژه",
    description:
      "این سفارش نیازمند برداشت دقیق پلان است. پس از ثبت اندازه‌ها توسط کارشناس در میز کارگاه، محاسبه قیمت و صدور پیش‌فاکتور انجام خواهد شد.",
    nextActionLabel: "مشاهده سفارش در میز کارگاه",
    getNextActionHref: (id) => `/admin/wood-industry?order=${encodeURIComponent(id)}`,
  },
  ESTIMATE: {
    stage: "ESTIMATE",
    label: "برآورد تخمینی",
    badgeVariant: "secondary",
    badgeClass:
      "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
    title: "برآورد اولیه قیمت ثبت شد",
    description:
      "این برآورد بر مبنای ابعاد تخمینی است و تا زمان برداشت یا دریافت ابعاد قطعی، امکان صدور فاکتور قطعی یا ورود به خط تولید وجود ندارد.",
    nextActionLabel: "چاپ پیش‌فاکتور تخمینی و پیگیری",
    getNextActionHref: (id) => `/admin/print/quotation/${encodeURIComponent(id)}`,
  },
  READY_TO_QUOTE: {
    stage: "READY_TO_QUOTE",
    label: "آماده قیمت‌گذاری",
    badgeVariant: "outline",
    badgeClass:
      "border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300",
    title: "ابعاد قطعی آماده است؛ در انتظار قیمت‌گذاری",
    description:
      "ابعاد و قطعات سفارش ثبت شده است. نرخ اقلام و خدمات را تکمیل کنید تا پیش‌فاکتور رسمی صادر شود.",
    nextActionLabel: "تکمیل قیمت در میز کارگاه",
    getNextActionHref: (id) => `/admin/wood-industry?order=${encodeURIComponent(id)}`,
  },
  QUOTED: {
    stage: "QUOTED",
    label: "پیش‌فاکتور استعلامی",
    badgeVariant: "secondary",
    badgeClass:
      "border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-700 dark:bg-violet-950/40 dark:text-violet-300",
    title: "پیش‌فاکتور استعلام قیمت صادر گردید",
    description:
      "سند جهت بررسی و تأیید کارفرما صادر شده است و متریال در انبار قفل نشده است. پس از تأیید کارفرما می‌توانید سفارش را قطعی کنید.",
    nextActionLabel: "چاپ پیش‌فاکتور و ارسال به مشتری",
    getNextActionHref: (id) => `/admin/print/quotation/${encodeURIComponent(id)}`,
  },
  CONFIRMED: {
    stage: "CONFIRMED",
    label: "تأییدشده (منتظر آزادسازی)",
    badgeVariant: "destructive",
    badgeClass:
      "border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-300",
    title: "فاکتور قطعی ثبت شد؛ در انتظار آزادسازی خط تولید",
    description:
      "سفارش آماده ورود به کارگاه است. مدیر کارگاه می‌تواند پس از بررسی مسیر ساخت و تأیید یا ثبت بیعانه، سفارش را به ایستگاه اول بفرستد.",
    nextActionLabel: "بررسی مسیر و آزادسازی در کارگاه",
    getNextActionHref: (id) => `/admin/wood-industry?order=${encodeURIComponent(id)}`,
  },
  RELEASED: {
    stage: "RELEASED",
    label: "ارسال‌شده به صف تولید",
    badgeVariant: "default",
    badgeClass:
      "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
    title: "سفارش آزادسازی شد و به صف خط تولید پیوست",
    description:
      "اپراتورهای خط تولید می‌توانند بارکد قطعات این سفارش را اسکن کرده و پیشرفت را مرحله‌به‌مرحله ثبت نمایند.",
    nextActionLabel: "مشاهده در مانیتور اسکن خط تولید (Kiosk)",
    getNextActionHref: () => "/admin/shop-floor",
  },
  LOST: {
    stage: "LOST",
    label: "لغو / از دست رفته",
    badgeVariant: "destructive",
    badgeClass:
      "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
    title: "سفارش بایگانی / لغو شده است",
    description: "این سفارش از جریان پیگیری خارج شده است و به خط تولید ارسال نمی‌شود.",
    nextActionLabel: "بازگشت به میز کارگاه",
    getNextActionHref: () => "/admin/wood-industry",
  },
};

export const QUOTE_EXPIRED_LABEL = "پیش‌فاکتور منقضی";

export function isOrderIntakeStage(value: unknown): value is OrderIntakeStage {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(INTAKE_STAGE_META, value);
}

export function resolveOrderIntakeStage(order: {
  intakeStage?: string | null;
  status?: string | null;
  isProforma?: boolean | null;
  designPending?: boolean | null;
}): OrderIntakeStage {
  if (isOrderIntakeStage(order.intakeStage)) {
    return order.intakeStage;
  }
  if (order.status === "CANCELLED") return "LOST";
  if (
    order.status === "IN_PROGRESS" ||
    order.status === "QUALITY_CHECK" ||
    order.status === "COMPLETED"
  ) {
    return "RELEASED";
  }
  if (order.designPending) return "AWAITING_MEASUREMENT";
  if (order.isProforma) return "QUOTED";
  return "CONFIRMED";
}

export function getIntakeStageMeta(stage: OrderIntakeStage): IntakeStageMeta {
  return INTAKE_STAGE_META[stage];
}

export function isQuoteExpired(
  order:
    | {
        quoteValidUntil?: string | Date | null;
        intakeStage?: string | null;
        isProforma?: boolean | null;
      }
    | null
    | undefined,
  now: Date = new Date(),
): boolean {
  if (!order?.quoteValidUntil) return false;
  if (
    order.intakeStage === "CONFIRMED" ||
    order.intakeStage === "RELEASED" ||
    order.intakeStage === "LOST"
  ) {
    return false;
  }
  if (
    order.isProforma === false &&
    order.intakeStage !== "QUOTED" &&
    order.intakeStage !== "ESTIMATE"
  ) {
    return false;
  }
  const ts = new Date(order.quoteValidUntil).getTime();
  if (Number.isNaN(ts)) return false;
  return ts < now.getTime();
}

export interface IntakeStageActions {
  canRecordMeasurement: boolean;
  canQuote: boolean;
  canConfirm: boolean;
  canMarkLost: boolean;
  canRelease: boolean;
}

export const PENDING_INTAKE_STAGES: readonly OrderIntakeStage[] = [
  "AWAITING_MEASUREMENT",
  "ESTIMATE",
  "READY_TO_QUOTE",
  "QUOTED",
  "CONFIRMED",
] as const;

export function getIntakeStageActions(stage: OrderIntakeStage): IntakeStageActions {
  return {
    canRecordMeasurement: stage === "AWAITING_MEASUREMENT" || stage === "ESTIMATE",
    canQuote: stage === "READY_TO_QUOTE" || stage === "QUOTED",
    canConfirm: stage === "QUOTED",
    canMarkLost: stage !== "RELEASED" && stage !== "LOST",
    canRelease: stage === "READY_TO_QUOTE" || stage === "QUOTED" || stage === "CONFIRMED",
  };
}

export function canRoleReleaseOrder(role?: string | null): boolean {
  return role === "ADMIN" || role === "MANAGER";
}
