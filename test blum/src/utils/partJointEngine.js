/**
 * موتور مهندسی ویرایش تک‌قطعه، اتصالات چوب (فارسی‌بر ۴۵° / اورلپ / کام و زبانه / مینی‌فیکس)
 * و افزودن قیدها و پایه‌های تقویتی (Master Carpentry Part & Joint Engine)
 */

import { evaluatePartRouting, getNextStation } from './workflowGenerator.js';
import { MATERIALS_CATALOG } from './materialsConfig.js';

export const EDGE_SIDES = [
  { id: 'T', labelFa: 'بالا (T)', shortFa: 'بالا' },
  { id: 'B', labelFa: 'پایین (B)', shortFa: 'پایین' },
  { id: 'L', labelFa: 'چپ (L)', shortFa: 'چپ' },
  { id: 'R', labelFa: 'راست (R)', shortFa: 'راست' },
];

export const EDGE_JOINT_TYPES = {
  butt: {
    id: 'butt',
    labelFa: 'ساده / لب‌به‌لب',
    shortFa: 'ساده',
    color: '#64748b',
    description: 'اتصال مستقیم استاندارد بدون برش زاویه‌ای',
  },
  miter_45: {
    id: 'miter_45',
    labelFa: 'فارسی‌بر ۴۵° و چسب',
    shortFa: '45° فارسی‌بر',
    color: '#f59e0b',
    description: 'پخ ۴۵ درجه روی لبه و اتصال با چسب (بدون نوار PVC)',
  },
  overlap_over: {
    id: 'overlap_over',
    labelFa: 'اورلپ / روکار روی قطعه مجاور',
    shortFa: 'اورلپ روکار',
    color: '#38bdf8',
    description: 'این قطعه دهانه کامل را می‌پوشاند و روی قطعه مجاور می‌نشیند',
  },
  overlap_under: {
    id: 'overlap_under',
    labelFa: 'زیرکار / توکار (کسر ضخامت)',
    shortFa: 'زیرکار',
    color: '#a78bfa',
    description: 'این قطعه زیر قطعه مجاور قرار می‌گیرد و ضخامت قطعه مقابل کسر می‌شود',
  },
  dado_groove: {
    id: 'dado_groove',
    labelFa: 'شیار / کام و زبانه CNC',
    shortFa: 'شیار CNC',
    color: '#8b5cf6',
    description: 'ایجاد شیار ۸ میلی‌متری CNC روی قطعه میزبان و ورود قطعه مقابل به داخل شیار',
  },
  minifix_dowel: {
    id: 'minifix_dowel',
    labelFa: 'الیت / مینی‌فیکس و دوبل CNC',
    shortFa: 'مینی‌فیکس',
    color: '#10b981',
    description: 'سوراخ‌کاری CNC بست الیت ⌀15mm و دوبل چوبی ⌀8mm روی لبه اتصال',
  },
};

export const REINFORCEMENT_PRESETS = [
  {
    id: 'stretcher_h',
    labelFa: 'قید مهار افقی / زیرصفحه',
    shortFa: 'قید مهار زیرصفحه',
    description: 'قید استحکام عرضی ۱۰۰ میل زیر صفحه یا بین دیواره‌ها',
  },
  {
    id: 'brace_v',
    labelFa: 'قید تقویتی عمودی / دیواره میانی',
    shortFa: 'دیواره میانی',
    description: 'دیواره جداکننده و تحمل بار عمودی داخل یونیت یا زیر میز',
  },
  {
    id: 'corner_gusset',
    labelFa: 'لچکی / نبشی تقویتی گوشه ۴۵°',
    shortFa: 'لچکی گوشه ۴۵°',
    description: 'نبشی سه‌گوش ۱۸۰×۱۸۰ فارسی‌بر ۴۵° برای مهار زاویه قائمه',
  },
  {
    id: 'double_up_panel',
    labelFa: 'دوبل‌کردن ضخامت صفحه/پایه به ۳۶ میل',
    shortFa: 'دوبل ۳۶ میل',
    description: 'افزودن لایه دوبل‌کاری و پرس چسب برای ضخامت ۳۶ میلی‌متر',
  },
  {
    id: 'mitered_box_leg_2',
    labelFa: 'پایه ال فارسی‌بر ۴۵° (۲ تکه چسب‌خورده)',
    shortFa: 'پایه ال ۴۵°',
    description: '۲ پنل پایه عمودبرهم با فارسی‌بر ۴۵° لبه مشترک و چسب',
  },
  {
    id: 'mitered_box_leg_4',
    labelFa: 'پایه ستونی جعبه‌ای فارسی‌بر ۴۵° (۴ تکه)',
    shortFa: 'پایه ستونی ۴۵°',
    description: '۴ پنل ستون باکس کامل با فارسی‌بر ۴۵° دو لبه چپ و راست و چسب',
  },
  {
    id: 'custom_wood_part',
    labelFa: 'قطعه چوب سفارشی دلخواه',
    shortFa: 'قطعه سفارشی',
    description: 'افزودن قطعه آزاد با ابعاد، ضخامت، متریال و نوار دلخواه',
  },
];

function normalizeEdgeSide(side) {
  const s = String(side || 'T').trim().toUpperCase();
  if (s === 'TOP' || s === 'W1' || s === 'T') return 'T';
  if (s === 'BOTTOM' || s === 'W2' || s === 'B') return 'B';
  if (s === 'LEFT' || s === 'L1' || s === 'L') return 'L';
  if (s === 'RIGHT' || s === 'L2' || s === 'R') return 'R';
  return 'T';
}

