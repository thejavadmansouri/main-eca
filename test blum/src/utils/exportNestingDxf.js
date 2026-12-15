import { saveTextFile } from './saveFile.js';
import { resolvePartProfile } from './workflowGenerator.js';
import {
  buildRoundedRectGeometry,
  hasAnyCornerCurve,
  primitivesToDxfEntities,
} from './cornerCurveEngine.js';
import { cncPrimitivesToDxfEntities } from './cncShapeBuilderEngine.js';

/**
 * تولید فایل استاندارد AutoCAD R12 DXF برای چیدمان برش ورق و ماشین‌کاری CNC
 * پشتیبانی از تمامی نرم‌افزارهای CNC، پنل‌بر و CAM نظیر ArtCAM, Aspire, Vectric, AlphaCAM, WoodWOP
 */

export const NESTING_DXF_LAYERS = [
  { name: 'SHEET_BORDER', color: 7, desc: 'کادر ورق خام' },
  { name: 'TRIM_MARGIN', color: 8, desc: 'حاشیه اصلاح و دوربری ورق' },
  { name: 'CUT_OUTER', color: 1, desc: 'خطوط برش کانتور دور قطعات' },
  { name: 'CNC_MILLING', color: 5, desc: 'ابزارزنی و تراش درب‌های CNC' },
  { name: 'CNC_LED_GROOVE', color: 6, desc: 'شیار پروفیل لاینر نوری LED' },
  { name: 'BACK_GROOVE_4MM', color: 4, desc: 'شیار فیبر پشت ۴ میلی‌متری' },
  { name: 'HINGE_DRILL_35MM', color: 3, desc: 'سوراخ‌های گازور ۳۵ میلی‌متر' },
  { name: 'SYSTEM_32_DRILL', color: 2, desc: 'سوراخکاری طبقه و لولا System 32' },
  { name: 'MITER_45', color: 30, desc: 'خطوط فارسی‌بر ۴۵ درجه' },
  { name: 'OFFCUT_USABLE', color: 40, desc: 'پرتی‌های مفید قابل استفاده' },
  { name: 'PART_LABELS', color: 7, desc: 'متن برچسب و ابعاد قطعه' },
];

function dxfLine(layer, x1, y1, x2, y2) {
  return [
    '0', 'LINE',
    '8', layer,
    '10', x1.toFixed(3),
    '20', y1.toFixed(3),
    '11', x2.toFixed(3),
    '21', y2.toFixed(3),
  ].join('\n') + '\n';
}

function dxfDashedLine(layer, x1, y1, x2, y2, dashLen = 18, gapLen = 10) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const totalLen = Math.hypot(dx, dy);
  if (totalLen < 1) return '';
  const ux = dx / totalLen;
  const uy = dy / totalLen;
  let out = '';
  let pos = 0;
  while (pos < totalLen) {
    const end = Math.min(totalLen, pos + dashLen);
    out += dxfLine(layer, x1 + ux * pos, y1 + uy * pos, x1 + ux * end, y1 + uy * end);
    pos += dashLen + gapLen;
  }
  return out;
}

function dxfRect(layer, x, y, w, h) {
  return (
    dxfLine(layer, x, y, x + w, y) +
    dxfLine(layer, x + w, y, x + w, y + h) +
    dxfLine(layer, x + w, y + h, x, y + h) +
    dxfLine(layer, x, y + h, x, y)
  );
}

function dxfCircle(layer, cx, cy, radius) {
  return [
    '0', 'CIRCLE',
    '8', layer,
    '10', cx.toFixed(3),
    '20', cy.toFixed(3),
    '40', radius.toFixed(3),
  ].join('\n') + '\n';
}

function dxfArc(layer, cx, cy, radius, startAngle, endAngle) {
  return [
    '0', 'ARC',
    '8', layer,
    '10', cx.toFixed(3),
    '20', cy.toFixed(3),
    '40', radius.toFixed(3),
    '50', startAngle.toFixed(3),
    '51', endAngle.toFixed(3),
  ].join('\n') + '\n';
}

function dxfText(layer, x, y, height, text) {
  const safeText = String(text || '').replace(/[\r\n\t]+/g, ' ').trim();
  return [
    '0', 'TEXT',
    '8', layer,
    '10', x.toFixed(3),
    '20', y.toFixed(3),
    '40', height.toFixed(3),
    '1', safeText,
  ].join('\n') + '\n';
}

