import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '@warehouse-os/wood-engine';

const stdDefaults = engine.initialWorkshopStandards();
const baseStandards = {
  ...stdDefaults,
  bulkheadSpacingMm: 500,
  bulkheadClearanceMm: 0.5,
  sheetLimits: {
    sheet_std: {
      widthMm: 1220,
      heightMm: 2440,
      bendable: true,
    },
  },
  cncBedLimits: {
    cnc_std: {
      widthMm: 1300,
      heightMm: 2800,
    },
  },
};

function makeDraft(rows, projectDefaults = {}) {
  return {
    draftVersion: 2,
    orderId: 'ORD-PLATES-1',
    workshopStandards: baseStandards,
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'بلوط طبیعی ۱۸ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرسازی خام ۱۶ میل',
      thicknessMm: 16,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_std',
      ...projectDefaults,
    },
    rows,
  };
}

test('1. Legacy baseline compatibility across all 5 column families + zero Z protrusion in 3D/snapshot', () => {
  const draft = makeDraft([
    {
      studioRowId: 'col-reg',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'REGULAR',
          sideCount: 8,
          diameterMm: 400,
          diameterType: 'INSCRIBED',
          heightMm: 2400,
          thicknessMm: 18,
          generateBulkheads: true,
        },
      },
    },
    {
      studioRowId: 'col-chamfer',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'RECT_CHAMFERED',
          widthMm: 400,
          depthMm: 300,
          heightMm: 2400,
          thicknessMm: 18,
          chamfers: {
            tl: { dxMm: 30, dyMm: 30 },
            tr: { dxMm: 30, dyMm: 30 },
            bl: { dxMm: 0, dyMm: 0 },
            br: { dxMm: 0, dyMm: 0 },
          },
          generateBulkheads: true,
        },
      },
    },
    {
      studioRowId: 'col-fillet',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'RECT_FILLETED',
          widthMm: 600,
          depthMm: 350,
          heightMm: 2400,
          thicknessMm: 18,
          openBack: false,
          corners: {
            tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
            tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
            bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
            br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
          },
          constructionMethod: 'AUTO',
          shellMode: 'SEPARATE_PIECES',
          generateBulkheads: true,
        },
      },
    },
    {
      studioRowId: 'col-chain',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'STAVE_CHAIN',
          dimensionBasis: 'ASSEMBLY_OUTER',
          widthDistribution: 'AUTO_FROM_FORM',
          form: 'BOX_4',
          outerWidthMm: 400,
          outerDepthMm: 300,
          heightMm: 2000,
          thicknessMm: 18,
          closedLoop: true,
          generateBulkheads: true,
          staves: [
            { id: 'f', widthMm: 400, heightMm: 2000, thicknessMm: 18, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
            { id: 'r', widthMm: 300, heightMm: 2000, thicknessMm: 18, jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
            { id: 'b', widthMm: 400, heightMm: 2000, thicknessMm: 18, jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
            { id: 'l', widthMm: 300, heightMm: 2000, thicknessMm: 18, jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
          ],
        },
      },
    },
    {
      studioRowId: 'col-comp',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'COMPOSITE_STRIPS',
          mode: 'PARAMETRIC_ASSEMBLY',
          heightMm: 1500,
          closedLoop: true,
          generateBulkheads: true,
          strips: [
            { id: 'fb', widthMm: 400, heightMm: 1500, quantity: 2, thicknessMm: 18 },
            { id: 'lr', widthMm: 300, heightMm: 1500, quantity: 2, thicknessMm: 18 },
          ],
          joints: [
            { from: { stripId: 'fb', occurrence: 0, edge: 'L2' }, to: { stripId: 'lr', occurrence: 0, edge: 'L1' }, kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            { from: { stripId: 'lr', occurrence: 0, edge: 'L2' }, to: { stripId: 'fb', occurrence: 1, edge: 'L1' }, kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            { from: { stripId: 'fb', occurrence: 1, edge: 'L2' }, to: { stripId: 'lr', occurrence: 1, edge: 'L1' }, kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            { from: { stripId: 'lr', occurrence: 1, edge: 'L2' }, to: { stripId: 'fb', occurrence: 0, edge: 'L1' }, kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
          ],
        },
      },
    },
  ]);

  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-LEGACY' });
  assert.notEqual(plan.dfm.status, 'BLOCKED');

  // Strict v3 snapshot validation passes
  const snapParsed = engine.manufacturingSnapshotSchema.safeParse(plan.manufacturingSnapshot);
  assert.equal(snapParsed.success, true);

  for (const row of plan.rows) {
    const sub = row.bomItems.find(b => b.partKind === 'SUB_ASSEMBLY');
    assert.ok(sub, `Missing SUB_ASSEMBLY for ${row.studioRowId}`);
    const colH = sub.finishedDims.heightMm;

    const bhBoms = row.bomItems.filter(b => b.partKey.startsWith('bulkhead-'));
    assert.ok(bhBoms.length >= 2, `Expected bulkheads for ${row.studioRowId}`);
    for (const bhBom of bhBoms) {
      assert.equal(bhBom.materialRole, 'HIDDEN_SUBSTRUCTURE');
      assert.equal(bhBom.materialId, 'sub_mdf_16');
      assert.equal(bhBom.thicknessMm, 16);
      assert.equal(bhBom.finish, undefined);

      // Zero Z-protrusion AND exact partId match in 3D placements
      const bhPl = row.placements3D.find(p => p.partId === bhBom.partId);
      assert.ok(bhPl, `Missing 3D placement for ${bhBom.partId}`);
      assert.equal(bhPl.partKey, bhBom.partKey);
      const halfT = bhBom.thicknessMm / 2;
      assert.ok(
        bhPl.positionMm.y >= halfT - 0.01 && bhPl.positionMm.y <= colH - halfT + 0.01,
        `Bulkhead ${bhBom.partId} y=${bhPl.positionMm.y} protrudes outside [0, ${colH}] for thickness ${bhBom.thicknessMm}`,
      );
    }
  }
});