export function normalizeEdgesArray(edges) {
  if (Array.isArray(edges)) {
    const bySide = new Map();
    edges.forEach((e) => {
      if (!e) return;
      const side = normalizeEdgeSide(e.side);
      const rawLabel = String(e.bandLabel || '').trim();
      const numThk = Number(e.thickness);
      const isEmptyLabel = !rawLabel || rawLabel === '0' || rawLabel === 'ندارد' || rawLabel.toLowerCase() === 'none';
      if (isEmptyLabel && !(Number.isFinite(numThk) && numThk > 0)) return;
      const thk = Number.isFinite(numThk) && numThk > 0 ? numThk : (rawLabel.includes('۲') || rawLabel.includes('2') ? 2 : 1);
      const label = isEmptyLabel ? (thk >= 2 ? 'PVC ۲میل' : 'PVC ۱میل') : rawLabel;
      bySide.set(side, { side, bandLabel: label, thickness: thk });
    });
    return [...bySide.values()];
  }
  if (edges && typeof edges === 'object') {
    const out = [];
    const map = [
      ['T', edges.top ?? edges.T ?? edges.W1],
      ['B', edges.bottom ?? edges.B ?? edges.W2],
      ['L', edges.left ?? edges.L ?? edges.L1],
      ['R', edges.right ?? edges.R ?? edges.L2],
    ];
    map.forEach(([side, val]) => {
      if (!val || val === 0 || val === '0' || val === 'ندارد' || String(val).trim().toLowerCase() === 'none') return;
      if (typeof val === 'number') {
        if (!Number.isFinite(val) || val <= 0) return;
        const thk = val >= 2 ? val : 1;
        out.push({ side, bandLabel: thk >= 2 ? 'PVC ۲میل' : 'PVC ۱میل', thickness: thk });
        return;
      }
      if (typeof val === 'boolean') {
        out.push({ side, bandLabel: 'PVC ۱میل', thickness: 1 });
        return;
      }
      if (typeof val === 'object') {
        const rawLbl = String(val.bandLabel || val.label || '').trim();
        const numThk = Number(val.thickness ?? val.mm);
        const isEmpty = !rawLbl || rawLbl === '0' || rawLbl === 'ندارد' || rawLbl.toLowerCase() === 'none';
        if (isEmpty && !(Number.isFinite(numThk) && numThk > 0)) return;
        const thk = Number.isFinite(numThk) && numThk > 0 ? numThk : (rawLbl.includes('۲') || rawLbl.includes('2') ? 2 : 1);
        out.push({ side, bandLabel: isEmpty ? (thk >= 2 ? 'PVC ۲میل' : 'PVC ۱میل') : rawLbl, thickness: thk });
        return;
      }
      const str = String(val).trim();
      if (!str || str === '0' || str === 'ندارد' || str.toLowerCase() === 'none') return;
      const parsedNum = Number(str);
      if (Number.isFinite(parsedNum) && parsedNum > 0) {
        const thk = parsedNum >= 2 ? parsedNum : 1;
        out.push({ side, bandLabel: thk >= 2 ? 'PVC ۲میل' : 'PVC ۱میل', thickness: thk });
        return;
      }
      const thk = str.includes('۲') || str.includes('2') ? 2 : 1;
      out.push({ side, bandLabel: str, thickness: thk });
    });
    return out;
  }
  return [];
}

function normalizeEdgeJoints(edgeJoints = {}) {
  const out = {};
  if (!edgeJoints || typeof edgeJoints !== 'object') return out;
  ['T', 'B', 'L', 'R'].forEach((s) => {
    const v = edgeJoints[s];
    if (v && EDGE_JOINT_TYPES[v]) {
      out[s] = v;
    }
  });
  return out;
}

const AUTO_JOINT_NOTE_PREFIXES = [
  /^اتصال فارسی‌بر ۴۵°/,
  /^اورلپ/,
  /^زیرکار(?:ِ|\s)/,
  /^شیار CNC/,
  /^ورود \+.*داخل شیار/,
  /^سوراخ‌کاری الیت/,
  /^مینی‌فیکس/,
];

function stripAutoJointNotes(existingNote, edgeSideFa, partnerName = '') {
  const raw = String(existingNote || '').trim();
  if (!raw) return '';
  const edgeTag = `(لبه ${edgeSideFa})`;
  const partnerTag = partnerName ? `«${partnerName}»` : '';
  const kept = raw
    .split(/\s*•\s*/)
    .map((seg) => seg.trim())
    .filter(Boolean)
    .filter((seg) => {
      const isAutoJoint = AUTO_JOINT_NOTE_PREFIXES.some((re) => re.test(seg));
      if (!isAutoJoint) return true;
      if (seg.includes(edgeTag)) return false;
      const hasAnyEdgeTag = /\(لبه [^)]+\)/.test(seg);
      if (!hasAnyEdgeTag && partnerTag && seg.includes(partnerTag)) return false;
      return true;
    });
  return kept.join(' • ');
}

function appendNote(existingNote, segment) {
  const cleanSeg = String(segment || '').trim();
  if (!cleanSeg) return String(existingNote || '').trim();
  const base = String(existingNote || '').trim();
  if (!base) return cleanSeg;
  if (base.includes(cleanSeg)) return base;
  return `${base} • ${cleanSeg}`;
}

