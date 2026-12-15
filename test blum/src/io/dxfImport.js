/**
 * ایمپورت هوشمند فایل DXF (خروجی AutoCAD / CorelDRAW / کاردو AI)
 *
 * قابلیت‌ها:
 *   - تشخیص هوشمند واحد واقعی نقشه ($INSUNITS + راستی‌آزمایی متون MM/M و ابعاد کانتورها برای جلوگیری از خطای پیش‌فرض اینچ اتوکد)
 *   - پاک‌سازی کدهای متنی اتوکد (\A1;، \P، فونت‌ها) و خواندن SECTION BLOCKS / INSERT / SPLINE / LWPOLYLINE / ARC / CIRCLE
 *   - کنترل دقیق محصور بودن هر سوراخ (CIRCLE) و شیار (ARC/LINE/POLY) درون مرز همان قطعه (رفع نشت قوس‌های کل نقشه به همه قطعات)
 *   - تحلیل معنایی هر قطعه از روی متن‌های داخلی، برچسب‌های مجاور، لایه و هندسه (درب، کشو، صفحه/سینک، طبقه، فیبر پشت، فیلر، چوب زیرسازی، بدنه)
 *   - استخراج هوشمند یونیت‌های مونتاژی و ریزقطعات ساخت (Shop Drawing BOM) از نقشه‌های اجرایی
 */

import {
  classifyUnitSemanticsAndGeometry,
  generateBomForDetectedUnit,
  UNIT_TYPE_META_MAP,
} from '../utils/importClassifier.js';
import {
  evaluatePartRouting,
  getNextStation,
  isNonRectangularContour,
} from '../utils/workflowGenerator.js';
import { getPartRoute } from '../utils/routingEngine.js';

const HOLE_LAYERS = /DRILL|HOLE|گازور|HAND|HINGE/i;
const GROOVE_LAYERS = /GROOVE|MILLING|SLOT|KERF|شیار/i;
const POCKET_LAYERS = /POCKET|CUTOUT|REBATE|GLASS|WINDOW|پاکت|برش_داخلی/i;
const CUT_LAYERS = /CUT|OUTER|BORDER|CONTOUR|OUTLINE|PANEL/i;
const DOOR_HINTS = /\bDOOR\b|DOOR\s*PANEL|DOOR\s*LEAF|DISPLAY|FRONT|درب(?!\s*کشو)|نما(?!ی\s*کشو)/i;
const DRAWER_HINTS = /\bDRAWER\b|GLIDE|کشو/i;
const BACK_HINTS = /\bBACK\s*PANEL\b|BACKPANEL|\bHDF\b|FIBER|فیبر|تخته\s*پشت|پشت\s*کابینت|6\s*MM\s*(?:THK\s*)?PLYWOOD.*BACK|REMOVABLE\s*BACK/i;
const SHELF_HINTS = /\bSHELF\b|\bSHELVES\b|\bSHELVE\b|ADJUSTABLE\s*SHELF|طبقه|طبقات/i;
const COUNTER_HINTS = /COUNTER\s*TOP|\bCOUNTER\b|QUARTZ|MARBLE|\bSTONE\b|(?<!UNDER[\s_-]*)\bSINK\s*TOP\b|صفحه|کوارتز|مرمر|(?<!زیر[\s‌]*)تاپس|کانترتاپ/i;
const FILLER_HINTS = /\bFILLER\b|\bSCRIBE\b|\bTRIM\b|پاخور|فیلر|نماگیر|تاج/i;
const BLOCKING_HINTS = /HARD\s*WOOD|HARWOOD|WOOD\s*BLOCK|WOOD\s*SHIM|\bSHIM\b|چوب\s*زیرسازی|کلاف\s*چوبی/i;
const ARCH_NOISE_LAYERS = /CMU\s*WALL|EX\s*WALL|GPM\s*WALL|GRID\s*NO|SECTION\s*LINE|HATCH|DIM|AXIS|COLUMN/i;
const UNIT_HINTS = /LOWER|UPPER|CORNER|HOOD|CABINET|OVERHEAD|DRAWER\s*UNIT|SINK\s*UNIT|FRIDGE|ISLAND|COFFEE|OVEN|PANTRY|VITRINE|DRAINER|ASSEMBLY|کابینت|یونیت|هود|کافی[\s‌]*بار|یخچال|جزیره|سینک|آبچکان|ویترین|سوپرمارکت|کمد\s*فر/i;
const TEXT_NOISE = /^(?:[CLW]|ES|2W|1W|SCALE|WHERE\s+OCCUR|WHERE\s+OCUR|FINISHED|VOID|SPACE|ASSEMBLY|PANEL|MM)$/i;

export function cleanDxfText(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/\{\\[^;]*;([^}]*)\}/g, '$1')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/\\P/gi, ' ')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseDxfPairs(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const pairs = [];
  for (let i = 0; i < lines.length - 1; i += 2) {
    const code = parseInt(String(lines[i]).trim(), 10);
    const value = lines[i + 1];
    if (!Number.isNaN(code) && value !== undefined) {
      pairs.push({ code, value: value.trim() });
    }
  }
  return pairs;
}

function detectUnits(pairs) {
  for (let i = 0; i < pairs.length - 1; i++) {
    if (pairs[i].code === 9 && pairs[i].value === '$INSUNITS') {
      for (let j = i + 1; j < Math.min(i + 6, pairs.length); j++) {
        if (pairs[j].code === 70) {
          const units = { 1: 'inch', 4: 'mm', 5: 'cm', 6: 'm' };
          return { unit: units[pairs[j].value] || 'mm', insUnits: pairs[j].value };
        }
      }
    }
  }
  return { unit: 'mm', insUnits: 0 };
}

function sliceSectionPairs(pairs, sectionName) {
  for (let i = 0; i < pairs.length - 1; i++) {
    if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === 'SECTION') {
      if (pairs[i + 1]?.code === 2 && pairs[i + 1].value.toUpperCase() === sectionName) {
        let end = i + 2;
        while (end < pairs.length && !(pairs[end].code === 0 && pairs[end].value.toUpperCase() === 'ENDSEC')) {
          end++;
        }
        return pairs.slice(i + 2, end);
      }
    }
  }
  return null;
}

