/**
 * کتابخانهٔ ابزار و پروفایل‌های ماشین CNC (Tool Library & Machine Profiles)
 *
 * الهام‌گرفته از استانداردهای Vectric Aspire, Fusion 360 CAM و FusionCAM
 * برای سیستم‌های GRBL, Mach3, Fanuc و NCStudio.
 */

/* ────────────────────── کتابخانهٔ ابزار (Tool Library) ────────────────────── */

export const ROUTER_BIT_FAMILIES = {
  V_BIT: { id: 'V_BIT', label: 'تیغ V شکل (V-Bit)', artcamGroup: 'tpmDB_VBitTool' },
  BALL_NOSE: { id: 'BALL_NOSE', label: 'تیغ سرگرد / بال‌نوز (Ball Nose)', artcamGroup: 'tpmDB_BallnoseTool' },
  PROFILE_TT: { id: 'PROFILE_TT', label: 'تیغ پروفیل کلاسیک / تونیک (TT)', artcamGroup: 'tpmDB_OgeeTool' },
  END_MILL: { id: 'END_MILL', label: 'فریز کف‌تخت / اندمیل (End Mill)', artcamGroup: 'tpmDB_SlotDrillTool' },
  CUSTOM: { id: 'CUSTOM', label: 'تیغ فرم سفارشی کارگاه (Custom)', artcamGroup: 'tpmDB_RadiusedSlotDrillTool' },
};

export const TOOL_TYPES = {
  endmill: 'فریز نوک‌گرد (End Mill)',
  drill: 'مته (Drill Bit)',
  vbit: 'تیغه V شکل (V-Bit)',
  ballnose: 'فریز نوک‌کروی (Ball Nose)',
  compression: 'فریز فشاری (Compression)',
  profile_tt: 'تیغ پروفیل تونیک (TT)',
  custom: 'ابزار فرم سفارشی (Custom)',
};

