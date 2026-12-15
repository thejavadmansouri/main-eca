/**
 * Pure Room-Utility Collision Analyzer & Layout Policy Patch Engine (Wave A).
 * Detects seam ('between_units') and body ('inside_unit') intersections between
 * wall-mounted room utilities (pipes, gas risers, valves, vents) and kitchen units,
 * and computes immutable layout patches ('split_filler', 'back_notch', 'through_cabinet').
 */

import { wallMountBottomMm, wallSpanForSide } from './roomGeometry.js';
import { roomUtilityScenePos } from './renderer3dFactory.js';

const DRAWER_OR_APPLIANCE_RE = /drawer|کشو|فر|oven|dishwasher/i;

function normalizeBandPlacements(placements, side, backSpanMm, room, band) {
  return (placements || [])
    .filter((u) => (u.wallSide || 'back') === side)
    .map((u) => {
      const widthMm = Number(u.widthMm || u.width || 600);
      const runStartMm = side === 'back' ? u.startMm + backSpanMm / 2 : u.startMm;
      const runEndMm = runStartMm + widthMm;
      const uBottomMm = band === 'wall' ? wallMountBottomMm(u, room) : 0;
      const uHeightMm = Number(u.height) || (band === 'wall' ? 720 : 850);
      const uTopMm = uBottomMm + uHeightMm;
      return {
        ...u,
        band,
        widthMm,
        runStartMm,
        runEndMm,
        uBottomMm,
        uTopMm,
      };
    })
    .sort((a, b) => a.runStartMm - b.runStartMm);
}

function hasSufficientNotch(unit, utilityId, side, minWidthMm, minDepthMm) {
  const notches = Array.isArray(unit?.utilityNotches) ? unit.utilityNotches : [];
  return notches.some(
    (n) =>
      n &&
      n.utilityId === utilityId &&
      (!side || n.side === side) &&
      Number(n.widthMm || 0) >= minWidthMm - 0.5 &&
      Number(n.depthMm || 0) >= minDepthMm - 0.5,
  );
}

function isDrawerOrApplianceUnit(unit) {
  if (!unit) return false;
  if ((Number(unit.drawerCount) || 0) > 0 || (Number(unit.totalDrawers) || 0) > 0) return true;
  return DRAWER_OR_APPLIANCE_RE.test(String(unit.unitType || '')) ||
    DRAWER_OR_APPLIANCE_RE.test(String(unit.title || ''));
}

/**
 * Liang-Barsky clip of segment (x1,y1)-(x2,y2) against strictly-shrunk expanded AABB
 * [minX, maxX] x [minY, maxY]. Returns intersection midpoint `{ x, y }` or `null`.
 */
function clipSegmentToBox(x1, y1, x2, y2, minX, maxX, minY, maxY) {
  if (minX >= maxX || minY >= maxY) return null;
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const checks = [
    [-dx, x1 - minX],
    [dx, maxX - x1],
    [-dy, y1 - minY],
    [dy, maxY - y1],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) <= 1e-9) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  const tm = (t0 + t1) / 2;
  return { x: x1 + tm * dx, y: y1 + tm * dy };
}

function findDrawnPathUnitHit(segments, expandMm, u) {
  const minX = u.runStartMm - expandMm + 1;
  const maxX = u.runEndMm + expandMm - 1;
  const minY = u.uBottomMm - expandMm + 1;
  const maxY = u.uTopMm + expandMm - 1;
  for (const seg of segments) {
    const hit = clipSegmentToBox(seg.x1, seg.y1, seg.x2, seg.y2, minX, maxX, minY, maxY);
    if (hit) return hit;
  }
  return null;
}

/**
 * Analyze collisions between wall-mounted room utilities (`layout.room.utilities`)
 * and placed floor/wall units in `layout`.
 */
