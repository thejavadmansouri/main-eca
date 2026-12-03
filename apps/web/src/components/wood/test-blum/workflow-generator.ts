/**
 * موتور هوشمند تعیین مسیر تولید و ایستگاه‌های کارگاهی MDF و CNC (Production Routing Engine)
 * نگاشت مستقیم مشخصات مهندسی قطعه به ایستگاه‌های کارگاهی کاردو:
 * SAW -> EDGE -> CNC -> MITER -> GROOVE -> SANDING -> GLUE -> VACUUM -> PAINT -> ASSM -> QC_PACK
 */

import type { RawPartItem } from './edge-deduction';

export interface WorkflowStep {
  id: string;             // 'cut' | 'pvc' | 'cnc' | 'miter' | 'groove' | 'sanding_1' | 'sanding_2' | 'glue' | 'vacuum' | 'paint' | 'assm' | 'qc'
  stationCode: string;    // 'SAW' | 'EDGE' | 'CNC' | 'MITER' | 'GROOVE' | 'SANDING' | 'GLUE' | 'VACUUM' | 'PAINT' | 'ASSM' | 'QC_PACK'
  title: string;
  stationBadge: string;
  active: boolean;
  done: boolean;
  note: string;
  reason?: string;
}

export const STATION_CODE_MAP: Record<string, string> = {
  cut: 'SAW',
  pvc: 'EDGE',
  cnc: 'CNC',
  miter: 'MITER',
  groove: 'GROOVE',
  sanding_1: 'SANDING',
  sanding_2: 'SANDING',
  glue: 'GLUE',
  vacuum: 'VACUUM',
  paint: 'PAINT',
  assm: 'ASSM',
  qc: 'QC_PACK',
};

export const NEXT_STATION_BADGE: Record<string, string> = {
  cut: '۱: برش',
  cnc: '۲: CNC',
  pvc: '۲: PVC',
  miter: '۲: ۴۵°',
  groove: '۲: شیار',
  sanding_1: '۳: سنباده زبر',
  sanding_2: '۴: سنباده نرم',
  glue: '۵: چسب وکیوم',
  vacuum: '۵: پرس وکیوم',
  paint: '۶: رنگ‌آمیزی',
  assm: '۷: مونتاژ',
  qc: '۸: کنترل کیفیت',
};

export const STATION_COLORS: Record<string, string> = {
  pvc: '#0284c7',       // آبی (نوار PVC)
  cnc: '#7c3aed',       // بنفش (سی‌ان‌سی و ابزار)
  miter: '#ea580c',     // نارنجی (فارسی‌بر ۴۵ درجه)
  groove: '#0d9488',    // سبز سدری (شیار و سوراخکاری)
  sanding_1: '#db2777', // صورتی/سرخابی (سنباده زبر)
  sanding_2: '#e11d48', // رز (سنباده نرم)
  vacuum: '#6366f1',    // نیلی (روکش وکیوم)
  paint: '#d97706',     // کهربایی (رنگ‌آمیزی)
  assm: '#0891b2',      // فیروزه‌ای (مونتاژ)
  qc: '#16a34a',        // سبز زمردی (آماده بسته‌بندی/تایید)
  cut_done: '#16a34a',  // سبز زمردی (بریده شده در ایستگاه برش)
};

/**
 * تولید خودکار مراحل کارگاهی بر اساس ویژگی‌های صریح مهندسی قطعه
 */