function resolveMaterialLabel(materialId, fallbackLabel, catalogs = null) {
  if (!materialId) return fallbackLabel || '';
  const fromCatalog = catalogs?.materials?.find((m) => m.id === materialId);
  if (fromCatalog?.label) return fromCatalog.label;
  const fromDefault = MATERIALS_CATALOG[materialId];
  if (fromDefault?.label) return fromDefault.label;
  return fallbackLabel || materialId;
}

/**
 * ویرایش کامل یک قطعه چوب و بازمحاسبه قطعی ویژگی‌های CNC، نوار PVC و مسیر تولید کارگاهی
 */
export function applyPartEdit(part = {}, patch = {}, catalogs = null) {
  const prevEdges = normalizeEdgesArray(part.edges);
  const nextEdgesRaw = patch.edges !== undefined ? normalizeEdgesArray(patch.edges) : prevEdges;
  const prevJoints = normalizeEdgeJoints(part.edgeJoints);
  const nextJoints = patch.edgeJoints !== undefined
    ? normalizeEdgeJoints({ ...prevJoints, ...patch.edgeJoints })
    : prevJoints;

  // حذف خودکار نوار PVC روی هر لبه‌ای که فارسی‌بر ۴۵° دارد (چون لبه ۴۵ درجه چسب می‌خورد)
  const miterSides = new Set(
    Object.entries(nextJoints)
      .filter(([, jt]) => jt === 'miter_45')
      .map(([side]) => side),
  );
  const cleanedEdges = nextEdgesRaw.filter((e) => !miterSides.has(normalizeEdgeSide(e.side)));

  const lengthVal = patch.length !== undefined
    ? Math.max(20, Math.round(Number(patch.length) * 10) / 10)
    : Number(part.length ?? part.height ?? 100);
  const widthVal = patch.width !== undefined
    ? Math.max(20, Math.round(Number(patch.width) * 10) / 10)
    : Number(part.width ?? 100);
  const thicknessVal = patch.thickness !== undefined
    ? Math.max(3, Math.round(Number(patch.thickness) * 10) / 10)
    : Number(part.thickness ?? 18);
  const countVal = patch.count !== undefined
    ? Math.max(1, Math.round(Number(patch.count) || 1))
    : Math.max(1, Math.round(Number(part.count) || 1));

  const nextMaterialId = patch.materialId !== undefined ? patch.materialId : (part.materialId || 'white_16');
  const nextMaterialLabel = patch.material !== undefined
    ? patch.material
    : resolveMaterialLabel(nextMaterialId, part.material, catalogs);

  const nextFinishId = patch.finishId !== undefined ? (patch.finishId || null) : (part.finishId ?? null);
  const nextRequiresVeneerPress =
    patch.requiresVeneerPress !== undefined
      ? Boolean(patch.requiresVeneerPress)
      : Boolean(
          part.requiresVeneerPress ||
          String(nextFinishId || '').toLowerCase().includes('veneer_press'),
        );

  const nextHoles = patch.holes !== undefined ? (Array.isArray(patch.holes) ? patch.holes : []) : (Array.isArray(part.holes) ? part.holes : []);
  const nextGrooves = patch.grooves !== undefined ? (Array.isArray(patch.grooves) ? patch.grooves : []) : (Array.isArray(part.grooves) ? part.grooves : []);
  const nextPockets = patch.pockets !== undefined ? (Array.isArray(patch.pockets) ? patch.pockets : []) : (Array.isArray(part.pockets) ? part.pockets : []);

  const hasMiterFromJoints = miterSides.size > 0;
  const nextHasMiter45 =
    patch.hasMiter45 !== undefined
      ? Boolean(patch.hasMiter45) || hasMiterFromJoints
      : patch.edgeJoints !== undefined
        ? hasMiterFromJoints
        : Boolean(part.hasMiter45 || part.isMiter45 || hasMiterFromJoints);

  const nextNotes = patch.notes !== undefined ? String(patch.notes) : (part.notes || '');
  const nextRole =
    patch.role !== undefined
      ? patch.role
      : thicknessVal <= 4 && nextMaterialId === 'fiber_4'
        ? 'back_panel'
        : part.role;

  // حذف فیلدهای مشتق‌شدهٔ قبلی تا evaluatePartRouting کاملاً تازه و بدون اثر مانده محاسبه کند
  const draft = {
    ...part,
    ...patch,
    name: patch.name !== undefined ? String(patch.name).trim() || part.name || 'قطعه' : (part.name || 'قطعه'),
    length: lengthVal,
    height: lengthVal,
    width: widthVal,
    thickness: thicknessVal,
    count: countVal,
    materialId: nextMaterialId,
    material: nextMaterialLabel,
    role: nextRole,
    finishId: nextFinishId,
    requiresVeneerPress: nextRequiresVeneerPress,
    allowRotation: patch.allowRotation !== undefined ? Boolean(patch.allowRotation) : (part.allowRotation ?? true),
    edges: cleanedEdges,
    edgeJoints: nextJoints,
    pvc2mm: cleanedEdges.some((e) => (e.thickness || 1) >= 2 || String(e.bandLabel || '').includes('۲') || String(e.bandLabel || '').includes('2')),
    pvc1mm: cleanedEdges.some((e) => (e.thickness || 1) < 2 && !String(e.bandLabel || '').includes('۲') && !String(e.bandLabel || '').includes('2')),
    skipPvc: cleanedEdges.length === 0,
    holes: nextHoles,
    grooves: nextGrooves,
    pockets: nextPockets,
    cncBoring: nextHoles.length > 0 ? true : (patch.holes !== undefined ? Boolean(patch.cncBoring) : Boolean(patch.cncBoring ?? part.cncBoring)),
    hasMiter45: nextHasMiter45,
    isMiter45: nextHasMiter45,
    notes: nextNotes,
  };

  // پاک‌سازی کش‌های قدیمی مسیر تا بازمحاسبه قطعی باشد
  delete draft.features;
  delete draft.cncReasons;
  delete draft.materialType;
  delete draft.finish;
  if (patch.isCnc === undefined) {
    delete draft.isCnc;
    delete draft.hasCNC;
  }

  const evalRes = evaluatePartRouting(draft);

  return {
    ...draft,
    role: evalRes.profile.role,
    hasCNC: evalRes.hasCNC,
    isCnc: evalRes.hasCNC,
    cncReasons: evalRes.cncReasons,
    canonicalStationCodes: evalRes.canonicalStationCodes,
    productionRoute: evalRes.route,
    nextStation: getNextStation(evalRes.route),
    features: evalRes.profile.features,
  };
}

