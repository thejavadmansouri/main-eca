import {
  type ColumnChainSpecInput,
  type ColumnSpec,
  type CurveArchSpec,
  initialWorkshopStandards,
  type RectFilletedSpec,
  resolveCurveGeometryFromMode,
  type StudioCompositeProjectSpecInput,
  type StudioFlatPanelSpec,
  type StudioRow,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { getPlusChoobDoorByCode } from '@/lib/plus-choob-catalog';
import {
  buildAppliedTemplateSnapshotForPlusChoob,
  buildFaceCanvasForPlusChoobModel,
} from './catalog-model-canvas';

export type StudioPresetCategory = 'curve_arch' | 'column' | 'flat_panel' | 'composite_project';

export type StudioPresetId =
  | 'hood_canopy_convex'
  | 'hood_arch_vertical'
  | 'hood_half_cylinder'
  | 'coffee_bar_concave'
  | 'island_double_curve'
  | 'corner_quarter_cylinder'
  | 'single_edge_kerf'
  | 'free_chord_sagitta'
  | 'col_regular_8'
  | 'col_regular_4'
  | 'col_rect_chamfered'
  | 'col_rect_filleted_r100'
  | 'col_rect_filleted_r400_semi'
  | 'col_rect_filleted_r20'
  | 'col_composite_strips'
  | 'col_customer_6stave'
  | 'col_l_2stave'
  | 'col_u_3stave'
  | 'col_box_4stave'
  | 'door_plain'
  | 'door_shaker'
  | 'door_double_frame'
  | 'drawer_front'
  | 'facade_cover'
  | 'coffee_bar_project_classic'
  | 'coffee_bar_project_curved';

export interface StudioPresetDefinition {
  id: StudioPresetId;
  category: StudioPresetCategory;
  titleFa: string;
  subtitleFa: string;
  dimensionsHintFa: string;
  rowKind: StudioRow['kind'];
}

export const STUDIO_PRESETS: readonly StudioPresetDefinition[] = [
  // ── Curve & Arch (هلال هود، کافی‌بار، جزیره و هر نوع کرو) ──
  {
    id: 'hood_canopy_convex',
    category: 'curve_arch',
    titleFa: 'هلال هود محدب (کاور جلو)',
    subtitleFa: 'تک‌لبه منحنی ۵+۳ با ورود دهانه و خیز',
    dimensionsHintFa: 'دهانه ۹۰۰ · خیز ۲۲۰ · ارتفاع ۹۰۰ mm',
    rowKind: 'CURVE_ARCH',
  },
  {
    id: 'hood_arch_vertical',
    category: 'curve_arch',
    titleFa: 'طاق / پیشانی هلالی هود',
    subtitleFa: 'قوس عمودی بالای اجاق / دهانه',
    dimensionsHintFa: 'دهانه ۹۰۰ · خیز ۱۸۰ · ارتفاع ۴۵۰ mm',
    rowKind: 'CURVE_ARCH',
  },
  {
    id: 'hood_half_cylinder',
    category: 'curve_arch',
    titleFa: 'باکس هود نیم‌استوانه',
    subtitleFa: 'هود استوانه‌ای ۱۸۰ درجه با پوسته ۵+۳',
    dimensionsHintFa: 'شعاع ۴۵۰ · ۱۸۰° · ارتفاع ۱۰۰۰ mm',
    rowKind: 'CURVE_ARCH',
  },
  {
    id: 'coffee_bar_concave',
    category: 'curve_arch',
    titleFa: 'هلال مقعر کافی‌بار',
    subtitleFa: 'نیم‌دایره مقعر استاندارد کارگاهی',
    dimensionsHintFa: 'شعاع ۳۰۰ · ۱۸۰° · ارتفاع ۹۰۰ mm',
    rowKind: 'CURVE_ARCH',
  },
  {
    id: 'island_double_curve',
    category: 'curve_arch',
    titleFa: 'جزیره / کانتر دولبه کرو',
    subtitleFa: 'پنل تخت با قوس دو سر (قرینه یا مستقل)',
    dimensionsHintFa: 'شعاع ۳۵۰ · ۹۰° · طول ۱۲۰۰ mm',
    rowKind: 'CURVE_ARCH',
  },
  {
    id: 'corner_quarter_cylinder',
    category: 'curve_arch',
    titleFa: 'کنج ربع‌استوانه ۹۰°',
    subtitleFa: 'درب یا ستون گرد ۹۰ درجه کنج کابینت',
    dimensionsHintFa: 'شعاع ۳۵۰ · ۹۰° · ارتفاع ۹۰۰ mm',
    rowKind: 'CURVE_ARCH',
  },
  {
    id: 'single_edge_kerf',
    category: 'curve_arch',
    titleFa: 'لبه کرو شیاردار (Kerf 16+3)',
    subtitleFa: 'ام‌دی‌اف ۱۶ میل شیارخورده + فیبر ۳ میل',
    dimensionsHintFa: 'شعاع ۳۰۰ · ۹۰° · ارتفاع ۷۲۰ mm',
    rowKind: 'CURVE_ARCH',
  },
  {
    id: 'free_chord_sagitta',
    category: 'curve_arch',
    titleFa: 'قوس آزاد (دهانه و خیز دقیق)',
    subtitleFa: 'محاسبه خودکار شعاع و زاویه از وتر و خیز',
    dimensionsHintFa: 'دهانه ۱۰۰۰ · خیز ۲۰۰ · ارتفاع ۹۰۰ mm',
    rowKind: 'CURVE_ARCH',
  },

  // ── Column (ستون لته‌ای، گوشه‌گرد/فیلت و چندضلعی) ──
  {
    id: 'col_customer_6stave',
    category: 'column',
    titleFa: 'ستون ۶ لته سفارشی کارفرما',
    subtitleFa: 'ساده + راه‌راه + ۲ قاب درب + راه‌راه + ساده (روکش یکپارچه، فارسی بعد از روکش)',
    dimensionsHintFa: '۱۰ + ۱۵ + ۲۰ + ۲۰ + ۱۵ + ۱۰ cm × ۲۴۰ cm',
    rowKind: 'COLUMN',
  },
  {
    id: 'col_l_2stave',
    category: 'column',
    titleFa: 'ستون L دولته فارسی‌بر',
    subtitleFa: 'دو لت عمودبرهم با اتصال فارسی ۴۵ درجه',
    dimensionsHintFa: '۳۰۰ + ۳۰۰ × ۲۴۰۰ mm',
    rowKind: 'COLUMN',
  },
  {
    id: 'col_u_3stave',
    category: 'column',
    titleFa: 'ستون U سه‌لته نامتقارن',
    subtitleFa: 'دو بغل ۴۰ سانت و پیشانی ۸۰ سانت با کنترل بیرون‌تا‌بیرون',
    dimensionsHintFa: '۴۰ + ۸۰ + ۴۰ cm × ۲۴۰ cm',
    rowKind: 'COLUMN',
  },
  {
    id: 'col_box_4stave',
    category: 'column',
    titleFa: 'ستون باکس ۴لته بسته',
    subtitleFa: 'باکس بسته چهارطرف فارسی با بک‌هد داخلی',
    dimensionsHintFa: '۳۰۰ × ۳۰۰ × ۲۴۰۰ mm',
    rowKind: 'COLUMN',
  },
  {
    id: 'col_rect_filleted_r100',
    category: 'column',
    titleFa: 'ستون مستطیلی فیلت‌دار R100',
    subtitleFa: 'دو گوشه جلویی گرد R100 با پوسته ۵+۳ و بک‌هد داخلی',
    dimensionsHintFa: '۸۰۰×۴۰۰ · R100 · ارتفاع ۲۴۰۰ mm',
    rowKind: 'COLUMN',
  },
  {
    id: 'col_rect_filleted_r400_semi',
    category: 'column',
    titleFa: 'ستون نیم‌دایره دقیق ۱۸۰° (R400)',
    subtitleFa: 'پوسته پیوسته بدون ضلع تخت زائد با کنترل درز روی ستونک',
    dimensionsHintFa: '۸۰۰×۴۰۰ · R400 (۱۸۰°) · ۲۴۰۰ mm',
    rowKind: 'COLUMN',
  },
  {
    id: 'col_rect_filleted_r20',
    category: 'column',
    titleFa: 'ستون فیلت تند R20 (آزمایش DFM)',
    subtitleFa: 'شعاع ۲۰mm نیازمند CNC یکپارچه یا لمینیت ضخیم (پوسته ۵+۳ مسدود)',
    dimensionsHintFa: '۸۰۰×۴۰۰ · R20 · ارتفاع ۲۴۰۰ mm',
    rowKind: 'COLUMN',
  },
  {
    id: 'col_regular_8',
    category: 'column',
    titleFa: 'ستون ۸ضلعی منظم',
    subtitleFa: 'مقطع هشت‌ضلعی دقیق با قیدهای داخلی',
    dimensionsHintFa: 'قطر ۶۰۰ · ارتفاع ۲۴۰۰ mm',
    rowKind: 'COLUMN',
  },
  {
    id: 'col_regular_4',
    category: 'column',
    titleFa: 'ستون ۴وجهی فارسی‌بر',
    subtitleFa: 'باکس ستون چهارضلعی با برش ۴۵ درجه',
    dimensionsHintFa: 'عرض ۳۰۰×۳۰۰ · ارتفاع ۲۴۰۰ mm',
    rowKind: 'COLUMN',
  },
  {
    id: 'col_rect_chamfered',
    category: 'column',
    titleFa: 'ستون مستطیلی گوشه‌پخ',
    subtitleFa: 'پخ مستقل در هر چهار گوشه ستون',
    dimensionsHintFa: '۳۲۰×۲۸۰ · پخ ۳۰ · ارتفاع ۲۴۰۰ mm',
    rowKind: 'COLUMN',
  },
  {
    id: 'col_composite_strips',
    category: 'column',
    titleFa: 'ستون مرکب (لیست برش نواری)',
    subtitleFa: 'ورود مستقیم لته‌ها با تفکیک نما و دیواره مخفی',
    dimensionsHintFa: '۳۰۰ + ۲×۲۰۰ + ۳۰۰ × ۲۴۰۰ mm',
    rowKind: 'COLUMN',
  },

  // ── Door & Facade (درب و نما) ──
  {
    id: 'door_plain',
    category: 'flat_panel',
    titleFa: 'درب ساده کابینت',
    subtitleFa: 'درب تخت استاندارد با جای لولا',
    dimensionsHintFa: '۴۵۰ × ۷۲۰ mm',
    rowKind: 'FLAT_PANEL',
  },
  {
    id: 'door_shaker',
    category: 'flat_panel',
    titleFa: 'درب نئوکلاسیک شیکر',
    subtitleFa: 'قاب پیرامونی ۶۰ میلی‌متری با شیار مرکزی',
    dimensionsHintFa: '۵۰۰ × ۷۱۶ × ۱۸ mm',
    rowKind: 'FLAT_PANEL',
  },
  {
    id: 'door_double_frame',
    category: 'flat_panel',
    titleFa: 'درب دو قاب / شیشه‌خور',
    subtitleFa: 'تقسیم‌بندی افقی قاب بالا و پایین یا شیشه',
    dimensionsHintFa: '۵۰۰ × ۱۲۰۰ × ۱۸ mm',
    rowKind: 'FLAT_PANEL',
  },
  {
    id: 'drawer_front',
    category: 'flat_panel',
    titleFa: 'جلوکشو',
    subtitleFa: 'نمای کشو با رگه افقی پیش‌فرض',
    dimensionsHintFa: '۶۰۰ × ۲۰۰ mm',
    rowKind: 'FLAT_PANEL',
  },
  {
    id: 'facade_cover',
    category: 'flat_panel',
    titleFa: 'کاور نمای کناری (ستون تخت)',
    subtitleFa: 'پنل قدی نما یا پاخور و کنار یونیت',
    dimensionsHintFa: '۶۰۰ × ۲۲۰۰ mm',
    rowKind: 'FLAT_PANEL',
  },

  // ── Phase 8: Composite Projects (کافی‌بار و پروژه‌های ترکیبی) ──
  {
    id: 'coffee_bar_project_classic',
    category: 'composite_project',
    titleFa: 'کافی‌بار ترکیبی کلاسیک (ستون + شلف + جاگیلاسی)',
    subtitleFa: 'ستون لته‌ای چپ + ستون فیلت‌دار راست + پنل پشت‌کار با لاینر نوری + شلف و جاگیلاسی',
    dimensionsHintFa: 'عرض ۱۸۰۰ · ارتفاع ۲۴۰۰ mm (۵ بخش)',
    rowKind: 'COMPOSITE_PROJECT',
  },
  {
    id: 'coffee_bar_project_curved',
    category: 'composite_project',
    titleFa: 'کافی‌بار قوسی مدرن (نیم‌دایره + پنل راه‌راه نوری)',
    subtitleFa: 'ستون نیم‌دایره R400 + پنل راه‌راه با لاینر ۱۸mm + سرستون + شلف و جاگیلاسی',
    dimensionsHintFa: 'عرض ۲۰۰۰ · ارتفاع ۲۴۰۰ mm (۵ بخش)',
    rowKind: 'COMPOSITE_PROJECT',
  },
];

const DEFAULT_SHEET_ENTRY = {
  widthMm: 2440,
  heightMm: 1220,
  bendable: true,
  bendDirection: 'BOTH' as const,
  allowedGrain: 'ANY' as const,
  usableSpanMm: 2400,
};

const STANDARD_MDF_SHEET_ENTRY = {
  widthMm: 3660,
  heightMm: 1830,
  bendable: true,
  bendDirection: 'BOTH' as const,
  allowedGrain: 'ANY' as const,
  usableSpanMm: 2400,
};

/**
 * Returns workshop standards seeded with real default Iranian cabinet-shop sheet limits
 * so default curves, hood arches, and coffee-bar arches compile cleanly without bogus
 * `SHEET_LIMIT_MISSING` errors. Keeps `packages/wood-engine` `initialWorkshopStandards()` unchanged.
 */
export function createKardoWorkshopStandards(): WorkshopStandards {
  const base = initialWorkshopStandards();
  return {
    ...base,
    sheetLimits: {
      default: { ...DEFAULT_SHEET_ENTRY },
      fiber_5mm: { ...DEFAULT_SHEET_ENTRY },
      fiber_3mm: { ...DEFAULT_SHEET_ENTRY },
      'MAT-BEND-8': { ...DEFAULT_SHEET_ENTRY },
      'MAT-MDF-16-RAW': { ...STANDARD_MDF_SHEET_ENTRY },
      'MAT-MDF-16-AG': { ...STANDARD_MDF_SHEET_ENTRY },
      'MAT-MDF-18-HG': { ...STANDARD_MDF_SHEET_ENTRY },
      raw_mdf_16: { ...STANDARD_MDF_SHEET_ENTRY },
      mdf_raw_18: { ...STANDARD_MDF_SHEET_ENTRY },
      sub_mdf_16: { ...STANDARD_MDF_SHEET_ENTRY },
      mdf_bendable: { ...DEFAULT_SHEET_ENTRY },
      plywood_bendable: { ...DEFAULT_SHEET_ENTRY },
    },
  };
}

let presetRowCounter = 0;

export function createStudioRowId(prefix = 'row'): string {
  presetRowCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${presetRowCounter}`;
}

function buildChordSagittaArc(params: {
  chordMm: number;
  sagittaMm: number;
  direction: 'CONVEX' | 'CONCAVE';
  straightStartMm?: number;
  straightEndMm?: number;
  skin?: CurveArchSpec['arc']['skin'];
}): CurveArchSpec['arc'] {
  const resolved = resolveCurveGeometryFromMode({
    mode: 'CHORD_SAGITTA',
    curvatureDirection: params.direction,
    chordMm: params.chordMm,
    sagittaMm: params.sagittaMm,
  });
  const val = resolved.ok
    ? resolved.value
    : {
        finishedRadiusMm: 500,
        sweepDeg: 100,
        chordMm: params.chordMm,
        sagittaMm: params.sagittaMm,
        arcChoice: 'MINOR' as const,
      };
  const arcLenMm = Math.round(val.finishedRadiusMm * ((val.sweepDeg * Math.PI) / 180) * 10) / 10;
  const startMm = params.straightStartMm ?? 0;
  const endMm = Math.round((startMm + arcLenMm) * 10) / 10;
  const totalMm = Math.round((endMm + (params.straightEndMm ?? 0)) * 10) / 10;
  return {
    geometryMode: 'CHORD_SAGITTA',
    chordMm: params.chordMm,
    sagittaMm: params.sagittaMm,
    finishedRadiusMm: val.finishedRadiusMm,
    sweepDeg: val.sweepDeg,
    arcChoice: val.arcChoice,
    curvatureDirection: params.direction,
    curveStartMm: startMm,
    curveEndMm: endMm,
    totalPanelLengthMm: totalMm,
    skin: params.skin ?? { method: '5+3' },
  };
}

export interface CreatePresetRowOptions {
  rowId?: string;
  rowOrder?: number;
  thicknessMm?: number;
}

export function createPresetRow(
  presetId: StudioPresetId,
  opts: CreatePresetRowOptions = {},
): StudioRow {
  const rowOrder = opts.rowOrder;
  const thickness = opts.thicknessMm ?? 16;

  switch (presetId) {
    case 'hood_canopy_convex':
      return {
        studioRowId: opts.rowId ?? createStudioRowId('hood'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'هلال هود محدب',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          curveArchSpec: {
            kind: 'SINGLE_EDGE',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: buildChordSagittaArc({
              chordMm: 900,
              sagittaMm: 220,
              direction: 'CONVEX',
              straightStartMm: 100,
              straightEndMm: 100,
            }),
          },
        },
      };

    case 'hood_arch_vertical':
      return {
        studioRowId: opts.rowId ?? createStudioRowId('hood-arch'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'طاق هلالی هود',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          curveArchSpec: {
            kind: 'VERTICAL_ARCH',
            heightMm: 450,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: buildChordSagittaArc({
              chordMm: 900,
              sagittaMm: 180,
              direction: 'CONCAVE',
            }),
          },
        },
      };

    case 'hood_half_cylinder':
      return {
        studioRowId: opts.rowId ?? createStudioRowId('hood-cyl'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'باکس هود نیم‌استوانه',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          curveArchSpec: {
            kind: 'HALF_CYLINDER',
            heightMm: 1000,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              geometryMode: 'RADIUS_ANGLE',
              finishedRadiusMm: 450,
              sweepDeg: 180,
              curvatureDirection: 'CONVEX',
              curveStartMm: 0,
              curveEndMm: 1413.7,
              totalPanelLengthMm: 1413.7,
              skin: { method: '5+3' },
            },
          },
        },
      };

    case 'coffee_bar_concave':
      return {
        studioRowId: opts.rowId ?? createStudioRowId('coffeebar'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'هلال مقعر کافی‌بار',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          curveArchSpec: {
            kind: 'CONCAVE_ARCH',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              geometryMode: 'RADIUS_ANGLE',
              finishedRadiusMm: 300,
              sweepDeg: 180,
              curvatureDirection: 'CONCAVE',
              curveStartMm: 0,
              curveEndMm: 942.5,
              totalPanelLengthMm: 942.5,
              skin: { method: '5+3' },
            },
          },
        },
      };

    case 'island_double_curve':
      return {
        studioRowId: opts.rowId ?? createStudioRowId('island'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'جزیره دولبه کرو',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          curveArchSpec: {
            kind: 'DOUBLE_EDGE',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              geometryMode: 'RADIUS_ANGLE',
              finishedRadiusMm: 350,
              sweepDeg: 90,
              curvatureDirection: 'CONVEX',
              curveStartMm: 0,
              curveEndMm: 549.8,
              totalPanelLengthMm: 1200,
              skin: { method: '5+3' },
            },
          },
        },
      };

    case 'corner_quarter_cylinder':
      return {
        studioRowId: opts.rowId ?? createStudioRowId('quarter'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'کنج ربع‌استوانه ۹۰°',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          curveArchSpec: {
            kind: 'QUARTER_CYLINDER',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              geometryMode: 'RADIUS_ANGLE',
              finishedRadiusMm: 350,
              sweepDeg: 90,
              curvatureDirection: 'CONVEX',
              curveStartMm: 0,
              curveEndMm: 549.8,
              totalPanelLengthMm: 549.8,
              skin: { method: '5+3' },
            },
          },
        },
      };

    case 'single_edge_kerf':
      return {
        studioRowId: opts.rowId ?? createStudioRowId('kerf'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'لبه کرو شیاردار (Kerf)',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          curveArchSpec: {
            kind: 'SINGLE_EDGE',
            heightMm: 720,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              geometryMode: 'RADIUS_ANGLE',
              finishedRadiusMm: 300,
              sweepDeg: 90,
              curvatureDirection: 'CONVEX',
              curveStartMm: 0,
              curveEndMm: 471.2,
              totalPanelLengthMm: 800,
              skin: { method: 'Kerf 16+3', remainingSkinMm: 1.5, kerfWidthMm: 3.2 },
            },
          },
        },
      };

    case 'free_chord_sagitta':
      return {
        studioRowId: opts.rowId ?? createStudioRowId('arch'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'قوس آزاد (دهانه و خیز)',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          curveArchSpec: {
            kind: 'CONCAVE_ARCH',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: buildChordSagittaArc({
              chordMm: 1000,
              sagittaMm: 200,
              direction: 'CONCAVE',
            }),
          },
        },
      };

    case 'col_regular_8':
    case 'col_regular_4':
    case 'col_rect_chamfered':
    case 'col_composite_strips': {
      let colSpec: ColumnSpec;
      let label: string;
      if (presetId === 'col_regular_8') {
        label = 'ستون ۸ضلعی منظم';
        colSpec = {
          kind: 'REGULAR',
          heightMm: 2400,
          thicknessMm: thickness,
          sideCount: 8,
          diameterMm: 600,
          diameterType: 'INSCRIBED',
          generateBulkheads: true,
        };
      } else if (presetId === 'col_regular_4') {
        label = 'ستون ۴وجهی فارسی‌بر';
        colSpec = {
          kind: 'REGULAR',
          heightMm: 2400,
          thicknessMm: thickness,
          sideCount: 4,
          diameterMm: 300,
          diameterType: 'INSCRIBED',
          generateBulkheads: true,
        };
      } else if (presetId === 'col_rect_chamfered') {
        label = 'ستون مستطیلی گوشه‌پخ';
        colSpec = {
          kind: 'RECT_CHAMFERED',
          heightMm: 2400,
          thicknessMm: thickness,
          widthMm: 320,
          depthMm: 280,
          chamfers: {
            tl: { dxMm: 30, dyMm: 30 },
            tr: { dxMm: 30, dyMm: 30 },
            bl: { dxMm: 0, dyMm: 0 },
            br: { dxMm: 0, dyMm: 0 },
          },
          generateBulkheads: true,
        };
      } else {
        label = 'ستون مرکب (لیست برش)';
        colSpec = {
          kind: 'COMPOSITE_STRIPS',
          mode: 'CUSTOMER_CUTLIST',
          strips: [
            { id: 'strip-front', widthMm: 300, heightMm: 2400, quantity: 1, thicknessMm: thickness, faceRole: 'VISIBLE_FACADE' },
            { id: 'strip-side', widthMm: 200, heightMm: 2400, quantity: 2, thicknessMm: thickness, faceRole: 'VISIBLE_FACADE' },
            { id: 'strip-back', widthMm: 300, heightMm: 2400, quantity: 1, thicknessMm: thickness, faceRole: 'VISIBLE_FACADE' },
          ],
        };
      }
      return {
        studioRowId: opts.rowId ?? createStudioRowId('col'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label,
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: colSpec,
        },
      };
    }

    case 'col_rect_filleted_r100': {
      const filletedSpec: RectFilletedSpec = {
        kind: 'RECT_FILLETED',
        widthMm: 800,
        depthMm: 400,
        heightMm: 2400,
        thicknessMm: Math.max(18, thickness),
        openBack: true,
        corners: {
          tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
          tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
          bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
          br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
        },
        constructionMethod: 'AUTO',
        shellMode: 'SEPARATE_PIECES',
        generateBulkheads: true,
        materialId: 'mdf_bendable',
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('col-fillet'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'ستون مستطیلی فیلت‌دار R100',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          materialId: 'mdf_bendable',
          columnSpec: filletedSpec as unknown as Record<string, unknown>,
        },
      };
    }

    case 'col_rect_filleted_r400_semi': {
      const semiSpec: RectFilletedSpec = {
        kind: 'RECT_FILLETED',
        widthMm: 800,
        depthMm: 400,
        heightMm: 2400,
        thicknessMm: Math.max(18, thickness),
        openBack: true,
        corners: {
          tl: { kind: 'FILLET', radiusMm: 400, dxMm: 0, dyMm: 0 },
          tr: { kind: 'FILLET', radiusMm: 400, dxMm: 0, dyMm: 0 },
          bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
          br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
        },
        constructionMethod: '5+3',
        shellMode: 'CONTINUOUS_SHELL',
        generateBulkheads: true,
        materialId: 'mdf_bendable',
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('col-semi'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'ستون نیم‌دایره دقیق ۱۸۰° (R400)',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          materialId: 'mdf_bendable',
          columnSpec: semiSpec as unknown as Record<string, unknown>,
        },
      };
    }

    case 'col_rect_filleted_r20': {
      const r20Spec: RectFilletedSpec = {
        kind: 'RECT_FILLETED',
        widthMm: 800,
        depthMm: 400,
        heightMm: 2400,
        thicknessMm: Math.max(18, thickness),
        openBack: true,
        corners: {
          tl: { kind: 'FILLET', radiusMm: 20, dxMm: 0, dyMm: 0 },
          tr: { kind: 'FILLET', radiusMm: 20, dxMm: 0, dyMm: 0 },
          bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
          br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
        },
        constructionMethod: '5+3',
        shellMode: 'SEPARATE_PIECES',
        generateBulkheads: true,
        materialId: 'mdf_bendable',
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('col-r20'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'ستون فیلت تند R20',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          materialId: 'mdf_bendable',
          columnSpec: r20Spec as unknown as Record<string, unknown>,
        },
      };
    }

    case 'col_customer_6stave': {
      const doorModel = getPlusChoobDoorByCode('DN 2030');
      const buildDoorFrameCanvas = (faceId: string) => {
        const base = doorModel
          ? buildFaceCanvasForPlusChoobModel(doorModel, {
              faceId,
              thicknessMm: thickness,
              panelWidthMm: 200,
              panelHeightMm: 2400,
            })
          : {
              faceId,
              margins: { top: 60, bottom: 60, left: 30, right: 30 },
              offsetX: 0,
              offsetY: 0,
              mirror: 'NONE' as const,
              symmetric: true,
              split: 'VERTICAL' as const,
              dividerMm: 0,
              zones: [
                {
                  id: `${faceId}-shaker`,
                  size: { unit: 'FLEX' as const, weight: 1, lockMode: 'UNLOCKED' as const },
                  profile: 'SHAKER' as const,
                  depthMm: 4,
                },
              ],
            };
        return {
          ...base,
          margins: { top: 60, bottom: 60, left: 30, right: 30 },
        };
      };
      const buildFlutedCanvas = (faceId: string) => ({
        faceId,
        margins: { top: 60, bottom: 60, left: 20, right: 20 },
        offsetX: 0,
        offsetY: 0,
        mirror: 'NONE' as const,
        symmetric: true,
        split: 'VERTICAL' as const,
        dividerMm: 0,
        zones: [
          {
            id: `${faceId}-fluted`,
            size: { unit: 'FLEX' as const, weight: 1, lockMode: 'UNLOCKED' as const },
            profile: 'FLUTED' as const,
            depthMm: 3.5,
          },
        ],
      });
      const doorSnap3 = doorModel
        ? buildAppliedTemplateSnapshotForPlusChoob(doorModel, buildDoorFrameCanvas('stave-3'))
        : undefined;
      const doorSnap4 = doorModel
        ? buildAppliedTemplateSnapshotForPlusChoob(doorModel, buildDoorFrameCanvas('stave-4'))
        : undefined;

      const chainSpec: ColumnChainSpecInput = {
        kind: 'STAVE_CHAIN',
        dimensionBasis: 'FINISHED_FACE',
        widthDistribution: 'MANUAL_WITH_LOCKS',
        form: 'STEPPED_N',
        heightMm: 2400,
        thicknessMm: thickness,
        closedLoop: false,
        generateBulkheads: false,
        finish: 'VENEER',
        staves: [
          {
            id: 'stave-1',
            label: 'لت ۱',
            quantity: 1,
            widthMm: 100,
            heightMm: 2400,
            thicknessMm: thickness,
            lockedWidth: true,
            role: 'VISIBLE_FACADE',
            miterEdges: {
              left: { kind: 'NONE', angleDeg: 0 },
              right: { kind: 'MITER_45', angleDeg: 45 },
            },
            assemblyGroupId: 'group-A',
            integrityMode: 'CONNECTED_TO_END',
            miterTiming: 'AFTER_COATING',
          },
          {
            id: 'stave-2',
            label: 'لت ۲',
            quantity: 1,
            widthMm: 150,
            heightMm: 2400,
            thicknessMm: thickness,
            lockedWidth: true,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' },
            miterEdges: {
              left: { kind: 'MITER_45', angleDeg: 45 },
              right: { kind: 'MITER_45', angleDeg: 45 },
            },
            canvas: buildFlutedCanvas('stave-2'),
            assemblyGroupId: 'group-A',
            integrityMode: 'CONNECTED_TO_END',
            miterTiming: 'AFTER_COATING',
          },
          {
            id: 'stave-3',
            label: 'لت ۳',
            quantity: 1,
            widthMm: 200,
            heightMm: 2400,
            thicknessMm: thickness,
            lockedWidth: true,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            miterEdges: {
              left: { kind: 'MITER_45', angleDeg: 45 },
              right: { kind: 'MITER_45', angleDeg: 45 },
            },
            canvas: buildDoorFrameCanvas('stave-3'),
            ...(doorSnap3 ? { surface: { appliedTemplateSnapshot: doorSnap3 } } : {}),
            assemblyGroupId: 'group-A',
            integrityMode: 'CONNECTED_TO_END',
            miterTiming: 'AFTER_COATING',
          },
          {
            id: 'stave-4',
            label: 'لت ۴',
            quantity: 1,
            widthMm: 200,
            heightMm: 2400,
            thicknessMm: thickness,
            lockedWidth: true,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: 0, deductFrom: 'NEITHER' },
            miterEdges: {
              left: { kind: 'MITER_45', angleDeg: 45 },
              right: { kind: 'MITER_45', angleDeg: 45 },
            },
            canvas: buildDoorFrameCanvas('stave-4'),
            ...(doorSnap4 ? { surface: { appliedTemplateSnapshot: doorSnap4 } } : {}),
            assemblyGroupId: 'group-A',
            integrityMode: 'CONNECTED_TO_END',
            miterTiming: 'AFTER_COATING',
          },
          {
            id: 'stave-5',
            label: 'لت ۵',
            quantity: 1,
            widthMm: 150,
            heightMm: 2400,
            thicknessMm: thickness,
            lockedWidth: true,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            miterEdges: {
              left: { kind: 'MITER_45', angleDeg: 45 },
              right: { kind: 'MITER_45', angleDeg: 45 },
            },
            canvas: buildFlutedCanvas('stave-5'),
            assemblyGroupId: 'group-A',
            integrityMode: 'CONNECTED_TO_END',
            miterTiming: 'AFTER_COATING',
          },
          {
            id: 'stave-6',
            label: 'لت ۶',
            quantity: 1,
            widthMm: 100,
            heightMm: 2400,
            thicknessMm: thickness,
            lockedWidth: true,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' },
            miterEdges: {
              left: { kind: 'MITER_45', angleDeg: 45 },
              right: { kind: 'NONE', angleDeg: 0 },
            },
            assemblyGroupId: 'group-A',
            integrityMode: 'CONNECTED_TO_END',
            miterTiming: 'AFTER_COATING',
          },
        ],
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('col-6stave'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'ستون ۶ لته سفارشی کارفرما',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          finish: 'VENEER',
          miterTiming: 'AFTER_COATING',
          columnSpec: chainSpec,
        },
        options: {
          'finish.coating': { state: 'VALUE', value: 'VENEER' },
        },
      };
    }

    case 'col_l_2stave': {
      const chainSpec: ColumnChainSpecInput = {
        kind: 'STAVE_CHAIN',
        dimensionBasis: 'FINISHED_FACE',
        widthDistribution: 'MANUAL_WITH_LOCKS',
        form: 'L_2',
        heightMm: 2400,
        thicknessMm: thickness,
        closedLoop: false,
        generateBulkheads: false,
        staves: [
          {
            id: 'stave-1',
            label: 'لت ۱',
            quantity: 1,
            widthMm: 300,
            heightMm: 2400,
            thicknessMm: thickness,
            role: 'VISIBLE_FACADE',
            miterEdges: {
              left: { kind: 'NONE', angleDeg: 0 },
              right: { kind: 'MITER_45', angleDeg: 45 },
            },
          },
          {
            id: 'stave-2',
            label: 'لت ۲',
            quantity: 1,
            widthMm: 300,
            heightMm: 2400,
            thicknessMm: thickness,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            miterEdges: {
              left: { kind: 'MITER_45', angleDeg: 45 },
              right: { kind: 'NONE', angleDeg: 0 },
            },
          },
        ],
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('col-l'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'ستون L دولته فارسی‌بر',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: chainSpec,
        },
      };
    }

    case 'col_u_3stave': {
      const chainSpec: ColumnChainSpecInput = {
        kind: 'STAVE_CHAIN',
        dimensionBasis: 'ASSEMBLY_OUTER',
        widthDistribution: 'AUTO_FROM_FORM',
        form: 'U_3',
        outerWidthMm: 800,
        outerDepthMm: 400,
        heightMm: 2400,
        thicknessMm: thickness,
        closedLoop: false,
        generateBulkheads: true,
        staves: [
          {
            id: 'stave-1',
            label: 'بغل چپ',
            quantity: 1,
            widthMm: 400,
            heightMm: 2400,
            thicknessMm: thickness,
            role: 'VISIBLE_FACADE',
            miterEdges: {
              left: { kind: 'NONE', angleDeg: 0 },
              right: { kind: 'MITER_45', angleDeg: 45 },
            },
          },
          {
            id: 'stave-2',
            label: 'پیشانی',
            quantity: 1,
            widthMm: 800,
            heightMm: 2400,
            thicknessMm: thickness,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            miterEdges: {
              left: { kind: 'MITER_45', angleDeg: 45 },
              right: { kind: 'MITER_45', angleDeg: 45 },
            },
          },
          {
            id: 'stave-3',
            label: 'بغل راست',
            quantity: 1,
            widthMm: 400,
            heightMm: 2400,
            thicknessMm: thickness,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            miterEdges: {
              left: { kind: 'MITER_45', angleDeg: 45 },
              right: { kind: 'NONE', angleDeg: 0 },
            },
          },
        ],
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('col-u'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'ستون U سه‌لته نامتقارن',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: chainSpec,
        },
      };
    }

    case 'col_box_4stave': {
      const chainSpec: ColumnChainSpecInput = {
        kind: 'STAVE_CHAIN',
        dimensionBasis: 'FINISHED_FACE',
        widthDistribution: 'EQUAL_SPLIT',
        form: 'BOX_4',
        outerWidthMm: 300,
        outerDepthMm: 300,
        heightMm: 2400,
        thicknessMm: thickness,
        closedLoop: true,
        generateBulkheads: true,
        staves: [
          {
            id: 'stave-1',
            label: 'وجه ۱',
            quantity: 1,
            widthMm: 300,
            heightMm: 2400,
            thicknessMm: thickness,
            role: 'VISIBLE_FACADE',
            miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
          },
          {
            id: 'stave-2',
            label: 'وجه ۲',
            quantity: 1,
            widthMm: 300,
            heightMm: 2400,
            thicknessMm: thickness,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
          },
          {
            id: 'stave-3',
            label: 'وجه ۳',
            quantity: 1,
            widthMm: 300,
            heightMm: 2400,
            thicknessMm: thickness,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
          },
          {
            id: 'stave-4',
            label: 'وجه ۴',
            quantity: 1,
            widthMm: 300,
            heightMm: 2400,
            thicknessMm: thickness,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
          },
        ],
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('col-box'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'ستون باکس ۴لته بسته',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: chainSpec,
        },
      };
    }

    case 'door_shaker': {
      const safeThickness = Math.max(18, thickness);
      const spec: StudioFlatPanelSpec = {
        productCategory: 'DOOR',
        partName: 'درب نئوکلاسیک شیکر',
        widthMm: 500,
        heightMm: 716,
        thicknessMm: safeThickness,
        hasHingeCup: true,
        hingeCupDepthMm: 11.5,
        canvas: {
          faceId: 'face-door-shaker',
          margins: { top: 60, bottom: 60, left: 60, right: 60 },
          offsetX: 0,
          offsetY: 0,
          mirror: 'NONE',
          symmetric: true,
          split: 'VERTICAL',
          dividerMm: 0,
          zones: [
            {
              id: 'shaker-zone-1',
              size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' },
              profile: 'SHAKER',
              depthMm: 4,
            },
          ],
        },
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('door'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'درب نئوکلاسیک شیکر',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: spec as unknown as Record<string, unknown>,
        options: {
          'hardware.hingeSide': { state: 'VALUE', value: 'left' },
          'hardware.hingeCount': { state: 'VALUE', value: 2 },
        },
      };
    }

    case 'door_double_frame': {
      const safeThickness = Math.max(18, thickness);
      const spec: StudioFlatPanelSpec = {
        productCategory: 'DOOR',
        partName: 'درب دو قاب',
        widthMm: 500,
        heightMm: 1200,
        thicknessMm: safeThickness,
        hasHingeCup: true,
        hingeCupDepthMm: 11.5,
        canvas: {
          faceId: 'face-door-double',
          margins: { top: 60, bottom: 60, left: 60, right: 60 },
          offsetX: 0,
          offsetY: 0,
          mirror: 'NONE',
          symmetric: true,
          split: 'VERTICAL',
          dividerMm: 60,
          zones: [
            {
              id: 'zone-top',
              size: { unit: 'PERCENT', value: 65, lockMode: 'UNLOCKED' },
              profile: 'GLASS',
            },
            {
              id: 'zone-bottom',
              size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' },
              profile: 'SHAKER',
              depthMm: 4,
            },
          ],
        },
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('door2'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'درب دو قاب / شیشه‌خور',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: spec as unknown as Record<string, unknown>,
        options: {
          'hardware.hingeSide': { state: 'VALUE', value: 'left' },
          'hardware.hingeCount': { state: 'VALUE', value: 3 },
        },
      };
    }

    case 'drawer_front':
      return {
        studioRowId: opts.rowId ?? createStudioRowId('drawer'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'جلوکشو',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DRAWER_FRONT',
          partName: 'جلوکشو',
          widthMm: 600,
          heightMm: 200,
          thicknessMm: thickness,
        },
      };

    case 'facade_cover':
      return {
        studioRowId: opts.rowId ?? createStudioRowId('facade'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'کاور نمای کناری',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'COVER_PANEL',
          partName: 'کاور نمای کناری',
          widthMm: 600,
          heightMm: 2200,
          thicknessMm: thickness,
        },
      };

    case 'coffee_bar_project_classic': {
      const safeT = Math.max(18, thickness);
      const projSpec: StudioCompositeProjectSpecInput = {
        partName: 'کافی‌بار ترکیبی کلاسیک',
        category: 'COFFEE_BAR',
        materialId: 'raw_mdf_16',
        materialType: 'ام‌دی‌اف خام ۱۸ میل',
        finish: 'VENEER',
        bindingMode: 'STRICT_SLOT_BINDING',
        assemblyRoute: ['ASSM', 'QC_PACK'],
        subItems: [
          {
            subItemId: 'left-stave-col',
            label: 'ستون لته‌ای چپ (L)',
            kind: 'COLUMN',
            transform3D: { xMm: -720, yMm: 0, zMm: 0, rotYDeg: 0 },
            assemblyGroupId: 'bar-frame',
            spec: {
              finish: 'VENEER',
              columnSpec: {
                kind: 'STAVE_CHAIN',
                dimensionBasis: 'FINISHED_FACE',
                widthDistribution: 'MANUAL_WITH_LOCKS',
                form: 'L_2',
                heightMm: 2400,
                thicknessMm: safeT,
                closedLoop: false,
                generateBulkheads: false,
                staves: [
                  {
                    id: 'cb-left-1',
                    label: 'لت جلو',
                    quantity: 1,
                    widthMm: 250,
                    heightMm: 2400,
                    thicknessMm: safeT,
                    role: 'VISIBLE_FACADE',
                    miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } },
                  },
                  {
                    id: 'cb-left-2',
                    label: 'لت بغل',
                    quantity: 1,
                    widthMm: 350,
                    heightMm: 2400,
                    thicknessMm: safeT,
                    role: 'VISIBLE_FACADE',
                    jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
                    miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } },
                  },
                ],
              },
            },
          },
          {
            subItemId: 'back-fluted-liner',
            label: 'پنل پشت‌کار راه‌راه + لاینر نوری',
            kind: 'FLAT_PANEL',
            transform3D: { xMm: 0, yMm: 0, zMm: -150, rotYDeg: 0 },
            assemblyGroupId: 'bar-back',
            spec: {
              productCategory: 'PANEL',
              partName: 'بک‌اسپلش کافی‌بار',
              widthMm: 1000,
              heightMm: 2400,
              thicknessMm: safeT,
              surface: {
                machiningOperations: [
                  {
                    id: 'cb-fluted',
                    kind: 'FLUTED',
                    orientation: 'VERTICAL',
                    lineCount: 24,
                    depthMm: 4,
                    withFrame: false,
                    margins: { top: 250, bottom: 30, left: 40, right: 40 },
                  },
                ],
                surfaceElements: [
                  {
                    id: 'cb-liner-left',
                    kind: 'LIGHT_LINER',
                    variant: 'recessed',
                    orientation: 'VERTICAL',
                    refEdge: 'LEFT',
                    offsetMm: 10,
                    widthMm: 18,
                    depthMm: 8,
                    spanMode: 'FULL_LENGTH',
                    startMarginMm: 0,
                    endMarginMm: 0,
                  },
                ],
              },
            },
          },
          {
            subItemId: 'right-filleted-col',
            label: 'ستون فیلت‌دار راست (R100)',
            kind: 'COLUMN',
            transform3D: { xMm: 720, yMm: 0, zMm: 0, rotYDeg: 0 },
            assemblyGroupId: 'bar-frame',
            spec: {
              materialId: 'mdf_bendable',
              columnSpec: {
                kind: 'RECT_FILLETED',
                widthMm: 360,
                depthMm: 350,
                heightMm: 2400,
                thicknessMm: safeT,
                openBack: true,
                corners: {
                  tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
                  tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
                  bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
                  br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
                },
                constructionMethod: 'AUTO',
                shellMode: 'SEPARATE_PIECES',
                generateBulkheads: true,
                materialId: 'mdf_bendable',
              },
            },
          },
          {
            subItemId: 'coffee-shelf-1',
            label: 'شلف میانی کافی‌بار',
            kind: 'ACCESSORY',
            transform3D: { xMm: 0, yMm: 1350, zMm: 40, rotYDeg: 0 },
            assemblyGroupId: 'bar-accessories',
            spec: {
              kind: 'SHELF',
              mode: 'INDEPENDENT_PART',
              widthMm: 960,
              heightMm: 25,
              depthMm: 280,
            },
          },
          {
            subItemId: 'stemware-rack-1',
            label: 'جاگیلاسی معلق سقفی',
            kind: 'ACCESSORY',
            transform3D: { xMm: 0, yMm: 2050, zMm: 60, rotYDeg: 0 },
            assemblyGroupId: 'bar-accessories',
            spec: {
              kind: 'STEMWARE_RACK',
              mode: 'HARDWARE_ACCESSORY',
              widthMm: 800,
              heightMm: 40,
              depthMm: 260,
              sku: 'ACC-STEMWARE-800',
            },
          },
        ],
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('proj-bar'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'کافی‌بار ترکیبی کلاسیک',
        quantity: 1,
        kind: 'COMPOSITE_PROJECT',
        spec: projSpec as unknown as Record<string, unknown>,
      };
    }

    case 'coffee_bar_project_curved': {
      const safeT = Math.max(18, thickness);
      const projSpec: StudioCompositeProjectSpecInput = {
        partName: 'کافی‌بار قوسی مدرن',
        category: 'COFFEE_BAR',
        materialId: 'mdf_bendable',
        materialType: 'ام‌دی‌اف خام ۱۸ میل',
        finish: 'POLYURETHANE',
        bindingMode: 'STRICT_SLOT_BINDING',
        assemblyRoute: ['ASSM', 'QC_PACK'],
        subItems: [
          {
            subItemId: 'semi-col-left',
            label: 'ستون نیم‌دایره R200 چپ',
            kind: 'COLUMN',
            transform3D: { xMm: -760, yMm: 0, zMm: 0, rotYDeg: 0 },
            assemblyGroupId: 'bar-curved',
            spec: {
              materialId: 'mdf_bendable',
              columnSpec: {
                kind: 'RECT_FILLETED',
                widthMm: 400,
                depthMm: 250,
                heightMm: 2400,
                thicknessMm: safeT,
                openBack: true,
                corners: {
                  tl: { kind: 'FILLET', radiusMm: 200, dxMm: 0, dyMm: 0 },
                  tr: { kind: 'FILLET', radiusMm: 200, dxMm: 0, dyMm: 0 },
                  bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
                  br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
                },
                constructionMethod: '5+3',
                shellMode: 'CONTINUOUS_SHELL',
                generateBulkheads: true,
                materialId: 'mdf_bendable',
              },
            },
          },
          {
            subItemId: 'center-panel-fluted',
            label: 'پنل مرکزی + نوار استیل و لاینر',
            kind: 'FLAT_PANEL',
            transform3D: { xMm: 0, yMm: 0, zMm: -120, rotYDeg: 0 },
            assemblyGroupId: 'bar-curved',
            spec: {
              productCategory: 'PANEL',
              partName: 'پنل مرکزی کافی‌بار',
              widthMm: 1100,
              heightMm: 2400,
              thicknessMm: safeT,
              surface: {
                machiningOperations: [
                  {
                    id: 'cb2-fluted',
                    kind: 'FLUTED',
                    orientation: 'VERTICAL',
                    lineCount: 28,
                    depthMm: 4,
                    withFrame: true,
                    margins: { top: 220, bottom: 40, left: 50, right: 50 },
                  },
                ],
                surfaceElements: [
                  {
                    id: 'cb2-liner',
                    kind: 'LIGHT_LINER',
                    variant: 'recessed',
                    orientation: 'VERTICAL',
                    refEdge: 'LEFT',
                    offsetMm: 10,
                    widthMm: 18,
                    depthMm: 8,
                    spanMode: 'FULL_LENGTH',
                    startMarginMm: 0,
                    endMarginMm: 0,
                  },
                  {
                    id: 'cb2-steel',
                    kind: 'STEEL_STRIP',
                    variant: 'gold',
                    orientation: 'VERTICAL',
                    refEdge: 'RIGHT',
                    offsetMm: 15,
                    widthMm: 10,
                    depthMm: 3,
                    spanMode: 'FULL_LENGTH',
                    startMarginMm: 0,
                    endMarginMm: 0,
                  },
                ],
              },
            },
          },
          {
            subItemId: 'stave-col-right',
            label: 'ستون ۳لته U راست',
            kind: 'COLUMN',
            transform3D: { xMm: 760, yMm: 0, zMm: 0, rotYDeg: 0 },
            assemblyGroupId: 'bar-curved',
            spec: {
              columnSpec: {
                kind: 'STAVE_CHAIN',
                dimensionBasis: 'FINISHED_FACE',
                widthDistribution: 'MANUAL_WITH_LOCKS',
                form: 'U_3',
                heightMm: 2400,
                thicknessMm: safeT,
                closedLoop: false,
                generateBulkheads: false,
                staves: [
                  {
                    id: 'cb2-r1',
                    label: 'بغل چپ',
                    quantity: 1,
                    widthMm: 250,
                    heightMm: 2400,
                    thicknessMm: safeT,
                    role: 'VISIBLE_FACADE',
                    miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } },
                  },
                  {
                    id: 'cb2-r2',
                    label: 'پیشانی',
                    quantity: 1,
                    widthMm: 300,
                    heightMm: 2400,
                    thicknessMm: safeT,
                    role: 'VISIBLE_FACADE',
                    jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
                    miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
                  },
                  {
                    id: 'cb2-r3',
                    label: 'بغل راست',
                    quantity: 1,
                    widthMm: 250,
                    heightMm: 2400,
                    thicknessMm: safeT,
                    role: 'VISIBLE_FACADE',
                    jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
                    miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } },
                  },
                ],
              },
            },
          },
          {
            subItemId: 'crown-capital',
            label: 'سرستون تاج بالا',
            kind: 'ACCESSORY',
            transform3D: { xMm: 0, yMm: 2280, zMm: 30, rotYDeg: 0 },
            assemblyGroupId: 'bar-accessories',
            spec: {
              kind: 'CAPITAL',
              mode: 'INDEPENDENT_PART',
              widthMm: 1960,
              heightMm: 120,
              depthMm: 300,
            },
          },
          {
            subItemId: 'coffee-shelf-main',
            label: 'شلف لیوان',
            kind: 'ACCESSORY',
            transform3D: { xMm: 0, yMm: 1400, zMm: 50, rotYDeg: 0 },
            assemblyGroupId: 'bar-accessories',
            spec: {
              kind: 'SHELF',
              mode: 'INDEPENDENT_PART',
              widthMm: 1050,
              heightMm: 22,
              depthMm: 260,
            },
          },
          {
            subItemId: 'stemware-rack-main',
            label: 'جاگیلاسی استیل',
            kind: 'ACCESSORY',
            transform3D: { xMm: 0, yMm: 2050, zMm: 60, rotYDeg: 0 },
            assemblyGroupId: 'bar-accessories',
            spec: {
              kind: 'STEMWARE_RACK',
              mode: 'HARDWARE_ACCESSORY',
              widthMm: 900,
              heightMm: 45,
              depthMm: 260,
              sku: 'ACC-STEMWARE-900',
            },
          },
        ],
      };
      return {
        studioRowId: opts.rowId ?? createStudioRowId('proj-bar-curved'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'کافی‌بار قوسی مدرن',
        quantity: 1,
        kind: 'COMPOSITE_PROJECT',
        spec: projSpec as unknown as Record<string, unknown>,
      };
    }

    case 'door_plain':
    default:
      return {
        studioRowId: opts.rowId ?? createStudioRowId('row'),
        ...(rowOrder !== undefined ? { rowOrder } : {}),
        label: 'درب کابینت',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DOOR',
          partName: 'درب کابینت',
          widthMm: 450,
          heightMm: 720,
          thicknessMm: thickness,
        },
      };
  }
}