test('2. 8-sided exact geometry math: bulkhead 363mm, flush overlay cap 400mm, overhang +10mm cap 420mm, and rounded RECT_FILLETED cap', () => {
  const draft = makeDraft([
    {
      studioRowId: 'oct-8',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        finish: 'RAL 9016',
        columnSpec: {
          kind: 'REGULAR',
          sideCount: 8,
          diameterMm: 400,
          diameterType: 'INSCRIBED',
          heightMm: 2400,
          thicknessMm: 18,
          generateBulkheads: true,
        },
        platesConfig: {
          heightMode: 'FIXED_TOTAL_HEIGHT',
          bottomCap: {
            enabled: true,
            fitMode: 'OVERLAY',
            overhangMm: 0,
          },
          topCap: {
            enabled: true,
            fitMode: 'OVERLAY',
            overhangMm: 10,
          },
        },
      },
    },
    {
      studioRowId: 'filleted-cap',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'RECT_FILLETED',
          widthMm: 800,
          depthMm: 400,
          heightMm: 2400,
          thicknessMm: 18,
          openBack: false,
          corners: {
            tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
            tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
            bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
            br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
          },
          constructionMethod: 'AUTO',
          shellMode: 'SEPARATE_PIECES',
          generateBulkheads: true,
        },
        platesConfig: {
          topCap: {
            enabled: true,
            fitMode: 'OVERLAY',
            overhangMm: 10,
          },
        },
      },
    },
  ]);

  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-OCT' });
  const octRow = plan.rows[0];
  const snapBulkheads = octRow.columnGeometries[0].bulkheads;

  const internalBh = snapBulkheads.find(b => b.plateKind === 'BULKHEAD');
  const bottomCap = snapBulkheads.find(b => b.plateKind === 'BOTTOM_CAP');
  const topCap = snapBulkheads.find(b => b.plateKind === 'TOP_CAP');
  assert.ok(internalBh && bottomCap && topCap);

  assert.equal(internalBh.vertices.length, 8);
  assert.ok(Math.abs(internalBh.widthMm - 363) <= 0.05, `Expected 363mm, got ${internalBh.widthMm}`);
  assert.ok(Math.abs(internalBh.depthMm - 363) <= 0.05, `Expected 363mm, got ${internalBh.depthMm}`);

  assert.equal(bottomCap.vertices.length, 8);
  assert.equal(bottomCap.fitMode, 'OVERLAY');
  assert.ok(Math.abs(bottomCap.widthMm - 400) <= 0.05, `Expected 400mm, got ${bottomCap.widthMm}`);

  assert.equal(topCap.vertices.length, 8);
  assert.equal(topCap.fitMode, 'OVERLAY');
  assert.equal(topCap.overhangMm, 10);
  assert.ok(Math.abs(topCap.widthMm - 420) <= 0.05, `Expected 420mm, got ${topCap.widthMm}`);

  // RECT_FILLETED overhanging cap keeps multi-point fillet curve and expands bounding box by +20mm
  const rfRow = plan.rows[1];
  const rfTopCap = rfRow.columnGeometries[0].bulkheads.find(b => b.plateKind === 'TOP_CAP');
  assert.ok(rfTopCap);
  assert.ok(rfTopCap.vertices.length > 10, 'Expected sampled fillet vertices on RECT_FILLETED cap');
  assert.equal(rfTopCap.widthMm, 820);
  assert.equal(rfTopCap.depthMm, 420);
});

