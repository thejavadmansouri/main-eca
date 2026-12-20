import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { JwtService } from '@nestjs/jwt';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../app.module';
import { AppExceptionFilter } from '../common/filters/app-exception.filter';
import { PrismaService } from '../prisma/prisma.service';

jest.setTimeout(90_000);

describe('Domain 07 Real PostgreSQL Integration (07.09-F01, 07.09-F04)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let originalLicenseId: string | undefined;

  const tag = `t07w3_${Date.now()}`;
  const createdIds = {
    companyId: '',
    wh1Id: '',
    wh2Id: '',
    lt1Id: '',
    lt2Id: '',
    loc1Id: '',
    loc2Id: '',
    productId: '',
    mgrWh1Id: '',
    adminId: '',
    machineId: '',
  };

  beforeAll(async () => {
    originalLicenseId = process.env.KARDO_LICENSE_COMPANY_ID;
    delete process.env.KARDO_LICENSE_COMPANY_ID;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();

    try {
      const scheduler = app.get(SchedulerRegistry);
      for (const name of scheduler.getCronJobs().keys()) {
        scheduler.getCronJob(name).stop();
      }
      for (const name of scheduler.getIntervals()) {
        clearInterval(scheduler.getInterval(name));
      }
    } catch {
      /* ignore */
    }

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);

    const wh1 = await prisma.warehouse.create({
      data: { name: `انبار ۱ ${tag}`, code: `${tag}-WH1` },
    });
    const wh2 = await prisma.warehouse.create({
      data: { name: `انبار ۲ ${tag}`, code: `${tag}-WH2` },
    });
    createdIds.wh1Id = wh1.id;
    createdIds.wh2Id = wh2.id;

    const lt1 = await prisma.locationType.create({
      data: { warehouseId: wh1.id, name: `قفسه ${tag} 1`, depth: 1 },
    });
    const lt2 = await prisma.locationType.create({
      data: { warehouseId: wh2.id, name: `قفسه ${tag} 2`, depth: 1 },
    });
    createdIds.lt1Id = lt1.id;
    createdIds.lt2Id = lt2.id;

    const loc1 = await prisma.location.create({
      data: {
        name: `مکان ۱ ${tag}`,
        code: `${tag}-LOC1`,
        barcode: `${tag}-LOC1`,
        path: `/${tag}-LOC1`,
        depth: 1,
        warehouseId: wh1.id,
        typeId: lt1.id,
      },
    });
    const loc2 = await prisma.location.create({
      data: {
        name: `مکان ۲ ${tag}`,
        code: `${tag}-LOC2`,
        barcode: `${tag}-LOC2`,
        path: `/${tag}-LOC2`,
        depth: 1,
        warehouseId: wh2.id,
        typeId: lt2.id,
      },
    });
    createdIds.loc1Id = loc1.id;
    createdIds.loc2Id = loc2.id;

    const product = await prisma.product.create({
      data: {
        name: `کالای آزمایشی ${tag}`,
        sku: `${tag}-SKU`,
        internalBarcode: `${tag}-BAR`,
        minStock: 10,
      },
    });
    createdIds.productId = product.id;

    await prisma.inventory.createMany({
      data: [
        { productId: product.id, locationId: loc1.id, quantity: 12 },
        { productId: product.id, locationId: loc2.id, quantity: 2 },
      ],
    });

    const expirySoon = new Date(Date.now() + 10 * 86_400_000);
    await prisma.inventoryLot.createMany({
      data: [
        ...Array.from({ length: 15 }, (_, idx) => ({
          productId: product.id,
          lotNumber: `${tag}-L1-${idx + 1}`,
          expiryDate: expirySoon,
          quantity: 5,
          warehouseId: wh1.id,
          locationId: loc1.id,
        })),
        ...Array.from({ length: 2 }, (_, idx) => ({
          productId: product.id,
          lotNumber: `${tag}-L2-${idx + 1}`,
          expiryDate: expirySoon,
          quantity: 3,
          warehouseId: wh2.id,
          locationId: loc2.id,
        })),
      ],
    });

    const mgrWh1 = await prisma.user.create({
      data: {
        username: `${tag}-mgr1`,
        password: 'hash-not-used-in-jwt-test',
        fullName: 'مدیر انبار ۱',
        role: Role.MANAGER,
        activeSessionId: `${tag}-sid-mgr1`,
      },
    });
    const adminUser = await prisma.user.create({
      data: {
        username: `${tag}-admin`,
        password: 'hash-not-used-in-jwt-test',
        fullName: 'مدیر کل آزمایشی',
        role: Role.ADMIN,
        activeSessionId: `${tag}-sid-admin`,
      },
    });
    createdIds.mgrWh1Id = mgrWh1.id;
    createdIds.adminId = adminUser.id;

    await prisma.userWarehouseAccess.create({
      data: { userId: mgrWh1.id, warehouseId: wh1.id },
    });

    await prisma.productShortage.createMany({
      data: [
        { productId: product.id, productName: product.name, quantity: 4, warehouseId: wh1.id, status: 'OPEN' },
        { productId: product.id, productName: product.name, quantity: 7, warehouseId: wh2.id, status: 'OPEN' },
      ],
    });

    const machine = await prisma.machine.create({
      data: { code: `${tag}-MCH`, name: `دستگاه ${tag}`, currentUsage: 0 },
    });
    createdIds.machineId = machine.id;
    const plan = await prisma.machineServicePlan.create({
      data: {
        machineId: machine.id,
        title: `سرویس دوره‌ای ${tag}`,
        intervalType: 'DAYS',
        intervalAmount: 7,
        lastDoneAt: null,
        active: true,
      },
    });
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000);
    await prisma.$executeRaw`UPDATE "MachineServicePlan" SET "createdAt" = ${tenDaysAgo} WHERE "id" = ${plan.id}`;

    const company = await prisma.company.create({
      data: { code: `${tag}-CO`, name: `شرکت ${tag}` },
    });
    createdIds.companyId = company.id;

    const todayTehran = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' }).format(new Date());
    await prisma.moduleContract.create({
      data: {
        id: `${tag}-MC`,
        companyId: company.id,
        period: 'yearly',
        startsOn: todayTehran,
        endsOn: '2099-12-31',
        lines: [{ code: 'accounting', priceToman: 1_000_000 }],
      },
    });
  });

  afterAll(async () => {
    if (originalLicenseId === undefined) delete process.env.KARDO_LICENSE_COMPANY_ID;
    else process.env.KARDO_LICENSE_COMPANY_ID = originalLicenseId;

    if (prisma) {
      await prisma.moduleContract.deleteMany({ where: { companyId: createdIds.companyId } });
      await prisma.company.deleteMany({ where: { id: createdIds.companyId } });
      await prisma.machine.deleteMany({ where: { id: createdIds.machineId } });
      await prisma.productShortage.deleteMany({ where: { warehouseId: { in: [createdIds.wh1Id, createdIds.wh2Id] } } });
      await prisma.inventoryLot.deleteMany({ where: { productId: createdIds.productId } });
      await prisma.inventory.deleteMany({ where: { productId: createdIds.productId } });
      await prisma.product.deleteMany({ where: { id: createdIds.productId } });
      await prisma.userWarehouseAccess.deleteMany({ where: { userId: createdIds.mgrWh1Id } });
      await prisma.user.deleteMany({ where: { id: { in: [createdIds.mgrWh1Id, createdIds.adminId] } } });
      await prisma.location.deleteMany({ where: { id: { in: [createdIds.loc1Id, createdIds.loc2Id] } } });
      await prisma.locationType.deleteMany({ where: { id: { in: [createdIds.lt1Id, createdIds.lt2Id] } } });
      await prisma.warehouse.deleteMany({ where: { id: { in: [createdIds.wh1Id, createdIds.wh2Id] } } });
    }
    if (app) {
      await app.close();
    }
  });

  function signJwt(id: string, username: string, role: Role, sid: string) {
    return jwtService.sign({ sub: id, username, role, sid });
  }

  it('07.09-F04 (Real PG): enforces warehouse access, separates expiringLotsCount (15) from display limit (10), and flags unserviced plan via createdAt', async () => {
    const mgrToken = signJwt(createdIds.mgrWh1Id, `${tag}-mgr1`, Role.MANAGER, `${tag}-sid-mgr1`);
    const adminToken = signJwt(createdIds.adminId, `${tag}-admin`, Role.ADMIN, `${tag}-sid-admin`);

    const mgrRes = await request(app.getHttpServer())
      .get('/dashboard/admin')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);

    expect(mgrRes.body.expiringLots).toHaveLength(10);
    expect(mgrRes.body.expiringLotsCount).toBe(15);
    expect(mgrRes.body.openShortages).toBe(1);
    expect(mgrRes.body.lowStockCount).toBe(0);
    expect(mgrRes.body.dueServiceCount).toBeGreaterThanOrEqual(1);
    expect(
      mgrRes.body.dueServiceItems.some((item: any) => item.title === `سرویس دوره‌ای ${tag}`),
    ).toBe(true);

    const adminRes = await request(app.getHttpServer())
      .get('/dashboard/admin')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(adminRes.body.expiringLotsCount).toBeGreaterThanOrEqual(17);
    expect(adminRes.body.openShortages).toBeGreaterThanOrEqual(2);
  });

  it('07.09-F01 (Real PG): allows GET /integrations/bi/metrics with accounting-only contract while blocking GET /integrations', async () => {
    process.env.KARDO_LICENSE_COMPANY_ID = createdIds.companyId;
    const mgrToken = signJwt(createdIds.mgrWh1Id, `${tag}-mgr1`, Role.MANAGER, `${tag}-sid-mgr1`);

    try {
      await request(app.getHttpServer())
        .get('/integrations/bi/metrics')
        .set('Authorization', `Bearer ${mgrToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get('/integrations')
        .set('Authorization', `Bearer ${mgrToken}`)
        .expect(403);
    } finally {
      delete process.env.KARDO_LICENSE_COMPANY_ID;
    }
  });

  it('07.09-F08 & 07.09-F10 (Real PG): scopes BI inventoryValue by WarehouseAccessService and enforces ExportController license mapping', async () => {
    await prisma.productPrice.create({
      data: {
        productId: createdIds.productId,
        purchasePrice: 1_000_000,
        salePrice: 1_500_000,
      },
    });

    const mgrToken = signJwt(createdIds.mgrWh1Id, `${tag}-mgr1`, Role.MANAGER, `${tag}-sid-mgr1`);
    const adminToken = signJwt(createdIds.adminId, `${tag}-admin`, Role.ADMIN, `${tag}-sid-admin`);

    // 1. BI inventoryValue for wh1-restricted manager (12 * 1M = 12M) vs unrestricted admin (>= 14M)
    const mgrBi = await request(app.getHttpServer())
      .get('/integrations/bi/metrics')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);
    expect(mgrBi.body.inventoryValue).toBe(12_000_000);

    const adminBi = await request(app.getHttpServer())
      .get('/integrations/bi/metrics')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminBi.body.inventoryValue).toBeGreaterThanOrEqual(14_000_000);

    // 2. ExportController with accounting-only contract -> 403 on inventory.xlsx & maintenance.xlsx
    process.env.KARDO_LICENSE_COMPANY_ID = createdIds.companyId;
    try {
      await request(app.getHttpServer())
        .get('/export/inventory.xlsx')
        .set('Authorization', `Bearer ${mgrToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/export/maintenance.xlsx')
        .set('Authorization', `Bearer ${mgrToken}`)
        .expect(403);
    } finally {
      delete process.env.KARDO_LICENSE_COMPANY_ID;
    }

    await prisma.productPrice.deleteMany({ where: { productId: createdIds.productId } });
  });
});
