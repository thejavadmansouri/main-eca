import { saveTextFile } from './saveFile.js';
import { getDoorPattern } from './doorPatterns.js';
import {
  buildRoundedRectGeometry,
  hasAnyCornerCurve,
  primitivesToDxfEntities,
} from './cornerCurveEngine.js';
import {
  cncPrimitivesToDxfEntities,
  resolveUnitCncShapesForProduction,
} from './cncShapeBuilderEngine.js';

/**
 * تولید فایل استاندارد AutoCAD R12 DXF با لایه‌بندی صنعتی برای دستگاه‌های CNC
 */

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

/**
 * ۱. تولید فایل DXF برای درب جلو با لایه‌های برش، ابزار CNC، سوراخ گازور و دستگیره
 */
export function generateDoorDxfString(state) {
  const {
    width,
    height,
    style,
    hingeSide,
    handleType,
    handlePos = 'middle',
  } = state;

  const header = [
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', '4',
    '0', 'LAYER', '2', 'CUT_OUTER', '70', '0', '62', '1', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'CNC_MILLING', '70', '0', '62', '5', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'HINGE_DRILL_35MM', '70', '0', '62', '3', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'HANDLE_HOLES', '70', '0', '62', '4', '6', 'CONTINUOUS',
    '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
  ].join('\n') + '\n';

  let entities = '';

  // لایه برش دور درب (CUT_OUTER) — پشتیبانی از کِرو/پخ مستقل هر کنج با خروجی واقعی ARC
  if (hasAnyCornerCurve(state.doorCorners)) {
    const geom = buildRoundedRectGeometry(width, height, state.doorCorners);
    entities += primitivesToDxfEntities(geom.primitives, 'CUT_OUTER', {
      offsetX: 0,
      offsetY: 0,
      flipY: true,
      totalHeightMm: height,
    }).join('\n') + '\n';
  } else {
    entities += dxfRect('CUT_OUTER', 0, 0, width, height);
  }

  // برش‌ها و سوراخ‌های اختصاصی روی درب (Boolean Cutouts + CNC Geometric Shapes)
  if (Array.isArray(state.panelCutouts)) {
    for (const c of state.panelCutouts) {
      if (!c || (c.targetPanel && c.targetPanel !== 'door')) continue;
      if (Array.isArray(c.primitives) && c.primitives.length > 0) {
        entities += cncPrimitivesToDxfEntities(c.primitives, 'CNC_MILLING', {
          offsetX: 0,
          offsetY: 0,
          flipY: false,
        }).join('\n') + '\n';
        continue;
      }
      const cx0 = Number(c.xMm) || 0;
      const cy0 = Number(c.yMm) || 0;
      if (c.shape === 'circle') {
        const r = Math.max(2, (Number(c.diameterMm || c.widthMm) || 60) / 2);
        entities += dxfCircle('CNC_MILLING', cx0 + r, cy0 + r, r);
      } else if (c.shape === 'polygon' && Array.isArray(c.polygonPoints) && c.polygonPoints.length >= 3) {
        const pts = c.polygonPoints;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          entities += dxfLine('CNC_MILLING', cx0 + (Number(a.x) || 0), cy0 + (Number(a.y) || 0), cx0 + (Number(b.x) || 0), cy0 + (Number(b.y) || 0));
        }
      } else {
        entities += dxfRect('CNC_MILLING', cx0, cy0, Number(c.widthMm) || 100, Number(c.heightMm) || 100);
      }
    }
  }

  if (Array.isArray(state.cncShapes) && state.cncShapes.length > 0) {
    const doorShapes = state.cncShapes.filter((sh) => !sh?.targetFace || sh.targetFace === 'door');
    if (doorShapes.length > 0) {
      const prod = resolveUnitCncShapesForProduction({ cncShapes: doorShapes, id: state.id || 'door' });
      for (const neg of prod.negativeCutouts) {
        if (Array.isArray(neg.primitives) && neg.primitives.length > 0) {
          entities += cncPrimitivesToDxfEntities(neg.primitives, 'CNC_MILLING', { flipY: false }).join('\n') + '\n';
        }
      }
      for (const pos of prod.positiveParts) {
        if (Array.isArray(pos.cncPrimitives) && pos.cncPrimitives.length > 0) {
          entities += cncPrimitivesToDxfEntities(pos.cncPrimitives, 'CNC_MILLING', { flipY: false }).join('\n') + '\n';
        }
      }
    }
  }

  // ═══ طرح‌های ریجستری پارامتریک — مسیرهای خط/قوس/دایره/منحنی ═══
  const regPattern = getDoorPattern(style);
  if (regPattern) {
    const mergedParams = {};
    (regPattern.params || []).forEach((p) => {
      mergedParams[p.key] = state.patternParams?.[style]?.[p.key] ?? p.default;
    });
    const { ops } = regPattern.build2d(width, height, mergedParams);
    (ops || []).forEach((op) => {
      if (op.type === 'line') {
        entities += dxfLine('CNC_MILLING', op.x1, op.y1, op.x2, op.y2);
      } else if (op.type === 'poly') {
        const pts = op.points || [];
        for (let i = 0; i + 1 < pts.length; i++) {
          entities += dxfLine('CNC_MILLING', pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
        }
      } else if (op.type === 'arc') {
        entities += dxfArc('CNC_MILLING', op.cx, op.cy, op.r, op.start, op.end);
      } else if (op.type === 'circle') {
        // سوراخ‌های دریل طرح — روی لایه CNC با شعاع دقیق
        entities += dxfCircle('CNC_MILLING', op.cx, op.cy, op.r);
      }
    });
  }

  // لایه تراش CNC — همه طرح‌ها از ریجستری یکپارچه تولید می‌شوند
  // (طرح‌های ثابت قدیمی shaker/double_frame/arch/glass/fluted هم به ریجستری مهاجرت کرده‌اند)

  // سوراخ‌های گازور ۳۵ میلیمتری
  const hingeX = hingeSide === 'left' ? 22.5 : width - 22.5;
  const margin = 100;
  const hingeCount = height <= 900 ? 2 : height <= 1600 ? 3 : height <= 2100 ? 4 : 5;

  if (hingeCount === 2) {
    entities += dxfCircle('HINGE_DRILL_35MM', hingeX, margin, 17.5);
    entities += dxfCircle('HINGE_DRILL_35MM', hingeX, height - margin, 17.5);
  } else {
    const span = height - 2 * margin;
    for (let i = 0; i < hingeCount; i++) {
      const y = margin + (span / (hingeCount - 1)) * i;
      entities += dxfCircle('HINGE_DRILL_35MM', hingeX, y, 17.5);
    }
  }

  // سوراخ‌های دستگیره
  if (handleType && handleType !== 'none') {
    const handleX = hingeSide === 'left' ? width - 35 : 35;
    let handleCenterY = height / 2;
    if (handlePos === 'bottom') handleCenterY = 120;
    if (handlePos === 'top') handleCenterY = height - 120;

    if (handleType === 'bar') {
      const holeDistance = 96;
      entities += dxfCircle('HANDLE_HOLES', handleX, handleCenterY - holeDistance / 2, 2.5);
      entities += dxfCircle('HANDLE_HOLES', handleX, handleCenterY + holeDistance / 2, 2.5);
    } else if (handleType === 'knob') {
      entities += dxfCircle('HANDLE_HOLES', handleX, handleCenterY, 2.5);
    }
  }

  const footer = '0\nENDSEC\n0\nEOF\n';
  return header + entities + footer;
}