function findPartIndex(parts, keyOrIndex) {
  if (!Array.isArray(parts)) return -1;
  if (typeof keyOrIndex === 'number' && Number.isInteger(keyOrIndex)) {
    return keyOrIndex >= 0 && keyOrIndex < parts.length ? keyOrIndex : -1;
  }
  const keyStr = String(keyOrIndex ?? '');
  if (/^\d+$/.test(keyStr)) {
    const idx = Number(keyStr);
    if (idx >= 0 && idx < parts.length) return idx;
  }
  return parts.findIndex((p) => p && (String(p.id || '') === keyStr || String(p.name || '') === keyStr));
}

function dimKeyForEdge(edge) {
  return edge === 'T' || edge === 'B' ? 'length' : 'width';
}

/**
 * بازگرداندن ایمن کسورات اورلپ یا افزایش شیار روی یک لبهٔ مشخص (جلوگیری از کسر/افزایش مضاعف)
 */
function restoreEdgeDimensionDelta(part, edge) {
  const dimKey = dimKeyForEdge(edge);
  const prevDeductMap = { ...(part.overlapDeductedByEdge || {}) };
  const prevExtMap = { ...(part.grooveExtensionByEdge || {}) };
  let dimVal = Number(part[dimKey] ?? (dimKey === 'length' ? part.height : part.width) ?? 100);

  if (prevDeductMap[edge]) {
    dimVal += Number(prevDeductMap[edge]) || 0;
    delete prevDeductMap[edge];
  }
  if (prevExtMap[edge]) {
    dimVal -= Number(prevExtMap[edge]) || 0;
    delete prevExtMap[edge];
  }

  const totalDeduct = Object.values(prevDeductMap).reduce((s, v) => s + (Number(v) || 0), 0);
  const totalExt = Object.values(prevExtMap).reduce((s, v) => s + (Number(v) || 0), 0);

  const next = {
    ...part,
    [dimKey]: Math.max(20, Math.round(dimVal * 10) / 10),
    overlapDeductedByEdge: prevDeductMap,
    overlapDeductedMm: totalDeduct,
    grooveExtensionByEdge: prevExtMap,
    grooveExtensionMm: totalExt,
  };
  if (dimKey === 'length') next.height = next.length;
  return next;
}

function buildEdgeGroove(part, edge, grooveWidth, grooveDepth = 8, tag = 'dado') {
  const L = Number(part.length ?? part.height ?? 100);
  const W = Number(part.width ?? 100);
  const offset = Math.round(grooveWidth / 2) + 2;
  let path;
  if (edge === 'T') {
    path = [{ x: 0, y: Math.max(0, L - offset) }, { x: W, y: Math.max(0, L - offset) }];
  } else if (edge === 'B') {
    path = [{ x: 0, y: offset }, { x: W, y: offset }];
  } else if (edge === 'L') {
    path = [{ x: offset, y: 0 }, { x: offset, y: L }];
  } else {
    path = [{ x: Math.max(0, W - offset), y: 0 }, { x: Math.max(0, W - offset), y: L }];
  }
  return {
    id: `${tag}_${edge}`,
    label: 'شیار کام و زبانه CNC',
    type: 'GROOVE',
    face: 'FRONT',
    edge,
    path,
    width: Math.max(4, Math.round(grooveWidth)),
    depth: grooveDepth,
  };
}

