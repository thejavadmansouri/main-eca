import { toFa } from "@/lib/format";
import type {
  CadBitType,
  CncOperation,
  DesignGeometry,
  DesignPartSnapshot,
  FacadeStyle,
  GeomPrimitive,
  ParamValue,
} from "@/lib/design-library/types";

export type LabelFeatureKind =
  | "V"
  | "U"
  | "flat"
  | "profile"
  | "frame"
  | "pocket"
  | "drill"
  | "groove";

export interface LabelOutlineShape {
  widthMm: number;
  heightMm: number;
  primitives: GeomPrimitive[];
}

export type LabelFeatureItem =
  | {
      id: string;
      kind: "groove" | "profile";
      primitiveKind: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      grooveType?: LabelFeatureKind;
      bitType?: CadBitType;
      bitDiameterMm?: number;
      cutDepthMm?: number | null;
      lineIndex?: number;
      opId?: string;
    }
  | {
      id: string;
      kind: "pocket" | "frame";
      primitiveKind: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      opId?: string;
    }
  | {
      id: string;
      kind: "groove" | "pocket" | "frame" | "profile";
      primitiveKind: "polyline";
      points: Array<[number, number]>;
      closed: boolean;
      slotAxis?: "V" | "H";
      slotThicknessMm?: number;
      opId?: string;
    }
  | {
      id: string;
      kind: "drill";
      primitiveKind: "circle";
      cx: number;
      cy: number;
      r: number;
      opId?: string;
    }
  | {
      id: string;
      kind: "profile" | "groove";
      primitiveKind: "arc";
      cx: number;
      cy: number;
      r: number;
      startDeg: number;
      endDeg: number;
      opId?: string;
    };

export interface FrameOffsets {
  leftMm: number;
  topMm: number;
  rightMm: number;
  bottomMm: number;
  innerWidthMm: number;
  innerHeightMm: number;
}

export interface LabelDrawingInput {
  geometry: DesignGeometry;
  cncOps?: CncOperation[] | null;
  style?: FacadeStyle | null;
  params?: Record<string, ParamValue> | null;
}

export interface LabelDrawingSpec {
  outline: LabelOutlineShape;
  features: LabelFeatureItem[];
  hasMachiningGeometry: boolean;
  grooveType: LabelFeatureKind;
  grooveTypeLabelFa: string;
  count: number;
  grooveDirection: "V" | "H" | null;
  edgeMarginMm: number | null;
  edgeAnchorSide: "START" | "END" | null;
  endMarginMm: number | null;
  pitchMm: number | null;
  /** موقعیت اولین دو خط شیار (در مختصات قطعه) برای رسم خطوط اندازه روی نقشه */
  grooveAnchorsMm: {
    firstCrossMm: number;
    secondCrossMm: number | null;
    alongStartMm: number;
    alongEndMm: number;
  } | null;
  frameOffsets: FrameOffsets | null;
  depthMm: number | null;
  toolFamily: string | null;
  specLine: string;
}

interface LinearGrooveSample {
  axis: "V" | "H";
  crossMm: number;
  alongStartMm: number;
  alongEndMm: number;
}

const FEATURE_LABEL_FA: Record<LabelFeatureKind, string> = {
  V: "شیار V",
  U: "شیار U",
  flat: "شیار صاف",
  groove: "شیار",
  profile: "پروفیل",
  frame: "قاب",
  pocket: "پاکت",
  drill: "سوراخکاری",
};

export function roundDim(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function formatDimLtr(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  if (Math.abs(rounded - Math.round(rounded)) < 0.05) {
    return String(Math.round(rounded));
  }
  return rounded.toFixed(1).replace(/\.0$/, "");
}

export function formatDimFa(value: number): string {
  return toFa(formatDimLtr(value)).replace(/\./g, "٫");
}

function pointsBounds(points: Array<[number, number]>) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return {
    minX: Number.isFinite(minX) ? minX : 0,
    minY: Number.isFinite(minY) ? minY : 0,
    maxX: Number.isFinite(maxX) ? maxX : 0,
    maxY: Number.isFinite(maxY) ? maxY : 0,
    w: Number.isFinite(maxX - minX) ? maxX - minX : 0,
    h: Number.isFinite(maxY - minY) ? maxY - minY : 0,
  };
}

