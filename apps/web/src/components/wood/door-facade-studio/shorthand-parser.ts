import type {
  EdgeBands,
  OptionValue,
  StudioColumnRowSpec,
  StudioCurveArchRowSpec,
  StudioFlatPanelSpec,
  StudioRow,
} from '@warehouse-os/wood-engine';

export type StudioDisplayUnit = 'mm' | 'cm';
export type QuickEntryPartType = 'DOOR' | 'DRAWER' | 'FACADE' | 'COLUMN' | 'CURVE_ARCH';

export const QUICK_ENTRY_TYPE_OPTIONS: readonly {
  type: QuickEntryPartType;
  labelFa: string;
}[] = [
  { type: 'DOOR', labelFa: 'درب' },
  { type: 'DRAWER', labelFa: 'کشو' },
  { type: 'FACADE', labelFa: 'نما / پنل' },
  { type: 'COLUMN', labelFa: 'ستون چندوجهی' },
  { type: 'CURVE_ARCH', labelFa: 'قوس / هلال' },
];

export function detectRowQuickEntryType(row: StudioRow): QuickEntryPartType {
  if (row.kind === 'COLUMN') return 'COLUMN';
  if (row.kind === 'CURVE_ARCH') return 'CURVE_ARCH';
  const cat = (row.spec as Record<string, unknown> | undefined)?.productCategory as
    | string
    | undefined;
  if (cat === 'DRAWER') return 'DRAWER';
  if (cat === 'FACADE' || cat === 'PANEL') return 'FACADE';
  return 'DOOR';
}