export function generateDefaultWorkflow(part: RawPartItem): WorkflowStep[] {
  const steps: WorkflowStep[] = [];

  // ۱. برش قطعه روی ورق (دورکن یا پنل‌بر) — همیشه مرحله اول فعال
  steps.push({
    id: 'cut',
    stationCode: 'SAW',
    title: 'برش روی ورق (دورکن / پنل‌بر)',
    stationBadge: '۱: برش',
    active: true,
    done: false,
    note: 'برش دقیق ابعاد با کسر تیغ اره',
    reason: 'نقطه ورود فیزیکی تمام قطعات از ورق خام',
  });

  // ارزیابی صریح ویژگی‌ها
  const hasPvcEdges =
    Boolean(part.edges && (part.edges.top || part.edges.bottom || part.edges.left || part.edges.right)) ||
    Boolean(part.pvc1mm || part.pvc2mm) ||
    Boolean(part.pvcCode && part.pvcCode !== '0' && part.pvcCode !== 'none');

  const hasCnc = Boolean(
    part.isCnc ||
    part.design ||
    (part.liner && part.liner !== 'none') ||
    (part.steelStrip && part.steelStrip !== 'none') ||
    (part.style && part.style !== 'flat')
  );

  const hasMiter = Boolean(part.miter && part.miter !== 'none');

  const hasGroove = Boolean(
    (part.notes && (part.notes.includes('شیار') || part.notes.includes('سوراخ'))) ||
    (part.name && (part.name.includes('دیواره') || part.name.includes('شیار')))
  );

  const isVeneerOrMembrane = Boolean(
    part.isDoor ||
    (part.material && (part.material.includes('بلوط') || part.material.includes('گردو') || part.material.includes('ممبران') || part.material.includes('روکش'))) ||
    (part.materialId && ['oak_18', 'walnut_18'].includes(part.materialId))
  );

  // قطعات CNC دار
  if (hasCnc) {
    steps.push({
      id: 'cnc',
      stationCode: 'CNC',
      title: 'سی‌ان‌سی (CNC / ابزارزنی / شیار لاینر)',
      stationBadge: '۲: CNC',
      active: true,
      done: false,
      note: part.liner && part.liner !== 'none'
        ? `شیار لاینر (${part.liner === 'recessed' ? 'توکار' : 'روکار'})`
        : 'طرح و ابزار CNC و سوراخ‌کاری',
      reason: 'ابزارزنی طرح، جای لولا، شیار لاینر یا پروفایل',
    });

    if (isVeneerOrMembrane) {
      steps.push(
        {
          id: 'sanding_1',
          stationCode: 'SANDING',
          title: 'سنباده‌زنی و بتونه‌کاری (مرحله اول)',
          stationBadge: '۳: سنباده زبر',
          active: true,
          done: false,
          note: 'سنباده زبر ۱۲۰ و بتونه‌کاری درزها',
          reason: 'آماده‌سازی سطح پس از CNC',
        },
        {
          id: 'sanding_2',
          stationCode: 'SANDING',
          title: 'سنباده‌زنی نهایی (نرم)',
          stationBadge: '۴: سنباده نرم',
          active: true,
          done: false,
          note: 'سنباده ۲۴۰ / ۴۰۰ برای خواب چوب و آماده‌سازی سطح',
          reason: 'پرداخت نهایی سطح قبل از چسب و روکش',
        },
        {
          id: 'glue',
          stationCode: 'GLUE',
          title: 'چسب‌زنی (پاشش چسب وکیوم)',
          stationBadge: '۵: چسب وکیوم',
          active: true,
          done: false,
          note: 'پاشش یکنواخت چسب پلی‌اورتان پایه آب',
          reason: 'روکش ممبران یا وکیوم',
        },
        {
          id: 'vacuum',
          stationCode: 'VACUUM',
          title: 'روکش / پرس وکیوم ممبران',
          stationBadge: '۵: پرس وکیوم',
          active: true,
          done: false,
          note: 'پرس تحت حرارت و فشار منفی',
          reason: 'چسباندن روکش پی‌وی‌سی یا چوب طبیعی تحت خلأ',
        }
      );
    }
  }

  // نوار PVC (برای قطعاتی که لبه نواردار دارند)
  if (hasPvcEdges) {
    steps.push({
      id: 'pvc',
      stationCode: 'EDGE',
      title: 'نوار لبه چسبان (PVC)',
      stationBadge: '۲: PVC',
      active: true,
      done: false,
      note: part.pvc2mm ? 'نوار ۲ میل لبه جلو' : 'نوار ۱ میل لبه‌ها',
      reason: 'پوشش لبه‌های برش با نوار ضدآب',
    });
  }

  // فارسی‌بر ۴۵ درجه
  if (hasMiter) {
    steps.push({
      id: 'miter',
      stationCode: 'MITER',
      title: 'فارسی‌بر ۴۵ درجه',
      stationBadge: '۲: ۴۵°',
      active: true,
      done: false,
      note: `فارسی‌بر (${part.miter} لبه)`,
      reason: 'برش زاویه‌دار اتصالات فارسی',
    });
  }

  // شیار و سوراخ‌کاری
  if (hasGroove) {
    steps.push({
      id: 'groove',
      stationCode: 'GROOVE',
      title: 'شیار فیبر و سوراخ‌کاری لولا / پین طبقه',
      stationBadge: '۲: شیار',
      active: true,
      done: false,
      note: 'شیار ۴ میل فیبر پشت یا سوراخ‌کاری پیم طبقات',
      reason: 'مونتاژ قید و فیبر پشت‌بند',
    });
  }

  // تفکیک صریح مونتاژ و کنترل کیفیت به عنوان دو اقدام و مسئول مستقل:
  // اگر قطعه بخشی از یونیت یا بدنه است، گام مونتاژ مجزا دارد
  if (!part.isDoor) {
    steps.push({
      id: 'assm',
      stationCode: 'ASSM',
      title: 'مونتاژ یونیت و نصب یراق',
      stationBadge: '۷: مونتاژ',
      active: true,
      done: false,
      note: 'مونتاژ بدنه با پیچ ام‌دی‌اف / الیت و جاانداختن طبقات',
      reason: 'یکپارچه‌سازی قطعات بدنه در قالب یونیت',
    });
  }

  // گام پایانی برای تمام قطعات: کنترل کیفیت و بسته‌بندی نهایی
  steps.push({
    id: 'qc',
    stationCode: 'QC_PACK',
    title: 'کنترل کیفیت و بسته‌بندی نهایی',
    stationBadge: '۸: QC',
    active: true,
    done: false,
    note: 'بررسی ابعاد، لبه‌های نوار، سطوح و بسته‌بندی با فوم و نایلون حباب‌دار',
    reason: 'تحویل‌گیری، اعتبارسنجی ابعادی و صدور مجوز خروج به انبار/نصب',
  });

  return steps;
}

