import { buildParametricFurnitureAssembly } from '../geometry/parametric-furniture.js';
import { createCarcassAssemblySpec } from '../geometry/parametric/solver.js';
import { solveLinearTrim } from '../geometry/trim/index.js';
import type { StudioRow } from '../studio-draft.js';

export type KardoSampleCode =
  | 'KS01'
  | 'KS02'
  | 'KS03'
  | 'KS04'
  | 'KS05'
  | 'KS06'
  | 'KS07'
  | 'KS08'
  | 'KS09'
  | 'KS10'
  | 'KS11'
  | 'KS12'
  | 'KS13'
  | 'KS14'
  | 'KS15'
  | 'KS16'
  | 'KS17'
  | 'KS18'
  | 'KS19'
  | 'KS20';

export type KardoTemplateType =
  | 'FACE_CANVAS'
  | 'DOOR_STYLE'
  | 'COLUMN_PRESET'
  | 'CURVE_PRESET'
  | 'OPTION_BUNDLE'
  | 'COMPOSITE_PROJECT'
  | 'PARAMETRIC_ASSEMBLY'
  | 'TRIM_STYLE';

export type KardoTemplateDisplayCategory =
  | 'FLAT_DOOR_FACADE'
  | 'UTILITY_PANEL'
  | 'ASYMMETRIC_PANEL'
  | 'FILLETED_EDGE'
  | 'VERTICAL_COLUMN'
  | 'HORIZONTAL_BEAM'
  | 'COFFEE_BAR'
  | 'KITCHEN_ISLAND'
  | 'DECOR'
  | 'LINEAR_TRIM';

export interface KardoSampleDefinition {
  code: KardoSampleCode;
  nameFa: string;
  descriptionFa: string;
  templateType: KardoTemplateType;
  displayCategory: KardoTemplateDisplayCategory;
  folderName: string;
  tags: string[];
  isExperimental: true;
  dimensionsSummaryMm: string;
  buildRow: (studioRowId?: string) => StudioRow;
}

const EXP_MAT_18 = 'mdf_18_standard';
const EXP_MAT_18_NAME = 'ام‌دی‌اف ۱۸ میل استاندارد (آزمایشی)';

