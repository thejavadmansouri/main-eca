import {
  type EdgeBands,
  type FaceCanvas,
  initialWorkshopStandards,
  KARDO_BUILT_IN_SAMPLES,
  resolveCabinetCalcSettings,
  type StudioDraft,
  studioDraftSchema,
  type StudioFlatPanelSpec,
  type StudioRow,
  studioRowSchema,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import type { CreateDoorDraftInput, DoorItemInput, UpdateDoorDraftInput } from './tool-schemas.js';

export interface DesignCatalogEntry {
  code: string;
  nameFa: string;
  family?: string;
  style?: string;
  spec?: Record<string, unknown> | null;
  params?: Record<string, unknown> | null;
  defaults?: Record<string, unknown> | null;
}

export interface MaterialCatalogEntry {
  id?: string;
  code: string;
  nameFa: string;
  nominalThicknessMm?: number;
  colorCode?: string | null;
  grainDirection?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';
}

export interface StudioCatalogContext {
  designs?: readonly DesignCatalogEntry[];
  materials?: readonly MaterialCatalogEntry[];
  workshopStandards?: WorkshopStandards;
}

export const BUILTIN_RAL_COLORS: ReadonlyArray<{ code: string; nameFa: string; hex: string }> = [
  { code: 'RAL 9001', nameFa: 'سفید کرم (شیری)', hex: '#EFECE2' },
  { code: 'RAL 9003', nameFa: 'سفید سیگنال', hex: '#F4F4F4' },
  { code: 'RAL 9010', nameFa: 'سفید خالص', hex: '#F7F5EE' },
  { code: 'RAL 9016', nameFa: 'سفید ترافیکی', hex: '#F6F7F7' },
  { code: 'RAL 7035', nameFa: 'طوسی روشن', hex: '#CBD0CC' },
  { code: 'RAL 7016', nameFa: 'طوسی آنتراسیت', hex: '#383E42' },
  { code: 'RAL 7047', nameFa: 'طوسی تله‌گرا ۴', hex: '#D0D0D0' },
  { code: 'RAL 9005', nameFa: 'مشکی مات', hex: '#141517' },
  { code: 'RAL 1013', nameFa: 'صدفی / کرم روشن', hex: '#E3D9C6' },
  { code: 'RAL 1015', nameFa: 'عاجی روشن', hex: '#E6D6B8' },
  { code: 'RAL 6021', nameFa: 'سبز مریم‌گلی (سج)', hex: '#8A9977' },
  { code: 'RAL 5004', nameFa: 'سرمه‌ای تیره', hex: '#1E2530' },
];

export const BUILTIN_DOOR_DESIGNS: ReadonlyArray<{
  code: string;
  aliases: string[];
  nameFa: string;
  family: string;
  description: string;
}> = [
  {
    code: 'plain',
    aliases: ['plain', 'flat', 'ساده', 'تخت', 'مدرن'],
    nameFa: 'درب ساده تخت',
    family: 'MODERN',
    description: 'درب تخت مدرن بدون ابزار قاب',
  },
  {
    code: 'shaker',
    aliases: ['shaker', 'شیکر', 'نئوکلاسیک', 'قابدار', 'قاب‌دار', 'قاب'],
    nameFa: 'درب قاب‌دار شیکر',
    family: 'NEOCLASSIC',
    description: 'قاب یک‌تکه کلاسیک/نئوکلاسیک با حاشیه ۶۵ میلی‌متر',
  },
  {
    code: 'double_frame',
    aliases: ['double_frame', 'double-frame', 'دوقاب', 'دو قاب', 'کلاسیک'],
    nameFa: 'درب دوقاب متقارن',
    family: 'CLASSIC',
    description: 'درب دوقاب عمودی با جداکننده ۶۰ میلی‌متر',
  },
  {
    code: 'fluted',
    aliases: ['fluted', 'شیاردار', 'فلوت', 'شیار'],
    nameFa: 'نما / درب شیاردار (فلوت)',
    family: 'MODERN',
    description: 'شیارهای عمودی منظم با حاشیه بالا و پایین',
  },
];

const DEFAULT_EDGE_BANDS: EdgeBands = { L1: 2, L2: 2, W1: 2, W2: 2 };

function normalizeEdgeBands(
  input?: { L1?: number; L2?: number; W1?: number; W2?: number },
): EdgeBands {
  if (!input) return { ...DEFAULT_EDGE_BANDS };
  return {
    L1: input.L1 ?? 2,
    L2: input.L2 ?? 2,
    W1: input.W1 ?? 2,
    W2: input.W2 ?? 2,
  };
}

function clampDesignMargin(baseMm: number, widthMm?: number, heightMm?: number): number {
  const minDim =
    typeof widthMm === 'number' && typeof heightMm === 'number'
      ? Math.min(widthMm, heightMm)
      : undefined;
  if (minDim === undefined || !Number.isFinite(minDim) || minDim <= 0) {
    return baseMm;
  }
  const maxAllowed = Math.max(20, Math.floor(minDim * 0.2));
  return Math.min(baseMm, maxAllowed);
}

export function buildFaceCanvasForDesign(
  designCode: string | undefined,
  catalog?: StudioCatalogContext,
  dims?: {
    widthMm?: number;
    heightMm?: number;
    thicknessMm?: number;
    hasHingeCup?: boolean;
  },
): {
  resolvedCode: string;
  designNameFa: string;
  canvas?: FaceCanvas;
  extraSpec?: Partial<StudioFlatPanelSpec>;
} {
  const raw = (designCode ?? 'plain').trim();
  const lower = raw.toLowerCase();
  const calc = catalog?.workshopStandards?.cabinetCalc
    ? resolveCabinetCalcSettings(catalog.workshopStandards)
    : null;
  const cupDepth = calc?.drawersAndHardware.hingeCupDepthMm ?? 12.5;
  const minWeb = calc?.drawersAndHardware.minRemainingWebMm ?? 2;
  const safeGrooveDepthMm = dims?.hasHingeCup
    ? Math.min(6, Math.max(1.5, Math.floor(((dims.thicknessMm ?? 18) - cupDepth - minWeb) * 10) / 10))
    : 6;
  const frameBaseMm = calc?.doors.frameRailWidthMm ?? 65;

  // 1. Check built-in KS01..KS20 samples first
  const ksMatch = KARDO_BUILT_IN_SAMPLES.find(
    (s) => s.code.toLowerCase() === lower || s.nameFa.includes(raw),
  );
  if (ksMatch) {
    const sampleRow = ksMatch.buildRow('sample-probe');
    if (sampleRow.kind === 'FLAT_PANEL') {
      const sp = sampleRow.spec as unknown as StudioFlatPanelSpec;
      const clampZones = (zones: FaceCanvas['zones']): FaceCanvas['zones'] =>
        zones.map((z) => ({
          ...z,
          ...(z.depthMm !== undefined && z.depthMm > safeGrooveDepthMm
            ? { depthMm: safeGrooveDepthMm }
            : {}),
          ...(z.zones ? { zones: clampZones(z.zones) } : {}),
        }));
      return {
        resolvedCode: ksMatch.code,
        designNameFa: ksMatch.nameFa,
        canvas: sp.canvas
          ? { ...sp.canvas, zones: clampZones(sp.canvas.zones) }
          : undefined,
        extraSpec: {
          ...(sp.surface ? { surface: sp.surface } : {}),
          ...(sp.requiresCnc !== undefined ? { requiresCnc: sp.requiresCnc } : {}),
        },
      };
    }
  }

  // 2. Check DB design-library catalog
  const dbDesign = catalog?.designs?.find(
    (d) =>
      d.code.toLowerCase() === lower ||
      d.code.toLowerCase() === `dn ${lower}` ||
      d.nameFa.toLowerCase() === lower ||
      d.nameFa.includes(raw),
  );
  if (dbDesign) {
    const dbSpec = (dbDesign.spec ?? {}) as Record<string, unknown>;
    const dbParams = (dbDesign.params ?? {}) as Record<string, unknown>;
    const margin = clampDesignMargin(
      typeof dbParams.frameWidthMm === 'number' && dbParams.frameWidthMm > 0
        ? dbParams.frameWidthMm
        : 65,
      dims?.widthMm,
      dims?.heightMm,
    );
    const isClassicOrShaker =
      String(dbDesign.family ?? '').toUpperCase().includes('CLASSIC') ||
      String(dbDesign.style ?? '').toUpperCase().includes('SHAKER') ||
      String(dbDesign.style ?? '').toUpperCase().includes('FRAME');
    const canvas: FaceCanvas = {
      faceId: 'face-main',
      margins: isClassicOrShaker
        ? { top: margin, bottom: margin, left: margin, right: margin }
        : { top: 20, bottom: 20, left: 20, right: 20 },
      offsetX: 0,
      offsetY: 0,
      mirror: 'NONE',
      symmetric: true,
      split: 'VERTICAL',
      dividerMm: 0,
      zones: [
        {
          id: 'z-main',
          size: { unit: 'FLEX', weight: 1 },
          profile: isClassicOrShaker ? 'SHAKER' : 'FLAT',
          ...(isClassicOrShaker ? { depthMm: safeGrooveDepthMm } : {}),
        },
      ],
    };
    return {
      resolvedCode: dbDesign.code,
      designNameFa: dbDesign.nameFa,
      canvas,
      extraSpec: {
        requiresCnc: isClassicOrShaker || Boolean(dbSpec.requiresCnc),
      },
    };
  }

  // 3. Built-in aliases & PlusChoob CNC numeric codes (e.g., 2035 / DN 2035)
  const isPlusChoobNumericShaker = /^(?:dn|df|ds|dm|md|sp)?\s*20\d{2}$/i.test(raw);
  if (BUILTIN_DOOR_DESIGNS[1]!.aliases.some((a) => lower.includes(a)) || isPlusChoobNumericShaker) {
    const m = clampDesignMargin(frameBaseMm, dims?.widthMm, dims?.heightMm);
    const normalizedCode = /^\d{4}$/.test(raw) ? `DN ${raw}` : (isPlusChoobNumericShaker ? raw.toUpperCase() : 'shaker');
    return {
      resolvedCode: normalizedCode,
      designNameFa: isPlusChoobNumericShaker ? `درب شیکر CNC کد ${normalizedCode}` : 'درب قاب‌دار شیکر',
      canvas: {
        faceId: 'face-main',
        margins: { top: m, bottom: m, left: m, right: m },
        offsetX: 0,
        offsetY: 0,
        mirror: 'NONE',
        symmetric: true,
        split: 'VERTICAL',
        dividerMm: 0,
        zones: [{ id: 'z-shaker', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: safeGrooveDepthMm }],
      },
      extraSpec: { requiresCnc: true },
    };
  }

  if (BUILTIN_DOOR_DESIGNS[2]!.aliases.some((a) => lower.includes(a))) {
    const m = clampDesignMargin(frameBaseMm, dims?.widthMm, dims?.heightMm);
    const div = clampDesignMargin(60, dims?.widthMm, dims?.heightMm);
    return {
      resolvedCode: 'double_frame',
      designNameFa: 'درب دوقاب متقارن',
      canvas: {
        faceId: 'face-main',
        margins: { top: m, bottom: m, left: m, right: m },
        offsetX: 0,
        offsetY: 0,
        mirror: 'Y',
        symmetric: true,
        split: 'VERTICAL',
        dividerMm: div,
        zones: [
          { id: 'z-top', size: { unit: 'FLEX', weight: 1 }, profile: 'DOUBLE_FRAME', depthMm: safeGrooveDepthMm },
          { id: 'z-bottom', size: { unit: 'FLEX', weight: 1 }, profile: 'DOUBLE_FRAME', depthMm: safeGrooveDepthMm },
        ],
      },
      extraSpec: { requiresCnc: true },
    };
  }

  if (BUILTIN_DOOR_DESIGNS[3]!.aliases.some((a) => lower.includes(a))) {
    const mV = clampDesignMargin(40, dims?.widthMm, dims?.heightMm);
    return {
      resolvedCode: 'fluted',
      designNameFa: 'نما / درب شیاردار (فلوت)',
      canvas: {
        faceId: 'face-main',
        margins: { top: mV, bottom: mV, left: 20, right: 20 },
        offsetX: 0,
        offsetY: 0,
        mirror: 'NONE',
        symmetric: true,
        split: 'VERTICAL',
        dividerMm: 0,
        zones: [{ id: 'z-fluted', size: { unit: 'FLEX', weight: 1 }, profile: 'FLUTED', depthMm: 5 }],
      },
      extraSpec: { requiresCnc: true },
    };
  }

  // Default: plain flat panel
  return {
    resolvedCode: raw || 'plain',
    designNameFa: 'درب ساده تخت',
    canvas: {
      faceId: 'face-main',
      margins: { top: 20, bottom: 20, left: 20, right: 20 },
      offsetX: 0,
      offsetY: 0,
      mirror: 'NONE',
      symmetric: true,
      split: 'VERTICAL',
      dividerMm: 0,
      zones: [{ id: 'z-plain', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
    },
    extraSpec: { requiresCnc: false },
  };
}

export function resolveMaterial(
  materialId: string | undefined,
  materialType: string | undefined,
  thicknessMm: number,
  catalog?: StudioCatalogContext,
): { materialId: string; materialType: string; grainDirection: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE' } {
  const query = (materialId ?? '').trim().toLowerCase();
  if (query && catalog?.materials?.length) {
    const found = catalog.materials.find(
      (m) =>
        m.code.toLowerCase() === query ||
        m.id?.toLowerCase() === query ||
        m.nameFa.toLowerCase().includes(query),
    );
    if (found) {
      return {
        materialId: found.code,
        materialType: materialType?.trim() || found.nameFa,
        grainDirection: found.grainDirection ?? 'NONE',
      };
    }
  }
  const fallbackId = materialId?.trim() || (thicknessMm === 16 ? 'raw_mdf_16' : 'mdf_raw_18');
  const fallbackName =
    materialType?.trim() ||
    (thicknessMm === 16 ? 'ام‌دی‌اف خام ۱۶ میل' : `ام‌دی‌اف خام ${thicknessMm} میل`);
  return {
    materialId: fallbackId,
    materialType: fallbackName,
    grainDirection: 'NONE',
  };
}

type CoatingCode = 'POLYURETHANE' | 'MEMBRANE' | 'VENEER' | 'HIGHGLOSS' | 'RAW';

function normalizeCoatingCode(finish?: string): CoatingCode | undefined {
  const raw = finish?.trim();
  if (!raw) return undefined;
  const upper = raw.toUpperCase();
  if (upper.includes('POLY') || upper.includes('پلی') || upper.includes('MATTE') || upper.includes('مات')) {
    return 'POLYURETHANE';
  }
  if (upper.includes('MEMBRANE') || upper.includes('VACUUM') || upper.includes('وکیوم') || upper.includes('ممبران')) {
    return 'MEMBRANE';
  }
  if (upper.includes('VENEER') || upper.includes('روکش') || upper.includes('چوب')) {
    return 'VENEER';
  }
  if (upper.includes('HIGHGLOSS') || upper.includes('HIGH_GLOSS') || upper.includes('هایگلاس') || upper.includes('های گلاس')) {
    return 'HIGHGLOSS';
  }
  if (upper.includes('RAW') || upper.includes('خام') || upper.includes('MELAMINE') || upper.includes('ملامینه')) {
    return 'RAW';
  }
  return undefined;
}

export function composeFinishString(finish?: string, colorRal?: string): string | undefined {
  const coating = normalizeCoatingCode(finish);
  if (coating) return coating;
  const f = finish?.trim();
  const c = colorRal?.trim();
  return f || c || undefined;
}

function makeRowId(index: number): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `agent-row-${index + 1}-${rand}`;
}

export function buildDoorRows(
  items: readonly DoorItemInput[],
  defaults: {
    designCode?: string;
    materialId?: string;
    materialType?: string;
    thicknessMm?: number;
    finish?: string;
    colorRal?: string;
    edgeBandsMm?: { L1?: number; L2?: number; W1?: number; W2?: number };
    grainDirection?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';
  },
  catalog?: StudioCatalogContext,
  startOrder = 0,
): StudioRow[] {
  return items.map((item, idx) => {
    const thicknessMm = item.thicknessMm ?? defaults.thicknessMm ?? 18;
    const mat = resolveMaterial(
      item.materialId ?? defaults.materialId,
      defaults.materialType,
      thicknessMm,
      catalog,
    );
    const design = buildFaceCanvasForDesign(item.designCode ?? defaults.designCode, catalog, {
      widthMm: item.widthMm,
      heightMm: item.heightMm,
      thicknessMm,
      hasHingeCup: Boolean(item.hasHingeCup),
    });
    const finishRaw = item.finish ?? defaults.finish;
    const coating = normalizeCoatingCode(finishRaw);
    const colorRal = (item.colorRal ?? defaults.colorRal)?.trim();
    const finish = coating ?? composeFinishString(finishRaw, colorRal);
    const edgeBands = normalizeEdgeBands(item.edgeBandsMm ?? defaults.edgeBandsMm);
    const category = item.category ?? 'DOOR';
    const catFa =
      category === 'DRAWER'
        ? 'نمای کشو'
        : category === 'PANEL'
          ? 'پنل نما'
          : 'درب';
    const partName =
      item.label?.trim() ||
      `${catFa} ${Math.round(item.widthMm)}×${Math.round(item.heightMm)} (${design.designNameFa})`;

    const spec: StudioFlatPanelSpec = {
      productCategory: category,
      partName,
      widthMm: item.widthMm,
      heightMm: item.heightMm,
      thicknessMm,
      materialId: mat.materialId,
      materialType: mat.materialType,
      ...(finish ? { finish } : {}),
      grainDirection: item.grainDirection ?? defaults.grainDirection ?? mat.grainDirection,
      edgeBandsMm: { state: 'VALUE', value: edgeBands },
      ...(design.canvas ? { canvas: design.canvas } : {}),
      ...(design.extraSpec ?? {}),
      ...(item.hingeSide ? { hingeSide: item.hingeSide } : {}),
      ...(item.hingeCount !== undefined ? { hingeCount: item.hingeCount } : {}),
      ...(item.hasHingeCup !== undefined ? { hasHingeCup: item.hasHingeCup } : {}),
      doorControlSpecs: {
        designCode: design.resolvedCode,
        designNameFa: design.designNameFa,
        ...(colorRal ? { colorRal } : {}),
        ...(finishRaw?.trim() ? { finishType: finishRaw.trim() } : {}),
      },
    };

    return studioRowSchema.parse({
      studioRowId: makeRowId(startOrder + idx),
      rowOrder: startOrder + idx,
      label: partName,
      quantity: item.quantity ?? 1,
      kind: 'FLAT_PANEL',
      ...(coating ? { options: { 'finish.coating': { state: 'VALUE', value: coating } } } : {}),
      spec: spec as unknown as Record<string, unknown>,
    });
  });
}

export function buildStudioDraftFromSpec(
  input: CreateDoorDraftInput,
  catalog?: StudioCatalogContext,
  orderId = 'AGENT-DRAFT',
): StudioDraft {
  const calc = catalog?.workshopStandards?.cabinetCalc
    ? resolveCabinetCalcSettings(catalog.workshopStandards)
    : null;
  const thicknessMm = input.thicknessMm ?? calc?.units.boardThicknessMm ?? 18;
  const mat = resolveMaterial(input.materialId, input.materialType, thicknessMm, catalog);
  const edgeBands = normalizeEdgeBands(
    input.edgeBandsMm ??
      (calc
        ? {
            L1: calc.edgeAndCutting.doorEdgeBandMm,
            L2: calc.edgeAndCutting.doorEdgeBandMm,
            W1: calc.edgeAndCutting.doorEdgeBandMm,
            W2: calc.edgeAndCutting.doorEdgeBandMm,
          }
        : undefined),
  );
  const coating = normalizeCoatingCode(input.finish);

  const rows = buildDoorRows(
    input.items,
    {
      designCode: input.designCode,
      materialId: mat.materialId,
      materialType: mat.materialType,
      thicknessMm,
      finish: input.finish,
      colorRal: input.colorRal,
      edgeBandsMm: edgeBands,
      grainDirection: input.grainDirection,
    },
    catalog,
    0,
  );

  const draft: StudioDraft = {
    draftVersion: 2,
    orderId,
    projectTitle: input.projectTitle.trim(),
    ...(input.customerId
      ? {
          customerLink: {
            customerId: input.customerId,
            ...(input.customerName ? { customerName: input.customerName } : {}),
            ...(input.customerPhone ? { customerPhone: input.customerPhone } : {}),
          },
        }
      : {}),
    workshopStandards: catalog?.workshopStandards ?? initialWorkshopStandards(),
    projectDefaults: {
      materialId: mat.materialId,
      materialType: mat.materialType,
      thicknessMm,
      pressOversizePerSideMm: { state: 'VALUE', value: 10 },
      cncTrimOversizePerSideMm: { state: 'VALUE', value: 0 },
      edgeBandsMm: { state: 'VALUE', value: edgeBands },
      ...(coating
        ? {
            options: {
              'finish.coating': { state: 'VALUE', value: coating },
            },
          }
        : {}),
    },
    rows,
  };

  return studioDraftSchema.parse(draft);
}

export function applyDoorPatch(
  existingDraft: StudioDraft,
  patch: UpdateDoorDraftInput,
  catalog?: StudioCatalogContext,
): { nextDraft: StudioDraft; changeSummaryFa: string[] } {
  const changesSummary: string[] = [];
  let nextRows = [...existingDraft.rows];
  let nextDefaults = { ...existingDraft.projectDefaults };
  let nextTitle = existingDraft.projectTitle;
  let nextCustomerLink = existingDraft.customerLink;

  if (patch.projectTitle) {
    nextTitle = patch.projectTitle.trim();
    changesSummary.push(`عنوان پروژه به «${nextTitle}» تغییر یافت`);
  }

  if (patch.customerId) {
    nextCustomerLink = {
      customerId: patch.customerId,
      ...(patch.customerName ? { customerName: patch.customerName } : {}),
      ...(patch.customerPhone ? { customerPhone: patch.customerPhone } : {}),
    };
    changesSummary.push('مشتری به پروژه متصل شد');
  }

  if (patch.defaults) {
    const d = patch.defaults;
    const thickness = d.thicknessMm ?? nextDefaults.thicknessMm ?? 18;
    if (d.materialId || d.materialType || d.thicknessMm) {
      const mat = resolveMaterial(
        d.materialId ?? nextDefaults.materialId,
        d.materialType ?? nextDefaults.materialType,
        thickness,
        catalog,
      );
      nextDefaults.materialId = mat.materialId;
      nextDefaults.materialType = mat.materialType;
      nextDefaults.thicknessMm = thickness;
      changesSummary.push(`متریال پیش‌فرض به ${mat.materialType} (${thickness}mm) تغییر یافت`);
    }
    if (d.edgeBandsMm) {
      nextDefaults.edgeBandsMm = { state: 'VALUE', value: normalizeEdgeBands(d.edgeBandsMm) };
      changesSummary.push('نوار لبه پیش‌فرض به‌روزرسانی شد');
    }
    const coating = normalizeCoatingCode(d.finish);
    if (coating) {
      nextDefaults.options = {
        ...(nextDefaults.options ?? {}),
        'finish.coating': { state: 'VALUE', value: coating },
      };
      changesSummary.push(`پوشش پیش‌فرض به «${coating}» تغییر یافت`);
    } else if (d.colorRal?.trim()) {
      changesSummary.push(`رنگ پیش‌فرض به «${d.colorRal.trim()}» تغییر یافت`);
    }
  }

  if (patch.removeRowIds?.length) {
    const removeSet = new Set(patch.removeRowIds);
    const before = nextRows.length;
    nextRows = nextRows.filter((r) => !removeSet.has(r.studioRowId));
    const removedCount = before - nextRows.length;
    if (removedCount > 0) {
      changesSummary.push(`${removedCount} ردیف حذف شد`);
    }
  }

  if (patch.updateItems?.length) {
    let updatedTotal = 0;
    for (const op of patch.updateItems) {
      const sel = op.selector;
      const ch = op.changes;
      nextRows = nextRows.map((row) => {
        if (row.kind !== 'FLAT_PANEL') return row;
        const spec = row.spec as unknown as StudioFlatPanelSpec;
        const matches =
          sel.all === true ||
          (sel.rowIds?.includes(row.studioRowId) ?? false) ||
          (sel.category !== undefined && spec.productCategory === sel.category);
        if (!matches) return row;

        updatedTotal += 1;
        const nextSpec: StudioFlatPanelSpec = { ...spec };
        if (ch.category) nextSpec.productCategory = ch.category;
        if (ch.widthMm !== undefined) nextSpec.widthMm = ch.widthMm;
        if (ch.heightMm !== undefined) nextSpec.heightMm = ch.heightMm;
        if (ch.thicknessMm !== undefined) nextSpec.thicknessMm = ch.thicknessMm;
        if (ch.grainDirection !== undefined) nextSpec.grainDirection = ch.grainDirection;
        if (ch.hingeSide !== undefined) nextSpec.hingeSide = ch.hingeSide;
        if (ch.hingeCount !== undefined) nextSpec.hingeCount = ch.hingeCount;
        if (ch.hasHingeCup !== undefined) nextSpec.hasHingeCup = ch.hasHingeCup;
        if (ch.edgeBandsMm) {
          nextSpec.edgeBandsMm = { state: 'VALUE', value: normalizeEdgeBands(ch.edgeBandsMm) };
        }
        if (ch.materialId || ch.materialType) {
          const mat = resolveMaterial(
            ch.materialId ?? nextSpec.materialId,
            ch.materialType,
            nextSpec.thicknessMm ?? 18,
            catalog,
          );
          nextSpec.materialId = mat.materialId;
          nextSpec.materialType = mat.materialType;
        }
        if (ch.designCode) {
          const d = buildFaceCanvasForDesign(ch.designCode, catalog, {
            widthMm: nextSpec.widthMm,
            heightMm: nextSpec.heightMm,
          });
          if (d.canvas) nextSpec.canvas = d.canvas;
          if (d.extraSpec) Object.assign(nextSpec, d.extraSpec);
          nextSpec.doorControlSpecs = {
            ...(nextSpec.doorControlSpecs ?? {}),
            designCode: d.resolvedCode,
            designNameFa: d.designNameFa,
          };
        }
        let updatedRowOptions = row.options;
        if (ch.finish || ch.colorRal) {
          const prevSpecs = (nextSpec.doorControlSpecs ?? {}) as Record<string, unknown>;
          const nextFinishType = ch.finish ?? (prevSpecs.finishType as string | undefined);
          const nextColorRal = ch.colorRal ?? (prevSpecs.colorRal as string | undefined);
          const nextCoating = normalizeCoatingCode(nextFinishType);
          const composed = nextCoating ?? composeFinishString(nextFinishType, nextColorRal);
          if (composed) nextSpec.finish = composed;
          if (nextCoating) {
            updatedRowOptions = {
              ...(row.options ?? {}),
              'finish.coating': { state: 'VALUE', value: nextCoating },
            };
          }
          nextSpec.doorControlSpecs = {
            ...prevSpecs,
            ...(nextFinishType ? { finishType: nextFinishType } : {}),
            ...(nextColorRal ? { colorRal: nextColorRal } : {}),
          };
        }
        if (ch.label) {
          nextSpec.partName = ch.label;
        }

        return studioRowSchema.parse({
          ...row,
          ...(ch.label ? { label: ch.label } : {}),
          ...(ch.quantity !== undefined ? { quantity: ch.quantity } : {}),
          ...(updatedRowOptions ? { options: updatedRowOptions } : {}),
          spec: nextSpec as unknown as Record<string, unknown>,
        });
      });
    }
    if (updatedTotal > 0) {
      changesSummary.push(`${updatedTotal} ردیف ویرایش شد`);
    }
  }

  if (patch.addItems?.length) {
    const added = buildDoorRows(
      patch.addItems,
      {
        designCode: patch.defaults?.designCode,
        materialId: nextDefaults.materialId,
        materialType: nextDefaults.materialType,
        thicknessMm: nextDefaults.thicknessMm,
        finish: patch.defaults?.finish,
        colorRal: patch.defaults?.colorRal,
      },
      catalog,
      nextRows.length,
    );
    nextRows = [...nextRows, ...added];
    changesSummary.push(`${added.length} ردیف جدید اضافه شد`);
  }

  nextRows = nextRows.map((r, idx) =>
    studioRowSchema.parse({
      ...r,
      rowOrder: idx,
    }),
  );

  const nextDraft = studioDraftSchema.parse({
    ...existingDraft,
    ...(nextTitle ? { projectTitle: nextTitle } : {}),
    ...(nextCustomerLink ? { customerLink: nextCustomerLink } : {}),
    projectDefaults: nextDefaults,
    rows: nextRows,
  });

  return { nextDraft, changeSummaryFa: changesSummary };
}
