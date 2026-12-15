import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { IntakeStage, Role } from '@prisma/client';
import request from 'supertest';
import { JwtStrategy } from '../auth/jwt.strategy';
import { RolesGuard } from '../auth/roles.guard';
import { AppExceptionFilter } from '../common/filters/app-exception.filter';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { PostingService } from '../vouchers/posting.service';
import { WorkshopCollaborationService } from './workshop-collaboration.service';
import { WorkshopPackingService } from './workshop-packing.service';
import { WorkshopPaintService } from './workshop-paint.service';
import { WorkshopSheetDeliveriesService } from './workshop-sheet-deliveries.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
import { WorkshopVeneerService } from './workshop-veneer.service';
import { MaintenanceReminderService } from './maintenance-reminder.service';
import { SheetReceiptsService } from './sheet-receipts.service';
import { WoodIndustryController } from './wood-industry.controller';
import { WoodIndustryService } from './wood-industry.service';

type Row = Record<string, any>;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

function createInMemoryCncPrisma() {
  const orders = new Map<string, Row>();
  const items = new Map<string, Row>();
  const machines = new Map<string, Row>();
  const users = new Map<string, Row>();
  const scanLogs: Row[] = [];
  const handoverLogs: Row[] = [];
  const customers = new Map<string, Row>([
    ['cust-1', { id: 'cust-1', firstName: 'مسعود', lastName: 'احمدی', phones: [] }],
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
        .map((it) => clone(it));
    }
    if (include?.product) out.product = { id: ord.productId ?? 'prod-1', name: 'درب CNC', sku: 'SKU-1' };
    if (include?.customer) out.customer = customers.get(ord.customerId) ?? null;
    if (include?.referrer) out.referrer = null;
    if (include?.installationOrders) out.installationOrders = [];
    if (include?.stageUpdates) out.stageUpdates = [];
    if (include?.scanLogs) out.scanLogs = [];
    if (include?.contract) out.contract = null;
    return out;
  };

  const prisma: any = {
    orders,
    items,
    machines,
    users,
    scanLogs,
    handoverLogs,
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
      if (sql.includes('SELECT status, "actualMinutes"')) {
        const orderId = String(values[0]);
        const o = orders.get(orderId);
        return o ? [clone(o)] : [];
      }
      if (sql.includes('SELECT * FROM "CuttingListItem"')) {
        const partId = String(values[0]);
        const it = items.get(partId);
        return it ? [clone(it)] : [];
      }
      return [];
    },
    user: {
      findUnique: async ({ where }: any) => {
        const u = users.get(where.id);
        return u ? clone(u) : null;
      },
    },
    customer: {
      findUnique: async ({ where }: any) => {
        const c = customers.get(where.id);
        return c ? clone(c) : null;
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
    warehouse: {
      findFirst: async () => null,
    },
    workstation: {
      findMany: async () => clone(workstations),
      findFirst: async () => clone(workstations[0]),
    },
    inventory: {
      groupBy: async () => [],
    },
    productShortage: {
      findMany: async () => [],
      upsert: async () => ({}),
      updateMany: async () => ({}),
    },
    machine: {
      findMany: async ({ where }: any = {}) => {
        let list = Array.from(machines.values());
        if (where?.id?.in) {
          list = list.filter((m) => where.id.in.includes(m.id));
        }
        if (where?.status?.not) {
          list = list.filter((m) => m.status !== where.status.not);
        }
        return list.sort((a, b) => String(a.code).localeCompare(String(b.code))).map(clone);
      },
    },
    productionOrder: {
      findMany: async ({ where, include }: any = {}) => {
        let list = Array.from(orders.values());
        if (where?.status) {
          list = list.filter((o) => o.status === where.status);
        }
        if (where?.code?.startsWith) {
          list = list.filter((o) => String(o.code).startsWith(where.code.startsWith));
        }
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
        const found = Array.from(orders.values()).find((o) => !where?.code || o.code === where.code);
        return found ? clone(found) : null;
      },
      create: async ({ data }: any) => {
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
        const item: Row = {
          id: nextId('part'),
          completedStations: [],
          createdAt: new Date(),
          ...clone(data),
        };
        items.set(item.id, item);
        return clone(item);
      },
      findUnique: async ({ where, include }: any) => {
        const found = Array.from(items.values()).find((it) =>
          where.id ? it.id === where.id : it.barcode === where.barcode,
        );
        if (!found) return null;
        const out = clone(found);
        if (include?.productionOrder) {
          const ord = orders.get(found.productionOrderId);
          out.productionOrder = ord ? clone(ord) : null;
        }
        return out;
      },
      findFirst: async ({ where }: any) => {
        const found = Array.from(items.values()).find((it) => {
          if (where?.pieceBarcodes?.has) {
            return Array.isArray(it.pieceBarcodes) && it.pieceBarcodes.includes(where.pieceBarcodes.has);
          }
          return false;
        });
        if (!found) return null;
        const out = clone(found);
        const ord = orders.get(found.productionOrderId);
        out.productionOrder = ord ? clone(ord) : null;
        return out;
      },
      findMany: async ({ where }: any = {}) => {
        let list = Array.from(items.values());
        if (where?.productionOrderId) {
          list = list.filter((it) => it.productionOrderId === where.productionOrderId);
        }
        return list.map(clone);
      },
      update: async ({ where, data }: any) => {
        const it = items.get(where.id);
        if (!it) throw new Error('item not found');
        Object.assign(it, clone(data));
        const out = clone(it);
        const ord = orders.get(it.productionOrderId);
        out.productionOrder = ord ? clone(ord) : null;
        return out;
      },
    },
    productionScanLog: {
      create: async ({ data }: any) => {
        const row = { id: nextId('scan'), ...clone(data) };
        scanLogs.push(row);
        return row;
      },
    },
    stationHandoverLog: {
      findFirst: async () => null,
      create: async ({ data }: any) => {
        const row = { id: nextId('ho'), ...clone(data) };
        handoverLogs.push(row);
        return row;
      },
    },
    staffNotification: {
      create: async () => ({}),
      createMany: async () => ({}),
    },
  };

  return prisma;
}

async function createTestHttpApp(
  prisma: any,
  userRef: { current: { userId: string; username?: string; fullName?: string; role: Role } },
): Promise<{ app: INestApplication; service: WoodIndustryService }> {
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

  const app = moduleRef.createNestApplication();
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

  return { app, service: moduleRef.get(WoodIndustryService) };
}

describe('CNC Technical Approval Gate (review + approval + readiness)', () => {
  let prisma: {
    orders: Map<string, Row>;
    items: Map<string, Row>;
    machines: Map<string, Row>;
    users: Map<string, Row>;
    scanLogs: Row[];
    handoverLogs: Row[];
    productionOrder: { update: (args: any) => Promise<Row> };
  };
  let app: INestApplication;
  let service: WoodIndustryService;
  const userRef: { current: { userId: string; username?: string; fullName?: string; role: Role } } = {
    current: {
      userId: 'u-mgr',
      username: 'tech_mgr',
      fullName: 'مهندس تقوی',
      role: Role.MANAGER,
    },
  };

  beforeEach(async () => {
    prisma = createInMemoryCncPrisma();
    prisma.machines.set('mch-cnc-1', {
      id: 'mch-cnc-1',
      code: 'CNC-01',
      name: 'سی‌ان‌سی بیسه ۱',
      stationCode: 'CNC',
      status: 'ACTIVE',
    });
    prisma.machines.set('mch-cnc-2', {
      id: 'mch-cnc-2',
      code: 'CNC-02',
      name: 'سی‌ان‌سی نستینگ ۲',
      stationCode: 'CNC_DRILLING',
      status: 'ACTIVE',
    });
    prisma.machines.set('mch-saw-1', {
      id: 'mch-saw-1',
      code: 'SAW-01',
      name: 'پانل‌بر ۱',
      stationCode: 'SAW',
      status: 'ACTIVE',
    });
    prisma.machines.set('mch-cnc-retired', {
      id: 'mch-cnc-retired',
      code: 'CNC-OLD',
      name: 'سی‌ان‌سی قدیمی',
      stationCode: 'CNC',
      status: 'RETIRED',
    });
    prisma.users.set('u-admin', {
      id: 'u-admin',
      username: 'admin',
      fullName: 'مدیر کل فنی',
      role: Role.ADMIN,
    });
    userRef.current = {
      userId: 'u-mgr',
      username: 'tech_mgr',
      fullName: 'مهندس تقوی',
      role: Role.MANAGER,
    };
    const built = await createTestHttpApp(prisma, userRef);
    app = built.app;
    service = built.service;
  });

  afterEach(async () => {
    await app.close();
  });

  async function seedImportedAndPlainOrder(opts?: { status?: string; intakeStage?: IntakeStage }) {
    const order = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      customRoute: ['SAW', 'CNC'],
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN', productType: 'CABINET' },
      cuttingRows: [
        {
          partName: 'درب شیکر وارداتی',
          materialType: 'ام‌دی‌اف خام ۱۶ میل',
          lengthMm: 720,
          widthMm: 400,
          thicknessMm: 16,
          quantity: 2,
          designSnapshot: {
            templateCode: 'IMPORT-DXF',
            templateVersion: '1.0.0',
            paramsSignature: 'SIG-IMP-1',
            partKey: 'door-shaker',
            partName: 'درب شیکر وارداتی',
            geometry: { widthMm: 400, heightMm: 720 },
            cncOps: [
              {
                opId: 'op-groove-1',
                label: 'شیار قاب رو',
                type: 'GROOVE',
                depthMm: 5,
                depthSource: 'SOURCE_FILE',
                toolFamily: null,
                machineProfileId: null,
                approvedBy: null,
                approvedAt: null,
              },
              {
                id: 'op-profile-2',
                label: 'برش محیطی پروفیل',
                type: 'PROFILE',
                depthMm: null,
                depthSource: 'UNSET',
                toolFamily: null,
                machineProfileId: null,
                approvedBy: null,
                approvedAt: null,
              },
            ],
            // کلاینت به اشتباه PRODUCTION_READY فرستاده — سرور باید به DESIGN_READY پایین بیاورد
            readiness: {
              design: 'DESIGN_READY',
              production: 'PRODUCTION_READY',
              issues: [],
            },
          },
        },
        {
          partName: 'یونیت بدون CNC',
          materialType: 'ام‌دی‌اف سفید ۱۶ میل',
          lengthMm: 700,
          widthMm: 500,
          thicknessMm: 16,
          quantity: 1,
          designSnapshot: {
            templateCode: 'KD-PLAIN',
            templateVersion: '1.0.0',
            partKey: 'side-plain',
            geometry: { widthMm: 500, heightMm: 700 },
            cncOps: [],
          },
        },
      ],
    });

    if (opts?.status) {
      await prisma.productionOrder.update({
        where: { id: order.id },
        data: {
          status: opts.status,
          ...(opts.intakeStage ? { intakeStage: opts.intakeStage } : {}),
        },
      });
    }

    const allItems: Row[] = Array.from(prisma.items.values()).filter(
      (i: Row) => i.productionOrderId === order.id,
    );
    return {
      order,
      cncItem: allItems.find((i: Row) => i.partName === 'درب شیکر وارداتی')!,
      plainItem: allItems.find((i: Row) => i.partName === 'یونیت بدون CNC')!,
    };
  }

  it('stores imported SOURCE_FILE/UNSET ops downgraded, blocks CNC scan before approval, and passes assertCncDesignReady after approval', async () => {
    const { order, cncItem } = await seedImportedAndPlainOrder({ status: 'IN_PROGRESS' });

    // 1. buildCuttingRow باید readiness.production را به DESIGN_READY پایین آورده باشد
    expect((cncItem.designSnapshot as any).readiness.production).toBe('DESIGN_READY');
    expect((cncItem.designSnapshot as any).readiness.issues.length).toBeGreaterThan(0);

    // 2. پیش از تأیید فنی، اسکن در CNC مسدود می‌شود
    await expect(
      service.processShopFloorScan({
        barcode: cncItem.pieceBarcodes[0],
        stationCode: 'CNC',
        operatorName: 'اپراتور CNC',
      }),
    ).rejects.toMatchObject({ response: { error: 'CNC_PROFILE_NOT_APPROVED' } });

    // 3. cncPendingApprovalCount در همه پاسخ‌های سفارش برابر ۱ است
    const listRes = await request(app.getHttpServer()).get('/wood-industry/orders').expect(200);
    expect(listRes.body.find((o: any) => o.id === order.id).cncPendingApprovalCount).toBe(1);

    const detailRes = await request(app.getHttpServer()).get(`/wood-industry/orders/${order.id}`).expect(200);
    expect(detailRes.body.cncPendingApprovalCount).toBe(1);

    // 4. STAFF می‌تواند cnc-review را ببیند و فقط آیتم دارای cncOps و ماشین‌های غیربازنشسته CNC برمی‌گردند
    userRef.current = { userId: 'u-staff', username: 'staff1', fullName: 'اپراتور کارگاه', role: Role.STAFF };
    const reviewRes = await request(app.getHttpServer())
      .get(`/wood-industry/orders/${order.id}/cnc-review`)
      .expect(200);

    expect(reviewRes.body.cncPendingApprovalCount).toBe(1);
    expect(reviewRes.body.items).toHaveLength(1);
    expect(reviewRes.body.items[0]).toMatchObject({
      cuttingItemId: cncItem.id,
      partName: 'درب شیکر وارداتی',
      pieceBarcodes: cncItem.pieceBarcodes,
      thicknessMm: 16,
      ready: false,
    });
    expect(reviewRes.body.items[0].blockers.length).toBeGreaterThan(0);
    expect(reviewRes.body.items[0].ops).toEqual([
      expect.objectContaining({
        opId: 'op-groove-1',
        type: 'GROOVE',
        depthMm: 5,
        depthSource: 'SOURCE_FILE',
      }),
      expect.objectContaining({
        opId: 'op-profile-2',
        type: 'PROFILE',
        depthMm: null,
        depthSource: 'UNSET',
      }),
    ]);
    expect(reviewRes.body.machines).toEqual([
      { id: 'mch-cnc-1', name: 'سی‌ان‌سی بیسه ۱', code: 'CNC-01' },
      { id: 'mch-cnc-2', name: 'سی‌ان‌سی نستینگ ۲', code: 'CNC-02' },
    ]);

    // 5. STAFF در POST باید 403 بگیرد
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [
              { opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit 90', machineProfileId: 'mch-cnc-1' },
              { opId: 'op-profile-2', depthMm: 16, toolFamily: 'EndMill 8', machineProfileId: 'mch-cnc-2' },
            ],
          },
        ],
      })
      .expect(403);

    // 6. ADMIN / MANAGER تأیید فنی را ثبت می‌کنند (PROFILE با depthMm == thicknessMm مجاز است)
    userRef.current = { userId: 'u-mgr', username: 'tech_mgr', fullName: 'مهندس تقوی', role: Role.MANAGER };
    const approvalRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [
              { opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit 90', machineProfileId: 'mch-cnc-1' },
              { opId: 'op-profile-2', depthMm: 16, toolFamily: 'EndMill 8', machineProfileId: 'mch-cnc-2' },
            ],
          },
        ],
      })
      .expect(201);

    expect(approvalRes.body).toEqual({
      items: [{ cuttingItemId: cncItem.id, ready: true, blockers: [] }],
      cncPendingApprovalCount: 0,
    });

    const savedItem = prisma.items.get(cncItem.id)!;
    expect(savedItem.designSnapshot.readiness.production).toBe('PRODUCTION_READY');
    expect(savedItem.designSnapshot.readiness.issues).toEqual([]);
    expect(savedItem.designSnapshot.cncOps[0]).toMatchObject({
      depthMm: 5,
      toolFamily: 'V-Bit 90',
      machineProfileId: 'mch-cnc-1',
      depthSource: 'TECH_APPROVED',
      approvedBy: 'مهندس تقوی',
      approvedVersion: '1.0.0',
      paramsSignature: 'SIG-IMP-1',
    });
    expect(typeof savedItem.designSnapshot.cncOps[0].approvedAt).toBe('string');

    // 7. cncPendingApprovalCount پس از تأیید در list / detail / cnc-review به ۰ می‌رسد
    const detailAfter = await request(app.getHttpServer()).get(`/wood-industry/orders/${order.id}`).expect(200);
    expect(detailAfter.body.cncPendingApprovalCount).toBe(0);

    const listAfter = await request(app.getHttpServer()).get('/wood-industry/orders').expect(200);
    expect(listAfter.body.find((o: any) => o.id === order.id).cncPendingApprovalCount).toBe(0);

    const reviewAfter = await request(app.getHttpServer())
      .get(`/wood-industry/orders/${order.id}/cnc-review`)
      .expect(200);
    expect(reviewAfter.body.cncPendingApprovalCount).toBe(0);
    expect(reviewAfter.body.items[0].ready).toBe(true);
    expect(reviewAfter.body.items[0].blockers).toEqual([]);

    // 8. اکنون assertCncDesignReady در اسکن CNC و تحویل ایستگاهی عبور می‌کند
    const scanOk = await service.processShopFloorScan({
      barcode: cncItem.pieceBarcodes[0],
      stationCode: 'CNC',
      operatorName: 'اپراتور CNC',
    });
    expect(scanOk.isSuccess).toBe(true);

    const handoverOk = await service.processStationHandover(
      {
        productionOrderId: order.id,
        partId: cncItem.id,
        pieceIndex: 2,
        fromStationCode: 'SAW',
        toStationCode: 'CNC',
      } as any,
      { userId: 'u-op', username: 'op1', fullName: 'رضا', role: 'STAFF' },
    );
    expect(handoverOk).toBeTruthy();
  });

  it('tracks cncPendingApprovalCount on pending-release orders and updates when approved', async () => {
    const { order, cncItem } = await seedImportedAndPlainOrder({
      status: 'DRAFT',
      intakeStage: IntakeStage.CONFIRMED,
    });

    const pendingBefore = await request(app.getHttpServer())
      .get('/wood-industry/orders/pending-release')
      .expect(200);
    expect(pendingBefore.body.find((o: any) => o.id === order.id).cncPendingApprovalCount).toBe(1);

    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [
              { opId: 'op-groove-1', depthMm: 6, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' },
              { opId: 'op-profile-2', depthMm: 16, toolFamily: 'EndMill', machineProfileId: 'mch-cnc-1' },
            ],
          },
        ],
      })
      .expect(201);

    const pendingAfter = await request(app.getHttpServer())
      .get('/wood-industry/orders/pending-release')
      .expect(200);
    expect(pendingAfter.body.find((o: any) => o.id === order.id).cncPendingApprovalCount).toBe(0);
  });

  it('rejects extra/unwhitelisted approvedBy field in body with 400 and resolves approvedBy from req.user', async () => {
    const { order, cncItem } = await seedImportedAndPlainOrder({ status: 'IN_PROGRESS' });

    // approvedBy در بدنهٔ اصلی -> 400
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        approvedBy: 'جاعل',
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [{ opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(400);

    // approvedBy درون op -> 400
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [
              {
                opId: 'op-groove-1',
                depthMm: 5,
                toolFamily: 'V-Bit',
                machineProfileId: 'mch-cnc-1',
                approvedBy: 'جاعل',
              },
            ],
          },
        ],
      })
      .expect(400);

    // کاربر ADMIN بدون fullName روی req.user از جدول User خوانده می‌شود
    userRef.current = { userId: 'u-admin', role: Role.ADMIN };
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [
              { opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' },
              { opId: 'op-profile-2', depthMm: 16, toolFamily: 'EndMill', machineProfileId: 'mch-cnc-1' },
            ],
          },
        ],
      })
      .expect(201);

    expect(prisma.items.get(cncItem.id)!.designSnapshot.cncOps[0].approvedBy).toBe('مدیر کل فنی');
  });

  it('returns 400 for wrong cuttingItemId, wrong opId, depth >= thicknessMm (non-PROFILE), missing or retired machine', async () => {
    const { order, cncItem, plainItem } = await seedImportedAndPlainOrder({ status: 'IN_PROGRESS' });
    const otherOrder = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      customRoute: ['CNC'],
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
      cuttingRows: [
        {
          partName: 'قطعه سفارش دیگر',
          materialType: 'MDF',
          lengthMm: 500,
          widthMm: 300,
          thicknessMm: 16,
          quantity: 1,
          designSnapshot: {
            templateCode: 'T1',
            templateVersion: '1.0.0',
            partKey: 'p1',
            geometry: { widthMm: 300, heightMm: 500 },
            cncOps: [{ id: 'other-op', label: 'شیار', type: 'GROOVE', depthMm: null, depthSource: 'UNSET' }],
          },
        },
      ],
    });
    const otherItem = Array.from(prisma.items.values()).find(
      (i: Row) => i.productionOrderId === otherOrder.id,
    )!;

    // 1. cuttingItemId متعلق به سفارش دیگر -> 400
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: otherItem.id,
            ops: [{ opId: 'other-op', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(400);

    // 2. cuttingItemId نامعتبر -> 400
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: 'non-existent-item',
            ops: [{ opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(400);

    // 3. آیتم بدون cncOps -> 400
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: plainItem.id,
            ops: [{ opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(400);

    // 4. opId نامعتبر -> 400
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [{ opId: 'wrong-op-id', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(400);

    // 5. depth >= thicknessMm برای عملیات غیر PROFILE -> 400
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [{ opId: 'op-groove-1', depthMm: 16, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(400);

    // 6. depth <= 0 -> 400
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [{ opId: 'op-groove-1', depthMm: 0, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(400);

    // 7. دستگاه ناموجود -> 400
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [{ opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-missing' }],
          },
        ],
      })
      .expect(400);

    // 8. دستگاه بازنشسته (RETIRED) -> 400
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [{ opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-retired' }],
          },
        ],
      })
      .expect(400);

    // 9. سفارش ناموجود -> 404
    await request(app.getHttpServer())
      .post('/wood-industry/orders/missing-order/cnc-approval')
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [{ opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(404);
  });

  it('does not weaken evaluateCncSnapshotReadiness when snapshot design is BLOCKED, and handles partial op approval', async () => {
    const order = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      customRoute: ['CNC'],
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
      cuttingRows: [
        {
          partName: 'درب با خطای طراحی',
          materialType: 'MDF',
          lengthMm: 700,
          widthMm: 400,
          thicknessMm: 16,
          quantity: 1,
          designSnapshot: {
            templateCode: 'KD-DOOR',
            templateVersion: '1.0.0',
            partKey: 'door',
            geometry: { widthMm: 400, heightMm: 700 },
            cncOps: [
              { id: 'op-1', label: 'شیار ۱', type: 'GROOVE', depthMm: null, depthSource: 'UNSET' },
              { id: 'op-2', label: 'شیار ۲', type: 'GROOVE', depthMm: null, depthSource: 'UNSET' },
            ],
            readiness: {
              design: 'BLOCKED',
              production: 'DESIGN_READY',
              issues: [{ code: 'GROOVE_OUT_OF_BOUNDS', severity: 'blocker', label: 'شیار از لبه خارج شده است.' }],
            },
          },
        },
      ],
    });
    const item = Array.from(prisma.items.values()).find((i: Row) => i.productionOrderId === order.id)!;

    // تأیید فقط یکی از عملیات‌ها: همچنان آماده نیست و هر دو مانع دیده می‌شوند
    const partialRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: item.id,
            ops: [{ opId: 'op-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(201);

    expect(partialRes.body.items[0].ready).toBe(false);
    expect(partialRes.body.cncPendingApprovalCount).toBe(1);

    // تأیید عملیات دوم: چون design === 'BLOCKED' است، همچنان نباید PRODUCTION_READY شود
    const bothRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: item.id,
            ops: [{ opId: 'op-2', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(201);

    expect(bothRes.body.items[0].ready).toBe(false);
    expect(bothRes.body.items[0].blockers.length).toBeGreaterThan(0);
    expect(prisma.items.get(item.id)!.designSnapshot.readiness.production).toBe('DESIGN_READY');
  });

  it('updates cncPendingApprovalCount accurately across multi-item approvals and rejects non-object array entries', async () => {
    const order = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      customRoute: ['CNC'],
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
      cuttingRows: [
        {
          partName: 'پنل اول',
          materialType: 'MDF',
          lengthMm: 700,
          widthMm: 400,
          thicknessMm: 16,
          quantity: 1,
          designSnapshot: {
            templateCode: 'KD-P1',
            templateVersion: '1.0.0',
            partKey: 'p1',
            geometry: { widthMm: 400, heightMm: 700 },
            cncOps: [{ id: 'op-a', label: 'شیار A', type: 'GROOVE', depthMm: 4, depthSource: 'PARAMETRIC' }],
          },
        },
        {
          partName: 'پنل دوم',
          materialType: 'MDF',
          lengthMm: 700,
          widthMm: 400,
          thicknessMm: 16,
          quantity: 1,
          designSnapshot: {
            templateCode: 'KD-P2',
            templateVersion: '1.0.0',
            partKey: 'p2',
            geometry: { widthMm: 400, heightMm: 700 },
            cncOps: [{ id: 'op-b', label: 'سوراخ B', type: 'DRILL', depthMm: null, depthSource: 'UNSET' }],
          },
        },
      ],
    });

    const items = Array.from(prisma.items.values()).filter((i: Row) => i.productionOrderId === order.id);
    const first = items.find((i: Row) => i.partName === 'پنل اول')!;
    const second = items.find((i: Row) => i.partName === 'پنل دوم')!;

    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({ items: [null] })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({ items: [{ cuttingItemId: first.id, ops: [null] }] })
      .expect(400);

    const detailBefore = await request(app.getHttpServer()).get(`/wood-industry/orders/${order.id}`).expect(200);
    expect(detailBefore.body.cncPendingApprovalCount).toBe(2);

    const firstApproval = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: first.id,
            ops: [{ opId: 'op-a', depthMm: 4, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' }],
          },
        ],
      })
      .expect(201);

    expect(firstApproval.body).toEqual({
      items: [{ cuttingItemId: first.id, ready: true, blockers: [] }],
      cncPendingApprovalCount: 1,
    });

    const secondApproval = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: second.id,
            ops: [{ opId: 'op-b', depthMm: 10, toolFamily: 'Drill 5mm', machineProfileId: 'mch-cnc-2' }],
          },
        ],
      })
      .expect(201);

    expect(secondApproval.body).toEqual({
      items: [{ cuttingItemId: second.id, ready: true, blockers: [] }],
      cncPendingApprovalCount: 0,
    });
  });

  it('JwtStrategy.validate selects and returns fullName on req.user', async () => {
    const mockJwtPrisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u-jwt-1',
          username: 'manager1',
          fullName: 'مهندس کریمی',
          role: Role.MANAGER,
          canManageSite: true,
          permissions: [],
          isActive: true,
          activeSessionId: 'sid-1',
        }),
      },
    };
    const strategy = new JwtStrategy(mockJwtPrisma as any);
    const validated = await strategy.validate({ sub: 'u-jwt-1', sid: 'sid-1' });
    expect(validated.fullName).toBe('مهندس کریمی');
    expect(mockJwtPrisma.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ fullName: true }),
      }),
    );
  });

  it('sanitizes and downgrades spoofed TECH_APPROVED / PRODUCTION_READY across createWoodProductionOrder, recordMeasurement, addCuttingItem, and buildCuttingRow', async () => {
    const makeSpoofedSnapshot = (opIdPrefix: string) => ({
      templateCode: 'KD-SHAKER',
      templateVersion: '2.0.0',
      paramsSignature: 'SIG-SPOOF-1',
      partKey: 'door-spoof',
      partName: 'درب جعلی',
      geometry: { widthMm: 400, heightMm: 720 },
      cncOps: [
        {
          id: `${opIdPrefix}-pos`,
          label: 'شیار با عمق مثبت',
          type: 'GROOVE',
          depthMm: 6,
          depthSource: 'TECH_APPROVED',
          toolFamily: 'V_BIT',
          machineProfileId: 'mch-cnc-1',
          approvedBy: 'جاعل کلاینت',
          approvedAt: '2026-01-01T00:00:00.000Z',
          approvedVersion: '2.0.0',
          requiresApproval: false,
        },
        {
          id: `${opIdPrefix}-zero`,
          label: 'پروفیل بدون عمق',
          type: 'PROFILE',
          depthMm: 0,
          depthSource: 'TECH_APPROVED',
          toolFamily: 'END_MILL',
          machineProfileId: 'mch-cnc-1',
          approvedBy: 'جاعل کلاینت',
          approvedAt: '2026-01-01T00:00:00.000Z',
          approvedVersion: '2.0.0',
        },
      ],
      readiness: {
        design: 'DESIGN_READY',
        production: 'TECH_APPROVED',
        issues: [],
      },
    });

    // 1. STAFF attempts to spoof TECH_APPROVED via POST /wood-industry/orders
    userRef.current = { userId: 'u-staff', username: 'staff1', fullName: 'اپراتور', role: Role.STAFF };
    const createRes = await request(app.getHttpServer())
      .post('/wood-industry/orders')
      .send({
        customerId: 'cust-1',
        customRoute: ['SAW', 'CNC'],
        initialMaterials: { technicalReadinessStatus: 'NEEDS_MEASUREMENT', productType: 'DOOR' },
      })
      .expect(201);

    // 2. Spoofed cuttingRows submitted via POST /wood-industry/orders/:id/measurement (recordMeasurement)
    const measurementRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${createRes.body.id}/measurement`)
      .send({
        technicalReadinessStatus: 'READY_DESIGN',
        cuttingRows: [
          {
            partName: 'درب اندازه‌گیری جعلی',
            materialType: 'MDF خام ۱۶ میل',
            lengthMm: 720,
            widthMm: 400,
            thicknessMm: 16,
            quantity: 1,
            designSnapshot: makeSpoofedSnapshot('meas'),
          },
        ],
      })
      .expect(201);

    const measuredItem = Array.from(prisma.items.values()).find(
      (i: Row) => i.productionOrderId === measurementRes.body.id && i.partName === 'درب اندازه‌گیری جعلی',
    )!;
    expect(measuredItem.designSnapshot.readiness.production).toBe('DESIGN_READY');
    expect(measuredItem.designSnapshot.readiness.issues.length).toBeGreaterThan(0);
    expect(measuredItem.designSnapshot.cncOps[0]).toMatchObject({
      id: 'meas-pos',
      depthMm: 6,
      depthSource: 'SUGGESTED',
      toolFamily: 'V_BIT',
    });
    expect(measuredItem.designSnapshot.cncOps[0].approvedBy).toBeUndefined();
    expect(measuredItem.designSnapshot.cncOps[0].approvedAt).toBeUndefined();
    expect(measuredItem.designSnapshot.cncOps[0].approvedVersion).toBeUndefined();
    expect(measuredItem.designSnapshot.cncOps[0].machineProfileId).toBeUndefined();
    expect(measuredItem.designSnapshot.cncOps[0].requiresApproval).toBeUndefined();
    expect(measuredItem.designSnapshot.cncOps[1].depthSource).toBe('UNSET');
    expect(measuredItem.designSnapshot.cncOps[1].approvedBy).toBeUndefined();

    // 3. Spoofed item added via POST /wood-industry/cutting-list (addCuttingItem)
    const addRes = await request(app.getHttpServer())
      .post('/wood-industry/cutting-list')
      .send({
        productionOrderId: createRes.body.id,
        partName: 'درب الحاقی جعلی',
        materialType: 'MDF خام ۱۶ میل',
        lengthMm: 720,
        widthMm: 400,
        thicknessMm: 16,
        quantity: 1,
        designSnapshot: {
          ...makeSpoofedSnapshot('add'),
          readiness: { design: 'DESIGN_READY', production: 'PRODUCTION_READY', issues: [] },
        },
      })
      .expect(201);

    expect(addRes.body.designSnapshot.readiness.production).toBe('DESIGN_READY');
    expect(addRes.body.designSnapshot.cncOps[0].depthSource).toBe('SUGGESTED');
    expect(addRes.body.designSnapshot.cncOps[0].approvedBy).toBeUndefined();
    expect(addRes.body.designSnapshot.cncOps[0].machineProfileId).toBeUndefined();
    expect(addRes.body.designSnapshot.cncOps[1].depthSource).toBe('UNSET');

    // 4. Spoofed item created directly via POST /wood-industry/orders (createWoodProductionOrder)
    const directRes = await request(app.getHttpServer())
      .post('/wood-industry/orders')
      .send({
        customerId: 'cust-1',
        customRoute: ['SAW', 'CNC'],
        initialMaterials: { technicalReadinessStatus: 'READY_DESIGN', productType: 'DOOR' },
        cuttingRows: [
          {
            partName: 'درب مستقیم جعلی',
            materialType: 'MDF خام ۱۶ میل',
            lengthMm: 720,
            widthMm: 400,
            thicknessMm: 16,
            quantity: 1,
            designSnapshot: makeSpoofedSnapshot('ord'),
          },
        ],
      })
      .expect(201);

    await prisma.productionOrder.update({
      where: { id: directRes.body.id },
      data: { status: 'IN_PROGRESS' },
    });

    const directItem = Array.from(prisma.items.values()).find(
      (i: Row) => i.productionOrderId === directRes.body.id,
    )!;
    expect(directItem.designSnapshot.readiness.production).toBe('DESIGN_READY');
    expect(directItem.designSnapshot.cncOps[0].depthSource).toBe('SUGGESTED');
    expect(directItem.designSnapshot.cncOps[0].approvedBy).toBeUndefined();
    expect(directItem.designSnapshot.cncOps[0].approvedAt).toBeUndefined();
    expect(directItem.designSnapshot.cncOps[0].approvedVersion).toBeUndefined();
    expect(directItem.designSnapshot.cncOps[0].machineProfileId).toBeUndefined();
    expect(directItem.designSnapshot.cncOps[1].depthSource).toBe('UNSET');

    // 5. Direct call to buildCuttingRow also sanitizes TECH_APPROVED
    const builtRow = (service as any).buildCuttingRow(
      {
        partName: 'قطعه مستقیم',
        materialType: 'MDF',
        lengthMm: 500,
        widthMm: 300,
        thicknessMm: 16,
        quantity: 1,
        designSnapshot: makeSpoofedSnapshot('row'),
      },
      `${directRes.body.code}-R99`,
      'CNC',
    );
    expect((builtRow.designSnapshot as any).readiness.production).toBe('DESIGN_READY');
    expect((builtRow.designSnapshot as any).cncOps[0].depthSource).toBe('SUGGESTED');
    expect((builtRow.designSnapshot as any).cncOps[0].approvedBy).toBeUndefined();
    expect((builtRow.designSnapshot as any).cncOps[1].depthSource).toBe('UNSET');

    // 6. CNC scan is blocked until ADMIN/MANAGER approves via POST /wood-industry/orders/:id/cnc-approval
    await expect(
      service.processShopFloorScan({
        barcode: directItem.pieceBarcodes[0],
        stationCode: 'CNC',
        operatorName: 'اپراتور CNC',
      }),
    ).rejects.toMatchObject({ response: { error: 'CNC_PROFILE_NOT_APPROVED' } });

    userRef.current = { userId: 'u-mgr', username: 'tech_mgr', fullName: 'مهندس تقوی', role: Role.MANAGER };
    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${directRes.body.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: directItem.id,
            ops: [
              { opId: 'ord-pos', depthMm: 6, toolFamily: 'V_BIT', machineProfileId: 'mch-cnc-1' },
              { opId: 'ord-zero', depthMm: 16, toolFamily: 'END_MILL', machineProfileId: 'mch-cnc-1' },
            ],
          },
        ],
      })
      .expect(201);

    const savedApproved = prisma.items.get(directItem.id)!;
    expect(savedApproved.designSnapshot.readiness.production).toBe('PRODUCTION_READY');
    expect(savedApproved.designSnapshot.cncOps[0].depthSource).toBe('TECH_APPROVED');
    expect(savedApproved.designSnapshot.cncOps[0].approvedBy).toBe('مهندس تقوی');

    const scanOk = await service.processShopFloorScan({
      barcode: directItem.pieceBarcodes[0],
      stationCode: 'CNC',
      operatorName: 'اپراتور CNC',
    });
    expect(scanOk.isSuccess).toBe(true);
  });

  it('BUG-03a: blocks authorize-production when cncPendingApprovalCount > 0 and releases once approved', async () => {
    const { order, cncItem } = await seedImportedAndPlainOrder({
      status: 'DRAFT',
      intakeStage: IntakeStage.CONFIRMED,
    });
    (prisma as any).productionOrder.updateMany = async ({ where, data }: any) => {
      const target = prisma.orders.get(where.id);
      if (!target || (where.status && target.status !== where.status)) return { count: 0 };
      Object.assign(target, clone(data));
      return { count: 1 };
    };
    (prisma as any).productionOrder.findUniqueOrThrow = async ({ where, include }: any) =>
      (prisma as any).productionOrder.findUnique({ where, include });
    (prisma as any).productionStageUpdate = { create: async () => ({}) };
    jest.spyOn(service, 'reserveForStart').mockResolvedValue({
      warehouseId: 'wh-1',
      feasibilityStatus: 'READY_FOR_PRODUCTION',
      hasShortage: false,
      materials: [],
    } as any);

    const blockedRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/authorize-production`)
      .send({ authorizedBy: 'مهندس تقوی', customRoute: ['SAW', 'CNC'] })
      .expect(400);
    expect(blockedRes.body.error).toBe('CNC_APPROVAL_REQUIRED_FOR_RELEASE');
    expect(blockedRes.body.message).toContain('1 قطعه CNC هنوز تأیید فنی نشده');
    expect(prisma.orders.get(order.id)!.status).toBe('DRAFT');

    await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [
              { opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: 'mch-cnc-1' },
              { opId: 'op-profile-2', depthMm: 16, toolFamily: 'EndMill', machineProfileId: 'mch-cnc-1' },
            ],
          },
        ],
      })
      .expect(201);

    const releaseRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/authorize-production`)
      .send({ authorizedBy: 'مهندس تقوی', customRoute: ['SAW', 'CNC'] })
      .expect(201);
    expect(releaseRes.body.status).toBe('IN_PROGRESS');
  });

  it('BUG-03b: allows null/absent machineProfileId ONLY when Machine table has 0 rows, and still enforces when machines > 0', async () => {
    const { order, cncItem } = await seedImportedAndPlainOrder({ status: 'IN_PROGRESS' });

    // When Machine rows exist (> 0), omitted/null machineProfileId is rejected with INVALID_CNC_MACHINE_PROFILE
    const rejectedNull = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [
              { opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: null },
              { opId: 'op-profile-2', depthMm: 16, toolFamily: 'EndMill' },
            ],
          },
        ],
      })
      .expect(400);
    expect(rejectedNull.body.error).toBe('INVALID_CNC_MACHINE_PROFILE');

    // When Machine table has 0 rows, null/absent machineProfileId is allowed and marks item ready
    prisma.machines.clear();
    const approvedWithoutMachine = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [
              { opId: 'op-groove-1', depthMm: 5, toolFamily: 'V-Bit', machineProfileId: null },
              { opId: 'op-profile-2', depthMm: 16, toolFamily: 'EndMill' },
            ],
          },
        ],
      })
      .expect(201);

    expect(approvedWithoutMachine.body).toEqual({
      items: [{ cuttingItemId: cncItem.id, ready: true, blockers: [] }],
      cncPendingApprovalCount: 0,
    });
    const saved = prisma.items.get(cncItem.id)!;
    expect(saved.designSnapshot.cncOps[0].machineProfileId).toBeNull();
    expect(saved.designSnapshot.cncOps[0].machineProfileOptional).toBe(true);

    // CNC scan passes after 0-machine approval
    const scanOk = await service.processShopFloorScan({
      barcode: cncItem.pieceBarcodes[0],
      stationCode: 'CNC',
      operatorName: 'اپراتور CNC',
    });
    expect(scanOk.isSuccess).toBe(true);
  });

  it('returns localized Persian DTO validation messages (no raw English class-validator text) for invalid depthMm <= 0', async () => {
    const { order, cncItem } = await seedImportedAndPlainOrder({ status: 'IN_PROGRESS' });

    const res = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [
              { opId: 'op-groove-1', depthMm: 0, toolFamily: '' },
            ],
          },
        ],
      })
      .expect(400);

    const messages = Array.isArray(res.body?.message)
      ? res.body.message.join('؛ ')
      : String(res.body?.message ?? '');

    expect(messages).toContain('عمق برش (mm) باید عددی بزرگ‌تر از صفر باشد.');
    expect(messages).not.toMatch(/must be a positive number/i);
    expect(messages).not.toMatch(/must match/i);
    expect(messages).not.toMatch(/should not be empty/i);
  });

  it('falls back to active CNC Workstation with operatorName when Machine table is empty, and approves without depthMm/toolFamily', async () => {
    prisma.machines.clear();
    jest.spyOn((prisma as any).workstation, 'findMany').mockResolvedValue([
      { id: 'ws-saw', code: 'SAW', name: 'برش', isActive: true, assignedUserId: null, assignedUserName: null },
      {
        id: 'ws-cnc',
        code: 'CNC',
        name: 'سی ان سی',
        isActive: true,
        assignedUserId: 'u-op-cnc',
        assignedUserName: 'اپراتور CNC',
      },
    ]);

    const { order, cncItem } = await seedImportedAndPlainOrder({
      status: 'DRAFT',
      intakeStage: IntakeStage.CONFIRMED,
    });
    (prisma as any).productionOrder.updateMany = async ({ where, data }: any) => {
      const target = prisma.orders.get(where.id);
      if (!target || (where.status && target.status !== where.status)) return { count: 0 };
      Object.assign(target, clone(data));
      return { count: 1 };
    };
    (prisma as any).productionOrder.findUniqueOrThrow = async ({ where, include }: any) =>
      (prisma as any).productionOrder.findUnique({ where, include });
    (prisma as any).productionStageUpdate = { create: async () => ({}) };
    jest.spyOn(service, 'reserveForStart').mockResolvedValue({
      warehouseId: 'wh-1',
      feasibilityStatus: 'READY_FOR_PRODUCTION',
      hasShortage: false,
      materials: [],
    } as any);

    const reviewRes = await request(app.getHttpServer())
      .get(`/wood-industry/orders/${order.id}/cnc-review`)
      .expect(200);

    expect(reviewRes.body.machines).toEqual([
      {
        id: 'ws-cnc',
        name: 'سی ان سی',
        code: 'CNC',
        source: 'WORKSTATION',
        operatorName: 'اپراتور CNC',
      },
    ]);

    const approveRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/cnc-approval`)
      .send({
        items: [
          {
            cuttingItemId: cncItem.id,
            ops: [
              { opId: 'op-groove-1', machineProfileId: 'ws-cnc' },
              { opId: 'op-profile-2', machineProfileId: 'ws-cnc' },
            ],
          },
        ],
      })
      .expect(201);

    expect(approveRes.body).toEqual({
      items: [{ cuttingItemId: cncItem.id, ready: true, blockers: [] }],
      cncPendingApprovalCount: 0,
    });

    const saved = prisma.items.get(cncItem.id)!;
    expect(saved.designSnapshot.cncOps[0]).toEqual(
      expect.objectContaining({
        depthMm: null,
        toolFamily: null,
        machineProfileId: 'ws-cnc',
        depthSource: 'TECH_APPROVED',
        operatorDefinedParams: true,
      }),
    );

    const releaseRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${order.id}/authorize-production`)
      .send({ authorizedBy: 'مهندس تقوی', customRoute: ['SAW', 'CNC'] })
      .expect(201);
    expect(releaseRes.body.status).toBe('IN_PROGRESS');

    const scanOk = await service.processShopFloorScan({
      barcode: cncItem.pieceBarcodes[0],
      stationCode: 'CNC',
      operatorName: 'اپراتور CNC',
    });
    expect(scanOk.isSuccess).toBe(true);
  });
});