function resolveOutline(geometry: DesignGeometry): LabelOutlineShape {
  const outlinePrimitives = geometry.primitives.filter((p) => p.layer === "OUTLINE");
  let widthMm = roundDim(Number(geometry.widthMm) || 0);
  let heightMm = roundDim(Number(geometry.heightMm) || 0);

  if ((widthMm <= 0 || heightMm <= 0) && outlinePrimitives.length > 0) {
    let maxX = 0;
    let maxY = 0;
    for (const p of outlinePrimitives) {
      if (p.kind === "rect") {
        maxX = Math.max(maxX, p.x + p.w);
        maxY = Math.max(maxY, p.y + p.h);
      } else if (p.kind === "polyline") {
        const b = pointsBounds(p.points);
        maxX = Math.max(maxX, b.maxX);
        maxY = Math.max(maxY, b.maxY);
      }
    }
    if (widthMm <= 0) widthMm = roundDim(maxX);
    if (heightMm <= 0) heightMm = roundDim(maxY);
  }

  return {
    widthMm: Math.max(1, widthMm),
    heightMm: Math.max(1, heightMm),
    primitives: outlinePrimitives,
  };
}

function mapBitType(bitType?: CadBitType | null): LabelFeatureKind | null {
  switch (bitType) {
    case "V_BIT":
      return "V";
    case "BALL_NOSE":
      return "U";
    case "END_MILL":
      return "flat";
    case "FORM_CUTTER":
      return "profile";
    default:
      return null;
  }
}

function mapToolText(raw?: string | null): LabelFeatureKind | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (/(?:^|\b)(?:V_BIT|T-?V|TV)\b|v[-_\s]?bit|مقطع\s*v|\bv\s*شکل/i.test(text)) return "V";
  if (/BALL_NOSE|\bTBN\b|ball[\s_-]?nose|نیم[\u200c\s]?گرد|هلالی|سرگرد/i.test(text)) return "U";
  if (/END_MILL|\bTCU\b|end[\s_-]?mill|مستطیل|کف[\u200c\s]?تخت|تیغه‌ای|\bRECT\b/i.test(text)) return "flat";
  if (/FORM_CUTTER|\bTT\s*\d|پروفیل|فرم[\u200c\s]?زن|تونیک|ناودانی/i.test(text)) return "profile";
  return null;
}

function isThinSlotRect(w: number, h: number): "H" | "V" | null {
  if (w > h * 2.5 && h <= 40 && w >= 10) return "H";
  if (h > w * 2.5 && w <= 40 && h >= 10) return "V";
  return null;
}

