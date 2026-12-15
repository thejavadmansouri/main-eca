/**
 * موتور پارامتریک کتابخانهٔ طراحی کاردو.
 *
 * قواعد ثابت:
 * - واحد میلی‌متر، مبدأ بالا-چپ، X راست، Y پایین.
 * - هیچ عمق شیار/ابزار/دور اسپیندل/سرعت پیشروی حدس زده نمی‌شود؛ این مقادیر
 *   در ساخت اولیه `null` هستند و فقط با پروفایل تأییدشدهٔ مسئول فنی پر می‌شوند.
 * - پیش‌نمایش و DXF از همین `DesignGeometry` ساخته می‌شوند.
 */

import { hasAnyEdgeBanding } from "@/lib/piece-routing";
import type {
  CadBitType,
  CncOperation,
  ColorSlotId,
  CrossSectionSpec,
  DesignBuild,
  DesignGeometry,
  DesignParamSpec,
  DesignPart,
  DesignReadiness,
  DesignTemplate,
  EdgeDetailSpec,
  EdgeSpec,
  FacadeDetailSpec,
  FacadeStyle,
  GeomLayer,
  GeomPrimitive,
  GeomRole,
  GlassSpec,
  GrooveLineSpec,
  HardwareSpec,
  MaterialSpec,
  ParamValue,
  PartInstallMeta,
  PartRoute,
  ProductFamily,
  ReadinessIssue,
  ReadinessOverride,
  RouteStep,
  TemplateSource,
  UnitLeafConfig,
} from "./types";

export const MM = 1;

export const DEFAULT_COLOR_PALETTE: Record<string, { label: string; color: string; code: string }> = {
  BODY: { label: "بدنه (سفید صابونی)", color: "#f3eee4", code: "MDF-16-BODY-WHITE" },
  "1": { label: "رنگ ۱ — سفید مات", color: "#efe2cc", code: "MDF-18-COL1-MATTE" },
  "2": { label: "رنگ ۲ — بلوط روشن", color: "#c9a87c", code: "MDF-18-COL2-OAK" },
  "3": { label: "رنگ ۳ — گردویی تیره", color: "#8b5e3c", code: "MDF-18-COL3-WALNUT" },
  "4": { label: "رنگ ۴ — طوسی گرافیت", color: "#3f3f46", code: "MDF-18-COL4-GRAPHITE" },
  "5": { label: "رنگ ۵ — سبز مریم‌گلی", color: "#7c9082", code: "MDF-18-COL5-SAGE" },
};

export function resolveColorSlot(
  slot: ColorSlotId | undefined,
  fallbackColor = "#efe2cc",
  palette = DEFAULT_COLOR_PALETTE,
): { color: string; code: string; label: string } {
  if (!slot) return { color: fallbackColor, code: "MDF-18-RAW", label: "پیش‌فرض" };
  const entry = palette[String(slot)];
  if (!entry) return { color: fallbackColor, code: "MDF-18-RAW", label: String(slot) };
  return entry;
}

