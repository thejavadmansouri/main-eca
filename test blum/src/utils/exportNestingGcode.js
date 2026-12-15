import { saveTextFile } from './saveFile.js';
import { computeCncParams } from './nestingCnc.js';
import { resolvePartProfile } from './workflowGenerator.js';
import {
  MACHINE_PROFILES,
  generateGcodeHeader,
  generateGcodeFooter,
} from './toolLibrary.js';
import { generateHelicalRamp, generateZigzagRamp, selectRampType } from './helicalRamp.js';
import { inferMaterialCore } from './blumHardwareEngine.js';

export const GCODE_PROFILES = {
  mach3: {
    id: 'mach3',
    label: 'Mach3 / استاندارد کارگاهی (.nc)',
    ext: 'nc',
    safeZ: 25,
    travelZ: 8,
    spindleRpm: 18000,
    feedCut: 4500,
    feedPlunge: 1400,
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
  },
  artcam_gc: {
    id: 'artcam_gc',
    label: 'کارگاه ایران / ArtCAM (.GC)',
    ext: 'GC',
    safeZ: 17,
    travelZ: 17,
    spindleRpm: 16000,
    feedCut: 12000,
    feedPlunge: 3000,
  },
};

function fmt(n) {
  return Number(n || 0).toFixed(3);
}

/**
 * تبدیل عمق برش از سطح ورق به مختصات Z دستگاه بر اساس مبدأ Z0 ('top' | 'bed')
 * و قرارداد جهت Z ماشین (استاندارد منفی یا ArtCAM Positive-Cut)
 */
function toCncZ(cutDepthFromTop, thicknessMm, zOrigin = 'top', zConvention = 'STANDARD') {
  if (zConvention === 'ARTCAM_POSITIVE_CUT') {
    return cutDepthFromTop;
  }
  if (zOrigin === 'bed') {
    return thicknessMm - cutDepthFromTop;
  }
  return -cutDepthFromTop;
}

/**
 * تبدیل مستطیل مختصات SVG (بالا-چپ) به مختصات میز CNC (پایین-چپ مثبت)
 */
function rectToCncBounds(sheetH, part) {
  const xMin = Number(part.x || 0);
  const yMin = Math.max(0, Number(sheetH || 0) - Number(part.y || 0) - Number(part.height || 0));
  return {
    xMin,
    yMin,
    w: Number(part.width || 0),
    h: Number(part.height || 0),
  };
}

/**
 * تولید G-Code قطعه شامل: سوراخ‌های گازور/System32، شیار فیبر ۴mm و برش کانتور محیطی با تَب و پله عمقی
 */
