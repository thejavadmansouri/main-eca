import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);
const cjsEngine = require('../dist/cjs/index.js');

test('2.1A OptionRegistry: tree-aware inheritance across WorkshopStandard -> ProjectDefaults -> Row -> partEdges -> Face -> faceEdges -> Zone -> nested zones -> zoneEdges', () => {
  const std = engine.initialWorkshopStandards(); // pressOversizePerSideMm: 10
  const tree = engine.resolveOptionTree({
    rowKind: 'FLAT_PANEL',
    workshopStandards: std,
    projectDefaults: {
      pressOversizePerSideMm: { state: 'VALUE', value: 12 },
      options: {
        'finish.coating': { state: 'VALUE', value: 'MEMBRANE' },
        'edge.miter': { state: 'VALUE', value: '45_all' },
      },
    },
    rowOptions: {
      'allowance.pressOversizePerSideMm': { state: 'EXPLICIT_ZERO' },
      'facade.glass': { state: 'VALUE', value: '2x2' },
    },
    partEdges: {
      L1: {
        'edge.miter': { state: 'DISABLED' },
      },
    },
    faceOptions: {
      'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
      'lighting.liner': { state: 'VALUE', value: 'vertical' },
    },
    faceEdges: {
      L1: {
        'facade.cornerRadiusMm': { state: 'VALUE', value: 15 },
      },
    },
    zonePath: [
      {
        zoneId: 'outer-zone',
        options: {
          'lighting.liner': { state: 'VALUE', value: 'recessed' },
          'decor.steelStrip': { state: 'VALUE', value: 'gold' },
        },
      },
      {
        zoneId: 'inner-zone',
        options: {
          'decor.steelStrip': { state: 'VALUE', value: 'silver' },
        },
        zoneEdges: {
          L1: {
            'edge.miter': { state: 'VALUE', value: '45_left' },
          },
        },
      },
    ],
    edge: 'L1',
  });

  // EXPLICIT_ZERO at ROW short-circuits ProjectDefault(12) and WorkshopStandard(10)
  assert.equal(tree['allowance.pressOversizePerSideMm'].state, 'EXPLICIT_ZERO');
  assert.equal(tree['allowance.pressOversizePerSideMm'].effectiveValue, 0);
  assert.equal(tree['allowance.pressOversizePerSideMm'].enabled, true);
  assert.equal(tree['allowance.pressOversizePerSideMm'].inheritedFrom, 'ROW');

  // FACE overrides PROJECT_DEFAULT
  assert.equal(tree['finish.coating'].effectiveValue, 'POLYURETHANE');
  assert.equal(tree['finish.coating'].inheritedFrom, 'FACE');

  // Outer ZONE overrides FACE
  assert.equal(tree['lighting.liner'].effectiveValue, 'recessed');
  assert.equal(tree['lighting.liner'].inheritedFrom, 'ZONE');

  // Inner nested ZONE overrides outer ZONE
  assert.equal(tree['decor.steelStrip'].effectiveValue, 'silver');
  assert.equal(tree['decor.steelStrip'].inheritedFrom, 'ZONE');

  // ZONE_EDGE overrides PART_EDGE(DISABLED) and PROJECT_DEFAULT
  assert.equal(tree['edge.miter'].effectiveValue, '45_left');
  assert.equal(tree['edge.miter'].inheritedFrom, 'ZONE_EDGE');

  // FACE_EDGE resolves when zone does not override
  assert.equal(tree['facade.cornerRadiusMm'].effectiveValue, 15);
  assert.equal(tree['facade.cornerRadiusMm'].inheritedFrom, 'FACE_EDGE');

  // DISABLED at PART_EDGE without zone override short-circuits
  const partEdgeTree = engine.resolveOptionTree({
    rowKind: 'FLAT_PANEL',
    workshopStandards: std,
    projectDefaults: { options: { 'edge.miter': { state: 'VALUE', value: '45_all' } } },
    partEdges: { L1: { 'edge.miter': { state: 'DISABLED' } } },
    edge: 'L1',
  });
  assert.equal(partEdgeTree['edge.miter'].state, 'DISABLED');
  assert.equal(partEdgeTree['edge.miter'].enabled, false);
  assert.equal(partEdgeTree['edge.miter'].effectiveValue, undefined);
  assert.equal(partEdgeTree['edge.miter'].inheritedFrom, 'PART_EDGE');
});