test('3. 5-level field-by-field inheritance updates color/finish live while keeping overridden thickness', () => {
  const buildDraft = finish =>
    makeDraft([
      {
        studioRowId: 'col-inh',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          finish,
          columnSpec: {
            kind: 'REGULAR',
            sideCount: 8,
            diameterMm: 400,
            diameterType: 'INSCRIBED',
            heightMm: 2000,
            thicknessMm: 18,
            generateBulkheads: true,
          },
          platesConfig: {
            bulkheadDefaults: {
              inheritanceMode: 'INHERIT',
            },
            bulkheadOverrides: {
              'bulkhead-2': {
                thicknessMm: 25,
                grainDirection: 'LENGTHWISE',
              },
            },
          },
        },
      },
    ]);

  const planWhite = engine.compileStudioDraftToOrderPlan(buildDraft('RAL 9016'), { orderId: 'ORD-INH' });
  const planBlack = engine.compileStudioDraftToOrderPlan(buildDraft('RAL 9005'), { orderId: 'ORD-INH' });

  const bh2White = planWhite.rows[0].bomItems.find(b => b.partKey === 'bulkhead-2');
  const bh2Black = planBlack.rows[0].bomItems.find(b => b.partKey === 'bulkhead-2');
  const bh1Black = planBlack.rows[0].bomItems.find(b => b.partKey === 'bulkhead-1');

  assert.equal(bh2White.finish, 'RAL 9016');
  assert.equal(bh2White.thicknessMm, 25);
  assert.equal(bh2Black.finish, 'RAL 9005');
  assert.equal(bh2Black.thicknessMm, 25); // kept custom thickness!
  assert.equal(bh2Black.grainDirection, 'LENGTHWISE');
  assert.equal(bh2Black.materialId, 'oak_18'); // inherited from body
  assert.equal(bh1Black.finish, 'RAL 9005');
  assert.equal(bh1Black.thicknessMm, 18); // inherited from body
});

test('4. Role, material, and offcut policy are independent + EDGE and PAINT stations activate automatically', () => {
  const draft = makeDraft([
    {
      studioRowId: 'col-decouple',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        finish: 'RAL 9010',
        columnSpec: {
          kind: 'REGULAR',
          sideCount: 6,
          diameterMm: 400,
          diameterType: 'INSCRIBED',
          heightMm: 1200,
          thicknessMm: 18,
          generateBulkheads: true,
        },
        platesConfig: {
          bulkheadDefaults: {
            inheritanceMode: 'INHERIT',
            materialRole: 'HIDDEN_SUBSTRUCTURE',
            allowOffcut: false, // hidden structurally, but cut from visible body board without scrap offcut
          },
          topCap: {
            enabled: true,
            fitMode: 'OVERLAY',
            materialRole: 'VISIBLE_FACADE',
            finish: 'LACQUER_MATTE',
            defaultEdgeBandMm: 2,
          },
        },
      },
    },
  ]);

  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-DEC' });
  const row = plan.rows[0];
  const hiddenBh = row.bomItems.find(b => b.partKey === 'bulkhead-1');
  const topCap = row.bomItems.find(b => b.partKey === 'top-cap');

  assert.ok(hiddenBh && topCap);
  assert.equal(hiddenBh.materialRole, 'HIDDEN_SUBSTRUCTURE');
  assert.equal(hiddenBh.materialId, 'oak_18');
  assert.equal(hiddenBh.allowOffcut, false);
  assert.equal(hiddenBh.route.stations.includes('PAINT'), false);

  assert.equal(topCap.materialRole, 'VISIBLE_FACADE');
  assert.equal(topCap.finish, 'LACQUER_MATTE');
  assert.equal(topCap.route.stations.includes('EDGE'), true);
  assert.equal(topCap.route.stations.includes('PAINT'), true);
  assert.equal(topCap.route.stations.includes('CNC'), true);
  assert.equal(topCap.route.stations.includes('ASSM'), true);
});