function emitPartToolpaths(lines, sheetH, part, idx, cnc, cfg, zOrigin, extraOpts = {}) {
  const {
    leadInMm = 5,
    supportsToolComp = false,
    useControllerComp = supportsToolComp,
    supportsArcs = true,
    rampType = 'none',
    rampAngle = 5,
    toolSlot = 1,
    zConvention = 'STANDARD',
  } = extraOpts;
  const applyControllerComp = Boolean(supportsToolComp && useControllerComp);
  const thickness = Number(part.thickness || 18);
  const profile = resolvePartProfile(part);
  const { xMin, yMin, w, h } = rectToCncBounds(sheetH, part);
  const halfBit = cnc.bitDiameter / 2;
  const effectiveZSafe =
    zConvention === 'ARTCAM_POSITIVE_CUT'
      ? -Math.abs(cfg.travelZ || 17)
      : cfg.travelZ + (zOrigin === 'bed' ? thickness : 0);

  lines.push(`( --- Part #${idx + 1}: ${part.name || 'Part'} [${Math.round(w)}x${Math.round(h)} mm] --- )`);

  // ۱. عملیات سوراخ‌کاری و برش‌های دایره‌ای (بدون G41 کنترلر؛ جبران در مرکز/شعاع دایره محاسبه می‌شود)
  const holes = [...(cnc.holeOps || [])];
  if (holes.length === 0 && (profile.features?.hasHingeDrill || part.isDoor)) {
    const edgeOffset = 22.5;
    if (h >= w) {
      holes.push({ x: edgeOffset, y: Math.min(100, h * 0.25), d: 35, depth: 12.5 });
      if (h >= 300) holes.push({ x: edgeOffset, y: h - Math.min(100, h * 0.25), d: 35, depth: 12.5 });
    } else {
      holes.push({ x: Math.min(100, w * 0.25), y: edgeOffset, d: 35, depth: 12.5 });
      if (w >= 300) holes.push({ x: w - Math.min(100, w * 0.25), y: edgeOffset, d: 35, depth: 12.5 });
    }
  }

  const resolveHole = (hole) => {
    const rawX = Number(hole.x ?? 22.5);
    const rawY = Number(hole.y ?? 100);
    const localX = part.rotated ? Math.min(w, Math.max(0, rawY)) : Math.min(w, Math.max(0, rawX));
    const localY = part.rotated ? Math.min(h, Math.max(0, h - rawX)) : Math.min(h, Math.max(0, rawY));
    const boreD = Number(hole.d || 35);
    const isThrough =
      hole.depth === 'عبور' ||
      String(hole.depth || '').toLowerCase() === 'through' ||
      Number(hole.depth) >= thickness;
    const boreDepth = isThrough ? cnc.cutDepthMm : Number(hole.depth ?? 12.5);
    return {
      hx: xMin + localX,
      hy: yMin + localY,
      boreD,
      boreDepth,
      isThrough,
    };
  };

  const resolvedHoles = holes.map(resolveHole);
  // سوراخ‌های بزرگ (> 35mm مثل دودکش هود) یا برش‌های عبوری هرگز نباید با سیکل G81 سطحی سوراخ شوند
  const g81Candidates = supportsArcs
    ? resolvedHoles.filter((rh) => rh.boreD <= 35 && !rh.isThrough)
    : [];
  const pocketOrSingleHoles = supportsArcs
    ? resolvedHoles.filter((rh) => rh.boreD > 35 || rh.isThrough)
    : resolvedHoles;

  if (g81Candidates.length > 1) {
    const byDepth = new Map();
    g81Candidates.forEach((rh) => {
      const key = rh.boreDepth.toFixed(3);
      if (!byDepth.has(key)) byDepth.set(key, []);
      byDepth.get(key).push(rh);
    });
    for (const [, group] of byDepth.entries()) {
      if (group.length > 1) {
        lines.push(`( Drill Cycle G81 — Depth=${group[0].boreDepth}mm )`);
        const first = group[0];
        const zStart = toCncZ(-2, thickness, zOrigin, zConvention);
        const zTarget = toCncZ(first.boreDepth, thickness, zOrigin, zConvention);
        lines.push(`G0 X${fmt(first.hx)} Y${fmt(first.hy)}`);
        lines.push(`G0 Z${fmt(zStart)}`);
        lines.push(`G98 G81 X${fmt(first.hx)} Y${fmt(first.hy)} Z${fmt(zTarget)} R${fmt(zStart)} F${cfg.feedPlunge}`);
        group.slice(1).forEach((rh) => {
          lines.push(`X${fmt(rh.hx)} Y${fmt(rh.hy)}`);
        });
        lines.push('G80'); // لغو سیکل
        lines.push(`G0 Z${fmt(effectiveZSafe)}`);
      } else {
        pocketOrSingleHoles.push(...group);
      }
    }
  } else if (g81Candidates.length === 1) {
    pocketOrSingleHoles.push(...g81Candidates);
  }

  // پاکت/فرزکاری دایره‌ای یا تک‌سوراخ (مناسب دودکش هود، سوراخ عبوری و کنترلرهای بدون G81)
  pocketOrSingleHoles.forEach((rh, hIdx) => {
    const { hx, hy, boreD, boreDepth } = rh;
    const pocketR = Math.max(0.5, boreD / 2 - halfBit);
    const holePasses = boreD > cnc.bitDiameter + 1
      ? Math.max(1, Math.ceil(boreDepth / cnc.stepDownMm))
      : 1;

    lines.push(`( Hole/Pocket #${hIdx + 1}: D=${boreD}mm, Depth=${boreDepth}mm${part.rotated ? ', Rotated 90' : ''} )`);
    lines.push(`G0 X${fmt(hx)} Y${fmt(hy)}`);
    lines.push(`G0 Z${fmt(toCncZ(-2, thickness, zOrigin, zConvention))}`);

    for (let hp = 1; hp <= holePasses; hp++) {
      const passDepth = holePasses === 1 ? boreDepth : Math.min(boreDepth, hp * cnc.stepDownMm);
      const zTarget = toCncZ(passDepth, thickness, zOrigin, zConvention);
      lines.push(`G1 Z${fmt(zTarget)} F${cfg.feedPlunge}`);
      if (boreD > cnc.bitDiameter + 1) {
        lines.push(`G1 X${fmt(hx + pocketR)} Y${fmt(hy)} F${cfg.feedCut}`);
        if (supportsArcs) {
          lines.push(`G2 X${fmt(hx + pocketR)} Y${fmt(hy)} I${fmt(-pocketR)} J0.000 F${cfg.feedCut}`);
        } else {
          // GRBL: تقریب دایره با خطوط
          const steps = 12;
          for (let s = 1; s <= steps; s++) {
            const angle = (s / steps) * Math.PI * 2;
            lines.push(`G1 X${fmt(hx + pocketR * Math.cos(angle))} Y${fmt(hy + pocketR * Math.sin(angle))} F${cfg.feedCut}`);
          }
        }
        lines.push(`G1 X${fmt(hx)} Y${fmt(hy)}`);
      }
    }
    lines.push(`G0 Z${fmt(effectiveZSafe)}`);
  });

  // ۲. شیار فیبر ۴mm پشت یا لاینر نوری (Grooves)
  if (profile.features?.hasBackGroove || (Array.isArray(cnc.grooveOps) && cnc.grooveOps.length > 0)) {
    const grooveInset = 18;
    const grooveZ = toCncZ(7.5, thickness, zOrigin, zConvention);
    if (w >= 80 && h >= 80) {
      lines.push(`( Back / Liner Groove Offset ${grooveInset}mm )`);
      lines.push(`G0 X${fmt(xMin + grooveInset)} Y${fmt(yMin + 10)}`);
      lines.push(`G1 Z${fmt(grooveZ)} F${cfg.feedPlunge}`);
      lines.push(`G1 Y${fmt(yMin + h - 10)} F${cfg.feedCut}`);
      lines.push(`G0 Z${fmt(effectiveZSafe)}`);
    }
  }

  // ۳. برش کانتور محیطی بدون جبران مضاعف (یا G41 روی مختصات اسمی، یا G40 با پیش‌آفست halfBit)
  const contourOffset = applyControllerComp ? 0 : halfBit;
  const ox0 = xMin - contourOffset;
  const oy0 = yMin - contourOffset;
  const ox1 = xMin + w + contourOffset;
  const oy1 = yMin + h + contourOffset;
  const tabZ = toCncZ(Math.max(0, cnc.cutDepthMm - 3.5), thickness, zOrigin, zConvention);
  const halfTab = (cnc.tabLengthMm || 8) / 2;

  const emitEdgeWithTab = (ax, ay, bx, by, useTab) => {
    const segLen = Math.hypot(bx - ax, by - ay);
    if (!useTab || segLen < halfTab * 4 + 20) {
      lines.push(`G1 X${fmt(bx)} Y${fmt(by)} F${cfg.feedCut}`);
      return;
    }
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const ux = (bx - ax) / segLen;
    const uy = (by - ay) / segLen;
    lines.push(`G1 X${fmt(mx - ux * halfTab)} Y${fmt(my - uy * halfTab)} F${cfg.feedCut}`);
    lines.push(`G1 Z${fmt(tabZ)} F${cfg.feedPlunge}`);
    lines.push(`G1 X${fmt(mx + ux * halfTab)} Y${fmt(my + uy * halfTab)} F${cfg.feedCut}`);
    lines.push(`G1 Z${fmt(toCncZ(cnc.cutDepthMm, thickness, zOrigin, zConvention))} F${cfg.feedPlunge}`);
    lines.push(`G1 X${fmt(bx)} Y${fmt(by)} F${cfg.feedCut}`);
  };

  // Lead-in: ورود از بیرون کانتور به نقطهٔ شروع
  // با G41 (جبران سمت چپ)، پیمایش ساعتگرد (CW) ابزار را بیرون کانتور نگه می‌دارد.
  const leadInX = ox0 - leadInMm;
  const leadInY = applyControllerComp ? oy0 - leadInMm : oy0 + leadInMm;
  const leadOutX = ox0 - leadInMm;
  const leadOutY = oy0 - leadInMm;

  for (let pass = 1; pass <= cnc.passes; pass++) {
    const depth = Math.min(cnc.cutDepthMm, pass * cnc.stepDownMm);
    const zPass = toCncZ(depth, thickness, zOrigin, zConvention);
    const isFinalPass = pass === cnc.passes;
    const activeTabs = isFinalPass ? Math.min(3, cnc.tabs || 0) : 0;

    lines.push(`( Contour Pass ${pass}/${cnc.passes} | Z=${fmt(zPass)} | Tabs=${activeTabs} )`);

    if (pass === 1 && rampType !== 'none' && zConvention !== 'ARTCAM_POSITIVE_CUT') {
      // ورود مارپیچی/زیگزاگ — فقط در اولین پاس (پیش از فعال‌سازی G41)
      lines.push(`G0 Z${fmt(effectiveZSafe)}`);
      if (rampType === 'helical') {
        lines.push(...generateHelicalRamp({
          x: ox0, y: oy0, zTarget: zPass, zSafe: effectiveZSafe,
          toolDiameter: cnc.bitDiameter, rampAngle, feedCut: cfg.feedCut, feedPlunge: cfg.feedPlunge,
        }));
      } else {
        lines.push(...generateZigzagRamp({
          x: ox0, y: oy0, zTarget: zPass, zSafe: effectiveZSafe,
          toolDiameter: cnc.bitDiameter, rampAngle: rampAngle + 3, feedCut: cfg.feedCut, feedPlunge: cfg.feedPlunge,
        }));
      }
      lines.push(`G1 Z${fmt(zPass)} F${cfg.feedPlunge}`);
      if (applyControllerComp) {
        lines.push(`G41 D${toolSlot}`);
      }
    } else if (pass === 1) {
      // ورود مستقیم با Lead-in خط مماس (G41 روی حرکت lead-in فعال می‌شود تا پیمایش CW بیرون قطعه برش بزند)
      lines.push(`G0 X${fmt(leadInX)} Y${fmt(leadInY)}`);
      lines.push(`G0 Z${fmt(toCncZ(-1, thickness, zOrigin, zConvention))}`);
      if (applyControllerComp) {
        lines.push(`G41 D${toolSlot}`);
      }
      lines.push(`G1 X${fmt(ox0)} Y${fmt(oy0)} F${cfg.feedCut}`);
      lines.push(`G1 Z${fmt(zPass)} F${cfg.feedPlunge}`);
    } else {
      // پاس‌های بعدی: از نقطهٔ شروع کانتور فرورفتن به عمق جدید
      lines.push(`G0 X${fmt(ox0)} Y${fmt(oy0)}`);
      lines.push(`G1 Z${fmt(zPass)} F${cfg.feedPlunge}`);
    }

    if (applyControllerComp) {
      // پیمایش ساعتگرد (CW): سمت چپ مسیر = بیرون از محدوده قطعه (مطابق G41)
      emitEdgeWithTab(ox0, oy0, ox0, oy1, activeTabs >= 2);
      emitEdgeWithTab(ox0, oy1, ox1, oy1, activeTabs >= 1);
      emitEdgeWithTab(ox1, oy1, ox1, oy0, activeTabs >= 3);
      emitEdgeWithTab(ox1, oy0, ox0, oy0, false);
    } else {
      // پیمایش پادساعتگرد (CCW) روی مختصات از پیش جبران‌شده با halfBit
      emitEdgeWithTab(ox0, oy0, ox1, oy0, activeTabs >= 1);
      emitEdgeWithTab(ox1, oy0, ox1, oy1, activeTabs >= 3);
      emitEdgeWithTab(ox1, oy1, ox0, oy1, activeTabs >= 2);
      emitEdgeWithTab(ox0, oy1, ox0, oy0, false);
    }

    // Lead-out: خروج با خط مماس و لغو G41
    lines.push(`G1 X${fmt(leadOutX)} Y${fmt(leadOutY)} F${cfg.feedCut}`);
    lines.push(`G0 Z${fmt(effectiveZSafe)}`);

    if (applyControllerComp && pass === cnc.passes) {
      lines.push('G40');
    }
  }
}