test('2.1A OptionRegistry: validateOptionsAgainstRegistry enforces conflictsWith, requires, scope, appliesTo, and schemaVersion', () => {
  // conflictsWith: facade.glass + facade.slat
  const conflictIssues = engine.validateOptionsAgainstRegistry(
    {
      'facade.glass': { state: 'VALUE', value: '2x2' },
      'facade.slat': { state: 'VALUE', value: 'vertical' },
    },
    'ROW',
    'FLAT_PANEL',
  );
  assert.ok(conflictIssues.some(i => i.code === 'OPTION_CONFLICT' && i.severity === 'BLOCKED'));

  // requires: hardware.hingeCount without hardware.hingeSide
  const missingReq = engine.validateOptionsAgainstRegistry(
    {
      'hardware.hingeCount': { state: 'VALUE', value: 3 },
    },
    'ROW',
    'FLAT_PANEL',
  );
  assert.ok(missingReq.some(i => i.code === 'OPTION_DEPENDENCY_MISSING' && i.severity === 'BLOCKED'));

  const satisfiedReq = engine.validateOptionsAgainstRegistry(
    {
      'hardware.hingeSide': { state: 'VALUE', value: 'left' },
      'hardware.hingeCount': { state: 'VALUE', value: 3 },
    },
    'ROW',
    'FLAT_PANEL',
  );
  assert.equal(satisfiedReq.length, 0);

  // scope & appliesTo & schemaVersion violations
  const scopeRowIssues = engine.validateOptionsAgainstRegistry(
    {
      'curve.skin': { state: 'VALUE', value: '5+3' },
    },
    'ZONE',
    'FLAT_PANEL',
    { expectedSchemaVersion: 99 },
  );
  assert.ok(scopeRowIssues.some(i => i.code === 'OPTION_SCOPE_INVALID'));
  assert.ok(scopeRowIssues.some(i => i.code === 'OPTION_ROW_KIND_INVALID'));
  assert.ok(scopeRowIssues.some(i => i.code === 'OPTION_SCHEMA_VERSION_MISMATCH'));
});

test('2.1A OptionRegistry: bidirectional legacy DoorControlSpecs adapter preserves EXPLICIT_ZERO and DISABLED', () => {
  const legacy = {
    doorModelCode: 'DN 2030',
    ralCode: 'RAL 7035',
    ralNameFa: 'طوسی روشن',
    colorHex: '#D7D7D7',
    colorAssignMode: 'RAL',
    hingeSide: 'left',
    hingeCount: 3,
    steelStrip: 'gold',
    liner: 'none',
    miter: '45_top',
    cncOversizeMm: 0,
    doorControlSpecs: {
      finishType: 'POLYURETHANE',
      glassPattern: '2x2',
      handleType: 'two_hole_160',
      handlePosition: 'center',
      doubleSidedFinish: 'same_color',
      backGroove: 'back_left',
      shelfPins: 'system32_mid',
      cornerRadiusMm: '0',
      edgeThicknessMm: '2',
      grainDirection: 'vertical',
      packaging: 'premium',
    },
  };

  const canonicalOpts = engine.legacyDoorControlSpecsToOptions(legacy);
  assert.deepEqual(canonicalOpts['allowance.pressOversizePerSideMm'], { state: 'EXPLICIT_ZERO' });
  assert.deepEqual(canonicalOpts['facade.cornerRadiusMm'], { state: 'EXPLICIT_ZERO' });
  assert.deepEqual(canonicalOpts['lighting.liner'], { state: 'DISABLED' });
  assert.deepEqual(canonicalOpts['grain.direction'], { state: 'VALUE', value: 'LENGTHWISE' });

  const backToLegacy = engine.optionsToLegacyDoorControlSpecs(canonicalOpts);
  assert.equal(backToLegacy.doorModelCode, 'DN 2030');
  assert.equal(backToLegacy.ralCode, 'RAL 7035');
  assert.equal(backToLegacy.hingeSide, 'left');
  assert.equal(backToLegacy.hingeCount, 3);
  assert.equal(backToLegacy.cncOversizeMm, 0);
  assert.equal(backToLegacy.liner, 'none');
  assert.equal(backToLegacy.doorControlSpecs?.finishType, 'POLYURETHANE');
  assert.equal(backToLegacy.doorControlSpecs?.glassPattern, '2x2');
  assert.equal(backToLegacy.doorControlSpecs?.cornerRadiusMm, '0');
  assert.equal(backToLegacy.doorControlSpecs?.grainDirection, 'vertical');

  assert.deepEqual(cjsEngine.legacyDoorControlSpecsToOptions(legacy), canonicalOpts);
});

