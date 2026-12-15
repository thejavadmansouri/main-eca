/**
 * منطق ردیف‌های «درب کابینت» در گام دوم سفارش.
 *
 * هر ردیف = یک نمونهٔ مستقل طرح (designInstanceId) با تیراژ خودش.
 * خروجی همان AppliedDesignPart است تا مسیر تولید/برش/DXF/برگهٔ عملیات
 * که از قبل وجود دارد بدون تغییر کار کند.
 */

import { toAppliedParts, type AppliedDesignPart } from "./apply";
import { buildTemplate, getTemplate } from "./templates";
import type { DesignBuild, GeomPrimitive, ParamValue } from "./types";

/** الگوهای آمادهٔ درب کابینت (یک لنگه) از کتابخانهٔ فعلی */
export const CABINET_DOOR_TEMPLATE_CODES = [
  "KD-DOOR-FLAT",
  "KD-DOOR-SHAKER",
  "KD-CAB-DOOR-SHAKER-CNC",
  "KD-DOOR-GROOVE-V",
  "KD-DOOR-GROOVE-H",
  "KD-DOOR-DOUBLE-FRAME",
  "KD-DOOR-ARCH-CROWN",
  "KD-DOOR-GLASS",
  "KD-DOOR-SLAT",
] as const;

/** اجزای همراه سفارش درب (فقط به‌عنوان همراه، نه محصول مستقل) */
export const COMPANION_TEMPLATE_CODES = ["KD-CAB-DECOR-COLUMN", "KD-PANEL-FLUTED"] as const;

export type DoorRowMode = "READY" | "CUSTOM";

export interface DoorRowState {
  instanceId: string;
  templateCode: string;
  mode: DoorRowMode;
  name: string;
  /** تعداد لنگه از این طرح (تیراژ مستقل ردیف) */
  count: number;
  params: Record<string, ParamValue>;
}

export interface DoorRowPartLike {
  id: string;
  name: string;
  count: number;
  designInstanceId?: string;
  design?: DesignBuild;
  designPartKey?: string;
  unitRun?: number;
  unitName?: string;
  partType?: string;
  installMeta?: { sharedGroupKey?: string; usageKind?: string };
  sharedGroupKey?: string;
}

export interface DoorRowView extends DoorRowState {
  build: DesignBuild;
  parts: AppliedDesignPart[];
}

