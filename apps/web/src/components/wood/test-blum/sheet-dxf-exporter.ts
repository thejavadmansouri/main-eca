/**
 * خروجی DXF لایه‌بندی‌شده کل ورق چیدمان‌شده برای دستگاه‌های CNC (ArtCAM / Aspire / NCStudio / AutoCAD)
 * شامل: کادر ورق، لایه قطعات، لایه قطعات کوچک (نیازمند نگه‌دارنده/Tab)، خطوط برش،
 * نواحی ممنوعه، پاکت‌تراشی خرده‌پرت‌ها (DUSTOUT)، متن لیبل قطعات و آرشیو ZIP تک‌ورقی
 */

import type { MultiMaterialNestingResult, SheetResult } from './nesting-engine';
import type { FreeformNestingResult, FreeformSheetResult, Point2D } from './freeform-nesting';

import type { SheetOperation } from './sheet-operations';

type Cad = typeof import('makerjs');

export interface SheetDxfExportOptions {
  origin?: 'bottom_left' | 'top_left';
  partsLayer?: string;
  smallPartsLayer?: string;
  smallWidthThresholdMm?: number;
  smallHeightThresholdMm?: number;
  smallAreaThresholdCm2?: number;
  includeSheetBorder?: boolean;
  includeCutLines?: boolean;
  includeExclusionZones?: boolean;
  includeDustOutPockets?: boolean;
  dustOutMaxWidthMm?: number;
  dustOutMaxAreaCm2?: number;
  toolDiameterMm?: number;
  includeLabels?: boolean;
  sheetGapMm?: number;
}

export interface GeneratedDxfFile {
  filename: string;
  content: string;
  sheetNumber: number | string;
  materialName: string;
}

const DEFAULT_DXF_OPTS: Required<SheetDxfExportOptions> = {
  origin: 'bottom_left',
  partsLayer: 'PARTS',
  smallPartsLayer: 'SMALL_PARTS',
  smallWidthThresholdMm: 120,
  smallHeightThresholdMm: 120,
  smallAreaThresholdCm2: 150,
  includeSheetBorder: true,
  includeCutLines: true,
  includeExclusionZones: true,
  includeDustOutPockets: true,
  dustOutMaxWidthMm: 80,
  dustOutMaxAreaCm2: 800,
  toolDiameterMm: 6,
  includeLabels: true,
  sheetGapMm: 150,
};

function mapY(y: number, sheetH: number, origin: 'bottom_left' | 'top_left'): number {
  return origin === 'bottom_left' ? sheetH - y : -y;
}

function addRectToBucket(
  cad: Cad,
  bucket: Record<string, unknown>,
  prefix: string,
  layer: string,
  x: number,
  y: number,
  w: number,
  h: number,
  sheetH: number,
  origin: 'bottom_left' | 'top_left',
  counter: { val: number },
) {
  const yTop = mapY(y, sheetH, origin);
  const yBottom = mapY(y + h, sheetH, origin);
  const corners: Array<[number, number]> = [
    [x, yBottom],
    [x + w, yBottom],
    [x + w, yTop],
    [x, yTop],
  ];
  for (let i = 0; i < 4; i++) {
    const line = new cad.paths.Line(corners[i], corners[(i + 1) % 4]);
    Object.assign(line, { layer });
    bucket[`${prefix}-${counter.val++}`] = line;
  }
}

function addPolygonToBucket(
  cad: Cad,
  bucket: Record<string, unknown>,
  prefix: string,
  layer: string,
  pts: Point2D[],
  offsetX: number,
  sheetH: number,
  origin: 'bottom_left' | 'top_left',
  counter: { val: number },
) {
  if (pts.length < 3) return;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const line = new cad.paths.Line(
      [offsetX + a.x, mapY(a.y, sheetH, origin)],
      [offsetX + b.x, mapY(b.y, sheetH, origin)],
    );
    Object.assign(line, { layer });
    bucket[`${prefix}-${counter.val++}`] = line;
  }
}

interface DxfTextEntity {
  layer: string;
  x: number;
  y: number;
  height: number;
  text: string;
}