test('2.1A OptionRegistry wires into compileStudioDraftToOrderPlan (hash, cncOps, route, dfm, cutDims) and strict FaceCanvas schema', () => {
  const std = engine.initialWorkshopStandards();
  for (const k of engine.CALIBRATION_KEYS) {
    std.calibration.standards[k] = { status: 'WORKSHOP_VERIFIED' };
  }

  const canvasWithTreeOpts = {
    faceId: 'f-tree',
    margins: { top: 40, bottom: 40, left: 40, right: 40 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: true,
    split: 'VERTICAL',
    dividerMm: 0,
    options: { 'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' } },
    faceEdges: { L1: { 'edge.miter': { state: 'VALUE', value: '45_left' } } },
    zones: [{
      id: 'z1',
      size: { unit: 'FLEX', weight: 1 },
      profile: 'SHAKER',
      depthMm: 3,
      options: { 'decor.steelStrip': { state: 'VALUE', value: 'gold' } },
      zoneEdges: { W1: { 'edge.miter': { state: 'DISABLED' } } },
    }],
  };
  assert.equal(engine.faceCanvasSchema.safeParse(canvasWithTreeOpts).success, true);

  const baseDraft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: {
      materialId: 'oak_18',
      thicknessMm: 18,
      options: {
        'allowance.pressOversizePerSideMm': { state: 'EXPLICIT_ZERO' },
        'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
      },
    },
    rows: [{
      studioRowId: 'Opt-Door-1',
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        widthMm: 500,
        heightMm: 700,
        thicknessMm: 18,
        canvas: canvasWithTreeOpts,
      },
      options: {
        'hardware.hingeSide': { state: 'VALUE', value: 'left' },
        'hardware.hingeCount': { state: 'VALUE', value: 2 },
        'facade.glass': { state: 'VALUE', value: '2x2' },
      },
    }],
  };

  const plan = engine.compileStudioDraftToOrderPlan(baseDraft, { orderId: 'ORD-OPT-1' });
  assert.equal(plan.dfm.status, 'OK');
  const bom = plan.rows[0].bomItems[0];
  assert.deepEqual(bom.cutDims, { widthMm: 500, heightMm: 700 });
  assert.equal(bom.finish, 'POLYURETHANE');
  assert.ok(bom.cncOps.some(op => op.type === 'GLASS_CUTOUT'));
  assert.ok(bom.cncOps.some(op => op.type === 'HINGE_CUP_DRILL'));
  assert.ok(bom.route.stations.includes('GLASS'));
  assert.ok(bom.route.stations.includes('DRILL'));
  assert.ok(bom.route.stations.includes('PAINT'));

  // Changing an option updates rowEngineeringHash
  const changedOptDraft = structuredClone(baseDraft);
  changedOptDraft.rows[0].options['facade.glass'] = { state: 'VALUE', value: '3x2' };
  const plan2 = engine.compileStudioDraftToOrderPlan(changedOptDraft, { orderId: 'ORD-OPT-1' });
  assert.notEqual(plan.rows[0].rowEngineeringHash, plan2.rows[0].rowEngineeringHash);
});