export function newInstanceId(prefix = "door"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** پارامترهای پیش‌فرض یک لنگه درب کابینت (ابعاد واقعی کارگاه، نه درب اتاق) */
export function cabinetDoorDefaults(
  widthMm = 400,
  heightMm = 716,
  thicknessMm = 18,
): Record<string, ParamValue> {
  return {
    width: widthMm,
    height: heightMm,
    thickness: thicknessMm,
    leaves: 1,
    swing: "RIGHT",
    colorSlot: "1",
    displayColor: "#efe2cc",
    core: "MDF",
    coatingType: "PVC_MEMBRANE",
    glossLevel: "MATTE",
    frameWidth: 60,
    borderLeft: 60,
    borderTop: 60,
    borderRight: 60,
    borderBottom: 60,
    grooveCount: 0,
    grooveDirection: "V",
    groovePitch: 0,
    grooveMargin: 20,
    grooveWidth: 6,
    grooveProfile: "RECT",
    cornerRadius: 0,
    surfaceCurved: false,
    crownRise: 0,
    crownMode: "INTERNAL",
    glassThickness: 6,
    glassRebate: 12,
    rows: 1,
    cols: 1,
    panelThickness: 16,
    gap: 3,
  };
}

export function buildDoorRowBuild(row: Pick<DoorRowState, "templateCode" | "params">): DesignBuild | null {
  const tpl = getTemplate(row.templateCode);
  if (!tpl) return null;
  // همیشه یک لنگه در هر ردیف؛ تیراژ از unitRun می‌آید نه از leaves
  return buildTemplate(row.templateCode, { ...row.params, leaves: 1 }) ?? null;
}

export function doorRowToParts(row: DoorRowState, build: DesignBuild): AppliedDesignPart[] {
  return toAppliedParts(build, {
    instanceId: row.instanceId,
    unitRun: Math.max(1, Math.round(row.count)),
    unitName: row.name,
  });
}

/** ساخت کامل ردیف: مدل + قطعات قابل ثبت در لیست برش */
export function materializeDoorRow(row: DoorRowState): { build: DesignBuild; parts: AppliedDesignPart[] } | null {
  const build = buildDoorRowBuild(row);
  if (!build) return null;
  return { build, parts: doorRowToParts(row, build) };
}

/**
 * بازخوانی ردیف‌ها از قطعات ذخیره‌شده (پیش‌نویس یا سفارش).
 * هر designInstanceId یک ردیف است؛ قطعات بدون طرح (دستی/اکسل) ردیف جدا نمی‌سازند.
 */
export function groupDoorRows(parts: DoorRowPartLike[]): DoorRowView[] {
  const byInstance = new Map<string, DoorRowPartLike[]>();
  for (const p of parts) {
    if (!p.designInstanceId || !p.design) continue;
    const list = byInstance.get(p.designInstanceId) ?? [];
    list.push(p);
    byInstance.set(p.designInstanceId, list);
  }
  const rows: DoorRowView[] = [];
  for (const [instanceId, list] of byInstance) {
    const first = list[0];
    const design = first.design!;
    const params = { ...design.params };
    const mode: DoorRowMode = params.rowMode === "CUSTOM" ? "CUSTOM" : "READY";
    delete params.rowMode;
    const count = Math.max(1, Math.round(first.unitRun ?? first.count ?? 1));
    const row: DoorRowState = {
      instanceId,
      templateCode: design.templateCode,
      mode,
      name: first.unitName || String(design.params.unitName || design.nameFa),
      count,
      params,
    };
    const build = buildDoorRowBuild(row);
    if (!build) continue;
    rows.push({ ...row, build, parts: doorRowToParts(row, build) });
  }
  return rows;
}

/** «ساخت مشابه»: نسخهٔ کاملاً مستقل با شناسهٔ جدید؛ ویرایش آن ردیف اصلی را تغییر نمی‌دهد. */
export function cloneDoorRow(row: DoorRowState, overrides?: Partial<Pick<DoorRowState, "name" | "count" | "params">>): DoorRowState {
  return {
    instanceId: newInstanceId("door"),
    templateCode: row.templateCode,
    mode: row.mode,
    name: overrides?.name ?? `${row.name} (مشابه)`,
    count: overrides?.count ?? row.count,
    params: { ...row.params, ...(overrides?.params ?? {}) },
  };
}

export interface GrooveMetrics {
  direction: "V" | "H";
  count: number;
  widthMm: number;
  /** محورهای شیار روی نیمهٔ چپ/پایین (یک ستون یا پنل) */
  axes: number[];
  /** گام محور تا محور (بین دو شیار متوالی) */
  pitchMm: number | null;
  /** فاصلهٔ آزاد بین دو شیار = گام − عرض شیار */
  freeGapMm: number | null;
  /** فاصلهٔ نقطهٔ شروع/پایان شیار از لبهٔ قطعه در راستای طول شیار */
  startMm: number | null;
  endMm: number | null;
  /** حاشیهٔ اولین محور از لبهٔ ناحیه */
  firstAxisOffsetMm: number | null;
}

/**
 * استخراج اندازه‌های شیار از همان هندسهٔ مدل (نه از حدس روی عکس).
 * برای قاب شیشه‌خور، شیارهای ستون چپ ملاک هستند (راست قرینه است).
 */
export function grooveMetrics(build: DesignBuild): GrooveMetrics | null {
  const grooveLines = build.geometry.primitives.filter(
    (p): p is Extract<GeomPrimitive, { kind: "line" }> => p.kind === "line" && p.layer === "GROOVE",
  );
  if (!grooveLines.length) return null;
  const widthMm = Number(build.params.grooveWidth ?? 6);
  const vertical = grooveLines[0].x1 === grooveLines[0].x2;
  const W = build.geometry.widthMm;
  const H = build.geometry.heightMm;
  // فقط شیارهای نیمهٔ چپ (برای عمودی) یا نیمهٔ بالا (برای افقی) تا قرینهٔ ستون راست دوبار حساب نشود
  const primary = grooveLines.filter((l) => (vertical ? l.x1 <= W / 2 + 0.01 : l.y1 <= H / 2 + 0.01));
  const lines = primary.length ? primary : grooveLines;
  const axes = [...new Set(lines.map((l) => (vertical ? l.x1 : l.y1)))].sort((a, b) => a - b);
  const pitchMm = axes.length > 1 ? Math.round((axes[1] - axes[0]) * 100) / 100 : null;
  const freeGapMm = pitchMm != null ? Math.round((pitchMm - widthMm) * 100) / 100 : null;
  const startMm = vertical ? Math.min(...lines.map((l) => Math.min(l.y1, l.y2))) : Math.min(...lines.map((l) => Math.min(l.x1, l.x2)));
  const endAlong = vertical ? Math.max(...lines.map((l) => Math.max(l.y1, l.y2))) : Math.max(...lines.map((l) => Math.max(l.x1, l.x2)));
  const endMm = vertical ? H - endAlong : W - endAlong;
  return {
    direction: vertical ? "V" : "H",
    count: axes.length,
    widthMm,
    axes,
    pitchMm,
    freeGapMm,
    startMm: Math.round(startMm * 100) / 100,
    endMm: Math.round(endMm * 100) / 100,
    firstAxisOffsetMm: axes.length ? axes[0] : null,
  };
}

/** خلاصهٔ قابل خواندن ردیف برای فهرست درب‌ها */
export function doorRowSummary(row: Pick<DoorRowView, "count" | "build">): string {
  const b = row.build;
  const w = Math.round(b.geometry.widthMm);
  const h = Math.round(b.geometry.heightMm);
  const t = Math.round(Number(b.params.thickness ?? 18));
  const bits = [`${w}×${h}×${t} mm`, `${row.count} عدد`];
  const doorModelCode = typeof b.params.doorModelCode === "string" ? b.params.doorModelCode.trim() : "";
  if (doorModelCode) bits.push(`طرح ${doorModelCode}`);
  const ralCode = typeof b.params.ralCode === "string" ? b.params.ralCode.trim() : "";
  if (ralCode) bits.push(`رنگ ${ralCode}`);
  if (b.parts.some((p) => p.category === "GLASS")) bits.push("شیشه‌خور");
  const gm = grooveMetrics(b);
  if (gm && gm.count > 0) bits.push(`${gm.count} شیار`);
  if (Number(b.params.cornerRadius ?? 0) > 0) bits.push(`گوشه‌گرد R${b.params.cornerRadius}`);
  if (b.params.surfaceCurved === true) bits.push("کِرو (نیازمند بررسی فنی)");
  return bits.join(" · ");
}

/** آیا این ردیف برای تولید نیاز به CNC دارد؟ از عملیات همان مدل، نه از ظاهر. */
export function rowNeedsCnc(row: Pick<DoorRowView, "build">): boolean {
  return row.build.cncOps.length > 0;
}

/** آیا سفارش فقط درب است (تجربهٔ جدید) یا چندمحصولی قدیمی (مسیر قبلی)؟ */
export function isDoorOnlyOrder(sections: Array<string | undefined | null>): boolean {
  const active = sections.filter((s): s is string => Boolean(s));
  return active.length === 0 || active.every((s) => s === "DOOR");
}

/** قطعات همراه ساده (تاج/پاخور) با طول برش مستقل از ارتفاع درب */
export interface CompanionSpec {
  kind: "CROWN" | "TOE_KICK";
  name: string;
  cutLengthMm: number;
  widthMm: number;
  thicknessMm: number;
  count: number;
  material: string;
  /** مشترک بین ردیف‌ها باشد تا دوبار محاسبه نشود */
  shared: boolean;
}

export function companionToPart(spec: CompanionSpec, instanceId: string): AppliedDesignPart {
  const sharedKey = spec.shared ? `companion-${spec.kind}` : undefined;
  return {
    id: `${instanceId}:${spec.kind.toLowerCase()}`,
    designInstanceId: instanceId,
    name: spec.name,
    // قرارداد موتور: widthMm = طول برش (span)، lengthMm = عرض پروفیل
    lengthMm: Math.round(spec.widthMm),
    widthMm: Math.round(spec.cutLengthMm),
    thicknessMm: Math.round(spec.thicknessMm),
    quantityPerUnit: 1,
    unitRun: Math.max(1, Math.round(spec.count)),
    count: Math.max(1, Math.round(spec.count)),
    partType: "CUSTOM",
    partCategory: "ACCESSORY",
    material: spec.material,
    rawMaterial: spec.material,
    materialCore: "MDF",
    grain: "HORIZONTAL",
    edgeL1: "PVC 2mm",
    edgeL2: "PVC 2mm",
    edgeW1: "-",
    edgeW2: "-",
    ignoreSectionRun: true,
    sheetNestable: true,
    unitName: spec.name,
    installMeta: {
      usageKind: "ACCESSORY",
      unitName: spec.name,
      sharedGroupKey: sharedKey,
      installLabelText: spec.name,
    },
    sharedGroupKey: sharedKey,
  } as AppliedDesignPart;
}