/**
 * 🧠 KARDO AI — موتور هوشمند پردازش، چیدمان ورق، شناسایی ایستگاه‌ها و نقشه‌های کارگاهی
 * برمبنای هسته مهندسی صنعتی Test Blum (Cabinet 3D Studio & Guillotine Bin-Packing)
 */

import { STANDARD_SHEETS, type SheetDimension } from '@/components/wood/test-blum/materials';
import {
  optimizeMultiMaterial,
  type SheetResult,
  type PlacedPart,
  type MaterialNestingGroup,
  type MultiMaterialNestingResult,
  type NestingOptions,
} from '@/components/wood/test-blum/nesting-engine';
import {
  generateDefaultWorkflow,
  getNextStation,
  getPartColorByStation,
  STATION_CODE_MAP,
  NEXT_STATION_BADGE,
  STATION_COLORS,
  type WorkflowStep,
} from '@/components/wood/test-blum/workflow-generator';
import type { RawPartItem } from '@/components/wood/test-blum/edge-deduction';
import { edgeBandValue, routeStepsToWorkflowSteps } from '@/lib/design-library/imported';
import { normalizeGrainDirection } from '@/lib/piece-label';
import {
  analyzePieceCncRequirement,
  getStationShortLabelFa,
  normalizeRoutingStationCode,
} from '@/lib/piece-routing';

function normalizeWorkflowStepEntry(step: unknown, idx: number): WorkflowStep | null {
  if (typeof step === 'string') {
    const normalizedCode = normalizeRoutingStationCode(step) || step.trim().toUpperCase();
    if (!normalizedCode) return null;
    const mappedId = Object.entries(STATION_CODE_MAP).find(([, code]) => code === normalizedCode)?.[0];
    const title = getStationShortLabelFa(normalizedCode) || normalizedCode;
    return {
      id: mappedId || `${normalizedCode.toLowerCase()}-${idx + 1}`,
      stationCode: normalizedCode,
      title,
      stationBadge: (mappedId && NEXT_STATION_BADGE[mappedId]) || title,
      active: true,
      done: false,
      note: '',
    };
  }
  if (step && typeof step === 'object') {
    const obj = step as Partial<WorkflowStep>;
    const normalizedCode =
      normalizeRoutingStationCode(obj.stationCode) ||
      (obj.id ? STATION_CODE_MAP[obj.id] : '') ||
      String(obj.stationCode ?? '').trim().toUpperCase();
    const mappedId = Object.entries(STATION_CODE_MAP).find(([, code]) => code === normalizedCode)?.[0];
    const title = obj.title || (normalizedCode ? getStationShortLabelFa(normalizedCode) : '') || normalizedCode || '';
    return {
      ...(obj as WorkflowStep),
      id: obj.id || mappedId || `${(normalizedCode || 'step').toLowerCase()}-${idx + 1}`,
      stationCode: normalizedCode || obj.stationCode || '',
      title,
      stationBadge: obj.stationBadge || (mappedId && NEXT_STATION_BADGE[mappedId]) || title,
      active: obj.active !== false,
      done: Boolean(obj.done),
      note: obj.note ?? '',
    };
  }
  return null;
}

export function normalizeCustomWorkflowSteps(
  steps: ReadonlyArray<unknown> | null | undefined,
): WorkflowStep[] | undefined {
  if (!Array.isArray(steps) || steps.length === 0) return undefined;
  const normalized = steps
    .map((step, idx) => normalizeWorkflowStepEntry(step, idx))
    .filter((step): step is WorkflowStep => Boolean(step));
  return normalized.length > 0 ? normalized : undefined;
}

declare module '@/components/wood/test-blum/edge-deduction' {
  interface RawPartItem {
    grainDirection?: string | null;
  }
}

export interface KardoAiHardwareItem {
  id: string;
  name: string;
  category: 'hinge' | 'slide' | 'leg' | 'screw' | 'handle' | 'accessory';
  quantity: number;
  unit: string;
  specs: string;
}

export interface KardoAiOrderAnalysis {
  orderId: string;
  orderCode: string;
  customerName: string;
  projectTitle: string;
  totalParts: number;
  totalSheets: number;
  overallEfficiency: number;
  totalCutMeters: number;
  totalPvcMeters: number;
  activeWorkstations: string[];
  workflowStages: {
    stationCode: string;
    stationName: string;
    partsCount: number;
    color: string;
    icon: string;
    description: string;
  }[];
  hardwareList: KardoAiHardwareItem[];
  sheetGroups: MaterialNestingGroup[];
  nestingResult?: MultiMaterialNestingResult;
  reusedOffcutsCount?: number;
  partsWithWorkflow: (RawPartItem & {
    workflow: WorkflowStep[];
    nextStation: { key: string; stationCode: string; badge: string; title: string };
  })[];
  blueprintSpecs: {
    unitType: string;
    dimensions: { width: number; height: number; depth: number };
    materialCarcass: string;
    materialFront: string;
    doorStyle: string;
  };
}