export function convertStudioRowType(
  row: StudioRow,
  targetType: QuickEntryPartType,
  defaultThicknessMm = 18,
): StudioRow {
  const sp = row.spec as Record<string, unknown>;
  let primaryMm = 450;
  let heightMm = 720;
  let thicknessMm = defaultThicknessMm;

  if (row.kind === 'FLAT_PANEL') {
    const fp = sp as StudioFlatPanelSpec;
    if (typeof fp.widthMm === 'number' && fp.widthMm > 0) primaryMm = fp.widthMm;
    if (typeof fp.heightMm === 'number' && fp.heightMm > 0) heightMm = fp.heightMm;
    if (typeof fp.thicknessMm === 'number' && fp.thicknessMm > 0) thicknessMm = fp.thicknessMm;
  } else if (row.kind === 'COLUMN') {
    const cs = ((sp as StudioColumnRowSpec).columnSpec ?? {}) as Record<string, unknown>;
    if (typeof cs.diameterMm === 'number' && cs.diameterMm > 0) primaryMm = cs.diameterMm;
    else if (typeof cs.widthMm === 'number' && cs.widthMm > 0) primaryMm = cs.widthMm;
    if (typeof cs.heightMm === 'number' && cs.heightMm > 0) heightMm = cs.heightMm;
    if (typeof cs.thicknessMm === 'number' && cs.thicknessMm > 0) thicknessMm = cs.thicknessMm;
  } else {
    const cur = ((sp as StudioCurveArchRowSpec).curveArchSpec ?? {}) as Record<string, unknown>;
    const arc = (cur.arc ?? {}) as Record<string, unknown>;
    if (typeof arc.finishedRadiusMm === 'number' && arc.finishedRadiusMm > 0) {
      primaryMm = arc.finishedRadiusMm;
    }
    if (typeof cur.heightMm === 'number' && cur.heightMm > 0) heightMm = cur.heightMm;
  }

  const baseMeta = {
    studioRowId: row.studioRowId,
    ...(row.rowOrder !== undefined ? { rowOrder: row.rowOrder } : {}),
    ...(row.label ? { label: row.label } : {}),
    quantity: row.quantity,
    ...(row.options ? { options: row.options } : {}),
  };

  if (targetType === 'DOOR' || targetType === 'DRAWER' || targetType === 'FACADE') {
    const defaultName =
      targetType === 'DRAWER' ? 'کشو' : targetType === 'FACADE' ? 'نما' : 'درب';
    const nextSpec: StudioFlatPanelSpec = {
      productCategory: targetType as StudioFlatPanelSpec['productCategory'],
      partName: row.label ?? defaultName,
      widthMm: roundMm(Math.max(100, primaryMm)),
      heightMm: roundMm(Math.max(80, heightMm)),
      thicknessMm,
    };
    return {
      ...baseMeta,
      kind: 'FLAT_PANEL',
      spec: nextSpec as unknown as Record<string, unknown>,
    };
  }

  if (targetType === 'COLUMN') {
    const prevCol =
      row.kind === 'COLUMN'
        ? ((sp as StudioColumnRowSpec).columnSpec as Record<string, unknown> | undefined)
        : undefined;
    const prevSideCount =
      typeof prevCol?.sideCount === 'number' && prevCol.sideCount >= 3 ? prevCol.sideCount : 8;
    const nextSpec: StudioColumnRowSpec = {
      columnSpec: {
        kind: 'REGULAR',
        sideCount: prevSideCount,
        diameterMm: roundMm(Math.max(120, primaryMm)),
        diameterType: 'INSCRIBED',
        heightMm: roundMm(Math.max(200, heightMm)),
        thicknessMm,
        generateBulkheads: true,
      },
    };
    return {
      ...baseMeta,
      kind: 'COLUMN',
      spec: nextSpec as unknown as Record<string, unknown>,
    };
  }

  // CURVE_ARCH
  const radiusMm = roundMm(Math.max(180, primaryMm));
  const arcLen = roundMm(radiusMm * Math.PI);
  const nextCurveSpec: StudioCurveArchRowSpec = {
    curveArchSpec: {
      kind: 'CONCAVE_ARCH',
      heightMm: roundMm(Math.max(150, heightMm)),
      seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
      arc: {
        geometryMode: 'RADIUS_ANGLE',
        finishedRadiusMm: radiusMm,
        sweepDeg: 180,
        curveStartMm: 0,
        curveEndMm: arcLen,
        totalPanelLengthMm: arcLen,
        curvatureDirection: 'CONCAVE',
        skin: { method: '5+3' },
      },
    },
  };
  return {
    ...baseMeta,
    kind: 'CURVE_ARCH',
    spec: nextCurveSpec as unknown as Record<string, unknown>,
  };
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Normalizes Persian/Arabic-Indic numerals and common math/decimal separators to ASCII.
 */
export function faToEn(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    const pIdx = PERSIAN_DIGITS.indexOf(ch);
    if (pIdx >= 0) {
      out += String(pIdx);
      continue;
    }
    const aIdx = ARABIC_DIGITS.indexOf(ch);
    if (aIdx >= 0) {
      out += String(aIdx);
      continue;
    }
    if (ch === '٫' || ch === '،') {
      out += '.';
      continue;
    }
    if (ch === '×' || ch === '＊') {
      out += '*';
      continue;
    }
    out += ch;
  }
  return out;
}

