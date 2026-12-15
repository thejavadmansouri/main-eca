import { GuillotineSheet, optimizeCutList, PART_PALETTE } from './nestingEngine.js';
import { MATERIALS_CATALOG } from './materialsConfig.js';
import { applyEdgeDeduction } from './applyEdgeDeduction.js';
import {
  listWorkshopOffcuts,
  createWorkshopOffcut,
  claimWorkshopOffcut,
  consumeWorkshopOffcut,
  loadSettings,
  loadToken,
  makeUuid,
} from '../io/kardoApi.js';

export const OFFCUT_STORAGE_KEY = 'cabinet_studio_offcuts';

let embeddedOffcutMemory = [];

function isEmbeddedWizardMode() {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.location?.search === 'string' &&
      new URLSearchParams(window.location.search).get('embed') === 'kardo-wizard'
    );
  } catch {
    return false;
  }
}

function readOffcutCache() {
  if (isEmbeddedWizardMode()) {
    return embeddedOffcutMemory;
  }
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    return JSON.parse(window.localStorage.getItem(OFFCUT_STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function writeOffcutCache(list) {
  const safeList = Array.isArray(list) ? list : [];
  if (isEmbeddedWizardMode()) {
    embeddedOffcutMemory = safeList;
    return;
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(OFFCUT_STORAGE_KEY, JSON.stringify(safeList));
  }
}

export function normalizeOffcutGrain(value) {
  const v = String(value ?? '').trim().toUpperCase();
  if (!v || v === 'NONE' || v === 'بدون رگه' || v === '-') return 'NONE';
  if (v === 'LENGTHWISE' || v === 'VERTICAL' || v === 'UP_DOWN' || v === 'طولی') return 'LENGTHWISE';
  if (v === 'WIDTHWISE' || v === 'HORIZONTAL' || v === 'LEFT_RIGHT' || v === 'عرضی') return 'WIDTHWISE';
  return 'NONE';
}

export function hasDirectionalGrain(value) {
  const norm = normalizeOffcutGrain(value);
  return norm === 'LENGTHWISE' || norm === 'WIDTHWISE';
}

function normalizeCatalogMap(catalog = MATERIALS_CATALOG) {
  if (!catalog) return MATERIALS_CATALOG;
  if (Array.isArray(catalog)) {
    const map = { ...MATERIALS_CATALOG };
    catalog.forEach((m) => {
      if (m?.id) map[m.id] = { ...(map[m.id] || {}), ...m };
    });
    return map;
  }
  return catalog;
}

export function resolveMaterialIdFromType(materialType, catalog = MATERIALS_CATALOG) {
  const catalogMap = normalizeCatalogMap(catalog);
  const raw = String(materialType || '').trim();
  if (!raw) return null;
  if (catalogMap[raw]) return raw;
  const lower = raw.toLowerCase();
  if (lower.startsWith('kai-mat-')) {
    const id = lower.slice('kai-mat-'.length);
    if (catalogMap[id]) return id;
  }
  const byLabel = Object.values(catalogMap).find(
    (m) => m && (String(m.id).toLowerCase() === lower || String(m.label || '').trim().toLowerCase() === lower)
  );
  return byLabel ? byLabel.id : null;
}

export function doesOffcutMatchPart(offcut, part, opts = {}) {
  if (!offcut || !part) return false;
  const catalog = opts.catalog || MATERIALS_CATALOG;
  const offMat = offcut.materialId || resolveMaterialIdFromType(offcut.materialType, catalog);
  const partMat = part.materialId || resolveMaterialIdFromType(part.material || part.materialType, catalog);
  if (!offMat || !partMat || offMat !== partMat) {
    return false;
  }

  const offThick = Number(offcut.thicknessMm ?? offcut.thickness);
  const partThick = Number(part.thicknessMm ?? part.thickness);
  if (offThick > 0 && partThick > 0 && Math.abs(offThick - partThick) > 0.5) {
    return false;
  }

  const offW = Number(offcut.width ?? offcut.lengthMm ?? 0);
  const offH = Number(offcut.height ?? offcut.widthMm ?? 0);
  const partW = Number(part.width ?? part.widthMm ?? 0);
  const partH = Number(part.height ?? part.length ?? part.lengthMm ?? 0);
  if (!(offW > 0) || !(offH > 0) || !(partW > 0) || !(partH > 0)) return false;

  const partGrain = normalizeOffcutGrain(part.grainDirection);
  const offGrain = normalizeOffcutGrain(offcut.grainDirection);
  const allowRot = part.allowRotation !== false && !hasDirectionalGrain(partGrain);

  const fitsNormal = partW <= offW && partH <= offH;
  const fitsRotated = allowRot && partH <= offW && partW <= offH;
  if (!fitsNormal && !fitsRotated) return false;

  if (offGrain !== 'NONE' && partGrain !== 'NONE' && !allowRot) {
    if (offGrain !== partGrain) {
      return false;
    }
  }
  return true;
}

export function mapKardoOffcutToLocal(row, catalog = MATERIALS_CATALOG) {
  const catalogMap = normalizeCatalogMap(catalog);
  const matId = row.materialId || resolveMaterialIdFromType(row.materialType, catalogMap) || row.materialType || 'white_16';
  const lengthMm = Math.round(Number(row.lengthMm ?? row.width ?? 0));
  const widthMm = Math.round(Number(row.widthMm ?? row.height ?? 0));
  const thicknessMm = Math.round(Number(row.thicknessMm ?? catalogMap[matId]?.thickness ?? 16));
  return {
    id: row.id || `kardo-offcut-${row.barcode}`,
    kardoId: row.id || null,
    barcode: row.barcode || null,
    code: row.barcode || row.code || null,
    width: lengthMm,
    height: widthMm,
    thicknessMm,
    materialId: matId,
    materialType: row.materialType || catalogMap[matId]?.label || matId,
    grainDirection: normalizeOffcutGrain(row.grainDirection),
    shelfLocation: row.shelfLocation || 'انبار پرتی کاردو',
    status: row.status || 'AVAILABLE',
    sourceOrderId: row.sourceOrderId || null,
    sourceLabel: row.sourceOrder?.code
      ? `کارگاه ${row.sourceOrder.code}${row.shelfLocation ? ` · ${row.shelfLocation}` : ''}`
      : row.shelfLocation || 'انبار پرتی کاردو',
    createdAt: row.createdAt ? new Date(row.createdAt).toLocaleDateString('fa-IR') : new Date().toLocaleDateString('fa-IR'),
  };
}

/**
 * ادغام و هیدراته کردن پرتی‌های ارسالی از Step 1 یا سرور در کش ایزوله (بدون بازنویسی localStorage در حالت embedded)
 */
export function hydrateEmbeddedOffcuts(offcutList = [], catalog = MATERIALS_CATALOG) {
  const catalogMap = normalizeCatalogMap(catalog);
  const mappedServer = (Array.isArray(offcutList) ? offcutList : [])
    .filter((o) => o && (!o.status || o.status === 'AVAILABLE' || o.status === 'RESERVED'))
    .map((o) => mapKardoOffcutToLocal(o, catalogMap));

  const existing = readOffcutCache();
  const erpItems = existing.filter((item) => String(item?.id || '').startsWith('erp-'));
  const localOnly = existing.filter(
    (item) => item && !item.kardoId && !String(item.id || '').startsWith('erp-')
  );
  const seenBarcodes = new Set(mappedServer.map((m) => m.barcode).filter(Boolean));
  const seenIds = new Set(mappedServer.map((m) => m.id).filter(Boolean));
  const keptLocal = localOnly.filter(
    (l) => (!l.barcode || !seenBarcodes.has(l.barcode)) && (!l.id || !seenIds.has(l.id))
  );
  const merged = [...mappedServer, ...keptLocal, ...erpItems];
  writeOffcutCache(merged);
  return merged;
}

export const mergeInventoryOffcuts = hydrateEmbeddedOffcuts;

export async function fetchKardoOffcuts(params = {}, opts = {}) {
  const settings = loadSettings();
  const baseUrl = opts.baseUrl || settings.baseUrl;
  const token = opts.token !== undefined ? opts.token : loadToken();
  const catalog = opts.catalog || MATERIALS_CATALOG;

  if (!token) {
    return { source: 'local', offcuts: getInventoryOffcuts(), synced: false };
  }

  try {
    const rows = await listWorkshopOffcuts(
      { status: 'AVAILABLE', ...params },
      baseUrl,
      token,
    );
    const mapped = (Array.isArray(rows) ? rows : [])
      .filter((r) => !r.status || r.status === 'AVAILABLE' || r.status === 'RESERVED')
      .map((r) => mapKardoOffcutToLocal(r, catalog));

    if (isEmbeddedWizardMode() || (typeof window !== 'undefined' && window.localStorage)) {
      const allLocal = getInventoryOffcuts();
      const localOnly = allLocal.filter(
        (item) => !item.kardoId && !String(item.id || '').startsWith('erp-')
      );
      const erpItems = allLocal.filter((item) => String(item.id || '').startsWith('erp-'));
      const seenBarcodes = new Set(mapped.map((m) => m.barcode).filter(Boolean));
      const keptLocal = localOnly.filter((l) => !l.barcode || !seenBarcodes.has(l.barcode));
      const merged = [...mapped, ...keptLocal, ...erpItems];
      writeOffcutCache(merged);
      return { source: 'kardo', offcuts: merged, serverCount: mapped.length, synced: true };
    }
    return { source: 'kardo', offcuts: mapped, serverCount: mapped.length, synced: true };
  } catch (err) {
    return {
      source: 'local',
      offcuts: getInventoryOffcuts(),
      synced: false,
      error: err?.message || 'خطا در دریافت پرتی‌های کاردو',
    };
  }
}

export async function createKardoOffcut(offcut, opts = {}) {
  const settings = loadSettings();
  const baseUrl = opts.baseUrl || settings.baseUrl;
  const token = opts.token !== undefined ? opts.token : loadToken();
  const catalog = opts.catalog || MATERIALS_CATALOG;

  const lengthMm = Math.round(Number(offcut.lengthMm ?? offcut.width ?? 0));
  const widthMm = Math.round(Number(offcut.widthMm ?? offcut.height ?? 0));
  const matId = offcut.materialId || 'white_16';
  const materialType = offcut.materialType || catalog[matId]?.label || matId;
  const thicknessMm = Number(offcut.thicknessMm ?? catalog[matId]?.thickness ?? 16);
  const grainDirection = normalizeOffcutGrain(offcut.grainDirection);

  if (!token) {
    const localList = saveOffcutToInventory({ ...offcut, width: lengthMm, height: widthMm, thicknessMm, grainDirection }, matId);
    return { synced: false, item: localList[0], offcuts: localList };
  }

  try {
    const dto = {
      materialType,
      lengthMm,
      widthMm,
      thicknessMm,
      grainDirection,
      ...(offcut.colorCode ? { colorCode: offcut.colorCode } : {}),
      ...(offcut.shelfLocation ? { shelfLocation: offcut.shelfLocation } : {}),
      ...(offcut.sourceOrderId ? { sourceOrderId: offcut.sourceOrderId } : {}),
      ...(offcut.barcode ? { barcode: offcut.barcode } : {}),
      ...(offcut.notes ? { notes: offcut.notes } : {}),
    };
    const created = await createWorkshopOffcut(dto, baseUrl, token);
    const mapped = mapKardoOffcutToLocal({ ...created, materialId: matId }, catalog);
    if (isEmbeddedWizardMode() || (typeof window !== 'undefined' && window.localStorage)) {
      const list = [mapped, ...getInventoryOffcuts().filter((x) => x.id !== mapped.id)];
      writeOffcutCache(list);
      return { synced: true, item: mapped, offcuts: list };
    }
    return { synced: true, item: mapped, offcuts: [mapped] };
  } catch (err) {
    const localList = saveOffcutToInventory({ ...offcut, width: lengthMm, height: widthMm, thicknessMm, grainDirection }, matId);
    return { synced: false, item: localList[0], offcuts: localList, error: err?.message };
  }
}

export async function claimKardoOffcut(id, payload = {}, opts = {}) {
  const settings = loadSettings();
  const baseUrl = opts.baseUrl || settings.baseUrl;
  const token = opts.token !== undefined ? opts.token : loadToken();
  if (!token) {
    throw new Error('برای رزرو پرتی در کاردو باید وارد شوید.');
  }
  return claimWorkshopOffcut(
    id,
    {
      barcode: payload.barcode,
      consumedInOrderId: payload.consumedInOrderId,
      requestId: payload.requestId || makeUuid(),
      ...(payload.claimedBy ? { claimedBy: payload.claimedBy } : {}),
      ...(payload.notes ? { notes: payload.notes } : {}),
    },
    baseUrl,
    token,
  );
}

export async function consumeKardoOffcut(id, payload = {}, opts = {}) {
  const settings = loadSettings();
  const baseUrl = opts.baseUrl || settings.baseUrl;
  const token = opts.token !== undefined ? opts.token : loadToken();
  if (!token) {
    throw new Error('برای ثبت مصرف پرتی در کاردو باید وارد شوید.');
  }
  const res = await consumeWorkshopOffcut(
    id,
    {
      barcode: payload.barcode,
      consumedInOrderId: payload.consumedInOrderId,
      requestId: payload.requestId || makeUuid(),
      ...(payload.cuttingListItemId ? { cuttingListItemId: payload.cuttingListItemId } : {}),
      ...(payload.part ? { part: payload.part } : {}),
      ...(payload.materialType ? { materialType: payload.materialType } : {}),
      ...(payload.grainDirection ? { grainDirection: normalizeOffcutGrain(payload.grainDirection) } : {}),
      ...(payload.thicknessMm ? { thicknessMm: Number(payload.thicknessMm) } : {}),
      ...(payload.lengthMm ? { lengthMm: Number(payload.lengthMm) } : {}),
      ...(payload.widthMm ? { widthMm: Number(payload.widthMm) } : {}),
      ...(payload.consumedBy ? { consumedBy: payload.consumedBy } : {}),
      ...(payload.notes ? { notes: payload.notes } : {}),
    },
    baseUrl,
    token,
  );
  deleteOffcutFromInventory(id);
  return res;
}

const isUsableOffcutRect = (r, minShortSide = 200, minLongSide = 400) => {
  const shortSide = Math.min(r.width, r.height);
  const longSide = Math.max(r.width, r.height);
  return shortSide >= minShortSide && longSide >= minLongSide;
};

/**
 * تشخیص پرتی‌های ارزشمند و قابل استفاده کارگاهی (حداقل ۲۰۰×۴۰۰ میلی‌متر)
 */
export function filterUsableOffcuts(offcuts, minShortSide = 200, minLongSide = 400) {
  return (offcuts || []).filter((r) => isUsableOffcutRect(r, minShortSide, minLongSide));
}

/**
 * خواندن لیست پرتی‌های ذخیره‌شده از حافظه مرورگر (یا حافظه ایزوله در حالت embedded)
 */
export function getInventoryOffcuts() {
  return readOffcutCache();
}

/**
 * ذخیره پرتی در انبار کارگاه
 */
export function saveOffcutToInventory(offcut, materialId = 'white_16') {
  if (!isEmbeddedWizardMode() && (typeof window === 'undefined' || !window.localStorage)) return [];
  const list = getInventoryOffcuts();
  const newItem = {
    id: `offcut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    width: Math.round(offcut.width),
    height: Math.round(offcut.height),
    thicknessMm: Number(offcut.thicknessMm || MATERIALS_CATALOG[offcut.materialId || materialId]?.thickness || 16),
    grainDirection: normalizeOffcutGrain(offcut.grainDirection),
    materialId: offcut.materialId || materialId,
    barcode: offcut.barcode || offcut.code || null,
    sourceLabel: offcut.sourceLabel || null,
    createdAt: new Date().toLocaleDateString('fa-IR'),
  };
  const next = [newItem, ...list];
  writeOffcutCache(next);
  return next;
}

/**
 * حذف پرتی از انبار
 */
export function deleteOffcutFromInventory(id) {
  if (!isEmbeddedWizardMode() && (typeof window === 'undefined' || !window.localStorage)) return [];
  const list = getInventoryOffcuts().filter((item) => item.id !== id);
  writeOffcutCache(list);
  return list;
}

/**
 * استخراج تیکه‌های باقی‌مانده قابل‌استفاده (R1..Rk) از گروه‌های چیدمان
 */
export function collectUsableOffcutsFromGroups(groups = [], minShortSide = 200, minLongSide = 400) {
  const collected = [];
  (groups || []).forEach((g) => {
    (g.sheets || []).forEach((sheet) => {
      (sheet.offcuts || []).forEach((r) => {
        if (isUsableOffcutRect(r, minShortSide, minLongSide)) {
          collected.push({
            width: Math.round(r.width),
            height: Math.round(r.height),
            materialId: g.materialId,
            code: r.code || null,
            sourceLabel: `${sheet.isOffcut ? `تیکه ${sheet.sheetNumber}` : `ورق ${sheet.sheetNumber}`}${r.code ? ` (${r.code})` : ''}`,
          });
        }
      });
    });
  });
  return collected;
}

/**
 * تسویه خودکار انبار پرتی‌ها:
 *   ۱. کسر تیکه‌های مصرف‌شده از انبار
 *   ۲. ثبت تیکه‌های باقی‌مانده جدید (R1..Rk >= ۲۰۰×۴۰۰ mm) در انبار
 */
export function settleOffcutInventory({
  groups = [],
  removeConsumed = true,
  addNewOffcuts = true,
  minShortSide = 200,
  minLongSide = 400,
} = {}) {
  if (!isEmbeddedWizardMode() && (typeof window === 'undefined' || !window.localStorage)) {
    return { updatedOffcuts: [], removedCount: 0, addedCount: 0 };
  }

  let list = getInventoryOffcuts();
  let removedCount = 0;

  if (removeConsumed) {
    const consumedIds = new Set();
    (groups || []).forEach((g) => {
      (g.consumedOffcutIds || []).forEach((id) => consumedIds.add(id));
      (g.usedOffcutSheets || []).forEach((s) => {
        if (s?.offcutId) consumedIds.add(s.offcutId);
      });
    });
    if (consumedIds.size > 0) {
      const beforeLen = list.length;
      list = list.filter((item) => !consumedIds.has(item.id));
      removedCount = beforeLen - list.length;
    }
  }

  let addedCount = 0;
  if (addNewOffcuts) {
    const generated = collectUsableOffcutsFromGroups(groups, minShortSide, minLongSide);
    const today = new Date().toLocaleDateString('fa-IR');
    const newEntries = generated.map((item, idx) => ({
      id: `offcut-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      width: item.width,
      height: item.height,
      materialId: item.materialId || 'white_16',
      sourceLabel: item.sourceLabel || null,
      createdAt: today,
    }));
    addedCount = newEntries.length;
    list = [...newEntries, ...list];
  }

  writeOffcutCache(list);
  return { updatedOffcuts: list, removedCount, addedCount };
}

