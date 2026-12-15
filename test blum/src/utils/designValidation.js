/**
 * لایهٔ اعتبارسنجی طراحی (Design Validation Engine)
 *
 * فلسفه: همهٔ قواعد باید از همان موتورهایی تغذیه شوند که خودِ طراحی استفاده
 * می‌کند (kitchenLayoutEngine برای جا‌گذاری، blumHardwareEngine برای یراق)
 * تا بین این لایه و ۲D/۳D هیچ اختلافی پیش نیاید.
 *
 * خروجی: آرایهٔ issue با { id, severity, code, title, message, unitIds, meta }
 * severity: 'blocker' | 'warning' | 'info'
 */

import { computeKitchenLayout } from './kitchenLayoutEngine.js';
import { wallMountBottomMm } from './roomGeometry.js';
import { analyzeUtilityCollisions } from './utilityCollisionEngine.js';
import { evaluateIranDesignRules, computeKitchenErgonomics } from './iranDesignRulesEngine.js';
import {
  calculateBlumHingeCount,
  calculatePartWeightKg,
  inferMaterialCore,
  selectBlumRunnerLength,
} from './blumHardwareEngine.js';

export const ISSUE_SEVERITY = {
  BLOCKER: 'blocker',
  WARNING: 'warning',
  INFO: 'info',
};

const SEVERITY_ORDER = { blocker: 0, warning: 1, info: 2 };

let issueSeq = 0;
function makeIssue({ severity, code, title, message, unitIds = [], meta = {} }) {
  issueSeq = (issueSeq + 1) % 100000;
  return {
    id: `val_${Date.now().toString(36)}_${issueSeq}`,
    severity,
    code,
    title,
    message,
    unitIds,
    meta,
  };
}

function sortIssues(issues) {
  return [...issues].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      a.code.localeCompare(b.code),
  );
}

/** دیوار شروع هر ردیف در موتور چیدمان (برای محاسبهٔ سرریز) */
function wallStartMm(wallSide, backSpanMm) {
  return wallSide === 'back' ? -backSpanMm / 2 : 0;
}

function wallLengthMm(room, wallSide) {
  if (wallSide === 'back') return Math.max(600, room.backWallMm || 4200);
  if (wallSide === 'left') return Math.max(600, room.leftWallMm || 2800);
  return Math.max(600, room.rightWallMm || 2800);
}

/**
 * اعتبارسنجی چیدمان دیوار — خروجی موتور مشترک ۲D/۳D را مبنا می‌گیرد
 */