function buildMinifixEdgeHoles(part, edge) {
  const L = Number(part.length ?? part.height ?? 100);
  const W = Number(part.width ?? 100);
  const isHorizontalEdge = edge === 'T' || edge === 'B';
  const span = isHorizontalEdge ? W : L;
  const insetA = Math.min(64, Math.round(span * 0.2));
  const insetB = Math.max(insetA + 32, Math.round(span - insetA));
  const positions = span >= 300 ? [insetA, insetB] : [Math.round(span / 2)];
  const holes = [];

  positions.forEach((pos, idx) => {
    const camOffset = 34;
    const dowelShift = 32;
    const camX = isHorizontalEdge
      ? pos
      : edge === 'L'
        ? camOffset
        : Math.max(15, W - camOffset);
    const camY = isHorizontalEdge
      ? edge === 'B'
        ? camOffset
        : Math.max(15, L - camOffset)
      : pos;
    const dowX = isHorizontalEdge
      ? Math.min(W - 15, pos + dowelShift)
      : edge === 'L'
        ? 10
        : Math.max(10, W - 10);
    const dowY = isHorizontalEdge
      ? edge === 'B'
        ? 10
        : Math.max(10, L - 10)
      : Math.min(L - 15, pos + dowelShift);

    holes.push(
      {
        id: `minifix_${edge}_${idx + 1}`,
        label: 'مینی‌فیکس ⌀15',
        edge,
        x: Math.round(camX),
        y: Math.round(camY),
        d: 15,
        depth: 13,
        fromSide: 'B',
      },
      {
        id: `dowel_${edge}_${idx + 1}`,
        label: 'دوبل ⌀8',
        edge,
        x: Math.round(dowX),
        y: Math.round(dowY),
        d: 8,
        depth: 12,
        fromSide: 'EDGE',
      },
    );
  });

  return holes;
}

/**
 * اعمال اتصال مهندسی بین دو قطعه (فارسی‌بر ۴۵°، اورلپ A روی B، اورلپ B روی A، شیار کام و زبانه، مینی‌فیکس و دوبل)
 */