export function analyzeUtilityCollisions(layout, wallUnits = []) {
  if (!layout) return [];
  const utilities = Array.isArray(layout?.room?.utilities) ? layout.room.utilities : [];
  if (utilities.length === 0) return [];

  const backSpanMm = wallSpanForSide('back', layout);
  const byId = new Map();
  for (const wu of wallUnits || []) {
    if (wu?.id) byId.set(wu.id, wu);
  }

  const hits = [];

  for (const ut of utilities) {
    if (!ut) continue;
    const pos = roomUtilityScenePos(ut, layout);
    if (!pos || pos.side === 'floor') continue;

    const side = pos.side;
    const spanWidthMm = pos.widthMm || pos.diameterMm;
    const corrStart = pos.startOffsetMm - pos.clearanceMm;
    const corrEnd = pos.endOffsetMm + pos.clearanceMm;
    const requiredGapMm = Math.ceil(spanWidthMm + pos.clearanceMm * 2);
    const cutoutWidthMm = requiredGapMm;
    const effectiveDepthMm = Math.max(pos.depthFromWallMm, pos.maxDepthFromWallMm || pos.depthFromWallMm);
    const cutoutDepthMm = Math.ceil(effectiveDepthMm + pos.clearanceMm);
    const halfCutoutMm = Math.ceil(requiredGapMm / 2);
    const isHorizontalRun =
      pos.runMode === 'horizontal_full' || pos.runMode === 'horizontal_segment';
    const isDrawnPath = (pos.runMode === 'drawn_path' || pos.runMode === 'drawn_path_3d') && Array.isArray(pos.segments) && pos.segments.length > 0;
    const pathExpandMm = pos.diameterMm / 2 + pos.clearanceMm;

    const bands = [
      { band: 'floor', list: normalizeBandPlacements(layout.floorPlacements, side, backSpanMm, layout.room, 'floor') },
      { band: 'wall', list: normalizeBandPlacements(layout.wallPlacements, side, backSpanMm, layout.room, 'wall') },
    ];

    for (const { band, list } of bands) {
      if (list.length === 0) continue;
      const handledUnitIds = new Set();

      // 1. Check seam ('between_units') collisions for point / vertical utilities (and vertical legs of drawn_path)
      if (!isHorizontalRun && list.length >= 2) {
        for (let i = 0; i < list.length - 1; i++) {
          const leftU = list[i];
          const rightU = list[i + 1];
          const currentGapMm = Math.max(0, rightU.runStartMm - leftU.runEndMm);
          const seamOffsetMm = (leftU.runEndMm + rightU.runStartMm) / 2;

          let seamHitOffsetMm = pos.offsetMm;
          let hitsSeam = false;
          if (isDrawnPath) {
            const bandBottom = Math.min(leftU.uBottomMm, rightU.uBottomMm);
            const bandTop = Math.max(leftU.uTopMm, rightU.uTopMm);
            for (const seg of pos.segments) {
              const isVerticalLeg = Math.abs(seg.x2 - seg.x1) <= 10;
              if (!isVerticalLeg) continue;
              const segBottom = Math.min(seg.y1, seg.y2) - pos.diameterMm / 2;
              const segTop = Math.max(seg.y1, seg.y2) + pos.diameterMm / 2;
              if (Math.min(bandTop, segTop) - Math.max(bandBottom, segBottom) <= 1) continue;
              const legX = (seg.x1 + seg.x2) / 2;
              const nearSeam = Math.abs(legX - seamOffsetMm) <= pathExpandMm + 25;
              const straddles = legX - pathExpandMm < leftU.runEndMm && legX + pathExpandMm > rightU.runStartMm;
              if (nearSeam || straddles) {
                seamHitOffsetMm = legX;
                hitsSeam = true;
                break;
              }
            }
          } else {
            const leftVertOverlap = Math.min(leftU.uTopMm, pos.topMm) - Math.max(leftU.uBottomMm, pos.bottomMm) > 1;
            const rightVertOverlap = Math.min(rightU.uTopMm, pos.topMm) - Math.max(rightU.uBottomMm, pos.bottomMm) > 1;
            if (leftVertOverlap || rightVertOverlap) {
              const nearSeam = Math.abs(pos.offsetMm - seamOffsetMm) <= spanWidthMm / 2 + pos.clearanceMm + 25;
              const straddles = corrStart < leftU.runEndMm && corrEnd > rightU.runStartMm;
              hitsSeam = nearSeam || straddles;
            }
          }
          if (!hitsSeam) continue;

          const rawLeft = byId.get(leftU.id) || leftU;
          const rawRight = byId.get(rightU.id) || rightU;

          // Mark both units as handled for this seam so they don't also emit duplicate 'inside_unit' hits
          handledUnitIds.add(leftU.id);
          handledUnitIds.add(rightU.id);

          const resolvedByGap = currentGapMm >= requiredGapMm - 0.5;
          const resolvedByBackNotch =
            hasSufficientNotch(rawLeft, ut.id, 'right_back', halfCutoutMm, cutoutDepthMm) &&
            hasSufficientNotch(rawRight, ut.id, 'left_back', halfCutoutMm, cutoutDepthMm);

          if (resolvedByGap || resolvedByBackNotch) continue;

          hits.push({
            utilityId: ut.id,
            kind: ut.kind || 'water_pipe',
            label: ut.label || ut.kind || 'تأسیسات',
            wallSide: side,
            band,
            hitType: 'between_units',
            leftUnitId: leftU.id,
            rightUnitId: rightU.id,
            seamOffsetMm,
            requiredGapMm,
            currentGapMm: Math.round(currentGapMm),
            depthFromWallMm: pos.depthFromWallMm,
            clearanceMm: pos.clearanceMm,
            collisionPolicy: pos.collisionPolicy,
            hasValve: pos.hasValve,
            trappedGasValve: false,
            countertopNotch: {
              wallSide: side,
              offsetMm: seamHitOffsetMm,
              widthMm: cutoutWidthMm,
              depthMm: cutoutDepthMm,
            },
          });
        }
      }

      // 2. Check body ('inside_unit') collisions on remaining units in this band
      for (const u of list) {
        if (handledUnitIds.has(u.id)) continue;

        let hitOffsetX = pos.centerOffsetMm;
        if (isDrawnPath) {
          const segHit = findDrawnPathUnitHit(pos.segments, pathExpandMm, u);
          if (!segHit) continue;
          hitOffsetX = segHit.x;
        } else {
          const vertOverlap = Math.min(u.uTopMm, pos.topMm) - Math.max(u.uBottomMm, pos.bottomMm) > 1;
          if (!vertOverlap) continue;
          const horizOverlap = Math.min(u.runEndMm, corrEnd) - Math.max(u.runStartMm, corrStart) > 1;
          if (!horizOverlap) continue;
        }

        const rawUnit = byId.get(u.id) || u;
        const trappedGasValve =
          ut.kind === 'gas_pipe' && pos.hasValve && isDrawerOrApplianceUnit(rawUnit);

        const resolvedByNotch = hasSufficientNotch(
          rawUnit,
          ut.id,
          'through_deck_and_back',
          cutoutWidthMm,
          cutoutDepthMm,
        );
        if (resolvedByNotch && !trappedGasValve) continue;

        const localOffsetFromLeftMm = Math.round(
          Math.max(0, Math.min(u.widthMm, hitOffsetX - u.runStartMm)),
        );

        hits.push({
          utilityId: ut.id,
          kind: ut.kind || 'water_pipe',
          label: ut.label || ut.kind || 'تأسیسات',
          wallSide: side,
          band,
          hitType: 'inside_unit',
          unitId: u.id,
          localOffsetFromLeftMm,
          cutoutWidthMm,
          cutoutDepthMm,
          depthFromWallMm: pos.depthFromWallMm,
          clearanceMm: pos.clearanceMm,
          collisionPolicy: pos.collisionPolicy,
          hasValve: pos.hasValve,
          trappedGasValve,
        });
      }
    }
  }

  return hits;
}