// نگاشت آیکون و نام فارسی ایستگاه‌ها در کاردو
export const WORKSTATION_DEFINITIONS: Record<
  string,
  { name: string; icon: string; defaultColor: string; description: string }
> = {
  SAW: {
    name: 'برشکاری ورق (دورکن و پنل‌بر)',
    icon: '🪚',
    defaultColor: '#64748b',
    description: 'برش قطعات بر اساس نقشه چیدمان گیوتینی Kardo AI',
  },
  EDGE: {
    name: 'نوار لبه‌چسبان (PVC)',
    icon: '🎗️',
    defaultColor: '#0284c7',
    description: 'چسباندن نوار ۱ و ۲ میلی‌متری پی‌وی‌سی بر لبه‌های مشخص‌شده',
  },
  CNC: {
    name: 'ماشین‌کاری CNC و شیار لاینر',
    icon: '⚙️',
    defaultColor: '#7c3aed',
    description: 'ابزارزنی طرح نما، شیار لاینر نوری، جای لولا و کاسه الیت',
  },
  DRILL: {
    name: 'سوراخکاری الیت و سوراخ‌زن افقی',
    icon: '🔩',
    defaultColor: '#0d9488',
    description: 'سوراخکاری پین طبقات، پیچ الیت و اتصالات بدنه',
  },
  MITER: {
    name: 'فارسی‌بر ۴۵ درجه',
    icon: '📐',
    defaultColor: '#ea580c',
    description: 'فارسی‌کاری لبه‌ها جهت اتصال فارسی و تاج و پاخور',
  },
  SANDING: {
    name: 'سنباده‌زنی و پرداخت',
    icon: '🪵',
    defaultColor: '#db2777',
    description: 'سنباده زبر و پرداخت نرم قبل از پوشش',
  },
  PAINT: {
    name: 'رنگ‌آمیزی و بتونه',
    icon: '🎨',
    defaultColor: '#d97706',
    description: 'سیلر، کیلر، پلی‌اورتان و رنگ نهایی',
  },
  VACUUM: {
    name: 'پرس و چسب وکیوم ممبران',
    icon: '🛡️',
    defaultColor: '#6366f1',
    description: 'پاشش چسب و پرس روکش PVC با دستگاه وکیوم ممبران',
  },
  ASSM: {
    name: 'مونتاژ یونیت و بدنه',
    icon: '🧰',
    defaultColor: '#0891b2',
    description: 'سرهم‌بندی دیواره‌ها، سقف، کف و رگلاژ درب‌ها با یراق‌آلات',
  },
  QC_PACK: {
    name: 'کنترل کیفیت و بسته‌بندی',
    icon: '📦',
    defaultColor: '#16a34a',
    description: 'بازرسی نهایی ابعاد، تمیزکاری و بسته‌بندی حباب‌دار',
  },
  LOAD: {
    name: 'بارگیری و تحویل نصاب',
    icon: '🚚',
    defaultColor: '#10b981',
    description: 'تحویل بار به وانت/خاور و اعزام نصاب به محل پروژه',
  },
};

function parseEdgeBandThicknessMm(raw: unknown, fallbackMm: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  const text = String(raw ?? '')
    .trim()
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.');
  const m = text.match(/(\d+(?:\.\d+)?)/);
  if (m) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val > 0 && val <= 10) return val;
  }
  return fallbackMm;
}

/**
 * تبدیل هر آیتم دیتابیس کاردو به فرمت قطعه مهندسی Kardo AI
 */