test('5. Stable persistent IDs: removing bh-2 leaves bh-4 custom properties untouched on bh-4', () => {
  const baseItems = [
    { id: 'bh-1', anchor: 'FROM_BOTTOM', zMm: 400 },
    { id: 'bh-2', anchor: 'FROM_BOTTOM', zMm: 800 },
    { id: 'bh-3', anchor: 'FROM_BOTTOM', zMm: 1200 },
    { id: 'bh-4', anchor: 'FROM_BOTTOM', zMm: 1600, thicknessMm: 25, finish: 'WALNUT_OIL' },
  ];

  const draftAfterDelete = makeDraft([
    {
      studioRowId: 'col-ids',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'REGULAR',
          sideCount: 8,
          diameterMm: 400,
          diameterType: 'INSCRIBED',
          heightMm: 2400,
          thicknessMm: 18,
          generateBulkheads: true,
        },
        platesConfig: {
          bulkheadLayoutMode: 'MANUAL',
          bulkheadItems: baseItems.filter(it => it.id !== 'bh-2'),
        },
      },
    },
  ]);

  const plan = engine.compileStudioDraftToOrderPlan(draftAfterDelete, { orderId: 'ORD-IDS' });
  const row = plan.rows[0];
  const bh4 = row.bomItems.find(b => b.partKey === 'bh-4');
  const bh3 = row.bomItems.find(b => b.partKey === 'bh-3');
  assert.equal(row.bomItems.some(b => b.partKey === 'bh-2'), false);
  assert.ok(bh4 && bh3);
  assert.equal(bh4.thicknessMm, 25);
  assert.equal(bh4.finish, 'WALNUT_OIL');
  assert.equal(bh3.thicknessMm, 18);
});

test('6. Height modes: FIXED_TOTAL_HEIGHT vs FIXED_BODY_HEIGHT + OVERLAY cap thickness BLOCKED check', () => {
  const makeCapColumn = (heightMode, heightMm = 2400) =>
    makeDraft([
      {
        studioRowId: 'col-hm',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            sideCount: 8,
            diameterMm: 400,
            diameterType: 'INSCRIBED',
            heightMm,
            thicknessMm: 18,
            generateBulkheads: false,
          },
          platesConfig: {
            heightMode,
            topCap: { enabled: true, fitMode: 'OVERLAY', thicknessMm: 18 },
            bottomCap: { enabled: true, fitMode: 'OVERLAY', thicknessMm: 18 },
          },
        },
      },
    ]);

  const fixedTotal = engine.compileStudioDraftToOrderPlan(makeCapColumn('FIXED_TOTAL_HEIGHT'), { orderId: 'ORD-HM1' });
  const rowTotal = fixedTotal.rows[0];
  const staveTotal = rowTotal.bomItems.find(b => b.faceId === 'face-0');
  const subTotal = rowTotal.bomItems.find(b => b.partKind === 'SUB_ASSEMBLY');
  const botPlTotal = rowTotal.placements3D.find(p => p.partKey === 'bottom-cap');
  const topPlTotal = rowTotal.placements3D.find(p => p.partKey === 'top-cap');
  const stavePlTotal = rowTotal.placements3D.find(p => p.partKey === 'stave-0');

  assert.equal(staveTotal.finishedDims.heightMm, 2364);
  assert.equal(subTotal.finishedDims.heightMm, 2400);
  assert.equal(rowTotal.columnGeometries[0].staveBottomYMm, 18);
  assert.equal(botPlTotal.positionMm.y, 9);
  assert.equal(stavePlTotal.positionMm.y, 1200); // 18 + 2364/2
  assert.equal(topPlTotal.positionMm.y, 2391); // 2400 - 9

  const fixedBody = engine.compileStudioDraftToOrderPlan(makeCapColumn('FIXED_BODY_HEIGHT'), { orderId: 'ORD-HM2' });
  const rowBody = fixedBody.rows[0];
  const staveBody = rowBody.bomItems.find(b => b.faceId === 'face-0');
  const subBody = rowBody.bomItems.find(b => b.partKind === 'SUB_ASSEMBLY');
  const topPlBody = rowBody.placements3D.find(p => p.partKey === 'top-cap');
  const stavePlBody = rowBody.placements3D.find(p => p.partKey === 'stave-0');

  assert.equal(staveBody.finishedDims.heightMm, 2400);
  assert.equal(subBody.finishedDims.heightMm, 2436);
  assert.equal(stavePlBody.positionMm.y, 1218); // 18 + 2400/2
  assert.equal(topPlBody.positionMm.y, 2427); // 2436 - 9

  const impossible = engine.compileStudioDraftToOrderPlan(makeCapColumn('FIXED_TOTAL_HEIGHT', 30), { orderId: 'ORD-HM3' });
  assert.equal(impossible.dfm.status, 'BLOCKED');
  assert.ok(impossible.rows[0].dfmIssues.some(i => i.code === 'COLUMN_CAP_EXCEEDS_HEIGHT'));
});