export function applyJointBetweenParts(
  parts = [],
  { partKeyA, edgeA = 'T', partKeyB, edgeB = 'T', jointType = 'miter_45' } = {},
  catalogs = null,
) {
  const list = Array.isArray(parts) ? [...parts] : [];
  const idxA = findPartIndex(list, partKeyA);
  const idxB = findPartIndex(list, partKeyB);

  if (idxA < 0 || idxB < 0 || idxA === idxB) {
    return {
      parts: list,
      summaryFa: 'لطفاً دو قطعهٔ متفاوت برای اتصال انتخاب کنید.',
      deltaNoteFa: '',
    };
  }

  const sideA = normalizeEdgeSide(edgeA);
  const sideB = normalizeEdgeSide(edgeB);
  const sideFa = (s) => EDGE_SIDES.find((e) => e.id === s)?.shortFa || s;

  // ابتدا هر کسر/افزایش قبلی روی همین دو لبه را بازگردانی کن تا هرگز کسر مضاعف رخ ندهد
  let pA = restoreEdgeDimensionDelta(list[idxA], sideA);
  let pB = restoreEdgeDimensionDelta(list[idxB], sideB);

  // حذف شیار/سوراخ‌های خودکار قبلی همین لبه پیش از اعمال اتصال جدید
  const filterAutoEdgeGrooves = (arr, edge) =>
    (Array.isArray(arr) ? arr : []).filter((g) => g?.id !== `dado_${edge}`);
  const filterAutoEdgeHoles = (arr, edge) =>
    (Array.isArray(arr) ? arr : []).filter(
      (h) => !String(h?.id || '').startsWith(`minifix_${edge}_`) && !String(h?.id || '').startsWith(`dowel_${edge}_`),
    );

  pA = {
    ...pA,
    grooves: filterAutoEdgeGrooves(pA.grooves, sideA),
    holes: filterAutoEdgeHoles(pA.holes, sideA),
  };
  pB = {
    ...pB,
    grooves: filterAutoEdgeGrooves(pB.grooves, sideB),
    holes: filterAutoEdgeHoles(pB.holes, sideB),
  };

  // پاک‌سازی یادداشت‌های خودکار اتصال قبلی روی همین دو لبه پیش از ثبت اتصال جدید
  const cleanNotesA = stripAutoJointNotes(pA.notes, sideFa(sideA), pB.name);
  const cleanNotesB = stripAutoJointNotes(pB.notes, sideFa(sideB), pA.name);

  let summaryFa = '';
  let deltaNoteFa = '';

  if (jointType === 'miter_45') {
    const jointsA = { ...normalizeEdgeJoints(pA.edgeJoints), [sideA]: 'miter_45' };
    const jointsB = { ...normalizeEdgeJoints(pB.edgeJoints), [sideB]: 'miter_45' };
    pA = applyPartEdit(
      pA,
      {
        edgeJoints: jointsA,
        hasMiter45: Object.values(jointsA).includes('miter_45'),
        notes: appendNote(cleanNotesA, `اتصال فارسی‌بر ۴۵° + چسب به «${pB.name}» (لبه ${sideFa(sideA)})`),
      },
      catalogs,
    );
    pB = applyPartEdit(
      pB,
      {
        edgeJoints: jointsB,
        hasMiter45: Object.values(jointsB).includes('miter_45'),
        notes: appendNote(cleanNotesB, `اتصال فارسی‌بر ۴۵° + چسب به «${pA.name}» (لبه ${sideFa(sideB)})`),
      },
      catalogs,
    );
    summaryFa = `اتصال فارسی‌بر ۴۵° و چسب بین «${pA.name}» (${sideFa(sideA)}) و «${pB.name}» (${sideFa(sideB)}) ثبت شد.`;
    deltaNoteFa = 'نوار PVC لبه‌های فارسی‌بر حذف و ایستگاه CNC/۴۵° به مسیر هر دو قطعه اضافه شد.';
  } else if (jointType === 'overlap_a_over_b') {
    const deductMm = Math.max(1, Number(pA.thickness) || 18);
    const dimB = dimKeyForEdge(sideB);
    const nextDimB = Math.max(20, Math.round((Number(pB[dimB] ?? 100) - deductMm) * 10) / 10);
    const nextDeductMapB = { ...(pB.overlapDeductedByEdge || {}), [sideB]: deductMm };
    const totalDeductB = Object.values(nextDeductMapB).reduce((s, v) => s + (Number(v) || 0), 0);

    const jointsA = { ...normalizeEdgeJoints(pA.edgeJoints), [sideA]: 'overlap_over' };
    const jointsB = { ...normalizeEdgeJoints(pB.edgeJoints), [sideB]: 'overlap_under' };

    pA = applyPartEdit(
      pA,
      {
        edgeJoints: jointsA,
        hasMiter45: Object.values(jointsA).includes('miter_45'),
        notes: appendNote(cleanNotesA, `اورلپ روکار روی «${pB.name}» (لبه ${sideFa(sideA)})`),
      },
      catalogs,
    );
    pB = applyPartEdit(
      pB,
      {
        [dimB]: nextDimB,
        overlapDeductedByEdge: nextDeductMapB,
        overlapDeductedMm: totalDeductB,
        edgeJoints: jointsB,
        hasMiter45: Object.values(jointsB).includes('miter_45'),
        notes: appendNote(cleanNotesB, `زیرکار «${pA.name}» (کسر ${deductMm}mm از ${dimB === 'length' ? 'طول' : 'عرض'} — لبه ${sideFa(sideB)})`),
      },
      catalogs,
    );
    summaryFa = `«${pA.name}» به صورت روکار روی «${pB.name}» قرار گرفت.`;
    deltaNoteFa = `${deductMm}mm از ${dimB === 'length' ? 'طول' : 'عرض'} «${pB.name}» کسر شد (ابعاد جدید: ${pB.length}×${pB.width}mm).`;
  } else if (jointType === 'overlap_b_over_a') {
    const deductMm = Math.max(1, Number(pB.thickness) || 18);
    const dimA = dimKeyForEdge(sideA);
    const nextDimA = Math.max(20, Math.round((Number(pA[dimA] ?? 100) - deductMm) * 10) / 10);
    const nextDeductMapA = { ...(pA.overlapDeductedByEdge || {}), [sideA]: deductMm };
    const totalDeductA = Object.values(nextDeductMapA).reduce((s, v) => s + (Number(v) || 0), 0);

    const jointsA = { ...normalizeEdgeJoints(pA.edgeJoints), [sideA]: 'overlap_under' };
    const jointsB = { ...normalizeEdgeJoints(pB.edgeJoints), [sideB]: 'overlap_over' };

    pA = applyPartEdit(
      pA,
      {
        [dimA]: nextDimA,
        overlapDeductedByEdge: nextDeductMapA,
        overlapDeductedMm: totalDeductA,
        edgeJoints: jointsA,
        hasMiter45: Object.values(jointsA).includes('miter_45'),
        notes: appendNote(cleanNotesA, `زیرکار «${pB.name}» (کسر ${deductMm}mm از ${dimA === 'length' ? 'طول' : 'عرض'} — لبه ${sideFa(sideA)})`),
      },
      catalogs,
    );
    pB = applyPartEdit(
      pB,
      {
        edgeJoints: jointsB,
        hasMiter45: Object.values(jointsB).includes('miter_45'),
        notes: appendNote(cleanNotesB, `اورلپ روکار روی «${pA.name}» (لبه ${sideFa(sideB)})`),
      },
      catalogs,
    );
    summaryFa = `«${pB.name}» به صورت روکار روی «${pA.name}» قرار گرفت.`;
    deltaNoteFa = `${deductMm}mm از ${dimA === 'length' ? 'طول' : 'عرض'} «${pA.name}» کسر شد (ابعاد جدید: ${pA.length}×${pA.width}mm).`;
  } else if (jointType === 'dado_groove') {
    const grooveDepth = 8;
    const grooveWidth = Math.max(4, Number(pB.thickness) || 18);
    const newGroove = buildEdgeGroove(pA, sideA, grooveWidth, grooveDepth, 'dado');
    const dimB = dimKeyForEdge(sideB);
    const nextDimB = Math.round((Number(pB[dimB] ?? 100) + grooveDepth) * 10) / 10;
    const nextExtMapB = { ...(pB.grooveExtensionByEdge || {}), [sideB]: grooveDepth };
    const totalExtB = Object.values(nextExtMapB).reduce((s, v) => s + (Number(v) || 0), 0);
    const jointsA = { ...normalizeEdgeJoints(pA.edgeJoints), [sideA]: 'dado_groove' };
    const jointsB = { ...normalizeEdgeJoints(pB.edgeJoints), [sideB]: 'dado_groove' };

    pA = applyPartEdit(
      pA,
      {
        grooves: [...(pA.grooves || []), newGroove],
        edgeJoints: jointsA,
        hasMiter45: Object.values(jointsA).includes('miter_45'),
        notes: appendNote(cleanNotesA, `شیار CNC عرض ${grooveWidth}×عمق ${grooveDepth}mm برای «${pB.name}» (لبه ${sideFa(sideA)})`),
      },
      catalogs,
    );
    pB = applyPartEdit(
      pB,
      {
        [dimB]: nextDimB,
        grooveExtensionByEdge: nextExtMapB,
        grooveExtensionMm: totalExtB,
        edgeJoints: jointsB,
        hasMiter45: Object.values(jointsB).includes('miter_45'),
        notes: appendNote(cleanNotesB, `ورود +${grooveDepth}mm داخل شیار «${pA.name}» (لبه ${sideFa(sideB)})`),
      },
      catalogs,
    );
    summaryFa = `اتصال شیار و کام‌وزبانه CNC بین «${pA.name}» و «${pB.name}» ثبت شد.`;
    deltaNoteFa = `شیار ${grooveWidth}×${grooveDepth}mm روی «${pA.name}» و +${grooveDepth}mm به ${dimB === 'length' ? 'طول' : 'عرض'} «${pB.name}» اضافه شد.`;
  } else if (jointType === 'minifix_dowel') {
    const holesA = buildMinifixEdgeHoles(pA, sideA);
    const holesB = buildMinifixEdgeHoles(pB, sideB);
    const jointsA = { ...normalizeEdgeJoints(pA.edgeJoints), [sideA]: 'minifix_dowel' };
    const jointsB = { ...normalizeEdgeJoints(pB.edgeJoints), [sideB]: 'minifix_dowel' };
    pA = applyPartEdit(
      pA,
      {
        holes: [...(pA.holes || []), ...holesA],
        cncBoring: true,
        edgeJoints: jointsA,
        hasMiter45: Object.values(jointsA).includes('miter_45'),
        notes: appendNote(cleanNotesA, `سوراخ‌کاری الیت ⌀15 و دوبل ⌀8 برای «${pB.name}» (لبه ${sideFa(sideA)})`),
      },
      catalogs,
    );
    pB = applyPartEdit(
      pB,
      {
        holes: [...(pB.holes || []), ...holesB],
        cncBoring: true,
        edgeJoints: jointsB,
        hasMiter45: Object.values(jointsB).includes('miter_45'),
        notes: appendNote(cleanNotesB, `سوراخ‌کاری الیت ⌀15 و دوبل ⌀8 برای «${pA.name}» (لبه ${sideFa(sideB)})`),
      },
      catalogs,
    );
    summaryFa = `اتصال مینی‌فیکس (الیت ⌀15 + دوبل ⌀8) روی هر دو قطعه ثبت شد.`;
    deltaNoteFa = 'عملیات سوراخ‌کاری CNC به مسیر تولید هر دو قطعه اضافه شد.';
  } else {
    // butt — بازگشت به حالت ساده
    const jointsA = { ...normalizeEdgeJoints(pA.edgeJoints), [sideA]: 'butt' };
    const jointsB = { ...normalizeEdgeJoints(pB.edgeJoints), [sideB]: 'butt' };
    pA = applyPartEdit(
      pA,
      {
        edgeJoints: jointsA,
        hasMiter45: Object.values(jointsA).includes('miter_45'),
        notes: cleanNotesA,
      },
      catalogs,
    );
    pB = applyPartEdit(
      pB,
      {
        edgeJoints: jointsB,
        hasMiter45: Object.values(jointsB).includes('miter_45'),
        notes: cleanNotesB,
      },
      catalogs,
    );
    summaryFa = `اتصال بین «${pA.name}» و «${pB.name}» به حالت ساده بازگردانده شد.`;
    deltaNoteFa = 'کسورات قبلی لبه بازیابی شد.';
  }

  list[idxA] = pA;
  list[idxB] = pB;
  return { parts: list, summaryFa, deltaNoteFa };
}