function parseSingleEntityStream(stream, blockMap = null) {
  const entities = [];
  let i = 0;

  while (i < stream.length) {
    if (stream[i].code !== 0) {
      i++;
      continue;
    }

    const type = stream[i].value.toUpperCase();
    const props = {};
    let j = i + 1;

    while (j < stream.length && stream[j].code !== 0) {
      const c = stream[j].code;
      const v = stream[j].value;
      if (c === 8) props.layer = v;
      else if (c === 2) props.blockName = v;
      else if (c === 10 && props.x === undefined) props.x = parseFloat(v);
      else if (c === 20 && props.y === undefined) props.y = parseFloat(v);
      else if (c === 11 && props.x1 === undefined) props.x1 = parseFloat(v);
      else if (c === 21 && props.y1 === undefined) props.y1 = parseFloat(v);
      else if (c === 40 && props.r === undefined) props.r = parseFloat(v);
      else if (c === 41 && props.scaleX === undefined) props.scaleX = parseFloat(v);
      else if (c === 42 && props.scaleY === undefined) props.scaleY = parseFloat(v);
      else if (c === 50) props.startAngle = parseFloat(v);
      else if (c === 51) props.endAngle = parseFloat(v);
      else if (c === 1 || c === 3) props.text = (props.text || '') + v;
      else if (c === 70) props.flags = parseInt(v, 10);
      j++;
    }

    let entity = null;
    switch (type) {
      case 'LINE':
        if (props.x !== undefined && props.x1 !== undefined) {
          entity = { type: 'line', layer: props.layer || '0', x1: props.x, y1: props.y ?? 0, x2: props.x1, y2: props.y1 ?? 0 };
        }
        break;
      case 'CIRCLE':
        if (props.x !== undefined && props.r) {
          entity = { type: 'circle', layer: props.layer || '0', cx: props.x, cy: props.y ?? 0, r: props.r };
        }
        break;
      case 'ARC':
        if (props.x !== undefined && props.r) {
          entity = {
            type: 'arc',
            layer: props.layer || '0',
            cx: props.x,
            cy: props.y ?? 0,
            r: props.r,
            startAngle: props.startAngle ?? 0,
            endAngle: props.endAngle ?? 360,
          };
        }
        break;
      case 'ELLIPSE':
        entity = {
          type: 'ellipse',
          layer: props.layer || '0',
          cx: props.x ?? 0,
          cy: props.y ?? 0,
          majorX: props.x1 ?? 1,
          majorY: props.y1 ?? 0,
          ratio: props.scaleX ?? 1,
        };
        break;
      case 'LWPOLYLINE': {
        const verts = [];
        for (let k = i + 1; k < j; k++) {
          if (stream[k].code === 10 && stream[k + 1]?.code === 20) {
            verts.push({ x: parseFloat(stream[k].value), y: parseFloat(stream[k + 1].value) });
            k++;
          }
        }
        if (verts.length >= 2) {
          entity = { type: 'poly', layer: props.layer || '0', closed: (props.flags & 1) === 1, vertices: verts };
        }
        break;
      }
      case 'SPLINE': {
        const ctrl = [];
        const fit = [];
        for (let k = i + 1; k < j; k++) {
          if (stream[k].code === 10 && stream[k + 1]?.code === 20) {
            ctrl.push({ x: parseFloat(stream[k].value), y: parseFloat(stream[k + 1].value) });
            k++;
          } else if (stream[k].code === 11 && stream[k + 1]?.code === 21) {
            fit.push({ x: parseFloat(stream[k].value), y: parseFloat(stream[k + 1].value) });
            k++;
          }
        }
        const verts = fit.length >= 2 ? fit : ctrl;
        if (verts.length >= 2) {
          entity = { type: 'poly', layer: props.layer || '0', closed: (props.flags & 1) === 1, vertices: verts };
        }
        break;
      }
      case 'POLYLINE': {
        const verts = [];
        let k = j;
        while (k < stream.length && !(stream[k].code === 0 && stream[k].value.toUpperCase() === 'SEQEND')) {
          if (stream[k].code === 0 && stream[k].value.toUpperCase() === 'VERTEX') {
            let vx;
            let vy;
            let m = k + 1;
            while (m < stream.length && stream[m].code !== 0) {
              if (stream[m].code === 10) vx = parseFloat(stream[m].value);
              if (stream[m].code === 20) vy = parseFloat(stream[m].value);
              m++;
            }
            if (vx !== undefined && vy !== undefined) verts.push({ x: vx, y: vy });
          }
          k++;
        }
        if (verts.length >= 2) {
          entity = { type: 'poly', layer: props.layer || '0', closed: (props.flags & 1) === 1, vertices: verts };
        }
        j = k;
        break;
      }
      case 'TEXT':
      case 'MTEXT': {
        const cleaned = cleanDxfText(props.text || '');
        if (cleaned) {
          entity = { type: 'text', layer: props.layer || '0', x: props.x ?? 0, y: props.y ?? 0, text: cleaned };
        }
        break;
      }
      case 'INSERT': {
        if (blockMap && props.blockName && blockMap.has(props.blockName)) {
          const tplEntities = blockMap.get(props.blockName);
          const ox = props.x ?? 0;
          const oy = props.y ?? 0;
          const sx = props.scaleX ?? 1;
          const sy = props.scaleY ?? 1;
          const rot = ((props.startAngle ?? 0) * Math.PI) / 180;
          const cos = Math.cos(rot);
          const sin = Math.sin(rot);
          const tx = (px, py) => ({
            x: ox + px * sx * cos - py * sy * sin,
            y: oy + px * sx * sin + py * sy * cos,
          });

          tplEntities.forEach((be) => {
            const layer = be.layer === '0' && props.layer ? props.layer : be.layer;
            if (be.type === 'line') {
              const p1 = tx(be.x1, be.y1);
              const p2 = tx(be.x2, be.y2);
              entities.push({ ...be, layer, blockRef: props.blockName, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
            } else if (be.type === 'poly') {
              entities.push({
                ...be,
                layer,
                blockRef: props.blockName,
                vertices: be.vertices.map((v) => tx(v.x, v.y)),
              });
            } else if (be.type === 'circle' || be.type === 'arc') {
              const c = tx(be.cx, be.cy);
              entities.push({ ...be, layer, blockRef: props.blockName, cx: c.x, cy: c.y, r: be.r * Math.abs(sx) });
            } else if (be.type === 'text') {
              const p = tx(be.x, be.y);
              entities.push({ ...be, layer, blockRef: props.blockName, x: p.x, y: p.y });
            }
          });
        }
        break;
      }
      default:
        break;
    }

    if (entity) entities.push(entity);
    i = type === 'POLYLINE' ? j + 1 : j;
  }

  return entities;
}

function parseBlockDefinitions(pairs) {
  const blockSection = sliceSectionPairs(pairs, 'BLOCKS');
  const map = new Map();
  if (!blockSection) return map;

  let i = 0;
  while (i < blockSection.length) {
    if (blockSection[i].code === 0 && blockSection[i].value.toUpperCase() === 'BLOCK') {
      let blockName = '';
      let k = i + 1;
      while (k < blockSection.length && blockSection[k].code !== 0) {
        if (blockSection[k].code === 2) blockName = blockSection[k].value;
        k++;
      }
      let endBlk = k;
      while (endBlk < blockSection.length && !(blockSection[endBlk].code === 0 && blockSection[endBlk].value.toUpperCase() === 'ENDBLK')) {
        endBlk++;
      }
      if (blockName && !blockName.startsWith('*')) {
        const inner = blockSection.slice(k, endBlk);
        map.set(blockName, parseSingleEntityStream(inner, null));
      }
      i = endBlk + 1;
    } else {
      i++;
    }
  }
  return map;
}

export function parseDxfEntities(pairs) {
  const blockMap = parseBlockDefinitions(pairs);
  const entitiesSection = sliceSectionPairs(pairs, 'ENTITIES');
  const targetStream = entitiesSection || pairs;
  return parseSingleEntityStream(targetStream, blockMap);
}

function arcToPoints(cx, cy, r, startDeg, endDeg, segments = 24) {
  let start = startDeg;
  let end = endDeg;
  if (end < start) end += 360;
  const pts = [];
  const step = (end - start) / segments;
  for (let a = start; a <= end; a += step) {
    const rad = (a * Math.PI) / 180;
    pts.push({ x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) });
  }
  return pts;
}

export function classifyDxfEntities(entities) {
  const contours = [];
  const holes = [];
  const grooves = [];
  const pockets = [];
  const texts = [];

  entities.forEach((e) => {
    const layer = e.layer || '0';

    if (e.type === 'circle') {
      (HOLE_LAYERS.test(layer) ? holes : grooves).push({ kind: 'circle', ...e });
      return;
    }
    if (e.type === 'text') {
      texts.push(e);
      return;
    }
    if (e.type === 'arc') {
      if (HOLE_LAYERS.test(layer)) holes.push({ kind: 'arc', ...e });
      else if (POCKET_LAYERS.test(layer)) pockets.push({ kind: 'arc', ...e });
      else if (CUT_LAYERS.test(layer)) contours.push({ kind: 'arc', ...e });
      else grooves.push({ kind: 'arc', ...e });
      return;
    }
    if (e.type === 'line' || e.type === 'poly') {
      if (POCKET_LAYERS.test(layer)) pockets.push(e);
      else if (HOLE_LAYERS.test(layer)) holes.push(e);
      else if (GROOVE_LAYERS.test(layer)) grooves.push(e);
      else if (CUT_LAYERS.test(layer)) contours.push(e);
      else contours.push(e);
    }
  });

  return { contours, holes, grooves, pockets, texts };
}

function buildContoursAndOpenPaths(contourEntities, tolerance = 0.5) {
  const segments = [];
  contourEntities.forEach((e) => {
    const meta = { layer: e.layer || '0', blockRef: e.blockRef || null };
    if (e.type === 'poly') {
      segments.push({ pts: [...e.vertices], closed: e.closed, ...meta });
    } else if (e.type === 'line') {
      segments.push({ pts: [{ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }], closed: false, ...meta });
    } else if (e.type === 'arc') {
      segments.push({ pts: arcToPoints(e.cx, e.cy, e.r, e.startAngle, e.endAngle), closed: false, ...meta });
    }
  });

  const contours = [];
  const openPaths = [];
  const open = segments.filter((s) => !s.closed);
  segments.filter((s) => s.closed).forEach((s) => contours.push({ pts: s.pts, layer: s.layer, blockRef: s.blockRef }));

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  while (open.length) {
    const seed = open.shift();
    let chain = seed.pts;
    let extended = true;
    while (extended) {
      extended = false;
      for (let i = 0; i < open.length; i++) {
        const seg = open[i];
        const head = chain[0];
        const tail = chain[chain.length - 1];
        const s0 = seg.pts[0];
        const s1 = seg.pts[seg.pts.length - 1];

        if (dist(tail, s0) <= tolerance) {
          chain = chain.concat(seg.pts.slice(1));
          open.splice(i, 1);
          extended = true;
          break;
        }
        if (dist(tail, s1) <= tolerance) {
          chain = chain.concat([...seg.pts].reverse().slice(1));
          open.splice(i, 1);
          extended = true;
          break;
        }
        if (dist(head, s1) <= tolerance) {
          chain = seg.pts.slice(0, -1).concat(chain);
          open.splice(i, 1);
          extended = true;
          break;
        }
        if (dist(head, s0) <= tolerance) {
          chain = [...seg.pts].reverse().slice(0, -1).concat(chain);
          open.splice(i, 1);
          extended = true;
          break;
        }
      }
    }

    if (chain.length >= 3 && dist(chain[0], chain[chain.length - 1]) <= tolerance) {
      chain = chain.slice(0, -1);
      contours.push({ pts: chain, layer: seed.layer, blockRef: seed.blockRef });
    } else if (chain.length >= 3) {
      // مسیر باز چندنقطه‌ای (اگر بسته نباشد ممکن است شیار داخلی باشد؛ برای سازگاری اگر بسته به نظر برسد در contours بماند)
      const b = contourBounds(chain);
      if (b.width > 20 && b.height > 20 && dist(chain[0], chain[chain.length - 1]) <= Math.max(tolerance * 4, 2)) {
        contours.push({ pts: chain, layer: seed.layer, blockRef: seed.blockRef });
      } else {
        openPaths.push({ pts: chain, layer: seed.layer, blockRef: seed.blockRef });
      }
    } else if (chain.length === 2) {
      openPaths.push({ pts: chain, layer: seed.layer, blockRef: seed.blockRef });
    }
  }

  return { contours, openPaths };
}

export function buildClosedContours(contourEntities, tolerance = 0.5) {
  return buildContoursAndOpenPaths(contourEntities, tolerance).contours;
}

export function contourBounds(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  points.forEach((p) => {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  });
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

/**
 * تشخیص هوشمند مقیاس واقعی وقتی فایل اتوکد با قالب پیش‌فرض $INSUNITS=1 (inch) روی مختصات میلی‌متری ترسیم شده است
 */
function resolveSmartScale(rawUnit, rawEntities, rawContours) {
  const unitScaleMap = { mm: 1, cm: 10, m: 1000, inch: 25.4 };
  let scale = unitScaleMap[rawUnit] || 1;
  let resolvedUnit = rawUnit;

  if (rawUnit === 'inch') {
    const allTexts = rawEntities
      .filter((e) => e.type === 'text')
      .map((t) => t.text)
      .join(' ');
    const allLayers = [...new Set(rawEntities.map((e) => e.layer || ''))].join(' ');
    const hasExplicitMmHints =
      /\b\d+\s*MM\b|SCALE\s*1\s*:\s*\d+\s*M\b|PLYWOOD|CMU\s*WALL/i.test(`${allTexts} ${allLayers}`);

    const longSides = rawContours
      .map((c) => Math.max(c.bounds.width, c.bounds.height))
      .filter((v) => v > 5)
      .sort((a, b) => a - b);
    const medianLong = longSides.length ? longSides[Math.floor(longSides.length / 2)] : 0;
    const blownPastBoard = longSides.filter((v) => v * 25.4 > 3660).length;

    if (hasExplicitMmHints || (medianLong > 100 && blownPastBoard > longSides.length * 0.45)) {
      scale = 1;
      resolvedUnit = 'mm (تشخیص خودکار از متون/ابعاد)';
    }
  }

  return { scale, resolvedUnit };
}

/**
 * پاک‌سازی و امتیازدهی متون داخل/مجاور یک کانتور برای درک دقیق نقش مهندسی
 */
function gatherContextTexts(bounds, texts, margin = 160) {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;

  const inside = [];
  const nearby = [];

  texts.forEach((t) => {
    const clean = t.text.trim();
    if (!clean || clean.length < 2 || TEXT_NOISE.test(clean)) return;

    const inX = t.x >= bounds.minX - 4 && t.x <= bounds.maxX + 4;
    const inY = t.y >= bounds.minY - 4 && t.y <= bounds.maxY + 4;
    if (inX && inY) {
      inside.push({ text: clean, dist: 0 });
      return;
    }

    const dx = Math.max(bounds.minX - t.x, 0, t.x - bounds.maxX);
    const dy = Math.max(bounds.minY - t.y, 0, t.y - bounds.maxY);
    const edgeDist = Math.hypot(dx, dy);
    if (edgeDist <= margin) {
      const centerDist = Math.hypot(t.x - cx, t.y - cy);
      nearby.push({ text: clean, dist: edgeDist, centerDist });
    }
  });

  nearby.sort((a, b) => a.dist - b.dist || a.centerDist - b.centerDist);
  return {
    insideTexts: [...new Set(inside.map((x) => x.text))],
    nearbyTexts: [...new Set(nearby.map((x) => x.text))].slice(0, 8),
  };
}

function parseExplicitThickness(corpus, defaultThickness, role) {
  const matches = [...corpus.matchAll(/\b(3|4|6|8|12|16|18|20|25|28|32|38)\s*MM\b/gi)]
    .map((m) => parseInt(m[1], 10));
  if (matches.length > 0) {
    // اگر متن هم 6MM و هم 20MM دارد، متناسب با نقش انتخاب کن
    if (role === 'back_panel') {
      const thin = matches.find((v) => v <= 8);
      if (thin) return thin;
    }
    if (role === 'countertop') {
      const thick = matches.find((v) => v >= 28);
      if (thick) return thick;
    }
    const std = matches.find((v) => v >= 16 && v <= 22);
    return std || matches[0];
  }
  if (role === 'back_panel') return defaultThickness <= 6 ? defaultThickness : 6;
  if (role === 'countertop') return 32;
  return defaultThickness;
}

/**
 * طبقه‌بندی هوشمند مهندسی برای تفکیک نقش، متریال، ضخامت، نیاز به CNC، نوار PVC و یراق هر قطعه
 */
function classifyDxfPartSemantics({
  bounds,
  contourPts,
  layer,
  blockRef,
  insideTexts,
  nearbyTexts,
  holes,
  grooves,
  pockets = [],
  defaultThickness,
  idx,
}) {
  // متن‌های مستقیم داخل قطعه اولویت خیلی بالاتری دارند تا نام کانتور با برچسب‌های همسایه قاطی نشود
  const primaryCorpus = `${layer || ''} ${blockRef || ''} ${insideTexts.join(' | ')}`;
  const fullCorpus = `${primaryCorpus} ${nearbyTexts.slice(0, 3).join(' | ')}`;
  const shortSide = Math.min(bounds.width, bounds.height);
  const longSide = Math.max(bounds.width, bounds.height);

  const hasCupHingeHole = holes.some((h) => h.d >= 30 && h.d <= 40);
  const hasAnyHoles = holes.length > 0;
  const hasRealGrooves = grooves.length > 0;
  const hasRealPockets = pockets.length > 0;
  const isNonRect = isNonRectangularContour(contourPts);
  const isCurvedShape = contourPts.length > 8 || isNonRect;

  // تشخیص المان‌های ساختمانی/دیواری (بدون برچسب نجاری روی خودشان) تا لیست کارگاه شلوغ نشود
  const hasCabinetWords = /CABINET|PLYWOOD|SHELF|SHELVES|SHELVE|DOOR|DRAWER|COUNTER|SINK|FILLER|BLOCKING|PANEL|DISPLAY|HINGE|کابینت|درب|طبقه|کشو|فیبر/i.test(primaryCorpus);
  if (ARCH_NOISE_LAYERS.test(layer || '') && !hasCabinetWords && !hasAnyHoles && !hasRealGrooves) {
    // دیوارهای طول‌دار یا خطوط معماری خالص بدون توضیح کابینت
    if (shortSide < 12 || (longSide >= 900 && !insideTexts.length)) {
      return { isArchitecturalRef: true };
    }
  }

  // ۱. تشخیص دقیق نقش (Role) — تفکیک کانتور کل یونیت از فیبر، درب، کشو، صفحه و طبقه
  const checkText = insideTexts.length ? `${primaryCorpus}` : fullCorpus;
  const distinctRolesInText = [
    BACK_HINTS.test(primaryCorpus),
    DOOR_HINTS.test(primaryCorpus),
    SHELF_HINTS.test(primaryCorpus),
    /TOP\s*PANEL|SIDE\s*PANEL|BOTTOM\s*CABINET/i.test(primaryCorpus),
  ].filter(Boolean).length;
  const isWholeUnitOutline =
    (UNIT_HINTS.test(primaryCorpus) && distinctRolesInText >= 2) ||
    (shortSide >= 250 && longSide >= 550 && distinctRolesInText >= 2);

  let role = 'carcass';

  if (isWholeUnitOutline) {
    role = 'carcass';
  } else if (defaultThickness <= 5 && !hasCupHingeHole) {
    role = 'back_panel';
  } else if (
    (BACK_HINTS.test(checkText) || (/6\s*MM/i.test(checkText) && !/20\s*MM/i.test(checkText))) &&
    (shortSide <= 28 || !/20\s*MM|SIDE\s*PANEL|TOP\s*PANEL/i.test(primaryCorpus))
  ) {
    role = 'back_panel';
  } else if (COUNTER_HINTS.test(checkText) && !BACK_HINTS.test(primaryCorpus)) {
    role = 'countertop';
  } else if (BLOCKING_HINTS.test(checkText) && shortSide <= 120) {
    role = 'wood_blocking';
  } else if (FILLER_HINTS.test(checkText)) {
    role = 'filler';
  } else if (DRAWER_HINTS.test(checkText)) {
    role = 'drawer_front';
  } else if (SHELF_HINTS.test(checkText)) {
    role = 'shelf';
  } else if (hasCupHingeHole || DOOR_HINTS.test(checkText)) {
    role = 'door';
  } else if (!insideTexts.length) {
    if (shortSide <= 28 && longSide >= 120 && longSide <= 700) {
      if (SHELF_HINTS.test(nearbyTexts.join(' '))) role = 'shelf';
      else if (BACK_HINTS.test(nearbyTexts.join(' ')) && shortSide <= 10) role = 'back_panel';
      else role = 'carcass';
    } else if (shortSide >= 45 && shortSide <= 115 && longSide >= 550) {
      role = 'filler';
    } else if (hasRealGrooves && shortSide >= 260 && shortSide <= 650 && longSide >= 450 && longSide <= 1250) {
      // قطعه دارای شیار داخلی قاب (شیکر/ابزار CNC) بدون متن → درب کابینت
      role = 'door';
    } else if (
      bounds.width >= bounds.height * 1.75 &&
      shortSide >= 135 &&
      shortSide <= 275 &&
      longSide >= 420 &&
      longSide <= 1050
    ) {
      role = 'drawer_front';
    }
  }

  // ۲. ضخامت و متریال واقعی
  const thickness = parseExplicitThickness(checkText, defaultThickness, role);

  let materialType = 'melamine_mdf';
  let materialLabel = thickness === 20 ? 'پلای‌وود ۲۰ میل' : 'MDF ملامینه';
  let finish = 'none';

  if (role === 'back_panel') {
    materialType = 'hdf_back';
    materialLabel = thickness <= 4 ? 'فیبر ۳-۴ میل' : `پلای‌وود/فیبر ${thickness} میل`;
  } else if (role === 'countertop') {
    materialType = 'stone_slab';
    materialLabel = /SINK|STONE|MARBLE|QUARTZ/i.test(fullCorpus) ? 'صفحه سنگ/کوارتز کانترتاپ' : 'صفحه تاپس HPL/کوارتز';
  } else if (role === 'wood_blocking') {
    materialType = 'wood_veneer';
    materialLabel = 'چوب طبیعی / راش زیرسازی';
    finish = 'wood_coating';
  } else if (/PLYWOOD|PLY/i.test(fullCorpus)) {
    materialType = 'melamine_mdf';
    materialLabel = `پلای‌وود روکش‌دار ${thickness} میل`;
  } else if (role === 'door' && (hasRealGrooves || isCurvedShape)) {
    materialType = 'raw_mdf';
    materialLabel = `MDF خام ابزارخور ${thickness} میل`;
    finish = 'membrane';
  }

  // ۳. تشخیص قطعی و مهندسی نیاز به CNC، نوار PVC و یراق‌آلات
  const hasPegDrillCue = /PEG|50MM\s*SPACING/i.test(insideTexts.join(' '));
  const hasSinkCutoutCue = /SINK|STAINLESS/i.test(checkText) && role === 'countertop';
  const hasDrainCutCue = /DRAIN\s*PIPE|FIELD\s*CUT\s*HOLE/i.test(checkText);
  const hasHingeCue = hasCupHingeHole || /\bHINGE\b|لولا/i.test(insideTexts.join(' '));
  const isSidePanel = /SIDE\s*PANEL|FINISHED\s*END|دیواره/i.test(checkText);

  const cncReasons = [];
  const addCncReason = (r) => {
    if (r && !cncReasons.includes(r)) cncReasons.push(r);
  };

  let cncType = null;
  if (role === 'countertop' || hasSinkCutoutCue) {
    addCncReason('برش کانتور اسلب سنگ / کوارتز');
    cncType = 'stone_contour';
  }
  if (hasDrainCutCue) {
    addCncReason('برش دهانه تاسیسات / لوله CNC');
    if (!cncType) cncType = 'duct_cutout';
  }
  if (isNonRect) {
    addCncReason('کانتور غیرمستطیلی');
    if (!cncType) cncType = 'curved_contour';
  }
  if (hasRealPockets) {
    pockets.forEach((pk) => addCncReason(pk?.label || 'برش داخلی / پاکت CNC'));
    if (!cncType) cncType = 'duct_cutout';
  }
  if (hasRealGrooves) {
    grooves.forEach((g) => addCncReason(g?.label || 'شیار CNC'));
    if (!cncType) cncType = 'door_design';
  }
  if (hasCupHingeHole) {
    addCncReason('جای لولا ۳۵ میلی‌متر');
    if (!cncType) cncType = 'nesting_drill';
  }
  if (holes.some((h) => h.d > 0 && h.d < 30) || hasPegDrillCue) {
    addCncReason('سوراخ‌کاری CNC');
    if (!cncType) cncType = 'nesting_drill';
  }
  if (holes.some((h) => h.d > 40)) {
    addCncReason('برش دایره‌ای CNC');
    if (!cncType) cncType = 'duct_cutout';
  }

  const hasCNC = cncReasons.length > 0;

  let pvcEdgesCount = 1;
  if (role === 'back_panel' || role === 'wood_blocking' || role === 'countertop') {
    pvcEdgesCount = 0;
  } else if (role === 'door' || role === 'drawer_front') {
    pvcEdgesCount = finish === 'membrane' ? 0 : 4;
  } else if (role === 'filler') {
    pvcEdgesCount = 2;
  } else if (role === 'shelf') {
    pvcEdgesCount = 1;
  } else if (isSidePanel) {
    pvcEdgesCount = 3;
  } else {
    pvcEdgesCount = 1;
  }

  // ۴. یراق‌آلات و توضیحات کارگاهی
  const hardwareHints = [];
  if (role === 'door' || hasHingeCue) hardwareHints.push('لولا گازور آرام‌بند');
  if (/KNOB|دستگیره/i.test(fullCorpus)) hardwareHints.push('دستگیره / پیچ');
  if (role === 'drawer_front' || /GLIDE/i.test(fullCorpus)) hardwareHints.push('ریل کشو');
  if (hasPegDrillCue || role === 'shelf') hardwareHints.push('پین طبقه‌نگهدار ۵۰mm');
  if (hasSinkCutoutCue || hasDrainCutCue) hardwareHints.push('برش تاسیسات/سینک');

  // ۵. نام‌گذاری خوانا و دقیق فارسی + کد نقشه
  const ROLE_TITLE_FA = {
    door: 'درب کابینت',
    drawer_front: 'کشو / نمای کشو',
    back_panel: 'فیبر پشت کابینت',
    shelf: 'طبقه متحرک',
    countertop: 'صفحه کانترتاپ / سینک',
    filler: 'فیلر / نماگیر کناری',
    wood_blocking: 'کلاف چوبی زیرسازی',
    carcass: isSidePanel ? 'دیواره بدنه کابینت' : 'قطعه بدنه یونیت',
  };

  const meaningfulText = insideTexts.find((t) => !/^\d+(\s*MM)?$/i.test(t)) || nearbyTexts[0];
  let partName = meaningfulText
    ? `${ROLE_TITLE_FA[role]} — ${meaningfulText.slice(0, 34)}`
    : blockRef
      ? `${ROLE_TITLE_FA[role]} (${blockRef})`
      : `${ROLE_TITLE_FA[role]} #${idx + 1}`;

  if (insideTexts.some((t) => /CABINET|UNIT/i.test(t)) && meaningfulText) {
    partName = `${ROLE_TITLE_FA[role]} (${meaningfulText.slice(0, 30)})`;
  }

  return {
    isArchitecturalRef: false,
    role,
    thickness,
    materialType,
    materialLabel,
    finish,
    isDoor: role === 'door',
    isCnc: hasCNC,
    hasCNC,
    cncType,
    cncReasons,
    isNonRectangular: isNonRect,
    features: {
      hasCNC,
      cncType,
      pvcEdgesCount,
      hasMiter45: false,
      hasBackGroove: hasRealGrooves && grooves.some((g) => /پشت|back|فیبر|شیار/i.test(String(g.label || ''))),
      hasHingeDrill: hasCupHingeHole,
    },
    hardwareHints,
    partName,
  };
}

const UNIT_TITLE_NODE_RE =
  /(?:OVERHEAD\s+CABINET|BASE\s+CABINET|DRAWER\s+UNIT|SINK\s+UNIT|COFFEE[\s_-]*BAR|\bHOOD\b(?:\s*(?:UNIT|CAB))?|FRIDGE[\s_-]*(?:BOX|UNIT|CAB)?|TALL[\s_-]*(?:OVEN|PANTRY|UNIT|CAB)|CURVED[\s_-]*ISLAND|\bISLAND\b|VITRINE|DRAINER|کافی[\s‌]*بار|یونیت\s*هود|کاور\s*هود|باکس\s*هود|\bهود\b|باکس\s*یخچال|یونیت\s*یخچال|\bیخچال\b|کمد\s*فر|سوپرمارکت|زیر[\s‌]*سینک|یونیت\s*سینک|یونیت\s*کشو|فایل\s*کشو|کابینت\s*هوایی|یونیت\s*هوایی|کابینت\s*زمینی|یونیت\s*زمینی|آبچکان|ویترین|جزیره)/i;

function boundsContain(outer, inner, tol = 12) {
  return (
    inner.minX >= outer.minX - tol &&
    inner.maxX <= outer.maxX + tol &&
    inner.minY >= outer.minY - tol &&
    inner.maxY <= outer.maxY + tol &&
    (inner.maxX - inner.minX < (outer.maxX - outer.minX) * 0.985 ||
      inner.maxY - inner.minY < (outer.maxY - outer.minY) * 0.985)
  );
}

/**
 * موتور ترکیبی استخراج یونیت‌های مونتاژی (کافی‌بار، هود، یخچال، جزیره، سینک، کشودار، هوایی، زمینی)
 * + اتصال پدر-فرزندی هر قطعه به یونیت مادرش (هم برای نقشه‌های عنوان‌دار و هم نقشه‌های نمای بدون متن!)
 */
function extractSmartDxfAssembliesAndLinkParts({ texts = [], parts = [], entities = [] }) {
  const assemblies = [];
  const usedEnvelopeIds = new Set();

  // کل دایره‌های نقشه برای تشخیص دهانه دودکش هود یا لوله سینک حتی اگر در لایه عادی کشیده شده باشند
  const allCircles = entities.filter((e) => e.type === 'circle' && Number.isFinite(e.r));

  // ۱. کشف کادرهای بیرونی یونیت در نقشه‌های نما/پلان (با یا بدون نوشته!)
  const candidateEnvelopes = parts.filter((p) => {
    const w = p.worldBounds.maxX - p.worldBounds.minX;
    const h = p.worldBounds.maxY - p.worldBounds.minY;
    return w >= 280 && w <= 2800 && h >= 340 && h <= 2550;
  });

  // پیدا کردن کادرهای مادر که داخلشان درب/کشو/نیش ترسیم شده یا در یک ردیف نما کنار هم چیده شده‌اند
  const outerEnvelopes = candidateEnvelopes.filter((cand) => {
    const isInsideBigger = candidateEnvelopes.some(
      (other) => other.id !== cand.id && boundsContain(other.worldBounds, cand.worldBounds, 8),
    );
    return !isInsideBigger;
  });

  const envelopesWithChildren = outerEnvelopes.map((env) => {
    const children = parts.filter(
      (p) => p.id !== env.id && boundsContain(env.worldBounds, p.worldBounds, 10),
    );
    return { env, children };
  });

  // آیا نقشه یک نمای مونتاژی (Elevation) است؟
  // شرط: حداقل یک کادر بیرونی دارای اجزای داخلی (درب/کشو/نیش) باشد، یا چند یونیت در دو تراز زمینی و هوایی چیده شده باشند
  const hasNestedUnits = envelopesWithChildren.some((x) => x.children.length >= 1);
  const minFloorY = outerEnvelopes.length
    ? Math.min(...outerEnvelopes.map((e) => e.worldBounds.minY))
    : 0;
  const hasTwoElevationTiers =
    outerEnvelopes.length >= 2 &&
    outerEnvelopes.some((e) => e.worldBounds.minY - minFloorY < 250) &&
    outerEnvelopes.some((e) => e.worldBounds.minY - minFloorY >= 1150);

  const isElevationLayout = hasNestedUnits || hasTwoElevationTiers;

  if (isElevationLayout && outerEnvelopes.length > 0) {
    const upperTier = outerEnvelopes.filter((e) => e.worldBounds.minY - minFloorY >= 1150);
    const neighborUpperAvgHeight = upperTier.length
      ? upperTier.reduce((s, e) => s + (e.worldBounds.maxY - e.worldBounds.minY), 0) / upperTier.length
      : 0;

    // مرتب‌سازی از چپ به راست برای نام‌گذاری منظم
    const sorted = [...envelopesWithChildren].sort(
      (a, b) => a.env.worldBounds.minX - b.env.worldBounds.minX || a.env.worldBounds.minY - b.env.worldBounds.minY,
    );

    sorted.forEach(({ env, children }, idx) => {
      const b = env.worldBounds;
      const w = Math.round(b.maxX - b.minX);
      const h = Math.round(b.maxY - b.minY);
      const bottomFromFloorMm = Math.max(0, Math.round(b.minY - minFloorY));

      // جمع‌آوری تمام متون داخل و اطراف این یونیت
      const nearTexts = texts
        .filter(
          (t) =>
            t.x >= b.minX - 220 &&
            t.x <= b.maxX + 220 &&
            t.y >= b.minY - 260 &&
            t.y <= b.maxY + 260,
        )
        .map((t) => t.text);
      const textCorpus = [
        env.layer || '',
        env.blockRef || '',
        ...(env.contextNotes || []),
        ...nearTexts,
        ...children.flatMap((ch) => [ch.layer || '', ch.blockRef || '', ...(ch.contextNotes || [])]),
      ].join(' | ');

      // تحلیل هندسی اجزای داخلی برای زمانی که هیچ متنی روی نقشه نیست!
      const wideHorizontalChildren = children.filter((ch) => {
        const cw = ch.worldBounds.maxX - ch.worldBounds.minX;
        const chH = ch.worldBounds.maxY - ch.worldBounds.minY;
        return cw >= w * 0.62 && chH >= 110 && chH <= 390;
      });

      const sideBySideDoors = children.filter((ch) => {
        const cw = ch.worldBounds.maxX - ch.worldBounds.minX;
        const chH = ch.worldBounds.maxY - ch.worldBounds.minY;
        return cw >= w * 0.35 && cw <= w * 0.55 && chH >= h * 0.55;
      });

      // اصلاح هوشمند نقش کانتورهای فرزند داخل یونیت!
      wideHorizontalChildren.forEach((ch) => {
        if (ch.role === 'carcass') {
          ch.role = 'drawer_front';
          ch.isDoor = false;
          ch.features = { ...ch.features, pvcEdgesCount: 4 };
          if (!ch.contextNotes?.length) ch.name = `نمای کشو #${ch.id.replace('dxf_', '')}`;
        }
      });
      sideBySideDoors.forEach((ch) => {
        if (ch.role === 'carcass' || ch.role === 'countertop') {
          ch.role = 'door';
          ch.isDoor = true;
          ch.features = { ...ch.features, pvcEdgesCount: 4, hasHingeDrill: true, hasCNC: true, cncType: 'nesting_drill' };
          if (!ch.contextNotes?.length) ch.name = `درب کابینت #${ch.id.replace('dxf_', '')}`;
        }
      });

      const hasMiddleNiche =
        h >= 1720 &&
        children.some((ch) => {
          const relBottom = ch.worldBounds.minY - b.minY;
          const chH = ch.worldBounds.maxY - ch.worldBounds.minY;
          const cw = ch.worldBounds.maxX - ch.worldBounds.minX;
          return relBottom >= 620 && relBottom <= 1100 && chH >= 360 && chH <= 760 && cw >= w * 0.7;
        });

      const hasLargeBottomVoid =
        h >= 1720 &&
        children.length > 0 &&
        children.every((ch) => ch.worldBounds.minY - b.minY >= 1450);

      const hasDuctCircle = allCircles.some((c) => {
        const d = c.r * 2;
        return (
          d >= 95 &&
          d <= 220 &&
          c.cx >= b.minX - 60 &&
          c.cx <= b.maxX + 60 &&
          c.cy >= b.minY - 60 &&
          c.cy <= b.maxY + 260
        );
      });

      const hasSinkCutout =
        /\bSINK\b|سینک|DRAIN/i.test(textCorpus) ||
        allCircles.some((c) => {
          const d = c.r * 2;
          return d >= 38 && d <= 115 && c.cx >= b.minX + 80 && c.cx <= b.maxX - 80 && c.cy >= b.minY + 120 && c.cy <= b.maxY - 80;
        });

      const isCurved = (env.contour?.length || 0) > 10;

      const classified = classifyUnitSemanticsAndGeometry({
        textCorpus,
        widthMm: w,
        heightMm: h,
        depthMm: bottomFromFloorMm >= 1150 ? 340 : 560,
        bottomFromFloorMm,
        hasDuctCircle,
        hasSinkCutout,
        hasMiddleNiche,
        hasLargeBottomVoid,
        horizontalSplitCount: wideHorizontalChildren.length,
        isCurved,
        neighborUpperAvgHeight,
      });

      const meta = UNIT_TYPE_META_MAP[classified.unitType] || UNIT_TYPE_META_MAP.base_standard;
      const uid = `asm_${assemblies.length + 1}`;
      const depth = meta.category === 'wall' ? 340 : meta.category === 'island' ? 950 : classified.unitType === 'fridge_box' ? 650 : 560;
      const unitTitle = `${classified.labelFa} ${idx + 1} (${w}×${h})`;

      const builtBom = generateBomForDetectedUnit({
        id: uid,
        unitType: classified.unitType,
        title: unitTitle,
        width: w,
        height: h,
        depth,
        thickness: env.thickness || 18,
        drawerCount: wideHorizontalChildren.length >= 2 ? wideHorizontalChildren.length : 3,
        source: 'dxf',
      });

      usedEnvelopeIds.add(env.id);
      env.parentUnitId = uid;
      env.parentUnitTitle = unitTitle;
      env.parentUnitType = classified.unitType;
      env.detectionReason = classified.reason;

      children.forEach((ch) => {
        usedEnvelopeIds.add(ch.id);
        ch.parentUnitId = uid;
        ch.parentUnitTitle = unitTitle;
        ch.parentUnitType = classified.unitType;
        ch.detectionReason = classified.reason;
      });

      assemblies.push({
        id: uid,
        code: nearTexts[0] || env.blockRef || `U-${idx + 1}`,
        title: unitTitle,
        unitType: classified.unitType,
        confidence: classified.confidence,
        detectionReason: classified.reason,
        width: w,
        height: h,
        depth,
        thickness: env.thickness || 18,
        worldBounds: b,
        rawContourIds: [env.id, ...children.map((c) => c.id)],
        hardwareList: builtBom.hardwareList,
        accessoriesList: builtBom.accessoriesList,
        productionSummary: builtBom.productionSummary,
        parts: builtBom.parts,
      });
    });
  }

  // ۲. کشف یونیت‌ها از روی عناوین متنی (Shop Drawings مثل OVERHEAD CABINET / کافی‌بار / هود که کادر واحد بیرونی نداشتند)
  const titleNodes = texts.filter((t) => UNIT_TITLE_NODE_RE.test(t.text));
  const seenTitleKeys = new Set();

  titleNodes.forEach((node) => {
    // اگر این متن قبلاً داخل یکی از یونیت‌های نما جذب شده، دوباره نساز
    const alreadyCovered = assemblies.some(
      (a) =>
        a.worldBounds &&
        node.x >= a.worldBounds.minX - 250 &&
        node.x <= a.worldBounds.maxX + 250 &&
        node.y >= a.worldBounds.minY - 250 &&
        node.y <= a.worldBounds.maxY + 250,
    );
    if (alreadyCovered) return;

    const rawTitle = node.text.replace(/^DET\.?\s*PLAN\s*[-–]?\s*/i, '').trim();
    const normKey = rawTitle
      .toUpperCase()
      .replace(/OVERHEAD\s+CABINET[-\sC]*21/i, 'OVERHEAD_CABINET_21')
      .replace(/\s+/g, '_');
    if (seenTitleKeys.has(normKey)) return;
    seenTitleKeys.add(normKey);

    const clusterCorpus = texts
      .filter((t) => Math.hypot(t.x - node.x, t.y - node.y) <= 1400)
      .map((t) => t.text)
      .join(' | ');

    // جستجوی نزدیک‌ترین کانتور یونیتی برای استخراج ابعاد واقعی به جای عدد ثابت
    const nearbyParts = parts.filter((p) => {
      if (usedEnvelopeIds.has(p.id)) return false;
      const cx = (p.worldBounds.minX + p.worldBounds.maxX) / 2;
      const cy = (p.worldBounds.minY + p.worldBounds.maxY) / 2;
      return Math.hypot(cx - node.x, cy - node.y) <= 1400;
    });

    const largestNear = [...nearbyParts]
      .filter((p) => Math.max(p.width, p.length) >= 350)
      .sort((a, b) => b.width * b.length - a.width * a.length)[0];

    const classified = classifyUnitSemanticsAndGeometry({
      textCorpus: `${rawTitle} | ${clusterCorpus}`,
      widthMm: largestNear ? Math.round(largestNear.width) : undefined,
      heightMm: largestNear ? Math.round(largestNear.length) : undefined,
    });

    const meta = UNIT_TYPE_META_MAP[classified.unitType] || UNIT_TYPE_META_MAP.base_standard;
    const width = largestNear ? Math.max(300, Math.round(largestNear.width)) : meta.defaultW;
    const height = largestNear ? Math.max(350, Math.round(largestNear.length)) : meta.defaultH;
    const depth = /330/.test(clusterCorpus) ? 330 : meta.defaultD;
    const thk = /20\s*MM/i.test(clusterCorpus) ? 20 : 18;
    const uid = `asm_${assemblies.length + 1}`;
    const unitTitle = `${classified.labelFa} (${rawTitle.slice(0, 28)})`;

    const builtBom = generateBomForDetectedUnit({
      id: uid,
      unitType: classified.unitType,
      title: unitTitle,
      width,
      height,
      depth,
      thickness: thk,
      source: 'dxf',
    });

    nearbyParts.forEach((np) => {
      if (!np.parentUnitId) {
        np.parentUnitId = uid;
        np.parentUnitTitle = unitTitle;
        np.parentUnitType = classified.unitType;
        np.detectionReason = classified.reason;
      }
    });

    assemblies.push({
      id: uid,
      code: rawTitle,
      title: unitTitle,
      unitType: classified.unitType,
      confidence: classified.confidence,
      detectionReason: classified.reason,
      width,
      height,
      depth,
      thickness: thk,
      hardwareList: builtBom.hardwareList,
      accessoriesList: builtBom.accessoriesList,
      productionSummary: builtBom.productionSummary,
      parts: builtBom.parts,
    });
  });

  // ۳. برای شیت‌های گسترده ریزقطعات (بدون نمای کلی): خوشه‌بندی بر اساس Block یا Layer یا متن یونیت مجاور
  parts.forEach((p) => {
    if (p.parentUnitId) return;
    const hintText = `${p.blockRef || ''} ${p.layer || ''} ${(p.contextNotes || []).join(' ')}`.trim();
    if (UNIT_HINTS.test(hintText)) {
      const cls = classifyUnitSemanticsAndGeometry({
        textCorpus: hintText,
        widthMm: p.width,
        heightMm: p.length,
      });
      const groupKey = p.blockRef || cls.labelFa;
      let existing = assemblies.find((a) => a.isPartGroup && a.code === groupKey);
      if (!existing) {
        const uid = `grp_${assemblies.length + 1}`;
        existing = {
          id: uid,
          code: groupKey,
          title: `${cls.labelFa}${p.blockRef ? ` (${p.blockRef})` : ''}`,
          unitType: cls.unitType,
          confidence: cls.confidence,
          detectionReason: 'خوشه‌بندی از نام بلاک/لایه/برچسب قطعه',
          isPartGroup: true,
          width: Math.round(p.width),
          height: Math.round(p.length),
          depth: UNIT_TYPE_META_MAP[cls.unitType]?.defaultD || 560,
          thickness: p.thickness || 18,
          hardwareList: [],
          accessoriesList: [],
          productionSummary: [],
          parts: [],
        };
        assemblies.push(existing);
      }
      p.parentUnitId = existing.id;
      p.parentUnitTitle = existing.title;
      p.parentUnitType = existing.unitType;
      p.detectionReason = existing.detectionReason;
      existing.parts.push(p);
    } else {
      p.parentUnitId = 'misc';
      p.parentUnitTitle = 'قطعات متفرقه / تک نقشه';
      p.parentUnitType = 'misc';
      p.detectionReason = 'قطعه مستقل در شیت';
    }
  });

  return assemblies;
}

export function extractPartsFromDxf(pairs, options = {}) {
  const { unit: rawUnit } = detectUnits(pairs);
  const rawEntities = parseDxfEntities(pairs);
  const rawClassified = classifyDxfEntities(rawEntities);
  const rawContours = buildClosedContours(rawClassified.contours)
    .map((c) => ({ ...c, bounds: contourBounds(c.pts) }));

  const { scale, resolvedUnit } = resolveSmartScale(rawUnit, rawEntities, rawContours);
  const entities = rawEntities.map((e) => scaleEntity(e, scale));
  const { contours: cutEntities, holes, grooves, pockets: pocketEntities, texts } = classifyDxfEntities(entities);
  const { contours: scaledContours, openPaths } = buildContoursAndOpenPaths(cutEntities);

  const sizedAll = scaledContours
    .map((c) => ({ ...c, bounds: contourBounds(c.pts) }))
    .filter((c) => c.bounds.width > 20 && c.bounds.height > 20);

  // فیلتر هوشمند کادرهای بزرگتر از ورق استاندارد (مثل Title Block شیت اتوکد 29000x456000)
  let skippedFrames = 0;
  let filteredArchCount = 0;
  const maxBoardDim = options.maxBoardDim ?? 3660;
  const sizedRaw = sizedAll
    .filter((c) => {
      const longSide = Math.max(c.bounds.width, c.bounds.height);
      const shortSide = Math.min(c.bounds.width, c.bounds.height);
      if (longSide > maxBoardDim || shortSide > 2440) {
        skippedFrames++;
        return false;
      }
      return true;
    })
    .sort((a, b) => b.bounds.width * b.bounds.height - a.bounds.width * a.bounds.height);

  // تشخیص کانتورهای داخلی بسته (پاکت / جای شیشه / برش داخلی) در قطعات تکی بدون ساختار نما
  const embeddedPocketMap = new Map();
  const absorbedInnerIndices = new Set();
  if (sizedRaw.length >= 2) {
    for (let i = 0; i < sizedRaw.length; i++) {
      const outer = sizedRaw[i];
      const directChildren = [];
      for (let j = i + 1; j < sizedRaw.length; j++) {
        if (absorbedInnerIndices.has(j)) continue;
        const inner = sizedRaw[j];
        if (boundsContain(outer.bounds, inner.bounds, 1)) {
          directChildren.push({ idx: j, c: inner });
        }
      }
      // اگر فقط یک کانتور داخلی متقارن (مثل فاق شیشه / پاکت شیکر) داخل یک قطعه تکی باشد و ابعاد شبیه یونیت قدی نباشد
      if (directChildren.length === 1) {
        const { idx: childIdx, c: inner } = directChildren[0];
        const mL = inner.bounds.minX - outer.bounds.minX;
        const mR = outer.bounds.maxX - inner.bounds.maxX;
        const mB = inner.bounds.minY - outer.bounds.minY;
        const mT = outer.bounds.maxY - inner.bounds.maxY;
        const isSymmetricFrame =
          mL >= 25 &&
          mR >= 25 &&
          mB >= 25 &&
          mT >= 25 &&
          Math.abs(mL - mR) <= 20 &&
          Math.abs(mB - mT) <= 20 &&
          Math.max(outer.bounds.width, outer.bounds.height) < 1500;
        if (isSymmetricFrame) {
          absorbedInnerIndices.add(childIdx);
          embeddedPocketMap.set(outer, [
            ...(embeddedPocketMap.get(outer) || []),
            {
              label: 'برش داخلی / پاکت CNC',
              layer: inner.layer,
              pts: inner.pts,
              bounds: inner.bounds,
            },
          ]);
        }
      }
    }
  }
  const sized = sizedRaw.filter((_, idx) => !absorbedInnerIndices.has(idx));

  // تبدیل موجودیت‌های لایه POCKET/CUTOUT به پاکت‌های محلی آماده انطباق با کانتور
  const parsedPockets = buildClosedContours(pocketEntities).map((pk) => ({
    label: /GLASS|REBATE/i.test(pk.layer || '') ? 'فاق شیشه‌خور ویترین CNC' : 'برش داخلی / پاکت CNC',
    layer: pk.layer,
    pts: pk.pts,
    bounds: contourBounds(pk.pts),
  }));

  const detectedUnits = new Set();
  const defaultThickness = options.thickness ?? 18;
  const parts = [];

  const classifyCircleHole = (cx, cy, r, bounds, defaultFromSide = 'B') => {
    const d = Number(((r || 0) * 2).toFixed(2));
    if (d >= 30 && d <= 40) {
      return {
        x: Number((cx - bounds.minX).toFixed(2)),
        y: Number((cy - bounds.minY).toFixed(2)),
        d,
        depth: 12.5,
        fromSide: 'B',
        holeKind: 'hinge_cup',
        label: 'جای لولا ۳۵ میلی‌متر',
      };
    }
    if (d >= 3 && d <= 22) {
      const holeKind = d <= 6.5 ? 'shelf_pin' : d <= 10.5 ? 'dowel' : 'minifix';
      const label =
        holeKind === 'shelf_pin'
          ? 'سوراخ پین طبقه ۵ میلی‌متر'
          : holeKind === 'dowel'
            ? 'سوراخ دوبل ۸ میلی‌متر'
            : 'سوراخ مینی‌فیکس / الیت ۱۵ میلی‌متر';
      return {
        x: Number((cx - bounds.minX).toFixed(2)),
        y: Number((cy - bounds.minY).toFixed(2)),
        d,
        depth: 13,
        fromSide: defaultFromSide,
        holeKind,
        label,
      };
    }
    return {
      x: Number((cx - bounds.minX).toFixed(2)),
      y: Number((cy - bounds.minY).toFixed(2)),
      d: d || 35,
      depth: 'عبور',
      fromSide: 'F',
      holeKind: 'cutout_circle',
      label: 'برش دایره‌ای CNC',
    };
  };

  sized.forEach((c) => {
    const localHoles = [];
    const localPockets = [];
    holes.forEach((h) => {
      const cx = h.kind === 'arc' || h.kind === 'circle' ? h.cx : h.x1;
      const cy = h.kind === 'arc' || h.kind === 'circle' ? h.cy : h.y1;
      if (cx === undefined) return;
      if (cx >= c.bounds.minX && cx <= c.bounds.maxX && cy >= c.bounds.minY && cy <= c.bounds.maxY) {
        localHoles.push(classifyCircleHole(cx, cy, h.r || 17.5, c.bounds, 'B'));
      }
    });

    const localGrooves = [];
    grooves.forEach((g) => {
      if (g.type === 'circle') {
        const cx = g.cx;
        const cy = g.cy;
        const r = g.r || 0;
        if (cx >= c.bounds.minX && cx <= c.bounds.maxX && cy >= c.bounds.minY && cy <= c.bounds.maxY) {
          if (r > 0 && r <= 21) {
            localHoles.push(classifyCircleHole(cx, cy, r, c.bounds, 'B'));
          } else if (r > 21 && r * 2 <= Math.min(c.bounds.width, c.bounds.height)) {
            const pts = [];
            for (let i = 0; i <= 12; i++) {
              const a = (2 * Math.PI * i) / 12;
              pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
            }
            localPockets.push({
              label: 'برش داخلی / پاکت CNC',
              path: pts.map((pt) => ({
                x: Number((pt.x - c.bounds.minX).toFixed(2)),
                y: Number((pt.y - c.bounds.minY).toFixed(2)),
              })),
              width: Number((r * 2).toFixed(1)),
              height: Number((r * 2).toFixed(1)),
              depth: 'عبور',
            });
          }
        }
        return;
      }
      if (g.type === 'arc') {
        // کنترل دقیق: قوس باید داخل مرز همین قطعه باشد و قوس‌های ریز علائم/لیدر را شیار حساب نکن
        const cx = g.cx;
        const cy = g.cy;
        const r = g.r || 0;
        const isExplicitGrooveLayer = GROOVE_LAYERS.test(g.layer || '');
        if (!isExplicitGrooveLayer && (ARCH_NOISE_LAYERS.test(g.layer || '') || r < 22)) return;
        if (r <= 1.5 || r * 2 > Math.max(c.bounds.width, c.bounds.height) + 2) return;
        const midAngle = (((g.startAngle ?? 0) + (g.endAngle ?? 360)) / 2) * (Math.PI / 180);
        const mx = cx + r * Math.cos(midAngle);
        const my = cy + r * Math.sin(midAngle);
        const insideCenterOrMid =
          (cx >= c.bounds.minX && cx <= c.bounds.maxX && cy >= c.bounds.minY && cy <= c.bounds.maxY) &&
          (mx >= c.bounds.minX - 1 && mx <= c.bounds.maxX + 1 && my >= c.bounds.minY - 1 && my <= c.bounds.maxY + 1);
        if (!insideCenterOrMid) return;

        const a0 = ((g.startAngle ?? 0) * Math.PI) / 180;
        const a1 = ((g.endAngle ?? 360) * Math.PI) / 180;
        const segs = 12;
        for (let i = 0; i < segs; i++) {
          const s = a0 + ((a1 - a0) * i) / segs;
          const e = a0 + ((a1 - a0) * (i + 1)) / segs;
          localGrooves.push({
            label: 'شیار CNC',
            path: [
              { x: Number((cx + r * Math.cos(s) - c.bounds.minX).toFixed(2)), y: Number((cy + r * Math.sin(s) - c.bounds.minY).toFixed(2)) },
              { x: Number((cx + r * Math.cos(e) - c.bounds.minX).toFixed(2)), y: Number((cy + r * Math.sin(e) - c.bounds.minY).toFixed(2)) },
            ],
            width: 6,
            depth: 4,
          });
        }
        return;
      }
      if (g.type === 'line') {
        const inside = [g.x1, g.x2].every((x) => x >= c.bounds.minX && x <= c.bounds.maxX) &&
          [g.y1, g.y2].every((y) => y >= c.bounds.minY && y <= c.bounds.maxY);
        if (inside) {
          localGrooves.push({
            label: 'شیار CNC',
            path: [
              { x: Number((g.x1 - c.bounds.minX).toFixed(2)), y: Number((g.y1 - c.bounds.minY).toFixed(2)) },
              { x: Number((g.x2 - c.bounds.minX).toFixed(2)), y: Number((g.y2 - c.bounds.minY).toFixed(2)) },
            ],
            width: options.defaultGrooveWidth ?? 4,
            depth: options.defaultGrooveDepth ?? 8,
          });
        }
      } else if (g.type === 'poly') {
        const inside = g.vertices.every((v) =>
          v.x >= c.bounds.minX && v.x <= c.bounds.maxX && v.y >= c.bounds.minY && v.y <= c.bounds.maxY
        );
        if (inside) {
          if (g.closed) {
            const pb = contourBounds(g.vertices);
            localPockets.push({
              label: 'برش داخلی / پاکت CNC',
              path: g.vertices.map((v) => ({
                x: Number((v.x - c.bounds.minX).toFixed(2)),
                y: Number((v.y - c.bounds.minY).toFixed(2)),
              })),
              width: Number(pb.width.toFixed(1)),
              height: Number(pb.height.toFixed(1)),
              depth: options.defaultGrooveDepth ?? 8,
            });
          } else {
            localGrooves.push({
              label: 'شیار CNC',
              path: g.vertices.map((v) => ({
                x: Number((v.x - c.bounds.minX).toFixed(2)),
                y: Number((v.y - c.bounds.minY).toFixed(2)),
              })),
              width: options.defaultGrooveWidth ?? 4,
              depth: options.defaultGrooveDepth ?? 8,
            });
          }
        }
      }
    });

    // خطوط/چندخطی‌های باز داخلی (روی لایه عادی) که کاملاً درون قطعه و غیرمنطبق بر لبه‌های مرزی باشند → شیار CNC
    openPaths.forEach((op) => {
      if (ARCH_NOISE_LAYERS.test(op.layer || '')) return;
      const allInside = op.pts.every(
        (v) => v.x >= c.bounds.minX && v.x <= c.bounds.maxX && v.y >= c.bounds.minY && v.y <= c.bounds.maxY,
      );
      if (!allInside) return;
      const onVerticalEdge = op.pts.every(
        (v) => Math.abs(v.x - c.bounds.minX) < 0.5 || Math.abs(v.x - c.bounds.maxX) < 0.5,
      );
      const onHorizontalEdge = op.pts.every(
        (v) => Math.abs(v.y - c.bounds.minY) < 0.5 || Math.abs(v.y - c.bounds.maxY) < 0.5,
      );
      if (onVerticalEdge || onHorizontalEdge) return;
      localGrooves.push({
        label: 'شیار CNC',
        path: op.pts.map((v) => ({
          x: Number((v.x - c.bounds.minX).toFixed(2)),
          y: Number((v.y - c.bounds.minY).toFixed(2)),
        })),
        width: options.defaultGrooveWidth ?? 4,
        depth: options.defaultGrooveDepth ?? 8,
      });
    });

    // پاکت‌ها و برش‌های داخلی بسته‌ی واقع در این قطعه (از لایه POCKET/CUTOUT یا کانتور داخلی متقارن)
    [...parsedPockets, ...(embeddedPocketMap.get(c) || [])].forEach((pk) => {
      if (boundsContain(c.bounds, pk.bounds, 1)) {
        localPockets.push({
          label: pk.label || 'برش داخلی / پاکت CNC',
          path: pk.pts.map((v) => ({
            x: Number((v.x - c.bounds.minX).toFixed(2)),
            y: Number((v.y - c.bounds.minY).toFixed(2)),
          })),
          width: Number(pk.bounds.width.toFixed(1)),
          height: Number(pk.bounds.height.toFixed(1)),
          depth: options.defaultGrooveDepth ?? 8,
        });
      }
    });

    const { insideTexts, nearbyTexts } = gatherContextTexts(c.bounds, texts);
    const layerOrLabel = `${c.layer || ''} ${c.blockRef || ''} ${insideTexts.join(' ')} ${nearbyTexts.slice(0, 2).join(' ')}`;
    if (UNIT_HINTS.test(layerOrLabel)) {
      detectedUnits.add(c.blockRef || insideTexts[0] || c.layer);
    }

    const sem = classifyDxfPartSemantics({
      bounds: c.bounds,
      contourPts: c.pts,
      layer: c.layer,
      blockRef: c.blockRef,
      insideTexts,
      nearbyTexts,
      holes: localHoles,
      grooves: localGrooves,
      pockets: localPockets,
      defaultThickness,
      idx: parts.length,
    });

    if (sem.isArchitecturalRef) {
      filteredArchCount++;
      return;
    }

    const partId = `dxf_${parts.length + 1}`;
    // ساخت ساختار دقیق عملیات CNC برای انتقال به تولید و کاردو ERP
    const cncOps = [];
    if (sem.isNonRectangular) {
      cncOps.push({
        id: `${partId}_contour`,
        type: 'PROFILE',
        face: 'FRONT',
        label: 'کانتور غیرمستطیلی',
        depthMm: sem.thickness,
        order: cncOps.length + 1,
      });
    }
    localGrooves.forEach((g, gIdx) => {
      cncOps.push({
        id: `${partId}_groove_${gIdx + 1}`,
        type: 'GROOVE',
        face: 'BACK',
        label: g.label || 'شیار CNC',
        widthMm: g.width || 4,
        depthMm: Number(g.depth) || 8,
        order: cncOps.length + 1,
      });
    });
    localHoles.forEach((h, hIdx) => {
      cncOps.push({
        id: `${partId}_hole_${hIdx + 1}`,
        type: 'DRILL',
        face: h.fromSide === 'F' ? 'FRONT' : 'BACK',
        label: h.label || (h.d >= 30 && h.d <= 40 ? 'جای لولا ۳۵ میلی‌متر' : 'سوراخ‌کاری CNC'),
        diameterMm: h.d,
        widthMm: h.d,
        depthMm: h.depth === 'عبور' ? sem.thickness : Number(h.depth) || 12.5,
        order: cncOps.length + 1,
      });
    });
    localPockets.forEach((pk, pkIdx) => {
      cncOps.push({
        id: `${partId}_pocket_${pkIdx + 1}`,
        type: 'POCKET',
        face: 'FRONT',
        label: pk.label || 'برش داخلی / پاکت CNC',
        widthMm: pk.width,
        depthMm: pk.depth === 'عبور' ? sem.thickness : Number(pk.depth) || 8,
        order: cncOps.length + 1,
      });
    });

    const draftPart = {
      id: partId,
      name: sem.partName,
      layer: c.layer,
      blockRef: c.blockRef,
      role: sem.role,
      materialType: sem.materialType,
      materialLabel: sem.materialLabel,
      finish: sem.finish,
      isDoor: sem.isDoor,
      isCnc: sem.hasCNC,
      hasCNC: sem.hasCNC,
      isNonRectangular: sem.isNonRectangular,
      cncReasons: sem.cncReasons,
      cncOps,
      features: sem.features,
      skipPvc: sem.features.pvcEdgesCount === 0,
      edges: sem.features.pvcEdgesCount === 0 ? [] : undefined,
      hardwareHints: sem.hardwareHints,
      contextNotes: [...insideTexts, ...nearbyTexts.slice(0, 2)].slice(0, 4),
      length: Number(c.bounds.height.toFixed(1)),
      width: Number(c.bounds.width.toFixed(1)),
      thickness: sem.thickness,
      worldBounds: {
        minX: Number(c.bounds.minX.toFixed(2)),
        minY: Number(c.bounds.minY.toFixed(2)),
        maxX: Number(c.bounds.maxX.toFixed(2)),
        maxY: Number(c.bounds.maxY.toFixed(2)),
      },
      contour: c.pts.map((p) => ({ x: Number((p.x - c.bounds.minX).toFixed(2)), y: Number((p.y - c.bounds.minY).toFixed(2)) })),
      holes: localHoles,
      grooves: localGrooves,
      pockets: localPockets,
      source: 'dxf',
      count: 1,
    };

    const routed = getPartRoute(draftPart);
    const evalRouting = evaluatePartRouting(draftPart);
    draftPart.hasCNC = evalRouting.hasCNC;
    draftPart.isCnc = evalRouting.hasCNC;
    draftPart.cncReasons = evalRouting.cncReasons;
    draftPart.route = routed.route;
    draftPart.productionRoute = evalRouting.route;
    draftPart.canonicalStationCodes = evalRouting.canonicalStationCodes;
    draftPart.nextStation = getNextStation(evalRouting.route);

    parts.push(draftPart);
  });

  const detectedAssemblies = extractSmartDxfAssembliesAndLinkParts({ texts, parts, entities });
  const rawDrawing = buildDrawingViewportData(entities, detectedAssemblies);

  return {
    unit: resolvedUnit,
    parts,
    skippedFrames,
    filteredArchCount,
    detectedUnits: [...new Set([...detectedUnits, ...detectedAssemblies.map((a) => a.title)])],
    detectedAssemblies,
    rawDrawing,
    isShopDrawing: detectedAssemblies.some((a) => !a.isPartGroup),
    layersUsed: [...new Set(entities.map((e) => e.layer))],
    entityCount: entities.length,
  };
}

function getEntityAnchor(e) {
  if (e.type === 'line') return { x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2 };
  if (e.type === 'circle' || e.type === 'arc') return { x: e.cx, y: e.cy };
  if (e.type === 'text') return { x: e.x, y: e.y };
  if (e.type === 'poly' && e.vertices?.length) return e.vertices[0];
  return null;
}

function expandBoundsForEntity(b, e) {
  const push = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    b.minX = Math.min(b.minX, x);
    b.maxX = Math.max(b.maxX, x);
    b.minY = Math.min(b.minY, y);
    b.maxY = Math.max(b.maxY, y);
  };
  if (e.type === 'line') { push(e.x1, e.y1); push(e.x2, e.y2); }
  else if (e.type === 'circle' || e.type === 'arc') { push(e.cx - e.r, e.cy - e.r); push(e.cx + e.r, e.cy + e.r); }
  else if (e.type === 'text') { push(e.x, e.y); }
  else if (e.type === 'poly') { e.vertices?.forEach((v) => push(v.x, v.y)); }
}

/**
 * گروه‌بندی موجودیت‌های نقشه به نواحی طراحی مجزا (برای جلوگیری از خالی شدن صفحه وقتی نقشه دو ناحیه دوردست دارد)
 */
function buildDrawingViewportData(entities, assemblies = []) {
  const islands = [];
  const gapThreshold = 15000;

  entities.forEach((e) => {
    const a = getEntityAnchor(e);
    if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.y)) return;
    // نادیده گرفتن خطوط بسیار عظیم‌تر از نقشه کارگاهی (> 50 متر) برای قاب‌بندی تمیز
    if (e.type === 'line' && Math.hypot(e.x2 - e.x1, e.y2 - e.y1) > 50000) return;

    let target = islands.find((isl) =>
      a.x >= isl.bounds.minX - gapThreshold &&
      a.x <= isl.bounds.maxX + gapThreshold &&
      a.y >= isl.bounds.minY - gapThreshold &&
      a.y <= isl.bounds.maxY + gapThreshold
    );
    if (!target) {
      target = {
        id: `island_${islands.length + 1}`,
        label: `شیت ${islands.length + 1}`,
        bounds: { minX: a.x, minY: a.y, maxX: a.x, maxY: a.y },
        entities: [],
        entityCount: 0,
      };
      islands.push(target);
    }
    target.entities.push(e);
    target.entityCount++;
    expandBoundsForEntity(target.bounds, e);
  });

  // ادغام نواحی همپوشان و نام‌گذاری از روی عنوان‌های کشف‌شده
  islands.sort((a, b) => b.entityCount - a.entityCount);
  islands.forEach((isl, idx) => {
    const titleEnt = isl.entities.find((e) => e.type === 'text' && /CABINET|DRAWER UNIT|SINK UNIT|DET\.PLAN/i.test(e.text));
    const width = Math.max(100, isl.bounds.maxX - isl.bounds.minX);
    const height = Math.max(100, isl.bounds.maxY - isl.bounds.minY);
    isl.bounds.width = width;
    isl.bounds.height = height;
    isl.label = idx === 0 && assemblies.length
      ? `نقشه اصلی (${isl.entityCount} المان)`
      : titleEnt
        ? `${titleEnt.text.slice(0, 26)} (${isl.entityCount})`
        : `ناحیه ${idx + 1} (${isl.entityCount})`;
  });

  return { entities, islands };
}

function scaleEntity(e, s) {
  if (s === 1) return e;
  const n = (v) => (v === undefined ? undefined : v * s);
  const out = { ...e };
  if (e.type === 'line') { out.x1 = n(e.x1); out.y1 = n(e.y1); out.x2 = n(e.x2); out.y2 = n(e.y2); }
  if (e.type === 'circle' || e.type === 'arc') { out.cx = n(e.cx); out.cy = n(e.cy); out.r = n(e.r); }
  if (e.type === 'poly') { out.vertices = e.vertices.map((v) => ({ x: n(v.x), y: n(v.y) })); }
  if (e.type === 'text') { out.x = n(e.x); out.y = n(e.y); }
  return out;
}

export function parseDxfFile(text, options = {}) {
  const pairs = parseDxfPairs(text);
  if (!pairs.length) throw new Error('فایل DXF قابل خواندن نیست — جفت‌کدی معتبر پیدا نشد');
  return extractPartsFromDxf(pairs, options);
}
