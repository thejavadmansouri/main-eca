import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { IntakeStage, Prisma, Role } from '@prisma/client';
import request from 'supertest';
import { AppExceptionFilter } from '../common/filters/app-exception.filter';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { RolesGuard } from '../auth/roles.guard';
import { PostingService } from '../vouchers/posting.service';
import { convertMoney } from '../common/money';
import { MaintenanceReminderService } from './maintenance-reminder.service';
import { SheetReceiptsService } from './sheet-receipts.service';
import { WoodIndustryController } from './wood-industry.controller';
import { WoodIndustryService } from './wood-industry.service';
import { WorkshopCollaborationService } from './workshop-collaboration.service';
import { WorkshopPackingService } from './workshop-packing.service';
import { WorkshopPaintService } from './workshop-paint.service';
import { WorkshopSheetDeliveriesService } from './workshop-sheet-deliveries.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
import { WorkshopVeneerService } from './workshop-veneer.service';

type Row = Record<string, any>;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

function makeInMemoryPrisma(storedUnit: 'RIAL' | 'TOMAN' = 'RIAL') {
  const orders = new Map<string, Row>();
  const items = new Map<string, Row>();
  const machines = new Map<string, Row>([
    ['m1', { id: 'm1', code: 'CNC-01', name: 'CNC 1', stationCode: 'CNC', status: 'ACTIVE' }],
  ]);
  const leads = new Map<string, Row>();
  const customers = new Map<string, Row>([
    ['cust-1', { id: 'cust-1', firstName: 'علی', lastName: 'رضایی', phones: [{ phone: '09121112233' }] }],
  ]);
  const workstations = [
    { id: 'ws-saw', code: 'SAW', name: 'اره', isActive: true, assignedUserId: null },
    { id: 'ws-cnc', code: 'CNC', name: 'CNC', isActive: true, assignedUserId: null },
  ];
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}-${++seq}`;

  const hydrateOrder = (ord: Row, include?: any) => {
    const out = clone(ord);
    if (include?.cuttingListItems) {
      out.cuttingListItems = Array.from(items.values())
        .filter((it) => it.productionOrderId === ord.id)
        .map(clone);
    }
    if (include?.product) out.product = { id: ord.productId ?? 'prod-1', name: 'محصول', sku: 'SKU-1' };
    if (include?.customer) out.customer = customers.get(ord.customerId) ?? null;
    if (include?.referrer) out.referrer = null;
    return out;
  };

  let settingsUnit = storedUnit;

  const prisma: any = {
    orders,
    items,
    leads,
    setStoredUnit: (u: 'RIAL' | 'TOMAN') => {
      settingsUnit = u;
    },
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(prisma),
    $executeRaw: async () => 1,
    $queryRaw: async (strings: TemplateStringsArray, ...values: any[]) => {
      const sql = strings.join(' ');
      if (sql.includes('UPDATE "ProductionOrder"') && sql.includes('"lastPieceNumber"')) {
        const add = Number(values[0]);
        const orderId = String(values[1]);
        const order = orders.get(orderId);
        if (!order) return [];
        order.lastPieceNumber = (order.lastPieceNumber || 0) + add;
        return [{ lastPieceNumber: order.lastPieceNumber }];
      }
      return [];
    },
    shopSettings: {
      findUnique: async () => ({ storedUnit: settingsUnit }),
    },
    user: {
      findUnique: async () => null,
      findMany: async () => [],
    },
    customer: {
      findUnique: async ({ where }: any) => {
        const c = customers.get(where.id);
        return c ? clone(c) : null;
      },
      create: async ({ data }: any) => {
        const c = { id: nextId('cust'), ...clone(data), phones: data.phones?.create ?? [] };
        customers.set(c.id, c);
        return clone(c);
      },
    },
    customerPhone: {
      findFirst: async ({ where }: any) => {
        for (const c of customers.values()) {
          if ((c.phones || []).some((p: any) => p.phone === where.phone)) {
            return { phone: where.phone, customer: clone(c) };
          }
        }
        return null;
      },
    },
    product: {
      findFirst: async () => null,
      create: async ({ data }: any) => ({ id: nextId('prod'), ...data }),
    },
    billOfMaterials: {
      findUnique: async () => null,
      findFirst: async () => null,
      create: async ({ data }: any) => ({ id: nextId('bom'), ...data }),
    },
    warehouse: { findFirst: async () => null },
    workstation: {
      findMany: async () => clone(workstations),
      findFirst: async () => clone(workstations[0]),
    },
    inventory: { groupBy: async () => [] },
    productShortage: { findMany: async () => [], upsert: async () => ({}), updateMany: async () => ({}) },
    machine: {
      findMany: async ({ where }: any = {}) => {
        let list = Array.from(machines.values());
        if (where?.id?.in) list = list.filter((m) => where.id.in.includes(m.id));
        if (where?.status?.not) list = list.filter((m) => m.status !== where.status.not);
        return list.map(clone);
      },
    },
    crmLead: {
      create: async ({ data }: any) => {
        const lead = { id: nextId('lead'), ...clone(data) };
        leads.set(lead.id, lead);
        return clone(lead);
      },
      findFirst: async ({ where }: any) => {
        const needle = where?.OR?.[0]?.notes?.contains;
        const found = Array.from(leads.values()).find((l) => !needle || String(l.notes || '').includes(needle));
        return found ? clone(found) : null;
      },
      findUnique: async ({ where }: any) => {
        const l = leads.get(where.id);
        return l ? clone(l) : null;
      },
      update: async ({ where, data }: any) => {
        const l = leads.get(where.id);
        if (l) Object.assign(l, clone(data));
        return l ? clone(l) : null;
      },
    },
    crmLeadActivity: { create: async () => ({}) },
    productionOrder: {
      findMany: async ({ where, include }: any = {}) => {
        let list = Array.from(orders.values());
        if (where?.code?.startsWith) list = list.filter((o) => String(o.code).startsWith(where.code.startsWith));
        return list.map((o) => hydrateOrder(o, include));
      },
      findUnique: async ({ where, include }: any) => {
        const o = where.id
          ? orders.get(where.id)
          : where.clientRequestId
            ? Array.from(orders.values()).find((ord) => ord.clientRequestId === where.clientRequestId)
            : null;
        return o ? hydrateOrder(o, include) : null;
      },
      findFirst: async ({ where }: any) => {
        const needle = where?.notes?.contains;
        const found = Array.from(orders.values()).find((o) => (!needle || String(o.notes || '').includes(needle)) && (!where?.code || o.code === where.code));
        return found ? clone(found) : null;
      },
      create: async ({ data }: any) => {
        if (data.clientRequestId) {
          const dup = Array.from(orders.values()).find((o) => o.clientRequestId === data.clientRequestId);
          if (dup) {
            throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
              code: 'P2002',
              clientVersion: '6.19.3',
              meta: { target: ['clientRequestId'] },
            });
          }
        }
        const { cuttingListItems, ...rest } = data;
        const order: Row = {
          id: nextId('ord'),
          lastPieceNumber: 0,
          customRoute: [],
          createdAt: new Date(),
          ...clone(rest),
        };
        orders.set(order.id, order);
        if (Array.isArray(cuttingListItems?.create)) {
          for (const row of cuttingListItems.create) {
            const item: Row = {
              id: nextId('part'),
              productionOrderId: order.id,
              completedStations: [],
              createdAt: new Date(),
              ...clone(row),
            };
            items.set(item.id, item);
          }
        }
        return clone(order);
      },
      update: async ({ where, data, include }: any) => {
        const order = orders.get(where.id);
        if (!order) throw new Error('order not found');
        const { cuttingListItems, ...rest } = data;
        Object.assign(order, clone(rest));
        if (Array.isArray(cuttingListItems?.create)) {
          for (const row of cuttingListItems.create) {
            const item: Row = {
              id: nextId('part'),
              productionOrderId: order.id,
              completedStations: [],
              createdAt: new Date(),
              ...clone(row),
            };
            items.set(item.id, item);
          }
        }
        return hydrateOrder(order, include);
      },
    },
    cuttingListItem: {
      create: async ({ data }: any) => {
        const item: Row = { id: nextId('part'), completedStations: [], createdAt: new Date(), ...clone(data) };
        items.set(item.id, item);
        return clone(item);
      },
      findUnique: async ({ where, include }: any) => {
        const found = Array.from(items.values()).find((it) => (where.id ? it.id === where.id : it.barcode === where.barcode));
        if (!found) return null;
        const out = clone(found);
        if (include?.productionOrder) out.productionOrder = clone(orders.get(found.productionOrderId));
        return out;
      },
      findFirst: async () => null,
      findMany: async ({ where }: any = {}) => {
        let list = Array.from(items.values());
        if (where?.productionOrderId) list = list.filter((it) => it.productionOrderId === where.productionOrderId);
        return list.map(clone);
      },
      update: async ({ where, data }: any) => {
        const it = items.get(where.id);
        if (!it) throw new Error(`cuttingListItem not found: ${where.id}`);
        Object.assign(it, clone(data));
        return clone(it);
      },
    },
    productionScanLog: { create: async ({ data }: any) => data },
    staffNotification: { create: async () => ({}), createMany: async () => ({}) },
  };
  return prisma;
}

describe('Gate 2 Empirical Probes: WoodIndustryService Anti-Spoofing, Idempotency & Currency', () => {
  let prisma: any;
  let app: INestApplication;
  let service: WoodIndustryService;
  const userRef = { current: { userId: 'u-mgr', username: 'mgr', fullName: 'مدیر', role: Role.MANAGER } };

  beforeEach(async () => {
    prisma = makeInMemoryPrisma('RIAL');
    const moduleRef = await Test.createTestingModule({
      controllers: [WoodIndustryController],
      providers: [
        WoodIndustryService,
        { provide: PrismaService, useValue: prisma },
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
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    app.useGlobalFilters(new AppExceptionFilter());
    app.use((req: any, _res: any, next: () => void) => {
      req.user = userRef.current;
      next();
    });
    await app.init();
    service = moduleRef.get(WoodIndustryService);
  });

  afterEach(async () => {
    await app.close();
  });

  it('rejects/downgrades mixed-case tech_approved, PRODUCTION_READY, approvedVersion=99, machineProfileId=m1, depthMm=-5 and depthMm >= thicknessMm', async () => {
    const res = await request(app.getHttpServer())
      .post('/wood-industry/orders')
      .send({
        customerId: 'cust-1',
        customRoute: ['SAW', 'CNC'],
        initialMaterials: { technicalReadinessStatus: 'READY_DESIGN', productType: 'DOOR' },
        cuttingRows: [
          {
            partName: 'درب با عمق منفی و جعل',
            materialType: 'MDF 16',
            lengthMm: 720,
            widthMm: 400,
            thicknessMm: 16,
            quantity: 1,
            designSnapshot: {
              templateCode: 'KD-1',
              templateVersion: '1.0.0',
              partKey: 'p-neg',
              geometry: { widthMm: 400, heightMm: 720 },
              cncOps: [
                {
                  id: 'op-neg',
                  label: 'شیار منفی',
                  type: 'GROOVE',
                  depthMm: -5,
                  depthSource: 'tech_approved',
                  toolFamily: 'V_BIT',
                  machineProfileId: 'm1',
                  approvedVersion: 99,
                  approvedBy: 'evil',
                  approvedAt: '2026-01-01T00:00:00Z',
                },
                {
                  id: 'op-deep',
                  label: 'شیار عمیق مساوی ضخامت',
                  type: 'GROOVE',
                  depthMm: 16,
                  depthSource: 'Tech_Approved',
                  toolFamily: 'END_MILL',
                  machineProfileId: 'm1',
                  approvedVersion: 99,
                },
              ],
              readiness: {
                design: 'DESIGN_READY',
                production: 'PRODUCTION_READY',
                issues: [],
              },
            },
          },
        ],
      })
      .expect(201);

    const item = (Array.from(prisma.items.values()) as Row[]).find(
      (i) => i.productionOrderId === res.body.id,
    )!;
    expect(item.designSnapshot.readiness.production).toBe('DESIGN_READY');
    expect(item.designSnapshot.cncOps[0].depthSource).toBe('UNSET');
    expect(item.designSnapshot.cncOps[0].approvedVersion).toBeUndefined();
    expect(item.designSnapshot.cncOps[0].machineProfileId).toBeUndefined();
    expect(item.designSnapshot.cncOps[0].approvedBy).toBeUndefined();
    expect(item.designSnapshot.cncOps[1].depthSource).toBe('SUGGESTED');
    expect(item.designSnapshot.cncOps[1].approvedVersion).toBeUndefined();
    expect(item.designSnapshot.cncOps[1].machineProfileId).toBeUndefined();

    const blockerCodes = (item.designSnapshot.readiness.issues as any[]).map((i) => i.code);
    expect(blockerCodes).toContain('CNC_DEPTH_UNSET');
    expect(blockerCodes).toContain('DEPTH_EXCEEDS_THICKNESS');
    expect(blockerCodes).toContain('CNC_DEPTH_NOT_TECH_APPROVED');
    expect(blockerCodes).toContain('MACHINE_PROFILE_UNCONFIRMED');

    // CNC approval rejects negative depth and depth >= thicknessMm
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${res.body.id}/cnc-approval`)
      .send({
        items: [{ cuttingItemId: item.id, ops: [{ opId: 'op-neg', depthMm: -5, toolFamily: 'V_BIT', machineProfileId: 'm1' }] }],
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${res.body.id}/cnc-approval`)
      .send({
        items: [{ cuttingItemId: item.id, ops: [{ opId: 'op-deep', depthMm: 16, toolFamily: 'END_MILL', machineProfileId: 'm1' }] }],
      })
      .expect(400);
  });

  it('handles concurrent duplicate clientRequestId retries idempotently via Promise.all without creating two orders', async () => {
    const reqId = '44444444-4444-4444-8444-444444444444';
    const dto = {
      clientRequestId: reqId,
      customerId: 'cust-1',
      projectTitle: 'تست همزمانی',
      productType: 'CABINET',
    };

    const [first, second, third] = await Promise.all([
      service.createWoodProductionOrder(dto),
      service.createWoodProductionOrder(dto),
      service.createWoodProductionOrder(dto),
    ]);

    expect(first.id).toBe(second.id);
    expect(second.id).toBe(third.id);
    expect(prisma.orders.size).toBe(1);
  });

  it('enforces deterministic RIAL vs TOMAN rounding boundaries in convertMoney and designer promotion', async () => {
    expect(convertMoney(15, 'RIAL', 'TOMAN')).toBe(2);
    expect(convertMoney(14, 'RIAL', 'TOMAN')).toBe(1);
    expect(convertMoney(5, 'RIAL', 'TOMAN')).toBe(1);
    expect(convertMoney(4, 'RIAL', 'TOMAN')).toBe(0);
    expect(convertMoney(15, 'TOMAN', 'RIAL')).toBe(150);

    prisma.setStoredUnit('TOMAN');
    const created = await service.createDesignerOrder({
      clientName: 'سارا',
      clientPhone: '09123334455',
      projectTitle: 'تست گرد کردن',
      currencyUnit: 'RIAL',
      estimatedBudget: 155,
      salePrice: 155,
      depositRequired: 55,
      parts: [{ name: 'درب', lengthMm: 720, widthMm: 400, quantity: 1 }],
    });
    const promoted = await service.promoteDesignerOrderToProduction(created.code);
    expect(promoted.storedUnit).toBe('TOMAN');
    expect(promoted.salePrice).toBe(16); // Math.round(155/10)
    expect(promoted.depositRequired).toBe(6); // Math.round(55/10)
  });
});