export function convertToRawPart(item: any, index: number): RawPartItem {
  const length = Number(item.lengthMm || item.length || 700);
  const width = Number(item.widthMm || item.width || 400);
  const thickness = Number(item.thicknessMm || item.thickness || 16);
  const quantity = Number(item.quantity || item.count || 1);
  const partName = String(item.partName || item.name || `قطعه ${index + 1}`).trim();
  const material = String(item.materialType || item.material || 'ام‌دی‌اف سفید صابونی').trim();

  let matId = 'white_16';
  if (/\bpvc\b|پی[\s‌]*وی[\s‌]*سی|فومیزه/i.test(material)) {
    matId = 'pvc_16';
  } else if (material.includes('خام') || material.includes('raw')) {
    matId = 'raw_mdf_16';
  } else if (material.includes('گردو') || material.includes('walnut')) {
    matId = 'walnut_16';
  } else if (material.includes('هایگلاس') || material.includes('های گلاس') || material.includes('high_gloss') || material.includes('highgloss')) {
    matId = 'highgloss_16';
  } else if (material.includes('فیبر') || thickness <= 4) {
    matId = thickness <= 3 ? 'fiber_3' : 'fiber_4';
  }

  // ارزیابی لبه‌های پی‌وی‌سی (رشته‌های خالی، «-»، «0» و «بدون نوار» نواردار محسوب نمی‌شوند)
  const rawTop = item.edgeTop ?? item.pvcTop ?? item.edgeL1 ?? item.edges?.top;
  const rawBottom = item.edgeBottom ?? item.pvcBottom ?? item.edgeL2 ?? item.edges?.bottom;
  const rawLeft = item.edgeLeft ?? item.pvcLeft ?? item.edgeW1 ?? item.edges?.left;
  const rawRight = item.edgeRight ?? item.pvcRight ?? item.edgeW2 ?? item.edges?.right;

  const hasEdgeTop = Boolean(edgeBandValue(rawTop));
  const hasEdgeBottom = Boolean(edgeBandValue(rawBottom));
  const hasEdgeLeft = Boolean(edgeBandValue(rawLeft));
  const hasEdgeRight = Boolean(edgeBandValue(rawRight));

  const isFrontLike =
    partName.includes('درب') ||
    Boolean(item.isDoor) ||
    item.designSnapshot?.category === 'FRONT';
  const defaultEdgeMm = isFrontLike ? 2 : 1;
  const edgeDetails = item.designSnapshot?.material?.edgeDetails;

  const edgeThicknessBySide: Partial<Record<'top' | 'bottom' | 'left' | 'right', number>> = {};
  if (hasEdgeTop) {
    edgeThicknessBySide.top =
      edgeDetails?.L1?.thicknessMm && edgeDetails.L1.thicknessMm > 0
        ? edgeDetails.L1.thicknessMm
        : parseEdgeBandThicknessMm(rawTop, defaultEdgeMm);
  }
  if (hasEdgeBottom) {
    edgeThicknessBySide.bottom =
      edgeDetails?.L2?.thicknessMm && edgeDetails.L2.thicknessMm > 0
        ? edgeDetails.L2.thicknessMm
        : parseEdgeBandThicknessMm(rawBottom, defaultEdgeMm);
  }
  if (hasEdgeLeft) {
    edgeThicknessBySide.left =
      edgeDetails?.W1?.thicknessMm && edgeDetails.W1.thicknessMm > 0
        ? edgeDetails.W1.thicknessMm
        : parseEdgeBandThicknessMm(rawLeft, defaultEdgeMm);
  }
  if (hasEdgeRight) {
    edgeThicknessBySide.right =
      edgeDetails?.W2?.thicknessMm && edgeDetails.W2.thicknessMm > 0
        ? edgeDetails.W2.thicknessMm
        : parseEdgeBandThicknessMm(rawRight, defaultEdgeMm);
  }

  let computedPvc1mm = 0;
  let computedPvc2mm = 0;
  const addBandLength = (lenMm: number, bandMm?: number) => {
    if (!bandMm || bandMm <= 0) return;
    if (bandMm < 1.5) computedPvc1mm += lenMm;
    else computedPvc2mm += lenMm;
  };
  addBandLength(length, edgeThicknessBySide.top);
  addBandLength(length, edgeThicknessBySide.bottom);
  addBandLength(width, edgeThicknessBySide.left);
  addBandLength(width, edgeThicknessBySide.right);

  const customWorkflowSteps: WorkflowStep[] | undefined =
    normalizeCustomWorkflowSteps(item.customWorkflowSteps) ??
    (Array.isArray(item.designSnapshot?.route?.steps) && item.designSnapshot.route.steps.length > 0
      ? routeStepsToWorkflowSteps(item.designSnapshot.route.steps)
      : undefined);

  const resolvedGrainSource = item.grainDirection ?? item.grain ?? item.designSnapshot?.material?.grain;
  const grain = resolvedGrainSource ? normalizeGrainDirection(resolvedGrainSource) : undefined;
  const grainDirection =
    item.grainDirection !== undefined && item.grainDirection !== null
      ? item.grainDirection
      : grain === 'VERTICAL'
        ? 'LENGTHWISE'
        : grain === 'HORIZONTAL'
          ? 'WIDTHWISE'
          : grain === 'NONE'
            ? 'NONE'
            : undefined;
  const allowRotation =
    typeof item.allowRotation === 'boolean'
      ? item.allowRotation
      : grain === 'VERTICAL' || grain === 'HORIZONTAL'
        ? false
        : !material.includes('چوب');

  const cncAnalysis = analyzePieceCncRequirement({
    ...item,
    customWorkflowSteps,
  });
  const isCnc = Boolean(
    cncAnalysis.requiresCnc ||
    item.isCncDone ||
    customWorkflowSteps?.some((step) => step.stationCode === 'CNC')
  );

  const resolvedUnitName =
    String(
      item.unitName ||
        item.designSnapshot?.installMeta?.unitName ||
        '',
    ).trim() || undefined;
  const hasBackGroove = Boolean(
    item.hasBackGroove ||
      item.designSnapshot?.cncOps?.some((op: any) => op?.type === 'GROOVE') ||
      /(?:^|\s)ش(?:\s|$)|شیار/.test(String(item.notes || '')),
  );
  const hasMiter45 = Boolean(
    item.hasMiter45 ||
      (item.miter && item.miter !== 'none') ||
      /(?:^|\s)ف(?:\s|$)|فارسی/.test(String(item.notes || '')),
  );

  return {
    id: item.id || `kardo-part-${index}`,
    baseId: item.baseId || item.id || `kardo-part-${index}`,
    name: partName,
    length,
    width,
    height: length,
    thickness,
    count: quantity,
    quantity,
    material,
    materialId: matId,
    edges: {
      top: hasEdgeTop,
      bottom: hasEdgeBottom,
      left: hasEdgeLeft,
      right: hasEdgeRight,
    },
    ...(Object.keys(edgeThicknessBySide).length > 0 ? { edgeThicknessBySide } : {}),
    pvc2mm: item.pvc2mm ?? computedPvc2mm,
    pvc1mm: item.pvc1mm ?? computedPvc1mm,
    isCnc,
    isDoor: isFrontLike,
    style: item.style || (isCnc ? 'shaker' : 'flat'),
    ...(grain ? { grain } : {}),
    ...(grainDirection !== undefined ? { grainDirection } : {}),
    allowRotation,
    hasBackGroove,
    hasMiter45,
    miter: item.miter || (hasMiter45 ? '45' : 'none'),
    liner: item.liner || 'none',
    steelStrip: item.steelStrip || 'none',
    notes: item.notes || '',
    barcode: item.barcode || `ORD-${index + 1}`,
    ...(resolvedUnitName ? { unitName: resolvedUnitName } : {}),
    ...(item.designSnapshot !== undefined ? { designSnapshot: item.designSnapshot } : {}),
    ...(customWorkflowSteps ? { customWorkflowSteps } : {}),
  };
}