export function roundMm(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function formatMmForUnit(mm: number | undefined | null, unit: StudioDisplayUnit): string {
  if (typeof mm !== 'number' || !Number.isFinite(mm)) return '';
  const scaled = unit === 'cm' ? mm / 10 : mm;
  const rounded = Math.round((scaled + Number.EPSILON) * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function parseInputToMm(raw: string, unit: StudioDisplayUnit): number | null {
  const normalized = faToEn(String(raw ?? '').trim());
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return unit === 'cm' ? roundMm(parsed * 10) : roundMm(parsed);
}

export type ShorthandHingeSide = 'left' | 'right' | 'top' | 'none';

export interface ParsedShorthandResult {
  ok: true;
  row: StudioRow;
  summaryFa: string;
  parsed: {
    widthMm: number;
    heightMm: number;
    quantity: number;
    hingeSide?: ShorthandHingeSide;
    edgeBandsMm?: EdgeBands;
    label?: string;
  };
}

export interface ParsedShorthandError {
  ok: false;
  errorFa: string;
}

function parseHingeToken(token: string): ShorthandHingeSide | null {
  const lower = token.toLowerCase();
  if (lower === 'چ' || lower === 'چپ' || lower === 'l' || lower === 'left') return 'left';
  if (lower === 'ر' || lower === 'راست' || lower === 'r' || lower === 'right') return 'right';
  if (lower === 'ب' || lower === 'بالا' || lower === 't' || lower === 'top') return 'top';
  if (lower === 'پ' || lower === 'پایین' || lower === 'پائین' || lower === 'b' || lower === 'bottom') {
    return 'none';
  }
  return null;
}

function parseEdgeToken(token: string): EdgeBands | null {
  const lower = token.toLowerCase();
  if (lower === 'نوار4' || lower === '4لبه' || lower === 'e4' || lower === 'نوار۴' || lower === '۴لبه') {
    return { L1: 1, L2: 1, W1: 1, W2: 1 };
  }
  if (lower === 'نوار2' || lower === '2لبه' || lower === 'e2' || lower === 'نوار۲' || lower === '۲لبه') {
    return { L1: 1, L2: 1, W1: 0, W2: 0 };
  }
  if (lower === 'نوار0' || lower === 'e0' || lower === 'بدون_نوار') {
    return { L1: 0, L2: 0, W1: 0, W2: 0 };
  }
  const m = lower.match(/^(?:نوار|e)[:=]?(\d+(?:\.\d+)?)$/);
  if (m) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val >= 0 && val <= 10) {
      return { L1: val, L2: val, W1: val, W2: val };
    }
  }
  const sideM = lower.match(/^(?:نوار|e)[:=]([tblrچربپ,]+)$/);
  if (sideM) {
    const sides = sideM[1]!;
    return {
      W1: sides.includes('t') || sides.includes('ب') ? 1 : 0,
      W2: sides.includes('b') || sides.includes('پ') ? 1 : 0,
      L1: sides.includes('l') || sides.includes('چ') ? 1 : 0,
      L2: sides.includes('r') || sides.includes('ر') ? 1 : 0,
    };
  }
  return null;
}

function parseTypeKeywordToken(tok: string): {
  partType: QuickEntryPartType;
  sideCount?: number;
} | null {
  const lower = tok.toLowerCase();
  const sideMatch = lower.match(/^(\d+)(?:ضلع|ضلعی|وجه|وجهی|s)$/);
  if (sideMatch) {
    const n = Number(sideMatch[1]);
    if (Number.isInteger(n) && n >= 3 && n <= 12) {
      return { partType: 'COLUMN', sideCount: n };
    }
  }
  if (lower === 'ستون' || lower === 'column' || lower === 'col') {
    return { partType: 'COLUMN' };
  }
  if (
    lower === 'قوس' ||
    lower === 'هلال' ||
    lower === 'کرو' ||
    lower === 'طاق' ||
    lower === 'هود' ||
    lower === 'curve' ||
    lower === 'arch'
  ) {
    return { partType: 'CURVE_ARCH' };
  }
  if (lower === 'کشو' || lower === 'جلوکشو' || lower === 'drawer') {
    return { partType: 'DRAWER' };
  }
  if (
    lower === 'نما' ||
    lower === 'کاور' ||
    lower === 'پنل' ||
    lower === 'پانل' ||
    lower === 'facade' ||
    lower === 'panel'
  ) {
    return { partType: 'FACADE' };
  }
  if (lower === 'درب' || lower === 'door') {
    return { partType: 'DOOR' };
  }
  return null;
}

export function createRowId(prefix = 'row'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

/**
 * Parses compact shorthand like:
 * - "400*716*2"
 * - "40 72 2 چ" (respects active displayUnit: mm or cm)
 * - "۴۰۰*۷۱۶*۲ راست نوار۴ کمد دیواری"
 */
export function parseShorthandRowInput(
  rawInput: string,
  displayUnit: StudioDisplayUnit,
  opts: {
    studioRowId?: string;
    rowOrder?: number;
    defaultThicknessMm?: number;
    defaultPartName?: string;
    partType?: QuickEntryPartType;
  } = {},
): ParsedShorthandResult | ParsedShorthandError {
  const normalized = faToEn(String(rawInput ?? '').trim());
  if (!normalized) {
    return { ok: false, errorFa: 'عبارت ورودی خالی است. نمونه: ۴۰۰*۷۱۶*۲ چ' };
  }

  // Split around spaces, tabs, commas, slashes, x, * while preserving compound edge/hinge tokens
  const spaced = normalized.replace(/[*×xX\/]+/g, ' ').replace(/\s+/g, ' ').trim();
  const tokens = spaced.split(' ').filter(Boolean);

  const numericValues: number[] = [];
  let hingeSide: ShorthandHingeSide | undefined;
  let edgeBandsMm: EdgeBands | undefined;
  let detectedType: QuickEntryPartType | undefined;
  let parsedSideCount: number | undefined;
  const labelTokens: string[] = [];

  for (const tok of tokens) {
    if (/^\d+(?:\.\d+)?$/.test(tok) && numericValues.length < 3) {
      numericValues.push(Number(tok));
      continue;
    }
    const maybeType = parseTypeKeywordToken(tok);
    if (maybeType) {
      if (!detectedType) detectedType = maybeType.partType;
      if (maybeType.sideCount !== undefined) parsedSideCount = maybeType.sideCount;
      continue;
    }
    const maybeHinge = parseHingeToken(tok);
    if (maybeHinge && !hingeSide) {
      hingeSide = maybeHinge;
      continue;
    }
    const maybeEdge = parseEdgeToken(tok);
    if (maybeEdge && !edgeBandsMm) {
      edgeBandsMm = maybeEdge;
      continue;
    }
    labelTokens.push(tok);
  }

  if (numericValues.length < 2) {
    return {
      ok: false,
      errorFa: 'حداقل عرض و ارتفاع لازم است (مثال: 400*716*2 یا 40 72 2 چ).',
    };
  }

  const rawW = numericValues[0]!;
  const rawH = numericValues[1]!;
  const rawQty = numericValues[2] ?? 1;

  const widthMm = displayUnit === 'cm' ? roundMm(rawW * 10) : roundMm(rawW);
  const heightMm = displayUnit === 'cm' ? roundMm(rawH * 10) : roundMm(rawH);
  const quantity = Math.max(1, Math.round(rawQty));

  if (!Number.isFinite(widthMm) || widthMm <= 0 || !Number.isFinite(heightMm) || heightMm <= 0) {
    return { ok: false, errorFa: 'ابعاد عرض و ارتفاع باید بزرگ‌تر از صفر باشند.' };
  }

  const effectiveType: QuickEntryPartType = detectedType ?? opts.partType ?? 'DOOR';
  const thicknessMm =
    typeof opts.defaultThicknessMm === 'number' && opts.defaultThicknessMm > 0
      ? opts.defaultThicknessMm
      : 18;
  const label = labelTokens.length > 0 ? labelTokens.join(' ') : undefined;
  const studioRowId = opts.studioRowId ?? createRowId(effectiveType === 'COLUMN' ? 'col' : effectiveType === 'CURVE_ARCH' ? 'curve' : 'row');

  let row: StudioRow;
  if (effectiveType === 'COLUMN') {
    const sideCount = parsedSideCount ?? 8;
    const colSpec: StudioColumnRowSpec = {
      columnSpec: {
        kind: 'REGULAR',
        sideCount,
        diameterMm: widthMm,
        diameterType: 'INSCRIBED',
        heightMm,
        thicknessMm,
        generateBulkheads: true,
      },
    };
    row = {
      studioRowId,
      ...(typeof opts.rowOrder === 'number' ? { rowOrder: opts.rowOrder } : {}),
      label: label ?? `ستون ${sideCount}ضلعی`,
      quantity,
      kind: 'COLUMN',
      spec: colSpec as unknown as Record<string, unknown>,
    };
  } else if (effectiveType === 'CURVE_ARCH') {
    const radiusMm = roundMm(Math.max(150, widthMm));
    const arcLen = roundMm(radiusMm * Math.PI);
    const curveSpec: StudioCurveArchRowSpec = {
      curveArchSpec: {
        kind: 'CONCAVE_ARCH',
        heightMm,
        seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
        arc: {
          geometryMode: 'RADIUS_ANGLE',
          finishedRadiusMm: radiusMm,
          sweepDeg: 180,
          curveStartMm: 0,
          curveEndMm: arcLen,
          totalPanelLengthMm: arcLen,
          curvatureDirection: 'CONCAVE',
          skin: { method: '5+3' },
        },
      },
    };
    row = {
      studioRowId,
      ...(typeof opts.rowOrder === 'number' ? { rowOrder: opts.rowOrder } : {}),
      label: label ?? 'قوس / هلال',
      quantity,
      kind: 'CURVE_ARCH',
      spec: curveSpec as unknown as Record<string, unknown>,
    };
  } else {
    const defaultCategoryName =
      effectiveType === 'DRAWER' ? 'کشو' : effectiveType === 'FACADE' ? 'نما' : 'درب';
    const spec: StudioFlatPanelSpec = {
      productCategory: effectiveType as StudioFlatPanelSpec['productCategory'],
      partName: label ?? opts.defaultPartName ?? defaultCategoryName,
      widthMm,
      heightMm,
      ...(typeof opts.defaultThicknessMm === 'number' && opts.defaultThicknessMm > 0
        ? { thicknessMm: opts.defaultThicknessMm }
        : {}),
      ...(hingeSide ? { hingeSide } : {}),
      ...(edgeBandsMm
        ? { edgeBandsMm: { state: 'VALUE', value: edgeBandsMm } satisfies OptionValue<EdgeBands> }
        : {}),
    };

    const rowOptions: Record<string, OptionValue<unknown>> = {};
    if (hingeSide) {
      rowOptions['hardware.hingeSide'] = { state: 'VALUE', value: hingeSide };
    }
    if (edgeBandsMm) {
      rowOptions['edge.bandsMm'] = { state: 'VALUE', value: edgeBandsMm };
    }
    if (effectiveType === 'DRAWER') {
      rowOptions['hardware.hingeSide'] = { state: 'VALUE', value: 'none' };
    }

    row = {
      studioRowId,
      ...(typeof opts.rowOrder === 'number' ? { rowOrder: opts.rowOrder } : {}),
      ...(label ? { label } : effectiveType !== 'DOOR' ? { label: defaultCategoryName } : {}),
      quantity,
      kind: 'FLAT_PANEL',
      spec: spec as unknown as Record<string, unknown>,
      ...(Object.keys(rowOptions).length > 0 ? { options: rowOptions } : {}),
    };
  }

  const hingeLabel =
    hingeSide === 'left'
      ? 'لولا چپ'
      : hingeSide === 'right'
        ? 'لولا راست'
        : hingeSide === 'top'
          ? 'لولا بالا'
          : '';
  const summaryParts = [
    `${formatMmForUnit(widthMm, displayUnit)} × ${formatMmForUnit(heightMm, displayUnit)} ${displayUnit === 'cm' ? 'سانتی‌متر' : 'میلی‌متر'}`,
    `${quantity} عدد`,
    hingeLabel,
    label ?? '',
  ].filter(Boolean);

  return {
    ok: true,
    row,
    summaryFa: summaryParts.join(' · '),
    parsed: {
      widthMm,
      heightMm,
      quantity,
      ...(hingeSide ? { hingeSide } : {}),
      ...(edgeBandsMm ? { edgeBandsMm } : {}),
      ...(label ? { label } : {}),
    },
  };
}