test('7. Auto bulkhead deduplication when INSET caps are active + Z-overlap warning', () => {
  const dedupDraft = makeDraft([
    {
      studioRowId: 'col-dedup',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'REGULAR',
          sideCount: 8,
          diameterMm: 400,
          diameterType: 'INSCRIBED',
          heightMm: 2400,
          thicknessMm: 18,
          generateBulkheads: true,
        },
        platesConfig: {
          bottomCap: { enabled: true, fitMode: 'INSET' },
          topCap: { enabled: true, fitMode: 'INSET' },
        },
      },
    },
  ]);

  const dedupPlan = engine.compileStudioDraftToOrderPlan(dedupDraft, { orderId: 'ORD-DEDUP' });
  const bhs = dedupPlan.rows[0].columnGeometries[0].bulkheads;
  // 2400/500 = 5 intervals -> bulkhead-0..5, minus 0 and 5 replaced by bottom-cap & top-cap => 6 total (no duplicates at z=9 or z=2391)
  assert.equal(bhs.length, 6);
  assert.equal(bhs.filter(b => Math.abs(b.zMm - 9) < 1).length, 1);
  assert.equal(bhs.filter(b => Math.abs(b.zMm - 2391) < 1).length, 1);

  const overlapDraft = makeDraft([
    {
      studioRowId: 'col-ov',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'REGULAR',
          sideCount: 4,
          diameterMm: 400,
          diameterType: 'INSCRIBED',
          heightMm: 1200,
          thicknessMm: 18,
        },
        platesConfig: {
          bulkheadLayoutMode: 'MANUAL',
          bulkheadItems: [
            { id: 'bh-a', anchor: 'FROM_BOTTOM', zMm: 400, thicknessMm: 18 },
            { id: 'bh-b', anchor: 'FROM_BOTTOM', zMm: 405, thicknessMm: 18 },
          ],
        },
      },
    },
  ]);
  const ovPlan = engine.compileStudioDraftToOrderPlan(overlapDraft, { orderId: 'ORD-OV' });
  assert.ok(ovPlan.rows[0].dfmIssues.some(i => i.code === 'COLUMN_PLATE_Z_OVERLAP' && i.severity === 'WARNING'));
});