/**
 * محاسبه خودکار پکیج کامل یراق‌آلات پروژه بر اساس قطعات کابینت
 */
export function calculateHardwarePackage(parts: RawPartItem[]): KardoAiHardwareItem[] {
  let hingeCount = 0;
  let slidePairs = 0;
  let legCount = 0;
  let handleCount = 0;
  let shelfPins = 0;
  let carcassCount = 0;

  for (const part of parts) {
    const name = part.name.toLowerCase();
    const count = part.count || part.quantity || 1;
    const pLen = Number(part.length || part.height || 700);

    // درب‌ها -> محاسبه تعداد لولا بر اساس ارتفاع
    if (part.isDoor || name.includes('درب')) {
      const h = Math.max(pLen, part.width);
      let hingesPerDoor = 2;
      if (h > 900 && h <= 1500) hingesPerDoor = 3;
      else if (h > 1500 && h <= 2000) hingesPerDoor = 4;
      else if (h > 2000) hingesPerDoor = 5;

      hingeCount += hingesPerDoor * count;
      handleCount += count;
    }

    // کشوها -> ریل و دستگیره
    if (name.includes('کشو') || name.includes('drawer')) {
      slidePairs += count;
      handleCount += count;
    }

    // طبقات متحرک -> ۴ عدد پین فلزی برای هر طبقه
    if (name.includes('طبقه') || name.includes('shelf')) {
      shelfPins += count * 4;
    }

    // بدنه / کف یونیت -> پایه‌های رگلاژی (۴ عدد برای هر یونیت زمینی)
    if (name.includes('کف') || name.includes('deck')) {
      carcassCount += count;
      legCount += count * 4;
    }
  }

  const hardware: KardoAiHardwareItem[] = [];

  if (hingeCount > 0) {
    hardware.push({
      id: 'hw-hinge',
      name: 'لولای گازور آرام‌بند کلیپسی (پمپ‌دار)',
      category: 'hinge',
      quantity: hingeCount,
      unit: 'عدد',
      specs: 'زاویه بازشو ۱۱۰ درجه با پایه ۴ سوراخ و پیچ تنظیم',
    });
  }

  if (slidePairs > 0) {
    hardware.push({
      id: 'hw-slide',
      name: 'ریل تلسکوپی ساچمه‌ای ۳ زمانه (آرام‌بند)',
      category: 'slide',
      quantity: slidePairs,
      unit: 'جفت',
      specs: 'طول ۴۵ سانتی‌متر با تحمل وزن ۳۵ کیلوگرم',
    });
  }

  if (legCount > 0) {
    hardware.push({
      id: 'hw-leg',
      name: 'پایه کابینت رگلاژی قابل تنظیم',
      category: 'leg',
      quantity: legCount,
      unit: 'عدد',
      specs: 'ارتفاع ۱۰۰ میلی‌متر مشکی نشکن با کلیپس پاخور',
    });
  }

  if (shelfPins > 0) {
    hardware.push({
      id: 'hw-pins',
      name: 'پین طبقه فلزی ۵ میلی‌متری (مکنده‌دار)',
      category: 'accessory',
      quantity: shelfPins,
      unit: 'عدد',
      specs: 'فیتینگ استاندارد System 32 سوراخ‌کاری',
    });
  }

  if (handleCount > 0) {
    hardware.push({
      id: 'hw-handle',
      name: 'دستگیره کابینت مدرن خطی / مخفی',
      category: 'handle',
      quantity: handleCount,
      unit: 'عدد',
      specs: 'فاصله سوراخ (آکس) ۱۲۸ / ۱۹۲ میلی‌متر با پیچ‌های M4',
    });
  }

  // پیچ‌های مونتاژ MDF و اتصالات
  const screwsMdf = Math.max(50, parts.length * 8);
  hardware.push({
    id: 'hw-screw-mdf',
    name: 'پیچ ام‌دی‌اف فولادی ۴ × ۵۰ میلی‌متر (سر تخت)',
    category: 'screw',
    quantity: screwsMdf,
    unit: 'عدد',
    specs: 'جهت مونتاژ محکم کلاف و بدنه‌های ۱۶ و ۱۸ میل',
  });

  const screwsBack = Math.max(40, parts.length * 6);
  hardware.push({
    id: 'hw-screw-back',
    name: 'پیچ خودکار ۲.۵ × ۱۶ میلی‌متر (نصب فیبر پشت)',
    category: 'screw',
    quantity: screwsBack,
    unit: 'عدد',
    specs: 'سر واشردار برای اتصال فیبر ۳ و ۴ میلی‌متری به شیار',
  });

  return hardware;
}

