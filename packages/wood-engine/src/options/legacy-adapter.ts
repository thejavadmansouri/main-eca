import type { SkinGrainDirection } from '../manufacturing/layer-development.js';
import { isMiterActive, normalizeMiterValue, type NormalizedMiterConfig } from './registry.js';
import type { OptionValue, ResolvedOptionEntry } from './types.js';

export interface LegacyDoorControlSpecs {
  finishType?: string;
  glassPattern?: string;
  slatPattern?: string;
  columnFlower?: string;
  crownPlinth?: string;
  stripedPattern?: string;
  packaging?: string;
  handleType?: string;
  handlePosition?: string;
  doubleSidedFinish?: string;
  backGroove?: string;
  shelfPins?: string;
  cornerRadiusMm?: string;
  edgeThicknessMm?: string;
  grainDirection?: string;
}

export interface LegacyDoorPartMetadata {
  itemKind?: string;
  doorModelCode?: string;
  ralCode?: string;
  ralNameFa?: string;
  colorHex?: string;
  colorAssignMode?: 'UNASSIGNED' | 'RAL' | 'CUSTOM' | 'CATALOG';
  hingeSide?: 'none' | 'left' | 'right' | 'top';
  hingeCount?: number;
  hasHingeHoles?: boolean;
  steelStrip?: string;
  liner?: string;
  miter?: string;
  miterConfig?: NormalizedMiterConfig;
  pvcCode?: string;
  cncOversizeMm?: number;
  pressOversizePerSideMm?: number;
  cncTrimOversizePerSideMm?: number;
  doorControlSpecs?: LegacyDoorControlSpecs;
}

function toStringOption(raw: string | undefined): OptionValue<string> | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.toLowerCase() === 'none') return { state: 'DISABLED' };
  return { state: 'VALUE', value: trimmed };
}

function toLegacyGrainToCanonical(raw: string | undefined): OptionValue<SkinGrainDirection> | undefined {
  if (raw === undefined) return undefined;
  const lower = raw.trim().toLowerCase();
  if (!lower) return undefined;
  if (lower === 'vertical' || lower === 'lengthwise') {
    return { state: 'VALUE', value: 'LENGTHWISE' };
  }
  if (lower === 'horizontal' || lower === 'widthwise') {
    return { state: 'VALUE', value: 'WIDTHWISE' };
  }
  if (lower === 'free' || lower === 'auto' || lower === 'none') {
    return { state: 'VALUE', value: 'NONE' };
  }
  return undefined;
}

function canonicalGrainToLegacy(grain: unknown): string | undefined {
  if (grain === 'LENGTHWISE') return 'vertical';
  if (grain === 'WIDTHWISE') return 'horizontal';
  if (grain === 'NONE') return 'free';
  return undefined;
}

