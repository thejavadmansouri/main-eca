/**
 * پل ارتباطی postMessage بین استودیوی کاردو AI (`test blum`) و مرحلهٔ ۲ ویزارد سفارش کاردو (`apps/web`)
 *
 * قرارداد پیام‌ها:
 *   Parent -> test blum: KARDO_STEP2_INIT, KARDO_STEP2_CONTEXT_UPDATE
 *   test blum -> Parent: KARDO_STEP2_READY, KARDO_STEP2_SYNC, KARDO_STEP2_COMMIT, KARDO_STEP2_ERROR
 */

import { setRuntimeAuthProvider } from '../io/kardoApi.js';
import { buildHardwareLines } from '../io/kardoMapper.js';
import { patternToPartFields } from './doorPatterns.js';
import { validateDesign } from './designValidation.js';
import {
  convertCurrencyAmount,
  normalizeCurrencyUnit,
} from './pricingEngine.js';
import { summarizeNestingResultForPersist } from './productionPackage.js';
import { findToolForOperation, TOOL_LIBRARY } from './toolLibrary.js';
import {
  buildCanonicalWorkflowSteps,
  evaluatePartRouting,
} from './workflowGenerator.js';

export const KARDO_BRIDGE_EVENTS = {
  INIT: 'KARDO_STEP2_INIT',
  CONTEXT_UPDATE: 'KARDO_STEP2_CONTEXT_UPDATE',
  READY: 'KARDO_STEP2_READY',
  SYNC: 'KARDO_STEP2_SYNC',
  COMMIT: 'KARDO_STEP2_COMMIT',
  ERROR: 'KARDO_STEP2_ERROR',
  TOGGLE_FULLSCREEN: 'KARDO_STEP2_TOGGLE_FULLSCREEN',
  FULLSCREEN_STATE: 'KARDO_STEP2_FULLSCREEN_STATE',
};

export const STUDIO_SNAPSHOT_VERSION = 1;

export const STUDIO_SNAPSHOT_STORE_KEYS = [
  // Stage / navigation / view
  'mode',
  'activeTab',
  'selectedWallUnitId',
  'activeUnitEditScope',
  'editingOrderItemId',
  'wallOpenAngle',
  'canvas2dView',
  'activeUtilityDrawTool',
  'parallaxStage',
  'parallaxLayers',
  'studioLayers',
  'nestingSource',
  'cadDraftMode',
  // Wall layout & room & CAD
  'wallUnits',
  'roomConfig',
  'projectMaterials',
  'cadEntities',
  // Door dimensions & options
  'width',
  'height',
  'thickness',
  'style',
  'doorModelCode',
  'patternParams',
  'customPatterns',
  'frameWidth',
  'innerFrameWidth',
  'bevelSize',
  'mullions',
  'fluteSpacing',
  'materialType',
  'grainDirection',
  'color',
  'ralCode',
  'ralNameFa',
  'colorAssignMode',
  'finish',
  'handleType',
  'handlePos',
  'hingeSide',
  'showBack',
  // Cabinet dimensions & options
  'cabType',
  'plinthHeight',
  'cabWidth',
  'cabHeight',
  'cabDepth',
  'cabThickness',
  'cabBackThickness',
  'cabDoorType',
  'cabDoorGap',
  'overlayMode',
  'overlayLeftMm',
  'overlayRightMm',
  'overlayTopMm',
  'overlayBottomMm',
  'centerGapMm',
  'insetGapMm',
  'topPriority',
  'bottomPriority',
  'backConstruction',
  'shelfSetbackMm',
  'cabOpenAngle',
  'cabColor',
  'carcassMaterial',
  'frontType',
  'drawerCount',
  'shelvesCount',
  'hasPartition',
  'topConstruction',
  'explodedView',
  'show3DDimensions',
  'quantity',
  // Order / cutlist / production / pricing
  'orderList',
  'quickEntryParts',
  'cutPartsStatus',
  'stationPartsStatus',
  'partWorkflows',
  'nestingResult',
  'sawState',
  'hardwareScope',
  'cncBoringEnabled',
  'basePricePerSqm',
  'pvcRate1mm',
  'pvcRate2mm',
];

export const STUDIO_SNAPSHOT_UI_KEYS = [
  'wallViewMode',
  'inspectorSection',
  'popupEditorUnitId',
  'wireframeMode',
  'showDimensions',
  'designLibraryCategory',
  'isUnitTemplatesOpen',
  'isCabinetToolsOpen',
];

function cloneSnapshotValue(value) {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // fallback to JSON clone
    }
  }
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

export function captureStudioSnapshot(storeState = {}, uiState = {}) {
  const store = {};
  if (storeState && typeof storeState === 'object') {
    for (const key of STUDIO_SNAPSHOT_STORE_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(storeState, key)) continue;
      const val = storeState[key];
      if (val === undefined || typeof val === 'function') continue;
      if (key === 'nestingResult') {
        store.nestingResult = summarizeNestingResultForPersist(val);
      } else {
        store[key] = cloneSnapshotValue(val);
      }
    }
  }

  const ui = {};
  if (uiState && typeof uiState === 'object') {
    for (const key of STUDIO_SNAPSHOT_UI_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(uiState, key)) continue;
      const val = uiState[key];
      if (val === undefined || typeof val === 'function') continue;
      ui[key] = cloneSnapshotValue(val);
    }
  }

  return {
    version: STUDIO_SNAPSHOT_VERSION,
    capturedAt: new Date().toISOString(),
    store,
    ui,
  };
}

export function extractStudioSnapshotRestore(snapshot) {
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    Array.isArray(snapshot) ||
    !snapshot.store ||
    typeof snapshot.store !== 'object' ||
    Array.isArray(snapshot.store)
  ) {
    return { ok: false, storePatch: {}, uiPatch: {} };
  }

  const storePatch = {};
  for (const key of STUDIO_SNAPSHOT_STORE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(snapshot.store, key)) continue;
    const val = snapshot.store[key];
    if (val === undefined || typeof val === 'function') continue;
    storePatch[key] = cloneSnapshotValue(val);
  }

  const uiPatch = {};
  if (snapshot.ui && typeof snapshot.ui === 'object' && !Array.isArray(snapshot.ui)) {
    for (const key of STUDIO_SNAPSHOT_UI_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(snapshot.ui, key)) continue;
      const val = snapshot.ui[key];
      if (val === undefined || typeof val === 'function') continue;
      uiPatch[key] = cloneSnapshotValue(val);
    }
  }

  return { ok: true, storePatch, uiPatch };
}

const VALID_TOOL_FAMILIES = new Set(['V_BIT', 'BALL_NOSE', 'PROFILE_TT', 'END_MILL', 'CUSTOM']);

const bridgeMemoryState = {
  channel: '',
  apiBaseUrl: '',
  authToken: null,
  warehouseId: '',
  customer: null,
  currency: { storedUnit: 'RIAL', panelUnit: 'TOMAN' },
  hardwareScope: null,
  initialized: false,
};

export function normalizeHardwareScope(raw) {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'NONE' || val === 'WORKSHOP' || val === 'INSTALLER' || val === 'ON_SITE') return val;
  return null;
}

export function detectKardoEmbed(search = '') {
  const parsed = parseEmbedParams(search);
  const channel = parsed.channel || bridgeMemoryState.channel || '';
  return {
    ...parsed,
    channel,
    isEmbedded: parsed.isEmbedded || (Boolean(bridgeMemoryState.initialized) && channel.length > 0),
  };
}

export function parseEmbedParams(search = '') {
  try {
    const query =
      search ||
      (typeof window !== 'undefined' && window.location ? window.location.search : '');
    const params = new URLSearchParams(query);
    const embed = params.get('embed');
    const channel = (params.get('channel') || '').trim();
    const isEmbedded = embed === 'kardo-wizard' && channel.length > 0;
    const openLibRaw = (params.get('openLibrary') || '').trim().toLowerCase();
    const openLibrary = openLibRaw === '1' || openLibRaw === 'true' || openLibRaw === 'yes';
    const category = (params.get('category') || '').trim();
    const hardwareScope = normalizeHardwareScope(params.get('hardwareScope'));
    return { isEmbedded, channel, openLibrary, category, hardwareScope };
  } catch {
    return { isEmbedded: false, channel: '', openLibrary: false, category: '', hardwareScope: null };
  }
}

export function setInMemoryBridgeAuth(patch = {}) {
  if (!patch || typeof patch !== 'object') return { ...bridgeMemoryState };
  if (patch.channel !== undefined) bridgeMemoryState.channel = String(patch.channel || '');
  if (patch.apiBaseUrl !== undefined) bridgeMemoryState.apiBaseUrl = String(patch.apiBaseUrl || '').replace(/\/+$/, '');
  if (patch.authToken !== undefined) bridgeMemoryState.authToken = patch.authToken ? String(patch.authToken) : null;
  if (patch.warehouseId !== undefined) bridgeMemoryState.warehouseId = String(patch.warehouseId || '');
  if (patch.customer !== undefined) bridgeMemoryState.customer = patch.customer || null;
  if (patch.hardwareScope !== undefined) {
    bridgeMemoryState.hardwareScope = normalizeHardwareScope(patch.hardwareScope);
  }
  if (patch.currency !== undefined && patch.currency) {
    bridgeMemoryState.currency = {
      storedUnit: normalizeCurrencyUnit(patch.currency.storedUnit || 'RIAL'),
      panelUnit: normalizeCurrencyUnit(patch.currency.panelUnit || 'TOMAN'),
    };
  }
  if (patch.initialized !== undefined) bridgeMemoryState.initialized = Boolean(patch.initialized);
  return { ...bridgeMemoryState };
}

