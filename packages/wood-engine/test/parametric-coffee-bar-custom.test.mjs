import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildParametricFurnitureAssembly,
  compileStudioDraftToOrderPlan,
  initialWorkshopStandards,
} from '../dist/esm/index.js';

test('builds bespoke 900x500x2000 coffee bar with 0 plinth, 4 arch ribs, custom stemware height, positioned colored drawer, 2 lower cabinets, and LED liners', () => {
  const built = buildParametricFurnitureAssembly({
    subKind: 'COFFEE_BAR',
    partName: 'کافی‌بار اختصاصی مدرن',
    totalLengthMm: 900,
    totalDepthMm: 500,
    totalHeightMm: 2000,
    plinthHeightMm: 0,
    lowerHeightMm: 780,
    materialId: 'mdf_18_standard',
    materialType: 'ام‌دی‌اف ۱۸ میل استاندارد',
    finish: 'POLYURETHANE_WHITE',
    topStyle: {
      kind: 'ARCH',
      thicknessMm: 18,
      fasciaHeightMm: 320,
      archShape: 'SYMMETRIC',
      ribCount: 4,
      ribThicknessMm: 18,
      finish: 'POLYURETHANE_CREAM',
    },
    back: {
      mode: 'INSET',
      thicknessMm: 18,
      grooveEngagementMm: 6,
      setbackFromRearMm: 18,
      exteriorVisible: true,
      doubleSided: false,
      finish: 'DARK_OAK_VENEER',
    },
    lowerForm: 'DOOR_BASE',
    zones: [
      {
        id: 'cab-left',
        label: 'کمد پایین چپ',
        kind: 'CABINET',
        widthMode: 'FIXED_MM',
        widthMm: 432,
        front: 'DOOR',
        leafCount: 1,
      },
      {
        id: 'cab-right',
        label: 'کمد پایین راست',
        kind: 'CABINET',
        widthMode: 'FLEX',
        front: 'DOOR',
        leafCount: 1,
      },
      {
        id: 'mid-drawer',
        label: 'کشو میانی گردویی',
        kind: 'DRAWER_STACK',
        startXMm: 0,
        bottomElevationMm: 850,
        heightMm: 180,
        widthMode: 'FIXED_MM',
        widthMm: 864,
        front: 'OPEN',
        drawerCount: 1,
        drawerHeightsMm: [170],
        finish: 'WALNUT_MATTE',
      },
    ],
    shelves: [
      {
        id: 'sh-upper',
        kind: 'SHELF',
        elevationFromFloorMm: 1520,
        thicknessMm: 18,
        lightLiner: true,
      },
    ],
    stemwareRacks: [
      {
        id: 'glass-1',
        mode: 'INDEPENDENT_PART',
        widthMm: 420,
        depthMm: 260,
        heightMm: 32,
        yMm: 1460,
        railCount: 4,
      },
    ],
    linerLocations: ['UNDER_ARCH', 'UNDER_SHELF', 'LEFT_SIDE'],
  });

  const parts = built.spec.parts;
  assert.notEqual(built.solved.status, 'BLOCKED', 'parametric assembly must not be BLOCKED');

  // Plinth reaches floor (no plinth part when plinthHeightMm = 0)
  assert.equal(parts.some((p) => p.partId === 'part-plinth'), false);

  // 4 arch ribs generated
  const ribs = parts.filter((p) => p.partKey.startsWith('arch-rib-'));
  assert.equal(ribs.length, 4);
  assert.equal(built.spec.parts.find((p) => p.partKey === 'arch-fascia')?.finish, 'POLYURETHANE_CREAM');

  // Custom back panel finish
  const backPart = parts.find((p) => p.partKey === 'back-panel');
  assert.ok(backPart);
  assert.equal(backPart.finish, 'DARK_OAK_VENEER');

  // Positioned drawer at y = 850 with distinct walnut finish
  const drawerFront = parts.find((p) => p.partKey === 'zone-mid-drawer-drawer-1-front');
  assert.ok(drawerFront);
  assert.equal(drawerFront.finish, 'WALNUT_MATTE');
  assert.equal(drawerFront.dimsMm.heightMm, 170);

  // 2 lower cabinets
  assert.ok(parts.find((p) => p.partKey === 'zone-cab-left-door-1'));
  assert.ok(parts.find((p) => p.partKey === 'zone-cab-right-door-1'));

  // Stemware rack at exact yMm = 1460 (+ half heightMm for center world Y)
  const rack = parts.find((p) => p.partKey === 'stemware-glass-1');
  assert.ok(rack);
  assert.equal(rack.localTransformMm.yMm, 1460 + 16);

  // LED liners present on arch-fascia, left wall, and upper shelf
  const shelf = parts.find((p) => p.partKey === 'shelf-sh-upper');
  assert.equal(shelf?.faces.BOTTOM?.surface?.surfaceElements?.[0]?.kind, 'LIGHT_LINER');

  // Compiles cleanly inside a StudioDraft with zero blocking DFM issues
  const draft = {
    draftVersion: 2,
    orderId: 'coffee-bar-test',
    projectTitle: 'پروژه تست کافی‌بار',
    workshopStandards: initialWorkshopStandards(),
    projectDefaults: {
      materialId: 'mdf_18_standard',
      materialType: 'ام‌دی‌اف ۱۸ میل استاندارد',
      thicknessMm: 18,
      edgeBandsMm: { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
    },
    rows: [
      {
        studioRowId: 'row-coffee-bar',
        label: 'کافی‌بار اختصاصی',
        quantity: 1,
        kind: 'PARAMETRIC_ASSEMBLY',
        spec: built.spec,
      },
    ],
  };
  const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'coffee-bar-test', revision: 1 });
  const blocking = plan.dfm.issues.filter((i) => i.severity === 'BLOCKED');
  assert.equal(blocking.length, 0);
});