function extractFeatures(
  primitives: GeomPrimitive[],
  cncOps: CncOperation[],
  outlineW: number,
  outlineH: number,
): LabelFeatureItem[] {
  const referencedIds = new Set<string>();
  for (const op of cncOps) {
    for (const id of op.geometryIds ?? []) {
      referencedIds.add(id);
    }
  }

  const features: LabelFeatureItem[] = [];
  for (const p of primitives) {
    if (p.layer === "OUTLINE") continue;
    if (p.layer === "DISPLAY" && !referencedIds.has(p.id)) continue;

    if (p.kind === "line") {
      features.push({
        id: p.id,
        kind: p.layer === "GROOVE" ? "groove" : "profile",
        primitiveKind: "line",
        x1: p.x1,
        y1: p.y1,
        x2: p.x2,
        y2: p.y2,
        grooveType: mapBitType(p.bitType) ?? undefined,
        bitType: p.bitType,
        bitDiameterMm: p.bitDiameterMm,
        cutDepthMm: p.cutDepthMm,
        lineIndex: p.lineIndex,
        opId: p.opId,
      });
    } else if (p.kind === "rect") {
      features.push({
        id: p.id,
        kind: p.layer === "POCKET" ? "pocket" : "frame",
        primitiveKind: "rect",
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        opId: p.opId,
      });
    } else if (p.kind === "circle") {
      features.push({
        id: p.id,
        kind: "drill",
        primitiveKind: "circle",
        cx: p.cx,
        cy: p.cy,
        r: p.r,
        opId: p.opId,
      });
    } else if (p.kind === "arc") {
      features.push({
        id: p.id,
        kind: p.layer === "GROOVE" ? "groove" : "profile",
        primitiveKind: "arc",
        cx: p.cx,
        cy: p.cy,
        r: p.r,
        startDeg: p.startDeg,
        endDeg: p.endDeg,
        opId: p.opId,
      });
    } else if (p.kind === "polyline" && p.points.length >= 2) {
      const b = pointsBounds(p.points);
      const slotAxis = p.layer === "GROOVE" || p.role === "groove" ? isThinSlotRect(b.w, b.h) : null;
      const isEnclosedFrame =
        p.closed !== false &&
        !slotAxis &&
        b.w >= 40 &&
        b.h >= 40 &&
        (p.layer === "INNER" ||
          (p.layer === "GROOVE" &&
            b.minX >= 2 &&
            b.minY >= 2 &&
            outlineW - b.maxX >= 2 &&
            outlineH - b.maxY >= 2));

      const kind: "groove" | "pocket" | "frame" | "profile" =
        p.layer === "POCKET"
          ? "pocket"
          : slotAxis
            ? "groove"
            : isEnclosedFrame
              ? "frame"
              : p.layer === "GROOVE"
                ? "groove"
                : p.layer === "INNER"
                  ? "frame"
                  : "profile";

      features.push({
        id: p.id,
        kind,
        primitiveKind: "polyline",
        points: p.points,
        closed: p.closed !== false,
        ...(slotAxis
          ? { slotAxis, slotThicknessMm: roundDim(slotAxis === "H" ? b.h : b.w) }
          : {}),
        opId: p.opId,
      });
    }
  }

  return features;
}

function toLinearGrooveSamples(features: LabelFeatureItem[]): LinearGrooveSample[] {
  const samples: LinearGrooveSample[] = [];
  for (const f of features) {
    if (f.kind !== "groove") continue;
    if (f.primitiveKind === "line") {
      const dx = Math.abs(f.x2 - f.x1);
      const dy = Math.abs(f.y2 - f.y1);
      if (dx <= 1 && dy >= 1) {
        samples.push({
          axis: "V",
          crossMm: roundDim((f.x1 + f.x2) / 2),
          alongStartMm: roundDim(Math.min(f.y1, f.y2)),
          alongEndMm: roundDim(Math.max(f.y1, f.y2)),
        });
      } else if (dy <= 1 && dx >= 1) {
        samples.push({
          axis: "H",
          crossMm: roundDim((f.y1 + f.y2) / 2),
          alongStartMm: roundDim(Math.min(f.x1, f.x2)),
          alongEndMm: roundDim(Math.max(f.x1, f.x2)),
        });
      }
    } else if (f.primitiveKind === "polyline" && f.slotAxis) {
      const b = pointsBounds(f.points);
      if (f.slotAxis === "V") {
        samples.push({
          axis: "V",
          crossMm: roundDim((b.minX + b.maxX) / 2),
          alongStartMm: roundDim(b.minY),
          alongEndMm: roundDim(b.maxY),
        });
      } else {
        samples.push({
          axis: "H",
          crossMm: roundDim((b.minY + b.maxY) / 2),
          alongStartMm: roundDim(b.minX),
          alongEndMm: roundDim(b.maxX),
        });
      }
    }
  }
  return samples;
}

