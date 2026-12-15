/**
 * Unit tests for pure 2D Canvas Camera & Hit-Testing (Phase 3 Step 3A)
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createCamera2D,
  worldToScreen,
  screenToWorld,
  zoomAtScreenPoint,
  panByScreenDelta,
  hitTestCadGrips,
  hitTestCadEntities,
  hitTestLayoutUnits,
  unitPlanRect,
} from '../src/utils/canvas2dCamera.js';
import { computeKitchenLayout } from '../src/utils/kitchenLayoutEngine.js';
import { getEntityGrips } from '../src/utils/cadDraftingEngine.js';

test('worldToScreen <-> screenToWorld round-trip accuracy < 1e-9 across wide, tall, and square viewports', () => {
  const viewports = [
    { name: 'wide 1920x600', viewportW: 1920, viewportH: 600 },
    { name: 'tall 600x1200', viewportW: 600, viewportH: 1200 },
    { name: 'square 900x900', viewportW: 900, viewportH: 900 },
  ];
  const worldSamples = [
    { x: 0, y: 0 },
    { x: -2100, y: -320 },
    { x: 1850.75, y: 2430.25 },
    { x: -123.456, y: 987.654 },
  ];

  for (const vp of viewports) {
    for (const zoom of [0.5, 1, 2.75, 6]) {
      const cam = createCamera2D({
        ...vp,
        baseVbW: 5600,
        baseVbH: 4100,
        zoom,
        panX: 310,
        panY: -145,
      });
      // Uniform scale: 100mm horizontally and vertically must map to identical CSS px lengths
      const p0 = worldToScreen(0, 0, cam);
      const px = worldToScreen(100, 0, cam);
      const py = worldToScreen(0, 100, cam);
      assert.ok(Math.abs((px.x - p0.x) - (py.y - p0.y)) < 1e-9, `${vp.name} scale must be uniform`);

      for (const pt of worldSamples) {
        const scr = worldToScreen(pt.x, pt.y, cam);
        const back = screenToWorld(scr.x, scr.y, cam);
        assert.ok(Math.abs(back.x - pt.x) < 1e-9, `${vp.name} z=${zoom} round-trip X`);
        assert.ok(Math.abs(back.y - pt.y) < 1e-9, `${vp.name} z=${zoom} round-trip Y`);
      }
    }
  }
});

test('zoomAtScreenPoint keeps world point under cursor invariant (< 1e-6 mm) across aspect ratios', () => {
  const configs = [
    { viewportW: 1920, viewportH: 600, sx: 1420, sy: 410, factor: 1.35 },
    { viewportW: 600, viewportH: 1200, sx: 180, sy: 920, factor: 0.65 },
    { viewportW: 1000, viewportH: 1000, sx: 250, sy: 750, factor: 2.2 },
    // Including a point inside the letterbox margin
    { viewportW: 1920, viewportH: 600, sx: 120, sy: 250, factor: 1.8 },
  ];

  for (const cfg of configs) {
    const cam1 = createCamera2D({
      viewportW: cfg.viewportW,
      viewportH: cfg.viewportH,
      baseVbW: 5600,
      baseVbH: 4100,
      zoom: 1.4,
      panX: -220,
      panY: 180,
    });
    const before = screenToWorld(cfg.sx, cfg.sy, cam1);
    const next = zoomAtScreenPoint(cam1, cfg.sx, cfg.sy, cfg.factor);
    const cam2 = createCamera2D({
      viewportW: cfg.viewportW,
      viewportH: cfg.viewportH,
      baseVbW: 5600,
      baseVbH: 4100,
      zoom: next.zoom,
      panX: next.panX,
      panY: next.panY,
    });
    const after = screenToWorld(cfg.sx, cfg.sy, cam2);
    assert.ok(Math.abs(after.x - before.x) < 1e-6, `zoom invariance X (diff=${Math.abs(after.x - before.x)})`);
    assert.ok(Math.abs(after.y - before.y) < 1e-6, `zoom invariance Y (diff=${Math.abs(after.y - before.y)})`);
  }

  // Clamp check
  const camMax = createCamera2D({ viewportW: 800, viewportH: 600, baseVbW: 4800, baseVbH: 3400, zoom: 7 });
  const clampedHigh = zoomAtScreenPoint(camMax, 400, 300, 3);
  assert.equal(clampedHigh.zoom, 8);
  const clampedLow = zoomAtScreenPoint(camMax, 400, 300, 0.01);
  assert.equal(clampedLow.zoom, 0.25);
});

test('panByScreenDelta moves world under pointer by exact screen delta', () => {
  const cam1 = createCamera2D({
    viewportW: 1280,
    viewportH: 720,
    baseVbW: 5000,
    baseVbH: 3500,
    zoom: 1.5,
    panX: 100,
    panY: -50,
  });
  const worldPt = screenToWorld(500, 320, cam1);
  const nextPan = panByScreenDelta(cam1, 120, -80);
  const cam2 = createCamera2D({
    viewportW: 1280,
    viewportH: 720,
    baseVbW: 5000,
    baseVbH: 3500,
    zoom: 1.5,
    panX: nextPan.panX,
    panY: nextPan.panY,
  });
  const movedScreen = worldToScreen(worldPt.x, worldPt.y, cam2);
  assert.ok(Math.abs(movedScreen.x - 620) < 1e-9);
  assert.ok(Math.abs(movedScreen.y - 240) < 1e-9);
});

test('hitTestCadGrips picks nearest grip index within tolerance or -1', () => {
  const rect = { id: 'r1', type: 'rect', x: 100, y: 200, width: 600, height: 400 };
  const grips = getEntityGrips(rect);
  assert.equal(hitTestCadGrips({ x: 105, y: 205 }, rect, grips, 20), 0);
  assert.equal(hitTestCadGrips({ x: 695, y: 202 }, rect, grips, 20), 1);
  assert.equal(hitTestCadGrips({ x: 702, y: 598 }, rect, grips, 20), 2);
  assert.equal(hitTestCadGrips({ x: 98, y: 605 }, rect, grips, 20), 3);
  assert.equal(hitTestCadGrips({ x: 400, y: 400 }, rect, grips, 20), -1);
});

test('hitTestCadEntities detects line, wall, rect, circle, arc, polyline, and dim with stroke-over-interior priority', () => {
  const rect = { id: 'e_rect', type: 'rect', x: 0, y: 0, width: 1000, height: 800 };
  const line = { id: 'e_line', type: 'line', x1: 200, y1: 400, x2: 800, y2: 400 };
  const wall = { id: 'e_wall', type: 'wall', x1: -1000, y1: 0, x2: -200, y2: 0, thicknessMm: 100 };
  const circle = { id: 'e_circle', type: 'circle', cx: 1500, cy: 300, r: 200 };
  // Top semicircle centered at (2500, 0), radius 200, passing through (2500, 200)
  const arc = { id: 'e_arc', type: 'arc', x1: 2700, y1: 0, mx: 2500, my: 200, x2: 2300, y2: 0 };
  const poly = {
    id: 'e_poly',
    type: 'polyline',
    closed: false,
    points: [
      { x: 0, y: 1200 },
      { x: 400, y: 1200 },
      { x: 400, y: 1600 },
    ],
  };
  const dim = { id: 'e_dim', type: 'dim', x1: 1000, y1: 1200, x2: 1800, y2: 1200, offset: 140 };

  const entities = [rect, line, wall, circle, arc, poly, dim];

  // Line inside rect: stroke beats rect interior!
  assert.equal(hitTestCadEntities({ x: 500, y: 410 }, entities, 25)?.id, 'e_line');
  // Rect interior away from line
  assert.equal(hitTestCadEntities({ x: 500, y: 150 }, entities, 25)?.id, 'e_rect');
  // Rect border
  assert.equal(hitTestCadEntities({ x: 500, y: 5 }, entities, 25)?.id, 'e_rect');
  // Wall uses thicknessMm / 2 (50mm) + tolerance (25mm) = 75mm reach
  assert.equal(hitTestCadEntities({ x: -600, y: 65 }, entities, 25)?.id, 'e_wall');
  assert.equal(hitTestCadEntities({ x: -600, y: 90 }, entities, 25), null);
  // Circle perimeter & interior fallback
  assert.equal(hitTestCadEntities({ x: 1705, y: 300 }, entities, 25)?.id, 'e_circle');
  assert.equal(hitTestCadEntities({ x: 1510, y: 300 }, entities, 25)?.id, 'e_circle');
  assert.equal(hitTestCadEntities({ x: 1760, y: 300 }, entities, 25), null);
  // Arc: hits along top semicircle (y = +200), misses opposite bottom semicircle (y = -200)!
  assert.equal(hitTestCadEntities({ x: 2500, y: 208 }, entities, 25)?.id, 'e_arc');
  assert.equal(hitTestCadEntities({ x: 2500, y: -200 }, entities, 25), null);
  // Polyline segment
  assert.equal(hitTestCadEntities({ x: 408, y: 1400 }, entities, 25)?.id, 'e_poly');
  // Dim: hits on offset dimension line (y = 1200 + 140 = 1340) AND base segment
  assert.equal(hitTestCadEntities({ x: 1400, y: 1345 }, entities, 25)?.id, 'e_dim');
  assert.equal(hitTestCadEntities({ x: 1400, y: 1205 }, entities, 25)?.id, 'e_dim');
  // Empty space
  assert.equal(hitTestCadEntities({ x: -2000, y: -2000 }, entities, 25), null);
});

test('hitTestLayoutUnits detects back, left, right floor/wall units and islands accurately', () => {
  const wallUnits = [
    { id: 'b1', title: 'زمینی پشت', category: 'base', wallSide: 'back', width: 800, height: 850, depth: 560 },
    { id: 'w1', title: 'هوایی پشت', category: 'wall', wallSide: 'back', width: 800, height: 720, depth: 340 },
    { id: 'l1', title: 'زمینی چپ', category: 'base', wallSide: 'left', width: 600, height: 850, depth: 560 },
    { id: 'r1', title: 'زمینی راست', category: 'base', wallSide: 'right', width: 600, height: 850, depth: 560 },
    { id: 'isl1', title: 'جزیره', category: 'island', width: 1600, height: 900, depth: 900, planX: 100, planY: 1300 },
  ];
  const layout = computeKitchenLayout(wallUnits, {
    shape: 'u_shape',
    backWallMm: 3600,
    leftWallMm: 2600,
    rightWallMm: 2600,
  });

  // Wall unit overlaps top 340mm of back base unit -> wall unit wins when includeWall=true
  const wallHit = hitTestLayoutUnits({ x: -1400, y: -200 }, layout, wallUnits);
  assert.equal(wallHit?.unit.id, 'w1');
  assert.equal(wallHit?.kind, 'wall');
  assert.equal(wallHit?.wallSide, 'back');

  // Front strip of back base unit (y = -320 + 450 = 130, beyond wall unit depth 340) -> floor unit wins
  const backFloorHit = hitTestLayoutUnits({ x: -1400, y: 130 }, layout, wallUnits);
  assert.equal(backFloorHit?.unit.id, 'b1');
  assert.equal(backFloorHit?.kind, 'floor');

  // Left wall unit rect: x in [-1800, -1240], y in [-320 + 560, -320 + 560 + 600] = [240, 840]
  const leftRect = unitPlanRect(layout.floorPlacements.find((u) => u.id === 'l1'), layout, 'floor');
  assert.equal(leftRect.x, -1800);
  const leftHit = hitTestLayoutUnits({ x: -1500, y: 500 }, layout, wallUnits);
  assert.equal(leftHit?.unit.id, 'l1');
  assert.equal(leftHit?.wallSide, 'left');

  // Right wall unit rect: x in [1800 - 560, 1800] = [1240, 1800]
  const rightHit = hitTestLayoutUnits({ x: 1500, y: 300 }, layout, wallUnits);
  assert.equal(rightHit?.unit.id, 'r1');
  assert.equal(rightHit?.wallSide, 'right');

  // Island centered at (100, 1300) size 1600x900 -> x in [-700, 900], y in [850, 1750]
  const islHit = hitTestLayoutUnits({ x: 100, y: 1300 }, layout, wallUnits);
  assert.equal(islHit?.unit.id, 'isl1');
  assert.equal(islHit?.kind, 'island');
  assert.equal(islHit?.wallSide, 'island');

  // Respects includeWall=false option
  const floorOnlyHit = hitTestLayoutUnits({ x: -1400, y: -200 }, layout, wallUnits, { includeWall: false });
  assert.equal(floorOnlyHit?.unit.id, 'b1');
});