function sanitizeDxfText(raw: string): string {
  return String(raw || '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 64);
}

function injectDxfLabelsAndHeader(dxfContent: string, labels: DxfTextEntity[], headerComments: string[]): string {
  const headerBlock = headerComments.map((c) => `999\n${c}`).join('\n') + '\n';
  let output = headerBlock + dxfContent;

  if (labels.length === 0) return output;

  const textBlock =
    labels
      .map((lbl) =>
        [
          '0',
          'TEXT',
          '8',
          lbl.layer,
          '10',
          lbl.x.toFixed(2),
          '20',
          lbl.y.toFixed(2),
          '40',
          lbl.height.toFixed(2),
          '1',
          sanitizeDxfText(lbl.text),
        ].join('\n'),
      )
      .join('\n') + '\n';

  // درج متن‌ها در انتهای بخش ENTITIES (آخرین ENDSEC پیش از EOF)
  const entitiesIdx = output.lastIndexOf('0\nENDSEC');
  const crlfEntitiesIdx = output.lastIndexOf('0\r\nENDSEC');
  const insertPos = Math.max(entitiesIdx, crlfEntitiesIdx);

  if (insertPos !== -1) {
    return output.slice(0, insertPos) + textBlock + output.slice(insertPos);
  }
  return output;
}

function appendSheetToModels(
  cad: Cad,
  sheet: SheetResult,
  materialName: string,
  offsetX: number,
  opts: Required<SheetDxfExportOptions>,
  layerBuckets: Map<string, Record<string, unknown>>,
  labels: DxfTextEntity[],
  counter: { val: number },
) {
  const ensureBucket = (layer: string) => {
    if (!layerBuckets.has(layer)) layerBuckets.set(layer, {});
    return layerBuckets.get(layer)!;
  };

  // ۱. کادر ورق خام و حاشیه قابل استفاده
  if (opts.includeSheetBorder) {
    addRectToBucket(
      cad,
      ensureBucket('SHEET_BORDER'),
      'sheet',
      'SHEET_BORDER',
      offsetX,
      0,
      sheet.width,
      sheet.height,
      sheet.height,
      opts.origin,
      counter,
    );
    if (sheet.trim > 0) {
      addRectToBucket(
        cad,
        ensureBucket('TRIM_USABLE'),
        'trim',
        'TRIM_USABLE',
        offsetX + sheet.trim,
        sheet.trim,
        sheet.usableWidth,
        sheet.usableHeight,
        sheet.height,
        opts.origin,
        counter,
      );
    }
  }

  // ۲. نواحی ممنوعه
  if (opts.includeExclusionZones && sheet.exclusionZones?.length) {
    const exBucket = ensureBucket('EXCLUSION_ZONES');
    for (const z of sheet.exclusionZones) {
      addRectToBucket(
        cad,
        exBucket,
        'ex',
        'EXCLUSION_ZONES',
        offsetX + z.x,
        z.y,
        z.width,
        z.height,
        sheet.height,
        opts.origin,
        counter,
      );
    }
  }

  // ۳. خطوط برش گیوتینی اره
  if (opts.includeCutLines && sheet.cuttingSequence?.length) {
    const cutBucket = ensureBucket('CUT_LINES');
    for (const step of sheet.cuttingSequence) {
      const line = new cad.paths.Line(
        [offsetX + step.x1, mapY(step.y1, sheet.height, opts.origin)],
        [offsetX + step.x2, mapY(step.y2, sheet.height, opts.origin)],
      );
      Object.assign(line, { layer: 'CUT_LINES' });
      cutBucket[`cut-${counter.val++}`] = line;
    }
  }

  // ۴. قطعات قرارگرفته روی ورق (تفکیک قطعات استاندارد و قطعات کوچک روی لایه جداگانه)
  for (const part of sheet.parts) {
    const areaCm2 = (part.width * part.height) / 100;
    const isSmall =
      part.width < opts.smallWidthThresholdMm ||
      part.height < opts.smallHeightThresholdMm ||
      areaCm2 < opts.smallAreaThresholdCm2;

    const layer = isSmall ? opts.smallPartsLayer : opts.partsLayer;
    addRectToBucket(
      cad,
      ensureBucket(layer),
      'part',
      layer,
      offsetX + part.x,
      part.y,
      part.width,
      part.height,
      sheet.height,
      opts.origin,
      counter,
    );

    if (opts.includeLabels) {
      const textH = Math.max(8, Math.min(24, Math.min(part.width, part.height) / 6));
      labels.push({
        layer: 'PART_LABELS',
        x: offsetX + part.x + 8,
        y: mapY(part.y + part.height / 2, sheet.height, opts.origin),
        height: textH,
        text: `${part.name} (${part.width}x${part.height})`,
      });
    }
  }

  // ۵. پاکت‌تراشی پرت‌های ریز (DUSTOUT) با در نظر گرفتن نصف قطر ابزار برای جلوگیری از برخورد با قطعات
  if (opts.includeDustOutPockets && sheet.offcuts?.length) {
    const dustBucket = ensureBucket('DUSTOUT');
    const inset = Math.max(0, opts.toolDiameterMm / 2);

    for (const off of sheet.offcuts) {
      const minSide = Math.min(off.width, off.height);
      const areaCm2 = (off.width * off.height) / 100;
      const isSmallWaste = minSide <= opts.dustOutMaxWidthMm || areaCm2 <= opts.dustOutMaxAreaCm2;
      if (!isSmallWaste) continue;

      const pw = off.width - inset * 2;
      const ph = off.height - inset * 2;
      if (pw <= 4 || ph <= 4) continue;

      addRectToBucket(
        cad,
        dustBucket,
        'dust',
        'DUSTOUT',
        offsetX + off.x + inset,
        off.y + inset,
        pw,
        ph,
        sheet.height,
        opts.origin,
        counter,
      );
    }
  }

  if (opts.includeLabels) {
    labels.push({
      layer: 'PART_LABELS',
      x: offsetX,
      y: mapY(-35, sheet.height, opts.origin),
      height: 22,
      text: `Sheet ${sheet.sheetNumber} | ${materialName} | ${sheet.width}x${sheet.height}mm`,
    });
  }
}

/**
 * تولید DXF برای یک ورق خاص از چیدمان ۲بعدی
 */
export async function buildSingleSheetDxf(
  sheet: SheetResult,
  materialName: string,
  options: SheetDxfExportOptions = {},
): Promise<GeneratedDxfFile> {
  const { default: cad } = await import('makerjs');
  const opts = { ...DEFAULT_DXF_OPTS, ...options };
  const layerBuckets = new Map<string, Record<string, unknown>>();
  const labels: DxfTextEntity[] = [];
  const counter = { val: 1 };

  appendSheetToModels(cad, sheet, materialName, 0, opts, layerBuckets, labels, counter);

  const models: Record<string, unknown> = {};
  layerBuckets.forEach((paths, layer) => {
    if (Object.keys(paths).length > 0) {
      models[layer] = { layer, paths };
    }
  });

  const rawDxf = cad.exporter.toDXF(
    { units: cad.unitType.Millimeter, models: models as never },
    { units: cad.unitType.Millimeter },
  );

  const content = injectDxfLabelsAndHeader(rawDxf, labels, [
    `KARDO CNC SHEET NESTING | Sheet ${sheet.sheetNumber} | ${materialName}`,
    `Dimensions: ${sheet.width}x${sheet.height}mm | Efficiency: ${sheet.efficiency}% | Kerf: ${sheet.kerf}mm`,
  ]);

  const safeSheet = String(sheet.sheetNumber).replace(/[^\w\u0600-\u06FF-]+/g, '-');
  return {
    filename: `kardo-sheet-${safeSheet}-${sheet.width}x${sheet.height}.dxf`,
    content,
    sheetNumber: sheet.sheetNumber,
    materialName,
  };
}

/**
 * تولید یک فایل DXF ترکیبی شامل تمام ورق‌های کل پروژه کنار هم
 */
export async function buildAllSheetsCombinedDxf(
  result: MultiMaterialNestingResult,
  options: SheetDxfExportOptions = {},
): Promise<{ filename: string; content: string }> {
  const { default: cad } = await import('makerjs');
  const opts = { ...DEFAULT_DXF_OPTS, ...options };
  const layerBuckets = new Map<string, Record<string, unknown>>();
  const labels: DxfTextEntity[] = [];
  const counter = { val: 1 };

  let cursorX = 0;
  for (const group of result.groups) {
    for (const sheet of group.sheets) {
      appendSheetToModels(cad, sheet, group.materialName, cursorX, opts, layerBuckets, labels, counter);
      cursorX += sheet.width + opts.sheetGapMm;
    }
  }

  const models: Record<string, unknown> = {};
  layerBuckets.forEach((paths, layer) => {
    if (Object.keys(paths).length > 0) {
      models[layer] = { layer, paths };
    }
  });

  const rawDxf = cad.exporter.toDXF(
    { units: cad.unitType.Millimeter, models: models as never },
    { units: cad.unitType.Millimeter },
  );

  const content = injectDxfLabelsAndHeader(rawDxf, labels, [
    `KARDO MULTI-SHEET CNC NESTING | Total Sheets: ${result.grandTotalSheets} | Efficiency: ${result.overallEfficiency}%`,
  ]);

  return {
    filename: `kardo-all-sheets-${result.grandTotalSheets}pcs.dxf`,
    content,
  };
}

/**
 * تولید فایل DXF مجزا برای هر ورق جهت بسته‌بندی در آرشیو ZIP
 */
export async function buildPerSheetDxfFiles(
  result: MultiMaterialNestingResult,
  options: SheetDxfExportOptions = {},
): Promise<GeneratedDxfFile[]> {
  const files: GeneratedDxfFile[] = [];
  let idx = 1;
  for (const group of result.groups) {
    for (const sheet of group.sheets) {
      const file = await buildSingleSheetDxf(sheet, group.materialName, options);
      file.filename = `sheet-${String(idx).padStart(2, '0')}-${file.filename}`;
      files.push(file);
      idx++;
    }
  }
  return files;
}

/**
 * تولید DXF برای ورق‌های نستینگ آزاد اشکال CNC (دایره، چندضلعی، L-شکل، منحنی)
 */
export async function buildFreeformSheetDxf(
  sheet: FreeformSheetResult,
  options: SheetDxfExportOptions = {},
  review?: readonly SheetOperation[],
): Promise<GeneratedDxfFile> {
  const { default: cad } = await import('makerjs');
  // A closed sheet frame can swallow every part on a hierarchical DXF import.
  const opts = { ...DEFAULT_DXF_OPTS, ...options, ...(review ? {
    includeSheetBorder: false, includeLabels: false, includeExclusionZones: true, origin: 'bottom_left' as const,
  } : {}) };
  const layerBuckets = new Map<string, Record<string, unknown>>();
  const labels: DxfTextEntity[] = [];
  const counter = { val: 1 };

  const ensureBucket = (layer: string) => {
    if (!layerBuckets.has(layer)) layerBuckets.set(layer, {});
    return layerBuckets.get(layer)!;
  };

  if (opts.includeSheetBorder) {
    addRectToBucket(
      cad,
      ensureBucket('SHEET_BORDER'),
      'sheet',
      'SHEET_BORDER',
      0,
      0,
      sheet.widthMm,
      sheet.heightMm,
      sheet.heightMm,
      opts.origin,
      counter,
    );
  }

  if (opts.includeExclusionZones && sheet.exclusionZones.length) {
    const exBucket = ensureBucket('EXCLUSION_ZONES');
    for (const z of sheet.exclusionZones) {
      if (z.vertices && z.vertices.length >= 3) {
        addPolygonToBucket(cad, exBucket, 'ex', 'EXCLUSION_ZONES', z.vertices, 0, sheet.heightMm, opts.origin, counter);
      } else {
        addRectToBucket(cad, exBucket, 'ex', 'EXCLUSION_ZONES', z.x, z.y, z.width, z.height, sheet.heightMm, opts.origin, counter);
      }
    }
  }

  for (const operation of review ?? []) {
    if (operation.drill) {
      const { center, diameter, face } = operation.drill;
      const layer = 'OP_REVIEW_DRILL_' + (operation.through ? 'THROUGH_' : '') + face + '_' + String(operation.depth).replace('.', '_') + 'MM';
      const circle = new cad.paths.Circle([center.x, mapY(center.y, sheet.heightMm, opts.origin)], diameter / 2);
      Object.assign(circle, { layer });
      ensureBucket(layer)[`drill-${counter.val++}`] = circle;
      continue;
    }
    const kind = operation.external ? 'OUTLINE' : operation.through ? 'THROUGH' : 'POCKET';
    const layer = `OP_REVIEW_${kind}_${String(operation.depth).replace('.', '_')}MM`;
    addPolygonToBucket(cad, ensureBucket(layer), 'review', layer, operation.vertices,
      0, sheet.heightMm, opts.origin, counter);
  }

  for (const part of sheet.parts) {
    const areaCm2 = part.areaMm2 / 100;
    const isSmall =
      part.bboxWidth < opts.smallWidthThresholdMm ||
      part.bboxHeight < opts.smallHeightThresholdMm ||
      areaCm2 < opts.smallAreaThresholdCm2;
    const layer = isSmall ? opts.smallPartsLayer : opts.partsLayer;
    const bucket = ensureBucket(layer);

    if (part.kind === 'circle' && part.diameterMm) {
      const r = part.diameterMm / 2;
      const circle = new cad.paths.Circle(
        [part.x + r, mapY(part.y + r, sheet.heightMm, opts.origin)],
        r,
      );
      Object.assign(circle, { layer });
      bucket[`circle-${counter.val++}`] = circle;
    } else {
      addPolygonToBucket(cad, bucket, 'poly', layer, part.vertices, 0, sheet.heightMm, opts.origin, counter);
    }

    if (opts.includeLabels) {
      labels.push({
        layer: 'PART_LABELS',
        x: part.x + part.bboxWidth * 0.25,
        y: mapY(part.y + part.bboxHeight * 0.5, sheet.heightMm, opts.origin),
        height: Math.max(8, Math.min(20, Math.min(part.bboxWidth, part.bboxHeight) / 7)),
        text: part.name,
      });
    }
  }

  const models: Record<string, unknown> = {};
  layerBuckets.forEach((paths, layer) => {
    if (Object.keys(paths).length > 0) models[layer] = { layer, paths };
  });

  const rawDxf = cad.exporter.toDXF(
    { units: cad.unitType.Millimeter, models: models as never },
    { units: cad.unitType.Millimeter, ...(review ? {
      usePOLYLINE: true, pointMatchingDistance: 0.00001, accuracy: 0.00001,
    } : {}) },
  );

  if (review) {
    // Fail closed if the DXF writer split or joined a contour or left any loose segments.
    const contours = rawDxf.replace(/\r/g,'').split('\n0\n');
    const polylines = contours.filter(c => c.startsWith('POLYLINE\n'));
    const drillCount = review.filter(op => op.drill).length;
    const expectedCircles = sheet.parts.filter(p => p.kind === 'circle' && p.diameterMm).length + drillCount;
    const expectedLoops = sheet.parts.filter(p => !(p.kind === 'circle' && p.diameterMm)).length
      + review.length - drillCount + (opts.includeExclusionZones ? sheet.exclusionZones.length : 0)
      + Number(opts.includeSheetBorder);
    if (contours.filter(c => c.startsWith('CIRCLE\n')).length !== expectedCircles ||
        polylines.length !== expectedLoops || polylines.some(c => !/\n70\n1(?:\n|$)/.test(c)) ||
        contours.some(c => c.startsWith('LINE\n'))) {
      throw new Error('Open or ambiguous review contour');
    }
  }

  const content = injectDxfLabelsAndHeader(rawDxf, labels, [
    ...(review ? ['REVIEW ONLY - NOT MACHINE CODE', `SHEET MM ${sheet.widthMm} x ${sheet.heightMm}`] : []),
    ...(review?.some(op => op.drill?.face === 'BACK') ? ['BACK BORES SHOWN FROM FRONT - NO FLIP APPLIED'] : []),
    `KARDO FREEFORM CNC NESTING | Sheet ${sheet.sheetNumber} | Efficiency: ${sheet.efficiency}%`,
  ]);

  return {
    filename: `${review ? "artcam-review-" : ""}kardo-freeform-sheet-${sheet.sheetNumber}.dxf`,
    content,
    sheetNumber: sheet.sheetNumber,
    materialName: 'نستینگ CNC',
  };
}

export async function buildFreeformZipFiles(
  result: FreeformNestingResult,
  options: SheetDxfExportOptions = {},
): Promise<GeneratedDxfFile[]> {
  return Promise.all(result.sheets.map((s) => buildFreeformSheetDxf(s, options)));
}

// ───────────────────────── ساخت آرشیو ZIP بدون وابستگی خارجی ─────────────────────────

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * بسته‌بندی فایل‌های متنی (DXF) در یک آرشیو ZIP استاندارد بدون نیاز به پکیج اضافه
 */
export function buildZipArchive(files: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    // Local File Header (30 bytes + filename)
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // Store (no compression)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    localChunks.push(local, dataBytes);

    // Central Directory Header (46 bytes + filename)
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    centralChunks.push(central);
    offset += local.length + dataBytes.length;
  }

  const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const chunk of localChunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  for (const chunk of centralChunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  out.set(eocd, pos);
  return out;
}

export function triggerTextDownload(filename: string, content: string, mime = 'application/dxf'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerBinaryDownload(filename: string, bytes: Uint8Array, mime = 'application/zip'): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