function analyzeUniformSpacing(positions: number[]): number | null {
  if (positions.length < 2) return null;
  const diffs: number[] = [];
  for (let i = 1; i < positions.length; i++) {
    diffs.push(positions[i]! - positions[i - 1]!);
  }
  const first = diffs[0]!;
  if (first <= 0.5) return null;
  if (diffs.every((d) => Math.abs(d - first) <= 0.5)) {
    return roundDim(first);
  }
  return null;
}

function analyzeGrooves(
  samples: LinearGrooveSample[],
  W: number,
  H: number,
): Pick<
  LabelDrawingSpec,
  "grooveDirection" | "edgeMarginMm" | "edgeAnchorSide" | "endMarginMm" | "pitchMm" | "grooveAnchorsMm"
> & { grooveCount: number } {
  if (samples.length === 0) {
    return {
      grooveDirection: null,
      edgeMarginMm: null,
      edgeAnchorSide: null,
      endMarginMm: null,
      pitchMm: null,
      grooveAnchorsMm: null,
      grooveCount: 0,
    };
  }

  const vSamples = samples.filter((s) => s.axis === "V");
  const hSamples = samples.filter((s) => s.axis === "H");
  const axis: "V" | "H" = vSamples.length >= hSamples.length ? "V" : "H";
  const aligned = (axis === "V" ? vSamples : hSamples).slice().sort((a, b) => a.crossMm - b.crossMm);
  const crossSpan = axis === "V" ? W : H;
  const alongSpan = axis === "V" ? H : W;

  const firstCross = aligned[0]!.crossMm;
  const lastCross = aligned[aligned.length - 1]!.crossMm;
  const dStart = roundDim(Math.max(0, firstCross));
  const dEnd = roundDim(Math.max(0, crossSpan - lastCross));

  let edgeMarginMm: number | null = null;
  let edgeAnchorSide: "START" | "END" | null = null;
  if (Math.abs(dStart - dEnd) <= 1 || dStart <= dEnd) {
    edgeMarginMm = dStart;
    edgeAnchorSide = "START";
  } else {
    edgeMarginMm = dEnd;
    edgeAnchorSide = "END";
  }

  const alongStartMm = roundDim(Math.min(...aligned.map((s) => s.alongStartMm)));
  const alongEndMm = roundDim(Math.max(...aligned.map((s) => s.alongEndMm)));
  const dAlongStart = roundDim(Math.max(0, alongStartMm));
  const dAlongEnd = roundDim(Math.max(0, alongSpan - alongEndMm));
  const minAlongMargin = Math.min(dAlongStart, dAlongEnd);
  const endMarginMm = minAlongMargin >= 0.5 ? roundDim(minAlongMargin) : null;

  const pitchMm = analyzeUniformSpacing(aligned.map((s) => s.crossMm));
  const secondCross = aligned.length >= 2 ? aligned[1]!.crossMm : null;

  return {
    grooveDirection: axis,
    edgeMarginMm,
    edgeAnchorSide,
    endMarginMm,
    pitchMm,
    grooveAnchorsMm: {
      firstCrossMm: firstCross,
      secondCrossMm: secondCross,
      alongStartMm,
      alongEndMm,
    },
    grooveCount: aligned.length,
  };
}