/**
 * ساخت تک‌کلیکی قطعات تقویتی، قیدها، دوبل‌کاری ۳۶ میل و پایه‌های فارسی‌بر ۴۵°
 */
export function createReinforcementPart(presetType, context = {}, catalogs = null) {
  const unitW = Math.max(200, Number(context.unitWidth ?? context.width) || 800);
  const unitH = Math.max(200, Number(context.unitHeight ?? context.height) || 850);
  const unitD = Math.max(200, Number(context.unitDepth ?? context.depth) || 560);
  const t = Math.max(8, Number(context.thickness) || 18);
  const matId = context.materialId || context.carcassMaterialId || 'white_16';
  const doorMatId = context.doorMaterialId || matId || 'oak_18';
  const uid = () => `reinf_${presetType}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  if (presetType === 'stretcher_h') {
    const span = Math.max(100, Math.round(unitW - 2 * t));
    return [
      applyPartEdit(
        {
          id: uid(),
          name: 'قید مهار افقی / زیرصفحه',
          count: Number(context.count) || 1,
          length: span,
          width: 100,
          thickness: t,
          materialId: matId,
          role: 'carcass',
          edges: [{ side: 'T', bandLabel: 'PVC ۱میل', thickness: 1 }],
          allowRotation: true,
          notes: 'قید تقویتی زیر صفحه / مهار عرضی بدنه',
        },
        {},
        catalogs,
      ),
    ];
  }

  if (presetType === 'brace_v') {
    const h = Math.max(100, Math.round(unitH - 2 * t));
    const d = Math.max(100, Math.round(unitD - 20));
    return [
      applyPartEdit(
        {
          id: uid(),
          name: 'قید تقویتی عمودی / دیواره میانی',
          count: Number(context.count) || 1,
          length: h,
          width: d,
          thickness: t,
          materialId: matId,
          role: 'carcass',
          edges: [{ side: 'T', bandLabel: 'PVC ۱میل', thickness: 1 }],
          allowRotation: true,
          notes: 'دیواره میانی تقویتی تحمل بار',
        },
        {},
        catalogs,
      ),
    ];
  }

  if (presetType === 'corner_gusset') {
    return [
      applyPartEdit(
        {
          id: uid(),
          name: 'لچکی / نبشی تقویتی گوشه ۴۵°',
          count: Number(context.count) || 2,
          length: 180,
          width: 180,
          thickness: t,
          materialId: matId,
          role: 'carcass',
          edges: [],
          edgeJoints: { T: 'miter_45', L: 'miter_45' },
          hasMiter45: true,
          isNonRectangular: true,
          contour: [
            { x: 0, y: 0 },
            { x: 180, y: 0 },
            { x: 0, y: 180 },
          ],
          allowRotation: true,
          notes: 'لچکی سه‌گوش برش CNC و فارسی‌بر ۴۵° برای مهار گوشه',
        },
        {},
        catalogs,
      ),
    ];
  }

  if (presetType === 'double_up_panel') {
    const src = context.selectedPart || null;
    const len = Math.round(Number(src?.length ?? src?.height ?? unitW));
    const wid = Math.round(Number(src?.width ?? unitD));
    const baseName = src?.name ? `دوبل ۳۶ میل — ${src.name}` : 'صفحه دوبل‌کاری شده (۳۶ میل)';
    return [
      applyPartEdit(
        {
          id: uid(),
          name: baseName,
          count: Number(context.count) || 1,
          length: len,
          width: wid,
          thickness: 36,
          materialId: src?.materialId || doorMatId,
          role: src?.role || 'countertop',
          edges: [{ side: 'T', bandLabel: 'PVC ۲میل', thickness: 2 }],
          allowRotation: false,
          notes: 'دوبل‌کاری و پرس چسب (۲ لایه ۱۸ میل = ضخامت نهایی ۳۶ میل)',
        },
        {},
        catalogs,
      ),
    ];
  }

  if (presetType === 'mitered_box_leg_2') {
    const legH = Math.max(300, Math.round(Number(context.legHeight) || Math.min(unitH - 36, 720)));
    const legW = Math.max(80, Math.round(Number(context.legWidth) || 120));
    const idA = uid();
    const idB = uid();
    const rawPair = [
      {
        id: idA,
        name: 'پایه ال فارسی‌بر ۴۵° — ضلع A',
        count: 1,
        length: legH,
        width: legW,
        thickness: t,
        materialId: doorMatId,
        role: 'carcass',
        edges: [
          { side: 'L', bandLabel: 'PVC ۱میل', thickness: 1 },
          { side: 'T', bandLabel: 'PVC ۱میل', thickness: 1 },
          { side: 'B', bandLabel: 'PVC ۱میل', thickness: 1 },
        ],
        allowRotation: false,
        notes: 'چسب‌کاری فارسی‌بر ۴۵° برای تشکیل پایه ال‌شکل',
      },
      {
        id: idB,
        name: 'پایه ال فارسی‌بر ۴۵° — ضلع B',
        count: 1,
        length: legH,
        width: legW,
        thickness: t,
        materialId: doorMatId,
        role: 'carcass',
        edges: [
          { side: 'R', bandLabel: 'PVC ۱میل', thickness: 1 },
          { side: 'T', bandLabel: 'PVC ۱میل', thickness: 1 },
          { side: 'B', bandLabel: 'PVC ۱میل', thickness: 1 },
        ],
        allowRotation: false,
        notes: 'چسب‌کاری فارسی‌بر ۴۵° برای تشکیل پایه ال‌شکل',
      },
    ];
    return applyJointBetweenParts(
      rawPair,
      { partKeyA: idA, edgeA: 'R', partKeyB: idB, edgeB: 'L', jointType: 'miter_45' },
      catalogs,
    ).parts;
  }

  if (presetType === 'mitered_box_leg_4') {
    const legH = Math.max(300, Math.round(Number(context.legHeight) || Math.min(unitH - 36, 720)));
    const legW = Math.max(80, Math.round(Number(context.legWidth) || 120));
    return ['ضلع جلو', 'ضلع راست', 'ضلع پشت', 'ضلع چپ'].map((sideName) =>
      applyPartEdit(
        {
          id: uid(),
          name: `پایه ستونی جعبه‌ای ۴۵° (${sideName})`,
          count: 1,
          length: legH,
          width: legW,
          thickness: t,
          materialId: doorMatId,
          role: 'carcass',
          edges: [],
          edgeJoints: { L: 'miter_45', R: 'miter_45' },
          hasMiter45: true,
          allowRotation: false,
          notes: 'فارسی‌بر ۴۵° دو لبه طولی چپ و راست + چسب‌کاری ستون جعبه‌ای توخالی',
        },
        {},
        catalogs,
      ),
    );
  }

  // custom_wood_part
  const customEdges = Array.isArray(context.edges)
    ? context.edges
    : [{ side: 'T', bandLabel: 'PVC ۱میل', thickness: 1 }];
  return [
    applyPartEdit(
      {
        id: uid(),
        name: String(context.name || 'قطعه چوب سفارشی').trim() || 'قطعه چوب سفارشی',
        count: Math.max(1, Number(context.count) || 1),
        length: Math.max(50, Number(context.length) || 600),
        width: Math.max(50, Number(context.width) || 300),
        thickness: Math.max(3, Number(context.thickness) || t),
        materialId: context.materialId || matId,
        finishId: context.finishId || null,
        role: context.role || 'carcass',
        edges: customEdges,
        allowRotation: context.allowRotation ?? true,
        notes: context.notes || 'قطعه سفارشی اضافه‌شده توسط استادکار',
      },
      {},
      catalogs,
    ),
  ];
}
