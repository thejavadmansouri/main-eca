/**
 * موتور قیمت‌گذاری، تعرفه‌های کارگاهی و آنالیز مالی پروژه (Pricing & Tariff Engine)
 * طراحی شده برای کارگاه‌های تولید MDF، دکوراسیون و کابینت‌سازی
 */

export const DEFAULT_TARIFFS = {
  // ۱. قیمت خرید هر ورق خام بر اساس متریال (تومان)
  sheetPrices: {
    white_16: 1850000,    // ام‌دی‌اف سفید صابونی ۱۶ میل (۲۴۴×۱۲۲)
    oak_18: 2950000,      // ام‌دی‌اف روکش بلوط ۱۸ میل
    walnut_18: 3450000,   // ام‌دی‌اف روکش گردو ۱۸ میل
    highgloss_16: 2550000,// هایگلاس براق ۱۶ میل
    fiber_4: 650000,      // فیبر ۳ یا ۴ میل پشت
    pvc_16: 3650000,      // ورق PVC فومیزه ضدآب ۱۶ میل
    raw_18: 2250000,      // ام‌دی‌اف خام ۱۸ میل
    marble_black: 18500000, // اسلب سنگ مرمر مشکی ۲۰ میل (۳۰۰×۱۵۰)
    quartz_white: 16500000, // اسلب کوارتز سفید رگه‌طلایی ۲۰ میل (۳۰۰×۱۵۰)
    alum_bronze: 1450000,   // پروفیل آلومینیوم برنز / مشکی گولا و فریم
    glass_smoked: 4200000,  // ورق شیشه سکوریت دودی ۴ میل (۲۴۴×۱۲۲)
    default_sheet: 1900000,
  },

  // ۲. جدول تعرفه خدمات و اجرت‌های کارگاهی (تومان)
  workshopServices: {
    cutPerSheet: 180000,            // اجرت برش به ازای هر ورق
    pvc1mmPerMeter: 14000,          // نوار پی‌وی‌سی ۱ میل به ازای هر متر
    pvc2mmPerMeter: 26000,          // نوار پی‌وی‌سی ۲ میل به ازای هر متر
    pvcWastePercent: 15,            // درصد ضریب پرتی و خاک‌خور نوار پی‌وی‌سی
    miter45PerMeter: 35000,         // اجرت فارسی‌بر ۴۵ درجه لبه‌ها به ازای هر متر
    lightLinerGroovePerMeter: 28000, // اجرت شیار شیار لاینر نوری توکار در هر متر
    steelStripPerMeter: 32000,      // اجرت شیار و نصب نوار استیل/تی در هر متر
    cncDoorPerSqm: 190000,          // اجرت دستگاه CNC برای حکاکی درب (هر مترمربع)
    sandingVacuumPerSqm: 460000,    // اجرت سنباده‌کاری و روکش وکیوم ممبران / رنگ (هر مترمربع)
  },

  // ۳. جدول قیمت یراق‌آلات مصرفی کارگاه (BOM)
  hardwareBOM: {
    hingeSoftClose: 48000,          // لولا گازور پمپی آرام‌بند کلیپسی (هر عدد)
    drawerSlideTandem: 270000,      // ریل تاندم مخفی فول‌اکستنشن / ساچمه‌ای ۳ تیکه (هر جفت)
    liftAventosHF: 1750000,         // جک اتوبوسی دو لنگه تاشو (Aventos HF)
    liftGasPiston: 90000,           // جک پمپی گازی معمولی ۱۰۰N/۱۲۰N
    cabinetLeg: 20000,              // پایه رگلاژی قابل تنظیم همراه با بست پاخور
    handleStandard: 65000,          // دستگیره فلزی مدرن / کلاسیک
    handleProfileGola: 95000,       // دستگیره مخفی آلومینیومی شاخه‌ای (هر متر)
    shelfPin: 3000,                 // پین نگهدارنده طبقه
    hangingBracket: 35000,          // یراق آویز کابینت هوایی (براکت مخفی)
  },

  // ۴. قوانین و ضرایب مالی پروژه
  financialRules: {
    workshopOverheadPercent: 10,    // درصد سربار، استهلاک ابزار، چسب و پیچ کارگاه
    profitMarginPercent: 25,        // درصد حاشیه سود خالص کارگاه
    installationPercent: 15,        // درصد اجرت حمل، طبقات و نصب کامل در محل
    transportFlatCost: 1200000,     // کرایه نیسان/وانت حمل به پروژه (تومان)
    discountAmount: 0,              // تخفیف ریالی روی کل فاکتور
    advancePaymentPercent: 50,      // درصد پیش‌پرداخت بیعانه جهت آغاز تولید
  },

  // ۵. خدمات و اجرت‌های سفارشی اضافه‌شده توسط کاربر (حک، کف‌تراش، برش خاص و ...)
  customServices: [],

  // ۶. ورق‌های خام سفارشی اضافه‌شده توسط کاربر
  customSheets: [],
};