export const KARDO_BUILT_IN_SAMPLES: readonly KardoSampleDefinition[] = [
  {
    code: 'KS01',
    nameFa: 'درب سادهٔ مات',
    descriptionFa: 'درب تخت ۴۹۸×۷۱۸×۱۸ میلی‌متر با جهت رگهٔ عمودی و پوشش مات آزمایشی',
    templateType: 'DOOR_STYLE',
    displayCategory: 'FLAT_DOOR_FACADE',
    folderName: 'درب و نما',
    tags: ['درب', 'مات', 'تخت', 'KS01'],
    isExperimental: true,
    dimensionsSummaryMm: '498×718×18',
    buildRow: (studioRowId = 'ks01-flat-matte') => ({
      studioRowId,
      label: 'درب سادهٔ مات (KS01)',
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        productCategory: 'DOOR',
        partName: 'درب سادهٔ مات',
        widthMm: 498,
        heightMm: 718,
        thicknessMm: 18,
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
        finish: 'MATTE_RAL_7035',
        grainDirection: 'LENGTHWISE',
        canvas: {
          faceId: 'ks01-front',
          margins: { top: 20, bottom: 20, left: 20, right: 20 },
          offsetX: 0,
          offsetY: 0,
          mirror: 'NONE',
          symmetric: true,
          split: 'VERTICAL',
          dividerMm: 0,
          zones: [{ id: 'z-main', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
        },
      },
    }),
  },
  {
    code: 'KS02',
    nameFa: 'درب قاب‌دار شیکر',
    descriptionFa: 'درب ۵۹۶×۷۱۶×۱۸ میلی‌متر با ۴ حاشیهٔ ۷۰ میلی‌متر و بوم میانی ۴۵۶×۵۷۶',
    templateType: 'DOOR_STYLE',
    displayCategory: 'FLAT_DOOR_FACADE',
    folderName: 'درب و نما',
    tags: ['درب', 'شیکر', 'قاب‌دار', 'KS02'],
    isExperimental: true,
    dimensionsSummaryMm: '596×716×18',
    buildRow: (studioRowId = 'ks02-shaker-door') => ({
      studioRowId,
      label: 'درب قاب‌دار شیکر (KS02)',
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        productCategory: 'DOOR',
        partName: 'درب قاب‌دار شیکر',
        widthMm: 596,
        heightMm: 716,
        thicknessMm: 18,
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
        finish: 'POLYURETHANE',
        grainDirection: 'LENGTHWISE',
        surface: {
          machiningOperations: [
            {
              id: 'ks02-shaker-frame',
              kind: 'DOOR_FRAME',
              margins: { top: 70, bottom: 70, left: 70, right: 70 },
              depthMm: 5,
              frameWidthMm: 70,
              profile: 'SHAKER',
              modelCode: 'SHAKER-70',
            },
          ],
        },
      },
    }),
  },
  {
    code: 'KS03',
    nameFa: 'درب ویترینی شیشه‌خور',
    descriptionFa: 'درب ۴۹۶×۸۹۶×۱۸ میلی‌متر با قاب ۶۰، بازشوی مرکزی ۳۷۶×۷۷۶ و شیشهٔ ۳۷۲×۷۷۲ با لقی ۲',
    templateType: 'DOOR_STYLE',
    displayCategory: 'FLAT_DOOR_FACADE',
    folderName: 'درب و نما',
    tags: ['درب', 'ویترینی', 'شیشه‌خور', 'KS03'],
    isExperimental: true,
    dimensionsSummaryMm: '496×896×18',
    buildRow: (studioRowId = 'ks03-glass-door') => ({
      studioRowId,
      label: 'درب ویترینی شیشه‌خور (KS03)',
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        productCategory: 'DOOR',
        partName: 'درب ویترینی شیشه‌خور',
        widthMm: 496,
        heightMm: 896,
        thicknessMm: 18,
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
        finish: 'POLYURETHANE',
        grainDirection: 'LENGTHWISE',
        surface: {
          faceFeatures: [
            {
              id: 'ks03-window',
              kind: 'WINDOW_OPENING',
              refEdgeX: 'LEFT',
              refEdgeY: 'BOTTOM',
              xMm: 60,
              yMm: 60,
              centered: false,
              widthMm: 376,
              heightMm: 776,
              cornerRadiusMm: 0,
              face: 'FRONT',
              through: true,
              purpose: 'WINDOW',
              glassInfill: {
                enabled: true,
                clearanceMm: 2,
                thicknessMm: 4,
                materialId: 'glass_clear_4',
                materialType: 'شیشه شفاف ۴ میل',
              },
            },
          ],
        },
      },
    }),
  },
  {
    code: 'KS04',
    nameFa: 'نمای فلوت عمودی',
    descriptionFa: 'نمای ۶۰۰×۹۰۰×۱۸ با ۲۸ شیار عرض ۶، گام ۲۰، اولین مرکز ۳۰ و حاشیهٔ بالا/پایین ۴۰',
    templateType: 'FACE_CANVAS',
    displayCategory: 'FLAT_DOOR_FACADE',
    folderName: 'درب و نما',
    tags: ['فلوت', 'شیاردار', 'KS04'],
    isExperimental: true,
    dimensionsSummaryMm: '600×900×18',
    buildRow: (studioRowId = 'ks04-fluted-panel') => ({
      studioRowId,
      label: 'نمای فلوت عمودی (KS04)',
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        productCategory: 'PANEL',
        partName: 'نمای فلوت عمودی',
        widthMm: 600,
        heightMm: 900,
        thicknessMm: 18,
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
        finish: 'POLYURETHANE',
        grainDirection: 'LENGTHWISE',
        surface: {
          machiningOperations: [
            {
              id: 'ks04-flutes',
              kind: 'FLUTED',
              orientation: 'VERTICAL',
              lineCount: 28,
              pitchMm: 20,
              firstCenterMm: 30,
              grooveWidthMm: 6,
              depthMm: 5,
              withFrame: false,
              margins: { top: 40, bottom: 40, left: 0, right: 0 },
            },
          ],
        },
      },
    }),
  },
  {
    code: 'KS05',
    nameFa: 'پنل نامتقارن',
    descriptionFa: 'پنل ۹۰۰×۷۲۰×۱۸ با بوم چپ ۳۰۰، جداکننده ۲۰، بوم راست ۵۸۰ و لاینر عمودی ۶۰۰ در بوم راست',
    templateType: 'FACE_CANVAS',
    displayCategory: 'ASYMMETRIC_PANEL',
    folderName: 'پنل نامتقارن',
    tags: ['نامتقارن', 'لاینر', 'KS05'],
    isExperimental: true,
    dimensionsSummaryMm: '900×720×18',
    buildRow: (studioRowId = 'ks05-asymmetric-panel') => ({
      studioRowId,
      label: 'پنل نامتقارن (KS05)',
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        productCategory: 'PANEL',
        partName: 'پنل نامتقارن',
        widthMm: 900,
        heightMm: 720,
        thicknessMm: 18,
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
        finish: 'POLYURETHANE',
        grainDirection: 'NONE',
        surface: {
          faceCanvas: {
            faceId: 'ks05-front',
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: false,
            split: 'HORIZONTAL',
            dividerMm: 20,
            zones: [
              { id: 'ks05-left-300', size: { unit: 'MM', value: 300 }, profile: 'SHAKER', depthMm: 5 },
              { id: 'ks05-right-580', size: { unit: 'MM', value: 580 }, profile: 'FLAT' },
            ],
          },
          surfaceElements: [
            {
              id: 'ks05-right-liner',
              kind: 'LIGHT_LINER',
              variant: 'recessed',
              orientation: 'VERTICAL',
              refEdge: 'LEFT',
              offsetMm: 600,
              widthMm: 14,
              depthMm: 6,
              spanMode: 'MARGINED',
              startMarginMm: 60,
              endMarginMm: 60,
            },
          ],
        },
      },
    }),
  },
  {
    code: 'KS06',
    nameFa: 'نمای فیلت‌دار',
    descriptionFa: 'پنل ۸۰۰×۴۰۰×۱۸ با فقط دو گوشهٔ بالایی R۴۰ و دو گوشهٔ پایین قائم',
    templateType: 'FACE_CANVAS',
    displayCategory: 'FILLETED_EDGE',
    folderName: 'لبه فیلت‌دار',
    tags: ['فیلت', 'گوشه گرد', 'KS06'],
    isExperimental: true,
    dimensionsSummaryMm: '800×400×18',
    buildRow: (studioRowId = 'ks06-filleted-panel') => ({
      studioRowId,
      label: 'نمای فیلت‌دار (KS06)',
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        productCategory: 'PANEL',
        partName: 'نمای فیلت‌دار',
        widthMm: 800,
        heightMm: 400,
        thicknessMm: 18,
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
        finish: 'POLYURETHANE',
        grainDirection: 'NONE',
        surface: {
          faceFeatures: [
            { id: 'ks06-fillet-tl', kind: 'CORNER_FILLET', corner: 'TL', radiusMm: 40 },
            { id: 'ks06-fillet-tr', kind: 'CORNER_FILLET', corner: 'TR', radiusMm: 40 },
          ],
        },
      },
    }),
  },
  {
    code: 'KS07',
    nameFa: 'پنل پشت تأسیسات',
    descriptionFa: 'پنل ۱۲۰۰×۶۰۰×۱۸ با سوراخ عبوری قطر ۶۰ در (۱۵۰، ۱۲۰) و بازشوی ۱۴۰×۸۰ در (۷۵۰، ۱۲۰)',
    templateType: 'FACE_CANVAS',
    displayCategory: 'UTILITY_PANEL',
    folderName: 'پنل تأسیسات',
    tags: ['تأسیسات', 'سوراخ', 'بازشو', 'KS07'],
    isExperimental: true,
    dimensionsSummaryMm: '1200×600×18',
    buildRow: (studioRowId = 'ks07-utility-panel') => ({
      studioRowId,
      label: 'پنل پشت تأسیسات (KS07)',
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        productCategory: 'PANEL',
        partName: 'پنل پشت تأسیسات',
        widthMm: 1200,
        heightMm: 600,
        thicknessMm: 18,
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
        finish: 'RAW',
        grainDirection: 'NONE',
        surface: {
          faceFeatures: [
            {
              id: 'ks07-pipe-hole',
              kind: 'CIRCULAR_HOLE',
              refEdgeX: 'LEFT',
              refEdgeY: 'BOTTOM',
              xMm: 150,
              yMm: 120,
              diameterMm: 60,
              face: 'FRONT',
              through: true,
              purpose: 'PIPE',
            },
            {
              id: 'ks07-service-cutout',
              kind: 'RECT_CUTOUT',
              refEdgeX: 'LEFT',
              refEdgeY: 'BOTTOM',
              xMm: 750,
              yMm: 120,
              centered: false,
              widthMm: 140,
              heightMm: 80,
              cornerRadiusMm: 0,
              face: 'FRONT',
              through: true,
              purpose: 'OUTLET',
            },
          ],
        },
      },
    }),
  },
  {
    code: 'KS08',
    nameFa: 'ستون عمودی چهاروجه',
    descriptionFa: 'ستون مقطع خارجی ۳۰۰×۳۰۰، ارتفاع ۲۴۰۰، ورق ۱۸، چهار وجه با فارسی قائم و دو قید داخلی و یک وجه شیاردار',
    templateType: 'COLUMN_PRESET',
    displayCategory: 'VERTICAL_COLUMN',
    folderName: 'ستون عمودی',
    tags: ['ستون', 'عمودی', 'فارسی', 'KS08'],
    isExperimental: true,
    dimensionsSummaryMm: '300×300×2400',
    buildRow: (studioRowId = 'ks08-vertical-column') => ({
      studioRowId,
      label: 'ستون عمودی چهاروجه (KS08)',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        partName: 'ستون عمودی چهاروجه',
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
        finish: 'POLYURETHANE',
        platesConfig: {
          heightMode: 'FIXED_TOTAL_HEIGHT',
          bulkheadLayoutMode: 'MANUAL',
          bulkheadItems: [
            { id: 'ks08-bh-1', anchor: 'FROM_BOTTOM', zMm: 600, clearanceMm: 0.5 },
            { id: 'ks08-bh-2', anchor: 'FROM_BOTTOM', zMm: 1800, clearanceMm: 0.5 },
          ],
        },
        columnSpec: {
          kind: 'STAVE_CHAIN',
          axisOrientation: 'VERTICAL',
          dimensionBasis: 'ASSEMBLY_OUTER',
          widthDistribution: 'EQUAL_SPLIT',
          form: 'BOX_4',
          outerWidthMm: 300,
          outerDepthMm: 300,
          heightMm: 2400,
          thicknessMm: 18,
          closedLoop: true,
          generateBulkheads: false,
          staves: [
            {
              id: 'ks08-f1',
              label: 'وجه جلو (شیاردار)',
              quantity: 1,
              widthMm: 300,
              heightMm: 2400,
              thicknessMm: 18,
              role: 'VISIBLE_FACADE',
              miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
              surface: {
                machiningOperations: [
                  {
                    id: 'ks08-f1-flute',
                    kind: 'FLUTED',
                    orientation: 'VERTICAL',
                    lineCount: 10,
                    pitchMm: 20,
                    grooveWidthMm: 6,
                    depthMm: 5,
                    margins: { top: 20, bottom: 20, left: 30, right: 30 },
                  },
                ],
              },
            },
            {
              id: 'ks08-f2',
              label: 'وجه راست',
              quantity: 1,
              widthMm: 300,
              heightMm: 2400,
              thicknessMm: 18,
              role: 'VISIBLE_FACADE',
              jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
              miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
            },
            {
              id: 'ks08-f3',
              label: 'وجه پشت',
              quantity: 1,
              widthMm: 300,
              heightMm: 2400,
              thicknessMm: 18,
              role: 'VISIBLE_FACADE',
              jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
              miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
            },
            {
              id: 'ks08-f4',
              label: 'وجه چپ',
              quantity: 1,
              widthMm: 300,
              heightMm: 2400,
              thicknessMm: 18,
              role: 'VISIBLE_FACADE',
              jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
              miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
            },
          ],
        },
      },
    }),
  },
  {
    code: 'KS09',
    nameFa: 'تیرک افقی دکور',
    descriptionFa: 'تیرک افقی مقطع ۲۵۰×۲۰۰، طول محوری ۱۸۰۰، ۴ وجه، دو قید در ۳۰۰ و ۱۵۰۰، وجه زیرین قابل انتخاب',
    templateType: 'COLUMN_PRESET',
    displayCategory: 'HORIZONTAL_BEAM',
    folderName: 'ستون افقی',
    tags: ['تیرک', 'افقی', 'دکور', 'KS09'],
    isExperimental: true,
    dimensionsSummaryMm: '250×200×1800',
    buildRow: (studioRowId = 'ks09-horizontal-beam') => ({
      studioRowId,
      label: 'تیرک افقی دکور (KS09)',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        partName: 'تیرک افقی دکور',
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
        finish: 'POLYURETHANE',
        platesConfig: {
          heightMode: 'FIXED_TOTAL_HEIGHT',
          bulkheadLayoutMode: 'MANUAL',
          bulkheadItems: [
            { id: 'ks09-bh-300', anchor: 'FROM_BOTTOM', zMm: 300, clearanceMm: 0.5 },
            { id: 'ks09-bh-1500', anchor: 'FROM_BOTTOM', zMm: 1500, clearanceMm: 0.5 },
          ],
        },
        columnSpec: {
          kind: 'STAVE_CHAIN',
          axisOrientation: 'HORIZONTAL',
          dimensionBasis: 'ASSEMBLY_OUTER',
          widthDistribution: 'AUTO_FROM_FORM',
          form: 'BOX_4',
          outerWidthMm: 250,
          outerDepthMm: 200,
          heightMm: 1800,
          thicknessMm: 18,
          closedLoop: true,
          generateBulkheads: false,
          staves: [
            {
              id: 'ks09-face-front',
              label: 'وجه نما',
              quantity: 1,
              widthMm: 250,
              heightMm: 1800,
              thicknessMm: 18,
              role: 'VISIBLE_FACADE',
              grainDirection: 'LENGTHWISE',
              miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
            },
            {
              id: 'ks09-face-bottom',
              label: 'وجه زیرین',
              quantity: 1,
              widthMm: 200,
              heightMm: 1800,
              thicknessMm: 18,
              role: 'VISIBLE_FACADE',
              grainDirection: 'LENGTHWISE',
              jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
              miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
            },
            {
              id: 'ks09-face-back',
              label: 'وجه پشت',
              quantity: 1,
              widthMm: 250,
              heightMm: 1800,
              thicknessMm: 18,
              role: 'VISIBLE_FACADE',
              grainDirection: 'LENGTHWISE',
              jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
              miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
            },
            {
              id: 'ks09-face-top',
              label: 'وجه بالا',
              quantity: 1,
              widthMm: 200,
              heightMm: 1800,
              thicknessMm: 18,
              role: 'VISIBLE_FACADE',
              grainDirection: 'LENGTHWISE',
              jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
              miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
            },
          ],
        },
      },
    }),
  },
  {
    code: 'KS10',
    nameFa: 'بدنهٔ مرجع کتابخانه',
    descriptionFa: 'بدنهٔ ۱۲۰۰×۴۵۰×۹۰۰ با دو دیوارهٔ تمام‌قد ۱۸، سقف و کف بین دیواره‌ها و دو طبقهٔ عمق ۴۲۰',
    templateType: 'PARAMETRIC_ASSEMBLY',
    displayCategory: 'DECOR',
    folderName: 'کتابخانه و بدنه',
    tags: ['بدنه', 'کتابخانه', 'مرجع', 'KS10'],
    isExperimental: true,
    dimensionsSummaryMm: '1200×450×900',
    buildRow: (studioRowId = 'ks10-reference-carcass') => ({
      studioRowId,
      label: 'بدنهٔ مرجع کتابخانه (KS10)',
      quantity: 1,
      kind: 'PARAMETRIC_ASSEMBLY',
      spec: createCarcassAssemblySpec({
        partName: 'بدنهٔ مرجع کتابخانه',
        lengthMm: 1200,
        depthMm: 450,
        heightMm: 900,
        leftWallThicknessMm: 18,
        rightWallThicknessMm: 18,
        topPanelThicknessMm: 18,
        bottomPanelThicknessMm: 18,
        shelfThicknessMm: 18,
        shelfDepthMm: 420,
        shelfCount: 2,
        shelfClearancePerSideMm: 0,
        topBottomSpanMode: 'BETWEEN_SIDES',
        inheritThicknessesFromProject: true,
        backPanel: {
          mode: 'NONE',
          thicknessMm: 8,
          grooveEngagementMm: 6,
          setbackFromRearMm: 18,
          veneerOrientation: 'NONE',
          affectsOverallDepth: false,
          exteriorVisible: false,
        },
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
      }) as unknown as Record<string, unknown>,
    }),
  },
  {
    code: 'KS11',
    nameFa: 'کافی‌بار کلاسیک',
    descriptionFa: 'کافی‌بار ۲۰۰۰×۶۰۰×۲۴۰۰ با پشتی دکوراتیو، ۳ شلف ۱۸/۲۵/۳۶، ۲ کشو، درب شیشه‌خور، جاگیلاسی و لاینر',
    templateType: 'PARAMETRIC_ASSEMBLY',
    displayCategory: 'COFFEE_BAR',
    folderName: 'کافی‌بار',
    tags: ['کافی‌بار', 'کلاسیک', 'جاگیلاسی', 'KS11'],
    isExperimental: true,
    dimensionsSummaryMm: '2000×600×2400',
    buildRow: (studioRowId = 'ks11-classic-coffeebar') => {
      const built = buildParametricFurnitureAssembly({
        subKind: 'COFFEE_BAR',
        partName: 'کافی‌بار کلاسیک',
        totalLengthMm: 2000,
        totalDepthMm: 600,
        totalHeightMm: 2400,
        plinthHeightMm: 100,
        lowerHeightMm: 850,
        leftWall: { kind: 'SINGLE_LAYER', thicknessMm: 18, exteriorVisible: true, waterfall: false },
        rightWall: { kind: 'SINGLE_LAYER', thicknessMm: 18, exteriorVisible: true, waterfall: false },
        topStyle: { kind: 'RECTANGLE', thicknessMm: 18, fasciaHeightMm: 120 },
        back: { mode: 'DECORATIVE', thicknessMm: 18, grooveEngagementMm: 6, setbackFromRearMm: 18, exteriorVisible: true, doubleSided: false },
        lowerForm: 'DOOR_BASE',
        zones: [
          { id: 'z-left', kind: 'CABINET', widthMode: 'FLEX', weight: 1, front: 'GLASS_DOOR', leafCount: 2, drawerCount: 0, doorOuterGapMm: 2, doorCenterGapMm: 2, frameWidthMm: 60, glassClearanceMm: 2 },
          { id: 'z-right', kind: 'DRAWER_STACK', widthMode: 'FLEX', weight: 1, front: 'OPEN', leafCount: 1, drawerCount: 2, doorOuterGapMm: 2, doorCenterGapMm: 2, frameWidthMm: 60, glassClearanceMm: 2 },
        ],
        linerLocations: ['UNDER_SHELF'],
        dividers: [{ id: 'center-div', xMm: 982, thicknessMm: 18, bottomYMm: 950, topYMm: 2382 }],
        shelves: [
          { id: 'sh-1', kind: 'SHELF', elevationFromFloorMm: 1250, thicknessMm: 18, frontSetbackMm: 20, zoneId: 'z-left' },
          { id: 'sh-2', kind: 'SHELF', elevationFromFloorMm: 1600, thicknessMm: 25, frontSetbackMm: 20, zoneId: 'z-left' },
          { id: 'sh-3', kind: 'SHELF', elevationFromFloorMm: 1950, thicknessMm: 36, frontSetbackMm: 20, zoneId: 'z-right' },
        ],
        stemwareRacks: [
          { id: 'rack-1', mode: 'HARDWARE_ACCESSORY', widthMm: 360, depthMm: 240, heightMm: 32, railCount: 3, pitchMm: 90, slotWidthMm: 22, sku: 'HW-STEMWARE-360' },
        ],
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
      });
      return {
        studioRowId,
        label: 'کافی‌بار کلاسیک (KS11)',
        quantity: 1,
        kind: 'PARAMETRIC_ASSEMBLY',
        spec: built.spec as unknown as Record<string, unknown>,
      };
    },
  },
  {
    code: 'KS12',
    nameFa: 'کافی‌بار قوسی نامتقارن',
    descriptionFa: 'کافی‌بار ۲۲۰۰×۶۰۰×۲۴۰۰ با سمت چپ قوسی R۲۰۰، راست حجمی، پیشانی قوسی دهانه ۱۴۰۰ و خیز ۲۵۰',
    templateType: 'PARAMETRIC_ASSEMBLY',
    displayCategory: 'COFFEE_BAR',
    folderName: 'کافی‌بار',
    tags: ['کافی‌بار', 'قوسی', 'نامتقارن', 'KS12'],
    isExperimental: true,
    dimensionsSummaryMm: '2200×600×2400',
    buildRow: (studioRowId = 'ks12-curved-coffeebar') => {
      const built = buildParametricFurnitureAssembly({
        subKind: 'COFFEE_BAR',
        partName: 'کافی‌بار قوسی نامتقارن',
        totalLengthMm: 2200,
        totalDepthMm: 600,
        totalHeightMm: 2400,
        plinthHeightMm: 100,
        lowerHeightMm: 850,
        leftWall: { kind: 'CURVED', thicknessMm: 18, radiusMm: 200, exteriorVisible: true, waterfall: false },
        rightWall: { kind: 'VOLUMETRIC_COLUMN', thicknessMm: 18, columnWidthMm: 250, exteriorVisible: true, waterfall: false },
        topStyle: { kind: 'ARCH', thicknessMm: 18, fasciaHeightMm: 350, chordMm: 1400, sagittaMm: 250 },
        back: { mode: 'DECORATIVE', thicknessMm: 18, grooveEngagementMm: 6, setbackFromRearMm: 18, exteriorVisible: true, doubleSided: true },
        lowerForm: 'ARCH',
        zones: [
          { id: 'z-cabinet', kind: 'CABINET', widthMode: 'FLEX', weight: 1, front: 'DOOR', leafCount: 2, drawerCount: 0, doorOuterGapMm: 2, doorCenterGapMm: 2, frameWidthMm: 60, glassClearanceMm: 2 },
          { id: 'z-open', kind: 'OPEN', widthMode: 'FLEX', weight: 1, front: 'OPEN', leafCount: 1, drawerCount: 0, doorOuterGapMm: 2, doorCenterGapMm: 2, frameWidthMm: 60, glassClearanceMm: 2 },
        ],
        linerLocations: ['UNDER_ARCH'],
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
      });
      return {
        studioRowId,
        label: 'کافی‌بار قوسی نامتقارن (KS12)',
        quantity: 1,
        kind: 'PARAMETRIC_ASSEMBLY',
        spec: built.spec as unknown as Record<string, unknown>,
      };
    },
  },
  {
    code: 'KS13',
    nameFa: 'جزیرهٔ آشپزخانه',
    descriptionFa: 'جزیره صفحه ۲۲۰۰×۹۰۰×۳۶، ارتفاع نهایی ۹۰۰، پاخور ۱۰۰، پیش‌آمدگی ۵۰ چپ/راست، ۳۰ جلو، ۲۷۰ پشت',
    templateType: 'PARAMETRIC_ASSEMBLY',
    displayCategory: 'KITCHEN_ISLAND',
    folderName: 'جزیره آشپزخانه',
    tags: ['جزیره', 'آشپزخانه', 'پیش‌آمدگی', 'KS13'],
    isExperimental: true,
    dimensionsSummaryMm: '2200×900×900',
    buildRow: (studioRowId = 'ks13-kitchen-island') => {
      const built = buildParametricFurnitureAssembly({
        subKind: 'ISLAND',
        partName: 'جزیرهٔ آشپزخانه',
        totalLengthMm: 2200,
        totalDepthMm: 900,
        totalHeightMm: 900,
        plinthHeightMm: 100,
        lowerHeightMm: 764,
        countertop: {
          enabled: true,
          thicknessMm: 36,
          overhangLeftMm: 50,
          overhangRightMm: 50,
          overhangFrontMm: 30,
          overhangBackMm: 270,
        },
        leftWall: { kind: 'SINGLE_LAYER', thicknessMm: 18, exteriorVisible: true, waterfall: false },
        rightWall: { kind: 'SINGLE_LAYER', thicknessMm: 18, exteriorVisible: true, waterfall: false },
        topStyle: { kind: 'RECTANGLE', thicknessMm: 18, fasciaHeightMm: 100 },
        back: { mode: 'DECORATIVE', thicknessMm: 18, grooveEngagementMm: 6, setbackFromRearMm: 18, exteriorVisible: true, doubleSided: false },
        lowerForm: 'DOOR_BASE',
        zones: [
          { id: 'z-doors', kind: 'CABINET', widthMode: 'FLEX', weight: 1, front: 'DOOR', leafCount: 2, drawerCount: 0, doorOuterGapMm: 2, doorCenterGapMm: 2, frameWidthMm: 60, glassClearanceMm: 2 },
          { id: 'z-drawers', kind: 'DRAWER_STACK', widthMode: 'FLEX', weight: 1, front: 'OPEN', leafCount: 1, drawerCount: 3, doorOuterGapMm: 2, doorCenterGapMm: 2, frameWidthMm: 60, glassClearanceMm: 2 },
        ],
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
      });
      return {
        studioRowId,
        label: 'جزیرهٔ آشپزخانه (KS13)',
        quantity: 1,
        kind: 'PARAMETRIC_ASSEMBLY',
        spec: built.spec as unknown as Record<string, unknown>,
      };
    },
  },
  {
    code: 'KS14',
    nameFa: 'دکور باز با شلف و جاگیلاسی',
    descriptionFa: 'دکور ۱۴۰۰×۴۰۰×۲۱۰۰ بدون پشت، تقسیم‌کننده میانی، شلف‌ها در ۹۰۰ و ۱۴۰۰، جاگیلاسی ۳۶۰×۲۴۰×۳۲ و لاینر روکار',
    templateType: 'PARAMETRIC_ASSEMBLY',
    displayCategory: 'DECOR',
    folderName: 'دکور',
    tags: ['دکور', 'شلف', 'جاگیلاسی', 'KS14'],
    isExperimental: true,
    dimensionsSummaryMm: '1400×400×2100',
    buildRow: (studioRowId = 'ks14-open-decor') => {
      const built = buildParametricFurnitureAssembly({
        subKind: 'DECOR',
        partName: 'دکور باز با شلف و جاگیلاسی',
        totalLengthMm: 1400,
        totalDepthMm: 400,
        totalHeightMm: 2100,
        plinthHeightMm: 0,
        lowerHeightMm: 800,
        leftWall: { kind: 'SINGLE_LAYER', thicknessMm: 18, exteriorVisible: true, waterfall: false },
        rightWall: { kind: 'SINGLE_LAYER', thicknessMm: 18, exteriorVisible: true, waterfall: false },
        topStyle: { kind: 'RECTANGLE', thicknessMm: 18, fasciaHeightMm: 100 },
        back: { mode: 'NONE', thicknessMm: 18, grooveEngagementMm: 6, setbackFromRearMm: 18, exteriorVisible: false, doubleSided: false },
        lowerForm: 'FLOOR_TO_TOP_DECOR',
        zones: [
          { id: 'bay-left', kind: 'SHELF_BAY', widthMode: 'FLEX', weight: 1, front: 'OPEN', leafCount: 1, drawerCount: 0, doorOuterGapMm: 2, doorCenterGapMm: 2, frameWidthMm: 60, glassClearanceMm: 2 },
          { id: 'bay-right', kind: 'SHELF_BAY', widthMode: 'FLEX', weight: 1, front: 'OPEN', leafCount: 1, drawerCount: 0, doorOuterGapMm: 2, doorCenterGapMm: 2, frameWidthMm: 60, glassClearanceMm: 2 },
        ],
        dividers: [{ id: 'mid-div', xMm: 682, thicknessMm: 18, bottomYMm: 18, topYMm: 2082 }],
        shelves: [
          { id: 'sh-l-900', kind: 'SHELF', elevationFromFloorMm: 900, thicknessMm: 18, frontSetbackMm: 0, zoneId: 'bay-left' },
          { id: 'sh-r-1400', kind: 'SHELF', elevationFromFloorMm: 1400, thicknessMm: 18, frontSetbackMm: 0, zoneId: 'bay-right' },
        ],
        stemwareRacks: [
          { id: 'hw-rack-1', mode: 'HARDWARE_ACCESSORY', widthMm: 360, depthMm: 240, heightMm: 32, railCount: 3, pitchMm: 90, slotWidthMm: 22, sku: 'HW-STEMWARE-360' },
        ],
        materialId: EXP_MAT_18,
        materialType: EXP_MAT_18_NAME,
      });
      // Add 1 surface LIGHT_LINER on side-left
      const leftWall = built.spec.parts.find(p => p.partId === 'part-side-left');
      if (leftWall) {
        leftWall.faces.FRONT = {
          faceId: 'part-side-left-front',
          surface: {
            surfaceElements: [
              {
                id: 'ks14-surface-liner',
                kind: 'LIGHT_LINER',
                variant: 'surface',
                orientation: 'VERTICAL',
                refEdge: 'LEFT',
                offsetMm: 20,
                widthMm: 14,
                depthMm: 0,
                spanMode: 'MARGINED',
                startMarginMm: 100,
                endMarginMm: 100,
              },
            ],
          },
        };
      }
      return {
        studioRowId,
        label: 'دکور باز با شلف و جاگیلاسی (KS14)',
        quantity: 1,
        kind: 'PARAMETRIC_ASSEMBLY',
        spec: built.spec as unknown as Record<string, unknown>,
      };
    },
  },
  {
    code: 'KS15',
    nameFa: 'تاج سه‌پله ۱۰ سانت (۱۵ متر)',
    descriptionFa: 'تاج کلاسیک/نئوکلاسیک با پروفیل سه‌پله روی شاخه‌های ۲۴۰۰ میلی‌متری',
    templateType: 'TRIM_STYLE',
    displayCategory: 'LINEAR_TRIM',
    folderName: 'تاج و پاخور',
    tags: ['تاج', 'سه‌پله', 'KS15'],
    isExperimental: true,
    dimensionsSummaryMm: '15000×100×18',
    buildRow: (studioRowId = 'ks15-crown-3step') => ({
      studioRowId,
      label: 'تاج سه‌پله ۱۰ سانت (KS15)',
      quantity: 1,
      kind: 'LINEAR_TRIM',
      spec: {
        schemaVersion: 1,
        trimCategory: 'CROWN',
        coatingMode: 'POLYURETHANE',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: 15000,
        preferredStickLengthMm: 2400,
        mainBody: {
          heightBasis: 'MAIN_BODY',
          heightMm: 100,
          thicknessMm: 18,
          profile: 'THREE_STEP',
          profileDepthMm: 9,
        },
        topCap: { mode: 'NONE' },
        backer: { mode: 'NONE' },
        underCrown: { mode: 'NONE' },
      },
    }),
  },
  {
    code: 'KS16',
    nameFa: 'تاج کلاسیک روتاجی‌دوبل ۳۲ میل',
    descriptionFa: 'بدنه ۱۰ سانت سه‌پله + روتاجی دوبل ۳۲ میل تیغه کلاسیک + پشت‌تاجی فارسی + آفست ۲۰- میلی‌متر',
    templateType: 'TRIM_STYLE',
    displayCategory: 'LINEAR_TRIM',
    folderName: 'تاج و پاخور',
    tags: ['تاج', 'روتاجی', 'دوبل', 'KS16'],
    isExperimental: true,
    dimensionsSummaryMm: '6000×132×60',
    buildRow: (studioRowId = 'ks16-crown-doubled') => ({
      studioRowId,
      label: 'تاج کلاسیک روتاجی‌دوبل (KS16)',
      quantity: 1,
      kind: 'LINEAR_TRIM',
      spec: {
        schemaVersion: 1,
        trimCategory: 'CROWN',
        coatingMode: 'POLYURETHANE',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: 6000,
        preferredStickLengthMm: 2400,
        setbackFromUnitFrontMm: -20,
        mainBody: {
          heightBasis: 'MAIN_BODY',
          heightMm: 100,
          thicknessMm: 18,
          profile: 'THREE_STEP',
          profileDepthMm: 9,
        },
        topCap: {
          mode: 'DOUBLED_PROCESSED',
          depthMm: 60,
          overhangFrontMm: 22,
          thicknessMm: 16,
          profile: 'CLASSIC_BIT',
          doubling: { mode: 'FULL_LAMINATION', layerCount: 2, backLayerThicknessMm: 16, laminationTrimOversizeMm: 5 },
        },
        backer: { mode: 'MITER_45', widthMm: 45, thicknessMm: 16, visibleToFinish: false },
        underCrown: { mode: 'NONE' },
      },
    }),
  },
  {
    code: 'KS17',
    nameFa: 'تاج ممبران وکیوم PVC',
    descriptionFa: 'تاج ممبران با روتاجی جداگانه بول‌نوز جهت پرس وکیوم مجزا پیش از مونتاژ',
    templateType: 'TRIM_STYLE',
    displayCategory: 'LINEAR_TRIM',
    folderName: 'تاج و پاخور',
    tags: ['تاج', 'وکیوم', 'ممبران', 'KS17'],
    isExperimental: true,
    dimensionsSummaryMm: '4800×118×55',
    buildRow: (studioRowId = 'ks17-crown-vacuum') => ({
      studioRowId,
      label: 'تاج ممبران وکیوم (KS17)',
      quantity: 1,
      kind: 'LINEAR_TRIM',
      spec: {
        schemaVersion: 1,
        trimCategory: 'CROWN',
        coatingMode: 'PVC_MEMBRANE',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: 4800,
        preferredStickLengthMm: 2300,
        mainBody: { heightMm: 100, thicknessMm: 18, profile: 'TWO_STEP', profileDepthMm: 6 },
        topCap: { mode: 'SEPARATE_GLUED', depthMm: 55, overhangFrontMm: 18, thicknessMm: 18, profile: 'BULLNOSE' },
      },
    }),
  },
  {
    code: 'KS18',
    nameFa: 'پاخور دوبل لبه‌ای + لاینر + نوار آب‌بند',
    descriptionFa: 'پاخور ۱۰۰ میلی‌متری با تریشه دوبل لبه بالا، شیار لاینر توکار و نوار ژله‌ای آب‌بندی کف',
    templateType: 'TRIM_STYLE',
    displayCategory: 'LINEAR_TRIM',
    folderName: 'تاج و پاخور',
    tags: ['پاخور', 'لاینر', 'آب‌بند', 'KS18'],
    isExperimental: true,
    dimensionsSummaryMm: '4800×100×36',
    buildRow: (studioRowId = 'ks18-plinth-liner') => ({
      studioRowId,
      label: 'پاخور دوبل و لاینر (KS18)',
      quantity: 1,
      kind: 'LINEAR_TRIM',
      spec: {
        schemaVersion: 1,
        trimCategory: 'PLINTH',
        coatingMode: 'POLYURETHANE',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: 4800,
        preferredStickLengthMm: 2400,
        mainBody: {
          heightMm: 100,
          thicknessMm: 18,
          profile: 'FLAT',
          doubling: { mode: 'EDGE_STRIP', edgeStripWidthMm: 40, edgeStripEdges: ['TOP'] },
        },
        linerChannel: {
          enabled: true,
          mountMode: 'RECESSED',
          sectionKind: 'STRAIGHT',
          widthMm: 14,
          depthMm: 9,
          anchorRef: 'TOP',
          offsetMm: 16,
          endMarginMm: 40,
          seamContinuous: true,
        },
        plinthWaterproofSeal: true,
      },
    }),
  },
  {
    code: 'KS19',
    nameFa: 'زیرچراغی تریشه‌ای ۵ سانت طرح‌دار',
    descriptionFa: 'زیرچراغی کلاسیک آویز زیر کابینت هوایی با پروفیل دوپله و پشت‌کار فارسی',
    templateType: 'TRIM_STYLE',
    displayCategory: 'LINEAR_TRIM',
    folderName: 'تاج و پاخور',
    tags: ['زیرچراغی', 'تریشه', 'KS19'],
    isExperimental: true,
    dimensionsSummaryMm: '3600×50×16',
    buildRow: (studioRowId = 'ks19-underlight-strip') => ({
      studioRowId,
      label: 'زیرچراغی تریشه‌ای ۵ سانت (KS19)',
      quantity: 1,
      kind: 'LINEAR_TRIM',
      spec: {
        schemaVersion: 1,
        trimCategory: 'UNDER_LIGHT_STRIP',
        coatingMode: 'POLYURETHANE',
        underLightOrientation: 'VERTICAL_APRON',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: 3600,
        preferredStickLengthMm: 2400,
        mainBody: { heightMm: 50, thicknessMm: 16, profile: 'TWO_STEP', profileDepthMm: 6 },
        backer: { mode: 'MITER_45', widthMm: 35, thicknessMm: 16, visibleToFinish: true },
      },
    }),
  },
  {
    code: 'KS20',
    nameFa: 'زیرچراغی کفی‌پوش لاینر فلت دوپله',
    descriptionFa: 'پنل تمام‌عمق زیر کابینت هوایی با کانال لاینر فلت هم‌سطح، پیوستگی درز و سوراخ خروج سیم',
    templateType: 'TRIM_STYLE',
    displayCategory: 'LINEAR_TRIM',
    folderName: 'تاج و پاخور',
    tags: ['زیرچراغی', 'کفی‌پوش', 'لاینر', 'KS20'],
    isExperimental: true,
    dimensionsSummaryMm: '4200×320×18',
    buildRow: (studioRowId = 'ks20-underlight-cover') => ({
      studioRowId,
      label: 'زیرچراغی کفی‌پوش لاینر فلت (KS20)',
      quantity: 1,
      kind: 'LINEAR_TRIM',
      spec: {
        schemaVersion: 1,
        trimCategory: 'UNDER_LIGHT_COVER',
        coatingMode: 'POLYURETHANE',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: 4200,
        preferredStickLengthMm: 2400,
        coverPanel: {
          depthMm: 320,
          thicknessMm: 18,
          frontFlushMode: 'FLUSH_CARCASS',
          backClearanceMm: 0,
          frontReturnLipMm: 0,
          frontReturnJoin: 'NONE',
        },
        linerChannel: {
          enabled: true,
          mountMode: 'RECESSED',
          sectionKind: 'FLANGED_FLUSH',
          widthMm: 17,
          depthMm: 10,
          flangeWidthMm: 24,
          flangeDepthMm: 2,
          anchorRef: 'FROM_FRONT',
          offsetMm: 75,
          endMarginMm: 40,
          seamContinuous: true,
          wireExitHole: { enabled: true, diameterMm: 10, side: 'RIGHT' },
        },
      },
    }),
  },
];

