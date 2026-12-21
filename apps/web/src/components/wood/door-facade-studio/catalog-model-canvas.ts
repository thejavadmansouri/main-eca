import {
  normalizeMiterValue,
  normalizePanelDoublingValue,
  type AppliedTemplateSnapshot,
  type FaceCanvas,
  type FaceProfile,
  type MiterOptionValue,
  type NormalizedPanelDoubling,
  type OptionValue,
  type StaveSpec,
  type StudioFlatPanelSpec,
  type StudioProjectDefaults,
  type StudioRow,
} from '@warehouse-os/wood-engine';
import { getPlusChoobDoorByCode, type PlusChoobDoorEntry } from '@/lib/plus-choob-catalog';
import { findStandardColor } from '@/lib/ral-colors';

export type GlassPatternValue = 'none' | '1x1' | '2x2' | '3x2' | '4x2';
export type OrientationPatternValue = 'none' | 'vertical' | 'horizontal';
export type LinerPatternValue = 'none' | 'vertical' | 'horizontal' | 'recessed' | 'surface';

export interface ResolvedDoorVisuals {
  doorModelCode: string | null;
  matchedDoor: PlusChoobDoorEntry | null;
  glassPattern: GlassPatternValue;
  slatPattern: OrientationPatternValue;
  stripedPattern: OrientationPatternValue;
  linerPattern: LinerPatternValue;
  steelStrip: string;
  cornerRadiusMm: number;
  ralColorCode: string | null;
  ralColorHex: string | null;
  fallbackCanvas: FaceCanvas | null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function readEffectiveScalar(
  rowOpts: Record<string, OptionValue<unknown>> | undefined,
  projectOpts: Record<string, OptionValue<unknown>> | undefined,
  key: string,
): unknown {
  const rOpt = rowOpts?.[key];
  if (rOpt) {
    if (rOpt.state === 'VALUE') return rOpt.value;
    if (rOpt.state === 'EXPLICIT_ZERO') return 0;
    if (rOpt.state === 'DISABLED') return undefined;
  }
  const pOpt = projectOpts?.[key];
  if (pOpt) {
    if (pOpt.state === 'VALUE') return pOpt.value;
    if (pOpt.state === 'EXPLICIT_ZERO') return 0;
    if (pOpt.state === 'DISABLED') return undefined;
  }
  return undefined;
}

/**
 * Generates a valid, DFM-safe `FaceCanvas` matching a PlusChoob catalog door model
 * (frame margins, profile type, grooves, and safe CNC carving depth).
 */
export function buildFaceCanvasForPlusChoobModel(
  door: PlusChoobDoorEntry,
  opts: {
    faceId?: string;
    thicknessMm?: number;
    panelWidthMm?: number;
    panelHeightMm?: number;
  } = {},
): FaceCanvas {
  const thickness = opts.thicknessMm ?? door.thicknessesMm[0] ?? 18;
  const safeDepthMm = thickness >= 22 ? 5 : thickness >= 18 ? 4 : 2.5;
  const params = door.kardoTemplateParams ?? {};
  const rawFrame = Number(params.frameWidth ?? 0);
  const rawGrooveCount = Number(params.grooveCount ?? 0);
  const rawGrooveMargin = Number(params.grooveMargin ?? 25);

  const panelW = opts.panelWidthMm ?? 450;
  const panelH = opts.panelHeightMm ?? 720;
  const maxSafeMarginW = Math.max(15, Math.floor((panelW - 60) / 2));
  const maxSafeMarginH = Math.max(15, Math.floor((panelH - 60) / 2));
  const maxMargin = Math.min(maxSafeMarginW, maxSafeMarginH);

  let profile: FaceProfile = 'SHAKER';
  let margin = clamp(rawFrame > 0 ? rawFrame : 60, 15, maxMargin);

  if (door.series === 'DL' || (door.kardoTemplateCode === 'KD-DOOR-GROOVE-V' && rawFrame === 0)) {
    profile = 'FLUTED';
    margin = clamp(rawGrooveMargin > 0 ? rawGrooveMargin : 25, 10, maxMargin);
  } else if (door.series === 'DC') {
    profile = 'DOUBLE_FRAME';
    margin = clamp(rawFrame > 0 ? rawFrame : 65, 20, maxMargin);
  } else if (door.series === 'DE') {
    profile = 'DOUBLE_FRAME';
    margin = clamp(rawFrame > 0 ? rawFrame : 55, 20, maxMargin);
  } else {
    // DN Neoclassic / Modern series
    if (
      door.studioStyleId.includes('double') ||
      door.titleFa.includes('دوبل') ||
      door.titleFa.includes('دوپله')
    ) {
      profile = 'DOUBLE_FRAME';
    } else if (rawGrooveCount > 0 && rawFrame === 0) {
      profile = 'FLUTED';
      margin = clamp(rawGrooveMargin > 0 ? rawGrooveMargin : 25, 10, maxMargin);
    } else {
      profile = 'SHAKER';
    }
  }

  return {
    faceId: opts.faceId ?? 'face-0',
    margins: { top: margin, bottom: margin, left: margin, right: margin },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: true,
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [
      {
        id: `catalog-${door.id}`,
        size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' },
        profile,
        depthMm: safeDepthMm,
      },
    ],
  };
}

/**
 * Builds an immutable AppliedTemplateSnapshot for a PlusChoob catalog model
 * so it can be pinned identically onto either a FLAT_PANEL door or an individual COLUMN stave.
 */
export function buildAppliedTemplateSnapshotForPlusChoob(
  door: PlusChoobDoorEntry,
  canvas: FaceCanvas,
  appliedAtIso = new Date().toISOString(),
): AppliedTemplateSnapshot {
  return {
    templateId: `pluschoob-${door.id}`,
    code: door.code,
    nameFa: door.titleFa,
    level: 'KARDO_DEFAULT',
    category: 'DOOR_STYLE',
    schemaVersion: 1,
    appliedAtIso,
    payloadSnapshot: {
      doorModelCode: door.code,
      series: door.series,
      canvas,
    },
  };
}

/**
 * Resolves effective visual facade options (model, glass, slat, striped, LED liner,
 * corner radius, RAL hex) for any StudioRow, including synthesis of a fallback
 * FaceCanvas when the door does not have an explicit `spec.canvas` yet.
 */
export function resolveEffectiveDoorVisuals(
  row: StudioRow | null | undefined,
  projectDefaults?: StudioProjectDefaults,
): ResolvedDoorVisuals {
  const rowOpts = row?.options;
  const projOpts = projectDefaults?.options;

  const rawCode = readEffectiveScalar(rowOpts, projOpts, 'facade.doorModelCode');
  const doorModelCode =
    typeof rawCode === 'string' && rawCode.trim().length > 0 ? rawCode.trim() : null;
  const matchedDoor = doorModelCode ? (getPlusChoobDoorByCode(doorModelCode) ?? null) : null;

  const rawGlass = readEffectiveScalar(rowOpts, projOpts, 'facade.glass');
  const glassPattern: GlassPatternValue =
    rawGlass === '1x1' || rawGlass === '2x2' || rawGlass === '3x2' || rawGlass === '4x2'
      ? rawGlass
      : 'none';

  const rawSlat = readEffectiveScalar(rowOpts, projOpts, 'facade.slat');
  const slatPattern: OrientationPatternValue =
    rawSlat === 'vertical' || rawSlat === 'horizontal' ? rawSlat : 'none';

  const rawStriped = readEffectiveScalar(rowOpts, projOpts, 'facade.striped');
  const stripedPattern: OrientationPatternValue =
    rawStriped === 'vertical' || rawStriped === 'horizontal' ? rawStriped : 'none';

  const rawLiner = readEffectiveScalar(rowOpts, projOpts, 'lighting.liner');
  const linerPattern: LinerPatternValue =
    rawLiner === 'vertical' ||
    rawLiner === 'horizontal' ||
    rawLiner === 'recessed' ||
    rawLiner === 'surface'
      ? rawLiner
      : 'none';

  const rawSteel = readEffectiveScalar(rowOpts, projOpts, 'decor.steelStrip');
  const steelStrip = typeof rawSteel === 'string' && rawSteel.trim() ? rawSteel.trim() : 'none';

  const rawRadius = readEffectiveScalar(rowOpts, projOpts, 'facade.cornerRadiusMm');
  const cornerRadiusMm =
    typeof rawRadius === 'number' && Number.isFinite(rawRadius) && rawRadius > 0 ? rawRadius : 0;

  const rawRal = readEffectiveScalar(rowOpts, projOpts, 'finish.ralColor');
  const ralColorCode =
    typeof rawRal === 'string' && rawRal.trim().length > 0 ? rawRal.trim() : null;
  const ralColorHex = ralColorCode ? (findStandardColor(ralColorCode)?.hex ?? null) : null;

  let fallbackCanvas: FaceCanvas | null = null;
  if (row && row.kind === 'FLAT_PANEL') {
    const sp = row.spec as StudioFlatPanelSpec;
    if (!sp.canvas) {
      const panelW = typeof sp.widthMm === 'number' && sp.widthMm > 0 ? sp.widthMm : 450;
      const panelH = typeof sp.heightMm === 'number' && sp.heightMm > 0 ? sp.heightMm : 720;
      const thick =
        typeof sp.thicknessMm === 'number' && sp.thicknessMm > 0
          ? sp.thicknessMm
          : (projectDefaults?.thicknessMm ?? 18);

      if (matchedDoor) {
        fallbackCanvas = buildFaceCanvasForPlusChoobModel(matchedDoor, {
          faceId: 'face-0',
          thicknessMm: thick,
          panelWidthMm: panelW,
          panelHeightMm: panelH,
        });
      } else if (glassPattern !== 'none') {
        const margin = Math.min(60, Math.floor(Math.min(panelW, panelH) * 0.16));
        fallbackCanvas = {
          faceId: 'face-0',
          margins: { top: margin, bottom: margin, left: margin, right: margin },
          offsetX: 0,
          offsetY: 0,
          mirror: 'NONE',
          symmetric: true,
          split: 'VERTICAL',
          dividerMm: 0,
          zones: [
            {
              id: 'opt-glass-1',
              size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' },
              profile: 'GLASS',
            },
          ],
        };
      } else if (slatPattern !== 'none' || stripedPattern !== 'none') {
        const isHoriz = slatPattern === 'horizontal' || stripedPattern === 'horizontal';
        const margin = Math.min(25, Math.floor(Math.min(panelW, panelH) * 0.1));
        fallbackCanvas = {
          faceId: 'face-0',
          margins: { top: margin, bottom: margin, left: margin, right: margin },
          offsetX: 0,
          offsetY: 0,
          mirror: 'NONE',
          symmetric: true,
          split: 'VERTICAL',
          dividerMm: 0,
          zones: [
            {
              id: 'opt-grooves-1',
              size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' },
              profile: isHoriz ? 'HORIZONTAL_GROOVE' : 'FLUTED',
              depthMm: thick >= 18 ? 4 : 2.5,
            },
          ],
        };
      } else if (linerPattern !== 'none') {
        const margin = Math.min(35, Math.floor(Math.min(panelW, panelH) * 0.12));
        fallbackCanvas = {
          faceId: 'face-0',
          margins: { top: margin, bottom: margin, left: margin, right: margin },
          offsetX: 0,
          offsetY: 0,
          mirror: 'NONE',
          symmetric: true,
          split: 'VERTICAL',
          dividerMm: 0,
          zones: [
            {
              id: 'opt-liner-1',
              size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' },
              profile: 'LIGHT_LINER',
              depthMm: 3,
            },
          ],
        };
      }
    }
  }

  return {
    doorModelCode,
    matchedDoor,
    glassPattern,
    slatPattern,
    stripedPattern,
    linerPattern,
    steelStrip,
    cornerRadiusMm,
    ralColorCode,
    ralColorHex,
    fallbackCanvas,
  };
}

export interface EffectiveMiterVisuals {
  enabled: boolean;
  mode: string;
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
  front: {
    top: boolean;
    bottom: boolean;
    left: boolean;
    right: boolean;
  };
  back: {
    top: boolean;
    bottom: boolean;
    left: boolean;
    right: boolean;
  };
  explicitOverride: boolean;
  labelFa: string;
}

function buildSideLabel(
  front: { top: boolean; bottom: boolean; left: boolean; right: boolean },
  back: { top: boolean; bottom: boolean; left: boolean; right: boolean },
): string {
  const fCount = Number(front.top) + Number(front.bottom) + Number(front.left) + Number(front.right);
  const bCount = Number(back.top) + Number(back.bottom) + Number(back.left) + Number(back.right);
  if (fCount === 0 && bCount === 0) return 'بدون فارسی‌بر (۹۰°)';
  if (fCount > 0 && bCount === 0) {
    if (fCount === 4) return 'فارسی‌بر ۴ لبه';
    if (front.left && front.right && fCount === 2) return 'فارسی‌بر ۲ لبه';
    if (front.left && fCount === 1) return 'فارسی‌بر چپ';
    if (front.right && fCount === 1) return 'فارسی‌بر راست';
    if (front.top && fCount === 1) return 'فارسی‌بر بالا';
    if (front.bottom && fCount === 1) return 'فارسی‌بر پایین';
    return `فارسی‌بر رو (${fCount} لبه)`;
  }
  if (bCount > 0 && fCount === 0) {
    return bCount === 4 ? 'فارسی‌بر پشت ۴ لبه' : `فارسی‌بر پشت (${bCount} لبه)`;
  }
  return `فارسی‌بر رو (${fCount}) · پشت (${bCount})`;
}

export function resolveMiterFromOptionMode(
  mode: MiterOptionValue | string | undefined,
  fallbackEnabled: boolean,
  explicitOverride = false,
): EffectiveMiterVisuals {
  if (mode === undefined || mode === 'INHERITED') {
    if (fallbackEnabled) {
      const front = { top: false, bottom: false, left: true, right: true };
      const back = { top: false, bottom: false, left: false, right: false };
      return {
        enabled: true,
        mode: '2',
        ...front,
        front,
        back,
        explicitOverride,
        labelFa: 'فارسی‌بر ۲ لبه',
      };
    }
    const empty = { top: false, bottom: false, left: false, right: false };
    return {
      enabled: false,
      mode: 'none',
      ...empty,
      front: { ...empty },
      back: { ...empty },
      explicitOverride,
      labelFa: 'بدون فارسی‌بر (۹۰°)',
    };
  }

  const norm = normalizeMiterValue(mode);
  const front = {
    top: norm.front.W1,
    bottom: norm.front.W2,
    left: norm.front.L1,
    right: norm.front.L2,
  };
  const back = {
    top: norm.back.W1,
    bottom: norm.back.W2,
    left: norm.back.L1,
    right: norm.back.L2,
  };
  const top = front.top || back.top;
  const bottom = front.bottom || back.bottom;
  const left = front.left || back.left;
  const right = front.right || back.right;
  const enabled = top || bottom || left || right;

  const resolvedMode = !enabled
    ? 'none'
    : typeof mode === 'string'
      ? mode === '4'
        ? '45_all'
        : mode === '1'
          ? '45_left'
          : mode
      : 'custom_dual';

  return {
    enabled,
    mode: resolvedMode,
    top,
    bottom,
    left,
    right,
    front,
    back,
    explicitOverride,
    labelFa: buildSideLabel(front, back),
  };
}

function readMiterOptionModeFromMap(
  options: Record<string, OptionValue<unknown>> | undefined,
): { mode: MiterOptionValue; explicit: boolean } | null {
  const opt = options?.['edge.miter'];
  if (!opt) return null;
  if (opt.state === 'DISABLED' || opt.state === 'EXPLICIT_ZERO') {
    return { mode: 'none', explicit: true };
  }
  if (opt.state === 'VALUE' && opt.value !== undefined && opt.value !== null) {
    if (typeof opt.value === 'object') {
      return { mode: opt.value as MiterOptionValue, explicit: true };
    }
    return { mode: String(opt.value) as MiterOptionValue, explicit: true };
  }
  return null;
}

export function resolveRowOrFaceMiterVisuals(
  row: StudioRow | null | undefined,
  faceId?: string | null,
  projectDefaults?: StudioProjectDefaults,
): EffectiveMiterVisuals {
  if (!row) {
    const projOpt = readMiterOptionModeFromMap(projectDefaults?.options);
    return resolveMiterFromOptionMode(projOpt?.mode, false, Boolean(projOpt));
  }

  const sp = row.spec as Record<string, unknown>;
  const colSpec = sp.columnSpec as
    | {
        kind?: string;
        faces?: FaceCanvas[];
        strips?: Array<{ id: string; canvas?: FaceCanvas }>;
        staves?: StaveSpec[];
      }
    | undefined;
  const fallbackPolygonMiter =
    row.kind === 'COLUMN' && colSpec?.kind !== 'COMPOSITE_STRIPS' && colSpec?.kind !== 'STAVE_CHAIN';

  // 1. Face-level edge.miter override (faceOverrides[faceId] / columnSpec.staves / faces / strips / flat canvas)
  if (row.kind === 'COLUMN' && faceId) {
    const ovMap = sp.faceOverrides as Record<string, { canvas?: FaceCanvas }> | undefined;
    const faceOvOpt = readMiterOptionModeFromMap(ovMap?.[faceId]?.canvas?.options);
    if (faceOvOpt) {
      return resolveMiterFromOptionMode(faceOvOpt.mode, fallbackPolygonMiter, true);
    }
    const matchingStave = colSpec?.staves?.find((s, idx) => s.id === faceId || `face-${idx}` === faceId || `F${idx + 1}` === faceId);
    if (matchingStave) {
      const staveCanvasOpt = readMiterOptionModeFromMap(matchingStave.canvas?.options);
      if (staveCanvasOpt) {
        return resolveMiterFromOptionMode(staveCanvasOpt.mode, false, true);
      }
      const left = matchingStave.miterEdges?.left?.kind && matchingStave.miterEdges.left.kind !== 'NONE';
      const right = matchingStave.miterEdges?.right?.kind && matchingStave.miterEdges.right.kind !== 'NONE';
      const top = Boolean(matchingStave.miterEdges?.top?.kind && matchingStave.miterEdges.top.kind !== 'NONE');
      const bottom = Boolean(matchingStave.miterEdges?.bottom?.kind && matchingStave.miterEdges.bottom.kind !== 'NONE');
      const enabled = left || right || top || bottom;
      const labelFa = !enabled
        ? 'بدون فارسی‌بر (۹۰°)'
        : left && right && top && bottom
          ? 'فارسی‌بر ۴ لبه'
          : left && right
            ? 'فارسی‌بر ۲ طول'
            : left
              ? 'فارسی‌بر ۱ طول چپ'
              : right
                ? 'فارسی‌بر ۱ طول راست'
                : 'فارسی‌بر';
      return {
        enabled,
        mode: enabled ? (left && right ? '2' : left ? '45_left' : '45_right') : 'none',
        top,
        bottom,
        left,
        right,
        front: { top, bottom, left, right },
        back: { top: false, bottom: false, left: false, right: false },
        explicitOverride: true,
        labelFa,
      };
    }
    const matchingColFace = colSpec?.faces?.find(f => f.faceId === faceId);
    const colFaceOpt = readMiterOptionModeFromMap(matchingColFace?.options);
    if (colFaceOpt) {
      return resolveMiterFromOptionMode(colFaceOpt.mode, fallbackPolygonMiter, true);
    }
    const matchingStrip = colSpec?.strips?.find(s => s.id === faceId);
    const stripOpt = readMiterOptionModeFromMap(matchingStrip?.canvas?.options);
    if (stripOpt) {
      return resolveMiterFromOptionMode(stripOpt.mode, fallbackPolygonMiter, true);
    }
  } else if (row.kind === 'FLAT_PANEL') {
    const flatCanvas = (sp as StudioFlatPanelSpec).canvas;
    const flatFaceOpt = readMiterOptionModeFromMap(flatCanvas?.options);
    if (flatFaceOpt) {
      return resolveMiterFromOptionMode(flatFaceOpt.mode, false, true);
    }
  }

  // 2. Row-level edge.miter option or FLAT_PANEL legacy hasMiter45
  const rowOpt = readMiterOptionModeFromMap(row.options);
  if (rowOpt) {
    return resolveMiterFromOptionMode(rowOpt.mode, fallbackPolygonMiter, false);
  }
  if (row.kind === 'FLAT_PANEL' && (sp as StudioFlatPanelSpec).hasMiter45 === true) {
    return resolveMiterFromOptionMode('45_all', false, false);
  }

  // 3. Project defaults edge.miter (applies unless polygon column default takes priority over 'none')
  const projOpt = readMiterOptionModeFromMap(projectDefaults?.options);
  if (projOpt && (projOpt.mode !== 'none' || !fallbackPolygonMiter)) {
    return resolveMiterFromOptionMode(projOpt.mode, fallbackPolygonMiter, false);
  }

  // 4. Polygon column default (left/right bevels enabled)
  return resolveMiterFromOptionMode(undefined, fallbackPolygonMiter, false);
}

export function resolveRowDoublingVisuals(
  row: StudioRow | null | undefined,
  projectDefaults?: StudioProjectDefaults,
): NormalizedPanelDoubling {
  const sp = (row?.spec ?? {}) as Record<string, unknown>;
  const baseThicknessMm =
    typeof sp.thicknessMm === 'number' && sp.thicknessMm > 0
      ? sp.thicknessMm
      : (projectDefaults?.thicknessMm ?? 16);

  const rowOpt = row?.options?.['edge.doubling'];
  if (rowOpt && rowOpt.state !== 'INHERITED') {
    if (rowOpt.state === 'DISABLED' || rowOpt.state === 'EXPLICIT_ZERO') {
      return normalizePanelDoublingValue('none', baseThicknessMm);
    }
    return normalizePanelDoublingValue(rowOpt.value, baseThicknessMm);
  }

  const projOpt = projectDefaults?.options?.['edge.doubling'];
  if (projOpt && projOpt.state !== 'INHERITED') {
    if (projOpt.state === 'DISABLED' || projOpt.state === 'EXPLICIT_ZERO') {
      return normalizePanelDoublingValue('none', baseThicknessMm);
    }
    return normalizePanelDoublingValue(projOpt.value, baseThicknessMm);
  }

  return normalizePanelDoublingValue('none', baseThicknessMm);
}