const TARIFF_STORAGE_KEY = 'cabinet_studio_tariffs';

export function normalizeCurrencyUnit(unit) {
  return String(unit || '').toUpperCase() === 'RIAL' ? 'RIAL' : 'TOMAN';
}

export function currencyUnitLabel(unit) {
  return normalizeCurrencyUnit(unit) === 'RIAL' ? 'ریال' : 'تومان';
}

export function convertCurrencyAmount(amount, fromUnit = 'TOMAN', toUnit = 'TOMAN') {
  const num = Number(amount) || 0;
  const from = normalizeCurrencyUnit(fromUnit);
  const to = normalizeCurrencyUnit(toUnit);
  if (from === to) return Math.round(num);
  if (from === 'TOMAN' && to === 'RIAL') return Math.round(num * 10);
  return Math.round(num / 10);
}

export function formatMoney(amount, unit = 'TOMAN') {
  return `${Math.round(Number(amount) || 0).toLocaleString('fa-IR')} ${currencyUnitLabel(unit)}`;
}

/**
 * دریافت تعرفه‌های ذخیره‌شده کارگاه با قابلیت بازگشت به مقادیر پیش‌فرض
 */
export function getSavedTariffs() {
  try {
    const raw = localStorage.getItem(TARIFF_STORAGE_KEY);
    if (!raw) return DEFAULT_TARIFFS;
    const parsed = JSON.parse(raw);
    return {
      sheetPrices: { ...DEFAULT_TARIFFS.sheetPrices, ...(parsed.sheetPrices || {}) },
      workshopServices: { ...DEFAULT_TARIFFS.workshopServices, ...(parsed.workshopServices || {}) },
      hardwareBOM: { ...DEFAULT_TARIFFS.hardwareBOM, ...(parsed.hardwareBOM || {}) },
      financialRules: { ...DEFAULT_TARIFFS.financialRules, ...(parsed.financialRules || {}) },
      customServices: Array.isArray(parsed.customServices) ? parsed.customServices : [],
      customSheets: Array.isArray(parsed.customSheets) ? parsed.customSheets : [],
    };
  } catch {
    return DEFAULT_TARIFFS;
  }
}

/**
 * ذخیره تعرفه‌های جدید در localStorage
 */
export function saveTariffs(tariffs) {
  try {
    localStorage.setItem(TARIFF_STORAGE_KEY, JSON.stringify(tariffs));
  } catch (err) {
    console.error('خطا در ذخیره تعرفه‌های کارگاه:', err);
  }
}

/**
 * محاسبه دقیق بهای تمام‌شده، هزینه‌های کارگاه و قیمت نهایی فاکتور رسمی
 * @param {Array} orderList لیست سفارشات و یونیت‌های ثبت‌شده
 * @param {Object} nestingResult نتایج چیدمان بهینه برش روی ورق (در صورت وجود)
 * @param {Object} customTariffs تعرفه‌های کارگاه (اختیاری)
 */