test('Gate 2 m1: INHERITED on spec/projectDefaults legacy fields does not shadow row.options / projectDefaults.options', () => {
  const std = engine.initialWorkshopStandards(); // pressOversizePerSideMm: 10, cncTrimOversizePerSideMm: 0
  for (const k of engine.CALIBRATION_KEYS) {
    std.calibration.standards[k] = { status: 'WORKSHOP_VERIFIED' };
  }

  // Row-level: spec fields are INHERITED, row.options has explicit values
  const rowOptsDraft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: {
      materialId: 'oak_18',
      thicknessMm: 18,
    },
    rows: [{
      studioRowId: 'M1-Row-Opts',
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        widthMm: 500,
        heightMm: 700,
        thicknessMm: 18,
        pressOversizePerSideMm: { state: 'INHERITED' },
        cncTrimOversizePerSideMm: { state: 'INHERITED' },
        edgeBandsMm: { state: 'INHERITED' },
        ignoreUnderMm: { state: 'INHERITED' },
      },
      options: {
        'allowance.pressOversizePerSideMm': { state: 'EXPLICIT_ZERO' },
        'allowance.cncTrimOversizePerSideMm': { state: 'VALUE', value: 3 },
        'edge.bandsMm': { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
        'allowance.ignoreUnderMm': { state: 'EXPLICIT_ZERO' },
      },
    }],
  };
  const rowPlan = engine.compileStudioDraftToOrderPlan(rowOptsDraft, { orderId: 'ORD-M1-ROW' });
  assert.equal(rowPlan.dfm.status, 'OK');
  // 500 - 2 - 2 + 2*(0 + 3) = 502; 700 - 2 - 2 + 2*(0 + 3) = 702
  assert.deepEqual(rowPlan.rows[0].bomItems[0].cutDims, { widthMm: 502, heightMm: 702 });

  // Project-level: projectDefaults legacy fields are INHERITED, projectDefaults.options has explicit values
  const projOptsDraft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: {
      materialId: 'oak_18',
      thicknessMm: 18,
      pressOversizePerSideMm: { state: 'INHERITED' },
      cncTrimOversizePerSideMm: { state: 'INHERITED' },
      edgeBandsMm: { state: 'INHERITED' },
      ignoreUnderMm: { state: 'INHERITED' },
      options: {
        'allowance.pressOversizePerSideMm': { state: 'VALUE', value: 4 },
        'allowance.cncTrimOversizePerSideMm': { state: 'EXPLICIT_ZERO' },
        'edge.bandsMm': { state: 'VALUE', value: { L1: 1, L2: 1, W1: 1, W2: 1 } },
      },
    },
    rows: [{
      studioRowId: 'M1-Proj-Opts',
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        widthMm: 500,
        heightMm: 700,
        thicknessMm: 18,
        pressOversizePerSideMm: { state: 'INHERITED' },
        cncTrimOversizePerSideMm: { state: 'INHERITED' },
        edgeBandsMm: { state: 'INHERITED' },
      },
    }],
  };
  const projPlan = engine.compileStudioDraftToOrderPlan(projOptsDraft, { orderId: 'ORD-M1-PROJ' });
  assert.equal(projPlan.dfm.status, 'OK');
  // 500 - 1 - 1 + 2*(4 + 0) = 506; 700 - 1 - 1 + 2*(4 + 0) = 706
  assert.deepEqual(projPlan.rows[0].bomItems[0].cutDims, { widthMm: 506, heightMm: 706 });

  // Verify agreement with resolveOptionTree
  const tree = engine.resolveOptionTree({
    rowKind: 'FLAT_PANEL',
    workshopStandards: std,
    projectDefaults: projOptsDraft.projectDefaults,
  });
  assert.equal(tree['allowance.pressOversizePerSideMm'].effectiveValue, 4);
  assert.equal(tree['allowance.cncTrimOversizePerSideMm'].effectiveValue, 0);
});

function makeVerifiedStandardsForOptionTests() {
  const std = engine.initialWorkshopStandards();
  for (const k of engine.CALIBRATION_KEYS) {
    std.calibration.standards[k] = { status: 'WORKSHOP_VERIFIED' };
  }
  std.sheetLimits.sheet_std = {
    widthMm: 2800,
    heightMm: 2070,
    bendable: true,
    bendDirection: 'BOTH',
    allowedGrain: 'ANY',
    materialIds: ['oak_18', 'raw_mdf_16', 'sub_mdf_16'],
    verificationStatus: 'WORKSHOP_VERIFIED',
  };
  std.materialLimits.oak_18 = {
    minRadiusMm: 250,
    thicknessToleranceMm: 0.2,
    adhesiveMm: 0,
    veneerMm: 0,
    bendable: true,
    structuralGrade: 'STRUCTURAL_MDF',
    verificationStatus: 'MATERIAL_VERIFIED',
  };
  return std;
}

