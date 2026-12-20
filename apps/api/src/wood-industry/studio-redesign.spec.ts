import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  CALIBRATION_KEYS,
  computeRowEngineeringHash,
  initialWorkshopStandards,
  readOrderSnapshot,
  schemaVersion as ENGINE_SCHEMA_VERSION,
  type StudioDraft,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { ExpandPhase1SpecDto } from './dto/wood-industry.dto';
import { WoodIndustryService } from './wood-industry.service';

function makeCalibratedStandards(
  overrides: Partial<WorkshopStandards> = {},
): WorkshopStandards {
  const base = initialWorkshopStandards();
  const calibratedMeta = { status: 'WORKSHOP_VERIFIED' as const };
  const calibrationStandards: Record<string, { status: 'WORKSHOP_VERIFIED' | 'MATERIAL_VERIFIED' }> = {};
  for (const k of CALIBRATION_KEYS) {
    calibrationStandards[k] =
      k === 'materialLimits'
        ? { status: 'MATERIAL_VERIFIED' }
        : calibratedMeta;
  }

  return {
    ...base,
    sheetLimits: {
      sheet_std_16mm: {
        widthMm: 2800,
        heightMm: 2070,
        thicknessMm: 16,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['raw_mdf_16', 'sub_mdf_16', 'oak_veneer_16'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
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
      raw_mdf_16: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0.5,
        veneerMm: 0.6,
        bendable: true,
        verificationStatus: 'MATERIAL_VERIFIED',
        methodLimits: {
          '5+3': { minRadiusMm: 80, bendable: true, costRank: 1 },
          '3+3+3': { minRadiusMm: 60, bendable: true, costRank: 2 },
          'Kerf 16+3': { minRadiusMm: 50, bendable: true, costRank: 3 },
          SOLID_LAMINATED: { minRadiusMm: 15, bendable: false, costRank: 4 },
          SOLID_MACHINED: { minRadiusMm: 10, bendable: false, costRank: 5 },
          SEGMENTED_FACETED: { minRadiusMm: 15, bendable: false, costRank: 6 },
        },
      },
      oak_veneer_16: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.5,
        veneerMm: 0.6,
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
      fiber_5mm: {
        minRadiusMm: 100,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      fiber_3mm: {
        minRadiusMm: 80,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      ...overrides.materialLimits,
    },
    calibration: {
      standards: calibrationStandards,
    },
    ...overrides,
  };
}

function createRedesignPrisma() {
  let orders = new Map<string, any>();
  let items = new Map<string, any>();
  let bindings = new Map<string, any>();
  let revisions = new Map<string, any>();
  let templates = new Map<string, any>();
  let bomItems = new Map<string, any>();
  let products = new Map<string, any>();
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
        const orderItems = Array.from(items.values()).filter(
          (i) => i.productionOrderId === o.id,
        );
        return {
          ...clone(o),
          cuttingListItems: orderItems.map((i) =>
            include?.cuttingListItems?.select
              ? projectSelect(i, include.cuttingListItems.select)
              : clone(i),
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
        const id = data.id || `rev-${seq++}`;
        const row = { id, changedAt: new Date(), ...clone(data) };
        revisions.set(id, row);
        return clone(row);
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
        if (!cur) throw new Error('Item not found');
        const next = { ...cur, ...clone(data), updatedAt: new Date() };
        items.set(where.id, next);
        return clone(next);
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
    studioTemplate: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (where?.id) return templates.get(where.id) ?? null;
        if (where?.code) {
          for (const t of templates.values()) {
            if (t.code === where.code) return t;
          }
        }
        return null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const id = `tpl-${seq++}`;
        const row = { id, ...clone(data), createdAt: new Date(), updatedAt: new Date() };
        templates.set(id, row);
        return clone(row);
      }),
      findMany: jest.fn(async () => Array.from(templates.values())),
    },
    product: {
      findMany: jest.fn(async () => Array.from(products.values()).map((p) => clone(p))),
      findFirst: jest.fn(async () => Array.from(products.values())[0] ?? null),
    },
    bomItem: {
      findMany: jest.fn(async ({ where }: any = {}) =>
        Array.from(bomItems.values())
          .filter((b) => !where?.bomId || b.bomId === where.bomId)
          .map((b) => ({
            ...clone(b),
            material: products.get(b.materialId) ?? null,
          })),
      ),
      create: jest.fn(async ({ data }: any) => {
        const id = `bom-item-${seq++}`;
        const row = { id, scrapPercentage: 0, ...clone(data) };
        bomItems.set(id, row);
        return clone(row);
      }),
    },
    billOfMaterials: {
      findUnique: jest.fn(async ({ where }: any) => {
        const matchingItems = Array.from(bomItems.values()).filter(
          (b) => b.bomId === where.id,
        );
        const itemsList =
          matchingItems.length > 0
            ? matchingItems.map((b) => ({
                ...clone(b),
                material: products.get(b.materialId) ?? {
                  id: b.materialId,
                  name: b.materialId,
                  unit: b.unit,
                },
              }))
            : [
                {
                  materialId: 'mat-mdf-16',
                  quantity: 1,
                  unit: 'ورق',
                  scrapPercentage: 0,
                  material: { name: 'MDF', unit: 'ورق' },
                },
              ];
        return {
          id: where.id,
          quantity: 1,
          items: itemsList,
        };
      }),
    },
    inventory: {
      findMany: jest.fn(async () => []),
      groupBy: jest.fn(async () => [{ productId: 'mat-mdf-16', _sum: { quantity: 100 } }]),
    },
    warehouse: {
      findMany: jest.fn(async () => [{ id: 'wh-1', name: 'انبار اصلی' }]),
    },
    workstation: {
      findFirst: jest.fn(async () => null),
      findMany: jest.fn(async () => [
        { code: 'SAW', name: 'برش', isActive: true, sortOrder: 0 },
        { code: 'VENEER_PRESS', name: 'پرس روکش', isActive: true, sortOrder: 1 },
        { code: 'EDGE', name: 'نوار', isActive: true, sortOrder: 2 },
        { code: 'CNC', name: 'CNC', isActive: true, sortOrder: 3 },
        { code: 'MITER', name: 'فارسی', isActive: true, sortOrder: 4 },
        { code: 'ASSM', name: 'مونتاژ', isActive: true, sortOrder: 5 },
        { code: 'TRIM', name: 'تریم', isActive: true, sortOrder: 6 },
        { code: 'QC_PACK', name: 'بسته بندی', isActive: true, sortOrder: 7 },
      ]),
    },
    productionStageUpdate: {
      create: jest.fn(async ({ data }: any) => ({ id: `su-${seq++}`, ...clone(data) })),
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
  return {
    ...txRoot,
    $transaction: jest.fn(async (fn: (tx: any) => Promise<any>) => fn(buildTx())),
    _db: { orders, items, bindings, revisions, templates, bomItems, products },
  };
}

function make6StaveChainSpec(overrides: {
  stave1WidthMm?: number;
  stave2AngleDeg?: number;
  stave1RightMiter?: 'NONE' | 'MITER_45';
  stave3Finish?: string;
  stave3MiterTiming?: 'BEFORE_COATING' | 'AFTER_COATING';
  stave3AssemblyGroupId?: string | null;
  stave3IntegrityMode?: 'SEPARATE' | 'CONNECTED_TO_END' | 'MONOLITHIC_BLANK';
  stave3Margins?: { top: number; bottom: number; left: number; right: number };
  stave2FlutedCount?: number;
  linerOffsetMm?: number;
  includeSteelAndAccessories?: boolean;
} = {}) {
  const m = overrides.stave3Margins ?? { top: 60, bottom: 100, left: 100, right: 140 };
  const s3Group =
    overrides.stave3AssemblyGroupId !== undefined
      ? overrides.stave3AssemblyGroupId
      : 'group-A';
  const s3Integrity = overrides.stave3IntegrityMode ?? 'CONNECTED_TO_END';
  const s3Timing = overrides.stave3MiterTiming ?? 'AFTER_COATING';
  const s3Finish = overrides.stave3Finish ?? 'VENEER';

  return {
    kind: 'STAVE_CHAIN' as const,
    dimensionBasis: 'FINISHED_FACE' as const,
    widthDistribution: 'MANUAL_WITH_LOCKS' as const,
    form: 'STEPPED_N' as const,
    heightMm: 2400,
    thicknessMm: 16,
    closedLoop: false,
    generateBulkheads: false,
    staves: [
      {
        id: 'stave-1',
        label: 'لت ۱',
        quantity: 1 as const,
        widthMm: overrides.stave1WidthMm ?? 100,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE' as const,
        miterEdges: {
          left: { kind: 'NONE' as const, angleDeg: 0 },
          right: {
            kind: overrides.stave1RightMiter ?? ('MITER_45' as const),
            angleDeg: overrides.stave1RightMiter === 'NONE' ? 0 : 45,
          },
        },
        assemblyGroupId: 'group-A',
        integrityMode: 'CONNECTED_TO_END' as const,
        miterTiming: s3Timing,
        finish: s3Finish,
      },
      {
        id: 'stave-2',
        label: 'لت ۲',
        quantity: 1 as const,
        widthMm: 150,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE' as const,
        jointToPrev: {
          kind: 'MITER' as const,
          angleDeg: overrides.stave2AngleDeg ?? -90,
          deductFrom: 'NEITHER' as const,
        },
        miterEdges: {
          left: { kind: 'MITER_45' as const, angleDeg: 45 },
          right: { kind: 'MITER_45' as const, angleDeg: 45 },
        },
        assemblyGroupId: 'group-A',
        integrityMode: 'CONNECTED_TO_END' as const,
        miterTiming: s3Timing,
        finish: s3Finish,
        surface: {
          machiningOperations: [
            {
              id: 'flute-s2',
              kind: 'FLUTED' as const,
              orientation: 'VERTICAL' as const,
              lineCount: overrides.stave2FlutedCount ?? 6,
              grooveWidthMm: 8,
              depthMm: 5,
              withFrame: false,
              margins: { top: 250, bottom: 30, left: 10, right: 10 },
            },
          ],
          surfaceElements: [
            {
              id: 'liner-s2',
              kind: 'LIGHT_LINER' as const,
              variant: 'recessed' as const,
              orientation: 'VERTICAL' as const,
              refEdge: 'LEFT' as const,
              offsetMm: overrides.linerOffsetMm ?? 20,
              widthMm: 18,
              depthMm: 6,
              spanMode: 'FULL_LENGTH' as const,
              startMarginMm: 0,
              endMarginMm: 0,
            },
            ...(overrides.includeSteelAndAccessories
              ? [
                  {
                    id: 'steel-s2',
                    kind: 'STEEL_STRIP' as const,
                    variant: 'gold' as const,
                    orientation: 'VERTICAL' as const,
                    refEdge: 'RIGHT' as const,
                    offsetMm: 20,
                    widthMm: 10,
                    depthMm: 2,
                    spanMode: 'FULL_LENGTH' as const,
                    startMarginMm: 0,
                    endMarginMm: 0,
                  },
                ]
              : []),
          ],
          ...(overrides.includeSteelAndAccessories
            ? {
                independentAccessories: [
                  {
                    id: 'cap-s2',
                    kind: 'CAPITAL' as const,
                    mode: 'HARDWARE_ACCESSORY' as const,
                    label: 'سرستون کلاسیک',
                    quantity: 1,
                    sku: 'ACC-CAP-01',
                  },
                  {
                    id: 'rack-s2',
                    kind: 'STEMWARE_RACK' as const,
                    mode: 'HARDWARE_ACCESSORY' as const,
                    label: 'جاگیلاسی استیل',
                    quantity: 1,
                    sku: 'ACC-RACK-01',
                  },
                  {
                    id: 'shelf-s2',
                    kind: 'SHELF' as const,
                    mode: 'INDEPENDENT_PART' as const,
                    label: 'شلف مستقل',
                    widthMm: 400,
                    depthMm: 250,
                    thicknessMm: 16,
                    quantity: 1,
                  },
                ],
              }
            : {}),
        },
      },
      {
        id: 'stave-3',
        label: 'لت ۳',
        quantity: 1 as const,
        widthMm: 400,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE' as const,
        jointToPrev: { kind: 'MITER' as const, angleDeg: 90, deductFrom: 'NEITHER' as const },
        miterEdges: {
          left: { kind: 'MITER_45' as const, angleDeg: 45 },
          right: { kind: 'MITER_45' as const, angleDeg: 45 },
        },
        assemblyGroupId: s3Group,
        integrityMode: s3Integrity,
        miterTiming: s3Timing,
        finish: s3Finish,
        surface: {
          machiningOperations: [
            {
              id: 'frame-s3',
              kind: 'DOOR_FRAME' as const,
              margins: m,
              depthMm: 6,
              profile: 'SHAKER' as const,
            },
          ],
        },
      },
    ],
  };
}

describe('Phase 7 Studio Redesign API Integration (M6-API)', () => {
  let prisma: ReturnType<typeof createRedesignPrisma>;
  let service: WoodIndustryService;

  beforeEach(() => {
    prisma = createRedesignPrisma();
    service = new WoodIndustryService(prisma as any, {} as any, {} as any, {} as any);
  });

  function seedOrder(id = 'ord-m6', code = '59S701') {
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
    });
  }

  it('enforces clean v3 snapshot & dynamic engineSchemaVersion: 3 across compile, delete, and readOrderSnapshot', async () => {
    seedOrder('ord-v3', '59S702');
    const standards = makeCalibratedStandards();

    const draft: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'oak_veneer_16',
        materialType: 'ام‌دی‌اف روکش بلوط ۱۶ میل',
        substructureMaterialId: 'sub_mdf_16',
        substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
        thicknessMm: 16,
      },
      rows: [
        {
          studioRowId: 'Row-Col',
          rowOrder: 0,
          quantity: 1,
          kind: 'COLUMN',
          spec: {
            finish: 'VENEER',
            miterTiming: 'AFTER_COATING',
            columnSpec: make6StaveChainSpec(),
          },
        },
        {
          studioRowId: 'Row-Door',
          rowOrder: 1,
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'DOOR', widthMm: 500, heightMm: 700 },
        },
      ],
    };

    const compiled: any = await service.compileAndSyncStudioOrder(
      'ord-v3',
      { studioDraft: draft as any, expectedRevision: 0 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );

    expect(ENGINE_SCHEMA_VERSION).toBe(3);
    expect(compiled.engineSchemaVersion).toBe(3);
    expect(compiled.engineSnapshot.schemaVersion).toBe(3);

    const savedOrder = prisma._db.orders.get('ord-v3');
    expect(savedOrder.engineSchemaVersion).toBe(3);

    const rev1 = Array.from(prisma._db.revisions.values())[0];
    expect(rev1.engineSchemaVersion).toBe(3);

    const readBack = await service.getOrderEngineSnapshot('ord-v3');
    expect(readBack.kind).toBe('APPROVED');
    if (readBack.kind === 'APPROVED') {
      expect(readBack.schemaVersion).toBe(3);
      expect(readBack.snapshot.schemaVersion).toBe(3);
    }

    // Legacy v2 snapshot must fail clean v3 readOrderSnapshot validation
    expect(() =>
      readOrderSnapshot({
        ...compiled.engineSnapshot,
        schemaVersion: 2,
      }),
    ).toThrow();

    // Deleting a row retains engineSchemaVersion: 3 and cleans row-scoped v3 snapshot arrays
    const delRes: any = await service.deleteStudioRow('ord-v3', 'Row-Door', {
      expectedRevision: 1,
    });
    expect(delRes.revisionNumber).toBe(2);
    expect(prisma._db.orders.get('ord-v3').engineSchemaVersion).toBe(3);
    const rev2 = Array.from(prisma._db.revisions.values()).find(
      (r: any) => r.revisionNumber === 2,
    );
    expect(rev2.engineSchemaVersion).toBe(3);
  });

  it('persists assemblyGroupId, miterTiming, blankId, surfaceSummary, cncOps, and VENEER_PRESS -> MITER -> ASSM route in CuttingListItem.designSnapshot and releases cleanly', async () => {
    seedOrder('ord-route', '59S703');
    const standards = makeCalibratedStandards();

    // 1. AFTER_COATING with MONOLITHIC_BLANK + CONNECTED_TO_END
    const draftAfter: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'oak_veneer_16',
        materialType: 'ام‌دی‌اف روکش بلوط ۱۶ میل',
        substructureMaterialId: 'sub_mdf_16',
        substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
        thicknessMm: 16,
      },
      rows: [
        {
          studioRowId: 'Row-Mono',
          quantity: 1,
          kind: 'COLUMN',
          spec: {
            finish: 'VENEER',
            miterTiming: 'AFTER_COATING',
            columnSpec: {
              kind: 'STAVE_CHAIN',
              dimensionBasis: 'FINISHED_FACE',
              widthDistribution: 'MANUAL_WITH_LOCKS',
              heightMm: 2400,
              thicknessMm: 16,
              staves: [
                {
                  id: 'm1',
                  label: 'لت مونولیتیک ۱',
                  quantity: 1,
                  widthMm: 150,
                  heightMm: 2400,
                  thicknessMm: 16,
                  role: 'VISIBLE_FACADE',
                  miterEdges: {
                    left: { kind: 'NONE', angleDeg: 0 },
                    right: { kind: 'MITER_45', angleDeg: 45 },
                  },
                  assemblyGroupId: 'grp-mono',
                  integrityMode: 'MONOLITHIC_BLANK',
                  miterTiming: 'AFTER_COATING',
                  finish: 'VENEER',
                  surface: {
                    machiningOperations: [
                      {
                        id: 'flute-m1',
                        kind: 'FLUTED',
                        orientation: 'VERTICAL',
                        lineCount: 4,
                        grooveWidthMm: 8,
                        depthMm: 5,
                        withFrame: false,
                        margins: { top: 50, bottom: 50, left: 10, right: 10 },
                      },
                    ],
                  },
                },
                {
                  id: 'm2',
                  label: 'لت مونولیتیک ۲',
                  quantity: 1,
                  widthMm: 200,
                  heightMm: 2400,
                  thicknessMm: 16,
                  role: 'VISIBLE_FACADE',
                  jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
                  miterEdges: {
                    left: { kind: 'MITER_45', angleDeg: 45 },
                    right: { kind: 'NONE', angleDeg: 0 },
                  },
                  assemblyGroupId: 'grp-mono',
                  integrityMode: 'MONOLITHIC_BLANK',
                  miterTiming: 'AFTER_COATING',
                  finish: 'VENEER',
                },
              ],
            },
          },
        },
      ],
    };

    const res: any = await service.compileAndSyncStudioOrder(
      'ord-route',
      { studioDraft: draftAfter as any, expectedRevision: 0 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );

    const parentBlankItem = res.items.find(
      (it: any) => it.designSnapshot?.blankId && !it.materialCostExempt,
    );
    expect(parentBlankItem).toBeDefined();
    expect(parentBlankItem.designSnapshot.assemblyGroupId).toBe('grp-mono');
    expect(parentBlankItem.designSnapshot.miterTiming).toBe('AFTER_COATING');
    expect(parentBlankItem.designSnapshot.blankId).toBeDefined();
    expect(parentBlankItem.designSnapshot.route.stations).toBeDefined();

    const stave1Item = res.items.find((it: any) =>
      String(it.partIdKey).includes('stave-m1'),
    );
    expect(stave1Item).toBeDefined();
    expect(stave1Item.designSnapshot.assemblyGroupId).toBe('grp-mono');
    expect(stave1Item.designSnapshot.miterTiming).toBe('AFTER_COATING');
    expect(stave1Item.designSnapshot.parentBlankId).toBe(parentBlankItem.designSnapshot.blankId);
    expect(stave1Item.designSnapshot.surfaceSummary).toMatchObject({
      faceId: 'm1',
      machiningOpKinds: ['FLUTED'],
    });
    expect(stave1Item.designSnapshot.cncOps.length).toBeGreaterThan(0);

    const stationsAfter: string[] = stave1Item.pieceStatuses[0].customWorkflowSteps;
    expect(stationsAfter.indexOf('VENEER_PRESS')).toBeGreaterThanOrEqual(0);
    expect(stationsAfter.indexOf('MITER')).toBeGreaterThan(
      stationsAfter.indexOf('VENEER_PRESS'),
    );
    expect(stationsAfter.indexOf('ASSM')).toBeGreaterThan(
      stationsAfter.indexOf('MITER'),
    );
    expect(stave1Item.designSnapshot.route.resolvedSteps).toEqual(stationsAfter);

    // Studio items with cncOps must NOT trigger legacy library CNC_APPROVAL_REQUIRED_FOR_RELEASE
    const released = await service.authorizeProductionRelease(
      'ord-route',
      { authorizedBy: 'mgr' },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    expect(released.status).toBe('IN_PROGRESS');

    // 2. BEFORE_COATING preserves MITER -> VENEER_PRESS -> ASSM without re-sorting!
    seedOrder('ord-before', '59S704');
    const draftBefore: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'oak_veneer_16',
        thicknessMm: 16,
      },
      rows: [
        {
          studioRowId: 'Row-Before',
          quantity: 1,
          kind: 'COLUMN',
          spec: {
            finish: 'VENEER',
            miterTiming: 'BEFORE_COATING',
            columnSpec: make6StaveChainSpec({
              stave3Finish: 'VENEER',
              stave3MiterTiming: 'BEFORE_COATING',
            }),
          },
        },
      ],
    };

    const resBefore: any = await service.compileAndSyncStudioOrder(
      'ord-before',
      { studioDraft: draftBefore as any, expectedRevision: 0 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    const staveBefore = resBefore.items.find((it: any) =>
      String(it.partIdKey).includes('stave-stave-1'),
    );
    const stationsBefore: string[] = staveBefore.pieceStatuses[0].customWorkflowSteps;
    expect(stationsBefore.indexOf('MITER')).toBeGreaterThanOrEqual(0);
    expect(stationsBefore.indexOf('VENEER_PRESS')).toBeGreaterThan(
      stationsBefore.indexOf('MITER'),
    );
    expect(stationsBefore.indexOf('ASSM')).toBeGreaterThan(
      stationsBefore.indexOf('VENEER_PRESS'),
    );
  });

  it('invalidates studioRowEngineeringHash & recreates cutting items on stave/joint/miter/margin/groove/liner/group/fillet/method changes, while ignoring rowOrder & appliedTemplateSnapshot', async () => {
    seedOrder('ord-hash', '59S705');
    const standards = makeCalibratedStandards();

    const makeDraft = (
      colSpec: Record<string, unknown>,
      extraRow: Record<string, unknown> = {},
    ): StudioDraft => ({
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'raw_mdf_16',
        thicknessMm: 16,
      },
      rows: [
        {
          studioRowId: 'Row-Hash',
          rowOrder: 0,
          quantity: 1,
          kind: 'COLUMN',
          spec: {
            finish: 'VENEER',
            columnSpec: colSpec,
          },
          ...extraRow,
        } as any,
      ],
    });

    const baseRes: any = await service.compileAndSyncStudioOrder(
      'ord-hash',
      { studioDraft: makeDraft(make6StaveChainSpec()) as any, expectedRevision: 0 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    let rev = 1;
    let prevPieceBarcodes = baseRes.items.flatMap((i: any) => i.pieceBarcodes ?? []).sort();
    let prevHash = baseRes.items[0]?.designSnapshot?.studioRowEngineeringHash;

    // Non-engineering changes: rowOrder & appliedTemplateSnapshot MUST preserve barcodes (0 recreated items)
    const noopRes: any = await service.compileAndSyncStudioOrder(
      'ord-hash',
      {
        studioDraft: makeDraft(make6StaveChainSpec(), {
          rowOrder: 5,
          appliedTemplateSnapshot: {
            templateId: 'tpl-1',
            code: 'T1',
            nameFa: 'تست',
            level: 'WORKSHOP_SHARED',
            category: 'COLUMN_PRESET',
            schemaVersion: 2,
            appliedAtIso: '2026-12-14T00:00:00.000Z',
            payloadSnapshot: {},
          },
        }) as any,
        expectedRevision: rev,
      },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    rev = noopRes.revisionNumber;
    expect(noopRes.createdItemsCount).toBe(0);
    expect(noopRes.items.flatMap((i: any) => i.pieceBarcodes ?? []).sort()).toEqual(
      prevPieceBarcodes,
    );
    expect(noopRes.items[0]?.designSnapshot?.studioRowEngineeringHash).toBe(prevHash);

    // Every real engineering mutation must invalidate studioRowEngineeringHash & recreate items
    const mutations: Array<[string, Record<string, unknown>]> = [
      ['staveWidth', make6StaveChainSpec({ stave1WidthMm: 120 })],
      ['jointAngle', make6StaveChainSpec({ stave2AngleDeg: -85 })],
      ['miterEdge', make6StaveChainSpec({ stave1RightMiter: 'NONE' })],
      [
        'margins',
        make6StaveChainSpec({
          stave3Margins: { top: 80, bottom: 100, left: 100, right: 140 },
        }),
      ],
      ['groove', make6StaveChainSpec({ stave2FlutedCount: 8 })],
      ['liner', make6StaveChainSpec({ linerOffsetMm: 30 })],
      ['assemblyGroup', make6StaveChainSpec({ stave3AssemblyGroupId: 'group-B' })],
      ['miterTiming', make6StaveChainSpec({ stave3MiterTiming: 'BEFORE_COATING' })],
    ];

    for (const [_name, mutatedSpec] of mutations) {
      const mutRes: any = await service.compileAndSyncStudioOrder(
        'ord-hash',
        {
          studioDraft: makeDraft(mutatedSpec) as any,
          expectedRevision: rev,
        },
        { userId: 'u-mgr', role: 'MANAGER' },
      );
      rev = mutRes.revisionNumber;
      expect(mutRes.createdItemsCount).toBeGreaterThan(0);
      const nextPieceBarcodes = mutRes.items.flatMap((i: any) => i.pieceBarcodes ?? []).sort();
      const nextHash = mutRes.items[0]?.designSnapshot?.studioRowEngineeringHash;
      expect(nextPieceBarcodes).not.toEqual(prevPieceBarcodes);
      expect(nextHash).not.toBe(prevHash);
      prevPieceBarcodes = nextPieceBarcodes;
      prevHash = nextHash;
    }

    // RECT_FILLETED corner radius & constructionMethod hash invalidation + CURVE_ARCH constructionMethod invalidation
    const makeFilletRow = (
      radiusMm: number,
      constructionMethod: 'SOLID_MACHINED' | 'SOLID_LAMINATED',
    ) => ({
      studioRowId: 'Row-Fillet',
      quantity: 1,
      kind: 'COLUMN' as const,
      spec: {
        columnSpec: {
          kind: 'RECT_FILLETED',
          widthMm: 800,
          depthMm: 400,
          heightMm: 2400,
          thicknessMm: 16,
          openBack: true,
          corners: {
            tl: { kind: 'FILLET', radiusMm, dxMm: 0, dyMm: 0 },
            tr: { kind: 'FILLET', radiusMm, dxMm: 0, dyMm: 0 },
            bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
            br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
          },
          constructionMethod,
          shellMode: 'CONTINUOUS_SHELL',
        },
      },
    });
    const hashFillet20 = computeRowEngineeringHash(makeFilletRow(20, 'SOLID_MACHINED'));
    const hashFillet30 = computeRowEngineeringHash(makeFilletRow(30, 'SOLID_MACHINED'));
    const hashFilletLam = computeRowEngineeringHash(makeFilletRow(30, 'SOLID_LAMINATED'));
    expect(hashFillet30).not.toBe(hashFillet20);
    expect(hashFilletLam).not.toBe(hashFillet30);

    // compileAndSyncStudioOrder invalidates cutting items on chamfer/fillet & construction method changes
    seedOrder('ord-method-hash', '59S706');
    const makeChamferAndCurveDraft = (
      chamferMm: number,
      curveMethod: '5+3' | '3+3+3',
    ): StudioDraft => ({
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'raw_mdf_16',
        thicknessMm: 16,
      },
      rows: [
        {
          studioRowId: 'Row-Chamfer',
          quantity: 1,
          kind: 'COLUMN',
          spec: {
            columnSpec: {
              kind: 'RECT_CHAMFERED',
              widthMm: 500,
              depthMm: 400,
              heightMm: 2400,
              thicknessMm: 16,
              chamfers: {
                tl: { dxMm: chamferMm, dyMm: chamferMm },
                tr: { dxMm: chamferMm, dyMm: chamferMm },
                bl: { dxMm: 0, dyMm: 0 },
                br: { dxMm: 0, dyMm: 0 },
              },
            },
          },
        },
        {
          studioRowId: 'Row-CurveMethod',
          quantity: 1,
          kind: 'CURVE_ARCH',
          spec: {
            materialId: 'fiber_5mm',
            layerMaterialIds:
              curveMethod === '5+3'
                ? { 0: 'fiber_5mm', 1: 'fiber_3mm' }
                : { 0: 'fiber_3mm', 1: 'fiber_3mm', 2: 'fiber_3mm' },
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
                skin: { method: curveMethod },
              },
            },
          },
        },
      ],
    });

    const m1: any = await service.compileAndSyncStudioOrder(
      'ord-method-hash',
      { studioDraft: makeChamferAndCurveDraft(20, '5+3') as any, expectedRevision: 0 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    expect(m1.createdItemsCount).toBeGreaterThan(0);

    const m2: any = await service.compileAndSyncStudioOrder(
      'ord-method-hash',
      {
        studioDraft: makeChamferAndCurveDraft(35, '5+3') as any,
        expectedRevision: m1.revisionNumber,
      },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    // Only Row-Chamfer invalidated; Row-CurveMethod items kept
    expect(m2.createdItemsCount).toBe(
      m2.items.filter((i: any) => i.studioRowId === 'Row-Chamfer').length,
    );

    const m3: any = await service.compileAndSyncStudioOrder(
      'ord-method-hash',
      {
        studioDraft: makeChamferAndCurveDraft(35, '3+3+3') as any,
        expectedRevision: m2.revisionNumber,
      },
      { userId: 'u-mgr', role: 'MANAGER' },
    );
    // Only Row-CurveMethod invalidated; Row-Chamfer items kept
    expect(m3.createdItemsCount).toBe(
      m3.items.filter((i: any) => i.studioRowId === 'Row-CurveMethod').length,
    );
  });

  it('routes consumables (LIGHT_LINER, STEEL_STRIP) and accessories (CAPITAL, SHELF, STEMWARE_RACK) into BOM, inventory shortages, and costing without entering sheet-panel counts', async () => {
    seedOrder('ord-cons', '59S707');
    prisma._db.products.set('prod-mdf', {
      id: 'prod-mdf',
      name: 'ام‌دی‌اف خام ۱۶ میل',
      sku: 'RAW-MDF-16',
      unit: 'ورق',
      thicknessMm: 16,
      dimensions: '2800x2070',
      isActive: true,
    });
    prisma._db.products.set('prod-liner', {
      id: 'prod-liner',
      name: 'لاینر نوری (recessed)',
      sku: 'LIGHT-LINER-REC',
      unit: 'متر',
      thicknessMm: null,
      dimensions: null,
      isActive: true,
    });
    prisma._db.products.set('prod-steel', {
      id: 'prod-steel',
      name: 'نوار استیل (gold)',
      sku: 'STEEL-STRIP-GOLD',
      unit: 'متر',
      thicknessMm: null,
      dimensions: null,
      isActive: true,
    });
    prisma._db.products.set('prod-cap', {
      id: 'prod-cap',
      name: 'سرستون کلاسیک',
      sku: 'ACC-CAP-01',
      unit: 'عدد',
      thicknessMm: null,
      dimensions: null,
      isActive: true,
    });

    const standards = makeCalibratedStandards();
    const draft: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'raw_mdf_16',
        materialType: 'ام‌دی‌اف خام ۱۶ میل',
        thicknessMm: 16,
      },
      rows: [
        {
          studioRowId: 'Row-Extras',
          quantity: 1,
          kind: 'COLUMN',
          spec: {
            finish: 'VENEER',
            columnSpec: make6StaveChainSpec({ includeSteelAndAccessories: true }),
          },
        },
      ],
    };

    const compiled: any = await service.compileAndSyncStudioOrder(
      'ord-cons',
      { studioDraft: draft as any, expectedRevision: 0 },
      { userId: 'u-mgr', role: 'MANAGER' },
    );

    // 3 staves + 1 independent shelf board = 4 sheet-nestable panels (NOT 8!)
    expect(compiled.summary.sheetPanelCount).toBe(4);
    expect(compiled.summary.consumablesCount).toBe(2);
    expect(compiled.summary.consumableLinearMeters).toBeCloseTo(4.8, 3);
    expect(compiled.summary.accessoriesCount).toBe(3);

    // Cutlist excludes LIGHT_LINER, STEEL_STRIP, CAPITAL, STEMWARE_RACK
    expect(
      compiled.cutlist.reduce((s: number, e: any) => s + e.quantity, 0),
    ).toBe(4);

    // Procurement / BOM stock check sees sheet panels (1 sheet) + consumables (meters) + accessories (pieces)
    const procurement = await service.getOrderShortageProcurement('ord-cons');
    const mdfReq = procurement.items.find((i: any) => i.productId === 'prod-mdf');
    const linerReq = procurement.items.find((i: any) => i.productId === 'prod-liner');
    const steelReq = procurement.items.find((i: any) => i.productId === 'prod-steel');
    const capReq = procurement.items.find((i: any) => i.productId === 'prod-cap');
    expect(mdfReq).toBeDefined();
    expect(mdfReq!.requiredQty).toBe(1);
    expect(linerReq).toBeDefined();
    expect(linerReq!.requiredQty).toBeCloseTo(2.4, 3);
    expect(linerReq!.unit).toBe('متر');
    expect(steelReq).toBeDefined();
    expect(steelReq!.requiredQty).toBeCloseTo(2.4, 3);
    expect(capReq).toBeDefined();
    expect(capReq!.requiredQty).toBe(1);
    expect(capReq!.unit).toBe('عدد');

    // Costing separates sheet area (4 panels) from consumablesLinearMeters (4.8m) & accessoriesCount (3)
    (prisma as any).workshopServiceRate = {
      findMany: jest.fn(async () => [
        { name: 'CONSUMABLE_LIGHT_LINER', unit: 'متر', amount: 350000 },
        { name: 'CONSUMABLE_METER', unit: 'متر', amount: 220000 },
        { name: 'ACCESSORY_CAPITAL', unit: 'عدد', amount: 850000 },
        { name: 'ACCESSORY_STEMWARE_RACK', unit: 'عدد', amount: 650000 },
        { name: 'ACCESSORY_UNIT', unit: 'عدد', amount: 450000 },
      ]),
    };
    const costing = await service.getOrderCosting('ord-cons');
    expect(costing.partsCount).toBe(4);
    expect(costing.consumablesLinearMeters).toBeCloseTo(4.8, 3);
    expect(costing.accessoriesCount).toBe(3);
    expect(costing.breakdown.consumablesCost).toBeGreaterThan(0);
    expect(costing.breakdown.accessoriesCost).toBeGreaterThan(0);
  });

  it('rejects removed dto.columnCount on ExpandPhase1SpecDto and accepts dto.quantity + COMPOSITE_PROJECT StudioTemplate', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    await expect(
      pipe.transform(
        {
          columnCount: 2,
          columnSpec: { kind: 'REGULAR' },
        },
        { type: 'body', metatype: ExpandPhase1SpecDto },
      ),
    ).rejects.toThrow(BadRequestException);

    const validExpand = await pipe.transform(
      {
        quantity: 2,
        columnSpec: { kind: 'REGULAR' },
      },
      { type: 'body', metatype: ExpandPhase1SpecDto },
    );
    expect(validExpand.quantity).toBe(2);

    const manager = { userId: 'u-mgr', role: Role.MANAGER };
    const createdProj = await service.createStudioTemplate(
      {
        code: 'COFFEE-BAR-1',
        nameFa: 'کافی‌بار ترکیبی',
        level: 'WORKSHOP_SHARED',
        category: 'COMPOSITE_PROJECT',
        schemaVersion: 2,
        payload: {
          partName: 'کافی‌بار بلوط',
          subItems: [
            {
              subItemId: 'col-left',
              kind: 'COLUMN',
              spec: {
                finish: 'VENEER',
                columnSpec: make6StaveChainSpec(),
              },
              transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
            },
            {
              subItemId: 'shelf-1',
              kind: 'ACCESSORY',
              spec: { kind: 'SHELF', mode: 'INDEPENDENT_PART', widthMm: 600, depthMm: 250, heightMm: 18 },
              transform3D: { xMm: 300, yMm: 1200, zMm: 0, rotYDeg: 0 },
            },
          ],
        },
      },
      manager,
    );
    expect(createdProj.category).toBe('COMPOSITE_PROJECT');
  });
});