export function validateWallLayout(wallUnits = [], room = {}) {
  const issues = [];
  const layout = computeKitchenLayout(wallUnits, room);
  const ceiling = Math.max(600, room.ceilingHeightMm || 2800);

  // ۰. شناسهٔ تکراری یونیت
  const seenIds = new Map();
  wallUnits.forEach((u, index) => {
    const id = String(u.id || '');
    if (!id) {
      issues.push(
        makeIssue({
          severity: 'blocker',
          code: 'UNIT_NO_ID',
          title: 'یونیت بدون شناسه',
          message: `یونیت شمارهٔ ${index + 1} شناسه ندارد و در ثبت سفارش ممکن است گم شود.`,
        }),
      );
      return;
    }
    if (seenIds.has(id)) {
      issues.push(
        makeIssue({
          severity: 'blocker',
          code: 'UNIT_DUPLICATE_ID',
          title: 'شناسهٔ یونیت تکراری',
          message: `شناسهٔ «${id}» بین دو یونیت مشترک است؛ ثبت سفارش یکی را بازنویسی می‌کند.`,
          unitIds: [id],
        }),
      );
    } else {
      seenIds.set(id, true);
    }
  });

  // ۰.۵ پیوستگی رگه بین یونیت‌های مجاور روی یک دیوار
  const wallRuns = [
    { label: 'زمینی', key: 'floorPlacements' },
    { label: 'هوایی', key: 'wallPlacements' },
  ];
  wallRuns.forEach(({ key }) => {
    const placements = layout[key] || [];
    const byWall = new Map();
    placements.forEach((p) => {
      const side = p.wallSide || 'back';
      if (!byWall.has(side)) byWall.set(side, []);
      byWall.get(side).push(p);
    });
    byWall.forEach((list) => {
      list.sort((a, b) => a.startMm - b.startMm);
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1];
        const curr = list[i];
        const prevGrain = prev.grainDirection || 'vertical';
        const currGrain = curr.grainDirection || 'vertical';
        if (prevGrain !== currGrain) {
          issues.push(
            makeIssue({
              severity: 'warning',
              code: 'GRAIN_DIRECTION_MISMATCH',
              title: 'ناهماهنگی جهت رگه',
              message: `«${curr.title || curr.id}» (رگه ${currGrain === 'vertical' ? 'عمودی' : 'افقی'}) بعد از «${prev.title || prev.id}» (رگه ${prevGrain === 'vertical' ? 'عمودی' : 'افقی'}) قرار گرفته است. اگر رگه پیوسته می‌خواهید، جهت رگه را هماهنگ کنید.`,
              unitIds: [curr.id, prev.id],
              meta: { prevGrain, currGrain, wallSide: curr.wallSide },
            }),
          );
        }
        // ناهماهنگی ارتفاع ردیف هوایی
        if (prev.category === 'wall' && curr.category === 'wall') {
          const prevH = Number(prev.height) || 720;
          const currH = Number(curr.height) || 720;
          if (Math.abs(prevH - currH) > 10) {
            issues.push(
              makeIssue({
                severity: 'info',
                code: 'WALL_UNIT_HEIGHT_MISMATCH',
                title: 'ناهماهنگی ارتفاع یونیت‌های هوایی',
                message: `«${curr.title || curr.id}» (${Math.round(currH)}mm) و «${prev.title || prev.id}» (${Math.round(prevH)}mm) ارتفاع متفاوت دارند؛ ردیف هوایی ناهموار می‌شود.`,
                unitIds: [curr.id, prev.id],
                meta: { prevH, currH },
              }),
            );
          }
        }
      }
    });
  });

  // ۱. ابعاد نامعتبر (صفر/منفی — موتور چیدمان صفر را با پیش‌فرض جایگزین می‌کند و کاربر نباید متوجه نشود)
  const isBadDim = (value) => Number.isFinite(Number(value)) && Number(value) <= 0;
  wallUnits.forEach((u) => {
    if (isBadDim(u.width) || isBadDim(u.height) || isBadDim(u.depth)) {
      issues.push(
        makeIssue({
          severity: 'blocker',
          code: 'UNIT_INVALID_DIMS',
          title: 'ابعاد نامعتبر',
          message: `یونیت «${u.title || u.nameFa || u.id}» عرض/ارتفاع/عمق صفر یا منفی دارد.`,
          unitIds: [u.id],
        }),
      );
    }
  });

  // ۲. سرریز هر دیوار (ردیف زمینی و هوایی جداگانه)
  const runs = [
    { label: 'زمینی', key: 'floorPlacements' },
    { label: 'هوایی', key: 'wallPlacements' },
  ];
  runs.forEach(({ label, key }) => {
    const placements = layout[key] || [];
    const byWall = new Map();
    placements.forEach((p) => {
      const side = p.wallSide || 'back';
      if (!byWall.has(side)) byWall.set(side, []);
      byWall.get(side).push(p);
    });
    byWall.forEach((list, side) => {
      const length = wallLengthMm(room, side);
      const start = wallStartMm(side, layout.backSpanMm || length);
      const wallEnd = start + length;
      const beyond = list.filter((p) => p.endMm - wallEnd > 5);
      if (!beyond.length) return;
      const maxEnd = list.reduce((m, p) => Math.max(m, p.endMm), -Infinity);
      const overflow = Math.round(maxEnd - wallEnd);
      issues.push(
        makeIssue({
          severity: 'blocker',
          code: label === 'زمینی' ? 'FLOOR_WALL_OVERFLOW' : 'WALL_UNIT_OVERFLOW',
          title: `سرریز دیوار ${side === 'back' ? 'اصلی' : side === 'left' ? 'چپ' : 'راست'}`,
          message: `یونیت‌های ${label} روی دیوار ${side === 'back' ? 'اصلی' : side === 'left' ? 'چپ' : 'راست'} ${overflow} میلی‌متر از طول دیوار بیرون می‌زنند. یکی از یونیت‌ها را کوچک‌تر کنید یا دیوار را بلندتر کنید.`,
          unitIds: beyond.map((p) => p.id),
          meta: { overflowMm: overflow, wallSide: side, run: label },
        }),
      );
    });
  });

  // ۳. ارتفاع در برابر سقف
  (layout.wallPlacements || []).forEach((p) => {
    const bottom = wallMountBottomMm(p, layout.room);
    const top = bottom + (p.height || 720);
    if (top > ceiling + 0.5) {
      issues.push(
        makeIssue({
          severity: 'blocker',
          code: 'WALL_UNIT_ABOVE_CEILING',
          title: 'یونیت هوایی بالاتر از سقف',
          message: `بالای یونیت هوایی «${p.title || p.id}» به ${Math.round(
            top,
          )}mm می‌رسد که از ارتفاع سقف (${Math.round(ceiling)}mm) بیشتر است.`,
          unitIds: [p.id],
        }),
      );
    }
  });
  (layout.floorPlacements || []).forEach((p) => {
    if ((p.height || 850) > ceiling + 0.5) {
      issues.push(
        makeIssue({
          severity: 'blocker',
          code: 'FLOOR_UNIT_ABOVE_CEILING',
          title: 'یونیت زمینی بلندتر از سقف',
          message: `ارتفاع یونیت «${p.title || p.id}» (${Math.round(p.height)}mm) از سقف (${Math.round(
            ceiling,
          )}mm) بیشتر است.`,
          unitIds: [p.id],
        }),
      );
    }
  });

  // ۴. برخورد با پنجره/درب/ستون اتاق — همان هشدارهای موتور، با قالب استاندارد
  (layout.collisionWarnings || []).forEach((warn) => {
    const isColumn = warn.openingKind === 'column';
    issues.push(
      makeIssue({
        severity: 'warning',
        code: isColumn ? 'COLUMN_COLLISION' : 'OPENING_COLLISION',
        title: isColumn
          ? 'تداخل با ستون'
          : warn.openingKind === 'window'
            ? 'تداخل با پنجره'
            : 'تداخل با درب اتاق',
        message: warn.message,
        unitIds: [warn.unitId],
        meta: isColumn ? { columnId: warn.columnId } : { openingId: warn.openingId },
      }),
    );
  });

  // ۴.۵ برخورد با تأسیسات اتاق (لوله گاز/آب، پریز، دودکش)
  const unitsById = new Map((wallUnits || []).map((u) => [u.id, u]));
  const utilityHits = analyzeUtilityCollisions(layout, wallUnits) || [];
  const sideLabelFa = (s) => (s === 'left' ? 'چپ' : s === 'right' ? 'راست' : 'اصلی');
  const hasSufficientNotch = (unit, utilityId, minWidth, minDepth) => {
    const notches = Array.isArray(unit?.utilityNotches) ? unit.utilityNotches : [];
    return notches.some(
      (n) =>
        n &&
        n.utilityId === utilityId &&
        Number(n.widthMm || 0) >= minWidth - 0.5 &&
        Number(n.depthMm || 0) >= minDepth - 0.5,
    );
  };

  utilityHits.forEach((hit) => {
    if (!hit) return;
    const utLabel = hit.label || 'تأسیسات';
    const wallFa = sideLabelFa(hit.wallSide);

    if (hit.trappedGasValve) {
      const unit = unitsById.get(hit.unitId);
      issues.push(
        makeIssue({
          severity: 'blocker',
          code: 'GAS_VALVE_TRAPPED',
          title: 'شیر گاز پشت کشو یا دستگاه محبوس است',
          message: `شیر «${utLabel}» روی دیوار ${wallFa} پشت «${unit?.title || hit.unitId || 'یونیت'}» قرار گرفته و دسترسی اضطراری ندارد؛ جای یونیت یا سیاست برخورد را اصلاح کنید.`,
          unitIds: hit.unitId ? [hit.unitId] : [],
          meta: {
            utilityId: hit.utilityId,
            wallSide: hit.wallSide,
            kind: hit.kind,
            hitType: hit.hitType,
            collisionPolicy: hit.collisionPolicy,
          },
        }),
      );
    }

    if (hit.hitType === 'between_units') {
      const leftUnit = unitsById.get(hit.leftUnitId);
      const rightUnit = unitsById.get(hit.rightUnitId);
      const requiredGap = Number(hit.requiredGapMm || 0);
      const currentGap = Number(hit.currentGapMm || 0);
      const resolvedByFiller =
        rightUnit?.utilitySeamFiller?.utilityId === hit.utilityId &&
        Number(rightUnit.utilitySeamFiller.widthMm || 0) >= requiredGap - 0.5 &&
        currentGap >= requiredGap - 0.5;
      const leftNotch = (leftUnit?.utilityNotches || []).find((n) => n?.utilityId === hit.utilityId);
      const rightNotch = (rightUnit?.utilityNotches || []).find((n) => n?.utilityId === hit.utilityId);
      const minDepth = Number(hit.depthFromWallMm || 0);
      const resolvedByBackNotch =
        Boolean(leftNotch && rightNotch) &&
        Number(leftNotch.widthMm || 0) + Number(rightNotch.widthMm || 0) >= requiredGap - 0.5 &&
        Number(leftNotch.depthMm || 0) >= minDepth - 0.5 &&
        Number(rightNotch.depthMm || 0) >= minDepth - 0.5;

      if (!resolvedByFiller && !resolvedByBackNotch) {
        issues.push(
          makeIssue({
            severity: 'warning',
            code: 'UTILITY_SEAM_COLLISION',
            title: 'برخورد تأسیسات در درز بین دو یونیت',
            message: `«${utLabel}» در درز دیوار ${wallFa} (${Math.round(hit.seamOffsetMm || 0)}mm) به حداقل ${Math.round(requiredGap)}mm فضای عبور نیاز دارد (فاصلهٔ فعلی ${Math.round(currentGap)}mm).`,
            unitIds: [hit.leftUnitId, hit.rightUnitId].filter(Boolean),
            meta: {
              utilityId: hit.utilityId,
              wallSide: hit.wallSide,
              kind: hit.kind,
              seamOffsetMm: hit.seamOffsetMm,
              requiredGapMm: requiredGap,
              currentGapMm: currentGap,
              collisionPolicy: hit.collisionPolicy,
            },
          }),
        );
      }
    } else if (hit.hitType === 'inside_unit') {
      const unit = unitsById.get(hit.unitId);
      const minWidth = Number(hit.cutoutWidthMm || 0);
      const minDepth = Number(hit.cutoutDepthMm || 0);
      const resolvedByNotch = hasSufficientNotch(unit, hit.utilityId, minWidth, minDepth);

      if (!resolvedByNotch) {
        issues.push(
          makeIssue({
            severity: 'warning',
            code: 'UTILITY_BODY_INTERSECTION',
            title: 'تداخل تأسیسات با بدنهٔ یونیت',
            message: `«${utLabel}» روی دیوار ${wallFa} با بدنهٔ «${unit?.title || hit.unitId || 'یونیت'}» تداخل دارد و به برش عبور ${Math.round(minWidth)}×${Math.round(minDepth)}mm نیاز دارد.`,
            unitIds: hit.unitId ? [hit.unitId] : [],
            meta: {
              utilityId: hit.utilityId,
              wallSide: hit.wallSide,
              kind: hit.kind,
              localOffsetFromLeftMm: hit.localOffsetFromLeftMm,
              cutoutWidthMm: minWidth,
              cutoutDepthMm: minDepth,
              collisionPolicy: hit.collisionPolicy,
            },
          }),
        );
      }
    }
  });

  // ۵. فضای باقی‌ماندهٔ دیوار اصلی → پیشنهاد فیلر (فقط اطلاعات)
  if ((layout.remainingBackWallMm || 0) >= 100) {
    issues.push(
      makeIssue({
        severity: 'info',
        code: 'REMAINING_WALL_GAP',
        title: 'فضای آزاد روی دیوار اصلی',
        message: `${Math.round(layout.remainingBackWallMm)} میلی‌متر از دیوار اصلی خالی مانده است؛ می‌توانید فیلر یا کابینت باریک اضافه کنید.`,
        meta: { remainingMm: Math.round(layout.remainingBackWallMm) },
      }),
    );
  }

  // ۵.۱ فضای باقی‌ماندهٔ دیوارهای کناری (L/U) → پیشنهاد فیلر (فقط اطلاعات)
  [
    { side: 'left', label: 'چپ', value: layout.remainingLeftWallMm },
    { side: 'right', label: 'راست', value: layout.remainingRightWallMm },
  ].forEach(({ side, label, value }) => {
    if ((value || 0) >= 300) {
      issues.push(
        makeIssue({
          severity: 'info',
          code: 'REMAINING_SIDE_WALL_GAP',
          title: `فضای آزاد روی دیوار ${label}`,
          message: `${Math.round(value)} میلی‌متر از دیوار ${label} خالی مانده است؛ می‌توانید فیلر، یونیت باریک یا کنج قوس‌دار اضافه کنید.`,
          meta: { wallSide: side, remainingMm: Math.round(value) },
        }),
      );
    }
  });

  // ۵.۲ شروع ردیف دیوار کناری بعد از عمق یونیت کنج دیوار پشت (اطلاع‌رسانی هندسهٔ کنج)
  if (layout.effectiveShape !== 'straight') {
    [
      { side: 'left', label: 'چپ', floorStart: layout.sideFloorStartLeftMm, wallStart: layout.sideWallStartLeftMm },
      { side: 'right', label: 'راست', floorStart: layout.sideFloorStartRightMm, wallStart: layout.sideWallStartRightMm },
    ].forEach(({ side, label, floorStart, wallStart }) => {
      const effStart = Math.max(floorStart || 0, wallStart || 0);
      const hasSideUnits =
        (layout.floorPlacements || []).some((u) => u.wallSide === side) ||
        (layout.wallPlacements || []).some((u) => u.wallSide === side);
      // فقط وقتی کنج واقعاً عمیق‌تر از مقدار پیش‌فرض ۳۲۰ شده و ردیف جانبی وجود دارد
      if (effStart > 320 && hasSideUnits) {
        issues.push(
          makeIssue({
            severity: 'info',
            code: 'CORNER_CLEARANCE_APPLIED',
            title: `کنج دیوار ${label}`,
            message: `ردیف دیوار ${label} از ${Math.round(effStart)}mm بعد از کنج شروع می‌شود (عمق یونیت کنج دیوار پشت) تا برخورد نکند.`,
            meta: { wallSide: side, cornerStartMm: Math.round(effStart) },
          }),
        );
      }
    });
  }

  // ۶. موتور قوانین طراحی استاندارد ایران و قوانین سفارشی سراسری/قطعه‌ای
  const iranIssues = evaluateIranDesignRules({ wallUnits, room, layout });
  for (const ir of iranIssues) {
    if (!issues.some((existing) => existing.code === ir.code && JSON.stringify(existing.unitIds) === JSON.stringify(ir.unitIds))) {
      issues.push(ir);
    }
  }

  return { issues: sortIssues(issues), layout, ergonomics: computeKitchenErgonomics(layout) };
}

