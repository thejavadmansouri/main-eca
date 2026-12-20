import { Role } from '@prisma/client';
import {
  CALIBRATION_KEYS,
  initialWorkshopStandards,
  type StudioDraft,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { hasAnyEdgeBanding, resolvePieceRoute } from './piece-routing';
import { WoodIndustryService } from './wood-industry.service';

function makeCalibratedStandards(): WorkshopStandards {
  const base = initialWorkshopStandards();
  const calibrationStandards: NonNullable<WorkshopStandards['calibration']>['standards'] = {
    ...(base.calibration?.standards ?? {}),
  };
  for (const k of CALIBRATION_KEYS) {
    calibrationStandards[k] =
      k === 'materialLimits'
        ? { status: 'MATERIAL_VERIFIED' }
        : { status: 'WORKSHOP_VERIFIED' };
  }
  return {
    ...base,
    sheetLimits: {
      sheet_std_18mm: {
        widthMm: 2800,
        heightMm: 2070,
        thicknessMm: 18,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['white_18', 'sub_mdf_16'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      ...base.sheetLimits,
    },
    materialLimits: {
      white_18: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      sub_mdf_16: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      ...base.materialLimits,
    },
    cncBedLimits: {
      cnc_main: {
        widthMm: 3000,
        heightMm: 2100,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      ...base.cncBedLimits,
    },
    calibration: {
      standards: calibrationStandards,
    },
  };
}

function createPlatesPrisma() {
  const orders = new Map<string, any>();
  const items = new Map<string, any>();
  const bindings = new Map<string, any>();
  const revisions = new Map<string, any>();
  const offcuts = new Map<string, any>();
  const bomItems = new Map<string, any>();
  const products = new Map<string, any>();
  let seq = 1;

  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  const projectSelect = (row: Record<string, any>, select?: Record<string, boolean>) => {
    if (!select) return clone(row);
    const out: Record<string, any> = {};
    for (const [k, enabled] of Object.entries(select)) {
      if (enabled) out[k] = clone(row[k]);
    }
    return out;
  };

  const buildTx = () => ({
    productionOrder: {
      findUnique: jest.fn(async ({ where, include }: any) => {
        const o = orders.get(where.id);
        if (!o) return null;
        const orderItems = Array.from(items.values()).filter((i) => i.productionOrderId === o.id);
        return {
          ...clone(o),
          cuttingListItems: orderItems.map((i) =>
            include?.cuttingListItems?.select ? projectSelect(i, include.cuttingListItems.select) : clone(i),
          ),
          ...(include?.bom
            ? {
                bom: {
                  id: o.bomId,
                  code: `BOM-${o.code}`,
                  quantity: 1,
                  items: Array.from(bomItems.values())
                    .filter((b) => b.bomId === o.bomId)
                    .map((b) => ({
                      ...clone(b),
                      material: products.get(b.materialId) ?? {
                        id: b.materialId,
                        name: b.materialId,
                        sku: b.materialId,
                        unit: b.unit,
                        thicknessMm: null,
                      },
                    })),
                },
              }
            : {}),
          ...(include?.contract ? { contract: null } : {}),
          ...(include?.consumedOffcuts ? { consumedOffcuts: [] } : {}),
          ...(include?.paintBatches ? { paintBatches: [] } : {}),
          ...(include?.veneerConsumptions ? { veneerConsumptions: [] } : {}),
        };
      }),
      findUniqueOrThrow: jest.fn(async ({ where }: any) => {
        const o = orders.get(where.id);
        if (!o) throw new Error('Order not found');
        return clone(o);
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const cur = orders.get(where.id);
        if (!cur) return { count: 0 };
        const next = { ...cur, ...clone(data), updatedAt: new Date() };
        orders.set(where.id, next);
        return { count: 1 };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = orders.get(where.id);
        if (!cur) throw new Error('Order not found');
        const next = { ...cur, ...clone(data), updatedAt: new Date() };
        orders.set(where.id, next);
        return clone(next);
      }),
    },
    productionOrderRevision: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (where?.id) return revisions.get(where.id) ? clone(revisions.get(where.id)) : null;
        return null;
      }),
      findFirst: jest.fn(async () => null),
      findMany: jest.fn(async () => []),
      create: jest.fn(async ({ data }: any) => {
        const id = data.id || `rev-${seq++}`;
        const row = { id, changedAt: new Date(), ...clone(data) };
        revisions.set(id, row);
        return clone(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = revisions.get(where.id);
        const next = { ...cur, ...clone(data) };
        revisions.set(where.id, next);
        return clone(next);
      }),
    },
    cuttingListItem: {
      findMany: jest.fn(async ({ where, select }: any = {}) =>
        Array.from(items.values())
          .filter((i) => !where?.productionOrderId || i.productionOrderId === where.productionOrderId)
          .map((i) => projectSelect(i, select)),
      ),
      create: jest.fn(async ({ data }: any) => {
        const id = data.id || `item-${seq++}`;
        const row = {
          id,
          completedStations: [],
          isCut: false,
          isEdged: false,
          isCncDone: false,
          isAssembled: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...clone(data),
        };
        items.set(id, row);
        return clone(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = items.get(where.id);
        const next = { ...cur, ...clone(data), updatedAt: new Date() };
        items.set(where.id, next);
        return clone(next);
      }),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    assemblyPieceBinding: {
      findMany: jest.fn(async () => []),
      create: jest.fn(async ({ data }: any) => {
        const id = `bind-${seq++}`;
        const row = { id, ...clone(data) };
        bindings.set(id, row);
        return clone(row);
      }),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    woodOffcut: {
      findMany: jest.fn(async () =>
        Array.from(offcuts.values())
          .filter((o) => o.status === 'AVAILABLE' && !o.consumedInOrderId)
          .map((o) => clone(o)),
      ),
    },
    product: {
      findMany: jest.fn(async () => []),
      findFirst: jest.fn(async () => null),
    },
    bomItem: {
      findMany: jest.fn(async () => []),
      create: jest.fn(async ({ data }: any) => ({ id: `bi-${seq++}`, ...clone(data) })),
    },
    billOfMaterials: {
      findUnique: jest.fn(async ({ where }: any) => ({
        id: where.id,
        quantity: 1,
        items: [
          {
            materialId: 'mat-mdf-18',
            quantity: 1,
            unit: 'ورق',
            scrapPercentage: 0,
            material: { name: 'MDF', unit: 'ورق' },
          },
        ],
      })),
    },
    inventory: { findMany: jest.fn(async () => []), groupBy: jest.fn(async () => []) },
    warehouse: { findMany: jest.fn(async () => [{ id: 'wh-1', name: 'انبار اصلی' }]) },
    workstation: {
      findFirst: jest.fn(async () => null),
      findMany: jest.fn(async () => [
        { code: 'SAW', name: 'برش', isActive: true, sortOrder: 0 },
        { code: 'EDGE', name: 'نوار', isActive: true, sortOrder: 1 },
        { code: 'CNC', name: 'CNC', isActive: true, sortOrder: 2 },
        { code: 'PAINT', name: 'رنگ', isActive: true, sortOrder: 3 },
        { code: 'ASSM', name: 'مونتاژ', isActive: true, sortOrder: 4 },
        { code: 'QC_PACK', name: 'بسته بندی', isActive: true, sortOrder: 5 },
      ]),
    },
    productionStageUpdate: { create: jest.fn(async ({ data }: any) => ({ id: `su-${seq++}`, ...clone(data) })) },
    staffNotification: { create: jest.fn(async () => ({})), createMany: jest.fn(async () => ({ count: 0 })), updateMany: jest.fn(async () => ({ count: 0 })) },
    productShortage: { updateMany: jest.fn(async () => ({ count: 0 })), upsert: jest.fn(async () => ({})) },
    productionOrderOperation: { create: jest.fn(async () => ({})), createMany: jest.fn(async () => ({ count: 0 })), findMany: jest.fn(async () => []) },
    productionMaterialIssue: { findMany: jest.fn(async () => []) },
    workshopShortage: { findMany: jest.fn(async () => []), deleteMany: jest.fn(async () => ({ count: 0 })) },
    workshopServiceRate: {
      findMany: jest.fn(async () => [
        { name: 'RAW_SHEET_SQM', unit: 'مترمربع', amount: 1400000 },
        { name: 'PVC_EDGE_METER', unit: 'متر', amount: 65000 },
        { name: 'GLUE_KG', unit: 'کیلوگرم', amount: 450000 },
      ]),
    },
    $executeRaw: jest.fn(async () => 1),
    $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
      const sql = strings.join(' ');
      if (/UPDATE\s+"ProductionOrder"/i.test(sql) && /lastPieceNumber/i.test(sql)) {
        const inc = Number(values[0]);
        const o = orders.get(String(values[1]));
        if (!o) return [];
        o.lastPieceNumber = (o.lastPieceNumber || 0) + inc;
        return [{ lastPieceNumber: o.lastPieceNumber }];
      }
      if (/FROM\s+"ProductionOrder".*FOR UPDATE/i.test(sql)) {
        const o = orders.get(String(values[0]));
        return o ? [clone(o)] : [];
      }
      return [];
    }),
  });

  const txRoot = buildTx();
  return {
    ...txRoot,
    $transaction: jest.fn(async (fn: (tx: any) => Promise<any>) => fn(buildTx())),
    _db: { orders, items, bindings, revisions, offcuts },
  };
}

describe('Deliverable 3 — Column Plates Production, Routing, Costing & Offcut Policy (API)', () => {
  let prisma: ReturnType<typeof createPlatesPrisma>;
  let service: WoodIndustryService;

  beforeEach(() => {
    prisma = createPlatesPrisma();
    service = new WoodIndustryService(prisma as any, {} as any, {} as any, {} as any);
  });

  function seedOrder(id = 'ord-plates-1', code = '59S801') {
    prisma._db.orders.set(id, {
      id,
      code,
      bomId: `bom-${id}`,
      warehouseId: 'wh-1',
      targetQuantity: 1,
      status: 'DRAFT',
      intakeStage: 'CONFIRMED',
      customRoute: [],
      lastPieceNumber: 0,
      currentRevisionNumber: 0,
      activeRevisionId: null,
      engineSnapshot: null,
      customerName: 'کارفرمای نمونه',
      projectTitle: 'ستون هشت‌ضلعی',
    });
  }

  it('1. Routing preserves EDGE for banded N-polygon plates (with null edgeL1..W2) and skips EDGE when all 0mm', () => {
    const bandedPolygon = {
      partName: 'درپوش بالای ۸ضلعی',
      edgeL1: null,
      edgeL2: null,
      edgeW1: null,
      edgeW2: null,
      designSnapshot: {
        totalEdgeBandLengthMm: 1200,
        polygonEdgeSpecs: Array.from({ length: 8 }, (_, idx) => ({
          edgeIndex: idx,
          lengthMm: 150,
          edgeBandMm: 2,
          bevelDeg: 90,
          isCurved: false,
        })),
      },
    };

    const unbandedPolygon = {
      partName: 'قید داخلی ۸ضلعی',
      edgeL1: null,
      edgeL2: null,
      edgeW1: null,
      edgeW2: null,
      designSnapshot: {
        polygonEdgeSpecs: Array.from({ length: 8 }, (_, idx) => ({
          edgeIndex: idx,
          lengthMm: 150,
          edgeBandMm: 0,
          bevelDeg: 90,
          isCurved: false,
        })),
      },
    };

    expect(hasAnyEdgeBanding(bandedPolygon)).toBe(true);
    const bandedRoute = resolvePieceRoute(['SAW', 'EDGE', 'CNC', 'QC_PACK'], bandedPolygon);
    expect(bandedRoute.hasEdgeBanding).toBe(true);
    expect(bandedRoute.route).toContain('EDGE');

    expect(hasAnyEdgeBanding(unbandedPolygon)).toBe(false);
    const unbandedRoute = resolvePieceRoute(['SAW', 'EDGE', 'CNC', 'QC_PACK'], unbandedPolygon);
    expect(unbandedRoute.hasEdgeBanding).toBe(false);
    expect(unbandedRoute.route).not.toContain('EDGE');
  });

  it('2. compileStudioDraft persists plate metadata in designSnapshot and preserves EDGE/PAINT stations & legacy compat', async () => {
    seedOrder('ord-plates-compile', '59S802');

    const draft: StudioDraft = {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: {
        materialId: 'white_18',
        materialType: 'MDF سفید ۱۸ میل',
        substructureMaterialId: 'sub_mdf_16',
        substructureMaterialType: 'ام‌دی‌اف زیرساخت ۱۶ میل',
        thicknessMm: 18,
        sheetId: 'sheet_std_18mm',
        cncBedId: 'cnc_main',
      },
      rows: [
        {
          studioRowId: 'Row-OctPlates',
          rowOrder: 0,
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
              generateBulkheads: false,
            },
            platesConfig: {
              heightMode: 'FIXED_TOTAL_HEIGHT',
              topCap: {
                enabled: true,
                fitMode: 'OVERLAY',
                overhangMm: 10,
                thicknessMm: 18,
                materialRole: 'VISIBLE_FACADE',
                allowOffcut: false,
                defaultEdgeBandMm: 2,
                finish: 'PAINT',
              },
              bulkheadLayoutMode: 'MANUAL',
              bulkheadItems: [
                {
                  id: 'bh-custom',
                  anchor: 'FROM_BOTTOM',
                  zMm: 1200,
                  thicknessMm: 18,
                  materialRole: 'HIDDEN_SUBSTRUCTURE',
                  allowOffcut: false,
                  defaultEdgeBandMm: 0,
                },
              ],
            },
          },
        },
        {
          studioRowId: 'Row-OctLegacy',
          rowOrder: 1,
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
      ],
    };

    await service.compileAndSyncStudioOrder(
      'ord-plates-compile',
      {
        studioDraft: draft as any,
        expectedRevision: 0,
        acknowledgeDfmWarnings: true,
        allowExperimentalMaterials: true,
      },
      { userId: 'u-1', role: Role.ADMIN },
    );

    const created = Array.from(prisma._db.items.values());
    expect(created.length).toBeGreaterThan(0);
    const topCapRow = created.find(
      (it) => it.studioRowId === 'Row-OctPlates' && it.designSnapshot?.plateKind === 'TOP_CAP',
    );
    const bhRow = created.find(
      (it) =>
        it.studioRowId === 'Row-OctPlates' &&
        it.designSnapshot?.plateKind === 'BULKHEAD' &&
        String(it.partIdKey ?? '').includes('bh-custom'),
    );
    const legacyRows = created.filter((it) => it.studioRowId === 'Row-OctLegacy');

    expect(topCapRow).toBeDefined();
    expect(Array.isArray(topCapRow.designSnapshot.polygonEdgeSpecs)).toBe(true);
    expect(topCapRow.designSnapshot.polygonEdgeSpecs).toHaveLength(8);
    expect(topCapRow.designSnapshot.totalEdgeBandLengthMm).toBeGreaterThan(1000);
    expect(topCapRow.designSnapshot.allowOffcut).toBe(false);
    expect(topCapRow.designSnapshot.finish).toBe('PAINT');
    expect(topCapRow.pieceStatuses[0].hasEdgeBanding).toBe(true);
    expect(topCapRow.pieceStatuses[0].customWorkflowSteps).toContain('EDGE');
    expect(topCapRow.pieceStatuses[0].customWorkflowSteps).toContain('PAINT');

    expect(bhRow).toBeDefined();
    expect(bhRow.designSnapshot.plateKind).toBe('BULKHEAD');
    expect(bhRow.designSnapshot.allowOffcut).toBe(false);
    expect(bhRow.pieceStatuses[0].hasEdgeBanding).toBe(false);
    expect(bhRow.pieceStatuses[0].customWorkflowSteps).not.toContain('EDGE');

    expect(legacyRows.length).toBeGreaterThan(0);
  });

  it('3. getOrderJobCosting uses totalEdgeBandLengthMm on 8-sided plates with null edgeL1..W2', async () => {
    seedOrder('ord-costing-poly', '59S803');
    prisma._db.items.set('it-cap-poly', {
      id: 'it-cap-poly',
      productionOrderId: 'ord-costing-poly',
      partName: 'درپوش ۸ضلعی',
      materialType: 'MDF سفید ۱۸',
      lengthMm: 420,
      widthMm: 420,
      thicknessMm: 18,
      quantity: 2,
      edgeL1: null,
      edgeL2: null,
      edgeW1: null,
      edgeW2: null,
      partKind: 'COMPONENT',
      sheetNestable: true,
      materialCostExempt: false,
      designSnapshot: {
        plateKind: 'TOP_CAP',
        totalEdgeBandLengthMm: 1200,
      },
    });

    const costing = await service.getOrderCosting('ord-costing-poly');
    expect(costing.totalEdgeMeters).toBe(2.4);
    expect(costing.breakdown.pvcCost).toBe(Math.round(2.4 * 65000));
    expect(costing.glueWeightGrams).toBe(Math.round(2.4 * 25));
  });

  it('4. suggestOffcutsForOrder enforces designSnapshot.allowOffcut === false even for HIDDEN_SUBSTRUCTURE', async () => {
    seedOrder('ord-offcut-policy', '59S804');
    prisma._db.offcuts.set('ofc-avail', {
      id: 'ofc-avail',
      barcode: 'OFC-POL-1',
      status: 'AVAILABLE',
      consumedInOrderId: null,
      materialType: 'MDF خام ۱۸',
      coreMaterial: 'MDF',
      grainDirection: 'NONE',
      thicknessMm: 18,
      nominalThicknessMm: 18,
      measuredThicknessMm: 18,
      measurementStatus: 'CALIPER_VERIFIED',
      lengthMm: 1000,
      widthMm: 600,
      areaSqM: 0.6,
      estimatedValue: 100000,
    });

    prisma._db.items.set('it-bh-no-offcut', {
      id: 'it-bh-no-offcut',
      productionOrderId: 'ord-offcut-policy',
      partName: 'قید بدون پرتی',
      materialType: 'MDF زیرساخت ۱۸',
      materialRole: 'HIDDEN_SUBSTRUCTURE',
      lengthMm: 363,
      widthMm: 363,
      thicknessMm: 18,
      quantity: 1,
      designSnapshot: {
        plateKind: 'BULKHEAD',
        allowOffcut: false,
      },
    });

    prisma._db.items.set('it-bh-allow-offcut', {
      id: 'it-bh-allow-offcut',
      productionOrderId: 'ord-offcut-policy',
      partName: 'قید مجاز به پرتی',
      materialType: 'MDF زیرساخت ۱۸',
      materialRole: 'HIDDEN_SUBSTRUCTURE',
      lengthMm: 363,
      widthMm: 363,
      thicknessMm: 18,
      quantity: 1,
      designSnapshot: {
        plateKind: 'BULKHEAD',
        allowOffcut: true,
      },
    });

    const result = await service.suggestOffcutsForOrder('ord-offcut-policy');
    expect(result.suggestions.some((s: any) => s.cuttingListItemId === 'it-bh-no-offcut')).toBe(false);
    expect(result.suggestions.some((s: any) => s.cuttingListItemId === 'it-bh-allow-offcut')).toBe(true);
    expect(result.unmatched.some((u: any) => u.cuttingListItemId === 'it-bh-no-offcut')).toBe(true);
  });
});