function packOffcutPoolCandidate(expandedParts, orderedOffcuts, kerf) {
  const remainingParts = [...expandedParts].sort((a, b) => b.width * b.height - a.width * a.height);
  const usedOffcutSheets = [];

  for (const offcut of orderedOffcuts) {
    if (remainingParts.length === 0) break;

    let bestSheet = null;
    let bestLeftover = null;

    for (const splitRule of ['maxArea', 'shorterAxis']) {
      const candidateSheet = new GuillotineSheet(offcut.width, offcut.height, kerf, 0);
      const stillUnplaced = [];
      for (const part of remainingParts) {
        if (!candidateSheet.placePart(part, splitRule)) {
          stillUnplaced.push(part);
        }
      }
      if (candidateSheet.placedParts.length > 0) {
        if (
          !bestSheet ||
          candidateSheet.getUsedArea() > bestSheet.getUsedArea() ||
          (candidateSheet.getUsedArea() === bestSheet.getUsedArea() && candidateSheet.placedParts.length > bestSheet.placedParts.length)
        ) {
          bestSheet = candidateSheet;
          bestLeftover = stillUnplaced;
        }
      }
    }

    if (bestSheet) {
      bestSheet.mergeFreeRects();
      const boardArea = offcut.width * offcut.height;
      const usedArea = bestSheet.getUsedArea();
      const allFreeArea = bestSheet.freeRects.reduce((sum, r) => sum + r.width * r.height, 0);
      const usableRects = bestSheet.freeRects.filter((r) => isUsableOffcutRect(r));
      const usableOffcutArea = usableRects.reduce((sum, r) => sum + r.width * r.height, 0);
      const smallScrapArea = Math.max(0, allFreeArea - usableOffcutArea);
      const sawArea = Math.max(0, boardArea - usedArea - allFreeArea);

      const displayOffcuts = bestSheet.freeRects
        .filter((r) => r.width >= 50 && r.height >= 50)
        .sort((a, b) => a.y - b.y || a.x - b.x);
      let rIdx = 0;
      const labeledOffcuts = displayOffcuts.map((r) =>
        isUsableOffcutRect(r) ? { ...r, code: `R${++rIdx}` } : r
      );

      const effPct = Number(((usedArea / boardArea) * 100).toFixed(1));
      usedOffcutSheets.push({
        isOffcut: true,
        offcutId: offcut.id,
        sheetNumber: `انبار-${usedOffcutSheets.length + 1}`,
        width: offcut.width,
        height: offcut.height,
        usableWidth: offcut.width,
        usableHeight: offcut.height,
        trim: 0,
        kerf,
        parts: bestSheet.placedParts,
        offcuts: labeledOffcuts,
        usedArea,
        usedAreaM2: (usedArea / 1_000_000).toFixed(2),
        efficiency: effPct,
        usableOffcutPercent: Number(((usableOffcutArea / boardArea) * 100).toFixed(1)),
        sawLossPercent: Number(((sawArea / boardArea) * 100).toFixed(2)),
        scrapPercent: Number(((smallScrapArea / boardArea) * 100).toFixed(1)),
        wastePercent: Number((100 - effPct).toFixed(1)),
      });

      remainingParts.length = 0;
      remainingParts.push(...bestLeftover);
    }
  }

  return { usedOffcutSheets, remainingParts };
}