export function legacyDoorControlSpecsToOptions(
  meta: LegacyDoorPartMetadata | LegacyDoorControlSpecs,
): Record<string, OptionValue<unknown>> {
  const isWrapped =
    'doorControlSpecs' in meta ||
    'doorModelCode' in meta ||
    'hingeSide' in meta ||
    'steelStrip' in meta ||
    'liner' in meta ||
    'miter' in meta ||
    'ralCode' in meta ||
    'cncOversizeMm' in meta ||
    'pressOversizePerSideMm' in meta ||
    'cncTrimOversizePerSideMm' in meta;

  const top: LegacyDoorPartMetadata = isWrapped ? (meta as LegacyDoorPartMetadata) : { doorControlSpecs: meta as LegacyDoorControlSpecs };
  const specs: LegacyDoorControlSpecs = top.doorControlSpecs ?? {};
  const out: Record<string, OptionValue<unknown>> = {};

  const assign = (key: string, opt: OptionValue<unknown> | undefined) => {
    if (opt !== undefined) out[key] = opt;
  };

  assign('finish.coating', toStringOption(specs.finishType));
  assign('finish.doubleSided', toStringOption(specs.doubleSidedFinish));
  if (top.colorAssignMode === 'UNASSIGNED') {
    assign('finish.colorAssignMode', { state: 'VALUE', value: 'UNASSIGNED' });
    assign('finish.ralColor', { state: 'DISABLED' });
  } else {
    if (top.ralCode?.trim()) assign('finish.ralColor', { state: 'VALUE', value: top.ralCode.trim() });
    if (top.ralNameFa?.trim()) assign('finish.ralColorNameFa', { state: 'VALUE', value: top.ralNameFa.trim() });
    if (top.colorHex?.trim()) assign('finish.colorHex', { state: 'VALUE', value: top.colorHex.trim() });
    if (top.colorAssignMode) assign('finish.colorAssignMode', { state: 'VALUE', value: top.colorAssignMode });
  }

  if (top.doorModelCode?.trim()) {
    assign('facade.doorModelCode', { state: 'VALUE', value: top.doorModelCode.trim() });
  }
  assign('facade.glass', toStringOption(specs.glassPattern));
  assign('facade.slat', toStringOption(specs.slatPattern));
  assign('facade.striped', toStringOption(specs.stripedPattern));
  if (specs.cornerRadiusMm !== undefined && specs.cornerRadiusMm.trim() !== '') {
    const num = Number(specs.cornerRadiusMm.trim());
    if (Number.isFinite(num)) {
      assign(
        'facade.cornerRadiusMm',
        num === 0 ? { state: 'EXPLICIT_ZERO' } : { state: 'VALUE', value: num },
      );
    }
  }

  assign('lighting.liner', toStringOption(top.liner));
  assign('hardware.hingeSide', toStringOption(top.hingeSide));
  if (top.hingeCount !== undefined && Number.isFinite(top.hingeCount)) {
    assign(
      'hardware.hingeCount',
      top.hingeCount === 0 ? { state: 'EXPLICIT_ZERO' } : { state: 'VALUE', value: Math.round(top.hingeCount) },
    );
  }
  assign('hardware.handleType', toStringOption(specs.handleType));
  if (specs.handlePosition?.trim()) {
    assign('hardware.handlePosition', { state: 'VALUE', value: specs.handlePosition.trim() });
  }
  assign('hardware.shelfPins', toStringOption(specs.shelfPins));

  assign('edge.miter', toStringOption(top.miter));
  if (specs.edgeThicknessMm !== undefined && specs.edgeThicknessMm.trim() !== '') {
    const num = Number(specs.edgeThicknessMm.trim());
    if (Number.isFinite(num)) {
      assign(
        'edge.thicknessMm',
        num === 0 ? { state: 'EXPLICIT_ZERO' } : { state: 'VALUE', value: num },
      );
    }
  }
  assign('edge.backGroove', toStringOption(specs.backGroove));

  assign('decor.steelStrip', toStringOption(top.steelStrip));
  assign('decor.columnFlower', toStringOption(specs.columnFlower));
  assign('decor.crownPlinth', toStringOption(specs.crownPlinth));
  assign('packing.level', toStringOption(specs.packaging));
  assign('grain.direction', toLegacyGrainToCanonical(specs.grainDirection));

  const pressVal = top.pressOversizePerSideMm ?? top.cncOversizeMm;
  if (pressVal !== undefined && Number.isFinite(pressVal)) {
    assign(
      'allowance.pressOversizePerSideMm',
      pressVal === 0 ? { state: 'EXPLICIT_ZERO' } : { state: 'VALUE', value: pressVal },
    );
  }
  if (top.cncTrimOversizePerSideMm !== undefined && Number.isFinite(top.cncTrimOversizePerSideMm)) {
    assign(
      'allowance.cncTrimOversizePerSideMm',
      top.cncTrimOversizePerSideMm === 0
        ? { state: 'EXPLICIT_ZERO' }
        : { state: 'VALUE', value: top.cncTrimOversizePerSideMm },
    );
  }

  return out;
}

function extractResolvedValue(
  raw: ResolvedOptionEntry | OptionValue<unknown> | unknown,
): { present: boolean; enabled: boolean; value: unknown } {
  if (!raw || typeof raw !== 'object') {
    return { present: raw !== undefined, enabled: raw !== undefined, value: raw };
  }
  if ('inheritedFrom' in raw && 'effectiveValue' in raw) {
    const entry = raw as ResolvedOptionEntry;
    if (entry.inheritedFrom === 'NONE' && entry.state === 'INHERITED') {
      return { present: false, enabled: false, value: undefined };
    }
    return { present: true, enabled: entry.enabled, value: entry.effectiveValue };
  }
  if ('state' in raw) {
    const opt = raw as OptionValue<unknown>;
    if (opt.state === 'INHERITED') return { present: false, enabled: false, value: undefined };
    if (opt.state === 'DISABLED') return { present: true, enabled: false, value: undefined };
    if (opt.state === 'EXPLICIT_ZERO') return { present: true, enabled: true, value: 0 };
    return { present: true, enabled: true, value: opt.value };
  }
  return { present: true, enabled: true, value: raw };
}