function extractConfig(item = {}) {
  const cfg = isPlain(item.recipeConfig) ? item.recipeConfig : {};
  return {
    depth: num(item.depth, cfg.depth, 560),
    carcassThickness: num(cfg.carcassThickness, item.thickness, 16),
    backThickness: num(cfg.backThickness, 4),
    backMode: cfg.backMode || 'GROOVED',
    frontType: cfg.frontType || cfg.lowerFrontType || '',
    drawerCount: num(cfg.drawerCount, item.totalDrawers, 0),
    hasDrawers: Boolean(cfg.drawerCount > 0 || cfg.frontType === 'drawers' || cfg.lowerFrontType === 'drawers'),
  };
}

function isPlain(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function num(...candidates) {
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

/**
 * اعتبارسنجی مهندسی ردیف‌های سفارش (یراق بلوم)
 * - ریل کشو: عمق مفید در برابر طول نامی ریل
 * - لولا: بازمحاسبهٔ تعداد بر اساس ابعاد/وزن هر درب ثبت‌شده
 */
export function validateOrderItems(orderList = []) {
  const issues = [];

  orderList.forEach((item) => {
    if (!item) return;
    const cfg = extractConfig(item);
    const title = item.title || item.id;

    // ریل کشو
    if (cfg.hasDrawers) {
      const runner = selectBlumRunnerLength(
        cfg.depth,
        cfg.carcassThickness,
        cfg.backThickness,
        cfg.backMode,
      );
      if (runner.valid === false) {
        issues.push(
          makeIssue({
            severity: 'blocker',
            code: 'RUNNER_TOO_SHORT',
            title: 'عمق یونیت برای ریل بلوم کافی نیست',
            message: `«${title}»: عمق مفید داخلی ${Math.round(
              runner.actualInternalDepthMm,
            )}mm است و از حداقل ریل ۲۷۰mm کمتر است. عمق یونیت را زیاد کنید.`,
            unitIds: [item.id],
            meta: { actualInternalDepthMm: runner.actualInternalDepthMm },
          }),
        );
      }
    }

    // لولا بر اساس وزن/ارتفاع هر درب ثبت‌شده
    const parts = Array.isArray(item.parts) ? item.parts : [];
    parts.forEach((part, index) => {
      if (!part || !part.isDoor) return;
      const h = Number(part.length) || Number(part.height) || 0;
      const w = Number(part.width) || 0;
      if (h <= 0 || w <= 0) return;
      const core = inferMaterialCore(part.materialId || item.doorMaterialId || item.materialId);
      const weight = calculatePartWeightKg(w, h, Number(part.thickness) || 18, core).weightKg;
      const recomputed = calculateBlumHingeCount(h, weight).count;
      const recorded = Number(part._hingeCount) || 0;
      if (recorded > 0 && recomputed > recorded) {
        issues.push(
          makeIssue({
            severity: 'warning',
            code: 'HINGE_COUNT_LOW',
            title: 'تعداد لولا کمتر از حد استاندارد',
            message: `«${title}» — درب «${part.name}» به ${recomputed} لولا نیاز دارد ولی ${recorded} سوراخ ثبت شده است.`,
            unitIds: [item.id],
            meta: { partIndex: index, recomputed, recorded },
          }),
        );
      }
    });
  });

  return { issues: sortIssues(issues) };
}

/**
 * اجرای کامل هر دو اعتبارسنجی + خلاصهٔ آماری
 */
export function validateDesign({ wallUnits = [], room = {}, orderList = [] } = {}) {
  const wall = validateWallLayout(wallUnits, room);
  const orders = validateOrderItems(orderList);
  const issues = sortIssues([...wall.issues, ...orders.issues]);
  const summary = {
    blockers: issues.filter((i) => i.severity === 'blocker').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
    infos: issues.filter((i) => i.severity === 'info').length,
  };
  return { issues, summary, layout: wall.layout, ergonomics: wall.ergonomics };
}
