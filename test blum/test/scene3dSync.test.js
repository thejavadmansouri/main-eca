import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeKitchenLayout } from '../src/utils/kitchenLayoutEngine.js';
import {
  MM_TO_M,
  extrudeRectMeters,
  planToScene,
} from '../src/utils/roomGeometry.js';
import { roomUtilityScenePos } from '../src/utils/renderer3dFactory.js';
import { roomUtilityPlanPos } from '../src/utils/planCanvasRenderer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const kitchen3dSrc = fs.readFileSync(
  path.join(rootDir, 'src/components/KitchenWallLayout3D.jsx'),
  'utf8',
);
const viewport3dSrc = fs.readFileSync(
  path.join(rootDir, 'src/components/Viewport3D.jsx'),
  'utf8',
);
const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

test('WebGPU safety: neither KitchenWallLayout3D nor Viewport3D imports drei Grid or Line and both use native gridHelper', () => {
  for (const [label, src] of [
    ['KitchenWallLayout3D.jsx', kitchen3dSrc],
    ['Viewport3D.jsx', viewport3dSrc],
  ]) {
    const dreiImport = src.match(/import\s*\{([^}]+)\}\s*from\s*['"]@react-three\/drei['"]/);
    assert.ok(dreiImport, `${label} must import OrbitControls from @react-three/drei`);
    const importedNames = dreiImport[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    assert.deepEqual(
      importedNames,
      ['OrbitControls'],
      `${label} should only import OrbitControls from @react-three/drei (no WebGL-only Grid/Line)`,
    );
    assert.ok(src.includes('<gridHelper'), `${label} must use native Three <gridHelper />`);
    assert.equal(src.includes('<Grid'), false, `${label} must not render drei <Grid />`);
    assert.equal(src.includes('<Line'), false, `${label} must not render drei <Line />`);

    const canvasSlice = src.slice(src.indexOf('<Canvas'), src.indexOf('</Canvas>'));
    assert.equal(
      /var\(--t-/.test(canvasSlice),
      false,
      `${label} <Canvas> must never pass CSS var(--t-...) to Three.js materials`,
    );
  }
});

test('Renderer factory wiring: KitchenWallLayout3D and Viewport3D memoize createStudioGlFactory and preserve contracts', () => {
  assert.ok(kitchen3dSrc.includes('createStudioGlFactory'));
  assert.ok(/useMemo\(\s*\(\)\s*=>\s*createStudioGlFactory\(/.test(kitchen3dSrc));
  assert.ok(kitchen3dSrc.includes('gl={glFactory}'));
  assert.ok(kitchen3dSrc.includes('data-render-backend={renderBackend}'));
  assert.ok(kitchen3dSrc.includes('studio-view-rail'));
  assert.ok(kitchen3dSrc.includes('studio-view-footer'));
  assert.ok(kitchen3dSrc.includes('studio-scene'));

  assert.ok(viewport3dSrc.includes('createStudioGlFactory'));
  assert.ok(/useMemo\(\s*\(\)\s*=>\s*createStudioGlFactory\(/.test(viewport3dSrc));
  assert.ok(viewport3dSrc.includes('preserveDrawingBuffer: true'));
  assert.ok(viewport3dSrc.includes('gl={glFactory}'));
  assert.ok(/useDoorStore\(\s*useShallow\(/.test(viewport3dSrc));
});

test('SSOT extrusion, WebGPU-safe CAD 3D rendering, and upgraded 3D utilities are wired in KitchenWallLayout3D', () => {
  // WASM extrudeRectMeters SSOT
  assert.ok(kitchen3dSrc.includes('extrudeRectMeters'));
  assert.ok(kitchen3dSrc.includes('extrudeRectMeters(rect, bottomMm, heightMm)'));

  // Native CadFloorLine with BufferGeometry + disposal
  assert.ok(kitchen3dSrc.includes('function CadFloorLine'));
  assert.ok(kitchen3dSrc.includes('new THREE.BufferGeometry()'));
  assert.ok(kitchen3dSrc.includes('geometry.dispose()'));
  assert.ok(kitchen3dSrc.includes('<line geometry={geometry}>'));
  assert.ok(kitchen3dSrc.includes('<lineBasicMaterial'));

  // Extruded CAD panels (rect + closed polyline) + DRILL_35 + arc/circle/wall
  assert.ok(kitchen3dSrc.includes('function CadExtrudedPolygon'));
  assert.ok(kitchen3dSrc.includes('new THREE.ExtrudeGeometry'));
  assert.ok(kitchen3dSrc.includes('function CadEntities3D'));
  assert.ok(kitchen3dSrc.includes('freeWallPolygon(ent)'));
  assert.ok(kitchen3dSrc.includes("ent.layer === 'DRILL_35'"));
  assert.ok(kitchen3dSrc.includes('arcThrough'));
  assert.ok(kitchen3dSrc.includes('curveSegments'));

  // Room-level 3D utilities with missing-wall null guard
  assert.ok(kitchen3dSrc.includes('function RoomUtilities3D'));
  assert.ok(kitchen3dSrc.includes('const pos = roomUtilityScenePos(ut, layout)'));
  assert.ok(kitchen3dSrc.includes('if (!pos) return null'));
  assert.ok(kitchen3dSrc.includes('<RoomUtilities3D'));

  // Unit-level utilities rendered on BOTH floor units and wall units across all kinds
  const unitPipesCalls = kitchen3dSrc.match(/<UnitUtilityPipes3D\b/g) || [];
  assert.equal(
    unitPipesCalls.length,
    2,
    'UnitUtilityPipes3D must be rendered for both floorPlacements and wallPlacements',
  );
  for (const kind of ['pillar', 'outlet', 'hood_vent', 'package', 'drain', 'gas_pipe']) {
    assert.ok(
      kitchen3dSrc.includes(`'${kind}'`),
      `KitchenWallLayout3D must support utility kind '${kind}'`,
    );
  }
});

test('2D/3D SSOT parity: extrudeRectMeters and roomUtilityScenePos match 2D Canvas coordinates exactly', () => {
  const layout = computeKitchenLayout([], {
    shape: 'l_shape',
    backWallMm: 3600,
    leftWallMm: 2400,
    ceilingHeightMm: 2800,
    columns: [{ id: 'c1', wallSide: 'back', offsetMm: 1000, widthMm: 300, depthMm: 250, heightMm: 2800 }],
    openings: [{ id: 'w1', kind: 'window', wallSide: 'left', offsetMm: 600, widthMm: 1000, heightMm: 1100, sillMm: 1100 }],
    utilities: [
      { id: 'u_back', kind: 'water_pipe', wallSide: 'back', offsetMm: 900 },
      { id: 'u_left', kind: 'hood_vent', wallSide: 'left', offsetMm: 1200 },
      { id: 'u_right_missing', kind: 'gas_pipe', wallSide: 'right', offsetMm: 500 },
      { id: 'u_floor', kind: 'drain', wallSide: 'floor', planX: 250, planY: 1400 },
    ],
  });

  // Wall & column extrudeRectMeters match 2D rects within 1e-9
  const backBox = extrudeRectMeters(layout.wallGeometry.back.rect, 0, 2800);
  const col = layout.room.columns[0];
  const colBox = extrudeRectMeters(col.rect, 0, col.heightMm);
  assert.ok(Math.abs((colBox.cz - colBox.sz / 2) - (backBox.cz + backBox.sz / 2)) < 1e-9);

  const win = layout.room.openings[0];
  const winBox = extrudeRectMeters(win.rect, win.bottomMm, win.heightMm);
  assert.ok(Math.abs(winBox.cy - (win.bottomMm + win.heightMm / 2) * MM_TO_M) < 1e-9);

  // Room utilities: exact 2D <-> 3D coordinate parity + null on missing right wall in L-shape
  for (const ut of layout.room.utilities) {
    const pos2d = roomUtilityPlanPos(ut, layout);
    const pos3d = roomUtilityScenePos(ut, layout);
    if (ut.wallSide === 'right') {
      assert.equal(pos2d, null);
      assert.equal(pos3d, null);
    } else {
      assert.ok(pos2d && pos3d);
      const expectedScene = planToScene(pos2d.planX, pos2d.planY);
      assert.ok(Math.abs(pos3d.x - expectedScene.x) < 1e-9);
      assert.ok(Math.abs(pos3d.z - expectedScene.z) < 1e-9);
    }
  }
});

test('package.json registers both renderer3dFactory.test.js and scene3dSync.test.js in test script', () => {
  const testScript = String(pkgJson?.scripts?.test || '');
  assert.ok(testScript.includes('test/renderer3dFactory.test.js'));
  assert.ok(testScript.includes('test/scene3dSync.test.js'));
});