/**
 * ۲. تولید فایل DXF دیواره یونیت (Gable Panel) شامل شیار فیبر پشت و سوراخ پایه‌لولای System 32
 */
export function generateCabinetSideDxfString(state) {
  const plinthH = state.cabType === 'base' ? (state.plinthHeight ?? 100) : 0;
  const sideH = state.cabHeight - plinthH;
  const sideD = state.cabDepth;

  const header = [
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', '3',
    '0', 'LAYER', '2', 'CUT_OUTER', '70', '0', '62', '1', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'BACK_GROOVE_4MM', '70', '0', '62', '5', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'SYSTEM_32_DRILL', '70', '0', '62', '3', '6', 'CONTINUOUS',
    '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
  ].join('\n') + '\n';

  let entities = '';

  // ۱. برش دور دیواره (طول sideH در عرض sideD)
  entities += dxfRect('CUT_OUTER', 0, 0, sideD, sideH);

  // ۲. شیار فیبر پشت (۴mm عرض و ۸mm عمق - در فاصله ۱۶mm از لبه پشت)
  const grooveX = 16;
  entities += dxfLine('BACK_GROOVE_4MM', grooveX, 0, grooveX, sideH);
  entities += dxfLine('BACK_GROOVE_4MM', grooveX + 4, 0, grooveX + 4, sideH);

  // ۳. سوراخ‌های پایه‌لولای System 32 روی دیواره جلو (۳۷mm از لبه جلو با فاصله ۳۲mm)
  const frontHingeX = sideD - 37;
  const margin = 100;
  const hingeCount = sideH <= 900 ? 2 : sideH <= 1600 ? 3 : sideH <= 2100 ? 4 : 5;

  const addHingeHoles = (baseY) => {
    entities += dxfCircle('SYSTEM_32_DRILL', frontHingeX, baseY - 16, 2.5); // سوراخ مته ۵mm
    entities += dxfCircle('SYSTEM_32_DRILL', frontHingeX, baseY + 16, 2.5);
  };

  if (hingeCount === 2) {
    addHingeHoles(margin);
    addHingeHoles(sideH - margin);
  } else {
    const span = sideH - 2 * margin;
    for (let i = 0; i < hingeCount; i++) {
      const y = margin + (span / (hingeCount - 1)) * i;
      addHingeHoles(y);
    }
  }

  const footer = '0\nENDSEC\n0\nEOF\n';
  return header + entities + footer;
}

export async function downloadDoorDXF(state) {
  const dxfContent = generateDoorDxfString(state);
  const defaultName = `Door_${state.style}_${state.width}x${state.height}mm.dxf`;

  return await saveTextFile({
    content: dxfContent,
    defaultName,
    extension: 'dxf',
    filterName: 'AutoCAD DXF File (CNC)',
    mimeType: 'application/dxf',
  });
}

export async function downloadCabinetSideDXF(state) {
  const dxfContent = generateCabinetSideDxfString(state);
  const defaultName = `Cabinet_Gable_${state.cabWidth}x${state.cabHeight}mm.dxf`;

  return await saveTextFile({
    content: dxfContent,
    defaultName,
    extension: 'dxf',
    filterName: 'AutoCAD DXF (Cabinet Gable)',
    mimeType: 'application/dxf',
  });
}