function getDxfHeader() {
  let s = [
    '0', 'SECTION',
    '2', 'TABLES',
    '0', 'TABLE',
    '2', 'LAYER',
    '70', String(NESTING_DXF_LAYERS.length),
  ].join('\n') + '\n';

  NESTING_DXF_LAYERS.forEach((l) => {
    s += [
      '0', 'LAYER',
      '2', l.name,
      '70', '0',
      '62', String(l.color),
      '6', 'CONTINUOUS',
    ].join('\n') + '\n';
  });

  s += [
    '0', 'ENDTAB',
    '0', 'ENDSEC',
    '0', 'SECTION',
    '2', 'ENTITIES',
  ].join('\n') + '\n';

  return s;
}

function getDxfFooter() {
  return '0\nENDSEC\n0\nEOF\n';
}

/**
 * ترسیم ماشین‌کاری قطعه (CNC، شیارها، سوراخ گازور و ...) با مختصات آفست‌شده روی ورق
 */
function renderPartEntities(part, offsetX, offsetY, sheetHeight = 0) {
  let ent = '';
  const profile = resolvePartProfile(part);
  const pw = Number(part.width || 0);
  const ph = Number(part.height || 0);
  const px = offsetX + Number(part.x || 0);
  const py =
    offsetY +
    (sheetHeight
      ? Math.max(0, Number(sheetHeight) - Number(part.y || 0) - ph)
      : Number(part.y || 0));

  // ۱. خط برش کانتور دور قطعه (CUT_OUTER) — پشتیبانی از اشکال دقیق CNC، کنج کِرو/پخ (ARC واقعی) و کانتور اریب/چندضلعی
  if (Array.isArray(part.cncPrimitives) && part.cncPrimitives.length > 0) {
    ent += cncPrimitivesToDxfEntities(part.cncPrimitives, 'CUT_OUTER', {
      offsetX: px,
      offsetY: py,
      flipY: true,
      totalHeightMm: ph,
    }).join('\n') + '\n';
  } else if (hasAnyCornerCurve(part.corners)) {
    const geom = buildRoundedRectGeometry(pw, ph, part.corners);
    ent += primitivesToDxfEntities(geom.primitives, 'CUT_OUTER', {
      offsetX: px,
      offsetY: py,
      flipY: true,
      totalHeightMm: ph,
    }).join('\n') + '\n';
  } else if (Array.isArray(part.contour) && part.contour.length >= 3) {
    const pts = part.contour;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const ax = px + Math.max(0, Math.min(pw, Number(a.x) || 0));
      const ay = py + Math.max(0, Math.min(ph, Number(a.y) || 0));
      const bx = px + Math.max(0, Math.min(pw, Number(b.x) || 0));
      const by = py + Math.max(0, Math.min(ph, Number(b.y) || 0));
      ent += dxfLine('CUT_OUTER', ax, ay, bx, by);
    }
  } else {
    ent += dxfRect('CUT_OUTER', px, py, pw, ph);
  }

  // ۲. متن نام و مشخصات قطعه
  const textH = Math.min(28, Math.max(14, Math.min(pw, ph) / 8));
  const label = `${part.name || 'Part'} [${Math.round(pw)}x${Math.round(ph)}]`;
  ent += dxfText('PART_LABELS', px + 15, py + ph - textH - 12, textH, label);

  if (part.edgeDeducted) {
    const finLabel = `Fin: ${part.finishedWidth}x${part.finishedHeight} (-${part.deductedThickness}mm)`;
    ent += dxfText('PART_LABELS', px + 15, py + ph - (textH * 2) - 18, Math.max(10, textH * 0.75), finLabel);
  }

  // ۳. ماشین‌کاری CNC طرح درب
  if (profile.features.hasCNC && profile.features.cncType === 'door_design') {
    const fw = Math.min(part.frameWidth || 70, pw / 3, ph / 3);
    const style = part.style || 'shaker';

    if (style === 'shaker' || style === 'glass') {
      if (pw > 2 * fw && ph > 2 * fw) {
        ent += dxfRect('CNC_MILLING', px + fw, py + fw, pw - 2 * fw, ph - 2 * fw);
      }
    } else if (style === 'double_frame') {
      if (pw > 2 * fw && ph > 2 * fw) {
        ent += dxfRect('CNC_MILLING', px + fw, py + fw, pw - 2 * fw, ph - 2 * fw);
        const ifw = Math.min(part.innerFrameWidth || 30, (pw - 2 * fw) / 3);
        const totalFw = fw + ifw;
        if (pw > 2 * totalFw && ph > 2 * totalFw) {
          ent += dxfRect('CNC_MILLING', px + totalFw, py + totalFw, pw - 2 * totalFw, ph - 2 * totalFw);
        }
      }
    } else if (style === 'arch') {
      const innerW = pw - 2 * fw;
      const innerH = ph - 2 * fw;
      if (innerW > 0 && innerH > 0) {
        const r = Math.min(innerW / 2, innerH / 2 - 10);
        const arcCenterY = py + ph - fw - r;
        ent += dxfLine('CNC_MILLING', px + fw, py + fw, px + pw - fw, py + fw);
        ent += dxfLine('CNC_MILLING', px + pw - fw, py + fw, px + pw - fw, arcCenterY);
        ent += dxfArc('CNC_MILLING', px + pw / 2, arcCenterY, r, 0, 180);
        ent += dxfLine('CNC_MILLING', px + fw, arcCenterY, px + fw, py + fw);
      }
    } else if (style === 'fluted') {
      const spacing = part.fluteSpacing || 30;
      const origW = Number(part.originalWidth ?? (part.rotated ? ph : pw));
      const origH = Number(part.originalHeight ?? (part.rotated ? pw : ph));
      const baseVertical = origH >= origW;
      const isVertical = part.rotated ? !baseVertical : baseVertical;
      if (isVertical) {
        const count = Math.floor((pw - 20) / spacing);
        const startX = px + (pw - (count - 1) * spacing) / 2;
        for (let i = 0; i < count; i++) {
          const x = startX + i * spacing;
          ent += dxfLine('CNC_MILLING', x, py + 10, x, py + ph - 10);
        }
      } else {
        const count = Math.floor((ph - 20) / spacing);
        const startY = py + (ph - (count - 1) * spacing) / 2;
        for (let i = 0; i < count; i++) {
          const y = startY + i * spacing;
          ent += dxfLine('CNC_MILLING', px + 10, y, px + pw - 10, y);
        }
      }
    }
  }

  // ۳-ب. هندسه CNC تخصصی: فاق گولا، شیار Kerf خم‌کاری و دهانه دودکش هود
  const cncType = part.features?.cncType || (profile.features.hasCNC ? profile.features.cncType : null);

  if (cncType === 'gola_cnc') {
    const notchDepth = Math.min(26, pw * 0.25);
    const notchHeight = Math.min(57, ph * 0.25);
    if (notchDepth > 2 && notchHeight > 2) {
      ent += dxfRect('CNC_MILLING', px + pw - notchDepth, py + ph - notchHeight, notchDepth, notchHeight);
    }
  }

  if (cncType === 'cnc_kerf') {
    const step = Math.max(15, part.kerfSpacingMm || 20);
    const origW = Number(part.originalWidth ?? (part.rotated ? ph : pw));
    const origH = Number(part.originalHeight ?? (part.rotated ? pw : ph));
    const baseVertical = origW >= origH;
    const isVertical = part.rotated ? !baseVertical : baseVertical;
    if (isVertical) {
      for (let x = px + step; x <= px + pw - step; x += step) {
        ent += dxfDashedLine('CNC_MILLING', x, py + 5, x, py + ph - 5);
      }
    } else {
      for (let y = py + step; y <= py + ph - step; y += step) {
        ent += dxfDashedLine('CNC_MILLING', px + 5, y, px + pw - 5, y);
      }
    }
  }

  if (cncType === 'duct_cutout') {
    const ductHole = (part.holes || []).find((h) => Number(h.d) >= 80);
    const maxR = Math.max(10, Math.min(pw, ph) * 0.42);
    const r = ductHole ? Math.min(Number(ductHole.d) / 2, maxR) : Math.min(75, maxR);
    const cx = ductHole && ductHole.x > r && ductHole.x < pw - r ? px + ductHole.x : px + pw / 2;
    const cy = ductHole && ductHole.y > r && ductHole.y < ph - r ? py + ductHole.y : py + ph / 2;
    ent += dxfCircle('CNC_MILLING', cx, cy, r);
  }

  // ۴. شیار لاینر نوری LED (LED Groove)
  if (profile.features.hasCNC && profile.features.cncType === 'led_groove') {
    const isLongerX = pw >= ph;
    const grooveW = 16; // عرض شیار لاینر ۱۶ میلی‌متر
    const offsetFromEdge = 50;

    if (isLongerX) {
      const gy = py + offsetFromEdge;
      ent += dxfLine('CNC_LED_GROOVE', px + 20, gy, px + pw - 20, gy);
      ent += dxfLine('CNC_LED_GROOVE', px + 20, gy + grooveW, px + pw - 20, gy + grooveW);
    } else {
      const gx = px + offsetFromEdge;
      ent += dxfLine('CNC_LED_GROOVE', gx, py + 20, gx, py + ph - 20);
      ent += dxfLine('CNC_LED_GROOVE', gx + grooveW, py + 20, gx + grooveW, py + ph - 20);
    }
  }

  // ۵. شیار فیبر پشت ۴ میل
  if (profile.features.hasBackGroove) {
    const isVertical = ph >= pw;
    if (isVertical) {
      ent += dxfLine('BACK_GROOVE_4MM', px + 16, py, px + 16, py + ph);
      ent += dxfLine('BACK_GROOVE_4MM', px + 20, py, px + 20, py + ph);
    } else {
      ent += dxfLine('BACK_GROOVE_4MM', px, py + 16, px + pw, py + 16);
      ent += dxfLine('BACK_GROOVE_4MM', px, py + 20, px + pw, py + 20);
    }
  }

  // ۶. سوراخ گازور ۳۵ میلی‌متر
  if (profile.features.hasHingeDrill || profile.role === 'door') {
    const isVertical = ph >= pw;
    const longDim = Math.max(pw, ph);
    const hingeCount = longDim <= 900 ? 2 : longDim <= 1600 ? 3 : longDim <= 2100 ? 4 : 5;
    const margin = 100;
    const hingeDist = 22.5;

    if (isVertical) {
      const hx = part.hingeSide === 'right' ? px + pw - hingeDist : px + hingeDist;
      if (hingeCount === 2) {
        ent += dxfCircle('HINGE_DRILL_35MM', hx, py + margin, 17.5);
        ent += dxfCircle('HINGE_DRILL_35MM', hx, py + ph - margin, 17.5);
      } else {
        const span = ph - 2 * margin;
        for (let i = 0; i < hingeCount; i++) {
          const hy = py + margin + (span / (hingeCount - 1)) * i;
          ent += dxfCircle('HINGE_DRILL_35MM', hx, hy, 17.5);
        }
      }
    } else {
      const hy = py + hingeDist;
      if (hingeCount === 2) {
        ent += dxfCircle('HINGE_DRILL_35MM', px + margin, hy, 17.5);
        ent += dxfCircle('HINGE_DRILL_35MM', px + pw - margin, hy, 17.5);
      } else {
        const span = pw - 2 * margin;
        for (let i = 0; i < hingeCount; i++) {
          const hx = px + margin + (span / (hingeCount - 1)) * i;
          ent += dxfCircle('HINGE_DRILL_35MM', hx, hy, 17.5);
        }
      }
    }
  }

  // ۷. سوراخکاری طبقه و بدنه System 32
  if (String(part.name || '').includes('دیواره')) {
    const isVertical = ph >= pw;
    if (isVertical && ph > 300) {
      const frontX = px + pw - 37;
      const backX = px + 37;
      for (let y = py + 120; y <= py + ph - 120; y += 64) {
        ent += dxfCircle('SYSTEM_32_DRILL', frontX, y, 2.5);
        ent += dxfCircle('SYSTEM_32_DRILL', backX, y, 2.5);
      }
    }
  }

  // ۸. خط فارسی‌بر ۴۵ درجه
  if (profile.features.hasMiter45 || part.hasMiter45) {
    ent += dxfLine('MITER_45', px + 5, py + 5, px + pw - 5, py + 5);
  }

  // ۹. برش‌ها، سوراخ‌کاری‌ها و حجم‌های منفی (Boolean Cutouts, CNC Shape Primitives & Column/Utility Notches)
  if (Array.isArray(part.cutouts) && part.cutouts.length > 0) {
    for (const c of part.cutouts) {
      if (!c) continue;
      if (Array.isArray(c.primitives) && c.primitives.length > 0) {
        ent += cncPrimitivesToDxfEntities(c.primitives, 'CNC_MILLING', {
          offsetX: px,
          offsetY: py,
          flipY: true,
          totalHeightMm: ph,
        }).join('\n') + '\n';
        continue;
      }
      const cx0 = px + Math.max(0, Math.min(pw, Number(c.xMm) || 0));
      const cy0 = py + Math.max(0, Math.min(ph, Number(c.yMm) || 0));
      if (c.shape === 'circle') {
        const r = Math.max(2, Math.min((Number(c.diameterMm || c.widthMm) || 60) / 2, Math.min(pw, ph) / 2));
        ent += dxfCircle('CNC_MILLING', cx0 + r, cy0 + r, r);
      } else if (c.shape === 'polygon' && Array.isArray(c.polygonPoints) && c.polygonPoints.length >= 3) {
        const pts = c.polygonPoints;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          ent += dxfLine('CNC_MILLING', cx0 + (Number(a.x) || 0), cy0 + (Number(a.y) || 0), cx0 + (Number(b.x) || 0), cy0 + (Number(b.y) || 0));
        }
      } else {
        const cw = Math.max(5, Math.min(pw - (cx0 - px), Number(c.widthMm) || 100));
        const ch = Math.max(5, Math.min(ph - (cy0 - py), Number(c.heightMm || c.depthMm) || 100));
        const cr = Math.max(0, Number(c.cornerRadiusMm) || 0);
        if (hasAnyCornerCurve(c.corners)) {
          const geom = buildRoundedRectGeometry(cw, ch, c.corners);
          ent += primitivesToDxfEntities(geom.primitives, 'CNC_MILLING', {
            offsetX: cx0,
            offsetY: cy0,
            flipY: true,
            totalHeightMm: ch,
          }).join('\n') + '\n';
        } else if (cr > 0.5) {
          const uniformCorners = {
            tl: { type: 'fillet', radiusMm: cr, curveStartMm: 0 },
            tr: { type: 'fillet', radiusMm: cr, curveStartMm: 0 },
            br: { type: 'fillet', radiusMm: cr, curveStartMm: 0 },
            bl: { type: 'fillet', radiusMm: cr, curveStartMm: 0 },
          };
          const geom = buildRoundedRectGeometry(cw, ch, uniformCorners);
          ent += primitivesToDxfEntities(geom.primitives, 'CNC_MILLING', {
            offsetX: cx0,
            offsetY: cy0,
            flipY: true,
            totalHeightMm: ch,
          }).join('\n') + '\n';
        } else {
          ent += dxfRect('CNC_MILLING', cx0, cy0, cw, ch);
        }
      }
    }
  }

  // ۱۰. عملیات صریح یراق/سوراخ CNC روی قطعه
  if (Array.isArray(part.cncOps) && part.cncOps.length > 0) {
    for (const op of part.cncOps) {
      if (op.type === 'hinge_cup_35') {
        ent += dxfCircle('HINGE_DRILL_35MM', px + (Number(op.xMm) || 22.5), py + (Number(op.yMm) || 100), (Number(op.diameterMm) || 35) / 2);
      } else if (op.type === 'handle_drill') {
        ent += dxfCircle('CNC_MILLING', px + (Number(op.xMm) || 40), py + (Number(op.yMm) || 100), (Number(op.diameterMm) || 5) / 2);
      } else if (op.type === 'system32_pin') {
        ent += dxfCircle('SYSTEM_32_DRILL', px + (Number(op.xMm) || 37), py + (Number(op.yMm) || 160), (Number(op.diameterMm) || 5) / 2);
      }
    }
  }

  return ent;
}