export function numberParam(params: Record<string, ParamValue>, key: string, fallback: number): number {
  const raw = params[key];
  if (raw === undefined || raw === null || raw === "") return fallback;
  const value = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

export function stringParam(params: Record<string, ParamValue>, key: string, fallback: string): string {
  const raw = params[key];
  return typeof raw === "string" && raw.trim() ? raw : fallback;
}

export function boolParam(params: Record<string, ParamValue>, key: string, fallback: boolean): boolean {
  const raw = params[key];
  return typeof raw === "boolean" ? raw : fallback;
}

const VALID_BIT_TYPES = new Set<CadBitType>(["V_BIT", "BALL_NOSE", "END_MILL", "FORM_CUTTER"]);

export function parseGrooveLines(raw: unknown): GrooveLineSpec[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string" && raw.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  } else {
    return [];
  }
  const out: GrooveLineSpec[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const lineIndex = Math.round(Number(rec.lineIndex));
    if (!Number.isFinite(lineIndex) || lineIndex < 1) continue;
    const bitType = typeof rec.bitType === "string" && VALID_BIT_TYPES.has(rec.bitType as CadBitType)
      ? (rec.bitType as CadBitType)
      : undefined;
    const bitDiameterMm = rec.bitDiameterMm != null && Number(rec.bitDiameterMm) > 0
      ? Number(rec.bitDiameterMm)
      : undefined;
    const cutDepthMm = rec.cutDepthMm != null && Number(rec.cutDepthMm) > 0
      ? Number(rec.cutDepthMm)
      : null;
    const spacingMm = rec.spacingMm != null && Number(rec.spacingMm) > 0
      ? Number(rec.spacingMm)
      : null;
    const passCount = rec.passCount != null && Number(rec.passCount) >= 1
      ? Math.round(Number(rec.passCount))
      : null;
    out.push({
      lineIndex,
      ...(bitType ? { bitType } : {}),
      ...(bitDiameterMm !== undefined ? { bitDiameterMm } : {}),
      ...(cutDepthMm !== null ? { cutDepthMm } : {}),
      ...(spacingMm !== null ? { spacingMm } : {}),
      ...(passCount !== null ? { passCount } : {}),
    });
  }
  return out;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function edgeSpec(front = "PVC 2mm", carcass = "PVC 1mm", kind: "FRONT" | "CARCASS" = "FRONT"): EdgeSpec {
  const band = kind === "FRONT" ? front : carcass;
  return { L1: band, L2: band, W1: band, W2: band };
}

export function defaultMaterial(
  core: "MDF" | "PVC" | "HDF" | "GLASS" | "WOOD" | "METAL" = "MDF",
  thicknessMm = 16,
  overrides: Partial<MaterialSpec> = {},
): MaterialSpec {
  if (core === "GLASS") {
    return glassMaterial(thicknessMm, overrides);
  }
  const finish = core === "PVC" ? "PVC فومیزه سفید" : core === "HDF" ? "فیبر پشت‌بند" : "ملامینه سفید";
  return {
    core,
    code: `${core}-${thicknessMm}-RAW`,
    finish,
    displayColor: "#e7d6b8",
    thicknessMm,
    grain: "VERTICAL",
    edges: edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"),
    coatingType: core === "PVC" ? "PVC_MEMBRANE" : "MELAMINE",
    glossLevel: "MATTE",
    backFinish: "همرنگ رو",
    provenance: "MODEL_DEFAULT",
    ...overrides,
  };
}

export function frontMaterial(thicknessMm = 18, overrides: Partial<MaterialSpec> = {}): MaterialSpec {
  return defaultMaterial("MDF", thicknessMm, {
    finish: "روکش MDF سفید مات",
    displayColor: "#efe2cc",
    edges: edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"),
    coatingType: "PVC_MEMBRANE",
    glossLevel: "MATTE",
    backFinish: "سفید پشت",
    colorSlot: 1,
    ...overrides,
  });
}

/** متریال مستقل شیشه — هرگز با HDF یا MDF ادغام نمی‌شود. */
export function glassMaterial(thicknessMm = 6, overrides: Partial<MaterialSpec> = {}): MaterialSpec {
  return {
    core: "GLASS",
    code: `GLASS-${thicknessMm}-TEMPERED`,
    finish: "شیشه سکوریت شفاف",
    displayColor: "#cfe8ee",
    thicknessMm,
    grain: "NONE",
    edges: {},
    coatingType: "TEMPERED_GLASS",
    glossLevel: "GLOSS",
    provenance: "MODEL_DEFAULT",
    ...overrides,
  };
}

export class GeomBuilder {
  private counter = 0;
  readonly primitives: GeomPrimitive[] = [];

  private id(prefix: string): string {
    this.counter += 1;
    return `${prefix}-${this.counter}`;
  }

  rect(
    layer: GeomLayer,
    role: GeomRole,
    x: number,
    y: number,
    w: number,
    h: number,
    opId?: string,
    extra?: { slotKey?: string; fill?: string; label?: string },
  ): string {
    const id = this.id(layer.toLowerCase());
    this.primitives.push({ id, kind: "rect", layer, role, x, y, w, h, opId, ...extra });
    return id;
  }

  line(
    layer: GeomLayer,
    role: GeomRole,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    opId?: string,
    slotKey?: string,
    meta?: {
      lineIndex?: number;
      bitType?: CadBitType;
      bitDiameterMm?: number;
      cutDepthMm?: number | null;
      passCount?: number | null;
    },
  ): string {
    const id = this.id(layer.toLowerCase());
    this.primitives.push({ id, kind: "line", layer, role, x1, y1, x2, y2, opId, slotKey, ...meta });
    return id;
  }

  circle(
    layer: GeomLayer,
    role: GeomRole,
    cx: number,
    cy: number,
    r: number,
    opId?: string,
    slotKey?: string,
  ): string {
    const id = this.id(layer.toLowerCase());
    this.primitives.push({ id, kind: "circle", layer, role, cx, cy, r, opId, slotKey });
    return id;
  }

  arc(
    layer: GeomLayer,
    role: GeomRole,
    cx: number,
    cy: number,
    r: number,
    startDeg: number,
    endDeg: number,
    opId?: string,
    slotKey?: string,
  ): string {
    const id = this.id(layer.toLowerCase());
    this.primitives.push({ id, kind: "arc", layer, role, cx, cy, r, startDeg, endDeg, opId, slotKey });
    return id;
  }

  polyline(
    layer: GeomLayer,
    role: GeomRole,
    points: Array<[number, number]>,
    closed = true,
    opId?: string,
    slotKey?: string,
  ): string {
    const id = this.id(layer.toLowerCase());
    this.primitives.push({ id, kind: "polyline", layer, role, points, closed, opId, slotKey });
    return id;
  }
}

export function geometryOf(
  widthMm: number,
  heightMm: number,
  primitives: GeomPrimitive[],
  crossSections?: CrossSectionSpec[],
): DesignGeometry {
  return {
    widthMm: Math.max(0, Math.round(widthMm * 100) / 100),
    heightMm: Math.max(0, Math.round(heightMm * 100) / 100),
    unit: "mm",
    origin: "TOP_LEFT",
    axes: "X_RIGHT_Y_DOWN",
    primitives,
    ...(crossSections?.length ? { crossSections } : {}),
  };
}

/** نقطه‌های یک کمان برای پیش‌نمایش و برش بیرونی */
export function arcPoints(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  steps = 48,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const from = (startDeg * Math.PI) / 180;
  const to = (endDeg * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** دوربری مستطیل با گوشه‌های گرد (شعاع مستقل هر گوشه قابل تنظیم نیست؛ یک شعاع برای چهار گوشه) */
export function roundedRectPoints(W: number, H: number, r: number): Array<[number, number]> {
  const rad = clamp(r, 0, Math.min(W, H) / 2);
  if (rad <= 0.01) return [[0, 0], [W, 0], [W, H], [0, H]];
  const pts: Array<[number, number]> = [];
  // بالا-چپ → بالا-راست → پایین-راست → پایین-چپ (جهت ساعتگرد در دستگاه Y رو به پایین)
  pts.push([rad, 0], [W - rad, 0]);
  pts.push(...arcPoints(W - rad, rad, rad, -90, 0, 12));
  pts.push([W, H - rad]);
  pts.push(...arcPoints(W - rad, H - rad, rad, 0, 90, 12));
  pts.push([rad, H]);
  pts.push(...arcPoints(rad, H - rad, rad, 90, 180, 12));
  pts.push([0, rad]);
  pts.push(...arcPoints(rad, rad, rad, 180, 270, 12));
  return pts;
}

export type FacadeContext = {
  width: number;
  height: number;
  thickness: number;
  style: FacadeStyle;
  frameBorders: { left: number; top: number; right: number; bottom: number };
  grooveCount: number;
  grooveDirection: "V" | "H";
  groovePitch: number;
  grooveMargin: number;
  grooveWidth?: number;
  grooveStartMm?: number;
  grooveEndMm?: number;
  grooveLines?: GrooveLineSpec[];
  /** مقطع شیار (فقط شکل هندسی؛ عمق و ابزار از پروفایل فنی تأیید می‌شود) */
  grooveProfile?: "V" | "RECT" | "ROUND";
  /** شعاع گردی گوشه‌های لنگه (مستقل از قوس تاج و انحنای سطح) */
  cornerRadius?: number;
  /** «کِرو»: انحنای سطح خود لنگه؛ تا تأیید مشخصات ساخت نیازمند بررسی فنی است */
  surfaceCurved?: boolean;
  slatCount?: number;
  slatWidth?: number;
  slatGap?: number;
  crownRise: number;
  crownMode: "INTERNAL" | "OUTLINE";
  glass: boolean;
  glassOpeningShape?: "RECT" | "ARCH";
  glassRebate: number;
  glassSeatDepthMm?: number | null;
  glassRetention?: GlassSpec["retentionMethod"];
  glassType?: string;
  rows: number;
  cols: number;
  panelThickness: number;
  glassThickness: number;
  partKey: string;
  material: MaterialSpec;
  panelMaterial?: MaterialSpec;
  glassMaterialSpec?: MaterialSpec;
  miterEdges?: Partial<Record<"L1" | "L2" | "W1" | "W2", boolean>>;
  miterMeasureFrom?: "LONG_TIP" | "SHORT_TIP";
  swing?: HardwareSpec["swing"];
  hingeType?: HardwareSpec["hingeType"];
  hingeCount?: number;
  hingeCupDepthMm?: number;
  handleType?: HardwareSpec["handleType"];
  handleCCMm?: number;
  handleEdgeOffsetMm?: number;
  steelStripColor?: "NONE" | "GOLD" | "SILVER" | "BLACK" | "CUSTOM";
  steelStripWidthMm?: number;
  linerLed?: boolean;
  linerWidthMm?: number;
  installMeta?: PartInstallMeta;
};

export type FacadeResult = {
  geometry: GeomPrimitive[];
  crossSections: CrossSectionSpec[];
  grooves: Array<{
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    target: "panel" | "stile-left" | "stile-right";
    lineIndex: number;
    bitType?: CadBitType;
    bitDiameterMm?: number;
    cutDepthMm?: number | null;
    passCount?: number | null;
  }>;
  inner: { x: number; y: number; w: number; h: number } | null;
  parts: DesignPart[];
  ops: CncOperation[];
  validationIssues: ReadinessIssue[];
};

function grooveLines(
  gb: GeomBuilder,
  ctx: FacadeContext,
  area: { x: number; y: number; w: number; h: number },
  target: "panel" | "stile-left" | "stile-right",
): { grooves: FacadeResult["grooves"]; outOfBounds: boolean } {
  const count = Math.max(0, Math.round(ctx.grooveCount));
  if (count < 1) return { grooves: [], outOfBounds: false };
  const vertical = ctx.grooveDirection === "V";
  const span = vertical ? area.w : area.h;
  const lengthSpan = vertical ? area.h : area.w;
  const margin = ctx.grooveMargin;
  const startAlong = ctx.grooveStartMm && ctx.grooveStartMm > 0 ? ctx.grooveStartMm : margin;
  const endAlong = ctx.grooveEndMm && ctx.grooveEndMm > 0 ? ctx.grooveEndMm : lengthSpan - margin;
  if (2 * margin >= span || startAlong < 0 || endAlong > lengthSpan || startAlong >= endAlong) {
    return { grooves: [], outOfBounds: true };
  }
  const usable = Math.max(1, span - 2 * margin);
  const pitch = ctx.groovePitch > 0 ? ctx.groovePitch : usable / (count + 1);
  const specByIndex = new Map<number, GrooveLineSpec>(
    (ctx.grooveLines ?? []).map((g) => [g.lineIndex, g]),
  );
  const hasPerLineSpacing = (ctx.grooveLines ?? []).some((g) => g.spacingMm != null && g.spacingMm > 0);
  if (!hasPerLineSpacing && ctx.groovePitch > 0 && margin + pitch * count > span - margin + 0.01) {
    return { grooves: [], outOfBounds: true };
  }
  const out: FacadeResult["grooves"] = [];
  let prevOffset = margin;
  for (let i = 1; i <= count; i++) {
    const spec = specByIndex.get(i);
    const stepSpacing =
      spec?.spacingMm != null && Number.isFinite(spec.spacingMm) && spec.spacingMm > 0
        ? spec.spacingMm
        : pitch;
    const offset = Math.round((prevOffset + stepSpacing) * 100) / 100;
    prevOffset = offset;
    if (offset >= span - margin + 0.01) {
      return { grooves: out, outOfBounds: true };
    }
    const meta = {
      lineIndex: i,
      ...(spec?.bitType ? { bitType: spec.bitType } : {}),
      ...(spec?.bitDiameterMm !== undefined ? { bitDiameterMm: spec.bitDiameterMm } : {}),
      ...(spec?.cutDepthMm !== undefined ? { cutDepthMm: spec.cutDepthMm } : {}),
      ...(spec?.passCount !== undefined ? { passCount: spec.passCount } : {}),
    };
    const id = vertical
      ? gb.line("GROOVE", "groove", area.x + offset, area.y + startAlong, area.x + offset, area.y + endAlong, undefined, ctx.partKey, meta)
      : gb.line("GROOVE", "groove", area.x + startAlong, area.y + offset, area.x + endAlong, area.y + offset, undefined, ctx.partKey, meta);
    out.push({
      id,
      x1: vertical ? area.x + offset : area.x + startAlong,
      y1: vertical ? area.y + startAlong : area.y + offset,
      x2: vertical ? area.x + offset : area.x + endAlong,
      y2: vertical ? area.y + endAlong : area.y + offset,
      target,
      ...meta,
    });
  }
  return { grooves: out, outOfBounds: false };
}

/**
 * هندسهٔ یک لنگه درب/نما. این تابع هم نمای یک‌تکه و هم قاب ۵ تکهٔ شیکر
 * (با عرض مستقل چهار طرف قاب)، شیشه‌خور، میله‌ای و جزئیات یراق/مقطع را می‌سازد.
 */
export function buildLeaf(ctx: FacadeContext): FacadeResult {
  const gb = new GeomBuilder();
  const W = ctx.width;
  const H = ctx.height;
  const T = ctx.thickness;
  const b = ctx.frameBorders;
  const validationIssues: ReadinessIssue[] = [];
  const crossSections: CrossSectionSpec[] = [];

  // قاب ۵ تکه مونتاژی در برابر قاب یک‌تکه CNC
  const isAssembledFrame =
    ctx.style === "SHAKER" ||
    ctx.style === "DOUBLE_FRAME" ||
    ctx.style === "GLASS" ||
    ctx.style === "LOUVER_SLAT";
  const isOnePieceFramedCnc = ctx.style === "SHAKER_CNC";
  const hasFrameGeometry = isAssembledFrame || isOnePieceFramedCnc;

  if (hasFrameGeometry) {
    if (b.left + b.right >= W || b.top + b.bottom >= H || b.left < 0 || b.right < 0 || b.top < 0 || b.bottom < 0) {
      validationIssues.push({
        code: "FRAME_EXCEEDS_OPENING",
        label: `مجموع پهنای قاب (${b.left}+${b.right} یا ${b.top}+${b.bottom} mm) از اندازهٔ قطعه (${W}×${H} mm) بزرگ‌تر یا مساوی است.`,
        severity: "blocker",
        partKey: ctx.partKey,
      });
    }
  }

  const inner = hasFrameGeometry
    ? {
        x: clamp(b.left, 0, Math.max(0, W - 1)),
        y: clamp(b.top, 0, Math.max(0, H - 1)),
        w: Math.max(1, W - b.left - b.right),
        h: Math.max(1, H - b.top - b.bottom),
      }
    : { x: 0, y: 0, w: W, h: H };

  // شکل لنگه: گوشه‌گرد و «کِرو» (انحنای سطح) مستقل از قوس تاج
  const cornerR = ctx.cornerRadius ?? 0;
  if (cornerR > 0 && cornerR >= Math.min(W, H) / 2) {
    validationIssues.push({
      code: "CORNER_RADIUS_INVALID",
      label: `شعاع گوشه (${cornerR} mm) باید کوچک‌تر از نصف کوچک‌ترین بُعد لنگه (${Math.round(Math.min(W, H) / 2)} mm) باشد.`,
      severity: "blocker",
      partKey: ctx.partKey,
    });
  }
  if (ctx.surfaceCurved) {
    // «کِرو» انحنای سطح خود لنگه است، نه گردی گوشه یا قوس بالای درب.
    // تا وقتی مشخصات ساخت (قالب/پرس/ابزار) تأیید نشده، تولید مسدود می‌ماند.
    validationIssues.push({
      code: "SURFACE_CURVATURE_REVIEW",
      label: "«کِرو» (انحنای سطح لنگه) نیازمند بررسی فنی است: شعاع انحنا، روش شکل‌دهی و ابزار باید توسط مسئول فنی تأیید شود. این گزینه با گردی گوشه و قوس تاج فرق دارد.",
      severity: "blocker",
      partKey: ctx.partKey,
    });
  }

  // دوربری بیرونی
  if (ctx.style === "ARCH_CROWN" && ctx.crownRise > 0 && ctx.crownMode === "OUTLINE") {
    const rise = clamp(ctx.crownRise, 1, H / 3);
    const r = (W * W) / (8 * rise) + rise / 2;
    const cx = W / 2;
    const cy = rise + r;
    const half = Math.asin(clamp((W / 2) / r, -1, 1));
    const start = Math.PI / 2 - half;
    const end = Math.PI / 2 + half;
    const pts: Array<[number, number]> = arcPoints(cx, cy, r, (start * 180) / Math.PI, (end * 180) / Math.PI);
    const outer: Array<[number, number]> = [[0, H], ...pts, [W, H]];
    gb.polyline("OUTLINE", "cut", outer, true, undefined, ctx.partKey);
  } else if (cornerR > 0 && cornerR < Math.min(W, H) / 2) {
    gb.polyline("OUTLINE", "cut", roundedRectPoints(W, H, cornerR), true, undefined, ctx.partKey);
  } else {
    gb.rect("OUTLINE", "cut", 0, 0, W, H, undefined, {
      slotKey: ctx.partKey,
      fill: ctx.material.displayColor,
    });
  }

  if (hasFrameGeometry) {
    gb.rect(
      isOnePieceFramedCnc ? "POCKET" : "INNER",
      ctx.glass || isOnePieceFramedCnc ? "pocket" : "cut",
      inner.x,
      inner.y,
      inner.w,
      inner.h,
      undefined,
      {
        slotKey: ctx.partKey,
        fill: ctx.glass ? "#cfe8ee" : ctx.panelMaterial?.displayColor,
      },
    );
    if (isAssembledFrame) {
      // خطوط اتصال ستون و قید در قاب مونتاژی (نمایش پهنای واقعی چپ و راست)
      gb.line("DISPLAY", "display", inner.x, 0, inner.x, inner.y, undefined, ctx.partKey);
      gb.line("DISPLAY", "display", inner.x + inner.w, 0, inner.x + inner.w, inner.y, undefined, ctx.partKey);
      gb.line("DISPLAY", "display", inner.x, inner.y + inner.h, inner.x, H, undefined, ctx.partKey);
      gb.line("DISPLAY", "display", inner.x + inner.w, inner.y + inner.h, inner.x + inner.w, H, undefined, ctx.partKey);
    }
  }

  if (ctx.style === "DOUBLE_FRAME") {
    const insetL = Math.min(inner.w / 4, b.left / 2);
    const insetT = Math.min(inner.h / 4, b.top / 2);
    gb.rect("INNER", "cut", inner.x + insetL, inner.y + insetT, inner.w - 2 * insetL, inner.h - 2 * insetT, undefined, {
      slotKey: ctx.partKey,
    });
  }

  if (
    (ctx.style === "ARCH_CROWN" && ctx.crownRise > 0 && ctx.crownMode === "INTERNAL") ||
    (ctx.glass && ctx.glassOpeningShape === "ARCH" && ctx.crownRise > 0)
  ) {
    const rise = clamp(ctx.crownRise, 1, H / 3);
    const r = (inner.w * inner.w) / (8 * rise) + rise / 2;
    const cx = inner.x + inner.w / 2;
    const cy = inner.y + rise + r;
    const half = Math.asin(clamp((inner.w / 2) / r, -1, 1));
    gb.arc("DISPLAY", "display", cx, cy, r, 180 + (90 - (half * 180) / Math.PI), 360 - (90 - (half * 180) / Math.PI), undefined, ctx.partKey);
  }

  // تقسیم‌بندی پنل/شیشه
  if (ctx.rows > 1 || ctx.cols > 1) {
    for (let i = 1; i < Math.max(1, Math.round(ctx.cols)); i++) {
      const x = inner.x + (inner.w * i) / Math.round(ctx.cols);
      gb.line("DISPLAY", "display", x, inner.y, x, inner.y + inner.h, undefined, ctx.partKey);
    }
    for (let i = 1; i < Math.max(1, Math.round(ctx.rows)); i++) {
      const y = inner.y + (inner.h * i) / Math.round(ctx.rows);
      gb.line("DISPLAY", "display", inner.x, y, inner.x + inner.w, y, undefined, ctx.partKey);
    }
  }

  const parts: DesignPart[] = [];
  const ops: CncOperation[] = [];
  let grooves: FacadeResult["grooves"] = [];

  // لبه‌ها و فارسی‌بر
  const miterMeasure = ctx.miterMeasureFrom ?? "LONG_TIP";
  const hasMiter = ctx.miterEdges && Object.values(ctx.miterEdges).some(Boolean);
  if (hasMiter) {
    crossSections.push({
      kind: "MITER_EDGE",
      title: `فارسی‌بر ۴۵ درجه (مبنا: ${miterMeasure === "LONG_TIP" ? "نوک بلند" : "نوک کوتاه"})`,
      thicknessMm: T,
      miterAngleDeg: 45,
      measureFrom: miterMeasure,
    });
  }

  // مشخصات یراق و کنترل تداخل
  const hingeCount = ctx.hingeCount ?? (H >= 1600 ? 4 : H >= 900 ? 3 : 2);
  const hingeCupDepth = ctx.hingeCupDepthMm ?? 13;
  const remainingThickness = T - hingeCupDepth;
  const hardwareSpec: HardwareSpec = {
    swing: ctx.swing ?? "RIGHT",
    hingeType: ctx.hingeType ?? "SOFT_CLOSE",
    hingeCount,
    hingeCupDiameterMm: 35,
    hingeCupDepthMm: hingeCupDepth,
    hingeEdgeCenterMm: 22.5,
    remainingThicknessMm: remainingThickness,
    handleType: ctx.handleType ?? "TWO_HOLE",
    handleCCMm: ctx.handleCCMm ?? 128,
    handleEdgeOffsetMm: ctx.handleEdgeOffsetMm ?? 35,
  };

  if (hingeCount > 0 && remainingThickness < 3) {
    validationIssues.push({
      code: "HINGE_DEPTH_EXCEEDS_THICKNESS",
      label: `عمق گازور لولا (${hingeCupDepth} mm) برای ضخامت قطعه (${T} mm) بیش از حد مجاز است؛ ضخامت باقی‌مانده (${remainingThickness} mm) کمتر از ۳ میلی‌متر است.`,
      severity: "blocker",
      partKey: ctx.partKey,
    });
  }

  if (hasFrameGeometry && ctx.glass && hingeCount > 0) {
    const hingeSideBorder = ctx.swing === "LEFT" ? b.left : b.right;
    // مرکز گازور ۲۲.۵ + شعاع ۱۷.۵ = ۴۰ میلی‌متر از لبه؛ اگر پهنای قاب کمتر از ۴۰ باشد با بازشوی شیشه تداخل دارد
    if (hingeSideBorder > 0 && hingeSideBorder < 40) {
      validationIssues.push({
        code: "HARDWARE_COLLISION",
        label: `تداخل گازور لولا (نیازمند حداقل ۴۰ mm از لبه) با بازشوی شیشه در ستون قاب (${hingeSideBorder} mm).`,
        severity: "blocker",
        partKey: ctx.partKey,
      });
    }
  }

  const makePart = (
    key: string,
    name: string,
    category: DesignPart["category"],
    w: number,
    h: number,
    thickness: number,
    quantity: number,
    edge: EdgeSpec,
    geometry: GeomPrimitive[],
    workFace: DesignPart["workFace"] = "FRONT",
    measureFrom: DesignPart["measureFrom"] = hasMiter ? miterMeasure : "OUTER",
    extra?: Partial<DesignPart>,
  ): DesignPart => {
    const miterAllowance = hasMiter && measureFrom === "SHORT_TIP" ? Math.round(thickness * 2) : 0;
    const trimAllowance = category === "FRONT" || category === "COLUMN" ? 2 + miterAllowance : 0;
    return {
      key,
      name,
      category,
      quantityPerUnit: quantity,
      raw: {
        lengthMm: Math.round((h + trimAllowance) * 100) / 100,
        widthMm: Math.round((w + trimAllowance) * 100) / 100,
        thicknessMm: thickness,
      },
      final: {
        lengthMm: Math.round(h * 100) / 100,
        widthMm: Math.round(w * 100) / 100,
        thicknessMm: thickness,
      },
      grain: ctx.material.grain ?? (h >= w ? "VERTICAL" : "HORIZONTAL"),
      edge,
      workFace,
      measureFrom,
      material: { ...ctx.material, thicknessMm: thickness },
      geometry,
      facade:
        category === "FRONT" || category === "COLUMN"
          ? { style: ctx.style, params: { width: w, height: h, thickness, borderLeft: b.left, borderRight: b.right, borderTop: b.top, borderBottom: b.bottom } }
          : undefined,
      hardwareSpec: category === "FRONT" ? hardwareSpec : undefined,
      installMeta: ctx.installMeta ? { ...ctx.installMeta } : undefined,
      ...extra,
    };
  };

  const partGeom = (w: number, h: number, layer: GeomLayer = "OUTLINE"): GeomPrimitive[] => {
    const g = new GeomBuilder();
    g.rect(layer, "cut", 0, 0, w, h);
    return g.primitives;
  };

  const localizeGrooves = (
    baseX: number,
    baseY: number,
    w: number,
    h: number,
    source: FacadeResult["grooves"],
  ): { geometry: GeomPrimitive[]; ids: string[] } => {
    const geometry = partGeom(w, h);
    const ids: string[] = [];
    for (const groove of source) {
      const id = `groove-local-${ids.length + 1}`;
      geometry.push({
        id,
        kind: "line",
        layer: "GROOVE",
        role: "groove",
        x1: groove.x1 - baseX,
        y1: groove.y1 - baseY,
        x2: groove.x2 - baseX,
        y2: groove.y2 - baseY,
        lineIndex: groove.lineIndex,
        ...(groove.bitType ? { bitType: groove.bitType } : {}),
        ...(groove.bitDiameterMm !== undefined ? { bitDiameterMm: groove.bitDiameterMm } : {}),
        ...(groove.cutDepthMm !== undefined ? { cutDepthMm: groove.cutDepthMm } : {}),
        ...(groove.passCount !== undefined ? { passCount: groove.passCount } : {}),
      });
      ids.push(id);
    }
    return { geometry, ids };
  };

  if (isAssembledFrame) {
    // اصلاح رگرسیون ۱: عرض مستقل هر چهار عضو قاب (چپ، راست، بالا، پایین)
    const stileLeftW = Math.max(1, b.left);
    const stileRightW = Math.max(1, b.right);
    const stileH = Math.max(1, H - b.top - b.bottom);
    const railW = Math.max(1, inner.w);
    const railTopH = Math.max(1, b.top);
    const railBottomH = Math.max(1, b.bottom);

    let stileLeftGeom = partGeom(stileLeftW, stileH);
    let stileRightGeom = partGeom(stileRightW, stileH);
    let leftGrooveIds: string[] = [];
    let rightGrooveIds: string[] = [];

    if (ctx.glass) {
      // اصلاح رگرسیون ۲: شیشه با متریال مستقل GLASS، اندازهٔ نمایان و اندازهٔ سفارش شیشه با نشیمن
      const seatW = Math.max(0, ctx.glassRebate);
      const clearance = 2;
      const visibleW = Math.max(1, inner.w);
      const visibleH = Math.max(1, inner.h);
      const orderW = Math.max(1, Math.round((visibleW + 2 * seatW - clearance) * 100) / 100);
      const orderH = Math.max(1, Math.round((visibleH + 2 * seatW - clearance) * 100) / 100);
      const glassSpec: GlassSpec = {
        openingShape: ctx.glassOpeningShape ?? "RECT",
        rows: ctx.rows,
        cols: ctx.cols,
        visibleWidthMm: visibleW,
        visibleHeightMm: visibleH,
        orderWidthMm: orderW,
        orderHeightMm: orderH,
        thicknessMm: ctx.glassThickness,
        seatWidthMm: seatW,
        seatDepthMm: ctx.glassSeatDepthMm ?? null,
        clearanceMm: clearance,
        retentionMethod: ctx.glassRetention ?? "BEAD",
        glassType: ctx.glassType ?? "سکوریت شفاف",
      };
      const gMat =
        ctx.glassMaterialSpec ??
        glassMaterial(ctx.glassThickness, {
          finish: `شیشه ${glassSpec.glassType}`,
        });

      crossSections.push({
        kind: "GLASS_SEAT",
        title: `نشیمن شیشه (عرض پاکت ${seatW} mm · شیشه ${ctx.glassThickness} mm)`,
        thicknessMm: T,
        widthMm: seatW,
        depthMm: glassSpec.seatDepthMm,
        glassThicknessMm: ctx.glassThickness,
      });

      parts.push(
        makePart(
          "glass",
          "شیشه سکوریت",
          "GLASS",
          orderW,
          orderH,
          ctx.glassThickness,
          1,
          {},
          partGeom(orderW, orderH),
          "FRONT",
          "INNER",
          {
            material: gMat,
            raw: { lengthMm: orderH, widthMm: orderW, thicknessMm: ctx.glassThickness },
            final: { lengthMm: orderH, widthMm: orderW, thicknessMm: ctx.glassThickness },
            glassSpec,
            installMeta: {
              ...ctx.installMeta,
              usageKind: "GLASS_PANE",
            },
          },
        ),
      );

      if (ctx.grooveCount > 0) {
        const leftRes = grooveLines(gb, ctx, { x: 0, y: b.top, w: stileLeftW, h: inner.h }, "stile-left");
        const rightRes = grooveLines(gb, ctx, { x: W - stileRightW, y: b.top, w: stileRightW, h: inner.h }, "stile-right");
        if (leftRes.outOfBounds || rightRes.outOfBounds) {
          validationIssues.push({
            code: "GROOVE_OUT_OF_BOUNDS",
            label: "شیارهای روی ستون قاب بیرون از محدودهٔ مجاز ستون قرار می‌گیرند.",
            severity: "blocker",
            partKey: ctx.partKey,
          });
        }
        grooves = [...leftRes.grooves, ...rightRes.grooves];
        const leftLocal = localizeGrooves(0, b.top, stileLeftW, inner.h, leftRes.grooves);
        const rightLocal = localizeGrooves(W - stileRightW, b.top, stileRightW, inner.h, rightRes.grooves);
        stileLeftGeom = leftLocal.geometry;
        stileRightGeom = rightLocal.geometry;
        leftGrooveIds = leftLocal.ids;
        rightGrooveIds = rightLocal.ids;
        if (leftGrooveIds.length) {
          ops.push(makeGrooveOp("cnc-stile-left", "stile-left", "شیار تزئینی ستون چپ", leftGrooveIds, ctx));
        }
        if (rightGrooveIds.length) {
          ops.push(makeGrooveOp("cnc-stile-right", "stile-right", "شیار تزئینی ستون راست", rightGrooveIds, ctx));
        }
      }

      // پاکت شیشه با عرض واقعی هر ستون (چپ و راست مستقل)
      const rebateLeft = clamp(ctx.glassRebate, 1, Math.max(1, Math.min(stileLeftW / 2, inner.h / 2)));
      const rebateRight = clamp(ctx.glassRebate, 1, Math.max(1, Math.min(stileRightW / 2, inner.h / 2)));
      const pocketLeftId = "pocket-glass-left";
      const pocketRightId = "pocket-glass-right";
      stileLeftGeom = [
        ...stileLeftGeom,
        { id: pocketLeftId, kind: "rect", layer: "POCKET", role: "pocket", x: Math.max(0, stileLeftW - rebateLeft), y: 0, w: rebateLeft, h: stileH },
      ];
      stileRightGeom = [
        ...stileRightGeom,
        { id: pocketRightId, kind: "rect", layer: "POCKET", role: "pocket", x: 0, y: 0, w: rebateRight, h: stileH },
      ];
      ops.push(
        {
          id: "cnc-glass-pocket-left",
          partKey: "stile-left",
          face: "FRONT",
          type: "POCKET",
          label: "پاکت شیشه ستون چپ",
          geometryIds: [pocketLeftId],
          widthMm: rebateLeft,
          depthMm: null,
          depthSource: "UNSET",
          depthReference: "FRONT_FACE",
          toolFamily: null,
          toolProfile: null,
          passes: null,
          passDepthMm: null,
          order: 2,
          prerequisite: leftGrooveIds.length ? ["cnc-stile-left"] : [],
          requiresApproval: true,
        },
        {
          id: "cnc-glass-pocket-right",
          partKey: "stile-right",
          face: "FRONT",
          type: "POCKET",
          label: "پاکت شیشه ستون راست",
          geometryIds: [pocketRightId],
          widthMm: rebateRight,
          depthMm: null,
          depthSource: "UNSET",
          depthReference: "FRONT_FACE",
          toolFamily: null,
          toolProfile: null,
          passes: null,
          passDepthMm: null,
          order: 2,
          prerequisite: rightGrooveIds.length ? ["cnc-stile-right"] : [],
          requiresApproval: true,
        },
      );
    } else if (ctx.style === "LOUVER_SLAT") {
      // مدل میله‌ای / لوور: میله‌های افقی یا عمودی با تعداد، عرض و فاصله مشخص
      const slatCount = clamp(Math.round(ctx.slatCount ?? 8), 2, 40);
      const slatWidth = clamp(ctx.slatWidth ?? 45, 15, 200);
      const slatGap = clamp(ctx.slatGap ?? 8, 0, 50);
      for (let i = 0; i < slatCount; i++) {
        const y = inner.y + i * (slatWidth + slatGap);
        if (y + slatWidth > inner.y + inner.h + 0.5) break;
        gb.rect("INNER", "cut", inner.x, y, inner.w, slatWidth, undefined, { slotKey: ctx.partKey });
      }
      parts.push(
        makePart(
          "slat",
          "میلهٔ لوور نما",
          "FRONT",
          Math.max(1, inner.w),
          slatWidth,
          ctx.panelThickness,
          slatCount,
          edgeSpec("PVC 1mm", "PVC 1mm", "FRONT"),
          partGeom(inner.w, slatWidth),
          "FRONT",
          "INNER",
          {
            material: ctx.panelMaterial ?? { ...ctx.material, thicknessMm: ctx.panelThickness },
          },
        ),
      );
    } else {
      let panelGeom = partGeom(inner.w, inner.h);
      let panelGrooveIds: string[] = [];
      if (ctx.grooveCount > 0) {
        const gRes = grooveLines(gb, ctx, inner, "panel");
        if (gRes.outOfBounds) {
          validationIssues.push({
            code: "GROOVE_OUT_OF_BOUNDS",
            label: "شیارهای پنل وسط بیرون از محدودهٔ مجاز پنل قرار می‌گیرند.",
            severity: "blocker",
            partKey: "panel",
          });
        }
        grooves = gRes.grooves;
        const local = localizeGrooves(inner.x, inner.y, inner.w, inner.h, grooves);
        panelGeom = local.geometry;
        panelGrooveIds = local.ids;
        if (panelGrooveIds.length) {
          ops.push(makeGrooveOp("cnc-panel", "panel", "شیار روی پنل وسط", panelGrooveIds, ctx));
        }
      }
      parts.push(
        makePart(
          "panel",
          "پنل وسط قاب",
          "FRONT",
          Math.max(1, inner.w),
          Math.max(1, inner.h),
          ctx.panelThickness,
          1,
          {},
          panelGeom,
          "FRONT",
          "INNER",
          {
            material: ctx.panelMaterial ?? { ...ctx.material, thicknessMm: ctx.panelThickness },
          },
        ),
      );
    }

    parts.push(
      makePart("stile-left", "ستون چپ قاب", "FRONT", stileLeftW, stileH, T, 1, edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"), stileLeftGeom, "FRONT", "OUTER"),
      makePart("stile-right", "ستون راست قاب", "FRONT", stileRightW, stileH, T, 1, edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"), stileRightGeom, "FRONT", "OUTER"),
      makePart("rail-top", "افقی بالای قاب", "FRONT", railW, railTopH, T, 1, edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"), partGeom(railW, railTopH), "FRONT", "OUTER"),
      makePart("rail-bottom", "افقی پایین قاب", "FRONT", railW, railBottomH, T, 1, edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"), partGeom(railW, railBottomH), "FRONT", "OUTER"),
    );

    if (ctx.style === "DOUBLE_FRAME") {
      const insetL = Math.min(inner.w / 4, b.left / 2);
      const insetT = Math.min(inner.h / 4, b.top / 2);
      parts.push(
        makePart(
          "inner-frame",
          "قاب داخلی دوم",
          "FRONT",
          Math.max(1, inner.w - 2 * insetL),
          Math.max(1, inner.h - 2 * insetT),
          Math.max(1, T - 4),
          1,
          edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"),
          partGeom(inner.w - 2 * insetL, inner.h - 2 * insetT),
          "FRONT",
          "INNER",
        ),
      );
    }
  } else {
    // نمای یک‌تکه (تخت، شیاردار، قاب‌دار یک‌تکه CNC، تاج قوسی، پیشانی کشو، ستون تزئینی)
    const isDrawer = ctx.style === "DRAWER";
    const isColumn = ctx.style === "DECOR_COLUMN" || ctx.installMeta?.usageKind === "DECOR_COLUMN";
    const grooveArea = isOnePieceFramedCnc ? inner : { x: 0, y: 0, w: W, h: H };

    if (isOnePieceFramedCnc) {
      const pocketIds = gb.primitives.filter((p) => p.layer === "POCKET").map((p) => p.id);
      ops.push({
        id: "cnc-shaker-pocket",
        partKey: "leaf",
        face: "FRONT",
        type: "POCKET",
        label: "پاکت‌تراشی قاب یک‌تکه CNC",
        geometryIds: pocketIds,
        widthMm: Math.min(inner.w, inner.h),
        depthMm: null,
        depthSource: "UNSET",
        depthReference: "FRONT_FACE",
        toolFamily: null,
        toolProfile: null,
        passes: null,
        passDepthMm: null,
        order: 1,
        prerequisite: [],
        requiresApproval: true,
      });
    }

    if (ctx.grooveCount > 0) {
      const gRes = grooveLines(gb, ctx, grooveArea, "panel");
      if (gRes.outOfBounds) {
        validationIssues.push({
          code: "GROOVE_OUT_OF_BOUNDS",
          label: "شیارهای نما بیرون از محدودهٔ مجاز قطعه قرار می‌گیرند.",
          severity: "blocker",
          partKey: "leaf",
        });
      }
      grooves = gRes.grooves;
      if (grooves.length) {
        ops.push({
          ...makeGrooveOp(
            "cnc-leaf",
            "leaf",
            isDrawer ? "شیار نمای کشو" : isColumn ? "شیار ستون تزئینی" : "شیار روی لنگه",
            grooves.map((g) => g.id),
            ctx,
          ),
          order: isOnePieceFramedCnc ? 2 : 1,
          prerequisite: isOnePieceFramedCnc ? ["cnc-shaker-pocket"] : [],
        });
      }
    }

    const partName = isDrawer
      ? "نمای کشو"
      : isColumn
        ? "ستون تزئینی مستقل"
        : isOnePieceFramedCnc
          ? "لنگه قاب‌دار یک‌تکه CNC"
          : "لنگه درب/نما";

    parts.push(
      makePart(
        "leaf",
        partName,
        isColumn ? "COLUMN" : "FRONT",
        W,
        H,
        T,
        1,
        edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"),
        gb.primitives,
        "FRONT",
        hasMiter ? miterMeasure : "OUTER",
      ),
    );

    if (ctx.style === "ARCH_CROWN" && ctx.crownRise > 0) {
      ops.push({
        id: "cnc-crown",
        partKey: "leaf",
        face: "FRONT",
        type: ctx.crownMode === "OUTLINE" ? "PROFILE" : "ENGRAVE",
        label: ctx.crownMode === "OUTLINE" ? "دوربری قوس تاج" : "حکاکی قوس تاج",
        geometryIds: gb.primitives.filter((p) => p.layer === "OUTLINE" || p.layer === "DISPLAY").map((p) => p.id),
        depthMm: ctx.crownMode === "OUTLINE" ? T : null,
        depthSource: ctx.crownMode === "OUTLINE" ? "MODEL_FORMULA" : "UNSET",
        depthReference: "FRONT_FACE",
        toolFamily: null,
        toolProfile: null,
        passes: null,
        passDepthMm: null,
        order: 1,
        prerequisite: [],
        requiresApproval: true,
      });
    }
  }

  // نوار استیل و لاینر نوری (هم عملیات شیار نصب و هم قطعهٔ خرید)
  const targetFrontKey = isAssembledFrame ? "stile-left" : "leaf";
  if (ctx.steelStripColor && ctx.steelStripColor !== "NONE") {
    const stripW = clamp(ctx.steelStripWidthMm ?? 10, 3, 50);
    const stripX = isAssembledFrame ? Math.max(5, b.left / 2) : Math.round(W * 0.2);
    const lineId = gb.line("GROOVE", "groove", stripX, 20, stripX, H - 20, undefined, ctx.partKey);
    ops.push({
      id: "cnc-steel-strip-groove",
      partKey: targetFrontKey,
      face: "FRONT",
      type: "GROOVE",
      label: `شیار نصب نوار استیل (${ctx.steelStripColor})`,
      geometryIds: [lineId],
      widthMm: stripW,
      depthMm: null,
      depthSource: "UNSET",
      depthReference: "FRONT_FACE",
      toolFamily: null,
      toolProfile: null,
      passes: null,
      passDepthMm: null,
      order: ops.length + 1,
      prerequisite: [],
      requiresApproval: true,
    });
    parts.push(
      makePart(
        "steel-strip",
        `نوار استیل دکوراتیو (${ctx.steelStripColor === "GOLD" ? "طلایی" : ctx.steelStripColor === "SILVER" ? "نقره‌ای" : "سفارشی"})`,
        "ACCESSORY",
        stripW,
        Math.max(10, H - 40),
        2,
        1,
        {},
        partGeom(stripW, Math.max(10, H - 40)),
        "FRONT",
        "OUTER",
        {
          material: defaultMaterial("METAL", 2, {
            core: "METAL",
            code: `STEEL-STRIP-${ctx.steelStripColor}-${stripW}MM`,
            finish: `استیل ${ctx.steelStripColor}`,
            displayColor: ctx.steelStripColor === "GOLD" ? "#d4af37" : "#cbd5e1",
            edges: {},
          }),
          installMeta: { ...ctx.installMeta, usageKind: "ACCESSORY" },
        },
      ),
    );
  }

  if (ctx.linerLed) {
    const linerW = clamp(ctx.linerWidthMm ?? 14, 6, 40);
    const linerX = Math.round(W / 2);
    const lineId = gb.line("GROOVE", "groove", linerX, 30, linerX, H - 30, undefined, ctx.partKey);
    ops.push({
      id: "cnc-led-liner-groove",
      partKey: targetFrontKey,
      face: "FRONT",
      type: "GROOVE",
      label: "شیار نصب پروفیل لاینر نوری LED",
      geometryIds: [lineId],
      widthMm: linerW,
      depthMm: null,
      depthSource: "UNSET",
      depthReference: "FRONT_FACE",
      toolFamily: null,
      toolProfile: null,
      passes: null,
      passDepthMm: null,
      order: ops.length + 1,
      prerequisite: [],
      requiresApproval: true,
    });
    parts.push(
      makePart(
        "led-liner",
        "پروفیل و دیفیوزر لاینر نوری LED",
        "ACCESSORY",
        linerW,
        Math.max(10, H - 60),
        10,
        1,
        {},
        partGeom(linerW, Math.max(10, H - 60)),
        "FRONT",
        "OUTER",
        {
          material: defaultMaterial("METAL", 10, {
            core: "LED",
            code: `LED-LINER-${linerW}MM`,
            finish: "پروفیل آلومینیوم لاینر نوری",
            displayColor: "#fde047",
            edges: {},
          }),
          installMeta: { ...ctx.installMeta, usageKind: "ACCESSORY" },
        },
      ),
    );
  }

  if (grooves.length > 0) {
    crossSections.push({
      kind: "GROOVE",
      title: `مقطع شیار نما (عرض ${ctx.grooveWidth ?? 6} mm · وجه رو)`,
      thicknessMm: T,
      widthMm: ctx.grooveWidth ?? 6,
      depthMm: null,
      ...(ctx.grooveLines?.length ? { lineSummaries: ctx.grooveLines } : {}),
    });
  }

  // سوراخ‌های یراق (فقط هندسهٔ مرجع نمایشی در سمت واقعی لولا)
  if (
    ctx.style === "FLAT" ||
    ctx.style === "SHAKER" ||
    ctx.style === "SHAKER_CNC" ||
    ctx.style === "GLASS" ||
    ctx.style === "CLOSET"
  ) {
    const hingeX = ctx.swing === "LEFT" ? 22.5 : Math.max(22.5, W - 22.5);
    const hingeY = [H * 0.2, H * 0.5, H * 0.8];
    for (const y of hingeY) {
      gb.circle("DISPLAY", "display", hingeX, y, 1.5, undefined, ctx.partKey);
    }
  }

  return { geometry: gb.primitives, crossSections, grooves, inner, parts, ops, validationIssues };
}

function makeGrooveOp(
  id: string,
  partKey: string,
  label: string,
  geometryIds: string[],
  ctx: FacadeContext,
): CncOperation {
  return {
    id,
    partKey,
    face: "FRONT",
    type: "GROOVE",
    label,
    geometryIds,
    widthMm: ctx.grooveWidth ?? 6,
    depthMm: null,
    depthSource: "UNSET",
    depthReference: "FRONT_FACE",
    toolFamily: null,
    // شکل مقطع فقط راهنمای انتخاب ابزار است؛ عمق و ابزار واقعی از پروفایل فنی می‌آید.
    toolProfile: ctx.grooveProfile ? `مقطع ${ctx.grooveProfile === "V" ? "V شکل" : ctx.grooveProfile === "ROUND" ? "نیم‌گرد" : "مستطیلی"} (تأیید ابزار با مسئول فنی)` : null,
    passes: null,
    passDepthMm: null,
    ...(ctx.grooveLines?.length ? { lineOverrides: ctx.grooveLines } : {}),
    order: 1,
    prerequisite: [],
    requiresApproval: true,
  };
}

export const FRONT_ROUTE: RouteStep[] = [
  { id: "cut", kind: "CUT", stationCode: "SAW", title: "برش ورق", required: true, qc: "ابعاد و جهت رگه", next: "cnc" },
  { id: "cnc", kind: "CNC", stationCode: "CNC", title: "عملیات CNC", required: false, prerequisite: "تأیید پروفایل فنی", qc: "عمق و محل شیار", next: "edge" },
  { id: "edge", kind: "EDGE", stationCode: "EDGE", title: "نوار لبه", required: true, qc: "چسبندگی و هم‌سطحی", next: "sand" },
  { id: "sand", kind: "SAND", stationCode: "SAND", title: "سنباده", required: true, qc: "زبری سطح", next: "finish" },
  { id: "finish", kind: "FINISH", stationCode: "PAINT", title: "رنگ/پوشش", required: true, qc: "یکدستی رنگ", next: "assembly" },
  { id: "assembly", kind: "ASSEMBLY", stationCode: "ASSM", title: "مونتاژ", required: true, qc: "لقی و تراز", next: "pack" },
  { id: "pack", kind: "PACK", stationCode: "PACK", title: "بسته‌بندی", required: true, qc: "سلامت ظاهری", next: "" },
];

export const CARCASS_ROUTE: RouteStep[] = [
  { id: "cut", kind: "CUT", stationCode: "SAW", title: "برش بدنه", required: true, qc: "ابعاد", next: "edge" },
  { id: "edge", kind: "EDGE", stationCode: "EDGE", title: "نوار لبه", required: true, qc: "لبهٔ روکار", next: "assembly" },
  { id: "cnc", kind: "CNC", stationCode: "CNC", title: "سوراخ و شیار یراق", required: false, prerequisite: "تأیید پروفایل فنی", qc: "فاصله سوراخ", next: "assembly" },
  { id: "assembly", kind: "ASSEMBLY", stationCode: "ASSM", title: "مونتاژ بدنه", required: true, qc: "گوشهٔ ۹۰ درجه", next: "pack" },
  { id: "pack", kind: "PACK", stationCode: "PACK", title: "بسته‌بندی", required: true, qc: "سلامت", next: "" },
];

export const GLASS_ROUTE: RouteStep[] = [
  { id: "glass-cut", kind: "GLASS", stationCode: "GLASS", title: "برش شیشه", required: true, qc: "ابعاد و لبه", next: "assembly" },
  { id: "assembly", kind: "ASSEMBLY", stationCode: "ASSM", title: "نصب شیشه", required: true, qc: "درزگیر", next: "pack" },
  { id: "pack", kind: "PACK", stationCode: "PACK", title: "بسته‌بندی", required: true, qc: "سلامت", next: "" },
];

function linkRouteSteps(steps: RouteStep[]): RouteStep[] {
  return steps.map((step, idx) => ({
    ...step,
    next: steps[idx + 1]?.id ?? "",
  }));
}

export function routeForPart(part: DesignPart, hasCncForPart?: boolean): PartRoute {
  if (part.category === "GLASS") {
    return { partFamily: "GLASS", partKeys: [part.key], steps: linkRouteSteps(GLASS_ROUTE) };
  }
  if (part.category === "CARCASS" || part.category === "SHELF" || part.category === "BACK") {
    const hasEdges = hasAnyEdgeBanding({
      edges: part.edge,
      designSnapshot: { material: { edges: part.material?.edges } },
    });
    const skipCnc = hasCncForPart !== undefined
      ? !hasCncForPart
      : !part.geometry.some((g) => g.layer === "HOLE" || g.layer === "POCKET" || g.layer === "GROOVE");
    const filtered = CARCASS_ROUTE.filter((s) => {
      if (s.id === "edge" && !hasEdges) return false;
      if (s.id === "cnc" && skipCnc) return false;
      return true;
    });
    return {
      partFamily: part.category === "BACK" && !hasEdges ? "BACK" : "CARCASS",
      partKeys: [part.key],
      steps: linkRouteSteps(filtered),
    };
  }
  if (part.category === "HARDWARE" || part.category === "ACCESSORY") {
    return {
      partFamily: "HARDWARE",
      partKeys: [part.key],
      steps: [
        { id: "hardware-pick", kind: "HARDWARE", stationCode: "ASSM", title: "برداشت یراق/اکسسوری", required: true, next: "assembly" },
        { id: "assembly", kind: "ASSEMBLY", stationCode: "ASSM", title: "نصب یراق/اکسسوری", required: true, qc: "عملکرد", next: "pack" },
      ],
    };
  }
  const partHasCnc =
    hasCncForPart !== undefined
      ? hasCncForPart
      : part.geometry.some((g) => g.layer === "GROOVE" || g.layer === "POCKET" || g.layer === "HOLE");
  const frontHasEdges = hasAnyEdgeBanding({
    edges: part.edge,
    designSnapshot: { material: { edges: part.material?.edges } },
  });
  return {
    partFamily: "FRONT",
    partKeys: [part.key],
    steps: linkRouteSteps(
      FRONT_ROUTE.filter((s) => {
        if (s.id === "cnc" && !partHasCnc) return false;
        if (s.id === "edge" && !frontHasEdges && partHasCnc) return false;
        return true;
      }),
    ),
  };
}

export function routesForParts(parts: DesignPart[], cncOps?: CncOperation[]): PartRoute[] {
  const opsByPart = new Set((cncOps ?? []).map((op) => op.partKey));
  const groups = new Map<string, PartRoute>();
  for (const part of parts) {
    const hasCnc = cncOps ? opsByPart.has(part.key) : undefined;
    const route = routeForPart(part, hasCnc);
    const groupKey = `${route.partFamily}:${route.steps.map((s) => s.stationCode).join(">")}`;
    const existing = groups.get(groupKey);
    if (existing) existing.partKeys.push(part.key);
    else groups.set(groupKey, route);
  }
  return Array.from(groups.values());
}

/** امضای قطعی هندسه، ابعاد، ضخامت و جنس برای کنترل اعتبار تأیید فنی */
export function computeParamsSignature(base: Pick<DesignBuild, "templateCode" | "templateVersion" | "geometry" | "parts" | "cncOps">): string {
  const partSig = base.parts
    .filter((p) => p.category !== "HARDWARE")
    .map((p) => `${p.key}:${p.final.widthMm}x${p.final.lengthMm}x${p.final.thicknessMm}:${p.material.core}:${p.material.code}`)
    .join("|");
  const opSig = base.cncOps
    .map((op) => {
      const lineSig = op.lineOverrides?.length
        ? op.lineOverrides
            .map((l) => `${l.lineIndex}:${l.bitType ?? ""}:${l.bitDiameterMm ?? ""}:${l.cutDepthMm ?? ""}:${l.spacingMm ?? ""}:${l.passCount ?? ""}`)
            .join(",")
        : "";
      return `${op.id}:${op.partKey}:${op.type}:${op.widthMm ?? 0}:${op.geometryIds.length}${lineSig ? `@${lineSig}` : ""}`;
    })
    .join("|");
  return `${base.templateCode}@${base.templateVersion}#${base.geometry.widthMm}x${base.geometry.heightMm}#${partSig}#${opSig}`;
}

/** اعتبارسنجی مشترک و ساخت readiness */
export function finalizeBuild(
  base: Omit<DesignBuild, "readiness"> & { validationIssues?: ReadinessIssue[] },
  overrides?: ReadinessOverride,
): DesignBuild {
  const signature = computeParamsSignature(base);
  const ops = overrides ? applyApprovalsToOps(base.cncOps, overrides, base.templateVersion, signature) : base.cncOps;
  const build: DesignBuild = {
    ...base,
    paramsSignature: signature,
    cncOps: ops,
    readiness: { design: "DESIGN_READY", production: "DESIGN_READY", issues: [] },
  };
  build.readiness = evaluateReadiness(build, overrides, base.validationIssues);
  return build;
}

function applyApprovalsToOps(
  ops: CncOperation[],
  overrides: ReadinessOverride,
  templateVersion: string,
  paramsSignature: string,
): CncOperation[] {
  return ops.map((op) => {
    const approval = overrides.approvals[op.id];
    if (!approval) return op;
    return {
      ...op,
      depthMm: approval.depthMm,
      depthSource: "TECH_APPROVED",
      toolFamily: approval.toolFamily,
      machineProfileId: approval.machineProfileId,
      approvedBy: approval.approvedBy,
      approvedAt: approval.approvedAt,
      approvedVersion: approval.approvedVersion ?? templateVersion,
      paramsSignature: approval.paramsSignature ?? paramsSignature,
      requiresApproval: false,
    };
  });
}

export function applyTechnicalProfile(build: DesignBuild, overrides: ReadinessOverride): DesignBuild {
  const signature = computeParamsSignature(build);
  const ops = applyApprovalsToOps(build.cncOps, overrides, build.templateVersion, signature);
  const next: DesignBuild = { ...build, paramsSignature: signature, cncOps: ops };
  return { ...next, readiness: evaluateReadiness(next, overrides) };
}

export function evaluateReadiness(
  build: DesignBuild,
  overrides?: ReadinessOverride,
  extraIssues?: ReadinessIssue[],
): DesignBuild["readiness"] {
  const issues: ReadinessIssue[] = [...(extraIssues ?? [])];
  const currentSignature = build.paramsSignature ?? computeParamsSignature(build);

  if (!(build.geometry.widthMm > 0 && build.geometry.heightMm > 0)) {
    issues.push({ code: "INVALID_SIZE", label: "عرض و ارتفاع باید بزرگ‌تر از صفر باشند.", severity: "blocker" });
  }
  for (const part of build.parts) {
    if (part.category === "HARDWARE") continue;
    if (!(part.final.lengthMm > 0 && part.final.widthMm > 0 && part.final.thicknessMm > 0)) {
      issues.push({ code: "INVALID_PART", label: `ابعاد قطعه «${part.name}» معتبر نیست.`, severity: "blocker", partKey: part.key });
    }
    if (!part.material.code?.trim() || !(part.material.thicknessMm > 0)) {
      issues.push({ code: "MATERIAL_MISSING", label: `کد ورق/روکش قطعه «${part.name}» تعیین نشده است.`, severity: "blocker", partKey: part.key });
    } else if (part.material.provenance === "MODEL_DEFAULT") {
      issues.push({
        code: "MATERIAL_NOT_BOUND",
        label: `کد ورق «${part.name}» به کالای انبار وصل نشده و فقط کد پیش‌فرض مدل است.`,
        severity: "warning",
        partKey: part.key,
      });
    }
  }

  for (const op of build.cncOps) {
    const part = build.parts.find((p) => p.key === op.partKey);
    const partName = part?.name ?? op.partKey;
    if (op.depthMm == null || !(op.depthMm > 0)) {
      issues.push({
        code: "CNC_DEPTH_UNSET",
        label: `عمق «${op.label}» روی ${op.face === "FRONT" ? "وجه رو" : op.face === "BACK" ? "وجه پشت" : "لبه"} قطعه «${partName}» تأیید نشده است.`,
        severity: "blocker",
        partKey: op.partKey,
        opId: op.id,
      });
    } else if (part && op.type !== "PROFILE" && op.depthMm >= part.final.thicknessMm) {
      issues.push({
        code: "DEPTH_EXCEEDS_THICKNESS",
        label: `عمق «${op.label}» (${op.depthMm} mm) از ضخامت مجاز قطعه «${partName}» (${part.final.thicknessMm} mm) بیشتر یا مساوی است.`,
        severity: "blocker",
        partKey: op.partKey,
        opId: op.id,
      });
    }
    if (!op.toolFamily?.trim()) {
      issues.push({
        code: "CNC_TOOL_UNSET",
        label: `خانوادهٔ ابزار برای «${op.label}» قطعه «${partName}» تعیین نشده است.`,
        severity: "blocker",
        partKey: op.partKey,
        opId: op.id,
      });
    }
    if (!op.machineProfileId?.trim() && !overrides?.machineProfileConfirmed) {
      issues.push({
        code: "MACHINE_PROFILE_UNCONFIRMED",
        label: `پروفایل دستگاه برای «${op.label}» قطعه «${partName}» تأیید نشده است.`,
        severity: "blocker",
        partKey: op.partKey,
        opId: op.id,
      });
    }
    if (op.approvedVersion && op.approvedVersion !== build.templateVersion) {
      issues.push({
        code: "CNC_VERSION_MISMATCH",
        label: `تأیید فنی «${op.label}» مربوط به نسخهٔ ${op.approvedVersion} است و برای نسخهٔ جاری (${build.templateVersion}) نیاز به بازبینی دارد.`,
        severity: "blocker",
        partKey: op.partKey,
        opId: op.id,
      });
    }
    if (op.paramsSignature && op.paramsSignature !== currentSignature) {
      issues.push({
        code: "CNC_APPROVAL_STALE",
        label: `هندسه یا ضخامت قطعه «${partName}» پس از تأیید فنی تغییر کرده است؛ عملیات «${op.label}» نیاز به تأیید مجدد مسئول فنی دارد.`,
        severity: "blocker",
        partKey: op.partKey,
        opId: op.id,
      });
    }
  }

  const designBlockerCodes = new Set([
    "INVALID_SIZE",
    "INVALID_PART",
    "MATERIAL_MISSING",
    "FRAME_EXCEEDS_OPENING",
    "GROOVE_OUT_OF_BOUNDS",
    "DEPTH_EXCEEDS_THICKNESS",
    "HINGE_DEPTH_EXCEEDS_THICKNESS",
    "HARDWARE_COLLISION",
    "CORNER_RADIUS_INVALID",
  ]);
  const designBlockers = issues.filter((i) => i.severity === "blocker" && designBlockerCodes.has(i.code));
  const design: DesignReadiness = designBlockers.length ? "BLOCKED" : "DESIGN_READY";
  const production: DesignReadiness =
    design === "BLOCKED" || issues.some((i) => i.severity === "blocker") ? "DESIGN_READY" : "PRODUCTION_READY";
  return { design, production, issues };
}

/** ساخت snapshot یک قطعه برای ذخیره همراه ردیف برش */
export function partSnapshot(build: DesignBuild, part: DesignPart, instanceId?: string) {
  const partOps = build.cncOps.filter((op) => op.partKey === part.key);
  const partIssues = build.readiness.issues.filter((i) => !i.partKey || i.partKey === part.key);
  const hasPartBlocker = partIssues.some((i) => i.severity === "blocker");
  const partProductionReady: DesignReadiness =
    build.readiness.design === "BLOCKED" || hasPartBlocker ? "DESIGN_READY" : "PRODUCTION_READY";

  return {
    templateCode: build.templateCode,
    templateVersion: build.templateVersion,
    designInstanceId: instanceId ?? null,
    nameFa: build.nameFa,
    family: build.family,
    style: build.style,
    params: build.params,
    paramsSignature: build.paramsSignature ?? computeParamsSignature(build),
    source: build.source,
    readiness: {
      design: build.readiness.design,
      production: partProductionReady,
      issues: partIssues,
    },
    partKey: part.key,
    partName: part.name,
    category: part.category,
    geometry: geometryOf(partialWidth(part), partialHeight(part), part.geometry),
    cncOps: partOps,
    route: routeForPart(part, partOps.length > 0),
    material: part.material,
    workFace: part.workFace,
    glassSpec: part.glassSpec,
    hardwareSpec: part.hardwareSpec,
    facadeDetails: part.facadeDetails,
    installMeta: part.installMeta,
  };
}

function partialWidth(part: DesignPart): number {
  return part.final.widthMm;
}

function partialHeight(part: DesignPart): number {
  return part.final.lengthMm;
}

export function paramSpec(
  key: string,
  label: string,
  type: DesignParamSpec["type"],
  extra: Partial<DesignParamSpec> = {},
): DesignParamSpec {
  return { key, label, type, ...extra };
}

export const COMMON_DOOR_PARAMS: DesignParamSpec[] = [
  paramSpec("width", "عرض کل", "number", { unit: "mm", min: 100, max: 3000, step: 10, group: "ابعاد" }),
  paramSpec("height", "ارتفاع کل", "number", { unit: "mm", min: 100, max: 3000, step: 10, group: "ابعاد" }),
  paramSpec("thickness", "ضخامت", "number", { unit: "mm", min: 8, max: 80, step: 1, group: "ابعاد" }),
  paramSpec("leaves", "تعداد لنگه", "number", { min: 1, max: 4, step: 1, group: "ابعاد" }),
  paramSpec("swing", "جهت بازشو", "select", {
    options: [
      { value: "LEFT", label: "چپ‌باز" },
      { value: "RIGHT", label: "راست‌باز" },
      { value: "DOUBLE", label: "دولنگه" },
      { value: "TOP", label: "جکی / داشبردی" },
    ],
    group: "ابعاد",
  }),
  paramSpec("colorSlot", "جایگاه رنگ در پالت ۵ رنگی", "select", {
    options: [
      { value: "1", label: "رنگ ۱ — سفید مات" },
      { value: "2", label: "رنگ ۲ — بلوط روشن" },
      { value: "3", label: "رنگ ۳ — گردویی تیره" },
      { value: "4", label: "رنگ ۴ — طوسی گرافیت" },
      { value: "5", label: "رنگ ۵ — سبز مریم‌گلی" },
      { value: "BODY", label: "همرنگ بدنه" },
    ],
    group: "ظاهر",
  }),
  paramSpec("displayColor", "رنگ نمایشی", "select", {
    options: [
      { value: "#efe2cc", label: "سفید مات" },
      { value: "#c9a87c", label: "چوب روشن" },
      { value: "#8b5e3c", label: "گردویی" },
      { value: "#3f3f46", label: "خاکستری تیره" },
      { value: "#7c9082", label: "سبز مریم‌گلی" },
    ],
    group: "ظاهر",
    help: "فقط برای پیش‌نمایش است و جای کد کالای انبار را نمی‌گیرد.",
  }),
  paramSpec("core", "جنس مغزی", "select", {
    options: [
      { value: "MDF", label: "MDF" },
      { value: "PVC", label: "PVC فومیزه" },
      { value: "HDF", label: "HDF" },
      { value: "WOOD", label: "چوب طبیعی" },
    ],
    group: "مواد",
  }),
  paramSpec("coatingType", "پرداخت و روکش", "select", {
    options: [
      { value: "PVC_MEMBRANE", label: "روکش PVC / ممبران" },
      { value: "MELAMINE", label: "ملامینه" },
      { value: "POLYURETHANE", label: "رنگ پلی‌اورتان" },
      { value: "WOOD_VENEER", label: "روکش چوب طبیعی" },
      { value: "ACRYLIC", label: "اکریلیک / هایگلاس" },
      { value: "RAW", label: "خام" },
    ],
    group: "مواد",
  }),
  paramSpec("glossLevel", "درجهٔ براقیت", "select", {
    options: [
      { value: "MATTE", label: "مات" },
      { value: "SATIN", label: "نیمه‌مات (ساتن)" },
      { value: "GLOSS", label: "براق (هایگلاس)" },
    ],
    group: "مواد",
  }),
];

export function withCommon(
  params: DesignParamSpec[],
  extra: DesignParamSpec[],
): DesignParamSpec[] {
  const seen = new Set(params.map((p) => p.key));
  return [...params, ...extra.filter((p) => !seen.has(p.key))];
}

export function makeSource(
  kind: TemplateSource["kind"],
  label: string,
  license: string,
  extra: Partial<TemplateSource> = {},
): TemplateSource {
  return {
    kind,
    label,
    author: "کارگاه کاردو",
    license,
    attributionRequired: kind !== "KARDO_ORIGINAL",
    redistributable: kind === "KARDO_ORIGINAL",
    ...extra,
  };
}

export function template(
  def: Omit<DesignTemplate, "build"> & {
    build: (
      params: Record<string, ParamValue>,
      leafConfigs?: Record<string, UnitLeafConfig>,
    ) => Omit<DesignBuild, "readiness"> & { validationIssues?: ReadinessIssue[] };
  },
): DesignTemplate {
  return {
    ...def,
    build: (params, leafConfigs) => finalizeBuild(def.build({ ...def.defaults, ...params }, leafConfigs)),
  };
}

export function familyLabel(family: ProductFamily): string {
  const labels: Record<ProductFamily, string> = {
    DOOR: "درب و نما",
    CABINET: "کابینت",
    CLOSET: "کمد و کلوزت",
    DESK: "میز",
    CUSTOM: "سازهٔ سفارشی",
  };
  return labels[family];
}

export function styleLabel(style: FacadeStyle): string {
  const labels: Record<FacadeStyle, string> = {
    FLAT: "تخت",
    SHAKER: "شیکر مونتاژی (۵ تکه)",
    SHAKER_CNC: "قاب‌دار یک‌تکه CNC",
    GROOVE_V: "شیاردار عمودی",
    GROOVE_H: "شیاردار افقی",
    DOUBLE_FRAME: "قاب دوبل",
    ARCH_CROWN: "تاج قوسی",
    GLASS: "شیشه‌خور",
    DOUBLE_LOBBY: "لابی دولنگه",
    FLUTED: "ستون شیاردار",
    LOUVER_SLAT: "میله‌ای / لوور",
    DRAWER: "نمای کشو",
    FIXED_PANEL: "نمای ثابت",
    DECOR_COLUMN: "ستون تزئینی بین یونیت",
    CLOSET: "درب کمد",
    BASE_UNIT: "یونیت زمینی",
    WALL_UNIT: "یونیت دیواری",
    TALL_UNIT: "یونیت ایستاده / قدی",
    DRAWER_UNIT: "یونیت کشویی",
    CORNER_UNIT: "یونیت کنج",
    SINK_UNIT: "یونیت سینک / تجهیزات",
  };
  return labels[style];
}