/**
 * تولید رشته کامل برنامه G-Code برای یک ورق چیده‌شده
 */
export function generateSheetGcodeString(sheet, materialLabel = 'MDF', options = {}) {
  if (!sheet || !Array.isArray(sheet.parts) || sheet.parts.length === 0) return '';
  const {
    profileId = 'mach3',
    zOrigin = 'top',
    bitDiameter = 6,
    stepDownMm = 6,
    feedCutOverride = null,
    spindleRpmOverride = null,
    leadInMm = 5,
    rampType = 'none',
    rampAngle = 5,
    useControllerComp = undefined,
    toolSlot = 1,
  } = options;

  const machineProfile = MACHINE_PROFILES[profileId] || null;
  const cfg = { ...(machineProfile || GCODE_PROFILES[profileId] || GCODE_PROFILES.mach3) };
  if (feedCutOverride) cfg.feedCut = feedCutOverride;
  if (spindleRpmOverride) cfg.spindleRpm = spindleRpmOverride;

  const maxThickness = Math.max(...sheet.parts.map((p) => Number(p.thickness || 18)), 18);
  const topSafeZ = cfg.safeZ + (zOrigin === 'bed' ? maxThickness : 0);
  const { endCommand = machineProfile?.endProgram || 'M30', pauseComment = '' } = options;

  // استفاده از هدر/فوتر استاندارد از toolLibrary اگر موجود است
  const tool = { diameter: bitDiameter, toolNumber: toolSlot, toolSlot, label: `فریز ⌀${bitDiameter}mm` };
  const headerOptions = { zOrigin, maxThickness, safeZOverride: topSafeZ };
  const headerLines = machineProfile
    ? generateGcodeHeader(machineProfile, materialLabel, sheet, tool, headerOptions)
    : null;

  const lines = headerLines || [
    `( Kardo AI CNC Program | Post: ${cfg.label} )`,
    `( Material: ${materialLabel} | Sheet: ${sheet.width}x${sheet.height} mm | Sheet #${sheet.sheetNumber} )`,
    `( Z0 Origin: ${zOrigin === 'bed' ? 'Vacuum Spoilboard Bed (Z+ up)' : 'Board Top Surface (Z- down)'} | Bit: D${bitDiameter}mm )`,
    ...cfg.header,
    `G0 Z${fmt(topSafeZ)}`,
    cfg.toolChange(toolSlot),
    cfg.spindleOn(cfg.spindleRpm),
    'G4 P2.0',
    '',
  ];

  sheet.parts.forEach((part, idx) => {
    const cnc = computeCncParams(part, null, { bitDiameter, stepDownMm });
    const materialCore = inferMaterialCore(part.materialId || part.material || 'MDF');
    const selectedRamp = rampType === 'auto' ? selectRampType(materialCore, bitDiameter) : rampType;
    emitPartToolpaths(lines, sheet.height, part, idx, cnc, cfg, zOrigin, {
      leadInMm,
      supportsToolComp: machineProfile?.supportsToolComp ?? false,
      useControllerComp,
      supportsArcs: machineProfile?.supportsArcs ?? true,
      rampType: selectedRamp,
      rampAngle,
      toolSlot,
      zConvention: machineProfile?.zConvention || 'STANDARD',
    });
    lines.push('');
  });

  const footerLines = machineProfile
    ? generateGcodeFooter(machineProfile, headerOptions)
    : [`G0 Z${fmt(topSafeZ)}`, 'M5', 'G0 X0.000 Y0.000', endCommand];
  lines.push(...footerLines);
  if (pauseComment) lines.push(pauseComment);
  if (machineProfile && endCommand !== machineProfile.endProgram && machineProfile.programEnvelope !== '%') {
    lines.push(endCommand);
  }
  return lines.join('\n');
}