test('8. Polygon N-edge banding total linear mm, cutlist signature split, side-count drop warning, and curved/mitered warning', () => {
  // Choose 8-sided diameter so internal bulkhead has 150mm side length => 150*8 = 1200mm
  const bhFace150Diameter = 150 / Math.tan(Math.PI / 8) + 36 + 1;
  const edgeDraft = makeDraft([
    {
      studioRowId: 'oct-edge',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'REGULAR',
          sideCount: 8,
          diameterMm: bhFace150Diameter,
          diameterType: 'INSCRIBED',
          heightMm: 1200,
          thicknessMm: 18,
        },
        platesConfig: {
          bulkheadLayoutMode: 'MANUAL',
          bulkheadItems: [
            { id: 'bh-1', anchor: 'FROM_BOTTOM', zMm: 300, defaultEdgeBandMm: 2 },
            { id: 'bh-2', anchor: 'FROM_BOTTOM', zMm: 600, defaultEdgeBandMm: 2, edgeOverrides: { '0': { edgeBandMm: 0 } } },
          ],
        },
      },
    },
  ]);
  const edgePlan = engine.compileStudioDraftToOrderPlan(edgeDraft, { orderId: 'ORD-EDGE' });
  const bh1Bom = edgePlan.rows[0].bomItems.find(b => b.partKey === 'bh-1');
  const bh2Bom = edgePlan.rows[0].bomItems.find(b => b.partKey === 'bh-2');
  assert.equal(bh1Bom.polygonEdgeSpecs.length, 8);
  assert.ok(Math.abs(bh1Bom.totalEdgeBandLengthMm - 1200) <= 1, `Expected ~1200mm, got ${bh1Bom.totalEdgeBandLengthMm}`);
  assert.ok(Math.abs(bh2Bom.totalEdgeBandLengthMm - 1050) <= 1);
  // Different polygonEdgeSpecs must produce distinct aggregated cutlist entries
  const aggregatedBhEntries = edgePlan.bomSummary.sheetNestableCutlist.filter(
    e => e.plateKind === 'BULKHEAD',
  );
  assert.equal(aggregatedBhEntries.length, 2);

  // Side count drops 8 -> 4 with stale edge overrides on 5 & 6 preserved with warning
  const shrinkDraft = makeDraft([
    {
      studioRowId: 'col-shrink',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'REGULAR',
          sideCount: 4,
          diameterMm: 400,
          diameterType: 'INSCRIBED',
          heightMm: 1200,
          thicknessMm: 18,
        },
        platesConfig: {
          bulkheadLayoutMode: 'MANUAL',
          bulkheadItems: [
            {
              id: 'bh-1',
              anchor: 'FROM_BOTTOM',
              zMm: 500,
              edgeOverrides: {
                '0': { edgeBandMm: 2 },
                '5': { edgeBandMm: 1 },
                '6': { bevelDeg: 45 },
              },
            },
          ],
        },
      },
    },
  ]);
  const shrinkPlan = engine.compileStudioDraftToOrderPlan(shrinkDraft, { orderId: 'ORD-SHRINK' });
  assert.ok(shrinkPlan.rows[0].dfmIssues.some(i => i.code === 'PLATE_EDGE_OVERRIDE_OUT_OF_RANGE' && i.severity === 'WARNING'));
  const kept = engine.reconcilePolygonEdgeOverrides(
    { '0': { edgeBandMm: 2 }, '5': { edgeBandMm: 1 } },
    4,
    'KEEP_WITH_WARNINGS',
  );
  assert.deepEqual(kept.staleKeys, ['5']);
  assert.equal(kept.nextEdgeOverrides['0'].edgeBandMm, 2);
  assert.equal(kept.nextEdgeOverrides['5'].edgeBandMm, 1);

  // Curved edge with edgeBandMm > 0 warns
  const curvedConflictDraft = makeDraft([
    {
      studioRowId: 'col-curved-band',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'RECT_FILLETED',
          widthMm: 600,
          depthMm: 350,
          heightMm: 1200,
          thicknessMm: 18,
          openBack: false,
          corners: {
            tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
            tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
            bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
            br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
          },
          constructionMethod: 'AUTO',
          shellMode: 'SEPARATE_PIECES',
        },
        platesConfig: {
          topCap: { enabled: true, fitMode: 'OVERLAY', defaultEdgeBandMm: 2 },
        },
      },
    },
  ]);
  const curvedConflictPlan = engine.compileStudioDraftToOrderPlan(curvedConflictDraft, { orderId: 'ORD-CURVED-BAND' });
  assert.ok(
    curvedConflictPlan.rows[0].dfmIssues.some(i => i.code === 'PLATE_EDGE_BANDING_UNSUPPORTED_EDGE'),
  );
});

