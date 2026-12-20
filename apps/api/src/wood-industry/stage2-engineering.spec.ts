import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import {
  duplicateStudioRow,
  initialWorkshopStandards,
  type StudioDraft,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { WoodIndustryService } from './wood-industry.service';

function makeCalibratedStandards(overrides: Partial<WorkshopStandards> = {}): WorkshopStandards {
  const base = initialWorkshopStandards();
  const calibratedMeta = { status: 'WORKSHOP_VERIFIED' as const };
  return {
    ...base,
    sheetLimits: {
      sheet_5mm_2400: {
        widthMm: 2400,
        heightMm: 1220,
        thicknessMm: 5,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['fiber_5mm'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet_3mm_2750: {
        widthMm: 2750,
        heightMm: 1220,
        thicknessMm: 3,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['fiber_3mm'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet_std_16mm: {
        widthMm: 2800,
        heightMm: 2070,
        thicknessMm: 16,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['raw_mdf_16', 'sub_mdf_16', 'white_16'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      ...overrides.sheetLimits,
    },
    cncBedLimits: {
      cnc_main: {
        widthMm: 3000,
        heightMm: 2100,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      ...overrides.cncBedLimits,
    },
    materialLimits: {
      fiber_5mm: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      fiber_3mm: {
        minRadiusMm: 120,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      raw_mdf_16: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0.5,
        veneerMm: 0.6,
        bendable: true,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      ...overrides.materialLimits,
    },
    calibration: {
      standards: {
        cncBedLimits: calibratedMeta,
        sheetLimits: calibratedMeta,
        materialLimits: calibratedMeta,
        slotClearanceMm: calibratedMeta,
        kerfRemainingSkinMm: calibratedMeta,
        adhesiveMm: calibratedMeta,
        veneerMm: calibratedMeta,
        minRadiusMm: calibratedMeta,
        thicknessToleranceMm: calibratedMeta,
        standardStudWidthMm: calibratedMeta,
        minEdgeBearingMm: calibratedMeta,
      },
    },
    ...overrides,
  };
}

function createStage2Prisma() {
  let orders = new Map<string, any>();
  let items = new Map<string, any>();
  let bindings = new Map<string, any>();
  let revisions = new Map<string, any>();
  let offcuts = new Map<string, any>();
  let seq = 1;

  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

  const buildTx = () => ({
    productionOrder: {
      findUnique: jest.fn(async ({ where }: any) => {
        const o = orders.get(where.id);
        if (!o) return null;
        return {
          ...clone(o),
          cuttingListItems: Array.from(items.values())
            .filter((i) => i.productionOrderId === o.id)
            .map((i) => clone(i)),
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
        if (where.status && cur.status !== where.status) return { count: 0 };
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
        if (where.id) {
          const r = revisions.get(where.id);
          return r ? clone(r) : null;
        }
        const key = where.productionOrderId_idempotencyKey;
        if (key) {
          for (const r of revisions.values()) {
            if (
              r.productionOrderId === key.productionOrderId &&
              r.idempotencyKey === key.idempotencyKey
            ) {
              return clone(r);
            }
          }
        }
        return null;
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        for (const r of revisions.values()) {
          if (where.productionOrderId && r.productionOrderId !== where.productionOrderId) continue;
          if (where.idempotencyKey !== undefined && r.idempotencyKey !== where.idempotencyKey) continue;
          return clone(r);
        }
        return null;
      }),
      findMany: jest.fn(async ({ where }: any = {}) =>
        Array.from(revisions.values())
          .filter((r) => !where?.productionOrderId || r.productionOrderId === where.productionOrderId)
          .sort((a, b) => a.revisionNumber - b.revisionNumber)
          .map((r) => clone(r)),
      ),
      create: jest.fn(async ({ data }: any) => {
        for (const r of revisions.values()) {
          if (r.productionOrderId === data.productionOrderId && r.revisionNumber === data.revisionNumber) {
            const err: any = new Error('Unique constraint failed on revisionNumber');
            err.code = 'P2002';
            throw err;
          }
          if (
            data.idempotencyKey != null &&
            r.productionOrderId === data.productionOrderId &&
            r.idempotencyKey === data.idempotencyKey
          ) {
            const err: any = new Error('Unique constraint failed on idempotencyKey');
            err.code = 'P2002';
            throw err;
          }
        }
        const id = data.id || `rev-${seq++}`;
        const row = { id, changedAt: new Date(), ...clone(data) };
        revisions.set(id, row);
        return clone(row);
      }),
      findUniqueOrThrow: jest.fn(async ({ where }: any) => {
        const o = orders.get(where.id);
        if (!o) throw new Error('Order not found');
        return clone(o);
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const cur = orders.get(where.id);
        if (!cur) return { count: 0 };
        if (where.status && cur.status !== where.status) return { count: 0 };
        const next = { ...cur, ...clone(data), updatedAt: new Date() };
        orders.set(where.id, next);
        return { count: 1 };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = revisions.get(where.id);
        if (!cur) throw new Error('Revision not found');
        const next = { ...cur, ...clone(data) };
        revisions.set(where.id, next);
        return clone(next);
      }),
    },
    cuttingListItem: {
      findUnique: jest.fn(async ({ where }: any) => {
        const it = items.get(where.id);
        return it ? clone(it) : null;
      }),
      findMany: jest.fn(async ({ where }: any = {}) =>
        Array.from(items.values())
          .filter((i) => !where?.productionOrderId || i.productionOrderId === where.productionOrderId)
          .map((i) => clone(i)),
      ),
      count: jest.fn(async ({ where }: any = {}) =>
        Array.from(items.values()).filter(
          (i) => !where?.productionOrderId || i.productionOrderId === where.productionOrderId,
        ).length,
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
      findUniqueOrThrow: jest.fn(async ({ where }: any) => {
        const o = orders.get(where.id);
        if (!o) throw new Error('Order not found');
        return clone(o);
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const cur = orders.get(where.id);
        if (!cur) return { count: 0 };
        if (where.status && cur.status !== where.status) return { count: 0 };
        const next = { ...cur, ...clone(data), updatedAt: new Date() };
        orders.set(where.id, next);
        return { count: 1 };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = items.get(where.id);
        if (!cur) throw new Error('Item not found');
        const next = { ...cur, ...clone(data), updatedAt: new Date() };
        items.set(where.id, next);
        return clone(next);
      }),
      delete: jest.fn(async ({ where }: any) => {
        items.delete(where.id);
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        const ids: string[] = where?.id?.in ?? [];
        let count = 0;
        for (const id of ids) {
          if (items.delete(id)) count++;
        }
        return { count };
      }),
    },
    assemblyPieceBinding: {
      findMany: jest.fn(async ({ where }: any = {}) =>
        Array.from(bindings.values())
          .filter((b) => !where?.productionOrderId || b.productionOrderId === where.productionOrderId)
          .map((b) => clone(b)),
      ),
      create: jest.fn(async ({ data }: any) => {
        const id = `bind-${seq++}`;
        const row = { id, createdAt: new Date(), updatedAt: new Date(), ...clone(data) };
        bindings.set(id, row);
        return clone(row);
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        const orList: any[] = where?.OR ?? [];
        const parentIds = new Set<string>();
        const childIds = new Set<string>();
        for (const cond of orList) {
          for (const id of cond?.parentItemId?.in ?? []) parentIds.add(id);
          for (const id of cond?.childItemId?.in ?? []) childIds.add(id);
        }
        let count = 0;
        for (const [id, b] of Array.from(bindings.entries())) {
          if (parentIds.has(b.parentItemId) || (b.childItemId && childIds.has(b.childItemId))) {
            bindings.delete(id);
            count++;
          }
        }
        return { count };
      }),
    },
    woodOffcut: {
      findUnique: jest.fn(async ({ where }: any) => {
        const oc = offcuts.get(where.id);
        return oc ? clone(oc) : null;
      }),
      findUniqueOrThrow: jest.fn(async ({ where }: any) => {
        const o = orders.get(where.id);
        if (!o) throw new Error('Order not found');
        return clone(o);
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const cur = orders.get(where.id);
        if (!cur) return { count: 0 };
        if (where.status && cur.status !== where.status) return { count: 0 };
        const next = { ...cur, ...clone(data), updatedAt: new Date() };
        orders.set(where.id, next);
        return { count: 1 };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = offcuts.get(where.id);
        if (!cur) throw new Error('Offcut not found');
        const next = { ...cur, ...clone(data), updatedAt: new Date() };
        offcuts.set(where.id, next);
        return clone(next);
      }),
    },
    workstation: {
      findFirst: jest.fn(async () => null),
      findMany: jest.fn(async () => [
        { code: 'SAW', name: 'برش', isActive: true, sortOrder: 0 },
        { code: 'EDGE', name: 'نوار', isActive: true, sortOrder: 1 },
        { code: 'CNC', name: 'CNC', isActive: true, sortOrder: 2 },
        { code: 'MITER', name: 'فارسی', isActive: true, sortOrder: 3 },
        { code: 'ASSM', name: 'مونتاژ', isActive: true, sortOrder: 4 },
        { code: 'VENEER_PRESS', name: 'پرس', isActive: true, sortOrder: 5 },
        { code: 'TRIM', name: 'تریم', isActive: true, sortOrder: 6 },
        { code: 'PAINT', name: 'رنگ', isActive: true, sortOrder: 7 },
        { code: 'QC_PACK', name: 'بسته بندی', isActive: true, sortOrder: 8 },
      ]),
    },
    productionStageUpdate: {
      create: jest.fn(async ({ data }: any) => ({ id: `su-${seq++}`, ...clone(data) })),
    },
    bomItem: {
      findMany: jest.fn(async () => []),
      create: jest.fn(async ({ data }: any) => clone(data)),
    },
    billOfMaterials: {
      findUnique: jest.fn(async () => ({
        quantity: 1,
        items: [
          {
            materialId: 'mat-mdf-16',
            quantity: 1,
            unit: 'ورق',
            scrapPercentage: 0,
            material: { name: 'MDF', unit: 'ورق' },
          },
        ],
      })),
    },
    staffNotification: {
      create: jest.fn(async () => ({})),
      createMany: jest.fn(async () => ({ count: 0 })),
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
    productShortage: {
      updateMany: jest.fn(async () => ({ count: 0 })),
      upsert: jest.fn(async () => ({})),
    },
    productionOrderOperation: {
      create: jest.fn(async () => ({})),
      createMany: jest.fn(async () => ({ count: 0 })),
      findMany: jest.fn(async () => []),
    },
    productionMaterialIssue: {
      findMany: jest.fn(async () => []),
      create: jest.fn(async ({ data }: any) => clone(data)),
    },
    inventory: {
      groupBy: jest.fn(async () => [{ productId: 'mat-mdf-16', _sum: { quantity: 100 } }]),
    },
    warehouse: {
      findMany: jest.fn(async () => [{ id: 'wh-1', name: 'انبار اصلی' }]),
    },
    product: {
      findMany: jest.fn(async () => []),
    },
    workshopShortage: {
      findMany: jest.fn(async () => []),
      deleteMany: jest.fn(async () => ({ count: 0 })),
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
  const prisma: any = {
    ...txRoot,
    $transaction: jest.fn(async (fn: (tx: any) => Promise<any>) => {
      const snapOrders = new Map(Array.from(orders.entries()).map(([k, v]) => [k, clone(v)]));
      const snapItems = new Map(Array.from(items.entries()).map(([k, v]) => [k, clone(v)]));
      const snapBindings = new Map(Array.from(bindings.entries()).map(([k, v]) => [k, clone(v)]));
      const snapRevs = new Map(Array.from(revisions.entries()).map(([k, v]) => [k, clone(v)]));
      const snapOffcuts = new Map(Array.from(offcuts.entries()).map(([k, v]) => [k, clone(v)]));
      try {
        return await fn(buildTx());
      } catch (err) {
        orders = snapOrders;
        items = snapItems;
        bindings = snapBindings;
        revisions = snapRevs;
        offcuts = snapOffcuts;
        throw err;
      }
    }),
    _db: {
      get orders() {
        return orders;
      },
      get items() {
        return items;
      },
      get bindings() {
        return bindings;
      },
      get revisions() {
        return revisions;
      },
      get offcuts() {
        return offcuts;
      },
    },
  };
  return prisma;
}

describe('Stage 2.0 Engineering & Multi-Row Production Parity (API Service)', () => {
  let prisma: ReturnType<typeof createStage2Prisma>;
  let service: WoodIndustryService;

  beforeEach(() => {
    prisma = createStage2Prisma();
    service = new WoodIndustryService(prisma as any, {} as any, {} as any, {} as any);
  });

  function seedOrder(id = 'ord-st2', code = '59S201', extra: Record<string, any> = {}) {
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
      ...extra,
    });
  }

  it('D1, D4, D5, D9, S4, S5: seam-partitioned skin cutting list (no full-span uncuttable row), 959.76->959.8 precision, and no 750mm default', async () => {
    seedOrder('ord-d1');
    const standards = makeCalibratedStandards();

    // Missing sheetLimits & no maxSheetSpanMm -> BLOCKED SHEET_LIMIT_MISSING (zero 750mm fallback!)
    const noSheetStd = makeCalibratedStandards({ sheetLimits: {} });
    await expect(
      service.expandPhase1Spec('ord-d1', {
        workshopStandards: noSheetStd as any,
        curveArchSpec: {
          kind: 'CONCAVE_ARCH',
          heightMm: 800,
          studSpacingMm: 220,
          seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
          arc: {
            finishedRadiusMm: 300,
            curveStartMm: 0,
            curveEndMm: 500,
            sweepDeg: 180,
            skin: { method: '5+3' },
          },
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma._db.items.size).toBe(0);
    expect(prisma._db.orders.get('ord-d1').lastPieceNumber).toBe(0);

    // Golden 959.76 -> 959.8 rounding when fitting in 2400mm sheet
    const singleSpan = await service.expandPhase1Spec('ord-d1', {
      studioRowId: 'Row-Prec',
      materialId: 'fiber_5mm',
      layerMaterialIds: { '0': 'fiber_5mm', '1': 'fiber_3mm' },
      workshopStandards: standards as any,
      curveArchSpec: {
        kind: 'CONCAVE_ARCH',
        heightMm: 800,
        studSpacingMm: 220,
        seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
        arc: {
          finishedRadiusMm: 300,
          curveStartMm: 0,
          curveEndMm: 500,
          sweepDeg: 180,
          skin: { method: '5+3' },
        },
      },
    });
    const layer0Item = singleSpan.createdItems.find((i: any) =>
      String(i.partIdKey).includes('layer-0'),
    );
    const layer1Item = singleSpan.createdItems.find((i: any) =>
      String(i.partIdKey).includes('layer-1'),
    );
    expect(layer0Item.widthMm).toBe(947.2);
    expect(layer1Item.widthMm).toBe(959.8);
    expect(singleSpan.engineSnapshot.approvedPartsSnapshot.every((p: any) => Boolean(p.route))).toBe(true);

    // Long span (3200mm) triggers seam partitioning into individual cutting items + seamJointAllowancePerSideMm conservation
    seedOrder('ord-d1-seam', '59S202');
    const seamRes = await service.expandPhase1Spec('ord-d1-seam', {
      studioRowId: 'Row-Seam',
      materialId: 'fiber_5mm',
      layerMaterialIds: { '0': 'fiber_5mm', '1': 'fiber_3mm' },
      seamJointAllowancePerSideMm: 5,
      workshopStandards: standards as any,
      curveArchSpec: {
        kind: 'CONCAVE_ARCH',
        heightMm: 900,
        studSpacingMm: 220,
        seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
        arc: {
          finishedRadiusMm: 1000,
          curveStartMm: 0,
          curveEndMm: 500,
          sweepDeg: 180,
          skin: { method: '5+3' },
        },
      },
    });

    const l0Pieces = seamRes.createdItems.filter((i: any) =>
      String(i.partIdKey).includes('layer-0-piece'),
    );
    expect(l0Pieces.length).toBeGreaterThanOrEqual(2);
    for (const p of l0Pieces) {
      expect(p.widthMm).toBeLessThanOrEqual(2400);
    }
    const seamSnap = seamRes.engineSnapshot.manufacturingSnapshot.seamPlacements[0];
    expect(seamSnap.pieceLengthsMm.length).toBe(l0Pieces.length);
  });

  it('D2, D3, S6: DOUBLE_EDGE multi-arc + SEGMENTED_FACETED staves with staveMeta & SAW/CNC/MITER/ASSM route', async () => {
    seedOrder('ord-d3', '59S203');
    const standards = makeCalibratedStandards();

    const res = await service.expandPhase1Spec('ord-d3', {
      studioRowId: 'Row-Dbl',
      materialId: 'raw_mdf_16',
      workshopStandards: standards as any,
      curveArchSpec: {
        kind: 'DOUBLE_EDGE',
        heightMm: 1000,
        studSpacingMm: 200,
        seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
        arc: {
          finishedRadiusMm: 400,
          curveStartMm: 0,
          curveEndMm: 600,
          sweepDeg: 90,
          skin: { method: '5+3' },
          layerMaterialIds: { '0': 'fiber_5mm', '1': 'fiber_3mm' },
        },
        secondArc: {
          finishedRadiusMm: 350,
          curveStartMm: 0,
          curveEndMm: 500,
          sweepDeg: 90,
          skin: {
            method: 'SEGMENTED_FACETED',
            segmentCount: 5,
            segmentThicknessMm: 16,
            miterTrimAllowanceMm: 2,
            grainDirection: 'LENGTHWISE',
          },
        },
      } as any,
    });

    // Both arcs present in curveDevelopments.arcs
    const curveDev = res.engineSnapshot.manufacturingSnapshot.curveDevelopments[0];
    expect(curveDev.arcs).toHaveLength(2);
    // Arc 0 uses seamPlacements; Arc 1 (SEGMENTED_FACETED) bypasses placeCurveSeams
    expect(res.engineSnapshot.manufacturingSnapshot.seamPlacements.every((sp: any) => sp.arcIndex === 0)).toBe(true);
    // Arc 1 staves emitted with staveMeta & ['SAW','CNC','MITER','ASSM']
    const staves = res.createdItems.filter((i: any) => String(i.partIdKey).includes('arc1-stave-'));
    expect(staves).toHaveLength(5);
    expect(staves[0].designSnapshot.staveMeta).toBeDefined();
    expect(staves[0].designSnapshot.staveMeta.leftBevelDeg).toBe(0);
    expect(staves[0].designSnapshot.staveMeta.rightBevelDeg).toBeCloseTo(9, 4);
    expect(staves[0].pieceStatuses[0].customWorkflowSteps).toEqual(['SAW', 'CNC', 'MITER', 'ASSM']);
    // Arc 0 & Arc 1 ribs/studs both created independently
    expect(res.createdItems.some((i: any) => String(i.partIdKey).includes('arc0-rib'))).toBe(true);
    expect(res.createdItems.some((i: any) => String(i.partIdKey).includes('arc1-rib'))).toBe(true);
  });

  it('D6, S7: workshopStandards propagate identically to engineering outputs & persisted Snapshot v2', async () => {
    seedOrder('ord-ws1', '59S204');
    seedOrder('ord-ws2', '59S205');
    const stdA = makeCalibratedStandards({ studSpacingMm: 220, ribSpacingMm: 400, standardStudWidthMm: 18 });
    const stdB = makeCalibratedStandards({ studSpacingMm: 140, ribSpacingMm: 250, standardStudWidthMm: 24 });

    const spec = {
      kind: 'CONCAVE_ARCH' as const,
      heightMm: 1000,
      seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' as const },
      arc: {
        finishedRadiusMm: 450,
        curveStartMm: 0,
        curveEndMm: 600,
        sweepDeg: 180,
        skin: { method: '5+3' as const },
        layerMaterialIds: { '0': 'fiber_5mm', '1': 'fiber_3mm' },
      },
    };

    const resA = await service.expandPhase1Spec('ord-ws1', {
      studioRowId: 'R1',
      workshopStandards: stdA as any,
      curveArchSpec: spec as any,
    });
    const resB = await service.expandPhase1Spec('ord-ws2', {
      studioRowId: 'R1',
      workshopStandards: stdB as any,
      curveArchSpec: spec as any,
    });

    const studsA = resA.createdItems.filter((i: any) => i.partName.includes('استاد قوس'));
    const studsB = resB.createdItems.filter((i: any) => i.partName.includes('استاد قوس'));
    expect(studsB.length).toBeGreaterThan(studsA.length);
    expect(studsA[0].widthMm).toBe(18);
    expect(studsB[0].widthMm).toBe(24);
    expect(resB.engineSnapshot.workshopStandardsSnapshot.standardStudWidthMm).toBe(24);
    expect(resB.engineSnapshot.workshopStandardsSnapshot.studSpacingMm).toBe(140);
  });

  it('S1, S2, S3, D7, D8: compileAndSyncStudioOrder atomic BLOCKED rollback, WARNING RBAC, idempotency, 409 Conflict, reorder/duplicate/edit/delete, and immutable revisions', async () => {
    seedOrder('ord-multi', '59S210');
    const standards = makeCalibratedStandards();

    const baseDraft: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'raw_mdf_16',
        materialType: 'ام‌دی‌اف خام ۱۶ میل',
        substructureMaterialId: 'sub_mdf_16',
        substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
        thicknessMm: 16,
        bindingMode: 'STRICT_SLOT_BINDING',
      },
      rows: [
        {
          studioRowId: 'Row-001',
          rowOrder: 0,
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'DOOR', widthMm: 500, heightMm: 700 },
        },
        {
          studioRowId: 'Row-002',
          rowOrder: 1,
          quantity: 2,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'DRAWER', widthMm: 600, heightMm: 200 },
        },
      ],
    };

    // 1. Atomic BLOCKED rollback when one row is invalid (even if Row-001 is valid)
    const blockedDraft: StudioDraft = {
      ...baseDraft,
      rows: [
        ...baseDraft.rows,
        {
          studioRowId: 'Row-BAD',
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'PANEL', widthMm: -10, heightMm: 400 },
        },
      ],
    };
    await expect(
      service.compileAndSyncStudioOrder('ord-multi', { studioDraft: blockedDraft as any, expectedRevision: 0 }, { userId: 'u-mgr', role: 'MANAGER' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma._db.items.size).toBe(0);
    expect(prisma._db.revisions.size).toBe(0);
    expect(prisma._db.orders.get('ord-multi').lastPieceNumber).toBe(0);

    // 2. Idempotent compile with idempotencyKey -> creates Rev 1
    const rev1: any = await service.compileAndSyncStudioOrder(
      'ord-multi',
      { studioDraft: baseDraft as any, idempotencyKey: 'idem-1', expectedRevision: 0 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    expect(rev1.revisionNumber).toBe(1);
    expect(rev1.items).toHaveLength(2);
    const r1Barcodes = rev1.items.map((i: any) => i.barcode);

    // Exact replay with same idempotencyKey + payload
    const replay: any = await service.compileAndSyncStudioOrder(
      'ord-multi',
      { studioDraft: baseDraft as any, idempotencyKey: 'idem-1', expectedRevision: 0 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    expect(replay.revisionNumber).toBe(1);
    expect(replay.items.map((i: any) => i.barcode)).toEqual(r1Barcodes);
    expect(prisma._db.revisions.size).toBe(1);

    // Same idempotencyKey with different payload -> 409 Conflict IDEMPOTENCY_PAYLOAD_MISMATCH
    const mutatedDraft: StudioDraft = {
      ...baseDraft,
      rows: [
        baseDraft.rows[0]!,
        { ...baseDraft.rows[1]!, quantity: 3 },
      ],
    };
    await expect(
      service.compileAndSyncStudioOrder(
        'ord-multi',
        { studioDraft: mutatedDraft as any, idempotencyKey: 'idem-1', expectedRevision: 1 },
        { userId: 'u-mgr', role: 'MANAGER' },
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Stale expectedRevision -> 409 Conflict REVISION_CONFLICT
    await expect(
      service.compileAndSyncStudioOrder(
        'ord-multi',
        { studioDraft: mutatedDraft as any, idempotencyKey: 'idem-stale', expectedRevision: 0 },
        { userId: 'u-mgr', role: 'MANAGER' },
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // 3. Reorder rows -> keeps existing barcodes & IDs intact!
    const reorderedDraft: StudioDraft = {
      ...baseDraft,
      rows: [
        { ...baseDraft.rows[1]!, rowOrder: 0 },
        { ...baseDraft.rows[0]!, rowOrder: 1 },
      ],
    };
    const rev2: any = await service.compileAndSyncStudioOrder(
      'ord-multi',
      { studioDraft: reorderedDraft as any, idempotencyKey: 'idem-reorder', expectedRevision: 1 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    expect(rev2.revisionNumber).toBe(2);
    expect(rev2.createdItemsCount).toBe(0);
    expect(rev2.items.map((i: any) => i.barcode).sort()).toEqual(r1Barcodes.sort());

    // 4. Duplicate row -> fresh independent studioRowId & barcodes, while untouched rows keep theirs
    const dupDraft = duplicateStudioRow(reorderedDraft, 'Row-001', 'Row-001-copy');
    const rev3: any = await service.compileAndSyncStudioOrder(
      'ord-multi',
      { studioDraft: dupDraft as any, idempotencyKey: 'idem-dup', expectedRevision: 2 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    expect(rev3.revisionNumber).toBe(3);
    expect(rev3.createdItemsCount).toBe(1);
    expect(rev3.items).toHaveLength(3);

    // 5. Delete row -> cleanly removes Row-001-copy
    const delRes: any = await service.deleteStudioRow('ord-multi', 'Row-001-copy', {
      expectedRevision: 3,
      idempotencyKey: 'idem-del',
    });
    expect(delRes.deletedItemsCount).toBe(1);
    expect(delRes.revisionNumber).toBe(4);
    expect(prisma._db.items.size).toBe(2);

    // 6. WARNING gate + RBAC + authorizeProductionRelease gate
    const warnDraft: StudioDraft = {
      ...baseDraft,
      workshopStandards: initialWorkshopStandards(), // DEFAULT calibration -> WARNING
    };
    await expect(
      service.compileAndSyncStudioOrder('ord-multi', {
        studioDraft: warnDraft as any,
        expectedRevision: 4,
        allowExperimentalMaterials: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.compileAndSyncStudioOrder(
        'ord-multi',
        {
          studioDraft: warnDraft as any,
          expectedRevision: 4,
          acknowledgeDfmWarnings: true,
          allowExperimentalMaterials: true,
        },
        { userId: 'u-staff', role: 'STAFF' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const rev5: any = await service.compileAndSyncStudioOrder(
      'ord-multi',
      {
        studioDraft: warnDraft as any,
        expectedRevision: 4,
        acknowledgeDfmWarnings: true,
        warningAcknowledgmentNote: 'Approved for workshop run',
        allowExperimentalMaterials: true,
      },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    expect(rev5.revisionNumber).toBe(5);
    const revHistory = await service.listOrderRevisions('ord-multi');
    expect(revHistory.revisions).toHaveLength(5);
    expect(revHistory.revisions[4].warningAcknowledged).toBe(true);
    expect(revHistory.revisions[4].warningAcknowledgedBy).toBe('u-mgr');

    // authorizeProductionRelease requires explicit acknowledgeDfmWarnings when DFM is WARNING
    await expect(
      service.authorizeProductionRelease('ord-multi', { authorizedBy: 'mgr' }, { userId: 'u-mgr', role: 'MANAGER' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const released = await service.authorizeProductionRelease(
      'ord-multi',
      { authorizedBy: 'mgr', acknowledgeDfmWarnings: true },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    expect(released.status).toBe('IN_PROGRESS');

    // 7. ROW_IN_PRODUCTION 409 Conflict guard when item has progressed
    const row1Item = Array.from(prisma._db.items.values()).find((i: any) => i.studioRowId === 'Row-001') as any;
    row1Item.status = 'CUT';
    row1Item.completedStations = ['SAW'];
    await expect(
      service.deleteStudioRow('ord-multi', 'Row-001', { expectedRevision: 5 }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('S3, D8: updateOffcutMeasurement appends new ProductionOrderRevision instead of mutating previous revision snapshot', async () => {
    seedOrder('ord-off', '59S220');
    const standards = makeCalibratedStandards();

    prisma._db.offcuts.set('off-1', {
      id: 'off-1',
      barcode: 'OFC-1',
      materialType: 'MDF',
      thicknessMm: 16,
      nominalThicknessMm: 16,
      measuredThicknessMm: null,
      measurementStatus: 'NOMINAL_ONLY',
      status: 'AVAILABLE',
      consumedInOrderId: 'ord-off',
      reservedForOrderId: 'ord-off',
    });

    const draft: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'raw_mdf_16',
        substructureMaterialId: 'sub_mdf_16',
      },
      rows: [
        {
          studioRowId: 'Row-Col',
          quantity: 1,
          kind: 'COLUMN',
          spec: {
            columnSpec: {
              kind: 'REGULAR',
              sideCount: 6,
              diameterMm: 500,
              diameterType: 'INSCRIBED',
              heightMm: 1000,
              thicknessMm: 16,
            },
            slotCouplings: [
              {
                jointId: 'joint-off-1',
                allocatedMaterialId: 'sub_mdf_16',
                allocatedOffcutId: 'off-1',
                slotClearanceMm: 0.5,
                thickness: {
                  measurementStatus: 'CALIPER_VERIFIED',
                  nominalThicknessMm: 16,
                  measuredThicknessMm: 16,
                },
              },
            ],
          },
        },
      ],
    };

    const rev1: any = await service.compileAndSyncStudioOrder(
      'ord-off',
      { studioDraft: draft as any, expectedRevision: 0, acknowledgeDfmWarnings: true },
      { userId: 'u-admin', role: 'ADMIN' },
    );
    expect(rev1.revisionNumber).toBe(1);
    const rev1RowBefore = Array.from(prisma._db.revisions.values()).find((r: any) => r.revisionNumber === 1) as any;
    const rev1SnapCopy = JSON.stringify(rev1RowBefore.engineSnapshot);

    const measRes = await service.updateOffcutMeasurement(
      'off-1',
      { measurementStatus: 'CALIPER_VERIFIED', measuredThicknessMm: 16.9 },
      { userId: 'u-tech', username: 'tech1' },
    );
    expect(measRes.revalidation.invalidatedJointIds).toContain('joint-off-1');

    const hist = await service.listOrderRevisions('ord-off');
    expect(hist.revisions).toHaveLength(2);
    expect(hist.currentRevisionNumber).toBe(2);
    expect(hist.revisions[1].reason).toBe('OFFCUT_REVALIDATION');
    expect(hist.revisions[1].previousRevisionId).toBe(hist.revisions[0].id);
    // Revision 1 snapshot was NEVER mutated!
    expect(JSON.stringify(hist.revisions[0].engineSnapshot)).toBe(rev1SnapCopy);
    // Revision 2 snapshot reflects REVALIDATION_REQUIRED
    expect(hist.revisions[1].engineSnapshot.manufacturingSnapshot.slotCouplings[0].state).toBe(
      'REVALIDATION_REQUIRED',
    );
  });

  it('S1: authorizeProductionRelease unconditionally rejects DFM BLOCKED orders', async () => {
    seedOrder('ord-blk-rel', '59S230', {
      customRoute: ['SAW', 'QC_PACK'],
      engineSnapshot: {
        schemaVersion: 3,
        engineVersion: '0.1.0',
        orderId: 'ord-blk-rel',
        revision: 1,
        workshopStandardsSnapshot: makeCalibratedStandards(),
        approvedPartsSnapshot: [
          {
            kind: 'COMPONENT',
            partId: 'ord-blk-rel/R1/panel',
            pieces: [{ pieceInstanceId: 'ord-blk-rel/R1/panel#1' }],
            finishedDims: { widthMm: 500, heightMm: 700 },
            cutDims: { widthMm: 500, heightMm: 700 },
            sheetNestable: true,
            materialCostExempt: false,
            materialId: 'raw_mdf_16',
            role: 'VISIBLE_FACADE',
            thickness: { measurementStatus: 'NOMINAL_ONLY', nominalThicknessMm: 16, measuredThicknessMm: null },
          },
        ],
        manufacturingSnapshot: {
          resolvedFaceCanvases: [],
          columnGeometries: [],
          curveDevelopments: [],
          seamPlacements: [],
          slotCouplings: [],
          dfm: {
            status: 'BLOCKED',
            issues: [
              {
                code: 'EXCEEDS_SHEET_LIMIT',
                severity: 'BLOCKED',
                message: 'Piece exceeds sheet',
                anchor: { field: 'cutDims' },
              },
            ],
          },
        },
      },
    });

    await expect(
      service.authorizeProductionRelease(
        'ord-blk-rel',
        { authorizedBy: 'mgr', acknowledgeDfmWarnings: true },
        { userId: 'u-mgr', role: 'MANAGER' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('D4, D7, D8, S3, S5: editing one row preserves untouched row barcodes; approveOrderCnc appends CNC_APPROVAL revision; tangent+trim triggers seam partitioning', async () => {
    seedOrder('ord-edit-cnc', '59S240');
    const standards = makeCalibratedStandards();

    const draft: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'raw_mdf_16',
        materialType: 'ام‌دی‌اف خام ۱۶ میل',
        substructureMaterialId: 'sub_mdf_16',
        substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
        thicknessMm: 16,
      },
      rows: [
        {
          studioRowId: 'Row-Keep',
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'DOOR', widthMm: 450, heightMm: 750 },
        },
        {
          studioRowId: 'Row-Edit',
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'DRAWER', widthMm: 500, heightMm: 200 },
        },
      ],
    };

    const r1: any = await service.compileAndSyncStudioOrder(
      'ord-edit-cnc',
      { studioDraft: draft as any, expectedRevision: 0 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    const keepItemBefore = r1.items.find((i: any) => i.studioRowId === 'Row-Keep');
    const editItemBefore = r1.items.find((i: any) => i.studioRowId === 'Row-Edit');

    // Edit ONLY Row-Edit -> Row-Keep keeps exact id & barcode, Row-Edit gets new item
    const editedDraft: StudioDraft = {
      ...draft,
      rows: [
        draft.rows[0]!,
        {
          ...draft.rows[1]!,
          spec: { productCategory: 'DRAWER', widthMm: 550, heightMm: 220 },
        },
      ],
    };
    const r2: any = await service.compileAndSyncStudioOrder(
      'ord-edit-cnc',
      { studioDraft: editedDraft as any, expectedRevision: 1 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    expect(r2.revisionNumber).toBe(2);
    const keepItemAfter = r2.items.find((i: any) => i.studioRowId === 'Row-Keep');
    const editItemAfter = r2.items.find((i: any) => i.studioRowId === 'Row-Edit');
    expect(keepItemAfter.id).toBe(keepItemBefore.id);
    expect(keepItemAfter.barcode).toBe(keepItemBefore.barcode);
    expect(editItemAfter.id).not.toBe(editItemBefore.id);
    expect(editItemAfter.widthMm).toBe(570); // 550 + 2 * pressOversizePerSideMm (10)

    // approveOrderCnc appends a new CNC_APPROVAL revision without mutating Rev 2
    const rev2BeforeCnc = JSON.stringify(
      (await service.listOrderRevisions('ord-edit-cnc')).revisions[1].engineSnapshot,
    );
    prisma._db.machines = new Map([['mch-1', { id: 'mch-1', status: 'ACTIVE' }]]);
    (prisma as any).machine = {
      findUnique: jest.fn(async ({ where }: any) => prisma._db.machines.get(where.id) ?? null),
      findMany: jest.fn(async () => Array.from(prisma._db.machines.values())),
    };
    const cncItem = await prisma.cuttingListItem.create({
      data: {
        productionOrderId: 'ord-edit-cnc',
        partName: 'پنل CNC',
        materialType: 'MDF',
        lengthMm: 700,
        widthMm: 400,
        thicknessMm: 16,
        quantity: 1,
        barcode: '59S240-R99',
        pieceBarcodes: ['59S240-099'],
        designSnapshot: {
          templateCode: 'KD-P',
          templateVersion: '1.0.0',
          partKey: 'p-cnc',
          geometry: { widthMm: 400, heightMm: 700 },
          cncOps: [{ id: 'op-1', label: 'شیار', type: 'GROOVE', depthMm: null, depthSource: 'UNSET' }],
        },
      },
    });
    await service.approveOrderCnc(
      'ord-edit-cnc',
      {
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [{ opId: 'op-1', depthMm: 4, toolFamily: 'V-Bit', machineProfileId: 'mch-1' }],
          },
        ],
      },
      { userId: 'u-mgr', fullName: 'مدیر فنی', role: 'MANAGER' },
    );
    const revAfterCnc = await service.listOrderRevisions('ord-edit-cnc');
    expect(revAfterCnc.revisions).toHaveLength(3);
    expect(revAfterCnc.revisions[2].reason).toBe('CNC_APPROVAL');
    expect(revAfterCnc.revisions[2].previousRevisionId).toBe(revAfterCnc.revisions[1].id);
    expect(JSON.stringify(revAfterCnc.revisions[1].engineSnapshot)).toBe(rev2BeforeCnc);

    // Golden tangent + trim seam trigger: 2350mm arc + 50mm lead + 50mm trail + 20mm trim = 2470mm > 2400mm
    seedOrder('ord-tan-trim', '59S241');
    const radiusFor2350 = 2350 / Math.PI - 5.5;
    const tanRes = await service.expandPhase1Spec('ord-tan-trim', {
      studioRowId: 'Row-Tan',
      materialId: 'fiber_5mm',
      layerMaterialIds: { '0': 'fiber_5mm', '1': 'fiber_3mm' },
      trimAllowanceStartMm: 10,
      trimAllowanceEndMm: 10,
      seamJointAllowancePerSideMm: 5,
      workshopStandards: standards as any,
      curveArchSpec: {
        kind: 'CONCAVE_ARCH',
        heightMm: 800,
        studSpacingMm: 200,
        seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
        arc: {
          finishedRadiusMm: radiusFor2350,
          curveStartMm: 50,
          curveEndMm: 550,
          totalPanelLengthMm: 600,
          sweepDeg: 180,
          skin: { method: '5+3' },
        },
      },
    });
    const l0Pieces = tanRes.createdItems.filter((i: any) =>
      String(i.partIdKey).includes('layer-0-piece'),
    );
    expect(l0Pieces.length).toBeGreaterThanOrEqual(2);
    for (const p of l0Pieces) {
      expect(p.widthMm).toBeLessThanOrEqual(2400);
    }
  });

  it('Regression: deleteStudioRow removes deleted row ResolvedFaceCanvas while preserving other rows canvases; expandPhase1Spec row-replace clears stale UNVERIFIED_WORKSHOP_STANDARDS and replaced row issues', async () => {
    seedOrder('ord-fc-del', '59S250');
    const standards = makeCalibratedStandards();

    // 1. Two FLAT_PANEL rows each with a distinct FaceCanvas
    const draft: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'raw_mdf_16',
        materialType: 'ام‌دی‌اف خام ۱۶ میل',
        substructureMaterialId: 'sub_mdf_16',
        substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
        thicknessMm: 16,
      },
      rows: [
        {
          studioRowId: 'Row-Door-A',
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: {
            productCategory: 'DOOR',
            widthMm: 500,
            heightMm: 700,
            canvas: {
              faceId: 'door-face-unique',
              margins: { top: 60, bottom: 60, left: 60, right: 60 },
              offsetX: 0,
              offsetY: 0,
              mirror: 'NONE',
              symmetric: false,
              split: 'VERTICAL',
              dividerMm: 0,
              zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER' }],
            },
          },
        },
        {
          studioRowId: 'Row-Door-B',
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: {
            productCategory: 'DOOR',
            widthMm: 450,
            heightMm: 700,
            canvas: {
              faceId: 'door-face-keep',
              margins: { top: 60, bottom: 60, left: 60, right: 60 },
              offsetX: 0,
              offsetY: 0,
              mirror: 'NONE',
              symmetric: false,
              split: 'VERTICAL',
              dividerMm: 0,
              zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
            },
          },
        },
      ],
    };

    const compiled: any = await service.compileAndSyncStudioOrder(
      'ord-fc-del',
      { studioDraft: draft as any, expectedRevision: 0 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    expect(
      compiled.engineSnapshot.manufacturingSnapshot.resolvedFaceCanvases.map((f: any) => f.faceId),
    ).toEqual(['door-face-unique', 'door-face-keep']);

    // Delete Row-Door-A -> door-face-unique must be removed while door-face-keep remains
    await service.deleteStudioRow('ord-fc-del', 'Row-Door-A', { expectedRevision: 1 });
    const afterDelSnap: any = await service.getOrderEngineSnapshot('ord-fc-del');
    expect(afterDelSnap.kind).toBe('APPROVED');
    expect(
      afterDelSnap.snapshot.manufacturingSnapshot.resolvedFaceCanvases.map((f: any) => f.faceId),
    ).toEqual(['door-face-keep']);

    // Re-expand Row-Door-B via expandPhase1Spec -> door-face-keep is cleanly replaced (removed from Row-Door-B)
    const replacedViaExpand = await service.expandPhase1Spec('ord-fc-del', {
      studioRowId: 'Row-Door-B',
      workshopStandards: standards as any,
      columnSpec: {
        kind: 'REGULAR',
        sideCount: 6,
        diameterMm: 500,
        diameterType: 'INSCRIBED',
        heightMm: 1000,
        thicknessMm: 16,
      },
    });
    expect(replacedViaExpand.engineSnapshot.manufacturingSnapshot.resolvedFaceCanvases).toEqual([]);

    // 2. Re-expanding a studioRowId with calibrated workshopStandards clears stale UNVERIFIED_WORKSHOP_STANDARDS
    seedOrder('ord-dfm-clear', '59S251');
    const uncalibratedStd = initialWorkshopStandards(); // DEFAULT -> UNVERIFIED_WORKSHOP_STANDARDS (WARNING)
    const firstWarn = await service.expandPhase1Spec('ord-dfm-clear', {
      studioRowId: 'Row-Warn',
      workshopStandards: {
        ...uncalibratedStd,
        sheetLimits: standards.sheetLimits,
      } as any,
      columnSpec: {
        kind: 'REGULAR',
        sideCount: 6,
        diameterMm: 500,
        diameterType: 'INSCRIBED',
        heightMm: 1000,
        thicknessMm: 16,
      },
    });
    expect(firstWarn.engineSnapshot.manufacturingSnapshot.dfm.status).toBe('WARNING');
    expect(
      firstWarn.engineSnapshot.manufacturingSnapshot.dfm.issues.some(
        (iss: any) => iss.code === 'UNVERIFIED_WORKSHOP_STANDARDS',
      ),
    ).toBe(true);

    // Re-expand same studioRowId with calibrated standards -> dfm.status MUST become 'OK' with zero stale warnings!
    const reExpandedOk = await service.expandPhase1Spec('ord-dfm-clear', {
      studioRowId: 'Row-Warn',
      workshopStandards: standards as any,
      columnSpec: {
        kind: 'REGULAR',
        sideCount: 6,
        diameterMm: 500,
        diameterType: 'INSCRIBED',
        heightMm: 1000,
        thicknessMm: 16,
      },
    });
    expect(reExpandedOk.engineSnapshot.manufacturingSnapshot.dfm.status).toBe('OK');
    expect(reExpandedOk.engineSnapshot.manufacturingSnapshot.dfm.issues).toEqual([]);
  });
});