/**
 * تولید برنامه G-Code تجمیعی برای تمام ورق‌های پروژه (بین ورق‌ها M0 توقف تعویض ورق و در انتها M30)
 */
export function generateAllSheetsGcodeString(groups = [], options = {}) {
  const flatSheets = [];
  (groups || []).forEach((g) => {
    (g.sheets || []).forEach((sh) => {
      if (sh?.parts?.length) {
        flatSheets.push({ sheet: sh, label: g.label || g.materialId });
      }
    });
  });

  return flatSheets
    .map((entry, idx) => {
      const isLast = idx === flatSheets.length - 1;
      const program = generateSheetGcodeString(entry.sheet, entry.label, {
        ...options,
        endCommand: isLast ? 'M30' : 'M0',
        pauseComment: isLast ? '' : `( --- Swap Sheet #${idx + 2} then Cycle Start --- )`,
      });
      return [
        '( ======================================================= )',
        `( MATERIAL: ${entry.label} | SHEET ${entry.sheet.sheetNumber} [${idx + 1}/${flatSheets.length}] )`,
        '( ======================================================= )',
        program,
      ].join('\n');
    })
    .join('\n\n');
}

export function downloadSingleSheetGcode(sheet, materialLabel = 'MDF', prefix = 'Kardo_AI', options = {}) {
  const prof = MACHINE_PROFILES[options.profileId] || GCODE_PROFILES[options.profileId] || GCODE_PROFILES.mach3;
  const gcode = generateSheetGcodeString(sheet, materialLabel, options);
  if (!gcode) return false;
  const cleanMat = String(materialLabel).replace(/[^\w\u0600-\u06FF]+/g, '_');
  saveTextFile(`${prefix}_${cleanMat}_Sheet${sheet.sheetNumber}.${prof.ext || 'nc'}`, gcode);
  return true;
}

export function downloadAllSheetsGcode(groups = [], prefix = 'Kardo_AI', options = {}) {
  const prof = MACHINE_PROFILES[options.profileId] || GCODE_PROFILES[options.profileId] || GCODE_PROFILES.mach3;
  const gcode = generateAllSheetsGcodeString(groups, options);
  if (!gcode) return false;
  saveTextFile(`${prefix}_All_Sheets_CNC.${prof.ext || 'nc'}`, gcode);
  return true;
}