/** ابزارهای پیش‌فرض کارگاه MDF و کاتالوگ واقعی tools.tdb (اسلات‌های T1..T12) */
export const TOOL_LIBRARY = [
  {
    id: 'endmill_6',
    label: 'فریز نوک‌گرد ⌀۶mm (TCU 6-22)',
    type: 'endmill',
    toolFamily: 'END_MILL',
    toolSlot: 1,
    artcamCode: 'TCU 6-22',
    diameter: 6,
    heightMm: 22,
    fluteCount: 2,
    maxDepthPerPass: 6,
    recommendedRampRatio: 0.5,
    feedCut: 12000,
    feedPlunge: 3000,
    suitableFor: ['profile_cut', 'groove', 'pocket'],
    color: '#0284c7',
    notes: 'ابزار اصلی برش و شیار — مناسب MDF ۱۶–۱۸ میل (رمپ ۱/۲ قطر توصیه‌شده)',
  },
  {
    id: 'endmill_4',
    label: 'فریز نوک‌گرد ⌀۴mm',
    type: 'endmill',
    toolFamily: 'END_MILL',
    toolSlot: 2,
    artcamCode: 'Endmill 4mm',
    diameter: 4,
    fluteCount: 2,
    maxDepthPerPass: 4,
    recommendedRampRatio: 0.5,
    feedCut: 9000,
    feedPlunge: 1500,
    suitableFor: ['groove_narrow', 'detail_cut'],
    color: '#7c3aed',
    notes: 'شیار باریک و جزئیات دقیق — مناسب فیبر ۴ میل و لاینر',
  },
  {
    id: 'drill_35',
    label: 'مته گازور لولا ⌀۳۵mm',
    type: 'drill',
    toolFamily: 'CUSTOM',
    toolSlot: 3,
    artcamCode: 'Hinge Drill 35mm',
    diameter: 35,
    maxDepthPerPass: 13,
    recommendedRampRatio: 0,
    feedCut: 300,
    feedPlunge: 100,
    suitableFor: ['drill'],
    color: '#22c55e',
    notes: 'مته فورستر برای گازور لولای بلوم System 32',
  },
  {
    id: 'drill_8',
    label: 'مته ⌀۸mm',
    type: 'drill',
    toolFamily: 'CUSTOM',
    toolSlot: 4,
    artcamCode: 'Drill 8mm',
    diameter: 8,
    maxDepthPerPass: 8,
    recommendedRampRatio: 0,
    feedCut: 400,
    feedPlunge: 150,
    suitableFor: ['drill'],
    color: '#16a34a',
    notes: 'مته عمومی برای سوراخ‌های میانی و System 32',
  },
  {
    id: 'vbit_60',
    label: 'تیغه V ⌀۱۹ زاویه ۹۰° (T-V 90-19)',
    type: 'vbit',
    toolFamily: 'V_BIT',
    toolSlot: 5,
    artcamCode: 'T-V 90-19',
    diameter: 19,
    angle: 90,
    maxDepthPerPass: 3,
    recommendedRampRatio: 0.5,
    feedCut: 12000,
    feedPlunge: 2400,
    suitableFor: ['engrave', 'v_carve'],
    color: '#f59e0b',
    notes: 'حکاکی و طرح V-Carve برای درب‌های CNC',
  },
  {
    id: 'compression_6',
    label: 'فریز فشاری ⌀۶mm',
    type: 'compression',
    toolFamily: 'END_MILL',
    toolSlot: 6,
    artcamCode: 'Compression 6mm',
    diameter: 6,
    fluteCount: 2,
    maxDepthPerPass: 8,
    recommendedRampRatio: 0.5,
    feedCut: 15000,
    feedPlunge: 3000,
    suitableFor: ['profile_cut_double_sided'],
    color: '#ef4444',
    notes: 'جلوگیری از دفرمه لبه — مناسب ورق دولایه (MDF روکش‌دار)',
  },
  {
    id: 'vbit_150_60',
    label: 'تیغ V زاویه ۱۵۰° قطر ۶۰mm (T-V 150-60)',
    type: 'vbit',
    toolFamily: 'V_BIT',
    toolSlot: 7,
    artcamCode: 'T-V 150-60',
    diameter: 60,
    angle: 150,
    maxDepthPerPass: 6,
    recommendedRampRatio: 0.5,
    feedCut: 12000,
    feedPlunge: 2400,
    suitableFor: ['v_carve', 'engrave', 'miter_corner'],
    color: '#d97706',
    notes: 'گوشه‌تیزکن و پخ سه‌بعدی درب قاب‌دار کارگاهی (tools.tdb)',
  },
  {
    id: 'vbit_120_30',
    label: 'تیغ V زاویه ۱۲۰° قطر ۳۰mm (T-V 120-30)',
    type: 'vbit',
    toolFamily: 'V_BIT',
    toolSlot: 8,
    artcamCode: 'T-V 120-30',
    diameter: 30,
    angle: 120,
    maxDepthPerPass: 5,
    recommendedRampRatio: 0.5,
    feedCut: 12000,
    feedPlunge: 2400,
    suitableFor: ['v_carve', 'engrave'],
    color: '#eab308',
    notes: 'حکاکی و خط‌انداز قاب کلاسیک (tools.tdb)',
  },
  {
    id: 'ballnose_6_5',
    label: 'تیغ بال‌نوز ⌀۶mm (TBN 6-5)',
    type: 'ballnose',
    toolFamily: 'BALL_NOSE',
    toolSlot: 9,
    artcamCode: 'TBN 6-5',
    diameter: 6,
    heightMm: 5,
    maxDepthPerPass: 5,
    recommendedRampRatio: 0.5,
    feedCut: 12000,
    feedPlunge: 3000,
    suitableFor: ['groove', 'fluted', 'ball_carve'],
    color: '#06b6d4',
    notes: 'شیار هلالی و نمای راه‌راه ظریف (tools.tdb)',
  },
  {
    id: 'ballnose_12_7',
    label: 'تیغ بال‌نوز ⌀۱۲.۷mm (TBN 12.7-9.5)',
    type: 'ballnose',
    toolFamily: 'BALL_NOSE',
    toolSlot: 10,
    artcamCode: 'TBN 12.7-9.5',
    diameter: 12.7,
    heightMm: 9.5,
    maxDepthPerPass: 6,
    recommendedRampRatio: 0.5,
    feedCut: 15000,
    feedPlunge: 3000,
    suitableFor: ['groove', 'pocket', 'ball_carve'],
    color: '#0891b2',
    notes: 'تخلیه و شیار هلالی پهن (tools.tdb)',
  },
  {
    id: 'profile_tt_31_8',
    label: 'تیغ پروفیل تونیک ⌀۳۱.۸mm (TT 31.8-15.9)',
    type: 'profile_tt',
    toolFamily: 'PROFILE_TT',
    toolSlot: 11,
    artcamCode: 'TT 31.8-15.9',
    diameter: 31.8,
    heightMm: 15.9,
    maxDepthPerPass: 7,
    recommendedRampRatio: 0.5,
    feedCut: 10800,
    feedPlunge: 2400,
    suitableFor: ['classic_profile', 'ogee', 'door_design'],
    color: '#9333ea',
    notes: 'ابزار قاب کلاسیک ناودانی/تونیک کارگاهی (tools.tdb)',
  },
  {
    id: 'profile_tt_19_10',
    label: 'تیغ پروفیل تونیک ⌀۱۹mm (TT 19-10)',
    type: 'profile_tt',
    toolFamily: 'PROFILE_TT',
    toolSlot: 12,
    artcamCode: 'TT 19-10',
    diameter: 19,
    heightMm: 10,
    maxDepthPerPass: 5.5,
    recommendedRampRatio: 0.5,
    feedCut: 10800,
    feedPlunge: 2400,
    suitableFor: ['classic_profile', 'tonic_profile', 'door_design'],
    color: '#a855f7',
    notes: 'تیغ پروفیل کلاسیک ظریف و پله‌ای (tools.tdb)',
  },
  {
    id: 'endmill_10',
    label: 'فریز کف‌تخت ⌀۱۰mm (Endmill 10mm)',
    type: 'endmill',
    toolFamily: 'END_MILL',
    toolSlot: 6,
    artcamCode: 'Endmill 10mm',
    diameter: 10,
    fluteCount: 2,
    maxDepthPerPass: 7,
    recommendedRampRatio: 0.5,
    feedCut: 15000,
    feedPlunge: 3000,
    suitableFor: ['pocket', 'surface_planing', 'profile_cut'],
    color: '#2563eb',
    notes: 'پاکت‌زنی و کف‌تراشی سریع کارگاهی',
  },
  {
    id: 'ballnose_25_4',
    label: 'تیغ بال‌نوز ⌀۲۵.۴mm (TBN 25.4-16)',
    type: 'ballnose',
    toolFamily: 'BALL_NOSE',
    toolSlot: 10,
    artcamCode: 'TBN 25.4-16',
    diameter: 25.4,
    heightMm: 16,
    maxDepthPerPass: 7,
    recommendedRampRatio: 0.5,
    feedCut: 15000,
    feedPlunge: 3000,
    suitableFor: ['pocket', 'ball_carve'],
    color: '#0e7490',
    notes: 'نوار قاب عریض و فرم هلالی بزرگ (tools.tdb)',
  },
  {
    id: 'custom_roundover',
    label: 'تیغ فرم سفارشی (Plunge Flat Roundover)',
    type: 'custom',
    toolFamily: 'CUSTOM',
    toolSlot: 12,
    artcamCode: 'Plunge Flat Roundover',
    diameter: 19,
    maxDepthPerPass: 5,
    recommendedRampRatio: 0.5,
    feedCut: 10800,
    feedPlunge: 2400,
    suitableFor: ['roundover', 'edge_profile', 'door_design'],
    color: '#ec4899',
    notes: 'تیغ فرم سفارشی ابزار لبه از پایگاه داده tools.tdb',
  },
];