/**
 * ۱. تولید فایل DXF برای یک ورق مستقل (Single Sheet DXF)
 */
export function generateSingleSheetDxfString(sheet, materialLabel = 'MDF') {
  let entities = '';

  // کادر ورق خام
  entities += dxfRect('SHEET_BORDER', 0, 0, sheet.width, sheet.height);

  // حاشیه دوربری و اصلاح ورق
  const trim = sheet.trim || 10;
  if (trim > 0) {
    entities += dxfRect('TRIM_MARGIN', trim, trim, sheet.width - 2 * trim, sheet.height - 2 * trim);
  }

  // عنوان و مشخصات بالای ورق
  const title = `SHEET ${sheet.sheetNumber} - ${materialLabel} (${sheet.width}x${sheet.height}mm) - Eff: ${sheet.efficiency}% - Parts: ${sheet.parts.length}`;
  entities += dxfText('SHEET_BORDER', 10, sheet.height + 40, 50, title);

  // قطعات چیده شده
  (sheet.parts || []).forEach((part) => {
    entities += renderPartEntities(part, 0, 0, sheet.height);
  });

  // پرتی‌های مفید قابل استفاده
  (sheet.offcuts || []).forEach((offcut) => {
    if (offcut.width >= 100 && offcut.height >= 100) {
      const offY = Math.max(0, Number(sheet.height || 0) - Number(offcut.y || 0) - Number(offcut.height || 0));
      entities += dxfRect('OFFCUT_USABLE', offcut.x, offY, offcut.width, offcut.height);
      entities += dxfText(
        'OFFCUT_USABLE',
        offcut.x + 15,
        offY + offcut.height / 2,
        Math.min(24, Math.max(12, Math.min(offcut.width, offcut.height) / 6)),
        `OFFCUT [${Math.round(offcut.width)}x${Math.round(offcut.height)}]`
      );
    }
  });

  return getDxfHeader() + entities + getDxfFooter();
}