export function optionsToLegacyDoorControlSpecs(
  resolvedOptions: Record<string, ResolvedOptionEntry | OptionValue<unknown> | unknown>,
): LegacyDoorPartMetadata {
  const doorControlSpecs: LegacyDoorControlSpecs = {};
  const meta: LegacyDoorPartMetadata = {};

  const readStr = (id: string, disabledVal?: string): string | undefined => {
    const res = extractResolvedValue(resolvedOptions[id]);
    if (!res.present) return undefined;
    if (!res.enabled) return disabledVal;
    return typeof res.value === 'string' ? res.value : undefined;
  };
  const readNum = (id: string): number | undefined => {
    const res = extractResolvedValue(resolvedOptions[id]);
    if (!res.present || !res.enabled) return undefined;
    return typeof res.value === 'number' && Number.isFinite(res.value) ? res.value : undefined;
  };

  const finishType = readStr('finish.coating');
  if (finishType) doorControlSpecs.finishType = finishType;

  const doubleSidedFinish = readStr('finish.doubleSided', 'none');
  if (doubleSidedFinish) doorControlSpecs.doubleSidedFinish = doubleSidedFinish;

  const glassPattern = readStr('facade.glass', 'none');
  if (glassPattern) doorControlSpecs.glassPattern = glassPattern;

  const slatPattern = readStr('facade.slat', 'none');
  if (slatPattern) doorControlSpecs.slatPattern = slatPattern;

  const columnFlower = readStr('decor.columnFlower', 'none');
  if (columnFlower) doorControlSpecs.columnFlower = columnFlower;

  const crownPlinth = readStr('decor.crownPlinth', 'none');
  if (crownPlinth) doorControlSpecs.crownPlinth = crownPlinth;

  const stripedPattern = readStr('facade.striped', 'none');
  if (stripedPattern) doorControlSpecs.stripedPattern = stripedPattern;

  const packaging = readStr('packing.level', 'none');
  if (packaging) doorControlSpecs.packaging = packaging;

  const handleType = readStr('hardware.handleType', 'none');
  if (handleType) doorControlSpecs.handleType = handleType;

  const handlePosition = readStr('hardware.handlePosition');
  if (handlePosition) doorControlSpecs.handlePosition = handlePosition;

  const backGroove = readStr('edge.backGroove', 'none');
  if (backGroove) doorControlSpecs.backGroove = backGroove;

  const shelfPins = readStr('hardware.shelfPins', 'none');
  if (shelfPins) doorControlSpecs.shelfPins = shelfPins;

  const cornerRadius = readNum('facade.cornerRadiusMm');
  if (cornerRadius !== undefined) doorControlSpecs.cornerRadiusMm = String(cornerRadius);

  const edgeThickness = readNum('edge.thicknessMm');
  if (edgeThickness !== undefined) doorControlSpecs.edgeThicknessMm = String(edgeThickness);

  const grain = extractResolvedValue(resolvedOptions['grain.direction']);
  if (grain.present && grain.enabled) {
    const mapped = canonicalGrainToLegacy(grain.value);
    if (mapped) doorControlSpecs.grainDirection = mapped;
  }

  const doorModelCode = readStr('facade.doorModelCode');
  if (doorModelCode) meta.doorModelCode = doorModelCode;

  const colorAssignMode = readStr('finish.colorAssignMode');
  if (
    colorAssignMode === 'UNASSIGNED' ||
    colorAssignMode === 'RAL' ||
    colorAssignMode === 'CUSTOM' ||
    colorAssignMode === 'CATALOG'
  ) {
    meta.colorAssignMode = colorAssignMode;
  }
  const ralCode = readStr('finish.ralColor');
  if (ralCode) meta.ralCode = ralCode;
  const ralNameFa = readStr('finish.ralColorNameFa');
  if (ralNameFa) meta.ralNameFa = ralNameFa;
  const colorHex = readStr('finish.colorHex');
  if (colorHex) meta.colorHex = colorHex;

  const hingeSide = readStr('hardware.hingeSide', 'none');
  if (hingeSide === 'none' || hingeSide === 'left' || hingeSide === 'right' || hingeSide === 'top') {
    meta.hingeSide = hingeSide;
    if (hingeSide !== 'none') meta.hasHingeHoles = true;
  }
  const hingeCount = readNum('hardware.hingeCount');
  if (hingeCount !== undefined) meta.hingeCount = hingeCount;

  const steelStrip = readStr('decor.steelStrip', 'none');
  if (steelStrip) meta.steelStrip = steelStrip;

  const liner = readStr('lighting.liner', 'none');
  if (liner) meta.liner = liner;

  const miterRaw = extractResolvedValue(resolvedOptions['edge.miter']);
  if (miterRaw.present) {
    if (!miterRaw.enabled || !isMiterActive(miterRaw.value)) {
      meta.miter = 'none';
    } else if (typeof miterRaw.value === 'string') {
      meta.miter = miterRaw.value;
    } else {
      const norm = normalizeMiterValue(miterRaw.value);
      const edgeKeys = ['L1', 'L2', 'W1', 'W2'] as const;
      const fEdges = edgeKeys.filter(k => norm.front[k]);
      const bEdges = edgeKeys.filter(k => norm.back[k]);
      const parts: string[] = [];
      if (fEdges.length > 0) parts.push(`F:${fEdges.join(',')}`);
      if (bEdges.length > 0) parts.push(`B:${bEdges.join(',')}`);
      meta.miter = parts.length > 0 ? parts.join('|') : 'none';
      meta.miterConfig = norm;
    }
  }

  const pressOversize = readNum('allowance.pressOversizePerSideMm');
  if (pressOversize !== undefined) {
    meta.pressOversizePerSideMm = pressOversize;
    meta.cncOversizeMm = pressOversize;
  }
  const cncTrim = readNum('allowance.cncTrimOversizePerSideMm');
  if (cncTrim !== undefined) meta.cncTrimOversizePerSideMm = cncTrim;

  if (Object.keys(doorControlSpecs).length > 0) {
    meta.doorControlSpecs = doorControlSpecs;
  }
  return meta;
}
