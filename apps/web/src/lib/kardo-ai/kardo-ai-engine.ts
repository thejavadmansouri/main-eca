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
  if (material.includes('خام') || material.includes('raw')) {
    matId = 'raw_mdf_16';
  } else if (material.includes('گردو') || material.includes('walnut')) {
    matId = 'walnut_16';
  } else if (material.includes('هایگلاس') || material.includes('high_gloss')) {
    matId = 'high_gloss_16';
  } else if (material.includes('فیبر') || thickness <= 4) {
    matId = 'fiber_4';
  }

  // ارزیابی لبه‌های پی‌وی‌سی
  const hasEdgeTop = Boolean(item.edgeTop || item.pvcTop || item.edgeL1 || item.edges?.top);
  const hasEdgeBottom = Boolean(item.edgeBottom || item.pvcBottom || item.edgeL2 || item.edges?.bottom);
  const hasEdgeLeft = Boolean(item.edgeLeft || item.pvcLeft || item.edgeW1 || item.edges?.left);
  const hasEdgeRight = Boolean(item.edgeRight || item.pvcRight || item.edgeW2 || item.edges?.right);

  const isCnc = Boolean(
    item.isCnc ||
    item.isCncDone ||
    item.notes?.includes('CNC') ||
    item.notes?.includes('طرح') ||
    partName.includes('درب') ||
    partName.includes('نما')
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
    pvc2mm: item.pvc2mm || (hasEdgeTop || hasEdgeBottom || hasEdgeLeft || hasEdgeRight ? length + width : 0),
    pvc1mm: item.pvc1mm || 0,
    isCnc,
    isDoor: partName.includes('درب') || Boolean(item.isDoor),
    style: item.style || (isCnc ? 'shaker' : 'flat'),
    allowRotation: item.allowRotation !== false && !material.includes('چوب'),
    miter: item.miter || 'none',
    liner: item.liner || 'none',
    steelStrip: item.steelStrip || 'none',
    notes: item.notes || '',
    barcode: item.barcode || `ORD-${index + 1}`,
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
  nestingOptions: NestingOptions = {}
): KardoAiOrderAnalysis {
  // ۱. تبدیل قطعات
  const rawParts = (rawItems || []).map((it, idx) => convertToRawPart(it, idx));

  // ۲. تحلیل مهندسی و الصاق مسیر تولید و ایستگاه‌ها برای هر قطعه
  const partsWithWorkflow = rawParts.map((part) => {
    const workflow = generateDefaultWorkflow(part);
    const nextStation = getNextStation(workflow);
    return {
      ...part,
      workflow,
      nextStation,
    };
  });

  // ۳. اجرای چیدمان و نستینگ چند متریالی و چندالگوریتمی Test Blum
  const nestingResult: MultiMaterialNestingResult = optimizeMultiMaterial(rawParts, {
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

  // افزودن مونتاژ و کنترل کیفی به انتهای روت
  activeStationCodesSet.add('ASSM');
  activeStationCodesSet.add('QC_PACK');
  stationCounts['ASSM'] = Math.round(stationCounts['SAW'] * 0.9);
  stationCounts['QC_PACK'] = stationCounts['SAW'];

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

  return {
    orderId: order.id,
    orderCode: order.code || order.id,
    customerName: order.customerName || 'مشتری کاردو',
    projectTitle: order.projectTitle || order.productName || 'پروژه کابینت آشپزخانه',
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
      unitType: order.productName || 'یونیت استاندارد زمینی / هوایی',
      dimensions: { width: 900, height: 720, depth: 550 },
      materialCarcass: 'ام‌دی‌اف سفید صابونی ۱۶ میل',
      materialFront: 'هایگلاس سفید یا ام‌دی‌اف روکش چوب',
      doorStyle: 'شیکر / فلت با لولای آرام‌بند',
    },
  };
}