function analyzeFramesAndPockets(
  features: LabelFeatureItem[],
  W: number,
  H: number,
): { frameOffsets: FrameOffsets | null; frameOrPocketCount: number } {
  const boxes: Array<{ minX: number; minY: number; maxX: number; maxY: number; area: number }> = [];
  for (const f of features) {
    if (f.kind !== "pocket" && f.kind !== "frame") continue;
    if (f.primitiveKind === "rect") {
      boxes.push({
        minX: f.x,
        minY: f.y,
        maxX: f.x + f.w,
        maxY: f.y + f.h,
        area: f.w * f.h,
      });
    } else if (f.primitiveKind === "polyline") {
      const b = pointsBounds(f.points);
      boxes.push({ minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY, area: b.w * b.h });
    }
  }

  if (boxes.length === 0) {
    return { frameOffsets: null, frameOrPocketCount: 0 };
  }

  // بیرونی‌ترین کادر/پاکت داخلی که حداقل از یک ضلع حاشیه دارد
  const sorted = boxes.slice().sort((a, b) => b.area - a.area);
  const primary =
    sorted.find(
      (b) =>
        b.minX >= 0.5 || b.minY >= 0.5 || W - b.maxX >= 0.5 || H - b.maxY >= 0.5,
    ) ?? sorted[0]!;

  return {
    frameOffsets: {
      leftMm: roundDim(Math.max(0, primary.minX)),
      topMm: roundDim(Math.max(0, primary.minY)),
      rightMm: roundDim(Math.max(0, W - primary.maxX)),
      bottomMm: roundDim(Math.max(0, H - primary.maxY)),
      innerWidthMm: roundDim(Math.max(0, primary.maxX - primary.minX)),
      innerHeightMm: roundDim(Math.max(0, primary.maxY - primary.minY)),
    },
    frameOrPocketCount: boxes.length,
  };
}

function analyzeDrills(
  features: LabelFeatureItem[],
  W: number,
  H: number,
): { count: number; edgeMarginMm: number | null; pitchMm: number | null } {
  const drills = features.filter((f): f is Extract<LabelFeatureItem, { primitiveKind: "circle" }> => f.kind === "drill");
  if (drills.length === 0) return { count: 0, edgeMarginMm: null, pitchMm: null };

  const xs = drills.map((d) => roundDim(d.cx));
  const ys = drills.map((d) => roundDim(d.cy));
  const sameX = xs.every((x) => Math.abs(x - xs[0]!) <= 1);
  const sameY = ys.every((y) => Math.abs(y - ys[0]!) <= 1);

  if (sameX && drills.length >= 2) {
    const edgeMarginMm = roundDim(Math.min(xs[0]!, Math.max(0, W - xs[0]!)));
    const pitchMm = analyzeUniformSpacing(ys.slice().sort((a, b) => a - b));
    return { count: drills.length, edgeMarginMm, pitchMm };
  }
  if (sameY && drills.length >= 2) {
    const edgeMarginMm = roundDim(Math.min(ys[0]!, Math.max(0, H - ys[0]!)));
    const pitchMm = analyzeUniformSpacing(xs.slice().sort((a, b) => a - b));
    return { count: drills.length, edgeMarginMm, pitchMm };
  }

  const first = drills[0]!;
  const nearest = roundDim(
    Math.min(first.cx, Math.max(0, W - first.cx), first.cy, Math.max(0, H - first.cy)),
  );
  return { count: drills.length, edgeMarginMm: nearest, pitchMm: null };
}

function resolveGrooveType(
  features: LabelFeatureItem[],
  cncOps: CncOperation[],
  params?: Record<string, ParamValue> | null,
): LabelFeatureKind {
  const hasLinearGrooves = features.some((f) => f.kind === "groove");
  const hasPocket = features.some((f) => f.kind === "pocket") || cncOps.some((o) => o.type === "POCKET");
  const hasFrame = features.some((f) => f.kind === "frame");
  const hasDrill = features.some((f) => f.kind === "drill") || cncOps.some((o) => o.type === "DRILL");

  let detectedBit: LabelFeatureKind | null = null;
  for (const f of features) {
    if (f.primitiveKind === "line" && f.grooveType) {
      detectedBit = f.grooveType;
      break;
    }
  }
  if (!detectedBit) {
    for (const op of cncOps) {
      const overrideBit = op.lineOverrides?.map((l) => mapBitType(l.bitType)).find(Boolean) ?? null;
      if (overrideBit) {
        detectedBit = overrideBit;
        break;
      }
      const fromProfile = mapToolText(op.toolProfile);
      if (fromProfile) {
        detectedBit = fromProfile;
        break;
      }
      const fromFamily = mapToolText(op.toolFamily);
      if (fromFamily) {
        detectedBit = fromFamily;
        break;
      }
      const fromLabel = mapToolText(op.label);
      if (fromLabel) {
        detectedBit = fromLabel;
        break;
      }
    }
  }
  if (!detectedBit && params?.grooveProfile !== undefined) {
    detectedBit = mapToolText(String(params.grooveProfile));
  }

  if (hasLinearGrooves) {
    return detectedBit ?? "groove";
  }
  if (hasPocket) {
    return "pocket";
  }
  if (hasFrame) {
    return "frame";
  }
  if (detectedBit) {
    return detectedBit;
  }
  if (hasDrill) {
    return "drill";
  }
  const primaryOpType = cncOps[0]?.type;
  if (primaryOpType === "PROFILE" || primaryOpType === "ENGRAVE") return "profile";
  if (primaryOpType === "GROOVE") return "groove";
  return "profile";
}