/**
 * موتور اصلی تحلیل، چیدمان و تولید نقشه با Kardo AI
 */
export function kardoAiProcessOrder(
  order: { id: string; code?: string; customerName?: string; projectTitle?: string; productName?: string },
  rawItems: any[],
  nestingOptions: NestingOptions = {},
  precomputedNestingResult?: MultiMaterialNestingResult | null,
): KardoAiOrderAnalysis {
  // ۱. تبدیل قطعات
  const rawParts = (rawItems || []).map((it, idx) => convertToRawPart(it, idx));

  // ۲. تحلیل مهندسی و الصاق مسیر تولید و ایستگاه‌ها برای هر قطعه
  const partsWithWorkflow = rawParts.map((part) => {
    const workflow =
      normalizeCustomWorkflowSteps(part.customWorkflowSteps) ??
      generateDefaultWorkflow(part);
    const nextStation = getNextStation(workflow);
    return {
      ...part,
      workflow,
      nextStation,
    };
  });

  // ۳. اجرای چیدمان و نستینگ چند متریالی و چندالگوریتمی Test Blum (یا استفاده مستقیم از نقشه قفل‌شده)
  const nestingResult: MultiMaterialNestingResult =
    precomputedNestingResult && precomputedNestingResult.groups.length > 0
      ? precomputedNestingResult
      : optimizeMultiMaterial(rawParts, {
          kerf: 4,
          trim: 10,
          rotationMode: 'smart',
          searchMode: 'balanced',
          sawMode: 'panel_saw',
          useOffcutsFirst: true,
          ...nestingOptions,
        });

  // ۴. جمع‌آوری ایستگاه‌های فعال
  const activeStationCodesSet = new Set<string>();
  const stationCounts: Record<string, number> = {};

  // ایستگاه برش همیشه مبدا همه قطعات است
  activeStationCodesSet.add('SAW');
  stationCounts['SAW'] = rawParts.reduce((acc, p) => acc + (p.count || p.quantity || 1), 0);

  for (const p of partsWithWorkflow) {
    for (const step of p.workflow) {
      if (step.active) {
        activeStationCodesSet.add(step.stationCode);
        stationCounts[step.stationCode] = (stationCounts[step.stationCode] || 0) + (p.count || p.quantity || 1);
      }
    }
  }

  // برآورد شمار قطعات مراحل انتهایی بر پایه شمار قطعات واقعی سفارش
  activeStationCodesSet.add('ASSM');
  activeStationCodesSet.add('QC_PACK');
  stationCounts['ASSM'] = stationCounts['ASSM'] ?? rawParts.reduce((s, p) => s + (Number(p.count || p.quantity) || 1), 0);
  stationCounts['QC_PACK'] = stationCounts['QC_PACK'] ?? stationCounts['SAW'] ?? stationCounts['ASSM'];

  const orderedStationKeys = [
    'SAW',
    'EDGE',
    'CNC',
    'DRILL',
    'MITER',
    'SANDING',
    'PAINT',
    'VACUUM',
    'ASSM',
    'QC_PACK',
    'LOAD',
  ];

  const workflowStages = orderedStationKeys
    .filter((code) => activeStationCodesSet.has(code))
    .map((code) => {
      const def = WORKSTATION_DEFINITIONS[code] || {
        name: code,
        icon: '🔧',
        defaultColor: '#64748b',
        description: 'عملیات کارگاهی',
      };
      return {
        stationCode: code,
        stationName: def.name,
        partsCount: stationCounts[code] || 0,
        color: def.defaultColor,
        icon: def.icon,
        description: def.description,
      };
    });

  // ۵. محاسبه متراژ برش و نوار پی‌وی‌سی
  let totalCutMeters = 0;
  let totalPvcMeters = 0;
  for (const p of rawParts) {
    const pLen = Number(p.length || p.height || 700);
    const count = Number(p.count || p.quantity || 1);
    const perimeter = ((pLen + p.width) * 2 * count) / 1000;
    totalCutMeters += perimeter / 2;
    const pvcLen = (Number(p.pvc2mm || 0) + Number(p.pvc1mm || 0)) * count;
    totalPvcMeters += pvcLen / 1000;
  }

  // ۶. پکیج یراق‌آلات
  const hardwareList = calculateHardwarePackage(rawParts);

  const maxPartHeight = rawParts.reduce((m, p) => Math.max(m, Number(p.length || p.height) || 0), 0);
  const maxPartWidth = rawParts.reduce((m, p) => Math.max(m, Number(p.width) || 0), 0);
  const firstMaterial = rawParts.find((p) => p.material);

  return {
    orderId: order.id,
    orderCode: order.code || order.id,
    customerName: order.customerName || 'مشتری ثبت‌نشده',
    projectTitle: order.projectTitle || order.productName || 'پروژه کارگاهی',
    totalParts: nestingResult.grandTotalParts,
    totalSheets: nestingResult.grandTotalSheets,
    overallEfficiency: nestingResult.overallEfficiency,
    totalCutMeters: nestingResult.grandTotalCutMeters || Math.round(totalCutMeters * 10) / 10,
    totalPvcMeters: Math.round(totalPvcMeters * 10) / 10,
    activeWorkstations: workflowStages.map((s) => s.stationCode),
    workflowStages,
    hardwareList,
    sheetGroups: nestingResult.groups,
    nestingResult,
    reusedOffcutsCount: nestingResult.grandReusedOffcuts,
    partsWithWorkflow,
    blueprintSpecs: {
      unitType: order.productName || 'مشخص نشده',
      dimensions: { width: maxPartWidth, height: maxPartHeight, depth: 0 },
      materialCarcass: firstMaterial?.material || 'ثبت نشده',
      materialFront: 'مطابق لیست برش',
      doorStyle: 'مطابق نقشه و یراق سفارش',
    },
  };
}