/**
 * چیدمان با اولویت استفاده از پرتی‌های موجود در انبار (Reclaimed Offcuts First)
 *  - هر دو ترتیب «تیکه‌های کوچک‌ترِ کافی اول» و «بزرگ‌ترین تیکه اول» ارزیابی می‌شوند
 */
export function optimizeUsingOffcutsFirst(parts, inventoryOffcuts = [], sheetOptions = {}) {
  const { kerf = 4, forceAllowRotation = null, rotationMode = null } = sheetOptions;
  const resolvedMode =
    rotationMode || (forceAllowRotation === false ? 'lock' : forceAllowRotation === true ? 'free' : 'smart');
  const expandedParts = [];

  (parts || []).forEach((p, idx) => {
    const count = Math.max(1, p.count || 1);
    const color = p.color || PART_PALETTE[idx % PART_PALETTE.length];
    const lockedByGrain = hasDirectionalGrain(p.grainDirection);
    const canRotate =
      resolvedMode === 'lock'
        ? false
        : resolvedMode === 'free'
          ? (p.allowRotation ?? true)
          : lockedByGrain
            ? false
            : (forceAllowRotation !== null ? forceAllowRotation : (p.allowRotation ?? true));

    const origBaseId = String(p.baseId || p.partId || p.id || idx);
    for (let i = 0; i < count; i++) {
      const resolvedPieceIndex =
        count > 1 ? i + 1 : Number(p.pieceIndex) > 0 ? Number(p.pieceIndex) : 1;
      expandedParts.push({
        ...p,
        baseId: origBaseId,
        partId: String(p.partId || origBaseId),
        pieceIndex: resolvedPieceIndex,
        id: `${origBaseId}-${resolvedPieceIndex}`,
        count: 1,
        color,
        allowRotation: canRotate,
      });
    }
  });

  // فیلتر سختگیرانه پرتی‌ها بر اساس تطابق متریال/ضخامت با حداقل یک قطعه
  const compatibleOffcuts = (inventoryOffcuts || []).filter((o) => {
    if (!o?.materialId && !o?.materialType) return false;
    return expandedParts.some((p) => doesOffcutMatchPart(o, p));
  });

  // مقایسه دو ترتیب چینش انبار: کوچک‌ترین تیکه کافی اول (حفظ تیکه‌های بزرگ) vs بزرگ‌ترین اول
  const poolAsc = [...compatibleOffcuts].sort((a, b) => a.width * a.height - b.width * b.height);
  const poolDesc = [...compatibleOffcuts].sort((a, b) => b.width * b.height - a.width * a.height);

  const candidates = [poolAsc, poolDesc].map((pool) => {
    const { usedOffcutSheets, remainingParts } = packOffcutPoolCandidate(expandedParts, pool, kerf);
    const newSheetsResult =
      remainingParts.length > 0
        ? optimizeCutList(remainingParts, sheetOptions)
        : { sheets: [], unplaced: [], totalUsedAreaM2: '0.00', totalSheetAreaM2: '0.00' };

    const usedOffcutArea = usedOffcutSheets.reduce((s, sh) => s + sh.usedArea, 0);
    const usedOffcutBoardArea = usedOffcutSheets.reduce((s, sh) => s + sh.width * sh.height, 0);
    const newUsedArea = (newSheetsResult.sheets || []).reduce(
      (s, sh) => s + sh.parts.reduce((ps, p) => ps + p.width * p.height, 0),
      0
    );
    const newBoardArea = (newSheetsResult.sheets || []).reduce((s, sh) => s + sh.width * sh.height, 0);

    const totalUsedArea = usedOffcutArea + newUsedArea;
    const totalBoardArea = usedOffcutBoardArea + newBoardArea;
    const combinedEff = totalBoardArea > 0 ? Number(((totalUsedArea / totalBoardArea) * 100).toFixed(1)) : 100;

    const allSheets = [...usedOffcutSheets, ...(newSheetsResult.sheets || [])];
    return {
      newCount: (newSheetsResult.sheets || []).length,
      offcutCount: usedOffcutSheets.length,
      combinedEff,
      result: {
        sheets: allSheets,
        usedOffcutSheets,
        newSheets: newSheetsResult.sheets || [],
        consumedOffcutIds: usedOffcutSheets.map((s) => s.offcutId).filter(Boolean),
        totalSheets: allSheets.length,
        totalNewSheets: (newSheetsResult.sheets || []).length,
        totalUsedOffcuts: usedOffcutSheets.length,
        overallEfficiency: combinedEff,
        overallWaste: Number((100 - combinedEff).toFixed(1)),
        totalUsedAreaM2: (totalUsedArea / 1_000_000).toFixed(2),
        totalSheetAreaM2: (totalBoardArea / 1_000_000).toFixed(2),
        totalParts: expandedParts.length,
        unplaced: newSheetsResult.unplaced || [],
        winningStrategy:
          usedOffcutSheets.length > 0
            ? `اولویت تیکه انبار (${usedOffcutSheets.length} تیکه) + ${newSheetsResult.winningStrategy || 'تمام‌شده در انبار'}`
            : newSheetsResult.winningStrategy,
      },
    };
  });

  candidates.sort((a, b) => a.newCount - b.newCount || b.combinedEff - a.combinedEff || a.offcutCount - b.offcutCount);
  return candidates[0].result;
}