function resolveApprovedDepthMm(cncOps: CncOperation[]): number | null {
  for (const op of cncOps) {
    if (
      (op.depthSource === "TECH_APPROVED" || op.depthSource === "SOURCE_FILE") &&
      typeof op.depthMm === "number" &&
      Number.isFinite(op.depthMm) &&
      op.depthMm > 0
    ) {
      return roundDim(op.depthMm);
    }
  }
  return null;
}

function resolveToolFamily(cncOps: CncOperation[]): string | null {
  const unique: string[] = [];
  for (const op of cncOps) {
    const clean = op.toolFamily?.trim();
    if (clean && !unique.includes(clean)) {
      unique.push(clean);
    }
  }
  return unique.length > 0 ? unique.join(" / ") : null;
}

function formatFrameOffsetSummary(offsets: FrameOffsets): string {
  const { leftMm, topMm, rightMm, bottomMm } = offsets;
  const lrSame = Math.abs(leftMm - rightMm) <= 0.5;
  const tbSame = Math.abs(topMm - bottomMm) <= 0.5;
  if (lrSame && tbSame && Math.abs(leftMm - topMm) <= 0.5) {
    return `لبه ${formatDimFa(leftMm)}`;
  }
  if (lrSame && tbSame) {
    return `لبه ${formatDimFa(leftMm)}×${formatDimFa(topMm)}`;
  }
  return `لبه ${formatDimFa(leftMm)}/${formatDimFa(topMm)}/${formatDimFa(rightMm)}/${formatDimFa(bottomMm)}`;
}

function formatSpecLine(spec: {
  hasMachiningGeometry: boolean;
  grooveType: LabelFeatureKind;
  grooveTypeLabelFa: string;
  count: number;
  edgeMarginMm: number | null;
  pitchMm: number | null;
  frameOffsets: FrameOffsets | null;
  depthMm: number | null;
  toolFamily: string | null;
}): string {
  const parts: string[] = [];
  if (!spec.hasMachiningGeometry) {
    parts.push(`${spec.grooveTypeLabelFa} CNC`);
    if (spec.depthMm != null) parts.push(`عمق ${formatDimFa(spec.depthMm)}`);
    if (spec.toolFamily) parts.push(spec.toolFamily);
    if (parts.length === 1) parts.push("فقط کانتور بیرونی");
    return parts.join(" · ");
  }

  if (spec.grooveType === "pocket" || spec.grooveType === "frame") {
    parts.push(
      spec.count > 1
        ? `${spec.grooveTypeLabelFa} ×${formatDimFa(spec.count)}`
        : spec.grooveTypeLabelFa,
    );
    if (spec.frameOffsets) {
      parts.push(formatFrameOffsetSummary(spec.frameOffsets));
    }
  } else {
    parts.push(
      spec.count > 0
        ? `${spec.grooveTypeLabelFa} ×${formatDimFa(spec.count)}`
        : spec.grooveTypeLabelFa,
    );
    if (spec.edgeMarginMm != null) {
      parts.push(`لبه ${formatDimFa(spec.edgeMarginMm)}`);
    }
    if (spec.pitchMm != null) {
      parts.push(`گام ${formatDimFa(spec.pitchMm)}`);
    }
  }

  if (spec.depthMm != null) {
    parts.push(`عمق ${formatDimFa(spec.depthMm)}`);
  }
  if (spec.toolFamily) {
    parts.push(spec.toolFamily);
  }

  return parts.join(" · ");
}