test('9. 3D <-> BOM unique partId parity + heterogeneous STAVE_CHAIN thicknesses + batchUpdateColumnBulkheads', () => {
  // Heterogeneous STAVE_CHAIN: F/B = 18mm, L/R = 25mm inside 400x300 outer box
  const heteroDraft = makeDraft([
    {
      studioRowId: 'col-hetero',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'STAVE_CHAIN',
          dimensionBasis: 'ASSEMBLY_OUTER',
          widthDistribution: 'AUTO_FROM_FORM',
          form: 'BOX_4',
          outerWidthMm: 400,
          outerDepthMm: 300,
          heightMm: 2000,
          thicknessMm: 18,
          closedLoop: true,
          generateBulkheads: true,
          staves: [
            { id: 'front', widthMm: 400, heightMm: 2000, thicknessMm: 18, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
            { id: 'right', widthMm: 300, heightMm: 2000, thicknessMm: 25, jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
            { id: 'back', widthMm: 400, heightMm: 2000, thicknessMm: 18, jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
            { id: 'left', widthMm: 300, heightMm: 2000, thicknessMm: 25, jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
          ],
        },
        platesConfig: {
          bulkheadOverrides: {
            'bulkhead-1': { thicknessMm: 25, materialRole: 'VISIBLE_FACADE' },
          },
          topCap: { enabled: true, fitMode: 'INSET', thicknessMm: 18, materialRole: 'VISIBLE_FACADE' },
        },
      },
    },
  ]);

  const heteroPlan = engine.compileStudioDraftToOrderPlan(heteroDraft, { orderId: 'ORD-HET' });
  const row = heteroPlan.rows[0];
  const topSnap = row.columnGeometries[0].bulkheads.find(b => b.plateKind === 'TOP_CAP');
  assert.ok(topSnap);
  // 400 - (25 + 25) - 2*0.5 = 349mm, 300 - (18 + 18) - 2*0.5 = 263mm
  assert.equal(topSnap.widthMm, 349);
  assert.equal(topSnap.depthMm, 263);

  // Every plate 3D placement has unique partId matching its exact BOM item
  const platePlacements = row.placements3D.filter(
    p => p.partKey.startsWith('bulkhead-') || p.partKey === 'top-cap' || p.partKey === 'bottom-cap',
  );
  const seenPartIds = new Set();
  for (const pl of platePlacements) {
    assert.equal(seenPartIds.has(pl.partId), false, `Duplicate 3D partId ${pl.partId}`);
    seenPartIds.add(pl.partId);
    const bom = row.bomItems.find(b => b.partId === pl.partId);
    assert.ok(bom, `Missing BOM item for 3D placement ${pl.partId}`);
    assert.equal(pl.dimsMm.depthMm, bom.thicknessMm);
    assert.equal(pl.materialRole, bom.materialRole);
  }

  // batchUpdateColumnBulkheads multi-select helper
  const initialCfg = {
    bulkheadLayoutMode: 'MANUAL',
    bulkheadItems: [
      { id: 'bh-1', anchor: 'FROM_BOTTOM', zMm: 300 },
      { id: 'bh-2', anchor: 'FROM_BOTTOM', zMm: 600 },
      { id: 'bh-3', anchor: 'FROM_BOTTOM', zMm: 900 },
    ],
  };
  const patched = engine.batchUpdateColumnBulkheads(initialCfg, ['bh-1', 'bh-3'], {
    thicknessMm: 25,
    finish: 'WALNUT',
  });
  assert.equal(patched.bulkheadItems[0].thicknessMm, 25);
  assert.equal(patched.bulkheadItems[1].thicknessMm, undefined);
  assert.equal(patched.bulkheadItems[2].thicknessMm, 25);
  const resetOne = engine.batchUpdateColumnBulkheads(patched, ['bh-1'], null);
  assert.equal(resetOne.bulkheadItems[0].thicknessMm, undefined);
  assert.equal(resetOne.bulkheadItems[2].thicknessMm, 25);
});

test('10. evaluateOffcutFit enforces allowOffcut === false even for HIDDEN_SUBSTRUCTURE', () => {
  const offcut = {
    id: 'ofc-1',
    barcode: 'OFC-1',
    materialType: 'MDF خام ۱۶',
    coreMaterial: 'MDF',
    thicknessMm: 16,
    nominalThicknessMm: 16,
    measuredThicknessMm: 16,
    measurementStatus: 'CALIPER_VERIFIED',
    lengthMm: 1000,
    widthMm: 600,
    status: 'AVAILABLE',
  };
  const baseReq = {
    partName: 'قید ۸ضلعی',
    role: 'HIDDEN_SUBSTRUCTURE',
    materialType: 'MDF سفید',
    thicknessMm: 16,
    lengthMm: 363,
    widthMm: 363,
  };
  const allowedDefault = engine.evaluateOffcutFit(offcut, baseReq);
  assert.equal(allowedDefault.ok, true);
  assert.equal(allowedDefault.checks.some(c => c.key === 'offcutPolicy'), false);

  const allowedExplicit = engine.evaluateOffcutFit(offcut, { ...baseReq, allowOffcut: true });
  assert.equal(allowedExplicit.ok, true);

  const disallowed = engine.evaluateOffcutFit(offcut, { ...baseReq, allowOffcut: false });
  assert.equal(disallowed.ok, false);
  assert.ok(disallowed.failedChecks.includes('offcutPolicy'));
});
