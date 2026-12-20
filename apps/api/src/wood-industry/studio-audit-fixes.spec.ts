import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import {
  buildKardoSampleRow,
  CALIBRATION_KEYS,
  initialWorkshopStandards,
  type StudioDraft,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { RolesGuard } from '../auth/roles.guard';
import { AppExceptionFilter } from '../common/filters/app-exception.filter';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { PostingService } from '../vouchers/posting.service';
import { DefectDossierService } from './defect-dossier.service';
import { DesignPhotoAnalyzerService } from './design-photo-analyzer.service';
import { MaintenanceReminderService } from './maintenance-reminder.service';
import { QualityKpiService } from './quality-kpi.service';
import { SheetReceiptsService } from './sheet-receipts.service';
import { StationMemoryService } from './station-memory.service';
import { WoodIndustryController } from './wood-industry.controller';
import { WoodIndustryService } from './wood-industry.service';
import { WorkshopCollaborationService } from './workshop-collaboration.service';
import { WorkshopPackingService } from './workshop-packing.service';
import { WorkshopPaintService } from './workshop-paint.service';
import { WorkshopSheetDeliveriesService } from './workshop-sheet-deliveries.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
import { WorkshopVeneerService } from './workshop-veneer.service';

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function makeCalibratedStandards(overrides?: Partial<WorkshopStandards>): WorkshopStandards {
  const base = initialWorkshopStandards();
  const standards = Object.fromEntries(
    CALIBRATION_KEYS.map((k) => [k, { status: 'WORKSHOP_VERIFIED', verifiedBy: 'u-mgr' }]),
  );
  return {
    ...base,
    ...overrides,
    calibration: {
      standards,
    },
  };
}

function createAuditTestPrisma() {
  let seq = 0;
  let orderCounter = 0;

  const users = new Map<string, any>([
    ['u-admin', { id: 'u-admin', username: 'admin', fullName: 'مدیر کل', role: Role.ADMIN }],
    ['u-mgr', { id: 'u-mgr', username: 'mgr', fullName: 'مدیر کارگاه', role: Role.MANAGER }],
    ['u-staff-1', { id: 'u-staff-1', username: 'staff1', fullName: 'طراح یک', role: Role.STAFF }],
    ['u-staff-2', { id: 'u-staff-2', username: 'staff2', fullName: 'طراح دو', role: Role.STAFF }],
    ['u-sales-1', { id: 'u-sales-1', username: 'sales1', fullName: 'فروشنده یک', role: Role.SALES }],
  ]);

  const customers = new Map<string, any>([
    [
      'cust-1',
      {
        id: 'cust-1',
        firstName: 'مهندس',
        lastName: 'پارسا',
        isActive: true,
        phones: [{ id: 'ph-1', phone: '09121112233', isPrimary: true }],
      },
    ],
  ]);

  const products = new Map<string, any>([
    ['prod-mdf-18', { id: 'prod-mdf-18', sku: 'SKU-MDF-18', name: 'ورق ۱۸ میل سفید', unit: 'ورق', isActive: true }],
  ]);
  const boms = new Map<string, any>();
  const drafts = new Map<string, any>();
  const orders = new Map<string, any>();
  const cuttingItems = new Map<string, any>();
  const revisions = new Map<string, any>();
  const templates = new Map<string, any>();
  const materials = new Map<string, any>();
  const engineeringSettings = new Map<string, any>();

  materials.set('mat-mapped-18', {
    id: 'mat-mapped-18',
    code: 'MAT-MDF-18-STD',
    nameFa: 'ام‌دی‌اف ۱۸ میل سفید متصل به انبار',
    productId: 'prod-mdf-18',
    mappingStatus: 'MAPPED',
    materialKind: 'MDF',
    nominalThicknessMm: 18,
    actualThicknessMm: 18,
    allowedSheetSizes: [{ widthMm: 3660, heightMm: 1830, trimMm: 10 }],
    hasGrain: false,
    defaultGrain: 'NONE',
    allowRotation: true,
    bendable: false,
    isExperimental: false,
    isActive: true,
  });

  materials.set('mat-exp-18', {
    id: 'mat-exp-18',
    code: 'MAT-MDF-18-RAW',
    nameFa: 'ام‌دی‌اف خام ۱۸ میل آزمایشی',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 18,
    actualThicknessMm: null,
    allowedSheetSizes: [{ widthMm: 3660, heightMm: 1830, trimMm: 10 }],
    hasGrain: false,
    defaultGrain: 'NONE',
    allowRotation: true,
    bendable: false,
    isExperimental: true,
    isActive: true,
  });

  const hydrateDraft = (row: any) => ({
    ...cloneJson(row),
    createdBy: users.get(row.createdById) ?? null,
    updatedBy: row.updatedById ? (users.get(row.updatedById) ?? null) : null,
    editingBy: row.editingById ? (users.get(row.editingById) ?? null) : null,
  });

  const matchDraftWhere = (row: any, where: any): boolean => {
    if (!where) return true;
    if (typeof where.id === 'string' && row.id !== where.id) return false;
    if (Array.isArray(where.id?.in) && !where.id.in.includes(row.id)) return false;
    if (where.isAutoSave !== undefined && row.isAutoSave !== where.isAutoSave) return false;
    if (where.deletedAt === null && row.deletedAt !== null) return false;
    if (where.deletedAt?.lt && !(row.deletedAt && new Date(row.deletedAt) < new Date(where.deletedAt.lt))) return false;
    if (where.createdById !== undefined && row.createdById !== where.createdById) return false;
    if (where.scopeKey !== undefined && row.scopeKey !== where.scopeKey) return false;
    if (where.isFreeEntry !== undefined && row.isFreeEntry !== where.isFreeEntry) return false;
    if (where.revision !== undefined && row.revision !== where.revision) return false;
    if (where.editingById !== undefined && row.editingById !== where.editingById) return false;
    if (where.editingAt === null && row.editingAt !== null) return false;
    if (where.editingAt?.lte) {
      if (!row.editingAt || new Date(row.editingAt) > new Date(where.editingAt.lte)) return false;
    }
    if (Array.isArray(where.OR)) {
      if (!where.OR.some((clause: any) => matchDraftWhere(row, clause))) return false;
    }
    if (Array.isArray(where.AND)) {
      if (!where.AND.every((clause: any) => matchDraftWhere(row, clause))) return false;
    }
    return true;
  };

  const applyDraftData = (cur: any, data: any) => {
    const cloned = cloneJson(data);
    if (cloned.revision && typeof cloned.revision === 'object' && typeof cloned.revision.increment === 'number') {
      cloned.revision = (cur.revision ?? 1) + cloned.revision.increment;
    }
    return {
      ...cur,
      ...cloned,
      updatedAt: new Date(),
    };
  };

  let forceSettingsP2002Once = false;
  let barrierHook: (() => Promise<void>) | null = null;

  let pieceSeq = 0;
  const db: any = {
    $queryRaw: jest.fn(async () => {
      pieceSeq += 10;
      return [{ id: 'locked', lastPieceNumber: pieceSeq }];
    }),
    customer: {
      findUnique: jest.fn(async ({ where }: any) => {
        const c = customers.get(where?.id);
        return c ? cloneJson(c) : null;
      }),
    },
    customerPhone: { findFirst: jest.fn(async () => null) },
    product: {
      findUnique: jest.fn(async ({ where }: any) => products.get(where?.id) ?? null),
      create: jest.fn(async ({ data }: any) => {
        const id = `prod-${++seq}`;
        const row = { id, isActive: true, ...cloneJson(data) };
        products.set(id, row);
        return cloneJson(row);
      }),
    },
    billOfMaterials: {
      findUnique: jest.fn(async ({ where }: any) => {
        for (const b of boms.values()) {
          if (b.id === where?.id || b.code === where?.code) return cloneJson(b);
        }
        return null;
      }),
      findFirst: jest.fn(async () => null),
      create: jest.fn(async ({ data }: any) => {
        const id = `bom-${++seq}`;
        const row = { id, isActive: true, version: 1, ...cloneJson(data) };
        boms.set(id, row);
        return cloneJson(row);
      }),
    },
    bomItem: {
      findMany: jest.fn(async () => []),
      createMany: jest.fn(async () => ({ count: 0 })),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    workstation: {
      findMany: jest.fn(async () => [
        { code: 'SAW', isActive: true },
        { code: 'EDGE', isActive: true },
        { code: 'CNC', isActive: true },
        { code: 'ASSM', isActive: true },
        { code: 'QC_PACK', isActive: true },
      ]),
    },
    woodOrderDraft: {
      findMany: jest.fn(async ({ where }: any = {}) =>
        Array.from(drafts.values())
          .filter((d) => matchDraftWhere(d, where))
          .map(hydrateDraft),
      ),
      findFirst: jest.fn(async ({ where }: any = {}) => {
        for (const d of drafts.values()) {
          if (matchDraftWhere(d, where)) return hydrateDraft(d);
        }
        return null;
      }),
      findUnique: jest.fn(async ({ where }: any) => {
        const d = drafts.get(where?.id);
        if (barrierHook) {
          await barrierHook();
        }
        return d ? hydrateDraft(d) : null;
      }),
      create: jest.fn(async ({ data }: any) => {
        if (data.isAutoSave) {
          if (barrierHook) {
            await barrierHook();
          }
          for (const existing of drafts.values()) {
            if (
              existing.isAutoSave &&
              existing.deletedAt === null &&
              existing.createdById === data.createdById &&
              existing.scopeKey === (data.scopeKey ?? 'new')
            ) {
              const err: any = new Error('Unique constraint failed on autosave slot');
              err.code = 'P2002';
              throw err;
            }
          }
        }
        const id = `draft-${++seq}`;
        const now = new Date();
        const row = {
          id,
          revision: 1,
          isAutoSave: false,
          isFreeEntry: false,
          scopeKey: 'new',
          customerId: null,
          editingById: null,
          editingAt: null,
          convertedOrderId: null,
          convertedAt: null,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
          ...cloneJson(data),
        };
        drafts.set(id, row);
        return hydrateDraft(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = drafts.get(where.id);
        if (!cur) return null;
        const next = applyDraftData(cur, data);
        drafts.set(where.id, next);
        return hydrateDraft(next);
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, cur] of drafts.entries()) {
          if (!matchDraftWhere(cur, where)) continue;
          drafts.set(id, applyDraftData(cur, data));
          count++;
        }
        return { count };
      }),
      delete: jest.fn(async ({ where }: any) => {
        const cur = drafts.get(where.id);
        drafts.delete(where.id);
        return cur ? cloneJson(cur) : null;
      }),
      deleteMany: jest.fn(async ({ where }: any = {}) => {
        let count = 0;
        for (const [id, cur] of Array.from(drafts.entries())) {
          if (matchDraftWhere(cur, where)) {
            drafts.delete(id);
            count++;
          }
        }
        return { count };
      }),
    },
    productionOrder: {
      findMany: jest.fn(async () => Array.from(orders.values()).map(cloneJson)),
      findUnique: jest.fn(async ({ where }: any) => {
        let found: any = null;
        if (where?.id) found = orders.get(where.id) ?? null;
        else if (where?.clientRequestId) {
          for (const o of orders.values()) {
            if (o.clientRequestId === where.clientRequestId) found = o;
          }
        }
        if (!found) return null;
        return {
          ...cloneJson(found),
          cuttingListItems: Array.from(cuttingItems.values())
            .filter((it) => it.productionOrderId === found.id)
            .map(cloneJson),
        };
      }),
      create: jest.fn(async ({ data }: any) => {
        const id = `po-${++seq}`;
        const orderNumber = ++orderCounter;
        const { cuttingListItems: nestedItems, ...rest } = data;
        const row = {
          id,
          orderNumber,
          currentRevisionNumber: 0,
          activeRevisionId: null,
          lastPieceNumber: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...cloneJson(rest),
        };
        orders.set(id, row);
        const createdItems: any[] = [];
        if (Array.isArray(nestedItems?.create)) {
          for (const itemData of nestedItems.create) {
            const itemId = `cut-${++seq}`;
            const itemRow = { id: itemId, productionOrderId: id, ...cloneJson(itemData) };
            cuttingItems.set(itemId, itemRow);
            createdItems.push(itemRow);
          }
        }
        return { ...cloneJson(row), cuttingListItems: createdItems };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = orders.get(where.id);
        if (!cur) return null;
        const next = { ...cur, ...cloneJson(data), updatedAt: new Date() };
        orders.set(where.id, next);
        return cloneJson(next);
      }),
    },
    cuttingListItem: {
      findMany: jest.fn(async ({ where }: any = {}) =>
        Array.from(cuttingItems.values())
          .filter((i) => !where?.productionOrderId || i.productionOrderId === where.productionOrderId)
          .map(cloneJson),
      ),
      create: jest.fn(async ({ data }: any) => {
        const id = `cut-${++seq}`;
        const row = { id, ...cloneJson(data) };
        cuttingItems.set(id, row);
        return cloneJson(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = cuttingItems.get(where.id);
        const next = { ...cur, ...cloneJson(data) };
        cuttingItems.set(where.id, next);
        return cloneJson(next);
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        const ids: string[] = where?.id?.in ?? [];
        let count = 0;
        for (const id of ids) {
          if (cuttingItems.delete(id)) count++;
        }
        return { count };
      }),
    },
    productionOrderRevision: {
      findUnique: jest.fn(async ({ where }: any) => {
        const key = where?.productionOrderId_idempotencyKey;
        if (key) {
          for (const r of revisions.values()) {
            if (r.productionOrderId === key.productionOrderId && r.idempotencyKey === key.idempotencyKey) {
              return cloneJson(r);
            }
          }
        }
        return null;
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        for (const r of revisions.values()) {
          if (r.productionOrderId === where?.productionOrderId && r.idempotencyKey === where?.idempotencyKey) {
            return cloneJson(r);
          }
        }
        return null;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        Array.from(revisions.values())
          .filter((r) => r.productionOrderId === where?.productionOrderId)
          .sort((a, b) => a.revisionNumber - b.revisionNumber)
          .map(cloneJson),
      ),
      create: jest.fn(async ({ data }: any) => {
        const id = `rev-${++seq}`;
        const row = { id, createdAt: new Date(), ...cloneJson(data) };
        revisions.set(id, row);
        return cloneJson(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = revisions.get(where.id);
        const next = { ...cur, ...cloneJson(data) };
        revisions.set(where.id, next);
        return cloneJson(next);
      }),
    },
    assemblyPieceBinding: {
      create: jest.fn(async ({ data }: any) => ({ id: `bind-${++seq}`, ...cloneJson(data) })),
      findMany: jest.fn(async () => []),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    woodMaterialProfile: {
      findMany: jest.fn(async () => Array.from(materials.values()).map(cloneJson)),
      findUnique: jest.fn(async ({ where }: any) => {
        for (const m of materials.values()) {
          if (m.id === where?.id || m.code === where?.code) return cloneJson(m);
        }
        return null;
      }),
    },
    workshopEngineeringSettings: {
      findMany: jest.fn(async () =>
        Array.from(engineeringSettings.values())
          .sort((a, b) => b.version - a.version)
          .map(cloneJson),
      ),
      findFirst: jest.fn(async ({ where }: any = {}) => {
        const sorted = Array.from(engineeringSettings.values()).sort((a, b) => b.version - a.version);
        const found =
          where?.isActive !== undefined ? sorted.find((r) => r.isActive === where.isActive) : sorted[0];
        return found ? cloneJson(found) : null;
      }),
      findUnique: jest.fn(async ({ where }: any) => {
        for (const r of engineeringSettings.values()) {
          if (r.id === where?.id || r.version === where?.version) return cloneJson(r);
        }
        return null;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [k, v] of engineeringSettings.entries()) {
          if (where?.isActive === undefined || v.isActive === where.isActive) {
            engineeringSettings.set(k, { ...v, ...cloneJson(data) });
            count++;
          }
        }
        return { count };
      }),
      create: jest.fn(async ({ data }: any) => {
        if (forceSettingsP2002Once) {
          forceSettingsP2002Once = false;
          const err: any = new Error('Unique constraint failed on version');
          err.code = 'P2002';
          throw err;
        }
        for (const existing of engineeringSettings.values()) {
          if (existing.version === data.version) {
            const err: any = new Error('Unique constraint failed on version');
            err.code = 'P2002';
            throw err;
          }
        }
        const id = `wes-${++seq}`;
        const row = { id, createdAt: new Date(), updatedAt: new Date(), ...cloneJson(data) };
        engineeringSettings.set(id, row);
        return cloneJson(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = engineeringSettings.get(where.id);
        const next = { ...cur, ...cloneJson(data) };
        engineeringSettings.set(where.id, next);
        return cloneJson(next);
      }),
    },
    studioTemplate: {
      findUnique: jest.fn(async () => null),
      create: jest.fn(async ({ data }: any) => {
        const id = `tpl-${++seq}`;
        const row = { id, createdAt: new Date(), updatedAt: new Date(), ...cloneJson(data) };
        templates.set(id, row);
        return cloneJson(row);
      }),
    },
    $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(db)),
  };

  return {
    db,
    drafts,
    orders,
    cuttingItems,
    revisions,
    templates,
    materials,
    engineeringSettings,
    setBarrierHook: (fn: (() => Promise<void>) | null) => {
      barrierHook = fn;
    },
    triggerSettingsP2002Once: () => {
      forceSettingsP2002Once = true;
    },
  };
}

describe('Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10)', () => {
  let app: INestApplication;
  let service: WoodIndustryService;
  let store: ReturnType<typeof createAuditTestPrisma>;
  const userRef: { current: { userId: string; username?: string; fullName?: string; role: Role } } = {
    current: { userId: 'u-staff-1', username: 'staff1', fullName: 'طراح یک', role: Role.STAFF },
  };

  const validMappedStudioDraft: StudioDraft = {
    draftVersion: 2,
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {
      materialId: 'mdf_18_standard',
      materialType: 'ام‌دی‌اف ۱۸ میل استاندارد کاردو',
      thicknessMm: 18,
    },
    rows: [
      {
        studioRowId: 'row-door-1',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DOOR',
          widthMm: 500,
          heightMm: 700,
          thicknessMm: 18,
          materialId: 'mdf_18_standard',
        },
      },
    ],
  };

  beforeEach(async () => {
    store = createAuditTestPrisma();
    userRef.current = {
      userId: 'u-staff-1',
      username: 'staff1',
      fullName: 'طراح یک',
      role: Role.STAFF,
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [WoodIndustryController],
      providers: [
        WoodIndustryService,
        { provide: PrismaService, useValue: store.db },
        { provide: PostingService, useValue: { post: jest.fn() } },
        { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
        { provide: InventoryOperationService, useValue: { execute: jest.fn() } },
        { provide: SheetReceiptsService, useValue: {} },
        { provide: WorkshopSheetDeliveriesService, useValue: {} },
        { provide: WorkshopPackingService, useValue: {} },
        { provide: WorkshopTrackingService, useValue: {} },
        { provide: MaintenanceReminderService, useValue: {} },
        { provide: WorkshopCollaborationService, useValue: {} },
        { provide: WorkshopPaintService, useValue: {} },
        { provide: WorkshopVeneerService, useValue: {} },
        { provide: DesignPhotoAnalyzerService, useValue: {} },
        { provide: DefectDossierService, useValue: {} },
        { provide: StationMemoryService, useValue: {} },
        { provide: QualityKpiService, useValue: {} },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new AppExceptionFilter());
    app.use((req: any, _res: any, next: () => void) => {
      req.user = userRef.current;
      next();
    });
    await app.init();
    service = moduleRef.get(WoodIndustryService);
  });

  afterEach(async () => {
    store.setBarrierHook(null);
    await app.close();
  });

  it('Bug 1: enforces atomic revision CAS on concurrent updateOrderDraft so second writer gets 409 instead of silent overwrite', async () => {
    const created = await service.createOrderDraft('u-staff-1', {
      title: 'نسخه اولیه',
      payload: { step: 1 },
    });

    // Synchronize both concurrent readers at findUnique before either writes
    let readersArrived = 0;
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });
    store.setBarrierHook(async () => {
      readersArrived++;
      if (readersArrived === 2) {
        store.setBarrierHook(null);
        releaseBarrier();
      }
      await barrier;
    });

    const results = await Promise.allSettled([
      service.updateOrderDraft(
        created.id,
        'u-staff-1',
        { title: 'نوشتن نشست الف', expectedRevision: 1, payload: { writer: 'A' } },
        { userId: 'u-staff-1', role: Role.STAFF },
      ),
      service.updateOrderDraft(
        created.id,
        'u-staff-1',
        { title: 'نوشتن نشست ب', expectedRevision: 1, payload: { writer: 'B' } },
        { userId: 'u-staff-1', role: Role.STAFF },
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(ConflictException);
    expect(store.drafts.get(created.id).revision).toBe(2);
  });

  it('Bug 2: requires expectedRevision on all mutating draft & studio-order endpoints while exempting autosave', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/wood-industry/order-drafts')
      .send({
        title: 'پیش‌نویس تست نسخه اجباری',
        isFreeEntry: true,
        customerId: 'cust-1',
        payload: { studioDraft: validMappedStudioDraft },
      })
      .expect(201);
    const draftId = createRes.body.id;

    // Missing expectedRevision on PATCH draft, PATCH meta, POST assign-customer, POST convert-to-order -> 400
    await request(app.getHttpServer())
      .patch(`/wood-industry/order-drafts/${draftId}`)
      .send({ payload: { studioDraft: validMappedStudioDraft } })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/wood-industry/order-drafts/${draftId}/meta`)
      .send({ title: 'تغییر عنوان بدون نسخه' })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/wood-industry/order-drafts/${draftId}/assign-customer`)
      .send({ customerId: 'cust-1' })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/wood-industry/order-drafts/${draftId}/convert-to-order`)
      .send({ idempotencyKey: 'no-rev-conv' })
      .expect(400);

    // Autosave is explicitly exempted when expectedRevision is omitted
    await request(app.getHttpServer())
      .put('/wood-industry/order-drafts/autosave')
      .send({ scopeKey: 'new', payload: { emergency: true } })
      .expect(200);

    // Convert with valid expectedRevision, then test compile-studio-draft & deleteStudioRow without expectedRevision -> 400
    const convRes = await request(app.getHttpServer())
      .post(`/wood-industry/order-drafts/${draftId}/convert-to-order`)
      .send({ idempotencyKey: 'valid-rev-conv', expectedRevision: 1 })
      .expect(201);
    const orderId = convRes.body.order.id;

    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${orderId}/compile-studio-draft`)
      .send({ studioDraft: validMappedStudioDraft })
      .expect(400);

    await request(app.getHttpServer())
      .delete(`/wood-industry/orders/${orderId}/studio-rows/row-door-1`)
      .expect(400);
  });

  it('Bug 3: blocks lock stealing and rejects update/convert with 409 DRAFT_LOCKED while another user holds a live lock (unless manager uses force: true)', async () => {
    const created = await service.createOrderDraft('u-staff-1', {
      title: 'پیش‌نویس مشترک قفل‌شده',
      customerId: 'cust-1',
      customerName: 'مهندس پارسا',
      customerPhone: '09121112233',
      payload: {
        sharedWithUserIds: ['u-staff-2'],
        studioDraft: validMappedStudioDraft,
      },
    });

    // u-staff-1 holds fresh lock from creation; u-staff-2 (shared collaborator) tries to lock -> 409
    userRef.current = { userId: 'u-staff-2', username: 'staff2', fullName: 'طراح دو', role: Role.STAFF };
    const lockConflict = await request(app.getHttpServer())
      .post(`/wood-industry/order-drafts/${created.id}/lock`)
      .send({})
      .expect(409);
    expect(lockConflict.body.code).toBe('DRAFT_LOCKED');

    // Non-manager trying force: true gets 403 Forbidden
    await request(app.getHttpServer())
      .post(`/wood-industry/order-drafts/${created.id}/lock`)
      .send({ force: true })
      .expect(403);

    // While u-staff-1 holds lock, u-staff-2 cannot update or convert -> 409 DRAFT_LOCKED
    await request(app.getHttpServer())
      .patch(`/wood-industry/order-drafts/${created.id}`)
      .send({
        expectedRevision: 1,
        payload: { sharedWithUserIds: ['u-staff-2'], studioDraft: validMappedStudioDraft },
      })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/wood-industry/order-drafts/${created.id}/convert-to-order`)
      .send({ idempotencyKey: 'locked-conv', expectedRevision: 1 })
      .expect(409);

    // Manager CAN break lock with force: true and receives conflictEditor info
    userRef.current = { userId: 'u-mgr', username: 'mgr', fullName: 'مدیر کارگاه', role: Role.MANAGER };
    const forcedLock = await request(app.getHttpServer())
      .post(`/wood-industry/order-drafts/${created.id}/lock`)
      .send({ force: true })
      .expect(201);
    expect(forcedLock.body.conflictEditor?.id).toBe('u-staff-1');
    expect(forcedLock.body.draft.activeEditor?.id).toBe('u-mgr');
  });

  it('Bug 4: fails closed in assertDraftAccess and listOrderDrafts when currentUser or role is missing', async () => {
    const draft = await service.createOrderDraft('u-staff-1', {
      title: 'پیش‌نویس غیر آزاد خصوصی',
      isFreeEntry: false,
      payload: { step: 2 },
    });

    // Without currentUser (or missing role), non-owner MUST be denied even when isFreeEntry === false
    await expect(service.getOrderDraftById(draft.id, 'u-staff-2', undefined)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.updateOrderDraft(draft.id, 'u-staff-2', { expectedRevision: 1, payload: {} }, undefined),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.duplicateOrderDraft(draft.id, 'u-staff-2', {}, undefined)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    const leaked = await service.listOrderDrafts('u-staff-2', undefined, undefined);
    expect(leaked).toHaveLength(0);
  });

  it('Bug 5: refuses client-supplied studioDraft override on convert-to-order and always compiles stored draft.payload', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/wood-industry/order-drafts')
      .send({
        title: 'پیش‌نویس منبع واحد حقیقت',
        isFreeEntry: true,
        customerId: 'cust-1',
        payload: { studioDraft: validMappedStudioDraft },
      })
      .expect(201);

    const tamperedDraft: StudioDraft = {
      ...validMappedStudioDraft,
      rows: [
        {
          studioRowId: 'row-tampered',
          quantity: 9,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'DOOR', widthMm: 900, heightMm: 900, thicknessMm: 18, materialId: 'mdf_18_standard' },
        },
      ],
    };

    // HTTP DTO must reject studioDraft field on convert-to-order
    await request(app.getHttpServer())
      .post(`/wood-industry/order-drafts/${createRes.body.id}/convert-to-order`)
      .send({
        idempotencyKey: 'tamper-http',
        expectedRevision: 1,
        studioDraft: tamperedDraft,
      })
      .expect(400);

    // Even if passed directly to service method, stored payload wins (never tampered dto.studioDraft)
    const conv = await service.convertOrderDraftToOrder(
      createRes.body.id,
      'u-staff-1',
      { idempotencyKey: 'direct-call', expectedRevision: 1, ...( { studioDraft: tamperedDraft } as any ) },
      { userId: 'u-staff-1', role: Role.STAFF },
    );
    expect(conv.order.cuttingListItems).toHaveLength(1);
    expect(conv.order.cuttingListItems[0].quantity).toBe(1);
    expect(conv.order.cuttingListItems[0].widthMm).toBe(520);
  });

  it('Bug 6: rejects drafts without studioDraft and forbids EXPERIMENTAL materials by default unless allowExperimentalMaterials === true', async () => {
    // 6a: Draft without studioDraft cannot convert silently without DFM/compilation
    const emptyPayloadDraft = await service.createOrderDraft('u-staff-1', {
      title: 'پیش‌نویس بدون طرح مهندسی',
      customerId: 'cust-1',
      customerName: 'مهندس پارسا',
      customerPhone: '09121112233',
      payload: { notes: 'فقط یادداشت بدون طرح' },
    });

    await expect(
      service.convertOrderDraftToOrder(
        emptyPayloadDraft.id,
        'u-staff-1',
        { idempotencyKey: 'no-studio-draft', expectedRevision: 1 },
        { userId: 'u-staff-1', role: Role.STAFF },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // 6b: Draft using EXPERIMENTAL material fails by default when allowExperimentalMaterials is omitted
    const expDraft = await service.createOrderDraft('u-staff-1', {
      title: 'پیش‌نویس با متریال آزمایشی',
      isFreeEntry: true,
      customerId: 'cust-1',
      payload: {
        studioDraft: {
          ...validMappedStudioDraft,
          projectDefaults: { materialId: 'mdf_raw_18', thicknessMm: 18 },
          rows: [
            {
              studioRowId: 'row-exp-1',
              quantity: 1,
              kind: 'FLAT_PANEL',
              spec: { productCategory: 'DOOR', widthMm: 400, heightMm: 600, thicknessMm: 18, materialId: 'mdf_raw_18' },
            },
          ],
        },
      },
    });

    await expect(
      service.convertOrderDraftToOrder(
        expDraft.id,
        'u-staff-1',
        { idempotencyKey: 'exp-default-deny', expectedRevision: 1 },
        { userId: 'u-staff-1', role: Role.STAFF },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Explicit opt-in succeeds
    const allowed = await service.convertOrderDraftToOrder(
      expDraft.id,
      'u-staff-1',
      { idempotencyKey: 'exp-explicit-allow', expectedRevision: 1, allowExperimentalMaterials: true },
      { userId: 'u-staff-1', role: Role.STAFF },
    );
    expect(allowed.order.id).toBeTruthy();
  });

  it('Bug 7: validates materials & active workshop settings in compile-studio-draft and enforces order ownership on revisions & engine-snapshot', async () => {
    // Seed calibrated active workshop settings with custom sawKerfMm = 4.4
    userRef.current = { userId: 'u-mgr', username: 'mgr', fullName: 'مدیر کارگاه', role: Role.MANAGER };
    await service.updateWorkshopEngineeringSettings(
      {
        settingsJson: makeCalibratedStandards({ sawKerfMm: 4.4 }) as unknown as Record<string, unknown>,
        expectedVersion: 0,
      },
      userRef.current,
    );
    await service.calibrateWorkshopEngineeringSettings(
      {
        target: 'all',
        calibrationStatus: 'WORKSHOP_VERIFIED',
        calibrationNote: 'کالیبره کارگاه',
      },
      userRef.current,
    );

    // Create draft & convert as u-staff-1
    userRef.current = { userId: 'u-staff-1', username: 'staff1', fullName: 'طراح یک', role: Role.STAFF };
    const draft = await service.createOrderDraft('u-staff-1', {
      title: 'سفارش متعلق به طراح یک',
      isFreeEntry: true,
      customerId: 'cust-1',
      payload: { studioDraft: validMappedStudioDraft },
    });
    const conv = await service.convertOrderDraftToOrder(
      draft.id,
      'u-staff-1',
      { idempotencyKey: 'bug7-conv', expectedRevision: 1 },
      userRef.current,
    );
    const orderId = conv.order.id;

    // 7a: compile-studio-draft rejects unknown material (NEEDS_MAPPING) and default-unallowed EXPERIMENTAL material
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${orderId}/compile-studio-draft`)
      .send({
        expectedRevision: conv.order.currentRevisionNumber ?? 0,
        studioDraft: {
          ...validMappedStudioDraft,
          projectDefaults: { materialId: 'non_existent_material_999', thicknessMm: 18 },
        },
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${orderId}/compile-studio-draft`)
      .send({
        expectedRevision: conv.order.currentRevisionNumber ?? 0,
        studioDraft: {
          ...validMappedStudioDraft,
          rows: [
            {
              studioRowId: 'row-exp',
              quantity: 1,
              kind: 'FLAT_PANEL',
              spec: { productCategory: 'DOOR', widthMm: 500, heightMm: 700, thicknessMm: 18, materialId: 'mdf_raw_18' },
            },
          ],
        },
      })
      .expect(400);

    // 7a-2: compile-studio-draft without embedded workshopStandards uses active workshop settings (sawKerfMm = 4.4 & calibrated)
    const draftWithoutEmbeddedStandards: StudioDraft = {
      draftVersion: 2,
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18 },
      rows: validMappedStudioDraft.rows,
    };
    const compileRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${orderId}/compile-studio-draft`)
      .send({
        expectedRevision: conv.order.currentRevisionNumber ?? 0,
        studioDraft: draftWithoutEmbeddedStandards,
      })
      .expect(201);
    expect(compileRes.body.engineSnapshot.workshopStandardsSnapshot.sawKerfMm).toBe(4.4);

    // 7b: Non-owner STAFF gets 403 on GET revisions, GET engine-snapshot, POST compile-studio-draft, DELETE studio-rows
    userRef.current = { userId: 'u-staff-2', username: 'staff2', fullName: 'طراح دو', role: Role.STAFF };
    await request(app.getHttpServer()).get(`/wood-industry/orders/${orderId}/revisions`).expect(403);
    await request(app.getHttpServer()).get(`/wood-industry/orders/${orderId}/engine-snapshot`).expect(403);
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${orderId}/compile-studio-draft`)
      .send({ expectedRevision: 1, studioDraft: validMappedStudioDraft })
      .expect(403);

    // Owner and MANAGER succeed
    userRef.current = { userId: 'u-staff-1', username: 'staff1', fullName: 'طراح یک', role: Role.STAFF };
    await request(app.getHttpServer()).get(`/wood-industry/orders/${orderId}/revisions`).expect(200);
    await request(app.getHttpServer()).get(`/wood-industry/orders/${orderId}/engine-snapshot`).expect(200);
  });

  it('Bug 8: prevents duplicate autosave creation on concurrent requests and never resurrects soft-deleted autosaves', async () => {
    // Seed a soft-deleted autosave row -> must NOT be resurrected
    store.drafts.set('deleted-auto-1', {
      id: 'deleted-auto-1',
      title: 'حذف‌شده قدیمی',
      isAutoSave: true,
      scopeKey: 'new',
      revision: 9,
      createdById: 'u-staff-1',
      deletedAt: new Date(Date.now() - 60_000),
      payload: { ghost: true },
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Synchronize two concurrent autosave creates
    let createsArrived = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    store.setBarrierHook(async () => {
      createsArrived++;
      if (createsArrived >= 2) {
        store.setBarrierHook(null);
        release();
      }
      await gate;
    });

    await Promise.all([
      service.upsertOrderAutoSaveDraft('u-staff-1', { scopeKey: 'new', payload: { seq: 1 } }),
      service.upsertOrderAutoSaveDraft('u-staff-1', { scopeKey: 'new', payload: { seq: 2 } }),
    ]);

    const activeAutosaves = Array.from(store.drafts.values()).filter(
      (d) => d.isAutoSave && d.createdById === 'u-staff-1' && d.scopeKey === 'new' && d.deletedAt === null,
    );
    expect(activeAutosaves).toHaveLength(1);
    expect(activeAutosaves[0]!.id).not.toBe('deleted-auto-1');
    expect(store.drafts.get('deleted-auto-1')?.deletedAt).toBeTruthy();
  });

  it('Bug 9: requires expectedVersion in updateWorkshopEngineeringSettings, maps concurrent P2002 race to 409, and scrubs stale calibration markers', async () => {
    userRef.current = { userId: 'u-mgr', username: 'mgr', fullName: 'مدیر کارگاه', role: Role.MANAGER };

    // Missing expectedVersion -> 400
    await request(app.getHttpServer())
      .put('/wood-industry/engineering-settings')
      .send({ settingsJson: initialWorkshopStandards() })
      .expect(400);

    // Wrong expectedVersion on empty DB (current = 0, sent = 3) -> 409
    await request(app.getHttpServer())
      .put('/wood-industry/engineering-settings')
      .send({ settingsJson: initialWorkshopStandards(), expectedVersion: 3 })
      .expect(409);

    // Save with calibrated JSON input -> resets calibration inside settingsJson to DEFAULT
    const res = await request(app.getHttpServer())
      .put('/wood-industry/engineering-settings')
      .send({
        settingsJson: makeCalibratedStandards(),
        expectedVersion: 0,
      })
      .expect(200);
    expect(res.body.active.calibrationStatus).toBe('DEFAULT');
    expect(res.body.active.isExperimental).toBe(true);
    expect(res.body.active.settingsJson.calibration.standards.sheetLimits.status).toBe('DEFAULT');

    // Concurrent P2002 unique violation on version -> 409 Conflict (NOT 500)
    store.triggerSettingsP2002Once();
    const raceRes = await request(app.getHttpServer())
      .put('/wood-industry/engineering-settings')
      .send({
        settingsJson: initialWorkshopStandards(),
        expectedVersion: 1,
      })
      .expect(409);
    expect(raceRes.body.code).toBe('WORKSHOP_SETTINGS_VERSION_CONFLICT');
  });

  it('Bug 10: strips free-text notes keys, phone numbers, and customer honorific attributions from template labels without harming design names', async () => {
    const row = buildKardoSampleRow('KS01', 'tpl-pii-row') as unknown as Record<string, unknown>;
    const created = await service.createStudioTemplate(
      {
        code: 'PII-DEEP-1',
        nameFa: 'قالب تمیزشده',
        level: 'USER_PERSONAL',
        category: 'DOOR_STYLE',
        payload: {
          studioRow: {
            ...row,
            label: 'درب کمد آقای علی رضایی - ۰۹۱۲۹۹۹۸۸۷۷',
            notes: 'یادداشت محرمانه مشتری رضایی',
            handoverNote: 'تحویل حضوری به خانم محمدی 09123334455',
            projectTitle: 'پروژه ویلای آقای کریمی',
          },
        },
      },
      { userId: 'u-staff-1', role: Role.STAFF },
    );

    const serialized = JSON.stringify(created.payload);
    expect(serialized).not.toContain('رضایی');
    expect(serialized).not.toContain('۰۹۱۲۹۹۹۸۸۷۷');
    expect(serialized).not.toContain('09123334455');
    expect(serialized).not.toContain('محمدی');
    expect(serialized).not.toContain('کریمی');
    expect((created.payload as any).studioRow.label).toContain('درب کمد');

    // Legitimate design label without PII remains intact
    const cleanTpl = await service.createStudioTemplate(
      {
        code: 'PII-CLEAN-2',
        nameFa: 'قالب کلاسیک شیراز',
        level: 'USER_PERSONAL',
        category: 'DOOR_STYLE',
        payload: {
          studioRow: {
            ...row,
            label: 'درب کلاسیک شیراز پلی‌اورتان مات',
          },
        },
      },
      { userId: 'u-staff-1', role: Role.STAFF },
    );
    expect((cleanTpl.payload as any).studioRow.label).toBe('درب کلاسیک شیراز پلی‌اورتان مات');
  });
});