test('Gate 2 m2: OptionRegistry cncOpsBuilder, routeStations, dfmRules, and faceCanvas/faceEdges/zoneEdges validation wire into COLUMN and CURVE_ARCH', () => {
  const std = makeVerifiedStandardsForOptionTests();

  // 1. COLUMN (REGULAR + COMPOSITE_STRIPS) option outputs (cncOps, routeStations, finish)
  const colDraft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: { materialId: 'oak_18', thicknessMm: 18 },
    rows: [
      {
        studioRowId: 'Col-Poly-Opts',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 2000,
            thicknessMm: 18,
            sideCount: 4,
            diameterMm: 350,
            diameterType: 'INSCRIBED',
            faces: [
              {
                faceId: 'col-f0',
                margins: { top: 40, bottom: 40, left: 40, right: 40 },
                offsetX: 0,
                offsetY: 0,
                mirror: 'NONE',
                symmetric: true,
                split: 'VERTICAL',
                dividerMm: 0,
                options: {
                  'facade.glass': { state: 'VALUE', value: '2x2' },
                  'finish.coating': { state: 'VALUE', value: 'MEMBRANE' },
                },
                zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
              },
            ],
          },
        },
      },
      {
        studioRowId: 'Col-Comp-Opts',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'CUSTOMER_CUTLIST',
            strips: [
              {
                id: 's-wide',
                widthMm: 300,
                heightMm: 2000,
                quantity: 1,
                thicknessMm: 18,
                canvas: {
                  faceId: 's-wide-face',
                  margins: { top: 40, bottom: 40, left: 40, right: 40 },
                  offsetX: 0,
                  offsetY: 0,
                  mirror: 'NONE',
                  symmetric: true,
                  split: 'VERTICAL',
                  dividerMm: 0,
                  options: {
                    'facade.slat': { state: 'VALUE', value: 'vertical' },
                    'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
                  },
                  zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
                },
              },
            ],
          },
        },
      },
    ],
  };

  const colPlan = engine.compileStudioDraftToOrderPlan(colDraft, { orderId: 'ORD-M2-COL' });
  assert.equal(colPlan.dfm.status, 'OK');
  const polyF0Bom = colPlan.rows[0].bomItems.find(b => b.faceId === 'col-f0');
  assert.ok(polyF0Bom);
  assert.equal(polyF0Bom.finish, 'MEMBRANE');
  assert.ok(polyF0Bom.cncOps.some(op => op.type === 'GLASS_CUTOUT' && op.pattern === '2x2'));
  assert.ok(polyF0Bom.route.stations.includes('GLASS'));
  assert.ok(polyF0Bom.route.stations.includes('VACUUM'));

  const compWideBom = colPlan.rows[1].bomItems.find(b => b.partKey === 'strip-s-wide');
  assert.ok(compWideBom);
  assert.equal(compWideBom.finish, 'POLYURETHANE');
  assert.ok(compWideBom.cncOps.some(op => op.type === 'SLAT_GROOVE' && op.direction === 'vertical'));
  assert.ok(compWideBom.route.stations.includes('PAINT'));

  // 2. COLUMN dfmRules (glass cutout on narrow 150mm strip -> GLASS_CUTOUT_PANEL_TOO_SMALL)
  const narrowGlassDraft = structuredClone(colDraft);
  narrowGlassDraft.rows = [narrowGlassDraft.rows[1]];
  narrowGlassDraft.rows[0].spec.columnSpec.strips[0].widthMm = 150;
  narrowGlassDraft.rows[0].spec.columnSpec.strips[0].canvas.options = {
    'facade.glass': { state: 'VALUE', value: '2x2' },
  };
  const narrowGlassPlan = engine.compileStudioDraftToOrderPlan(narrowGlassDraft, { orderId: 'ORD-M2-DFM' });
  assert.equal(narrowGlassPlan.dfm.status, 'BLOCKED');
  assert.ok(narrowGlassPlan.dfm.issues.some(i => i.code === 'GLASS_CUTOUT_PANEL_TOO_SMALL'));

  // 3. COLUMN faceCanvas + faceEdges + zoneEdges validation via collectCanvasTreeOptionsIssues
  const badColEdgesDraft = structuredClone(colDraft);
  badColEdgesDraft.rows = [badColEdgesDraft.rows[0]];
  badColEdgesDraft.rows[0].spec.columnSpec.faces[0].options = {
    'edge.miter': { state: 'VALUE', value: '45_all' },
  };
  badColEdgesDraft.rows[0].spec.columnSpec.faces[0].faceEdges = {
    L1: { 'hardware.hingeSide': { state: 'VALUE', value: 'left' } },
  };
  badColEdgesDraft.rows[0].spec.columnSpec.faces[0].zones[0].zoneEdges = {
    W1: { 'facade.cornerRadiusMm': { state: 'VALUE', value: 10 } },
  };
  const badColEdgesPlan = engine.compileStudioDraftToOrderPlan(badColEdgesDraft, { orderId: 'ORD-M2-EDGES' });
  assert.equal(badColEdgesPlan.dfm.status, 'BLOCKED');
  assert.ok(badColEdgesPlan.dfm.issues.some(i => i.code === 'OPTION_SCOPE_INVALID'));
  assert.ok(badColEdgesPlan.dfm.issues.some(i => i.code === 'OPTION_ROW_KIND_INVALID'));
  assert.ok(badColEdgesPlan.dfm.issues.some(i => i.code === 'OPTION_CONFLICT'));

  // 4. CURVE_ARCH: collectOptionOutputs (routeStations, finish, hash) & collectCanvasTreeOptionsIssues
  const curveDraft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: { materialId: 'oak_18', thicknessMm: 18 },
    rows: [{
      studioRowId: 'Curve-Opts',
      quantity: 1,
      kind: 'CURVE_ARCH',
      spec: {
        curveArchSpec: {
          kind: 'CONCAVE_ARCH',
          heightMm: 900,
          seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
          arc: {
            finishedRadiusMm: 500,
            curveStartMm: 0,
            curveEndMm: 600,
            sweepDeg: 90,
            curvatureDirection: 'CONCAVE',
            skin: { method: '5+3' },
          },
          canvas: {
            faceId: 'curve-face',
            margins: { top: 40, bottom: 40, left: 40, right: 40 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: true,
            split: 'VERTICAL',
            dividerMm: 0,
            options: {
              'finish.coating': { state: 'VALUE', value: 'MEMBRANE' },
            },
            zones: [{ id: 'cz1', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
          },
        },
      },
    }],
  };

  const curvePlan = engine.compileStudioDraftToOrderPlan(curveDraft, { orderId: 'ORD-M2-CURVE' });
  assert.equal(curvePlan.dfm.status, 'OK');
  const curveSub = curvePlan.rows[0].bomItems.find(b => b.partKey === 'subassembly');
  assert.ok(curveSub);
  assert.equal(curveSub.finish, 'MEMBRANE');
  assert.ok(curveSub.route.stations.includes('GLUE'));
  assert.ok(curveSub.route.stations.includes('VACUUM'));

  const curveVisibleSkin = curvePlan.rows[0].bomItems.find(
    b => b.partKind === 'COMPONENT' && b.materialRole === 'VISIBLE_FACADE',
  );
  assert.ok(curveVisibleSkin);
  assert.equal(curveVisibleSkin.finish, 'MEMBRANE');
  assert.ok(curveVisibleSkin.route.stations.includes('VACUUM'));

  // Invalid option on CURVE_ARCH canvas -> BLOCKED via collectCanvasTreeOptionsIssues
  const badCurveDraft = structuredClone(curveDraft);
  badCurveDraft.rows[0].spec.curveArchSpec.canvas.zones[0].zoneEdges = {
    L1: { 'facade.cornerRadiusMm': { state: 'VALUE', value: 5 } },
  };
  const badCurvePlan = engine.compileStudioDraftToOrderPlan(badCurveDraft, { orderId: 'ORD-M2-CURVE-BAD' });
  assert.equal(badCurvePlan.dfm.status, 'BLOCKED');
  assert.ok(badCurvePlan.dfm.issues.some(i => i.code === 'OPTION_ROW_KIND_INVALID'));
});