/** جستجوی ابزارهای متعلق به یک خانواده استاندارد کاردو */
export function findToolsByFamily(toolFamily) {
  return TOOL_LIBRARY.filter((t) => t.toolFamily === toolFamily);
}

/** جستجوی ابزار مناسب برای یک عملیات */
export function findToolForOperation(operationType, diameterMm) {
  const candidates = TOOL_LIBRARY.filter((tool) =>
    tool.suitableFor.includes(operationType)
  );
  if (!candidates.length) return TOOL_LIBRARY[0]; // fallback
  if (diameterMm) {
    const exact = candidates.find((t) => t.diameter === diameterMm);
    if (exact) return exact;
    const closest = candidates.reduce((best, t) =>
      Math.abs(t.diameter - diameterMm) < Math.abs(best.diameter - diameterMm) ? t : best
    );
    return closest;
  }
  return candidates[0];
}

/* ────────────────────── پروفایل‌های ماشین (Machine Profiles) ────────────────────── */

export const MACHINE_PROFILES = {
  grbl: {
    id: 'grbl',
    label: 'GRBL (Arduino / Hobby CNC)',
    ext: 'nc',
    safeZ: 20,
    travelZ: 8,
    spindleRpm: 18000,
    feedCut: 4500,
    feedPlunge: 1400,
    // GRBL: M3 بدون صفر جلو، M5 توقف، پشتیبانی G41/G42 ندارد
    header: ['G21', 'G90', 'G17', 'G94'],
    spindleOn: (rpm) => `S${rpm} M3`,
    spindleOff: 'M5',
    coolantOn: null, // GRBL معمولاً coolant ندارد
    coolantOff: null,
    toolChange: (toolNumber) => `; TOOL CHANGE: Manual T${toolNumber} — Press Resume`,
    supportsArcs: false, // GRBL < 1.1 فقط خطی
    supportsToolComp: false, // G41/G42 پشتیبانی نمی‌شود
    endProgram: 'M30',
    notes: 'GRBL — سوراخ‌کاری فقط با G1 (بدون G81 سیکل)',
  },
  mach3: {
    id: 'mach3',
    label: 'Mach3 / استاندارد کارگاهی (.nc)',
    ext: 'nc',
    safeZ: 25,
    travelZ: 8,
    spindleRpm: 18000,
    feedCut: 4500,
    feedPlunge: 1400,
    header: ['G21', 'G90', 'G17', 'G40', 'G49', 'G80'],
    spindleOn: (rpm) => `S${rpm} M3`,
    spindleOff: 'M5',
    coolantOn: 'M8',
    coolantOff: 'M9',
    toolChange: (toolNumber) => `M06 T${toolNumber}`,
    supportsArcs: true,
    supportsToolComp: true, // G41/G42 پشتیبانی دارد
    endProgram: 'M30',
    notes: 'Mach3 — پشتیبانی کامل G2/G3 قوس و G41/G42 جبران شعاع',
  },
  fanuc: {
    id: 'fanuc',
    label: 'Fanuc 0i/31i (صنعتی)',
    ext: 'nc',
    safeZ: 30,
    travelZ: 10,
    spindleRpm: 18000,
    feedCut: 6000,
    feedPlunge: 1800,
    header: ['G21', 'G90', 'G17', 'G40', 'G49', 'G80', 'G54'],
    spindleOn: (rpm) => `S${rpm} M03`,
    spindleOff: 'M05',
    coolantOn: 'M08',
    coolantOff: 'M09',
    toolChange: (toolNumber) => `T${toolNumber} M06`,
    supportsArcs: true,
    supportsToolComp: true,
    endProgram: 'M30',
    notes: 'Fanuc — سیکل G81 سوراخ‌کاری، G41/G42 جبران شعاع، G43 طول ابزار',
  },
  syntec: {
    id: 'syntec',
    label: 'Syntec CNC صنعتی (.nc)',
    ext: 'nc',
    safeZ: 30,
    travelZ: 10,
    spindleRpm: 18000,
    feedCut: 6000,
    feedPlunge: 1800,
    header: ['G21', 'G90', 'G17', 'G40', 'G49', 'G80', 'G54'],
    spindleOn: (rpm) => `S${rpm} M3`,
    spindleOff: 'M5',
    coolantOn: 'M8',
    coolantOff: 'M9',
    toolChange: (toolNumber) => `T${toolNumber} M6`,
    supportsArcs: true,
    supportsToolComp: true,
    endProgram: 'M30',
    notes: 'Syntec — مشابه Fanuc با syntax کمی متفاوت',
  },
  ncstudio: {
    id: 'ncstudio',
    label: 'NcStudio / Weihong (.tap)',
    ext: 'tap',
    safeZ: 25,
    travelZ: 8,
    spindleRpm: 16000,
    feedCut: 4200,
    feedPlunge: 1200,
    header: ['G21', 'G90', 'G17'],
    spindleOn: (rpm) => `S${rpm} M3`,
    spindleOff: 'M5',
    coolantOn: null,
    coolantOff: null,
    toolChange: (toolNumber) => `; TOOL CHANGE: Manual T${toolNumber}`,
    supportsArcs: true,
    supportsToolComp: false,
    endProgram: 'M30',
    notes: 'NcStudio — پشتیبانی محدود G41/G42، بدون coolant خودکار',
  },
  artcam_gc: {
    id: 'artcam_gc',
    label: 'کارگاه ایران / ArtCAM (.GC)',
    ext: 'GC',
    safeZ: 17,
    travelZ: 17,
    zConvention: 'ARTCAM_POSITIVE_CUT',
    programEnvelope: '%',
    spindleRpm: 16000,
    supportedRpms: [15000, 16000],
    feedCut: 12000,
    feedPlunge: 3000,
    header: ['G90', 'G71', 'G40'],
    spindleOn: (rpm) => `S${Number(rpm) === 15000 ? 15000 : 16000}`,
    spindleOff: null,
    coolantOn: null,
    coolantOff: null,
    toolChange: (toolNumber) => `T${Math.min(12, Math.max(1, Number(toolNumber) || 1))}`,
    supportsArcs: true,
    supportsToolComp: false,
    endProgram: 'M30',
    secondaryEnd: 'M2',
    notes: 'فرمت استاندارد فایل‌های .GC کارگاهی (G90 G71 G40، ابزار T1..T12، اسپیندل S15000/S16000)',
  },
};

