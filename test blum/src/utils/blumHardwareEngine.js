/**
 * موتور مهندسی یراق‌آلات بلوم (Blum Hardware Physics & Verification Engine)
 *
 * مرجع استاندارد: Julius Blum GmbH — Product Catalogue & Planning Manual 2024/2025
 * شامل محاسبه وزن فیزیکی بر اساس چگالی متریال، تعداد لولا، طول نامی ریل کشو
 * و محاسبه فاکتور توان (Power Factor) جک‌های بالابر AVENTOS.
 */

export const MATERIAL_DENSITIES = {
  MDF: { core: 'MDF', densityKgM3: 750, label: 'ام‌دی‌اف استاندارد (۷۵۰ kg/m³)' },
  PVC: { core: 'PVC', densityKgM3: 550, label: 'پی‌وی‌سی فومیزه ضدآب (۵۵۰ kg/m³)' },
  HDF: { core: 'HDF', densityKgM3: 850, label: 'فیبر اچ‌دی‌اف (۸۵۰ kg/m³)' },
  WOOD: { core: 'WOOD', densityKgM3: 700, label: 'روکش/چوب طبیعی (۷۰۰ kg/m³)' },
  GLASS: { core: 'GLASS', densityKgM3: 2500, label: 'شیشه سکوریت (۲۵۰۰ kg/m³)' },
  PARTICLE_BOARD: { core: 'PARTICLE_BOARD', densityKgM3: 680, label: 'نئوپان ملامینه (۶۸۰ kg/m³)' },
};

export function inferMaterialCore(materialId = '') {
  const id = String(materialId).toLowerCase();
  if (id.includes('pvc') || id.includes('waterproof')) return 'PVC';
  if (id.includes('fiber') || id.includes('hdf')) return 'HDF';
  if (id.includes('oak') || id.includes('walnut') || id.includes('beech') || id.includes('wood')) return 'WOOD';
  if (id.includes('glass')) return 'GLASS';
  return 'MDF';
}

export function calculatePartWeightKg(widthMm, heightMm, thicknessMm, materialCore = 'MDF') {
  const spec = MATERIAL_DENSITIES[String(materialCore).toUpperCase()] || MATERIAL_DENSITIES.MDF;
  if (widthMm <= 0 || heightMm <= 0 || thicknessMm <= 0) {
    return { weightKg: 0, note: 'ابعاد نامعتبر' };
  }
  const volumeM3 = (widthMm / 1000) * (heightMm / 1000) * (thicknessMm / 1000);
  const weightKg = Math.round(volumeM3 * spec.densityKgM3 * 100) / 100;
  return { weightKg, note: spec.label };
}

export function calculateBlumHingeCount(doorHeightMm, doorWeightKg = 5) {
  if (doorHeightMm <= 900 && doorWeightKg <= 7) {
    return { count: 2, reason: 'ارتفاع تا ۹۰۰mm و وزن تا ۷kg (۲ لولا بلوم 71B3550)' };
  }
  if (doorHeightMm <= 1600 && doorWeightKg <= 12) {
    return { count: 3, reason: 'ارتفاع ۹۰۰ تا ۱۶۰۰mm یا وزن تا ۱۲kg (۳ لولا بلوم)' };
  }
  if (doorHeightMm <= 2000 && doorWeightKg <= 17) {
    return { count: 4, reason: 'ارتفاع ۱۶۰۰ تا ۲۰۰۰mm یا وزن تا ۱۷kg (۴ لولا بلوم)' };
  }
  return { count: 5, reason: 'ارتفاع بالای ۲۰۰۰mm یا وزن سنگین (۵ لولا بلوم)' };
}

/**
 * انتخاب خودکار نوع خم بازوی لولای بلوم (CLIP top BLUMOTION 110°) بر اساس نوع اورلی درب (Polyboard)
 *   - full_overlay (روبند کامل)  → لولای ساده (Straight / 0mm) — کد 71B3550
 *   - half_overlay (نیم‌روبند)   → لولای نیم‌خم (Half-Cranked / 9.5mm) — کد 71B3650
 *   - inset (توکار داخل کادر)    → لولای تمام‌خم (Full-Cranked / 18mm) — کد 71B3750
 *   - custom (سفارشی میلی‌متری) → تشخیص هوشمند از میزان همپوشانی سمت لولا نسبت به ضخامت دیواره
 */