/**
 * دریافت مرحله فعال بعدی که هنوز انجام نشده است
 */
export function getNextStation(workflow?: WorkflowStep[]): { key: string; stationCode: string; badge: string; title: string } {
  if (!workflow || workflow.length === 0) {
    return { key: 'pvc', stationCode: 'EDGE', badge: '۲: PVC', title: 'نوار PVC' };
  }

  const activeSteps = workflow.filter((s) => s.active);
  const nextIncomplete = activeSteps.find((s) => s.id !== 'cut' && !s.done);

  if (!nextIncomplete) {
    const allDone = activeSteps.every((s) => s.done);
    return {
      key: 'qc',
      stationCode: 'QC_PACK',
      badge: allDone ? '✓ تکمیل' : 'کنترل کیفیت',
      title: allDone ? 'تکمیل شده' : 'کنترل کیفیت و بسته‌بندی',
    };
  }

  return {
    key: nextIncomplete.id,
    stationCode: nextIncomplete.stationCode || STATION_CODE_MAP[nextIncomplete.id] || 'SAW',
    badge: nextIncomplete.stationBadge || NEXT_STATION_BADGE[nextIncomplete.id] || nextIncomplete.title,
    title: nextIncomplete.title,
  };
}

/**
 * تعیین رنگ قطعه بر اساس وضعیت برش و ایستگاه بعدی
 */
export function getPartColorByStation(workflow?: WorkflowStep[], isCut = false): string {
  if (isCut) {
    return '#16a34a'; // سبز زمردی = بریده شده در ایستگاه برش
  }

  const next = getNextStation(workflow);
  return STATION_COLORS[next.key] || '#0284c7';
}