export function getInMemoryBridgeAuth() {
  return { ...bridgeMemoryState };
}

export function clearInMemoryBridgeAuth() {
  bridgeMemoryState.channel = '';
  bridgeMemoryState.apiBaseUrl = '';
  bridgeMemoryState.authToken = null;
  bridgeMemoryState.warehouseId = '';
  bridgeMemoryState.customer = null;
  bridgeMemoryState.currency = { storedUnit: 'RIAL', panelUnit: 'TOMAN' };
  bridgeMemoryState.hardwareScope = null;
  bridgeMemoryState.initialized = false;
}

/**
 * اعتبارسنجی مبدا پیام (همان origin یا loopback محلی)
 */
export function isAllowedBridgeOrigin(origin, currentOrigin) {
  if (!origin || origin === 'null') return false;
  const selfOrigin =
    currentOrigin ||
    (typeof window !== 'undefined' && window.location ? window.location.origin : '');
  if (selfOrigin && origin === selfOrigin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
      return true;
    }
    if (selfOrigin) {
      const selfUrl = new URL(selfOrigin);
      if (selfUrl.hostname.toLowerCase() === host && selfUrl.protocol === parsed.protocol) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

const NO_BAND_SENTINELS = new Set([
  '',
  '0',
  '-',
  '—',
  '–',
  'ندارد',
  'بدون نوار',
  'none',
  'null',
  'false',
  'undefined',
]);

function isNoBandValue(value) {
  if (value === null || value === undefined || value === false || value === 0) return true;
  if (typeof value === 'boolean') return false;
  if (typeof value === 'number') return !Number.isFinite(value) || value <= 0;
  const normalized = String(value)
    .replace(/[۰]/g, '0')
    .replace(/[٠]/g, '0')
    .trim()
    .toLowerCase();
  return NO_BAND_SENTINELS.has(normalized);
}

function parseBandThicknessMm(value, fallback = 2) {
  if (isNoBandValue(value)) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value ? fallback : 0;
  const normalized = String(value)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .trim()
    .toLowerCase();
  if (NO_BAND_SENTINELS.has(normalized)) {
    return 0;
  }
  const match = normalized.match(/(\d+(?:\.\d+)?)\s*(?:mm|میل)?/);
  if (match) return Number(match[1]);
  return fallback;
}

function formatEdgeLabel(raw, thicknessMm) {
  if (isNoBandValue(raw)) {
    return typeof raw === 'boolean' || raw === undefined || raw === null
      ? (thicknessMm > 0 && raw !== false ? `PVC ${thicknessMm}mm` : undefined)
      : undefined;
  }
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (isNoBandValue(t)) return undefined;
    return t;
  }
  if (thicknessMm > 0) return `PVC ${thicknessMm}mm`;
  return undefined;
}

/**
 * نرمال‌سازی نوار لبه بین ساختار `test blum` (L/T/R/B روی width × height)
 * و قرارداد شماره ۳ کاردو (`apps/web` edgeL1/L2 در امتداد طول، edgeW1/W2 در امتداد عرض).
 *
 * قرارداد کاردو (`edge-deduction.ts`):
 * - `edgeL1` / `edgeL2` (نوارهای طولی در راستای length/height) → `edges.top` / `edges.bottom` (کسر از width)
 * - `edgeW1` / `edgeW2` (نوارهای عرضی در راستای width) → `edges.left` / `edges.right` (کسر از height/length)
 *
 * در `test blum`:
 * - `L` / `R` (چپ/راست قطعه) در راستای `height/length` هستند → `edgeL1` / `edgeL2`
 * - `T` / `B` (بالا/پایین قطعه) در راستای `width` هستند → `edgeW1` / `edgeW2`
 */
export function normalizeEdgesToKardoContract(part = {}) {
  const defaultThk = Number(part.edgeThickness ?? 2) || 2;

  let l1Raw;
  let l2Raw;
  let w1Raw;
  let w2Raw;

  let l1Thk = 0;
  let l2Thk = 0;
  let w1Thk = 0;
  let w2Thk = 0;

  if (
    part.edgeL1 !== undefined ||
    part.edgeL2 !== undefined ||
    part.edgeW1 !== undefined ||
    part.edgeW2 !== undefined
  ) {
    l1Raw = part.edgeL1;
    l2Raw = part.edgeL2;
    w1Raw = part.edgeW1;
    w2Raw = part.edgeW2;
    l1Thk = part.edgeThicknessBySide?.top ?? parseBandThicknessMm(l1Raw, defaultThk);
    l2Thk = part.edgeThicknessBySide?.bottom ?? parseBandThicknessMm(l2Raw, defaultThk);
    w1Thk = part.edgeThicknessBySide?.left ?? parseBandThicknessMm(w1Raw, defaultThk);
    w2Thk = part.edgeThicknessBySide?.right ?? parseBandThicknessMm(w2Raw, defaultThk);
  } else if (Array.isArray(part.edges)) {
    part.edges.forEach((entry) => {
      if (!entry) return;
      const side = String(entry.side || '').trim().toUpperCase();
      const thk =
        entry.thickness !== undefined
          ? Number(entry.thickness) || 0
          : parseBandThicknessMm(entry.bandLabel, defaultThk);
      const lbl = formatEdgeLabel(entry.bandLabel, thk);
      if (side === 'L' || side === 'LEFT' || side === 'L1') {
        l1Raw = lbl;
        l1Thk = thk;
      } else if (side === 'R' || side === 'RIGHT' || side === 'L2') {
        l2Raw = lbl;
        l2Thk = thk;
      } else if (side === 'T' || side === 'TOP' || side === 'W1') {
        w1Raw = lbl;
        w1Thk = thk;
      } else if (side === 'B' || side === 'BOTTOM' || side === 'W2') {
        w2Raw = lbl;
        w2Thk = thk;
      }
    });
  } else if (part.edges && typeof part.edges === 'object') {
    const e = part.edges;
    if (e.L1 !== undefined || e.L2 !== undefined || e.W1 !== undefined || e.W2 !== undefined) {
      l1Thk = parseBandThicknessMm(e.L1, defaultThk);
      l2Thk = parseBandThicknessMm(e.L2, defaultThk);
      w1Thk = parseBandThicknessMm(e.W1, defaultThk);
      w2Thk = parseBandThicknessMm(e.W2, defaultThk);
      l1Raw = formatEdgeLabel(e.L1, l1Thk);
      l2Raw = formatEdgeLabel(e.L2, l2Thk);
      w1Raw = formatEdgeLabel(e.W1, w1Thk);
      w2Raw = formatEdgeLabel(e.W2, w2Thk);
    } else {
      // ساختار شیئی test blum: { left, right, top, bottom } که در آن left/right вдоль length و top/bottom вдоль width هستند
      const leftVal = e.left;
      const rightVal = e.right;
      const topVal = e.top;
      const bottomVal = e.bottom;
      l1Thk = part.edgeThicknessBySide?.top ?? parseBandThicknessMm(leftVal, defaultThk);
      l2Thk = part.edgeThicknessBySide?.bottom ?? parseBandThicknessMm(rightVal, defaultThk);
      w1Thk = part.edgeThicknessBySide?.left ?? parseBandThicknessMm(topVal, defaultThk);
      w2Thk = part.edgeThicknessBySide?.right ?? parseBandThicknessMm(bottomVal, defaultThk);
      l1Raw = formatEdgeLabel(leftVal, l1Thk);
      l2Raw = formatEdgeLabel(rightVal, l2Thk);
      w1Raw = formatEdgeLabel(topVal, w1Thk);
      w2Raw = formatEdgeLabel(bottomVal, w2Thk);
    }
  } else if (part.pvc1mm || part.pvc2mm) {
    const t1 = part.edgeThickness !== undefined ? Number(part.edgeThickness) : 1;
    const t2 = part.edgeThickness !== undefined ? Number(part.edgeThickness) : 2;
    w1Thk = part.pvc1mm ? t1 : 0;
    w2Thk = part.pvc2mm ? t2 : part.pvc1mm ? t1 : 0;
    l1Thk = part.pvc1mm ? t1 : 0;
    l2Thk = part.pvc1mm ? t1 : 0;
    w1Raw = formatEdgeLabel(w1Thk > 0, w1Thk);
    w2Raw = formatEdgeLabel(w2Thk > 0, w2Thk);
    l1Raw = formatEdgeLabel(l1Thk > 0, l1Thk);
    l2Raw = formatEdgeLabel(l2Thk > 0, l2Thk);
  }

  const edgeL1 = formatEdgeLabel(l1Raw, l1Thk);
  const edgeL2 = formatEdgeLabel(l2Raw, l2Thk);
  const edgeW1 = formatEdgeLabel(w1Raw, w1Thk);
  const edgeW2 = formatEdgeLabel(w2Raw, w2Thk);

  return {
    edgeL1,
    edgeL2,
    edgeW1,
    edgeW2,
    // قرارداد شماره ۳ در apps/web/src/components/wood/test-blum/edge-deduction.ts:
    edges: {
      top: Boolean(edgeL1),
      bottom: Boolean(edgeL2),
      left: Boolean(edgeW1),
      right: Boolean(edgeW2),
    },
    edgeThicknessBySide: {
      ...(edgeL1 && l1Thk > 0 ? { top: l1Thk } : {}),
      ...(edgeL2 && l2Thk > 0 ? { bottom: l2Thk } : {}),
      ...(edgeW1 && w1Thk > 0 ? { left: w1Thk } : {}),
      ...(edgeW2 && w2Thk > 0 ? { right: w2Thk } : {}),
    },
    maxThicknessMm: Math.max(l1Thk, l2Thk, w1Thk, w2Thk, 0),
  };
}

/**
 * تبدیل قرارداد شماره ۳ کاردو (`apps/web`) به ساختار `test blum` برای بارگذاری اولیه
 */
export function normalizeEdgesFromKardoContract(part = {}) {
  const defaultThk = Number(part.edgeThickness ?? 2) || 2;
  const resolveSide = (explicitVal, boolVal, sideThk) => {
    if (explicitVal !== undefined) {
      if (isNoBandValue(explicitVal)) return null;
      return formatEdgeLabel(explicitVal, parseBandThicknessMm(explicitVal, defaultThk)) || null;
    }
    if (boolVal && !isNoBandValue(boolVal)) {
      return formatEdgeLabel(boolVal, sideThk || defaultThk) || null;
    }
    return null;
  };

  const edgeL1 = resolveSide(part.edgeL1, part.edges?.top, part.edgeThicknessBySide?.top);
  const edgeL2 = resolveSide(part.edgeL2, part.edges?.bottom, part.edgeThicknessBySide?.bottom);
  const edgeW1 = resolveSide(part.edgeW1, part.edges?.left, part.edgeThicknessBySide?.left);
  const edgeW2 = resolveSide(part.edgeW2, part.edges?.right, part.edgeThicknessBySide?.right);

  const arr = [];
  if (edgeL1) arr.push({ side: 'L', bandLabel: edgeL1, thickness: parseBandThicknessMm(edgeL1, defaultThk) });
  if (edgeL2) arr.push({ side: 'R', bandLabel: edgeL2, thickness: parseBandThicknessMm(edgeL2, defaultThk) });
  if (edgeW1) arr.push({ side: 'T', bandLabel: edgeW1, thickness: parseBandThicknessMm(edgeW1, defaultThk) });
  if (edgeW2) arr.push({ side: 'B', bandLabel: edgeW2, thickness: parseBandThicknessMm(edgeW2, defaultThk) });
  return arr;
}

function resolveToolFamilyForOp(opType, style, preferredFamily, diameterMm) {
  if (preferredFamily && VALID_TOOL_FAMILIES.has(String(preferredFamily).toUpperCase())) {
    return String(preferredFamily).toUpperCase();
  }
  const styleStr = String(style || '').toLowerCase();
  if (styleStr.includes('fluted')) {
    const tool = findToolForOperation('fluted', diameterMm) || TOOL_LIBRARY.find((t) => t.toolFamily === 'BALL_NOSE');
    return tool?.toolFamily || 'BALL_NOSE';
  }
  if (styleStr.includes('classic') || styleStr.includes('ogee') || styleStr.includes('tonic')) {
    const tool = findToolForOperation('classic_profile', diameterMm);
    return tool?.toolFamily || 'PROFILE_TT';
  }
  if (opType === 'DRILL') {
    const tool = findToolForOperation('drill', diameterMm);
    return tool?.toolFamily || 'CUSTOM';
  }
  if (opType === 'ENGRAVE') {
    const tool = findToolForOperation('engrave', diameterMm);
    return tool?.toolFamily || 'V_BIT';
  }
  const tool = findToolForOperation('groove', diameterMm);
  return tool?.toolFamily || 'END_MILL';
}

export function sanitizeCncOp(op = {}, partKey = 'part', defaultStyle = 'flat') {
  const rawDepth = Number(op.depthMm ?? op.depth ?? 0);
  const depthMm = Number.isFinite(rawDepth) && rawDepth > 0 ? Number(rawDepth.toFixed(2)) : null;
  const type = String(op.type || 'GROOVE').toUpperCase();
  const face = String(op.face || (type === 'DRILL' ? 'BACK' : 'FRONT')).toUpperCase();
  const toolFamily = resolveToolFamilyForOp(
    type,
    defaultStyle,
    op.toolFamily,
    Number(op.diameterMm ?? op.widthMm ?? 0) || undefined,
  );

  // هرگز TECH_APPROVED، approvedBy، approvedAt یا machineProfileId از کلاینت ارسال نمی‌شود
  return {
    id: String(op.id || `${partKey}-cnc-1`),
    partKey: String(op.partKey || partKey),
    face: face === 'BACK' || face === 'EDGE' ? face : 'FRONT',
    type: ['GROOVE', 'POCKET', 'DRILL', 'PROFILE', 'ENGRAVE'].includes(type) ? type : 'GROOVE',
    label: String(op.label || 'عملیات CNC'),
    geometryIds: Array.isArray(op.geometryIds) ? op.geometryIds.map(String) : [],
    ...(Number(op.widthMm) > 0 ? { widthMm: Number(op.widthMm) } : {}),
    depthMm,
    depthSource: depthMm && depthMm > 0 ? 'SUGGESTED' : 'UNSET',
    depthReference: face === 'BACK' ? 'BACK_FACE' : face === 'EDGE' ? 'EDGE' : 'FRONT_FACE',
    toolFamily,
    passes: Number(op.passes) > 0 ? Number(op.passes) : null,
    passDepthMm: Number(op.passDepthMm) > 0 ? Number(op.passDepthMm) : null,
    order: Number(op.order) > 0 ? Number(op.order) : 1,
    prerequisite: Array.isArray(op.prerequisite) ? op.prerequisite.map(String) : [],
    requiresApproval: true,
    machineProfileId: undefined,
  };
}

function mapGrainToKardo(grainDirection, allowRotation) {
  const g = String(grainDirection || '').trim().toUpperCase();
  if (g === 'VERTICAL' || g === 'LENGTHWISE') return 'VERTICAL';
  if (g === 'HORIZONTAL' || g === 'WIDTHWISE') return 'HORIZONTAL';
  if (g === 'NONE') return 'NONE';
  return allowRotation === false ? 'VERTICAL' : 'NONE';
}

export function mapStyleToKardoFacade(style) {
  const s = String(style || 'flat').toLowerCase();
  if (
    s === 'shaker' ||
    s === 'inset_frame' ||
    s === 'roman_vacuum' ||
    s === 'minimal_vacuum'
  ) {
    return 'SHAKER_CNC';
  }
  if (s === 'double_frame' || s === 'raised_panel') return 'DOUBLE_FRAME';
  if (s === 'arch') return 'ARCH_CROWN';
  if (s === 'glass') return 'GLASS';
  if (s === 'fluted') return 'FLUTED';
  return 'FLAT';
}

/**
 * ترجمهٔ قطعه `test blum` به `DesignPartSnapshot` استاندارد کاردو بدون جعل `TECH_APPROVED`
 */
export function translatePartToDesignSnapshot(part = {}, item = {}, options = {}) {
  const cncBoringEnabled = Boolean(options?.cncBoringEnabled);
  const widthMm = Math.max(1, Math.round(Number(part.finishedWidth ?? part.width ?? item.width ?? 100)));
  const heightMm = Math.max(1, Math.round(Number(part.finishedHeight ?? part.length ?? part.height ?? item.height ?? 100)));
  const thicknessMm = Math.max(1, Math.round(Number(part.thickness ?? item.thickness ?? 18)));
  const partKey = String(part.id || `${item.id || 'item'}-${part.name || 'part'}`);
  const isDoorPart = Boolean(part.isDoor || item.itemType === 'door');
  const style = part.style || (part.isDoor ? item.style : '') || 'flat';
  const doorModelCode = String(part.doorModelCode || (isDoorPart ? item.doorModelCode : '') || '').trim();
  const ralCode = String(part.ralCode || (isDoorPart ? item.ralCode : '') || '').trim();
  const ralNameFa = String(part.ralNameFa || (isDoorPart ? item.ralNameFa : '') || '').trim();
  const colorAssignMode = String(
    part.colorAssignMode ||
      (isDoorPart ? item.colorAssignMode : '') ||
      (ralCode ? 'RAL' : 'UNASSIGNED'),
  );
  const hasCncWork = Boolean(part.isCnc || doorModelCode || (style && style !== 'flat'));

  const primitives = [
    {
      id: `${partKey}-outline`,
      kind: 'rect',
      layer: 'OUTLINE',
      role: 'cut',
      x: 0,
      y: 0,
      w: widthMm,
      h: heightMm,
    },
  ];

  let grooves = Array.isArray(part.grooves) ? part.grooves : [];
  let holes = Array.isArray(part.holes) ? part.holes : [];

  if (
    grooves.length === 0 &&
    holes.length === 0 &&
    hasCncWork
  ) {
    try {
      const styleParams = part.patternParams?.[style] || item.patternParams?.[style] || part.patternParams || {};
      const extracted = patternToPartFields(style, widthMm, heightMm, styleParams);
      if (Array.isArray(extracted?.grooves)) grooves = extracted.grooves;
      if (Array.isArray(extracted?.holes)) holes = extracted.holes;
    } catch {
      // اگر طرح در ریجستری نبود، ادامه با fallback ایمن
    }
  }

  const cncOps = [];
  grooves.forEach((g, idx) => {
    const gId = String(g.id || `${partKey}-groove-${idx + 1}`);
    if (Array.isArray(g.path) && g.path.length >= 2) {
      primitives.push({
        id: gId,
        kind: 'polyline',
        layer: 'GROOVE',
        role: 'groove',
        points: g.path.map((pt) => [Math.round(Number(pt.x) || 0), Math.round(Number(pt.y) || 0)]),
        closed: Boolean(g.closed),
      });
    }
    cncOps.push(
      sanitizeCncOp(
        {
          id: `op_${gId}`,
          partKey,
          face: g.face || 'FRONT',
          type: g.type || 'GROOVE',
          label: g.label || 'شیار CNC',
          geometryIds: [gId],
          widthMm: Number(g.width) || undefined,
          depthMm: Number(g.depth ?? g.depthMm ?? 0),
          toolFamily: g.toolFamily,
          order: cncOps.length + 1,
        },
        partKey,
        style,
      ),
    );
  });

  if (cncBoringEnabled) {
    holes.forEach((h, idx) => {
      const hId = String(h.id || `${partKey}-hole-${idx + 1}`);
      const diameter = Number(h.d ?? h.diameter ?? 35);
      primitives.push({
        id: hId,
        kind: 'circle',
        layer: 'HOLE',
        role: 'hole',
        cx: Math.round(Number(h.x) || 0),
        cy: Math.round(Number(h.y) || 0),
        r: Number((diameter / 2).toFixed(2)),
      });
      const rawDepth = h.depth === 'عبور' ? thicknessMm : Number(h.depth ?? h.depthMm ?? 0);
      cncOps.push(
        sanitizeCncOp(
          {
            id: `op_${hId}`,
            partKey,
            face: h.fromSide === 'F' ? 'FRONT' : 'BACK',
            type: 'DRILL',
            label: diameter >= 30 ? 'سوراخ گازور ۳۵' : `سوراخ ⌀${diameter}`,
            geometryIds: [hId],
            widthMm: diameter,
            depthMm: Number.isFinite(rawDepth) ? rawDepth : 0,
            toolFamily: diameter >= 30 ? 'CUSTOM' : 'END_MILL',
            diameterMm: diameter,
            order: cncOps.length + 1,
          },
          partKey,
          style,
        ),
      );
    });
  }

  const edgeJointsObj =
    part.edgeJoints && typeof part.edgeJoints === 'object' && Object.keys(part.edgeJoints).length > 0
      ? { ...part.edgeJoints }
      : null;
  const hasMiter45 = Boolean(
    part.hasMiter45 ||
    part.isMiter45 ||
    (edgeJointsObj && Object.values(edgeJointsObj).includes('miter_45')),
  );

  if (hasMiter45 && !cncOps.some((op) => /فارسی|miter/i.test(String(op?.label || '')))) {
    cncOps.push(
      sanitizeCncOp(
        {
          id: `${partKey}-miter-45`,
          partKey,
          face: 'EDGE',
          type: 'PROFILE',
          label: 'فارسی‌بر ۴۵ درجه و چسب',
          geometryIds: [],
          depthMm: thicknessMm,
          toolFamily: 'V_BIT',
          order: cncOps.length + 1,
        },
        partKey,
        style,
      ),
    );
  }

  if (Array.isArray(part.cncOps) && part.cncOps.length > 0 && cncOps.length === 0) {
    part.cncOps
      .filter((op) => cncBoringEnabled || String(op?.type || '').toUpperCase() !== 'DRILL')
      .forEach((op, idx) => {
        cncOps.push(sanitizeCncOp({ ...op, order: idx + 1 }, partKey, style));
      });
  }

  if (hasCncWork && cncOps.length === 0) {
    const suggestedDepth = Number(part.cncDepthMm ?? 0);
    cncOps.push(
      sanitizeCncOp(
        {
          id: `${partKey}-cnc-1`,
          partKey,
          face: 'FRONT',
          type: 'ENGRAVE',
          label: doorModelCode
            ? `طرح CNC ${doorModelCode}`
            : style && style !== 'flat'
              ? `طرح CNC ${style}`
              : 'ماشین‌کاری CNC',
          geometryIds: [],
          depthMm: suggestedDepth,
          toolFamily: part.toolFamily,
          order: 1,
        },
        partKey,
        style,
      ),
    );
  }

  const edgeNorm = normalizeEdgesToKardoContract(part);
  const grain = mapGrainToKardo(part.grainDirection || part.grain, part.allowRotation);
  const templateCode = String(item.templateId || item.unitType || 'KARDO-STUDIO-3D');
  const effectiveHardwareScope = normalizeHardwareScope(
    part.hardwareScope ?? item.hardwareScope ?? options?.hardwareScope,
  );
  const omitWorkshopAssm =
    effectiveHardwareScope === 'NONE' ||
    effectiveHardwareScope === 'INSTALLER' ||
    effectiveHardwareScope === 'ON_SITE';
  const routingEval = evaluatePartRouting({
    ...part,
    ...(effectiveHardwareScope ? { hardwareScope: effectiveHardwareScope } : {}),
    ...(omitWorkshopAssm ? { omitAssembly: true } : {}),
  });
  const baseCanonicalSteps = Array.isArray(part.productionRoute) && part.productionRoute.length > 0
    ? buildCanonicalWorkflowSteps(part.productionRoute)
    : routingEval.customWorkflowSteps;
  const canonicalSteps = omitWorkshopAssm
    ? baseCanonicalSteps.filter((st) => st.stationCode !== 'ASSM')
    : baseCanonicalSteps;
  const routeSteps = canonicalSteps.map((st) => ({
    id: st.id,
    kind: st.stationCode,
    stationCode: st.stationCode,
    title: st.title,
    required: true,
  }));

  const category = part.role === 'back_panel' || thicknessMm <= 5
    ? 'BACK'
    : part.isDoor
      ? 'FRONT'
      : 'CARCASS';

  return {
    templateCode,
    templateVersion: '1',
    designInstanceId: String(item.id || part.designInstanceId || partKey),
    nameFa: String(item.title || part.name || 'کاردو دیزاین ۳D'),
    family: part.isDoor ? 'DOOR' : 'CABINET',
    style: mapStyleToKardoFacade(style),
    params: {
      width: widthMm,
      height: heightMm,
      thickness: thicknessMm,
      style,
      ...(doorModelCode ? { doorModelCode } : {}),
      ...(ralCode ? { ralCode } : {}),
      ...(ralNameFa ? { ralNameFa } : {}),
      colorAssignMode,
      ...(hasMiter45 ? { hasMiter45: true } : {}),
      ...(edgeJointsObj ? { edgeJoints: edgeJointsObj } : {}),
      ...(part.patternParams && typeof part.patternParams === 'object' ? { patternParams: part.patternParams } : {}),
    },
    paramsSignature: `${widthMm}x${heightMm}x${thicknessMm}:${style}`,
    source: {
      kind: 'KARDO_ORIGINAL',
      label: 'طراحی کاردو دیزاین (Studio 3D)',
      author: 'کاردو AI',
      license: 'INTERNAL',
      attributionRequired: false,
      redistributable: true,
    },
    readiness: {
      design: 'DESIGN_READY',
      production: 'DESIGN_READY',
      issues: cncOps.map((op) => ({
        code: op.depthMm ? 'CNC_DEPTH_NOT_TECH_APPROVED' : 'CNC_DEPTH_UNSET',
        label: `عملیات «${op.label}» نیازمند تأیید فنی CNC است.`,
        severity: 'blocker',
        partKey,
        opId: op.id,
      })),
    },
    partKey,
    partName: String(part.name || item.title || 'قطعه'),
    category,
    geometry: {
      widthMm,
      heightMm,
      unit: 'mm',
      origin: 'TOP_LEFT',
      axes: 'X_RIGHT_Y_DOWN',
      primitives,
    },
    cncOps,
    route: routeSteps.length
      ? {
          partFamily: category,
          partKeys: [partKey],
          ...(part.preserveExplicitOrder ? { preserveExplicitOrder: true } : {}),
          steps: routeSteps,
        }
      : null,
    material: {
      core: category === 'BACK' ? 'HDF' : 'MDF',
      code: String(part.materialId || item.materialId || 'white_16'),
      finish: String(part.material || item.material || 'MDF 16'),
      displayColor: String(part.color || item.color || '#f8fafc'),
      thicknessMm,
      grain,
      edges: {
        ...(edgeNorm.edgeL1 ? { L1: edgeNorm.edgeL1 } : {}),
        ...(edgeNorm.edgeL2 ? { L2: edgeNorm.edgeL2 } : {}),
        ...(edgeNorm.edgeW1 ? { W1: edgeNorm.edgeW1 } : {}),
        ...(edgeNorm.edgeW2 ? { W2: edgeNorm.edgeW2 } : {}),
      },
      provenance: 'MODEL_DEFAULT',
    },
    workFace: 'FRONT',
  };
}

/**
 * تبدیل یک ردیف سفارش/قطعه `test blum` به فرمت‌های مشترک `RawPartItem` و `CustomPartItem` کاردو
 */
export function convertTestBlumPartToKardo(part = {}, item = {}, index = 0, options = {}) {
  const cncBoringEnabled = Boolean(options?.cncBoringEnabled);
  const rawW = Number(part.width ?? item.width ?? 0);
  const rawH = part.edgeDeducted
    ? Number(part.height ?? part.length ?? item.height ?? 0)
    : Number(part.length ?? part.height ?? item.height ?? 0);
  const finishedWidth = Number(part.finishedWidth ?? rawW);
  const finishedHeight = Number(
    part.finishedHeight ?? (part.edgeDeducted ? (part.length ?? rawH) : rawH),
  );
  const cutWidth = rawW > 0 ? rawW : finishedWidth;
  const cutHeight = rawH > 0 ? rawH : finishedHeight;
  const thickness = Math.max(1, Number(part.thickness ?? item.thickness ?? 16));
  const itemQty = Math.max(1, Number(item.quantity) || 1);
  const count = Math.max(1, Math.round((Number(part.count) || 1) * itemQty));
  const id = String(part.id || `${item.id || 'studio'}-part-${index + 1}`);
  const materialLabel = String(part.material || item.material || part.materialId || 'ام‌دی‌اف ۱۶ میل');
  const materialId = String(part.materialId || item.materialId || (thickness <= 5 ? 'fiber_4' : 'white_16'));
  const edgeNorm = normalizeEdgesToKardoContract(part);
  const grain = mapGrainToKardo(part.grainDirection || part.grain, part.allowRotation);
  const effectiveHardwareScope = normalizeHardwareScope(
    part.hardwareScope ?? item.hardwareScope ?? options?.hardwareScope,
  );
  const omitWorkshopAssm =
    effectiveHardwareScope === 'NONE' ||
    effectiveHardwareScope === 'INSTALLER' ||
    effectiveHardwareScope === 'ON_SITE';
  const designSnapshot = translatePartToDesignSnapshot(part, item, {
    cncBoringEnabled,
    ...(effectiveHardwareScope ? { hardwareScope: effectiveHardwareScope } : {}),
  });
  const isDoor = Boolean(part.isDoor || item.itemType === 'door');
  const doorModelCode = String(part.doorModelCode || (isDoor ? item.doorModelCode : '') || '').trim();
  const ralCode = String(part.ralCode || (isDoor ? item.ralCode : '') || '').trim();
  const ralNameFa = String(part.ralNameFa || (isDoor ? item.ralNameFa : '') || '').trim();
  const colorAssignMode = String(
    part.colorAssignMode ||
      (isDoor ? item.colorAssignMode : '') ||
      (ralCode ? 'RAL' : 'UNASSIGNED'),
  );
  const routingEval = evaluatePartRouting({
    ...part,
    ...(effectiveHardwareScope ? { hardwareScope: effectiveHardwareScope } : {}),
    ...(omitWorkshopAssm ? { omitAssembly: true } : {}),
    ...(cncBoringEnabled ? {} : { holes: [] }),
    isDoor,
    doorModelCode: doorModelCode || undefined,
    cncOps: designSnapshot.cncOps,
  });
  const isCnc = Boolean(routingEval.hasCNC || doorModelCode || designSnapshot.cncOps.length > 0);
  const cncReasons = Array.isArray(part.cncReasons) && part.cncReasons.length > 0
    ? part.cncReasons
    : routingEval.cncReasons;
  const preserveExplicitOrder = Boolean(part.preserveExplicitOrder || routingEval.preserveExplicitOrder);
  const rawWorkflowSteps = Array.isArray(part.customWorkflowSteps) && part.customWorkflowSteps.length > 0
    ? (preserveExplicitOrder ? buildCanonicalWorkflowSteps(part.customWorkflowSteps) : part.customWorkflowSteps)
    : Array.isArray(part.productionRoute) && part.productionRoute.length > 0
      ? buildCanonicalWorkflowSteps(part.productionRoute)
      : routingEval.customWorkflowSteps;
  const customWorkflowSteps = omitWorkshopAssm
    ? rawWorkflowSteps.filter((st) => st.stationCode !== 'ASSM')
    : rawWorkflowSteps;
  const partKind = part.partKind === 'SUB_ASSEMBLY' ? 'SUB_ASSEMBLY' : 'COMPONENT';
  const materialRole = part.materialRole || undefined;
  const materialCostExempt =
    part.materialCostExempt !== undefined
      ? Boolean(part.materialCostExempt)
      : partKind === 'SUB_ASSEMBLY';
  const sheetNestable =
    part.sheetNestable !== undefined
      ? Boolean(part.sheetNestable)
      : partKind !== 'SUB_ASSEMBLY';
  const isBackFiber = part.role === 'back_panel' || materialId === 'fiber_4' || thickness <= 5;

  const noteSegments = [];
  if (part.notes) noteSegments.push(String(part.notes).trim());
  if (doorModelCode && !noteSegments.some((n) => n.includes(doorModelCode))) {
    noteSegments.push(`مدل: ${doorModelCode}`);
  }
  if (ralCode && !noteSegments.some((n) => n.includes(ralCode))) {
    noteSegments.push(`رنگ: ${ralCode}${ralNameFa ? ` (${ralNameFa})` : ''}`);
  }
  const mergedNotes = noteSegments.filter(Boolean).join(' | ') || undefined;

  const hasMiter45 = Boolean(
    part.hasMiter45 ||
    part.isMiter45 ||
    routingEval.profile?.features?.hasMiter45 ||
    (part.edgeJoints && Object.values(part.edgeJoints).includes('miter_45')),
  );
  const edgeJoints =
    part.edgeJoints && typeof part.edgeJoints === 'object' && Object.keys(part.edgeJoints).length > 0
      ? { ...part.edgeJoints }
      : undefined;

  const rawPart = {
    id,
    baseId: id,
    name: String(part.name || item.title || `قطعه ${index + 1}`),
    count,
    quantity: count,
    width: cutWidth,
    height: cutHeight,
    length: cutHeight,
    finishedWidth,
    finishedHeight,
    edgeDeducted: Boolean(part.edgeDeducted),
    deductedThickness: Number(part.deductedThickness ?? 0),
    thickness,
    material: materialLabel,
    rawMaterial: materialLabel,
    materialId,
    allowRotation: part.allowRotation !== undefined ? Boolean(part.allowRotation) : grain === 'NONE',
    grain,
    edges: edgeNorm.edges,
    edgeThickness: edgeNorm.maxThicknessMm || undefined,
    ...(Object.keys(edgeNorm.edgeThicknessBySide).length > 0
      ? { edgeThicknessBySide: edgeNorm.edgeThicknessBySide }
      : {}),
    isDoor,
    isCnc,
    hasMiter45,
    ...(edgeJoints ? { edgeJoints } : {}),
    cncOps: designSnapshot.cncOps,
    cncReasons,
    customWorkflowSteps,
    canonicalStationCodes: customWorkflowSteps.map((s) => s.stationCode),
    ...(preserveExplicitOrder ? { preserveExplicitOrder: true } : {}),
    partKind,
    ...(materialRole ? { materialRole } : {}),
    sheetNestable,
    materialCostExempt,
    style: part.style || item.style,
    ...(doorModelCode ? { doorModelCode } : {}),
    ...(ralCode ? { ralCode } : {}),
    ...(ralNameFa ? { ralNameFa } : {}),
    colorAssignMode,
    notes: mergedNotes,
    role: part.role,
    designPartKey: designSnapshot.partKey,
    designInstanceId: designSnapshot.designInstanceId,
    designSnapshot,
    ...(Array.isArray(part.pieceBarcodes) ? { pieceBarcodes: [...part.pieceBarcodes] } : {}),
  };

  // آیتم‌های استاندارد متریال‌محور باید price=0 داشته باشند تا در Step 3 دوباره‌شماری نشوند
  const isBespokeSurcharge = Boolean(part.isBespokeSurcharge && Number(part.price) > 0);
  const customUnit = {
    id,
    name: rawPart.name,
    partType: isDoor ? 'DOOR' : isBackFiber ? 'BACK' : 'CARCASS',
    lengthMm: Math.round(finishedHeight || cutHeight),
    widthMm: Math.round(finishedWidth || cutWidth),
    thicknessMm: thickness,
    count,
    price: isBespokeSurcharge ? Number(part.price) : 0,
    material: materialLabel,
    rawMaterial: materialLabel,
    materialId,
    grain,
    edgeL1: edgeNorm.edgeL1,
    edgeL2: edgeNorm.edgeL2,
    edgeW1: edgeNorm.edgeW1,
    edgeW2: edgeNorm.edgeW2,
    edgeThicknessBySide: edgeNorm.edgeThicknessBySide,
    isDoor,
    isCnc,
    hasMiter45,
    ...(edgeJoints ? { edgeJoints } : {}),
    cncOps: designSnapshot.cncOps,
    cncReasons,
    customWorkflowSteps,
    canonicalStationCodes: customWorkflowSteps.map((s) => s.stationCode),
    ...(preserveExplicitOrder ? { preserveExplicitOrder: true } : {}),
    partKind,
    ...(materialRole ? { materialRole } : {}),
    materialCostExempt,
    ...(doorModelCode ? { doorModelCode } : {}),
    ...(ralCode ? { ralCode } : {}),
    ...(ralNameFa ? { ralNameFa } : {}),
    colorAssignMode,
    notes: mergedNotes,
    ignoreSectionRun: true,
    sheetNestable,
    designPartKey: designSnapshot.partKey,
    designInstanceId: designSnapshot.designInstanceId,
    designWorkFace: designSnapshot.workFace,
    designOps: designSnapshot.cncOps,
    designRoute: designSnapshot.route,
    designStatus: designSnapshot.readiness.production,
    designSnapshot,
  };

  return { rawPart, customUnit };
}

/**
 * نگاشت قطعات دریافتی از `KARDO_STEP2_INIT` (ویزارد کاردو) به ساختار داخلی استودیو
 * با حفظ دقیق `doorModelCode`، `ralCode`، `ralNameFa`، `colorAssignMode` و `color`
 */
export function mapIncomingKardoPartsToStudioParts(incomingParts = [], materials = {}) {
  if (!Array.isArray(incomingParts) || incomingParts.length === 0) return [];
  return incomingParts.map((p, idx) => {
    const snap = p?.designSnapshot && typeof p.designSnapshot === 'object' ? p.designSnapshot : null;
    const snapParams = snap?.params && typeof snap.params === 'object' ? snap.params : null;
    const doorModelCode = String(p?.doorModelCode || snapParams?.doorModelCode || '').trim();
    const ralCode = String(p?.ralCode || snapParams?.ralCode || '').trim();
    const ralNameFa = String(p?.ralNameFa || snapParams?.ralNameFa || '').trim();
    const colorAssignMode = String(
      p?.colorAssignMode ||
        snapParams?.colorAssignMode ||
        (ralCode ? 'RAL' : 'UNASSIGNED'),
    );
    const color = String(p?.color || snap?.material?.displayColor || '').trim();
    const style = p?.style || snapParams?.style || undefined;
    const isDoor = Boolean(p?.isDoor || p?.partType === 'DOOR');
    const isCnc = Boolean(
      p?.isCnc || doorModelCode || (Array.isArray(snap?.cncOps) && snap.cncOps.length > 0),
    );

    return {
      id: p?.id || `kardo-init-${idx + 1}`,
      name: p?.name || `قطعه ${idx + 1}`,
      width: Number(p?.finishedWidth ?? p?.widthMm ?? p?.width ?? 100),
      height: Number(p?.finishedHeight ?? p?.lengthMm ?? p?.length ?? p?.height ?? 100),
      length: Number(p?.finishedHeight ?? p?.lengthMm ?? p?.length ?? p?.height ?? 100),
      thickness: Number(p?.thicknessMm ?? p?.thickness ?? 16),
      count: Math.max(1, Number(p?.count ?? p?.quantity ?? 1)),
      material: p?.material || materials?.bodyMaterial || 'ام‌دی‌اف ۱۶ میل',
      materialId: p?.materialId || 'white_16',
      edges: normalizeEdgesFromKardoContract(p),
      isDoor,
      isCnc,
      style,
      ...(doorModelCode ? { doorModelCode } : {}),
      ...(ralCode ? { ralCode } : {}),
      ...(ralNameFa ? { ralNameFa } : {}),
      colorAssignMode,
      ...(color ? { color } : {}),
      notes: p?.notes || '',
      allowRotation:
        p?.allowRotation !== undefined
          ? Boolean(p.allowRotation)
          : p?.grain !== 'VERTICAL' && p?.grain !== 'HORIZONTAL',
      grainDirection:
        p?.grain === 'HORIZONTAL' ? 'horizontal' : p?.grain === 'VERTICAL' ? 'vertical' : undefined,
    };
  });
}

function serializeLockedPlacement(p, defaultMatId, pieceCounters, usedPieceIndicesByBase) {
  const matId = String(p.materialId || defaultMatId || 'white_16');
  const baseId = p.baseId
    ? String(p.baseId)
    : p.partId
      ? String(p.partId)
      : p.id
        ? String(p.id)
        : null;
  const partId = p.partId ? String(p.partId) : baseId;
  const width = Math.round(Number(p.width) || 0);
  const height = Math.round(Number(p.height) || 0);
  const finishedWidth = Math.round(
    Number(p.finishedWidth ?? p.originalWidth ?? (p.rotated ? p.height : p.width)) || width,
  );
  const finishedHeight = Math.round(
    Number(p.finishedHeight ?? p.originalHeight ?? (p.rotated ? p.width : p.height)) || height,
  );

  const counterKey = baseId || `${matId}::${String(p.name || '')}::${finishedWidth}x${finishedHeight}`;
  let usedSet = usedPieceIndicesByBase.get(counterKey);
  if (!usedSet) {
    usedSet = new Set();
    usedPieceIndicesByBase.set(counterKey, usedSet);
  }
  const explicitIdx = Number(p.pieceIndex);
  let pieceIndex;
  if (Number.isInteger(explicitIdx) && explicitIdx > 0 && !usedSet.has(explicitIdx)) {
    pieceIndex = explicitIdx;
  } else {
    let nextIdx = (pieceCounters.get(counterKey) || 0) + 1;
    while (usedSet.has(nextIdx)) nextIdx += 1;
    pieceIndex = nextIdx;
  }
  usedSet.add(pieceIndex);
  pieceCounters.set(counterKey, Math.max(pieceCounters.get(counterKey) || 0, pieceIndex));

  const workflow =
    Array.isArray(p.workflow) && p.workflow.length > 0
      ? p.workflow.map((s) => (s && typeof s === 'object' ? { ...s } : s))
      : Array.isArray(p.customWorkflowSteps) && p.customWorkflowSteps.length > 0
        ? p.customWorkflowSteps.map((s) => (s && typeof s === 'object' ? { ...s } : s))
        : Array.isArray(p.productionRoute) && p.productionRoute.length > 0
          ? buildCanonicalWorkflowSteps(p.productionRoute)
          : undefined;

  const canonicalStationCodes =
    Array.isArray(p.canonicalStationCodes) && p.canonicalStationCodes.length > 0
      ? p.canonicalStationCodes.map(String)
      : Array.isArray(workflow) && workflow.length > 0
        ? workflow.map((s) => s?.stationCode).filter(Boolean)
        : undefined;

  const edges = Array.isArray(p.edges)
    ? p.edges.map((e) => (e && typeof e === 'object' ? { ...e } : e))
    : p.edges && typeof p.edges === 'object'
      ? { ...p.edges }
      : undefined;

  const cncReasons = Array.isArray(p.cncReasons) ? p.cncReasons.map(String) : [];
  const isDoor = Boolean(p.isDoor);
  const isCnc = Boolean(p.isCnc ?? p.hasCNC ?? cncReasons.length > 0);

  return {
    id: p.id || (baseId ? `${baseId}-${pieceIndex}` : null),
    partId,
    baseId,
    pieceIndex,
    name: String(p.name || ''),
    x: Math.round(Number(p.x) || 0),
    y: Math.round(Number(p.y) || 0),
    width,
    height,
    finishedWidth,
    finishedHeight,
    rotated: Boolean(p.rotated),
    materialId: matId,
    ...(p.material ? { material: String(p.material) } : {}),
    ...(Number(p.thickness) > 0 ? { thickness: Number(p.thickness) } : {}),
    ...(edges !== undefined ? { edges } : {}),
    ...(workflow ? { workflow } : {}),
    ...(canonicalStationCodes ? { canonicalStationCodes } : {}),
    isDoor,
    isCnc,
    cncReasons,
    ...(p.color ? { color: String(p.color) } : {}),
    ...(p.allowRotation !== undefined ? { allowRotation: Boolean(p.allowRotation) } : {}),
    ...(p.notes ? { notes: String(p.notes) } : {}),
    ...(p.barcode ? { barcode: String(p.barcode) } : {}),
    ...(p.designSnapshot ? { designSnapshot: p.designSnapshot } : {}),
  };
}

/**
 * ساخت نقشه برش واحد قفل‌شده (LockedNestingPlanV1) برای ارسال به کاردو ERP
 */
export function buildLockedNestingPlan(nestingResult = null, sawStateOverride = null) {
  if (!nestingResult || typeof nestingResult !== 'object') return null;

  const flatSheets = [];
  let runningSheetNum = 0;
  const pieceCounters = new Map();
  const usedPieceIndicesByBase = new Map();

  if (Array.isArray(nestingResult.groups) && nestingResult.groups.length > 0) {
    nestingResult.groups.forEach((grp) => {
      const matId = String(grp.materialId || grp.material || 'white_16');
      const matLabel = String(grp.label || matId);
      const thk = Number(grp.thickness) || 16;
      (grp.sheets || []).forEach((sh) => {
        runningSheetNum += 1;
        const sheetW = Math.round(Number(sh.width ?? sh.widthMm ?? grp.sheetWidth) || 2440);
        const sheetH = Math.round(Number(sh.height ?? sh.heightMm ?? grp.sheetHeight) || 1220);
        const rawSheetParts = Array.isArray(sh.parts)
          ? sh.parts
          : Array.isArray(sh.placements)
            ? sh.placements
            : [];
        flatSheets.push({
          sheetNumber: Number(sh.sheetNumber) || runningSheetNum,
          materialId: matId,
          materialName: matLabel,
          materialLabel: matLabel,
          thicknessMm: thk,
          width: sheetW,
          height: sheetH,
          widthMm: sheetW,
          heightMm: sheetH,
          isOffcut: Boolean(sh.isOffcut),
          ...(sh.offcutId ? { offcutId: String(sh.offcutId) } : {}),
          efficiency: Number(sh.efficiency) || 0,
          parts: rawSheetParts.map((p) =>
            serializeLockedPlacement(p, matId, pieceCounters, usedPieceIndicesByBase),
          ),
          offcuts: Array.isArray(sh.offcuts)
            ? sh.offcuts.map((o) => ({
                code: o.code || null,
                x: Math.round(Number(o.x) || 0),
                y: Math.round(Number(o.y) || 0),
                width: Math.round(Number(o.width) || 0),
                height: Math.round(Number(o.height) || 0),
              }))
            : [],
        });
      });
    });
  } else if (Array.isArray(nestingResult.sheets) && nestingResult.sheets.length > 0) {
    nestingResult.sheets.forEach((sh, idx) => {
      const matId = String(sh.materialId || 'white_16');
      const matLabel = String(sh.materialName || sh.materialLabel || matId);
      const sheetW = Math.round(Number(sh.width ?? sh.widthMm) || 2440);
      const sheetH = Math.round(Number(sh.height ?? sh.heightMm) || 1220);
      const rawSheetParts = Array.isArray(sh.parts)
        ? sh.parts
        : Array.isArray(sh.placements)
          ? sh.placements
          : [];
      flatSheets.push({
        sheetNumber: Number(sh.sheetNumber) || idx + 1,
        materialId: matId,
        materialName: matLabel,
        materialLabel: matLabel,
        thicknessMm: Number(sh.thicknessMm || sh.thickness) || 16,
        width: sheetW,
        height: sheetH,
        widthMm: sheetW,
        heightMm: sheetH,
        isOffcut: Boolean(sh.isOffcut),
        ...(sh.offcutId ? { offcutId: String(sh.offcutId) } : {}),
        efficiency: Number(sh.efficiency) || 0,
        parts: rawSheetParts.map((p) =>
          serializeLockedPlacement(p, matId, pieceCounters, usedPieceIndicesByBase),
        ),
        offcuts: Array.isArray(sh.offcuts)
          ? sh.offcuts.map((o) => ({
              code: o.code || null,
              x: Math.round(Number(o.x) || 0),
              y: Math.round(Number(o.y) || 0),
              width: Math.round(Number(o.width) || 0),
              height: Math.round(Number(o.height) || 0),
            }))
          : [],
      });
    });
  }

  if (flatSheets.length === 0) return null;

  const saw = sawStateOverride || nestingResult.sawState || {};
  const firstSheet = flatSheets[0];

  return {
    version: 1,
    lockedAt: String(nestingResult.lockedAt || new Date().toISOString()),
    source: 'studio_3d',
    sawState: {
      sheetWidthMm: Math.round(Number(saw.sheetWidthMm ?? saw.sheetWidth ?? firstSheet.widthMm) || 2440),
      sheetHeightMm: Math.round(Number(saw.sheetHeightMm ?? saw.sheetHeight ?? firstSheet.heightMm) || 1220),
      kerfMm: Number(saw.kerfMm ?? saw.kerf ?? 4),
      trimMm: Number(saw.trimMm ?? saw.trim ?? 10),
      deductPvc: Boolean(saw.deductPvc ?? true),
    },
    sheets: flatSheets,
  };
}

/**
 * ساخت پی‌لود کامل Step 2 برای ارسال از طریق `KARDO_STEP2_SYNC` / `KARDO_STEP2_COMMIT`
 */
export function buildKardoStep2Payload(storeState = {}, options = {}) {
  const orderList = Array.isArray(storeState.orderList) ? storeState.orderList : [];
  const quickEntryParts = Array.isArray(storeState.quickEntryParts) ? storeState.quickEntryParts : [];
  const wallUnits = Array.isArray(storeState.wallUnits) ? storeState.wallUnits : [];
  const roomConfig = storeState.roomConfig || {};
  const catalogs = storeState.catalogs || null;
  const nestingResult = storeState.nestingResult || null;
  const hardwareScope =
    normalizeHardwareScope(options.hardwareScope ?? storeState.hardwareScope ?? bridgeMemoryState.hardwareScope) ||
    'WORKSHOP';
  const hideHardware = hardwareScope === 'NONE';
  const cncBoringEnabled = Boolean(options.cncBoringEnabled ?? storeState.cncBoringEnabled ?? false);
  const storedUnit = normalizeCurrencyUnit(
    options.storedUnit || storeState.shopCurrency?.storedUnit || 'RIAL',
  );

  // اگر هنوز به orderList ثبت نشده ولی قطعات ورود سریع وجود دارد، در خروجی لحاظ کن
  const effectiveOrders =
    orderList.length > 0
      ? orderList
      : quickEntryParts.length > 0
        ? [{ id: 'quick_entry_batch', title: 'لیست قطعات', quantity: 1, parts: quickEntryParts }]
        : [];

  const parts = [];
  const customUnits = [];
  let cncOpsCount = 0;
  let pvcMetersRaw = 0;
  let hingesCount = 0;
  let bodyAreaSqm = 0;
  let doorAreaSqm = 0;
  let cncDoorAreaSqm = 0;
  let miter45Meters = 0;
  let linerMeters = 0;
  let steelStripMeters = 0;

  effectiveOrders.forEach((item) => {
    const itemParts = Array.isArray(item.parts) && item.parts.length > 0 ? item.parts : [item];
    itemParts.forEach((p, idx) => {
      const lengthMm = Number(p.finishedHeight ?? p.length ?? p.height ?? item.height ?? 0);
      const widthMm = Number(p.finishedWidth ?? p.width ?? item.width ?? 0);
      if (!(lengthMm > 0 && widthMm > 0)) return;
      const { rawPart, customUnit } = convertTestBlumPartToKardo(p, item, parts.length + idx, {
        cncBoringEnabled,
        hardwareScope,
      });
      parts.push(rawPart);
      customUnits.push(customUnit);

      if (
        customUnit.partKind === 'SUB_ASSEMBLY' ||
        customUnit.sheetNestable === false ||
        customUnit.materialCostExempt === true
      ) {
        return;
      }

      const qty = customUnit.count;
      cncOpsCount += rawPart.designSnapshot?.cncOps?.length || 0;
      const L = customUnit.lengthMm / 1000;
      const W = customUnit.widthMm / 1000;
      pvcMetersRaw +=
        ((customUnit.edgeL1 ? L : 0) +
          (customUnit.edgeL2 ? L : 0) +
          (customUnit.edgeW1 ? W : 0) +
          (customUnit.edgeW2 ? W : 0)) *
        qty;

      const area = (L * W) * qty;
      if (customUnit.isDoor) {
        doorAreaSqm += area;
        if (customUnit.isCnc) cncDoorAreaSqm += area;
        if (!hideHardware) {
          const explicitHinge = Number(p._hingeCount || 0);
          if (explicitHinge > 0) {
            hingesCount += explicitHinge * qty;
          } else {
            const maxDim = Math.max(customUnit.lengthMm, customUnit.widthMm);
            hingesCount += (maxDim > 2000 ? 5 : maxDim > 1500 ? 4 : maxDim > 1000 ? 3 : 2) * qty;
          }
        }
      } else if (customUnit.partType !== 'BACK') {
        bodyAreaSqm += area;
      }

      const partHasMiter45 =
        p.hasMiter45 === false
          ? Boolean(p.edgeJoints && Object.values(p.edgeJoints).includes('miter_45'))
          : Boolean(p.isMiter45 || p.hasMiter45 || p.notes?.includes('فارسی'));
      if (partHasMiter45) {
        miter45Meters += ((L * 2 + W * 2)) * qty;
      }
      if (p.hasLightLiner || p.hasLedGroove || p.notes?.includes('لاینر')) {
        linerMeters += L * qty;
      }
      if (p.hasSteelStrip || p.notes?.includes('استیل')) {
        steelStripMeters += L * qty;
      }
    });
  });

  // یکپارچه‌سازی تعداد لولا با buildHardwareLines برای جلوگیری از دوباره‌شماری
  const hardwareLines = hideHardware
    ? []
    : buildHardwareLines(effectiveOrders, catalogs, { currencyUnit: storedUnit }).map((hw) => ({
        code: String(hw.code || hw.hardwareId || hw.sku || ''),
        title: String(hw.name || ''),
        unit: String(hw.unit || 'عدد'),
        quantity: Number(hw.quantity) || 0,
        unitPriceStored: Number(hw.unitPrice) || 0,
      }));
  if (hideHardware) {
    hingesCount = 0;
  } else {
    const hwHingeSum = hardwareLines
      .filter((h) => h.code.toLowerCase().includes('hinge') || h.title.includes('لولا'))
      .reduce((sum, h) => sum + h.quantity, 0);
    if (hwHingeSum > 0) {
      hingesCount = hwHingeSum;
    }
  }

  // محاسبه تعداد ورق بدنه و درب از نتیجه نستینگ (در صورت وجود) یا برآورد مساحت
  let bodySheets = 0;
  let doorSheets = 0;
  const claimedOffcutIds = [];

  if (nestingResult && Array.isArray(nestingResult.groups) && nestingResult.groups.length > 0) {
    nestingResult.groups.forEach((grp) => {
      if (Array.isArray(grp.consumedOffcutIds)) {
        grp.consumedOffcutIds.forEach((id) => {
          if (id && !claimedOffcutIds.includes(id)) claimedOffcutIds.push(String(id));
        });
      }
      (grp.sheets || []).forEach((s) => {
        if (s?.isOffcut && s?.offcutId && !claimedOffcutIds.includes(String(s.offcutId))) {
          claimedOffcutIds.push(String(s.offcutId));
        }
      });
      const matId = String(grp.materialId || '').toLowerCase();
      if (matId.includes('fiber')) return;
      const newSheets = Number(grp.totalNewSheets ?? grp.newSheetsCount ?? grp.sheets?.length ?? 0);
      let grpDoorArea = 0;
      let grpBodyArea = 0;
      (grp.sheets || []).forEach((s) => {
        (s.parts || []).forEach((sp) => {
          const area = (Number(sp.width) || 0) * (Number(sp.height) || 0);
          if (sp.isDoor) grpDoorArea += area;
          else grpBodyArea += area;
        });
      });
      if (grpDoorArea > 0 && grpBodyArea === 0) {
        doorSheets += newSheets;
      } else if (grpBodyArea > 0 && grpDoorArea === 0) {
        bodySheets += newSheets;
      } else if (grpDoorArea + grpBodyArea > 0) {
        const doorShare = grpDoorArea / (grpDoorArea + grpBodyArea);
        const dSheets = Math.max(1, Math.round(newSheets * doorShare));
        doorSheets += dSheets;
        bodySheets += Math.max(0, newSheets - dSheets);
      } else {
        bodySheets += newSheets;
      }
    });
  } else {
    const sheetEffectiveArea = 2.977 * 0.8;
    if (bodyAreaSqm > 0) bodySheets = Math.max(1, Math.ceil(bodyAreaSqm / sheetEffectiveArea));
    if (doorAreaSqm > 0) doorSheets = Math.max(1, Math.ceil(doorAreaSqm / sheetEffectiveArea));
  }

  // خطوط خدمات CNC و کارگاهی اضافه (ادغام‌شونده بر اساس code در Step 3)
  const convToman = (v) => convertCurrencyAmount(v, 'TOMAN', storedUnit);
  const serviceLines = [];
  if (cncOpsCount > 0 && cncDoorAreaSqm > 0) {
    serviceLines.push({
      id: 'studio-svc-CNC',
      code: 'CNC',
      title: 'حکاکی و ماشین‌کاری CNC (کاردو دیزاین)',
      unit: 'm²',
      amount: convToman(190000),
      quantity: Number(cncDoorAreaSqm.toFixed(2)),
    });
  }
  if (miter45Meters > 0) {
    serviceLines.push({
      id: 'studio-svc-MITER45',
      code: 'MITER45',
      title: 'فارسی‌بر ۴۵ درجه لبه‌ها',
      unit: 'متر',
      amount: convToman(35000),
      quantity: Number(miter45Meters.toFixed(2)),
    });
  }
  if (linerMeters > 0) {
    serviceLines.push({
      id: 'studio-svc-LINER',
      code: 'LINER',
      title: 'شیار لاینر نوری توکار',
      unit: 'متر',
      amount: convToman(28000),
      quantity: Number(linerMeters.toFixed(2)),
    });
  }
  if (steelStripMeters > 0) {
    serviceLines.push({
      id: 'studio-svc-STEEL_STRIP',
      code: 'STEEL_STRIP',
      title: 'شیار و نصب نوار استیل',
      unit: 'متر',
      amount: convToman(32000),
      quantity: Number(steelStripMeters.toFixed(2)),
    });
  }

  let validationSummary = { blockers: 0, warnings: 0, issues: [] };
  try {
    const val = validateDesign({ wallUnits, room: roomConfig, orderList });
    validationSummary = {
      blockers: val.summary?.blockers || 0,
      warnings: val.summary?.warnings || 0,
      issues: Array.isArray(val.issues) ? val.issues : [],
    };
  } catch {
    // حفظ پایداری در تست‌های سبک بدون wallUnits
  }

  const lockedNestingPlan = buildLockedNestingPlan(
    nestingResult,
    options.sawState || storeState.sawState || nestingResult?.sawState || null,
  );

  return {
    ready: true,
    validationSummary,
    parts,
    customUnits,
    suggestedMetrics: {
      bodySheets,
      doorSheets,
      pvcMeters: Math.ceil(pvcMetersRaw),
      hingesCount,
      cncOpsCount,
      claimedOffcutIds,
    },
    serviceLines,
    hardwareLines,
    nestingResult: summarizeNestingResultForPersist(nestingResult),
    lockedNestingPlan,
    studioSnapshot: captureStudioSnapshot(storeState, options?.uiState || {}),
  };
}

/**
 * ایجاد کلاینت شنود و ارسال رویدادهای postMessage برای محیط iframe
 */
export function createKardoWizardBridgeClient({
  channel,
  targetWindow = typeof window !== 'undefined' ? window.parent : null,
  currentOrigin,
  onInit,
  onContextUpdate,
  onFullscreenChange,
  onError,
} = {}) {
  let verifiedParentOrigin =
    currentOrigin ||
    (typeof window !== 'undefined' && window.location ? window.location.origin : '');

  setRuntimeAuthProvider(() => ({
    token: bridgeMemoryState.authToken,
    baseUrl: bridgeMemoryState.apiBaseUrl,
    warehouseId: bridgeMemoryState.warehouseId,
  }));

  const post = (type, payload, allowBroadcastReady = false) => {
    if (!targetWindow || typeof targetWindow.postMessage !== 'function') return false;
    const originToUse =
      verifiedParentOrigin && verifiedParentOrigin !== 'null'
        ? verifiedParentOrigin
        : allowBroadcastReady
          ? '*'
          : null;
    if (!originToUse) return false;
    targetWindow.postMessage(
      {
        type,
        channel,
        payload,
      },
      originToUse,
    );
    return true;
  };

  const handleMessage = (event) => {
    if (!event) return;
    if (!targetWindow || event.source !== targetWindow) return;
    if (!isAllowedBridgeOrigin(event.origin, currentOrigin)) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.channel !== channel) return;
    if (event.origin && event.origin !== 'null') {
      verifiedParentOrigin = event.origin;
    }

    if (data.type === KARDO_BRIDGE_EVENTS.INIT) {
      setInMemoryBridgeAuth({
        channel,
        apiBaseUrl: data.payload?.apiBaseUrl || '',
        authToken: data.payload?.authToken || null,
        warehouseId: data.payload?.warehouseId || '',
        customer: data.payload?.customer || null,
        currency: data.payload?.currency || null,
        hardwareScope: data.payload?.hardwareScope,
        initialized: true,
      });
      if (typeof onInit === 'function') {
        try {
          onInit(data.payload || {});
        } catch (err) {
          if (typeof onError === 'function') onError(err);
          post(KARDO_BRIDGE_EVENTS.ERROR, { message: err?.message || 'خطا در مقداردهی اولیه گام ۲' });
        }
      }
      return;
    }

    if (data.type === KARDO_BRIDGE_EVENTS.CONTEXT_UPDATE) {
      setInMemoryBridgeAuth({
        apiBaseUrl: data.payload?.apiBaseUrl,
        authToken: data.payload?.authToken,
        warehouseId: data.payload?.warehouseId,
        customer: data.payload?.customer,
        currency: data.payload?.currency,
        ...(data.payload?.hardwareScope !== undefined ? { hardwareScope: data.payload.hardwareScope } : {}),
      });
      if (typeof onContextUpdate === 'function') {
        try {
          onContextUpdate(data.payload || {});
        } catch (err) {
          if (typeof onError === 'function') onError(err);
          post(KARDO_BRIDGE_EVENTS.ERROR, { message: err?.message || 'خطا در به‌روزرسانی زمینه سفارش' });
        }
      }
      return;
    }

    if (data.type === KARDO_BRIDGE_EVENTS.FULLSCREEN_STATE) {
      if (typeof onFullscreenChange === 'function') {
        try {
          onFullscreenChange(data.payload || {});
        } catch {
          // ignore fullscreen callback errors
        }
      }
    }
  };

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('message', handleMessage);
  }

  return {
    sendReady: (payload = { ready: true }) => post(KARDO_BRIDGE_EVENTS.READY, payload, true),
    sendSync: (payload) => post(KARDO_BRIDGE_EVENTS.SYNC, payload),
    sendCommit: (payload) => post(KARDO_BRIDGE_EVENTS.COMMIT, payload),
    sendToggleFullscreen: (payload = {}) => post(KARDO_BRIDGE_EVENTS.TOGGLE_FULLSCREEN, payload, true),
    sendError: (error) =>
      post(KARDO_BRIDGE_EVENTS.ERROR, {
        message: typeof error === 'string' ? error : error?.message || 'خطای نامشخص',
      }),
    handleMessage, // برای تست واحد مستقیم
    destroy: () => {
      setRuntimeAuthProvider(null);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('message', handleMessage);
      }
    },
  };
}