/**
 * استخراج مشخصات فنی دوبعدی، مختصات شیار/قاب/پاکت، فواصل و خط خلاصهٔ لیبل
 * از روی `designSnapshot.geometry` و `cncOps` بدون حدس‌زدن عمق یا ابزار.
 */
export function extractLabelDrawingSpec(
  input: DesignPartSnapshot | LabelDrawingInput | null | undefined,
): LabelDrawingSpec | null {
  if (!input?.geometry) return null;

  const cncOps = Array.isArray(input.cncOps) ? input.cncOps : [];
  const outline = resolveOutline(input.geometry);
  const features = extractFeatures(
    input.geometry.primitives ?? [],
    cncOps,
    outline.widthMm,
    outline.heightMm,
  );
  const hasMachiningGeometry = features.length > 0;

  const linearSamples = toLinearGrooveSamples(features);
  const grooveAnalysis = analyzeGrooves(linearSamples, outline.widthMm, outline.heightMm);
  const frameAnalysis = analyzeFramesAndPockets(features, outline.widthMm, outline.heightMm);
  const drillAnalysis = analyzeDrills(features, outline.widthMm, outline.heightMm);

  const grooveType = resolveGrooveType(features, cncOps, input.params);
  const grooveTypeLabelFa = FEATURE_LABEL_FA[grooveType];

  let count = features.length;
  let edgeMarginMm: number | null = grooveAnalysis.edgeMarginMm;
  let edgeAnchorSide = grooveAnalysis.edgeAnchorSide;
  let endMarginMm: number | null = grooveAnalysis.endMarginMm;
  let pitchMm: number | null = grooveAnalysis.pitchMm;

  if (grooveAnalysis.grooveCount > 0) {
    count = grooveAnalysis.grooveCount;
  } else if (grooveType === "pocket" || grooveType === "frame") {
    count = frameAnalysis.frameOrPocketCount;
    edgeMarginMm = frameAnalysis.frameOffsets
      ? roundDim(
          Math.min(
            frameAnalysis.frameOffsets.leftMm,
            frameAnalysis.frameOffsets.topMm,
            frameAnalysis.frameOffsets.rightMm,
            frameAnalysis.frameOffsets.bottomMm,
          ),
        )
      : null;
    edgeAnchorSide = null;
    endMarginMm = null;
    pitchMm = null;
  } else if (grooveType === "drill" && drillAnalysis.count > 0) {
    count = drillAnalysis.count;
    edgeMarginMm = drillAnalysis.edgeMarginMm;
    pitchMm = drillAnalysis.pitchMm;
  }

  const depthMm = resolveApprovedDepthMm(cncOps);
  const toolFamily = resolveToolFamily(cncOps);

  const specLine = formatSpecLine({
    hasMachiningGeometry,
    grooveType,
    grooveTypeLabelFa,
    count,
    edgeMarginMm,
    pitchMm,
    frameOffsets: frameAnalysis.frameOffsets,
    depthMm,
    toolFamily,
  });

  return {
    outline,
    features,
    hasMachiningGeometry,
    grooveType,
    grooveTypeLabelFa,
    count,
    grooveDirection: grooveAnalysis.grooveDirection,
    edgeMarginMm,
    edgeAnchorSide,
    endMarginMm,
    pitchMm,
    grooveAnchorsMm: grooveAnalysis.grooveAnchorsMm,
    frameOffsets: frameAnalysis.frameOffsets,
    depthMm,
    toolFamily,
    specLine,
  };
}