/**
 * بهینه‌سازی چیدمان چندمتریاله (Multi-Material Nesting Engine)
 * قطعات را بر اساس جنس و ضخامت تفکیک کرده و برای هر جنس با ابعاد استاندارد ورق مخصوص خود Nesting می‌گیرد.
 */
export function optimizeMultiMaterial(allParts, options = {}) {
  const {
    catalog = MATERIALS_CATALOG,
    inventoryOffcuts = [],
    deductPvc = true,
    pvcThickness = 2,
    overrideSheetWidth = null,
    overrideSheetHeight = null,
    kerf = 4,
    trim = 10,
    rotationMode = 'smart',
  } = options;

  // ۱. اعمال کسر خودکار ضخامت نوار PVC
  const processedParts = applyEdgeDeduction(allParts, {
    enabled: deductPvc,
    defaultThickness: pvcThickness,
  });

  // ۲. دسته‌بندی قطعات بر اساس جنس (materialId)
  const groupedParts = {};

  processedParts.forEach((part) => {
    const matKey = part.materialId || 'white_16';
    if (!groupedParts[matKey]) {
      groupedParts[matKey] = [];
    }
    groupedParts[matKey].push(part);
  });

  // ۳. اجرای الگوریتم چیدمان به صورت مجزا برای هر جنس (با جلوگیری از مصرف تکراری یک پرتی بین متریال‌ها)
  const consumedOffcutIdsGlobal = new Set();
  const materialGroups = Object.entries(groupedParts).map(([matKey, parts]) => {
    const spec = catalog[matKey] || {
      id: matKey,
      label: parts[0]?.material || matKey,
      thickness: parts[0]?.thickness || 16,
      sheetWidth: overrideSheetWidth || 2440,
      sheetHeight: overrideSheetHeight || 1220,
      kerf: 4,
      trim: 10,
      defaultAllowRotation: true,
      color: '#ffffff',
    };

    const sheetW = overrideSheetWidth || spec.sheetWidth || 2440;
    const sheetH = overrideSheetHeight || spec.sheetHeight || 1220;

    // فیلتر سختگیرانه پرتی‌های مربوط به این متریال و ضخامت که هنوز مصرف نشده‌اند
    const relevantOffcuts = (inventoryOffcuts || []).filter((o) => {
      if (!o || consumedOffcutIdsGlobal.has(o.id)) return false;
      const offMat = o.materialId || resolveMaterialIdFromType(o.materialType, catalog);
      if (!offMat || offMat !== matKey) return false;
      const offThick = Number(o.thicknessMm ?? o.thickness);
      if (offThick > 0 && spec.thickness > 0 && Math.abs(offThick - spec.thickness) > 0.5) return false;
      return true;
    });

    const sheetOptions = {
      sheetWidth: sheetW,
      sheetHeight: sheetH,
      kerf: kerf ?? spec.kerf ?? 4,
      trim: trim ?? spec.trim ?? 10,
      rotationMode,
      forceAllowRotation:
        rotationMode === 'free'
          ? true
          : rotationMode === 'lock'
          ? false
          : spec.defaultAllowRotation,
    };

    const normalizedParts = parts.map((p) => {
      const lockedByGrain = hasDirectionalGrain(p.grainDirection);
      const allowRotation =
        rotationMode === 'lock'
          ? false
          : rotationMode === 'free'
            ? (p.allowRotation ?? true)
            : lockedByGrain
              ? false
              : (p.allowRotation ?? spec.defaultAllowRotation ?? true);
      return { ...p, allowRotation };
    });

    // اگر پرتی در انبار باشد ابتدا در پرتی‌ها می‌چیند
    const nestingResult =
      relevantOffcuts.length > 0
        ? optimizeUsingOffcutsFirst(normalizedParts, relevantOffcuts, sheetOptions)
        : optimizeCutList(normalizedParts, sheetOptions);

    (nestingResult.consumedOffcutIds || []).forEach((id) => consumedOffcutIdsGlobal.add(id));

    return {
      materialId: matKey,
      label: spec.label,
      thickness: spec.thickness,
      color: spec.color,
      badgeColor: spec.badgeColor || '#0284c7',
      sheetSize: `${sheetW} × ${sheetH}`,
      sheetWidth: sheetW,
      sheetHeight: sheetH,
      partsCount: parts.reduce((s, p) => s + (p.count || 1), 0),
      ...nestingResult,
    };
  });

  // ۴. آمار کل پروژه
  const grandTotalSheets = materialGroups.reduce((sum, g) => sum + (g.totalNewSheets ?? g.totalSheets ?? 0), 0);
  const grandTotalOffcutsUsed = materialGroups.reduce((sum, g) => sum + (g.totalUsedOffcuts || 0), 0);
  const grandTotalParts = materialGroups.reduce((sum, g) => sum + g.partsCount, 0);
  const grandTotalNewOffcuts = collectUsableOffcutsFromGroups(materialGroups).length;

  return {
    groups: materialGroups,
    grandTotalSheets,
    grandTotalOffcutsUsed,
    grandTotalNewOffcuts,
    grandTotalParts,
  };
}