test('Gate 2 m3: filterProjectOptionsForRowKind propagates facade.doorModelCode and facade.cornerRadiusMm to COLUMN while scoping out FLAT_PANEL/CURVE_ARCH-only options', () => {
  const std = makeVerifiedStandardsForOptionTests();

  const draft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: {
      materialId: 'oak_18',
      thicknessMm: 18,
      options: {
        'facade.doorModelCode': { state: 'VALUE', value: 'DN-COL-90' },
        'facade.cornerRadiusMm': { state: 'VALUE', value: 12 },
        'hardware.hingeSide': { state: 'VALUE', value: 'left' },
        'curve.skin': { state: 'VALUE', value: '5+3' },
      },
    },
    rows: [
      {
        studioRowId: 'M3-Col',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 2000,
            thicknessMm: 18,
            sideCount: 4,
            diameterMm: 350,
            diameterType: 'INSCRIBED',
          },
        },
      },
      {
        studioRowId: 'M3-Curve',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          curveArchSpec: {
            kind: 'CONCAVE_ARCH',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 500,
              curveStartMm: 0,
              curveEndMm: 600,
              sweepDeg: 90,
              curvatureDirection: 'CONCAVE',
              skin: { method: '5+3' },
            },
          },
        },
      },
    ],
  };

  const cache = engine.createIncrementalCompileCache('ORD-M3');
  const res1 = engine.compileStudioDraftIncremental(draft, { orderId: 'ORD-M3' }, cache);
  assert.equal(res1.plan.dfm.status, 'OK');

  // facade.cornerRadiusMm propagated to COLUMN cncOps
  const colBom = res1.plan.rows[0].bomItems.find(b => b.partKind === 'COMPONENT');
  assert.ok(colBom);
  assert.ok(colBom.cncOps.some(op => op.type === 'CORNER_RADIUS' && op.radiusMm === 12));

  // Updating facade.doorModelCode invalidates COLUMN hash/incremental cache, leaves CURVE_ARCH reused
  const draft2 = structuredClone(draft);
  draft2.projectDefaults.options['facade.doorModelCode'] = { state: 'VALUE', value: 'DN-COL-99' };
  const res2 = engine.compileStudioDraftIncremental(draft2, { orderId: 'ORD-M3' }, cache);
  assert.deepEqual(res2.recomputedRowIds, ['M3-Col']);
  assert.deepEqual(res2.reusedRowIds, ['M3-Curve']);
  assert.notEqual(res1.plan.rows[0].rowEngineeringHash, res2.plan.rows[0].rowEngineeringHash);
  assert.equal(res1.plan.rows[1].rowEngineeringHash, res2.plan.rows[1].rowEngineeringHash);
});