/**
 * تولید هدر G-Code بر اساس پروفایل ماشین
 */
export function generateGcodeHeader(profile, materialLabel, sheetDims, tool, options = {}) {
  const lines = [];
  const toolSlot = tool?.toolSlot ?? tool?.toolNumber ?? 1;
  const maxThickness = Number(options.maxThickness ?? sheetDims?.maxThickness ?? 0);
  const effectiveSafeZ =
    options.safeZOverride ??
    (profile.safeZ + (options.zOrigin === 'bed' ? maxThickness : 0));

  if (profile.programEnvelope === '%' || profile.zConvention === 'ARTCAM_POSITIVE_CUT') {
    lines.push('%');
    (profile.header || ['G90', 'G71', 'G40']).forEach((cmd) => lines.push(cmd));
    if (profile.spindleOn) lines.push(profile.spindleOn(profile.spindleRpm));
    lines.push(profile.toolChange(toolSlot));
    lines.push('G0 X0.000 Y0.000 F1000.000');
    lines.push(`G0 Z-${Number(profile.safeZ || 17).toFixed(3)}`);
    return lines;
  }

  lines.push(`( Kardo AI | Post: ${profile.label} )`);
  lines.push(`( Material: ${materialLabel} | Sheet: ${sheetDims.width}x${sheetDims.height} mm )`);
  lines.push(`( Tool: ${tool.label} | D${tool.diameter}mm )`);
  profile.header.forEach((cmd) => lines.push(cmd));
  lines.push(`G0 Z${effectiveSafeZ}`);
  lines.push(profile.toolChange(toolSlot));
  if (profile.spindleOn) lines.push(profile.spindleOn(profile.spindleRpm));
  if (profile.coolantOn) lines.push(profile.coolantOn);
  lines.push('G4 P1.0');
  return lines;
}

/**
 * تولید فوتر G-Code
 */
export function generateGcodeFooter(profile, options = {}) {
  const lines = [];
  const maxThickness = Number(options.maxThickness ?? 0);
  const effectiveSafeZ =
    options.safeZOverride ??
    (profile.safeZ + (options.zOrigin === 'bed' ? maxThickness : 0));

  if (profile.programEnvelope === '%' || profile.zConvention === 'ARTCAM_POSITIVE_CUT') {
    lines.push(`G0 Z-${Number(profile.safeZ || 17).toFixed(3)}`);
    lines.push('G0 X0 Y0');
    lines.push(profile.endProgram || 'M30');
    if (profile.secondaryEnd) lines.push(profile.secondaryEnd);
    lines.push('%');
    return lines;
  }

  if (profile.coolantOff) lines.push(profile.coolantOff);
  lines.push(profile.spindleOff || 'M5');
  lines.push(`G0 Z${effectiveSafeZ}`);
  lines.push('G0 X0.000 Y0.000');
  lines.push(profile.endProgram || 'M30');
  return lines;
}