export function selectBlumHingeCranking(
  overlayMode = 'full_overlay',
  { thickness = 18, overlayLeftMm, overlayRightMm, hingeSide = 'left' } = {},
) {
  let effectiveMode = String(overlayMode || 'full_overlay').toLowerCase();

  if (effectiveMode === 'custom') {
    const sideOv = Number(
      hingeSide === 'right'
        ? (overlayRightMm ?? overlayLeftMm ?? thickness - 2)
        : (overlayLeftMm ?? overlayRightMm ?? thickness - 2),
    );
    if (!Number.isFinite(sideOv) || sideOv <= 0) {
      effectiveMode = 'inset';
    } else if (sideOv <= thickness * 0.6) {
      effectiveMode = 'half_overlay';
    } else {
      effectiveMode = 'full_overlay';
    }
  }

  if (effectiveMode === 'half_overlay') {
    return {
      id: 'hw_hinge_half',
      overlayMode: 'half_overlay',
      cranking: 'half_cranked',
      crankingMm: 9.5,
      code: '71B3650',
      labelFa: 'لولای نیم‌خم (Half-Cranked / 9.5mm)',
      shortLabelFa: 'نیم‌خم ۹.۵mm',
      labelEn: 'Half-Cranked / 9.5mm',
    };
  }

  if (effectiveMode === 'inset') {
    return {
      id: 'hw_hinge_inset',
      overlayMode: 'inset',
      cranking: 'full_cranked',
      crankingMm: 18,
      code: '71B3750',
      labelFa: 'لولای تمام‌خم (Full-Cranked / 18mm)',
      shortLabelFa: 'تمام‌خم ۱۸mm',
      labelEn: 'Full-Cranked / 18mm',
    };
  }

  return {
    id: 'hw_hinge',
    overlayMode: 'full_overlay',
    cranking: 'straight',
    crankingMm: 0,
    code: '71B3550',
    labelFa: 'لولای ساده (Straight / 0mm)',
    shortLabelFa: 'ساده ۰mm',
    labelEn: 'Straight / 0mm',
  };
}

export function selectBlumRunnerLength(cabinetDepthMm, carcassThicknessMm = 16, backThicknessMm = 4, backMode = 'GROOVED') {
  const backSpace = backMode === 'FULL' ? carcassThicknessMm : backThicknessMm + 15;
  const actualInternalDepthMm = cabinetDepthMm - backSpace;
  const standardNLs = [650, 600, 550, 500, 450, 400, 350, 300, 270];

  for (const nl of standardNLs) {
    const minRequired = nl + 3;
    if (actualInternalDepthMm >= minRequired) {
      return {
        nominalLengthMm: nl,
        minInternalDepthRequiredMm: minRequired,
        actualInternalDepthMm,
        valid: true,
        note: `ریل بلوم طول نامی ${nl}mm (عمق داخلی مفید ${actualInternalDepthMm}mm)`,
      };
    }
  }

  return {
    nominalLengthMm: 270,
    minInternalDepthRequiredMm: 273,
    actualInternalDepthMm,
    valid: false,
    note: `عمق مفید (${actualInternalDepthMm}mm) از حداقل ریل ۲۷۰mm کمتر است`,
  };
}

export const BLUM_AVENTOS_MODELS = [
  { code: '20F2200', series: 'AVENTOS_HF', label: 'اونتوس HF سبک (LF)', minH: 480, maxH: 1040, maxW: 1800, minPF: 2600, maxPF: 5500 },
  { code: '20F2500', series: 'AVENTOS_HF', label: 'اونتوس HF متوسط (MF)', minH: 480, maxH: 1040, maxW: 1800, minPF: 5350, maxPF: 10150 },
  { code: '20F2800', series: 'AVENTOS_HF', label: 'اونتوس HF سنگین (HF)', minH: 480, maxH: 1040, maxW: 1800, minPF: 9000, maxPF: 17250 },
  { code: '22K2300', series: 'AVENTOS_HK_TOP', label: 'اونتوس HK-top سبک', minH: 205, maxH: 600, maxW: 1800, minPF: 420, maxPF: 930 },
  { code: '22K2500', series: 'AVENTOS_HK_TOP', label: 'اونتوس HK-top استاندارد', minH: 205, maxH: 600, maxW: 1800, minPF: 930, maxPF: 2800 },
  { code: '22K2700', series: 'AVENTOS_HK_TOP', label: 'اونتوس HK-top قوی', minH: 205, maxH: 600, maxW: 1800, minPF: 3200, maxPF: 9000 },
  { code: '20K2B00', series: 'AVENTOS_HK_S', label: 'اونتوس HK-S یونیت کوتاه', minH: 180, maxH: 400, maxW: 1000, minPF: 220, maxPF: 500 },
];

export function evaluateBlumAventosLift(series, cabinetHeightMm, cabinetWidthMm, frontThicknessMm = 18, materialCore = 'MDF') {
  const { weightKg } = calculatePartWeightKg(cabinetWidthMm, cabinetHeightMm, frontThicknessMm, materialCore);
  const pf = Math.round(cabinetHeightMm * (weightKg + 0.3));
  const candidates = BLUM_AVENTOS_MODELS.filter((m) => m.series === series);
  if (!candidates.length) {
    return { powerFactor: pf, weightKg, mechanism: null, valid: false, message: `مدل ${series} پشتیبانی نمی‌شود` };
  }
  const sample = candidates[0];
  if (cabinetHeightMm < sample.minH || cabinetHeightMm > sample.maxH) {
    return {
      powerFactor: pf,
      weightKg,
      mechanism: candidates[0],
      valid: false,
      message: `ارتفاع ${cabinetHeightMm}mm خارج از بازه ${series} (${sample.minH}–${sample.maxH}mm)`,
    };
  }
  const match =
    candidates.find((m) => pf >= m.minPF && pf <= m.maxPF) ||
    (pf < candidates[0].minPF ? candidates[0] : candidates[candidates.length - 1]);

  return {
    powerFactor: pf,
    weightKg,
    mechanism: match,
    valid: pf >= match.minPF && pf <= match.maxPF,
    message: `${match.label} (${match.code}) — PF=${pf.toLocaleString('fa-IR')} | وزن نما ${weightKg}kg`,
  };
}