test('Dual-side 4-edge MiterConfig validation, normalization, CNC emission, and PROJECT defaults', () => {
  const std = engine.initialWorkshopStandards();
  for (const k of engine.CALIBRATION_KEYS) {
    std.calibration.standards[k] = { status: 'WORKSHOP_VERIFIED' };
  }

  // normalizeMiterValue handles legacy strings and dual-side objects
  assert.deepEqual(engine.normalizeMiterValue('none'), {
    front: { L1: false, L2: false, W1: false, W2: false },
    back: { L1: false, L2: false, W1: false, W2: false },
  });
  assert.deepEqual(engine.normalizeMiterValue('45_all'), {
    front: { L1: true, L2: true, W1: true, W2: true },
    back: { L1: false, L2: false, W1: false, W2: false },
  });
  const dual = {
    front: { L1: true, W1: true },
    back: { L2: true, W2: true },
  };
  assert.equal(engine.isMiterActive(dual), true);
  assert.equal(engine.isMiterActive({ front: {}, back: {} }), false);
  assert.equal(engine.compactMiterValue(engine.normalizeMiterValue('none')), 'none');
  assert.equal(engine.compactMiterValue(engine.normalizeMiterValue('45_all')), '45_all');
  assert.deepEqual(engine.compactMiterValue(engine.normalizeMiterValue(dual)), dual);

  // PROJECT-scope validation passes for dual-side miter AND previously ROW-only options
  const projectIssues = engine.validateOptionsAgainstRegistry(
    {
      'edge.miter': { state: 'VALUE', value: dual },
      'facade.glass': { state: 'VALUE', value: '2x2' },
      'hardware.hingeSide': { state: 'VALUE', value: 'left' },
      'hardware.hingeCount': { state: 'VALUE', value: 2 },
      'edge.backGroove': { state: 'VALUE', value: 'back_left' },
      'decor.steelStrip': { state: 'VALUE', value: 'gold' },
      'lighting.liner': { state: 'VALUE', value: 'vertical' },
    },
    'PROJECT',
    'FLAT_PANEL',
  );
  assert.equal(projectIssues.length, 0);

  // Legacy adapter preserves dual-side miter cleanly
  const legacy = engine.optionsToLegacyDoorControlSpecs({
    'edge.miter': { state: 'VALUE', value: dual },
  });
  assert.equal(legacy.miter, 'F:L1,W1|B:L2,W2');
  assert.deepEqual(legacy.miterConfig, engine.normalizeMiterValue(dual));

  // compileStudioDraftToOrderPlan emits MITER_45 with normalized miter & MITER station
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: {
        materialId: 'oak_18',
        thicknessMm: 18,
        productCategory: 'DOOR',
        role: 'VISIBLE_FACADE',
        options: {
          'edge.miter': { state: 'VALUE', value: dual },
        },
      },
      rows: [
        {
          studioRowId: 'Dual-Miter-Row',
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { widthMm: 500, heightMm: 700, thicknessMm: 18 },
        },
      ],
    },
    { orderId: 'ORD-DUAL-MITER' },
  );
  const bom = plan.rows[0].bomItems[0];
  assert.equal(bom.hasMiter45, true);
  assert.ok(bom.route.stations.includes('MITER'));
  const miterOp = bom.cncOps.find(op => op.type === 'MITER_45');
  assert.ok(miterOp);
  assert.equal(miterOp.mode, 'custom_dual');
  assert.deepEqual(miterOp.miter, engine.normalizeMiterValue(dual));

  // Conflict rule with cornerRadiusMm still triggers for active MiterConfig
  const conflictIssues = engine.validateOptionsAgainstRegistry(
    {
      'edge.miter': { state: 'VALUE', value: { back: { W1: true } } },
      'facade.cornerRadiusMm': { state: 'VALUE', value: 20 },
    },
    'ROW',
    'FLAT_PANEL',
  );
  assert.ok(conflictIssues.some(i => i.code === 'OPTION_CONFLICT'));
});