export function getKardoSampleDefinition(code: KardoSampleCode): KardoSampleDefinition {
  const found = KARDO_BUILT_IN_SAMPLES.find(s => s.code === code);
  if (!found) {
    throw new Error(`Unknown Kardo sample code: ${code}`);
  }
  return found;
}

export function buildKardoSampleRow(code: KardoSampleCode, studioRowId?: string): StudioRow {
  return getKardoSampleDefinition(code).buildRow(studioRowId);
}

/**
 * Generates a deterministic real-geometry SVG preview string for any KS01..KS14 sample.
 */
export function generateSampleSvgPreview(code: KardoSampleCode): string {
  const def = getKardoSampleDefinition(code);
  const row = def.buildRow(`preview-${code.toLowerCase()}`);
  const sp = row.spec as Record<string, unknown>;
  const r1 = (n: number) => Math.round(n * 10) / 10;

  let w = 600;
  let h = 900;
  let isHorizontalColumn = false;

  if (row.kind === 'FLAT_PANEL') {
    w = Number(sp.widthMm ?? 600);
    h = Number(sp.heightMm ?? 900);
  } else if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const od = sp.overallDimsMm as { lengthMm?: number; heightMm?: number } | undefined;
    w = Number(od?.lengthMm ?? 1200);
    h = Number(od?.heightMm ?? 900);
  } else if (row.kind === 'COLUMN') {
    const cs = sp.columnSpec as {
      outerWidthMm?: number;
      heightMm?: number;
      axisOrientation?: 'VERTICAL' | 'HORIZONTAL';
    } | undefined;
    isHorizontalColumn = cs?.axisOrientation === 'HORIZONTAL';
    const crossW = Number(cs?.outerWidthMm ?? 300);
    const axialH = Number(cs?.heightMm ?? 2400);
    w = isHorizontalColumn ? axialH : crossW;
    h = isHorizontalColumn ? crossW : axialH;
  }

  const padX = 8;
  const padTop = 6;
  const maxDrawW = 120 - padX * 2;
  const maxDrawH = 96;
  const scale = Math.min(maxDrawW / Math.max(w, 1), maxDrawH / Math.max(h, 1));
  const sw = Math.max(8, r1(w * scale));
  const sh = Math.max(8, r1(h * scale));
  const ox = r1((120 - sw) / 2);
  const oy = r1(padTop + (maxDrawH - sh) / 2);

  const elements: string[] = [];

  if (row.kind === 'FLAT_PANEL') {
    const surface = sp.surface as Record<string, unknown> | undefined;
    const features = Array.isArray(surface?.faceFeatures)
      ? (surface!.faceFeatures as Array<Record<string, unknown>>)
      : [];
    const machiningOps = Array.isArray(surface?.machiningOperations)
      ? (surface!.machiningOperations as Array<Record<string, unknown>>)
      : [];
    const surfaceElements = Array.isArray(surface?.surfaceElements)
      ? (surface!.surfaceElements as Array<Record<string, unknown>>)
      : [];
    const canvas = (surface?.faceCanvas ?? sp.canvas) as Record<string, unknown> | undefined;

    // 1. Outer contour (supports CORNER_FILLET / CORNER_CHAMFER / CORNER_NOTCH_L or plain rect)
    const cornerMods = features.filter(
      f => f.kind === 'CORNER_FILLET' || f.kind === 'CORNER_CHAMFER' || f.kind === 'CORNER_NOTCH_L',
    );
    if (cornerMods.length > 0) {
      const getCornerR = (corner: string) => {
        const m = cornerMods.find(c => c.corner === corner);
        if (!m) return { dx: 0, dy: 0, kind: 'SHARP' };
        if (m.kind === 'CORNER_FILLET') {
          const rad = Math.min(Number(m.radiusMm ?? 0) * scale, sw / 2, sh / 2);
          return { dx: rad, dy: rad, kind: 'FILLET' };
        }
        if (m.kind === 'CORNER_CHAMFER') {
          return {
            dx: Math.min(Number(m.dxMm ?? 0) * scale, sw / 2),
            dy: Math.min(Number(m.dyMm ?? 0) * scale, sh / 2),
            kind: 'CHAMFER',
          };
        }
        return {
          dx: Math.min(Number(m.notchWidthMm ?? 0) * scale, sw / 2),
          dy: Math.min(Number(m.notchHeightMm ?? 0) * scale, sh / 2),
          kind: 'NOTCH',
        };
      };
      const tl = getCornerR('TL');
      const tr = getCornerR('TR');
      const br = getCornerR('BR');
      const bl = getCornerR('BL');
      const x0 = ox;
      const y0 = oy;
      const x1 = r1(ox + sw);
      const y1 = r1(oy + sh);

      const segs: string[] = [`M ${r1(x0 + tl.dx)} ${y0}`];
      // Top edge -> TR
      segs.push(`L ${r1(x1 - tr.dx)} ${y0}`);
      if (tr.dx > 0) {
        if (tr.kind === 'FILLET') segs.push(`A ${r1(tr.dx)} ${r1(tr.dy)} 0 0 1 ${x1} ${r1(y0 + tr.dy)}`);
        else if (tr.kind === 'NOTCH') segs.push(`L ${r1(x1 - tr.dx)} ${r1(y0 + tr.dy)} L ${x1} ${r1(y0 + tr.dy)}`);
        else segs.push(`L ${x1} ${r1(y0 + tr.dy)}`);
      }
      // Right edge -> BR
      segs.push(`L ${x1} ${r1(y1 - br.dy)}`);
      if (br.dx > 0) {
        if (br.kind === 'FILLET') segs.push(`A ${r1(br.dx)} ${r1(br.dy)} 0 0 1 ${r1(x1 - br.dx)} ${y1}`);
        else if (br.kind === 'NOTCH') segs.push(`L ${r1(x1 - br.dx)} ${r1(y1 - br.dy)} L ${r1(x1 - br.dx)} ${y1}`);
        else segs.push(`L ${r1(x1 - br.dx)} ${y1}`);
      }
      // Bottom edge -> BL
      segs.push(`L ${r1(x0 + bl.dx)} ${y1}`);
      if (bl.dx > 0) {
        if (bl.kind === 'FILLET') segs.push(`A ${r1(bl.dx)} ${r1(bl.dy)} 0 0 1 ${x0} ${r1(y1 - bl.dy)}`);
        else if (bl.kind === 'NOTCH') segs.push(`L ${r1(x0 + bl.dx)} ${r1(y1 - bl.dy)} L ${x0} ${r1(y1 - bl.dy)}`);
        else segs.push(`L ${x0} ${r1(y1 - bl.dy)}`);
      }
      // Left edge -> TL
      segs.push(`L ${x0} ${r1(y0 + tl.dy)}`);
      if (tl.dx > 0) {
        if (tl.kind === 'FILLET') segs.push(`A ${r1(tl.dx)} ${r1(tl.dy)} 0 0 1 ${r1(x0 + tl.dx)} ${y0}`);
        else if (tl.kind === 'NOTCH') segs.push(`L ${r1(x0 + tl.dx)} ${r1(y0 + tl.dy)} L ${r1(x0 + tl.dx)} ${y0}`);
        else segs.push(`L ${r1(x0 + tl.dx)} ${y0}`);
      }
      segs.push('Z');
      elements.push(`<path d="${segs.join(' ')}" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="1.6"/>`);

      // Subtle corner radius center markers for fillets
      for (const cm of cornerMods) {
        if (cm.kind === 'CORNER_FILLET') {
          const rad = Math.min(Number(cm.radiusMm ?? 0) * scale, sw / 2, sh / 2);
          const cx = cm.corner === 'TL' || cm.corner === 'BL' ? r1(x0 + rad) : r1(x1 - rad);
          const cy = cm.corner === 'TL' || cm.corner === 'TR' ? r1(y0 + rad) : r1(y1 - rad);
          elements.push(`<circle cx="${cx}" cy="${cy}" r="1.4" fill="currentColor" fill-opacity="0.55"/>`);
        }
      }
    } else {
      elements.push(`<rect x="${ox}" y="${oy}" width="${sw}" height="${sh}" fill="currentColor" fill-opacity="0.05" stroke="currentColor" stroke-width="1.6"/>`);
    }

    // 2. FaceCanvas zones & margins
    if (canvas) {
      const m = (canvas.margins ?? {}) as Record<string, number>;
      const mL = Number(m.left ?? 0) * scale;
      const mR = Number(m.right ?? 0) * scale;
      const mT = Number(m.top ?? 0) * scale;
      const mB = Number(m.bottom ?? 0) * scale;
      const innerX = r1(ox + mL);
      const innerY = r1(oy + mT);
      const innerW = r1(Math.max(2, sw - mL - mR));
      const innerH = r1(Math.max(2, sh - mT - mB));
      if (mL > 0 || mR > 0 || mT > 0 || mB > 0) {
        elements.push(`<rect x="${innerX}" y="${innerY}" width="${innerW}" height="${innerH}" fill="none" stroke="currentColor" stroke-width="0.9" stroke-opacity="0.55"/>`);
      }

      const zones = Array.isArray(canvas.zones) ? (canvas.zones as Array<Record<string, unknown>>) : [];
      const split = String(canvas.split ?? 'VERTICAL');
      const dividerPx = Number(canvas.dividerMm ?? 0) * scale;
      if (zones.length > 1) {
        const totalDiv = dividerPx * (zones.length - 1);
        const totalAxis = (split === 'HORIZONTAL' ? innerW : innerH) - totalDiv;
        const fixedSum = zones
          .filter(z => (z.size as Record<string, unknown> | undefined)?.unit === 'MM')
          .reduce((acc, z) => acc + Number((z.size as Record<string, unknown>).value ?? 0) * scale, 0);
        const flexWeightSum = zones
          .filter(z => (z.size as Record<string, unknown> | undefined)?.unit !== 'MM')
          .reduce((acc, z) => acc + Number((z.size as Record<string, unknown> | undefined)?.weight ?? 1), 0);
        const flexAvail = Math.max(0, totalAxis - fixedSum);
        let cursor = split === 'HORIZONTAL' ? innerX : innerY;
        for (let zi = 0; zi < zones.length; zi++) {
          const z = zones[zi]!;
          const sz = z.size as Record<string, unknown> | undefined;
          const zSpan = sz?.unit === 'MM'
            ? Number(sz.value ?? 0) * scale
            : flexWeightSum > 0
              ? flexAvail * (Number(sz?.weight ?? 1) / flexWeightSum)
              : totalAxis / zones.length;
          const zx = split === 'HORIZONTAL' ? r1(cursor) : innerX;
          const zy = split === 'HORIZONTAL' ? innerY : r1(cursor);
          const zw = split === 'HORIZONTAL' ? r1(zSpan) : innerW;
          const zh = split === 'HORIZONTAL' ? innerH : r1(zSpan);
          elements.push(`<rect x="${zx}" y="${zy}" width="${zw}" height="${zh}" fill="none" stroke="currentColor" stroke-width="0.9" stroke-opacity="0.7"/>`);
          if (z.profile === 'SHAKER') {
            const ins = Math.min(4.5, zw * 0.16, zh * 0.16);
            elements.push(`<rect x="${r1(zx + ins)}" y="${r1(zy + ins)}" width="${r1(zw - ins * 2)}" height="${r1(zh - ins * 2)}" fill="currentColor" fill-opacity="0.08" stroke="currentColor" stroke-width="0.8"/>`);
          }
          cursor += zSpan + dividerPx;
        }
      } else if (sp.grainDirection === 'LENGTHWISE') {
        const gx = r1(ox + sw / 2);
        elements.push(`<line x1="${gx}" y1="${r1(oy + Math.max(4, mT + 4))}" x2="${gx}" y2="${r1(oy + sh - Math.max(4, mB + 4))}" stroke="currentColor" stroke-width="0.7" stroke-dasharray="2.5 2" stroke-opacity="0.45"/>`);
      }
    }

    // 3. Machining operations (DOOR_FRAME, FLUTED)
    for (const op of machiningOps) {
      if (op.kind === 'DOOR_FRAME') {
        const m = (op.margins ?? {}) as Record<string, number>;
        const fw = Number(op.frameWidthMm ?? m.left ?? 60);
        const ix = r1(ox + Number(m.left ?? fw) * scale);
        const iy = r1(oy + Number(m.top ?? fw) * scale);
        const iw = r1(Math.max(4, (w - Number(m.left ?? fw) - Number(m.right ?? fw)) * scale));
        const ih = r1(Math.max(4, (h - Number(m.top ?? fw) - Number(m.bottom ?? fw)) * scale));
        elements.push(`<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="currentColor" fill-opacity="0.08" stroke="currentColor" stroke-width="1.1"/>`);
        // Corner join lines
        elements.push(`<line x1="${ox}" y1="${oy}" x2="${ix}" y2="${iy}" stroke="currentColor" stroke-width="0.6" stroke-opacity="0.45"/>`);
        elements.push(`<line x1="${r1(ox + sw)}" y1="${oy}" x2="${r1(ix + iw)}" y2="${iy}" stroke="currentColor" stroke-width="0.6" stroke-opacity="0.45"/>`);
        elements.push(`<line x1="${ox}" y1="${r1(oy + sh)}" x2="${ix}" y2="${r1(iy + ih)}" stroke="currentColor" stroke-width="0.6" stroke-opacity="0.45"/>`);
        elements.push(`<line x1="${r1(ox + sw)}" y1="${r1(oy + sh)}" x2="${r1(ix + iw)}" y2="${r1(iy + ih)}" stroke="currentColor" stroke-width="0.6" stroke-opacity="0.45"/>`);
      } else if (op.kind === 'FLUTED') {
        const m = (op.margins ?? {}) as Record<string, number>;
        const lineCount = Math.max(1, Number(op.lineCount ?? 10));
        const pitchMm = Number(op.pitchMm ?? 20);
        const firstCenterMm = Number(op.firstCenterMm ?? 30);
        const isVert = op.orientation !== 'HORIZONTAL';
        const yTop = r1(oy + Number(m.top ?? 0) * scale);
        const yBot = r1(oy + sh - Number(m.bottom ?? 0) * scale);
        const xLeft = r1(ox + Number(m.left ?? 0) * scale);
        const xRight = r1(ox + sw - Number(m.right ?? 0) * scale);
        for (let i = 0; i < lineCount; i++) {
          const offset = (firstCenterMm + i * pitchMm) * scale;
          if (isVert) {
            const lx = r1(ox + offset);
            if (lx > ox && lx < ox + sw) {
              elements.push(`<line x1="${lx}" y1="${yTop}" x2="${lx}" y2="${yBot}" stroke="currentColor" stroke-width="0.7" stroke-opacity="0.75"/>`);
            }
          } else {
            const ly = r1(oy + offset);
            if (ly > oy && ly < oy + sh) {
              elements.push(`<line x1="${xLeft}" y1="${ly}" x2="${xRight}" y2="${ly}" stroke="currentColor" stroke-width="0.7" stroke-opacity="0.75"/>`);
            }
          }
        }
      }
    }

    // 4. Face features (CIRCULAR_HOLE, RECT_CUTOUT, WINDOW_OPENING)
    for (const feat of features) {
      if (feat.kind === 'CIRCULAR_HOLE') {
        const refX = feat.refEdgeX === 'RIGHT' ? w - Number(feat.xMm ?? 0) : Number(feat.xMm ?? 0);
        const refY = feat.refEdgeY === 'TOP' ? h - Number(feat.yMm ?? 0) : Number(feat.yMm ?? 0);
        const cx = r1(ox + refX * scale);
        const cy = r1(oy + sh - refY * scale);
        const rad = Math.max(2, r1((Number(feat.diameterMm ?? 40) / 2) * scale));
        elements.push(`<circle cx="${cx}" cy="${cy}" r="${rad}" fill="#ffffff" fill-opacity="0.85" stroke="currentColor" stroke-width="1.2"/>`);
        elements.push(`<line x1="${r1(cx - rad - 1.5)}" y1="${cy}" x2="${r1(cx + rad + 1.5)}" y2="${cy}" stroke="currentColor" stroke-width="0.6" stroke-opacity="0.6"/>`);
        elements.push(`<line x1="${cx}" y1="${r1(cy - rad - 1.5)}" x2="${cx}" y2="${r1(cy + rad + 1.5)}" stroke="currentColor" stroke-width="0.6" stroke-opacity="0.6"/>`);
      } else if (feat.kind === 'RECT_CUTOUT' || feat.kind === 'WINDOW_OPENING') {
        const fw = Number(feat.widthMm ?? 100);
        const fh = Number(feat.heightMm ?? 100);
        const rawX = feat.refEdgeX === 'RIGHT' ? w - Number(feat.xMm ?? 0) - (feat.centered ? 0 : fw) : Number(feat.xMm ?? 0);
        const rawY = feat.refEdgeY === 'TOP' ? h - Number(feat.yMm ?? 0) - (feat.centered ? 0 : fh) : Number(feat.yMm ?? 0);
        const x0Mm = feat.centered ? rawX - fw / 2 : rawX;
        const y0Mm = feat.centered ? rawY - fh / 2 : rawY;
        const rx = r1(ox + x0Mm * scale);
        const rw = Math.max(3, r1(fw * scale));
        const rh = Math.max(3, r1(fh * scale));
        const ry = r1(oy + sh - y0Mm * scale - rh);
        elements.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="#ffffff" fill-opacity="0.85" stroke="currentColor" stroke-width="1.1"/>`);
        if (feat.kind === 'WINDOW_OPENING') {
          const ins = 1.4;
          elements.push(`<rect x="${r1(rx + ins)}" y="${r1(ry + ins)}" width="${r1(Math.max(1, rw - 2 * ins))}" height="${r1(Math.max(1, rh - 2 * ins))}" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="0.6"/>`);
          elements.push(`<line x1="${r1(rx + 4)}" y1="${r1(ry + 10)}" x2="${r1(rx + 10)}" y2="${r1(ry + 4)}" stroke="currentColor" stroke-width="0.8" stroke-opacity="0.55"/>`);
          elements.push(`<line x1="${r1(rx + 4)}" y1="${r1(ry + 16)}" x2="${r1(rx + 16)}" y2="${r1(ry + 4)}" stroke="currentColor" stroke-width="0.8" stroke-opacity="0.55"/>`);
        } else {
          elements.push(`<line x1="${rx}" y1="${ry}" x2="${r1(rx + rw)}" y2="${r1(ry + rh)}" stroke="currentColor" stroke-width="0.6" stroke-opacity="0.5"/>`);
          elements.push(`<line x1="${r1(rx + rw)}" y1="${ry}" x2="${rx}" y2="${r1(ry + rh)}" stroke="currentColor" stroke-width="0.6" stroke-opacity="0.5"/>`);
        }
      }
    }

    // 5. Surface elements (LIGHT_LINER, STEEL_STRIP)
    for (const el of surfaceElements) {
      if (el.kind === 'LIGHT_LINER' || el.kind === 'STEEL_STRIP') {
        const isVert = el.orientation !== 'HORIZONTAL';
        const offsetPx = Number(el.offsetMm ?? 50) * scale;
        const startM = Number(el.startMarginMm ?? 0) * scale;
        const endM = Number(el.endMarginMm ?? 0) * scale;
        const wPx = Math.max(1.6, Number(el.widthMm ?? 12) * scale);
        if (isVert) {
          const lx = r1(el.refEdge === 'RIGHT' ? ox + sw - offsetPx - wPx / 2 : ox + offsetPx - wPx / 2);
          const ly = r1(oy + startM);
          const lh = r1(Math.max(4, sh - startM - endM));
          elements.push(`<rect x="${lx}" y="${ly}" width="${r1(wPx)}" height="${lh}" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="0.8"/>`);
          elements.push(`<line x1="${r1(lx + wPx / 2)}" y1="${ly}" x2="${r1(lx + wPx / 2)}" y2="${r1(ly + lh)}" stroke="currentColor" stroke-width="0.8"/>`);
        } else {
          const ly = r1(el.refEdge === 'TOP' ? oy + offsetPx - wPx / 2 : oy + sh - offsetPx - wPx / 2);
          const lx = r1(ox + startM);
          const lw = r1(Math.max(4, sw - startM - endM));
          elements.push(`<rect x="${lx}" y="${ly}" width="${lw}" height="${r1(wPx)}" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="0.8"/>`);
        }
      }
    }
  } else if (row.kind === 'COLUMN') {
    const cs = sp.columnSpec as Record<string, unknown> | undefined;
    const platesConfig = sp.platesConfig as Record<string, unknown> | undefined;
    const staves = Array.isArray(cs?.staves) ? (cs!.staves as Array<Record<string, unknown>>) : [];
    const bulkheads = Array.isArray(platesConfig?.bulkheadItems)
      ? (platesConfig!.bulkheadItems as Array<Record<string, unknown>>)
      : [];

    elements.push(`<rect x="${ox}" y="${oy}" width="${sw}" height="${sh}" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="1.6"/>`);

    // Mitered stave edge lines
    const bevelInset = Math.min(3.5, (isHorizontalColumn ? sh : sw) * 0.14);
    if (isHorizontalColumn) {
      elements.push(`<line x1="${ox}" y1="${r1(oy + bevelInset)}" x2="${r1(ox + sw)}" y2="${r1(oy + bevelInset)}" stroke="currentColor" stroke-width="0.8" stroke-opacity="0.65"/>`);
      elements.push(`<line x1="${ox}" y1="${r1(oy + sh - bevelInset)}" x2="${r1(ox + sw)}" y2="${r1(oy + sh - bevelInset)}" stroke="currentColor" stroke-width="0.8" stroke-opacity="0.65"/>`);
    } else {
      elements.push(`<line x1="${r1(ox + bevelInset)}" y1="${oy}" x2="${r1(ox + bevelInset)}" y2="${r1(oy + sh)}" stroke="currentColor" stroke-width="0.8" stroke-opacity="0.65"/>`);
      elements.push(`<line x1="${r1(ox + sw - bevelInset)}" y1="${oy}" x2="${r1(ox + sw - bevelInset)}" y2="${r1(oy + sh)}" stroke="currentColor" stroke-width="0.8" stroke-opacity="0.65"/>`);
    }

    // Stave flutes on front face if present
    const frontStave = staves[0];
    const frontOps = Array.isArray((frontStave?.surface as Record<string, unknown> | undefined)?.machiningOperations)
      ? ((frontStave!.surface as Record<string, unknown>).machiningOperations as Array<Record<string, unknown>>)
      : [];
    for (const op of frontOps) {
      if (op.kind === 'FLUTED') {
        const count = Math.min(12, Math.max(2, Number(op.lineCount ?? 6)));
        const usableW = Math.max(4, sw - 2 * bevelInset);
        for (let i = 1; i <= count; i++) {
          const lx = r1(ox + bevelInset + (usableW * i) / (count + 1));
          elements.push(`<line x1="${lx}" y1="${r1(oy + 2)}" x2="${lx}" y2="${r1(oy + sh - 2)}" stroke="currentColor" stroke-width="0.55" stroke-opacity="0.55"/>`);
        }
      }
    }

    // Bulkhead lines
    for (const bh of bulkheads) {
      const zMm = Number(bh.zMm ?? 0);
      if (isHorizontalColumn) {
        const bx = r1(ox + zMm * scale);
        if (bx > ox && bx < ox + sw) {
          elements.push(`<line x1="${bx}" y1="${oy}" x2="${bx}" y2="${r1(oy + sh)}" stroke="currentColor" stroke-width="1" stroke-dasharray="2.5 1.5"/>`);
        }
      } else {
        const by = r1(oy + sh - zMm * scale);
        if (by > oy && by < oy + sh) {
          elements.push(`<line x1="${ox}" y1="${by}" x2="${r1(ox + sw)}" y2="${by}" stroke="currentColor" stroke-width="1" stroke-dasharray="2.5 1.5"/>`);
        }
      }
    }
  } else if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const parts = Array.isArray(sp.parts) ? (sp.parts as Array<Record<string, unknown>>) : [];
    const cfg = sp.furnitureConfig as Record<string, unknown> | undefined;
    const toSvgX = (xMm: number) => r1(ox + (xMm + w / 2) * scale);
    const toSvgY = (yMm: number) => r1(oy + (h - yMm) * scale);

    // Subtle overall frame guide
    elements.push(`<rect x="${ox}" y="${oy}" width="${sw}" height="${sh}" fill="none" stroke="currentColor" stroke-width="0.5" stroke-opacity="0.25"/>`);

    const drawOrder: Record<string, number> = {
      BACK: 1,
      PLINTH: 2,
      SIDE_LEFT: 3,
      SIDE_RIGHT: 3,
      WATERFALL: 3,
      TOP: 4,
      BOTTOM: 4,
      DIVIDER: 5,
      SHELF: 6,
      FLOATING_SHELF: 6,
      STEMWARE_RACK: 7,
      DOOR: 8,
      DRAWER_FRONT: 8,
      ARCH_FACIA: 9,
      COUNTERTOP: 10,
    };

    const visibleParts = parts
      .filter(p => {
        const vf = p.visibilityFlags as Record<string, unknown> | undefined;
        if (vf?.excludeFromBuild || vf?.hiddenInScene) return false;
        const role = String(p.semanticRole ?? '');
        return !role.startsWith('DRAWER_SIDE') && role !== 'DRAWER_BACK' && role !== 'DRAWER_BOTTOM' && role !== 'DRAWER_BOX';
      })
      .sort((a, b) => (drawOrder[String(a.semanticRole)] ?? 5) - (drawOrder[String(b.semanticRole)] ?? 5));

    for (const part of visibleParts) {
      const role = String(part.semanticRole ?? '');
      const dims = (part.dimsMm ?? {}) as Record<string, number>;
      const tr = (part.localTransformMm ?? {}) as Record<string, number>;
      const meta = (part.metadata ?? {}) as Record<string, unknown>;
      const orient = String(part.orientation ?? 'VERTICAL_FACE');
      const cx = Number(tr.xMm ?? 0);
      const cy = Number(tr.yMm ?? 0);

      let pwMm = Number(dims.widthMm ?? 100);
      let phMm = Number(dims.heightMm ?? 100);
      if (orient === 'VERTICAL_SIDE') {
        pwMm = Number(meta.occupiedWidthMm ?? dims.thicknessMm ?? 18);
        phMm = Number(dims.widthMm ?? 100);
      } else if (orient === 'HORIZONTAL_BOARD') {
        pwMm = Number(dims.widthMm ?? 100);
        phMm = Number(dims.thicknessMm ?? 18);
      }

      const rx = toSvgX(cx - pwMm / 2);
      const ry = toSvgY(cy + phMm / 2);
      const rw = Math.max(1.2, r1(pwMm * scale));
      const rh = Math.max(1.2, r1(phMm * scale));

      if (role === 'BACK') {
        elements.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="currentColor" fill-opacity="0.07" stroke="currentColor" stroke-width="0.6" stroke-opacity="0.4"/>`);
      } else if (role === 'ARCH_FACIA') {
        const topStyle = (cfg?.topStyle ?? {}) as Record<string, unknown>;
        if (topStyle.kind === 'ARCH') {
          const chordPx = Math.min(rw, Number(topStyle.chordMm ?? pwMm) * scale);
          const sagPx = Math.min(rh * 0.9, Number(topStyle.sagittaMm ?? phMm * 0.6) * scale);
          const archLeft = r1(rx + (rw - chordPx) / 2);
          const archRight = r1(archLeft + chordPx);
          const archMid = r1((archLeft + archRight) / 2);
          const archBot = r1(ry + rh);
          const archPeak = r1(archBot - sagPx);
          const d = `M ${rx} ${ry} L ${r1(rx + rw)} ${ry} L ${r1(rx + rw)} ${archBot} L ${archRight} ${archBot} Q ${archMid} ${r1(archPeak - sagPx * 0.4)} ${archLeft} ${archBot} L ${rx} ${archBot} Z`;
          elements.push(`<path d="${d}" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.2"/>`);
        } else {
          elements.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.1"/>`);
        }
      } else if (role === 'COUNTERTOP') {
        elements.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${Math.max(2.2, rh)}" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.3"/>`);
      } else if (role === 'DOOR') {
        elements.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="1"/>`);
        const frontFace = (part.faces as Record<string, unknown> | undefined)?.FRONT as Record<string, unknown> | undefined;
        const feats = ((frontFace?.surface as Record<string, unknown> | undefined)?.faceFeatures ?? []) as Array<Record<string, unknown>>;
        if (feats.some(f => f.kind === 'WINDOW_OPENING')) {
          const ins = Math.min(2.5, rw * 0.18, rh * 0.18);
          elements.push(`<rect x="${r1(rx + ins)}" y="${r1(ry + ins)}" width="${r1(Math.max(1, rw - 2 * ins))}" height="${r1(Math.max(1, rh - 2 * ins))}" fill="#ffffff" fill-opacity="0.7" stroke="currentColor" stroke-width="0.7"/>`);
          elements.push(`<line x1="${r1(rx + ins + 1.5)}" y1="${r1(ry + ins + 5)}" x2="${r1(rx + ins + 5)}" y2="${r1(ry + ins + 1.5)}" stroke="currentColor" stroke-width="0.6" stroke-opacity="0.6"/>`);
        }
      } else if (role === 'DRAWER_FRONT') {
        elements.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="currentColor" fill-opacity="0.08" stroke="currentColor" stroke-width="1"/>`);
        const hMidX = r1(rx + rw / 2);
        const hMidY = r1(ry + rh / 2);
        const pullW = Math.min(8, rw * 0.35);
        elements.push(`<line x1="${r1(hMidX - pullW / 2)}" y1="${hMidY}" x2="${r1(hMidX + pullW / 2)}" y2="${hMidY}" stroke="currentColor" stroke-width="0.9"/>`);
      } else if (role === 'STEMWARE_RACK') {
        elements.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${Math.max(1.8, rh)}" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="0.8"/>`);
        for (let ri = 1; ri <= 3; ri++) {
          const sx = r1(rx + (rw * ri) / 4);
          elements.push(`<line x1="${sx}" y1="${ry}" x2="${sx}" y2="${r1(ry + Math.max(2.5, rh + 1.5))}" stroke="currentColor" stroke-width="0.7"/>`);
        }
      } else if (role === 'SIDE_LEFT' && meta.wallKind === 'CURVED') {
        elements.push(`<path d="M ${r1(rx + rw)} ${ry} Q ${rx} ${ry} ${rx} ${r1(ry + Math.min(10, rh * 0.25))} L ${rx} ${r1(ry + rh)} L ${r1(rx + rw)} ${r1(ry + rh)} Z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.2"/>`);
      } else if (meta.wallKind === 'VOLUMETRIC_COLUMN') {
        elements.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="currentColor" fill-opacity="0.15" stroke="currentColor" stroke-width="1.2"/>`);
        elements.push(`<line x1="${r1(rx + rw * 0.45)}" y1="${ry}" x2="${r1(rx + rw * 0.45)}" y2="${r1(ry + rh)}" stroke="currentColor" stroke-width="0.6" stroke-dasharray="2 1.5"/>`);
      } else {
        elements.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.1"/>`);
      }

      // Check for LIGHT_LINER on part front face
      const frontSurf = ((part.faces as Record<string, unknown> | undefined)?.FRONT as Record<string, unknown> | undefined)?.surface as Record<string, unknown> | undefined;
      const surfEls = Array.isArray(frontSurf?.surfaceElements) ? (frontSurf!.surfaceElements as Array<Record<string, unknown>>) : [];
      if (surfEls.some(se => se.kind === 'LIGHT_LINER')) {
        if (orient === 'VERTICAL_SIDE') {
          elements.push(`<line x1="${r1(rx + rw / 2)}" y1="${r1(ry + 3)}" x2="${r1(rx + rw / 2)}" y2="${r1(ry + rh - 3)}" stroke="currentColor" stroke-width="1" stroke-dasharray="2 1"/>`);
        } else {
          elements.push(`<line x1="${r1(rx + 2)}" y1="${r1(ry + rh + 1)}" x2="${r1(rx + rw - 2)}" y2="${r1(ry + rh + 1)}" stroke="currentColor" stroke-width="1" stroke-dasharray="2 1"/>`);
        }
      }
    }
  } else if (row.kind === 'LINEAR_TRIM') {
    const solved = solveLinearTrim(row.spec as Record<string, unknown>);
    const sec = solved.crossSection2D;
    const allPts = [
      ...sec.parts.flatMap(p => p.polygon),
      { xMm: sec.unitGhostRect.xMm, yMm: sec.unitGhostRect.yMm },
      {
        xMm: sec.unitGhostRect.xMm + sec.unitGhostRect.widthMm,
        yMm: sec.unitGhostRect.yMm + sec.unitGhostRect.heightMm,
      },
    ];
    const minX = Math.min(...allPts.map(p => p.xMm), -140);
    const maxX = Math.max(...allPts.map(p => p.xMm), 80);
    const minY = Math.min(...allPts.map(p => p.yMm), -120);
    const maxY = Math.max(...allPts.map(p => p.yMm), 120);
    const sc = Math.min(maxDrawW / Math.max(maxX - minX, 1), maxDrawH / Math.max(maxY - minY, 1));
    const mapX = (xm: number) => r1(8 + (xm - minX) * sc);
    const mapY = (ym: number) => r1(6 + (maxY - ym) * sc);

    const g = sec.unitGhostRect;
    elements.push(
      `<rect x="${mapX(g.xMm)}" y="${mapY(g.yMm + g.heightMm)}" width="${r1(g.widthMm * sc)}" height="${r1(g.heightMm * sc)}" fill="none" stroke="currentColor" stroke-width="0.6" stroke-dasharray="2 1.5" stroke-opacity="0.45"/>`,
    );
    elements.push(
      `<line x1="${mapX(0)}" y1="6" x2="${mapX(0)}" y2="102" stroke="currentColor" stroke-width="0.6" stroke-dasharray="1.5 1.5" stroke-opacity="0.4"/>`,
    );
    for (const part of sec.parts) {
      if (part.polygon.length === 0) continue;
      const dParts = part.polygon.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.xMm)} ${mapY(p.yMm)}`);
      elements.push(
        `<path d="${dParts.join(' ')} Z" fill="currentColor" fill-opacity="${part.role === 'LINER' ? '0.35' : '0.16'}" stroke="currentColor" stroke-width="1"/>`,
      );
    }
  } else {
    elements.push(`<rect x="${ox}" y="${oy}" width="${sw}" height="${sh}" fill="none" stroke="currentColor" stroke-width="1.6"/>`);
    elements.push(`<line x1="${ox}" y1="${oy}" x2="${r1(ox + sw)}" y2="${r1(oy + sh)}" stroke="currentColor" stroke-width="0.8" stroke-opacity="0.5"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" data-sample-code="${code}">${elements.join('')}<text x="60" y="116" text-anchor="middle" font-size="8" fill="currentColor" opacity="0.7">${code}</text></svg>`;
}