/**
 * ۲. تولید فایل DXF تجمیعی تمام ورق‌های پروژه (All Sheets Combined DXF)
 * چیدمان ورق‌ها در کنار یکدیگر با فاصله استاندارد جهت بارگذاری یکپارچه در نرم‌افزارهای CNC
 */
export function generateAllSheetsDxfString(groups = []) {
  let entities = '';
  const sheetGap = 400; // فاصله بین ورق‌ها در فایل CAD
  let currentOffsetX = 0;
  let currentOffsetY = 0;
  let sheetGlobalIndex = 1;

  groups.forEach((group) => {
    const matLabel = group.label || group.materialId || 'MDF';

    (group.sheets || []).forEach((sheet) => {
      const ox = currentOffsetX;
      const oy = currentOffsetY;

      // کادر ورق خام
      entities += dxfRect('SHEET_BORDER', ox, oy, sheet.width, sheet.height);

      // حاشیه اصلاح
      const trim = sheet.trim || 10;
      if (trim > 0) {
        entities += dxfRect('TRIM_MARGIN', ox + trim, oy + trim, sheet.width - 2 * trim, sheet.height - 2 * trim);
      }

      // برچسب مشخصات بالای ورق
      const title = `SHEET #${sheetGlobalIndex} [${matLabel} - ${sheet.isOffcut ? 'OFFCUT' : 'NEW'}] - ${sheet.width}x${sheet.height}mm - Eff: ${sheet.efficiency}% - Parts: ${sheet.parts.length}`;
      entities += dxfText('SHEET_BORDER', ox + 10, oy + sheet.height + 40, 50, title);

      // قطعات چیده شده در این ورق با اعمال آفست
      (sheet.parts || []).forEach((part) => {
        entities += renderPartEntities(part, ox, oy, sheet.height);
      });

      // پرتی‌های مفید
      (sheet.offcuts || []).forEach((offcut) => {
        if (offcut.width >= 100 && offcut.height >= 100) {
          const offY = Math.max(0, Number(sheet.height || 0) - Number(offcut.y || 0) - Number(offcut.height || 0));
          entities += dxfRect('OFFCUT_USABLE', ox + offcut.x, oy + offY, offcut.width, offcut.height);
          entities += dxfText(
            'OFFCUT_USABLE',
            ox + offcut.x + 15,
            oy + offY + offcut.height / 2,
            Math.min(24, Math.max(12, Math.min(offcut.width, offcut.height) / 6)),
            `OFFCUT [${Math.round(offcut.width)}x${Math.round(offcut.height)}]`
          );
        }
      });

      // حرکت به سمت راست برای ورق بعدی
      currentOffsetX += sheet.width + sheetGap;
      sheetGlobalIndex++;
    });
  });

  return getDxfHeader() + entities + getDxfFooter();
}

/**
 * توابع دانلود خروجی‌های DXF
 */
export async function downloadSingleSheetDXF(sheet, materialLabel = 'MDF', projectName = 'Kardo_AI') {
  const content = generateSingleSheetDxfString(sheet, materialLabel);
  const safeMat = materialLabel.replace(/[^a-zA-Z0-9_\u0600-\u06FF]/g, '_');
  const filename = `${projectName}_Sheet_${sheet.sheetNumber}_${safeMat}_${sheet.width}x${sheet.height}.dxf`;

  return await saveTextFile({
    content,
    defaultName: filename,
    extension: 'dxf',
    filterName: 'AutoCAD DXF Sheet (CNC & Panel Saw)',
    mimeType: 'application/dxf',
  });
}

export async function downloadAllSheetsDXF(groups = [], projectName = 'Kardo_AI') {
  const content = generateAllSheetsDxfString(groups);
  const filename = `${projectName}_All_Nesting_Sheets_CNC.dxf`;

  return await saveTextFile({
    content,
    defaultName: filename,
    extension: 'dxf',
    filterName: 'AutoCAD DXF All Sheets (CNC & Panel Saw)',
    mimeType: 'application/dxf',
  });
}