test('edge.doubling supports FULL_LAMINATION & per-edge heterogeneous EDGE_STRIP with per-layer thicknesses and BUTT/MITER_45 corner joints', () => {
  const std = engine.initialWorkshopStandards();
  for (const k of engine.CALIBRATION_KEYS) {
    std.calibration.standards[k] = { status: 'WORKSHOP_VERIFIED' };
  }

  // 1. FULL_LAMINATION triple with heterogeneous layer thicknesses: 18 + 16 + 8 = 42mm
  const fullPlan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: {
        materialId: 'oak_18',
        thicknessMm: 18,
        pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
        cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
        options: {
          'edge.doubling': {
            state: 'VALUE',
            value: {
              mode: 'FULL_LAMINATION',
              layerThicknessesMm: [16, 8],
              laminationTrimOversizeMm: 5,
              useSubstructureOffcut: true,
            },
          },
        },
      },
      rows: [
        {
          studioRowId: 'Table-Top-1',
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { widthMm: 2000, heightMm: 900, thicknessMm: 18 },
        },
      ],
    },
    { orderId: 'ORD-DBL-FULL' },
  );
  assert.equal(fullPlan.dfm.status, 'OK');
  const fullItems = fullPlan.rows[0].bomItems;
  const mainItem = fullItems.find(b => b.partKey === 'panel');
  const l2Item = fullItems.find(b => b.partKey === 'doubling-full-l2');
  const l3Item = fullItems.find(b => b.partKey === 'doubling-full-l3');
  assert.ok(mainItem && l2Item && l3Item);
  assert.equal(mainItem.thicknessMm, 18);
  assert.deepEqual(mainItem.rawCutDims, { widthMm: 2010, heightMm: 910 });
  assert.ok(mainItem.route.stations.includes('GLUE'));
  assert.ok(mainItem.route.stations.includes('TRIM'));
  assert.equal(l2Item.thicknessMm, 16);
  assert.equal(l2Item.materialRole, 'LAMINATION_CORE');
  assert.deepEqual(l2Item.rawCutDims, { widthMm: 2010, heightMm: 910 });
  assert.equal(l3Item.thicknessMm, 8);

  // 2. EDGE_STRIP heterogeneous per-edge with BUTT corner deduction
  const edgeButtPlan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: {
        materialId: 'oak_18',
        thicknessMm: 18,
      },
      rows: [
        {
          studioRowId: 'Door-Edge-Butt',
          quantity: 2,
          kind: 'FLAT_PANEL',
          spec: { widthMm: 600, heightMm: 800, thicknessMm: 18 },
          options: {
            'edge.doubling': {
              state: 'VALUE',
              value: {
                mode: 'EDGE_STRIP',
                defaultDepthMm: 70,
                layerThicknessesMm: [16],
                cornerJoint: 'BUTT',
                edges: {
                  W1: { enabled: true, depthMm: 50 },
                  L1: { enabled: true, depthMm: 80, layerThicknessesMm: [16, 8] },
                },
              },
            },
          },
        },
      ],
    },
    { orderId: 'ORD-DBL-BUTT' },
  );
  const buttItems = edgeButtPlan.rows[0].bomItems;
  const w1Strip = buttItems.find(b => b.partKey === 'doubling-strip-w1-l2');
  const l1Layer2 = buttItems.find(b => b.partKey === 'doubling-strip-l1-l2');
  const l1Layer3 = buttItems.find(b => b.partKey === 'doubling-strip-l1-l3');
  assert.ok(w1Strip && l1Layer2 && l1Layer3);
  // W1 deducts L1's 80mm depth: 600 - 80 = 520mm
  assert.deepEqual(w1Strip.finishedDims, { widthMm: 50, heightMm: 520 });
  assert.equal(w1Strip.thicknessMm, 16);
  assert.equal(w1Strip.quantity, 2);
  assert.equal(w1Strip.hasMiter45, false);
  // L1 runs full height 800mm with two layers (16mm & 8mm)
  assert.deepEqual(l1Layer2.finishedDims, { widthMm: 80, heightMm: 800 });
  assert.equal(l1Layer2.thicknessMm, 16);
  assert.deepEqual(l1Layer3.finishedDims, { widthMm: 80, heightMm: 800 });
  assert.equal(l1Layer3.thicknessMm, 8);

  // 3. EDGE_STRIP with MITER_45 keeps full length and adds MITER station
  const edgeMiterPlan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: { materialId: 'oak_18', thicknessMm: 18 },
      rows: [
        {
          studioRowId: 'Door-Edge-Miter',
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { widthMm: 600, heightMm: 800, thicknessMm: 18 },
          options: {
            'edge.doubling': {
              state: 'VALUE',
              value: {
                mode: 'EDGE_STRIP',
                defaultDepthMm: 70,
                layerThicknessesMm: [16],
                cornerJoint: 'MITER_45',
                edges: { W1: { enabled: true }, L1: { enabled: true } },
              },
            },
          },
        },
      ],
    },
    { orderId: 'ORD-DBL-MITER' },
  );
  const w1Miter = edgeMiterPlan.rows[0].bomItems.find(b => b.partKey === 'doubling-strip-w1-l2');
  assert.ok(w1Miter);
  assert.deepEqual(w1Miter.finishedDims, { widthMm: 70, heightMm: 600 });
  assert.equal(w1Miter.hasMiter45, true);
  assert.ok(w1Miter.route.stations.includes('MITER'));
});