function upsertNotch(unitObj, notch) {
  const existing = Array.isArray(unitObj.utilityNotches) ? unitObj.utilityNotches : [];
  const idx = existing.findIndex(
    (n) => n && n.utilityId === notch.utilityId && n.side === notch.side,
  );
  if (idx >= 0) {
    const prev = existing[idx];
    if (
      Number(prev.widthMm) === Number(notch.widthMm) &&
      Number(prev.depthMm) === Number(notch.depthMm) &&
      Number(prev.localOffsetMm ?? 0) === Number(notch.localOffsetMm ?? 0)
    ) {
      return false;
    }
    const copy = existing.slice();
    copy[idx] = { ...prev, ...notch };
    unitObj.utilityNotches = copy;
    return true;
  }
  unitObj.utilityNotches = [...existing, notch];
  return true;
}

/**
 * Compute an immutable patched copy of `wallUnits` applying each utility's `collisionPolicy`
 * (`'split_filler'`, `'back_notch'`, or `'through_cabinet'`).
 */
export function computeUtilityLayoutPatch(layout, wallUnits = []) {
  const nextWallUnits = (wallUnits || []).map((u) => ({
    ...u,
    ...(Array.isArray(u.utilityNotches) ? { utilityNotches: u.utilityNotches.map((n) => ({ ...n })) } : {}),
  }));
  const hits = analyzeUtilityCollisions(layout, nextWallUnits);
  if (hits.length === 0) {
    return { nextWallUnits, appliedCount: 0, summary: [] };
  }

  const byId = new Map();
  nextWallUnits.forEach((u, idx) => {
    if (u?.id) byId.set(u.id, idx);
  });

  let appliedCount = 0;
  const summary = [];

  for (const hit of hits) {
    if (hit.hitType === 'between_units' && hit.collisionPolicy === 'split_filler') {
      const rightIdx = byId.get(hit.rightUnitId);
      if (rightIdx === undefined) continue;
      const rightUnit = nextWallUnits[rightIdx];
      const delta = Math.max(0, hit.requiredGapMm - hit.currentGapMm);
      const prevGap = Math.max(0, Number(rightUnit.gapBeforeMm) || 0);
      rightUnit.gapBeforeMm = prevGap + delta;
      rightUnit.utilitySeamFiller = {
        utilityId: hit.utilityId,
        widthMm: hit.requiredGapMm,
        kind: hit.kind,
        label: hit.label,
        hasAccessPanel: Boolean(hit.hasValve || hit.kind === 'gas_pipe'),
      };
      rightUnit.countertopPipeNotch = { ...hit.countertopNotch };
      appliedCount += 1;
      summary.push(`فیلر درز ${hit.requiredGapMm}mm برای ${hit.label} اعمال شد`);
    } else if (hit.hitType === 'between_units') {
      // 'back_notch' (or 'through_cabinet' at a seam): keep front gap flush, rabbet rear corners
      const leftIdx = byId.get(hit.leftUnitId);
      const rightIdx = byId.get(hit.rightUnitId);
      const halfCutout = Math.ceil(hit.requiredGapMm / 2);
      const depthMm = Math.ceil(hit.depthFromWallMm + hit.clearanceMm);
      let changed = false;
      if (leftIdx !== undefined) {
        changed =
          upsertNotch(nextWallUnits[leftIdx], {
            utilityId: hit.utilityId,
            side: 'right_back',
            widthMm: halfCutout,
            depthMm,
            kind: hit.kind,
            label: hit.label,
          }) || changed;
      }
      if (rightIdx !== undefined) {
        changed =
          upsertNotch(nextWallUnits[rightIdx], {
            utilityId: hit.utilityId,
            side: 'left_back',
            widthMm: halfCutout,
            depthMm,
            kind: hit.kind,
            label: hit.label,
          }) || changed;
      }
      if (changed) {
        appliedCount += 1;
        summary.push(`برش پشت بدنه (${halfCutout}×${depthMm}mm) برای ${hit.label} ثبت شد`);
      }
    } else if (hit.hitType === 'inside_unit') {
      const idx = byId.get(hit.unitId);
      if (idx === undefined) continue;
      const changed = upsertNotch(nextWallUnits[idx], {
        utilityId: hit.utilityId,
        side: 'through_deck_and_back',
        localOffsetMm: hit.localOffsetFromLeftMm,
        widthMm: hit.cutoutWidthMm,
        depthMm: hit.cutoutDepthMm,
        kind: hit.kind,
        label: hit.label,
        trappedGasValve: hit.trappedGasValve,
      });
      if (changed) {
        appliedCount += 1;
        summary.push(`برش عبور تأسیسات (${hit.cutoutWidthMm}×${hit.cutoutDepthMm}mm) برای ${hit.label} ثبت شد`);
      }
    }
  }

  return { nextWallUnits, appliedCount, summary };
}