export function calculateProjectPricing(orderList = [], nestingResult = null, customTariffs = null, options = {}) {
  const tariffs = customTariffs || getSavedTariffs();
  const displayUnit = normalizeCurrencyUnit(options?.currencyUnit || 'TOMAN');
  const conv = (n) => convertCurrencyAmount(n, 'TOMAN', displayUnit);

  // ۱. جمع‌آوری اطلاعات کلی قطعات، متراژها و یراق‌آلات
  let totalOrderArea = 0;
  let totalPvc1mm = 0;
  let totalPvc2mm = 0;
  let totalHinges = 0;
  let totalDrawers = 0;
  let totalLifts = 0;
  let totalLegs = 0;
  let totalHandles = 0;
  let totalMiter45Meters = 0;
  let totalLinerMeters = 0;
  let totalSteelStripMeters = 0;
  let totalCncDoorArea = 0;
  let totalSandingVacuumArea = 0;

  const customSheets = Array.isArray(tariffs.customSheets) ? tariffs.customSheets : [];
  const effectiveSheetPrices = { ...tariffs.sheetPrices };
  customSheets.forEach((cs) => {
    if (cs?.id && Number.isFinite(Number(cs.pricePerSheet))) {
      effectiveSheetPrices[cs.id] = Number(cs.pricePerSheet);
    }
  });

  // دسته‌بندی مساحت خالص بر اساس متریال برای تخمین ورق در صورت نبود نتیجه Nesting
  const materialAreas = {
    white_16: 0,
    oak_18: 0,
    walnut_18: 0,
    highgloss_16: 0,
    fiber_4: 0,
    pvc_16: 0,
    raw_18: 0,
    marble_black: 0,
    quartz_white: 0,
    alum_bronze: 0,
    glass_smoked: 0,
  };
  customSheets.forEach((cs) => {
    if (cs?.id && materialAreas[cs.id] === undefined) {
      materialAreas[cs.id] = 0;
    }
  });

  orderList.forEach((item) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    totalOrderArea += (item.totalArea || 0);
    totalPvc1mm += (item.totalPvc1mm || 0);
    totalPvc2mm += (item.totalPvc2mm || 0);

    // استخراج بدون دوباره‌شماری یراق: اولویت با hardwareList صریح، fallback به شمارنده‌های قدیمی
    const hwList = Array.isArray(item.hardwareList) ? item.hardwareList : [];
    let itemHinges = 0;
    let itemDrawers = 0;
    let itemLifts = 0;
    let itemLegs = 0;
    let itemHandles = 0;
    let hasHingeEntry = false;
    let hasSlideEntry = false;
    let hasLiftEntry = false;
    let hasLegEntry = false;
    let hasHandleEntry = false;

    hwList.forEach((h) => {
      const id = String(h?.id || '').toLowerCase();
      const lbl = String(h?.label || '');
      const hQty = (Number(h?.qty) || 0) * qty;
      if (id.includes('hinge') || lbl.includes('لولا')) {
        hasHingeEntry = true;
        itemHinges += hQty;
      } else if (id.includes('slide') || id.includes('runner') || lbl.includes('ریل')) {
        hasSlideEntry = true;
        itemDrawers += hQty;
      } else if (id.includes('lift') || id.includes('aventos') || lbl.includes('جک')) {
        hasLiftEntry = true;
        itemLifts += hQty;
      } else if (id.includes('leg') || lbl.includes('پایه')) {
        hasLegEntry = true;
        itemLegs += hQty;
      } else if (id.includes('handle') || lbl.includes('دستگیره')) {
        hasHandleEntry = true;
        itemHandles += hQty;
      }
    });

    totalHinges += hasHingeEntry ? itemHinges : (Number(item.totalHinges) || 0);
    totalDrawers += hasSlideEntry ? itemDrawers : (Number(item.totalDrawers) || 0);
    totalLifts += hasLiftEntry ? itemLifts : (Number(item.totalLifts) || 0);
    totalLegs += hasLegEntry
      ? itemLegs
      : (Number(item.totalLegs) || (item.itemType === 'cabinet' && item.cabType !== 'wall' ? 4 * qty : 0));
    totalHandles += hasHandleEntry
      ? itemHandles
      : (Number(item.totalHandles) || (item.handleType && item.handleType !== 'none' ? qty : 0));

    // محاسبه اجرت‌های ویژه از روی قطعات
    if (item.parts && Array.isArray(item.parts)) {
      item.parts.forEach((p) => {
        const pQty = (p.count || 1) * qty;
        const pArea = ((p.length || p.height || 0) * (p.width || 0) * pQty) / 1_000_000;

        // تفکیک متریال
        const matId = p.materialId || (p.thickness === 4 ? 'fiber_4' : p.isDoor ? 'oak_18' : 'white_16');
        if (materialAreas[matId] !== undefined) {
          materialAreas[matId] += pArea;
        } else {
          materialAreas.white_16 += pArea;
        }

        // بررسی کارهای خاص (فارسی‌بر، لاینر، استیل)
        if (p.isMiter45 || p.notes?.includes('فارسی')) {
          totalMiter45Meters += (((p.length || 0) * 2 + (p.width || 0) * 2) / 1000) * pQty;
        }
        if (p.hasLightLiner || p.notes?.includes('لاینر')) {
          totalLinerMeters += ((p.length || 0) / 1000) * pQty;
        }
        if (p.hasSteelStrip || p.notes?.includes('استیل')) {
          totalSteelStripMeters += ((p.length || 0) / 1000) * pQty;
        }
        if (p.isDoor && (p.style && p.style !== 'flat')) {
          totalCncDoorArea += pArea;
          totalSandingVacuumArea += pArea;
        }
      });
    } else {
      // تخمین بر اساس نوع یونیت
      if (item.materialType === 'oak' || item.materialType === 'walnut') {
        materialAreas.oak_18 += (item.totalArea || 0);
      } else {
        materialAreas.white_16 += (item.totalArea || 0);
      }
    }
  });

  // ۲. محاسبه تعداد ورق مصرفی واقعی (از Nesting یا ضریب بهره‌وری کارگاهی)
  // مساحت یک ورق استاندارد ۲۴۴×۱۲۲ = ۲.۹۷۶۸ مترمربع
  const SHEET_AREA = 2.977;
  const MATERIAL_SHEET_AREAS = {
    marble_black: 4.5,
    quartz_white: 4.5,
    alum_bronze: 0.3,
    glass_smoked: 2.977,
  };
  const ESTIMATED_EFFICIENCY = 0.80; // راندمان استاندارد ۸۰٪ در صورت نبود چیدمان

  const sheetUsage = {};
  let totalSheetsCount = 0;
  let totalSheetMaterialsCost = 0;

  // اگر نتیجه چندمتریاله Nesting موجود باشد، از تعداد ورق قطعی آن استفاده می‌کنیم
  const hasNestingSheets = Boolean(nestingResult && typeof nestingResult === 'object');

  Object.keys(materialAreas).forEach((matKey) => {
    let count = 0;
    let resolvedByNesting = false;
    if (hasNestingSheets) {
      if (nestingResult[matKey] && Array.isArray(nestingResult[matKey].sheets)) {
        count = nestingResult[matKey].totalNewSheets !== undefined
          ? nestingResult[matKey].totalNewSheets
          : nestingResult[matKey].sheets.length;
        resolvedByNesting = true;
      } else if (Array.isArray(nestingResult.groups)) {
        const found = nestingResult.groups.find((g) => g && g.materialId === matKey);
        if (found) {
          const groupRes = found.result || found;
          count = groupRes.totalNewSheets !== undefined
            ? groupRes.totalNewSheets
            : (Array.isArray(groupRes.sheets) ? groupRes.sheets.length : 0);
          resolvedByNesting = true;
        }
      }
    }

    if (!resolvedByNesting && count === 0) {
      const area = materialAreas[matKey] || 0;
      if (area > 0) {
        const matSheetArea = MATERIAL_SHEET_AREAS[matKey] || SHEET_AREA;
        count = Math.max(1, Math.ceil(area / (matSheetArea * ESTIMATED_EFFICIENCY)));
      }
    }

    if (count > 0) {
      const pricePerSheet = effectiveSheetPrices[matKey] || effectiveSheetPrices.default_sheet;
      const totalCost = count * pricePerSheet;
      sheetUsage[matKey] = {
        sheetCount: count,
        pricePerSheet,
        totalCost,
        area: materialAreas[matKey] || 0,
      };
      totalSheetsCount += count;
      totalSheetMaterialsCost += totalCost;
    }
  });

  // ۳. محاسبه اجرت خدمات کارگاهی (Workshop Wages & Services)
  const cutFee = totalSheetsCount * tariffs.workshopServices.cutPerSheet;

  // احتساب ضریب پرتی نوار PVC
  const pvcWasteFactor = 1 + (tariffs.workshopServices.pvcWastePercent || 15) / 100;
  const pvc1mmMetersEffective = totalPvc1mm * pvcWasteFactor;
  const pvc2mmMetersEffective = totalPvc2mm * pvcWasteFactor;
  const pvc1mmFee = Math.round(pvc1mmMetersEffective * tariffs.workshopServices.pvc1mmPerMeter);
  const pvc2mmFee = Math.round(pvc2mmMetersEffective * tariffs.workshopServices.pvc2mmPerMeter);
  const pvcTotalFee = pvc1mmFee + pvc2mmFee;

  const miter45Fee = Math.round(totalMiter45Meters * tariffs.workshopServices.miter45PerMeter);
  const linerFee = Math.round(totalLinerMeters * tariffs.workshopServices.lightLinerGroovePerMeter);
  const steelStripFee = Math.round(totalSteelStripMeters * tariffs.workshopServices.steelStripPerMeter);
  const cncFee = Math.round(totalCncDoorArea * tariffs.workshopServices.cncDoorPerSqm);
  const vacuumFee = Math.round(totalSandingVacuumArea * tariffs.workshopServices.sandingVacuumPerSqm);

  const customServicesList = Array.isArray(tariffs.customServices) ? tariffs.customServices : [];
  const customServicesBreakdown = customServicesList
    .filter((svc) => svc && svc.enabled !== false)
    .map((svc) => {
      const unit = svc.unit || 'عدد';
      const explicitQty = Number(svc.quantity);
      const qty =
        unit === 'ورق'
          ? (Number.isFinite(explicitQty) && explicitQty > 0 ? explicitQty : totalSheetsCount)
          : unit === 'مترمربع'
            ? (Number.isFinite(explicitQty) && explicitQty > 0 ? explicitQty : Number(totalOrderArea.toFixed(2)))
            : (Number.isFinite(explicitQty) ? Math.max(0, explicitQty) : 0);
      const rate = Math.max(0, Number(svc.rate) || 0);
      const totalCost = Math.round(qty * rate);
      return {
        id: svc.id,
        name: svc.name,
        category: svc.category || 'CNC',
        unit,
        quantity: qty,
        rate,
        totalCost,
      };
    });
  const customServicesTotal = customServicesBreakdown.reduce((sum, s) => sum + s.totalCost, 0);

  const totalServicesCost =
    cutFee + pvcTotalFee + miter45Fee + linerFee + steelStripFee + cncFee + vacuumFee + customServicesTotal;

  // ۴. محاسبه جدول یراق‌آلات پروژه (Hardware BOM Cost)
  const hingesCost = totalHinges * tariffs.hardwareBOM.hingeSoftClose;
  const drawersCost = totalDrawers * tariffs.hardwareBOM.drawerSlideTandem;
  const liftsCost = totalLifts * tariffs.hardwareBOM.liftAventosHF;
  const legsCost = totalLegs * tariffs.hardwareBOM.cabinetLeg;
  const handlesCost = totalHandles * tariffs.hardwareBOM.handleStandard;
  const totalHardwareCost = hingesCost + drawersCost + liftsCost + legsCost + handlesCost;

  // ۵. جمع بهای تمام‌شده مستقیم کارگاه (Direct Cost)
  const directWorkshopCost = totalSheetMaterialsCost + totalServicesCost + totalHardwareCost;

  // ۶. محاسبه سربار و استهلاک کارگاه (Overhead)
  const overheadPercent = tariffs.financialRules.workshopOverheadPercent || 10;
  const overheadCost = Math.round(directWorkshopCost * (overheadPercent / 100));

  // جمع هزینه تمام‌شده واقعی با سربار
  const totalInternalCost = directWorkshopCost + overheadCost;

  // ۷. محاسبه سود ناخالص کارگاه (Profit Margin)
  const profitMarginPercent = tariffs.financialRules.profitMarginPercent || 25;
  const profitAmount = Math.round(totalInternalCost * (profitMarginPercent / 100));

  // مبلغ پایه ساخت و تحویل درب کارگاه
  const fabricationSubtotal = totalInternalCost + profitAmount;

  // ۸. هزینه حمل و نصب در محل پروژه
  const installationPercent = tariffs.financialRules.installationPercent || 15;
  const installationFee = Math.round(fabricationSubtotal * (installationPercent / 100));
  const transportCost = tariffs.financialRules.transportFlatCost || 0;

  // ۹. مبالغ نهایی فاکتور رسمی مشتری
  const grossCustomerTotal = fabricationSubtotal + installationFee + transportCost;
  const discountAmount = tariffs.financialRules.discountAmount || 0;
  const finalPayableTotal = Math.max(0, grossCustomerTotal - discountAmount);

  // ۱۰. پیش‌پرداخت بیعانه و مانده حساب
  const advancePercent = tariffs.financialRules.advancePaymentPercent || 50;
  const advancePaymentAmount = Math.round(finalPayableTotal * (advancePercent / 100));
  const remainingBalance = finalPayableTotal - advancePaymentAmount;

  return {
    currencyUnit: displayUnit,
    // خلاصه مقادیر فیزیکی
    metrics: {
      totalOrderArea,
      totalSheetsCount,
      totalPvc1mmMeters: totalPvc1mm,
      totalPvc2mmMeters: totalPvc2mm,
      totalPvc1mmEffective: pvc1mmMetersEffective,
      totalPvc2mmEffective: pvc2mmMetersEffective,
      totalHinges,
      totalDrawers,
      totalLifts,
      totalLegs,
      totalHandles,
      totalMiter45Meters,
      totalLinerMeters,
      totalSteelStripMeters,
      totalCncDoorArea,
      totalSandingVacuumArea,
    },

    // تفکیک مصالح ورق
    sheetUsage: Object.fromEntries(
      Object.entries(sheetUsage).map(([k, v]) => [
        k,
        {
          ...v,
          pricePerSheet: conv(v.pricePerSheet),
          totalCost: conv(v.totalCost),
        },
      ])
    ),
    totalSheetMaterialsCost: conv(totalSheetMaterialsCost),

    // تفکیک اجرت‌های کارگاه
    servicesBreakdown: {
      cutFee: conv(cutFee),
      pvc1mmFee: conv(pvc1mmFee),
      pvc2mmFee: conv(pvc2mmFee),
      pvcTotalFee: conv(pvcTotalFee),
      miter45Fee: conv(miter45Fee),
      linerFee: conv(linerFee),
      steelStripFee: conv(steelStripFee),
      cncFee: conv(cncFee),
      vacuumFee: conv(vacuumFee),
      customServices: customServicesBreakdown.map((s) => ({
        ...s,
        rate: conv(s.rate),
        totalCost: conv(s.totalCost),
      })),
      customServicesTotal: conv(customServicesTotal),
      totalServicesCost: conv(totalServicesCost),
    },

    // تفکیک یراق‌آلات
    hardwareBreakdown: {
      hingesCost: conv(hingesCost),
      drawersCost: conv(drawersCost),
      liftsCost: conv(liftsCost),
      legsCost: conv(legsCost),
      handlesCost: conv(handlesCost),
      totalHardwareCost: conv(totalHardwareCost),
    },

    // تحلیل مالی کارگاه (دید اختصاصی کارگاه)
    workshopAnalysis: {
      directWorkshopCost: conv(directWorkshopCost),
      overheadPercent,
      overheadCost: conv(overheadCost),
      totalInternalCost: conv(totalInternalCost),
      profitMarginPercent,
      profitAmount: conv(profitAmount),
      realProfitPercentage: totalInternalCost > 0 ? ((profitAmount / totalInternalCost) * 100).toFixed(1) : 0,
    },

    // فاکتور رسمی مشتری (دید کارفرما)
    customerInvoice: {
      fabricationSubtotal: conv(fabricationSubtotal),
      installationPercent,
      installationFee: conv(installationFee),
      transportCost: conv(transportCost),
      grossCustomerTotal: conv(grossCustomerTotal),
      discountAmount: conv(discountAmount),
      finalPayableTotal: conv(finalPayableTotal),
      advancePercent,
      advancePaymentAmount: conv(advancePaymentAmount),
      remainingBalance: conv(remainingBalance),
    },
  };
}
