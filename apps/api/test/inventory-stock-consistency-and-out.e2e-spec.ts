import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import request from 'supertest';
import * as XLSX from 'xlsx';

const FORBIDDEN_DBS = new Set([
  'warehouse_os',
  'warehouse_os_qa',
  'postgres',
  'template0',
  'template1',
]);

function assertSafeIsolatedDatabaseUrl(): string {
  const raw = (process.env.DATABASE_URL ?? '').trim();
  if (!raw) {
    throw new Error(
      'ABORTING: DATABASE_URL must be explicitly set to an isolated ephemeral PostgreSQL test database.',
    );
  }
  const url = new URL(raw);
  const dbName = url.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  if (!dbName || FORBIDDEN_DBS.has(dbName.toLowerCase())) {
    throw new Error(`REFUSING TO RUN against forbidden database "${dbName}".`);
  }
  if (!/(iso|test|stage)/i.test(dbName)) {
    throw new Error(
      `REFUSING TO RUN: test database "${dbName}" must contain "iso", "test", or "stage".`,
    );
  }
  return raw;
}

const SAFE_DB_URL = assertSafeIsolatedDatabaseUrl();
process.env.DATABASE_URL = SAFE_DB_URL;
process.env.NODE_ENV = 'test';
process.env.WOS_ENV_FILE = '';
process.env.SMS_PROVIDER = 'console';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'kardo-f03-f04-postgres-e2e-secret-at-least-32';

import { AppModule } from '../src/app.module';
import { AppExceptionFilter } from '../src/common/filters/app-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { SystemLocationsService } from '../src/inventory/system-locations.service';

jest.setTimeout(120_000);

function binaryParser(res: any, callback: (err: Error | null, data: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

function parseXlsx(res: request.Response): Record<string, any>[] {
  const buf = Buffer.isBuffer(res.body) ? res.body : Buffer.from(res.text || '', 'binary');
  const wb = XLSX.read(buf, { type: 'buffer' });
  return XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[wb.SheetNames[0]]);
}

describe('03.05-F03 & 03.05-F04 Real PostgreSQL HTTP E2E — Stock Consistency, Server Filters & OUT Action', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let sysLocs: SystemLocationsService;

  const suffix = Date.now().toString(36);
  const whId = randomUUID();
  const shelfAId = randomUUID();
  const shelfBId = randomUUID();
  let unregId: string;

  const mgrId = randomUUID();
  const staffId = randomUUID();
  let mgrToken: string;
  let staffToken: string;

  const createdProductIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    sysLocs = app.get(SystemLocationsService);

    const pwdHash = await argon2.hash('KardoTest#123');
    await prisma.user.createMany({
      data: [
        {
          id: mgrId,
          username: `f03_mgr_${suffix}`,
          password: pwdHash,
          fullName: 'مدیر تست F03',
          role: Role.MANAGER,
          isActive: true,
          activeSessionId: `sid-f03m-${suffix}`,
        },
        {
          id: staffId,
          username: `f03_staff_${suffix}`,
          password: pwdHash,
          fullName: 'انباردار تست F04',
          role: Role.STAFF,
          isActive: true,
          activeSessionId: `sid-f03s-${suffix}`,
        },
      ],
    });

    await prisma.warehouse.create({
      data: { id: whId, code: `F03W-${suffix}`, name: 'انبار تست F03' },
    });

    // Restrict mgr and staff to this test warehouse so valuation-summary is isolated
    await prisma.userWarehouseAccess.createMany({
      data: [
        { userId: mgrId, warehouseId: whId },
        { userId: staffId, warehouseId: whId },
      ],
    });

    const lt = await prisma.locationType.create({
      data: { warehouseId: whId, name: 'قفسه', depth: 1 },
    });

    await prisma.location.createMany({
      data: [
        {
          id: shelfAId,
          name: 'قفسه الف',
          code: `F03-A-${suffix}`,
          barcode: `LOC-F03A-${suffix}`,
          path: 'W > A',
          depth: 1,
          warehouseId: whId,
          typeId: lt.id,
        },
        {
          id: shelfBId,
          name: 'قفسه ب',
          code: `F03-B-${suffix}`,
          barcode: `LOC-F03B-${suffix}`,
          path: 'W > B',
          depth: 1,
          warehouseId: whId,
          typeId: lt.id,
        },
      ],
    });

    unregId = await prisma.$transaction((tx) => sysLocs.unregisteredStock(tx, whId));

    mgrToken = jwtService.sign({
      sub: mgrId,
      username: `f03_mgr_${suffix}`,
      role: Role.MANAGER,
      sid: `sid-f03m-${suffix}`,
    });
    staffToken = jwtService.sign({
      sub: staffId,
      username: `f03_staff_${suffix}`,
      role: Role.STAFF,
      sid: `sid-f03s-${suffix}`,
    });
  });

  afterAll(async () => {
    const invoiceIds = (
      await prisma.inventoryLog.findMany({
        where: { productId: { in: createdProductIds }, invoiceId: { not: null } },
        select: { invoiceId: true },
      })
    )
      .map((r) => r.invoiceId!)
      .filter(Boolean);
    if (invoiceIds.length > 0) {
      await prisma.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
      await prisma.inventoryLog.deleteMany({
        where: { productId: { in: createdProductIds } },
      });
      await prisma.saleInvoice.deleteMany({ where: { id: { in: invoiceIds } } });
    } else {
      await prisma.inventoryLog.deleteMany({
        where: { productId: { in: createdProductIds } },
      });
    }
    await prisma.inventory.deleteMany({
      where: { productId: { in: createdProductIds } },
    });
    await prisma.productBarcode.deleteMany({
      where: { productId: { in: createdProductIds } },
    });
    await prisma.productPrice.deleteMany({
      where: { productId: { in: createdProductIds } },
    });
    await prisma.product.deleteMany({
      where: { id: { in: createdProductIds } },
    });
    await prisma.userWarehouseAccess.deleteMany({
      where: { userId: { in: [mgrId, staffId] } },
    });
    await prisma.location.deleteMany({ where: { warehouseId: whId } });
    await prisma.locationType.deleteMany({ where: { warehouseId: whId } });
    await prisma.warehouse.deleteMany({ where: { id: whId } });
    await prisma.user.deleteMany({ where: { id: { in: [mgrId, staffId] } } });
    await app.close();
  });

  it('03.05-F03: net stock (+10 on shelf A and -3 on SYS-UNREG = 7) matches across current-stock, valuation-summary, kardex, and inventory.xlsx, and server-side zero/low/negative filters paginate accurately', async () => {
    const pSplitId = randomUUID(); // +10 on A, -3 on UNREG -> net 7 (< minStock 10 -> low!)
    const pSplitSku = `F03-SPLIT-${suffix}`;
    const pMultiShelfOkId = randomUUID(); // +6 on A, +6 on B -> net 12 (>= minStock 10 -> NOT low!)
    const pZeroRowId = randomUUID(); // explicit Inventory row qty = 0, minStock = 5 (zero AND low!)
    const pZeroNoRowId = randomUUID(); // no Inventory row at all, minStock = 4 (zero AND low!)
    const pZeroBalancedId = randomUUID(); // +5 on A, -5 on UNREG -> net 0, minStock = 0 (zero, NOT low!)
    const pNegOnlyId = randomUUID(); // -4 on UNREG, minStock = 2 (negative AND low!)

    createdProductIds.push(
      pSplitId,
      pMultiShelfOkId,
      pZeroRowId,
      pZeroNoRowId,
      pZeroBalancedId,
      pNegOnlyId,
    );

    await prisma.product.createMany({
      data: [
        {
          id: pSplitId,
          name: `کالای دوگانه F03 ${suffix}`,
          sku: pSplitSku,
          searchTokens: ['f03', 'split', suffix],
          unit: 'عدد',
          minStock: 10,
        },
        {
          id: pMultiShelfOkId,
          name: `کالای دو قفسه کافی F03 ${suffix}`,
          sku: `F03-OK-${suffix}`,
          searchTokens: ['f03', 'ok', suffix],
          unit: 'عدد',
          minStock: 10,
        },
        {
          id: pZeroRowId,
          name: `کالای صفر ردیف‌دار F03 ${suffix}`,
          sku: `F03-Z1-${suffix}`,
          searchTokens: ['f03', 'z1', suffix],
          unit: 'عدد',
          minStock: 5,
        },
        {
          id: pZeroNoRowId,
          name: `کالای صفر بی‌ردیف F03 ${suffix}`,
          sku: `F03-Z2-${suffix}`,
          searchTokens: ['f03', 'z2', suffix],
          unit: 'عدد',
          minStock: 4,
        },
        {
          id: pZeroBalancedId,
          name: `کالای خنثی صفر F03 ${suffix}`,
          sku: `F03-Z3-${suffix}`,
          searchTokens: ['f03', 'z3', suffix],
          unit: 'عدد',
          minStock: 0,
        },
        {
          id: pNegOnlyId,
          name: `کالای منفی خالص F03 ${suffix}`,
          sku: `F03-NEG-${suffix}`,
          searchTokens: ['f03', 'neg', suffix],
          unit: 'عدد',
          minStock: 2,
        },
      ],
    });

    await prisma.inventory.createMany({
      data: [
        { productId: pSplitId, locationId: shelfAId, quantity: 10 },
        { productId: pSplitId, locationId: unregId, quantity: -3 },
        { productId: pMultiShelfOkId, locationId: shelfAId, quantity: 6 },
        { productId: pMultiShelfOkId, locationId: shelfBId, quantity: 6 },
        { productId: pZeroRowId, locationId: shelfAId, quantity: 0 },
        { productId: pZeroBalancedId, locationId: shelfAId, quantity: 5 },
        { productId: pZeroBalancedId, locationId: unregId, quantity: -5 },
        { productId: pNegOnlyId, locationId: unregId, quantity: -4 },
      ],
    });

    // 1) Consistency check for pSplitId across all 4 endpoints: 10 + (-3) = 7
    const [curSplitRes, kardexRes, valRes, xlsxRes] = await Promise.all([
      request(app.getHttpServer())
        .get(`/inventory/current-stock?search=${encodeURIComponent(pSplitSku)}`)
        .set('Authorization', `Bearer ${mgrToken}`),
      request(app.getHttpServer())
        .get(`/inventory/kardex/${pSplitId}`)
        .set('Authorization', `Bearer ${mgrToken}`),
      request(app.getHttpServer())
        .get('/inventory/valuation-summary')
        .set('Authorization', `Bearer ${mgrToken}`),
      request(app.getHttpServer())
        .get(`/export/inventory.xlsx?warehouseId=${whId}`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .buffer(true)
        .parse(binaryParser),
    ]);

    expect(curSplitRes.status).toBe(200);
    expect(kardexRes.status).toBe(200);
    expect(valRes.status).toBe(200);
    expect(xlsxRes.status).toBe(200);

    const xlsxRows = parseXlsx(xlsxRes);
    const xlsxSplit = xlsxRows.find((r) => r['کد کالا'] === pSplitSku);

    expect(kardexRes.body.currentStock).toBe(7);
    expect(xlsxSplit?.['موجودی']).toBe(7);
    expect(curSplitRes.body.meta.totalQuantity).toBe(7);
    expect(curSplitRes.body.data.map((r: any) => r.quantity).sort((a: number, b: number) => a - b)).toEqual([-3, 10]);

    // Total net quantity across warehouse whId = 7 + 12 + 0 + 0 + 0 + (-4) = 15
    expect(valRes.body.totalQuantity).toBe(15);
    expect(valRes.body.warehouses[0].totalQuantity).toBe(15);

    // 2) Server-side stockFilter=zero across multiple pages (limit=2) -> pZeroRowId, pZeroNoRowId, pZeroBalancedId
    const zeroP1 = await request(app.getHttpServer())
      .get(`/inventory/current-stock?warehouseId=${whId}&search=${encodeURIComponent(suffix)}&stockFilter=zero&page=1&limit=2`)
      .set('Authorization', `Bearer ${mgrToken}`);
    const zeroP2 = await request(app.getHttpServer())
      .get(`/inventory/current-stock?warehouseId=${whId}&search=${encodeURIComponent(suffix)}&stockFilter=zero&page=2&limit=2`)
      .set('Authorization', `Bearer ${mgrToken}`);

    expect(zeroP1.status).toBe(200);
    expect(zeroP2.status).toBe(200);
    expect(zeroP1.body.meta.total).toBe(3);
    expect(zeroP1.body.meta.totalPages).toBe(2);
    const allZeroIds = [...zeroP1.body.data, ...zeroP2.body.data].map((r: any) => r.productId).sort();
    expect(allZeroIds).toEqual([pZeroRowId, pZeroNoRowId, pZeroBalancedId].sort());

    // 3) Server-side stockFilter=negative across multiple pages (limit=2) -> pSplitId (-3), pZeroBalancedId (-5), pNegOnlyId (-4)
    const negP1 = await request(app.getHttpServer())
      .get(`/inventory/current-stock?warehouseId=${whId}&search=${encodeURIComponent(suffix)}&stockFilter=negative&page=1&limit=2`)
      .set('Authorization', `Bearer ${mgrToken}`);
    const negP2 = await request(app.getHttpServer())
      .get(`/inventory/current-stock?warehouseId=${whId}&search=${encodeURIComponent(suffix)}&stockFilter=negative&page=2&limit=2`)
      .set('Authorization', `Bearer ${mgrToken}`);

    expect(negP1.status).toBe(200);
    expect(negP1.body.meta.total).toBe(3);
    const allNegIds = [...negP1.body.data, ...negP2.body.data].map((r: any) => r.productId).sort();
    expect(allNegIds).toEqual([pSplitId, pZeroBalancedId, pNegOnlyId].sort());

    // 4) Server-side stockFilter=low -> must match valuationSummary.lowStockCount (4 products: pSplitId, pZeroRowId, pZeroNoRowId, pNegOnlyId; NOT pMultiShelfOkId!)
    const lowUnfiltered = await request(app.getHttpServer())
      .get(`/inventory/current-stock?warehouseId=${whId}&stockFilter=low&page=1&limit=10`)
      .set('Authorization', `Bearer ${mgrToken}`);
    expect(lowUnfiltered.status).toBe(200);
    expect(lowUnfiltered.body.meta.total).toBe(valRes.body.lowStockCount);

    const lowP1 = await request(app.getHttpServer())
      .get(`/inventory/current-stock?warehouseId=${whId}&search=${encodeURIComponent(suffix)}&stockFilter=low&page=1&limit=2`)
      .set('Authorization', `Bearer ${mgrToken}`);
    const lowP2 = await request(app.getHttpServer())
      .get(`/inventory/current-stock?warehouseId=${whId}&search=${encodeURIComponent(suffix)}&stockFilter=low&page=2&limit=2`)
      .set('Authorization', `Bearer ${mgrToken}`);

    expect(lowP1.status).toBe(200);
    expect(lowP1.body.meta.total).toBe(4);
    const allLowIds = [...lowP1.body.data, ...lowP2.body.data].map((r: any) => r.productId).sort();
    expect(allLowIds).toEqual([pSplitId, pZeroRowId, pZeroNoRowId, pNegOnlyId].sort());
    expect(allLowIds).not.toContain(pMultiShelfOkId);
  });

  it('03.05-F04: POST /inventory/out and POST /inventory/scan-out log action="OUT" (not "SALE") and keep kardex.summary.saleCount === 0', async () => {
    const prodId = randomUUID();
    const prodSku = `F04-OUT-${suffix}`;
    const prodBarcode = `BC-F04-${suffix}`;
    createdProductIds.push(prodId);

    await prisma.product.create({
      data: {
        id: prodId,
        name: `کالای خروج غیرفروش ${suffix}`,
        sku: prodSku,
        searchTokens: ['f04', suffix],
        unit: 'عدد',
        barcodes: { create: { barcode: prodBarcode, type: 'FACTORY' } },
      },
    });

    // Seed initial stock via POST /inventory
    const inRes = await request(app.getHttpServer())
      .post('/inventory')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({
        productId: prodId,
        locationId: shelfAId,
        quantity: 20,
        withoutPrice: true,
        note: 'ورود اولیه F04',
      });
    expect(inRes.status).toBe(201);

    // 1) Manual out via POST /inventory/out
    const outRes = await request(app.getHttpServer())
      .post('/inventory/out')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({
        productId: prodId,
        locationId: shelfAId,
        quantity: 4,
        unitPrice: 50000,
        note: 'حواله مصرف کارگاه',
      });
    expect(outRes.status).toBe(201);

    // 2) Scan out via POST /inventory/scan-out (STAFF)
    const scanOutRes = await request(app.getHttpServer())
      .post('/inventory/scan-out')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        barcode: prodBarcode,
        locationId: shelfAId,
        quantity: 3,
        note: 'اسکن خروج ضایعات',
      });
    expect(scanOutRes.status).toBe(201);

    const logs = await prisma.inventoryLog.findMany({
      where: { productId: prodId },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs.map((l) => l.action)).toEqual(['IN', 'OUT', 'OUT']);

    const kardexRes = await request(app.getHttpServer())
      .get(`/inventory/kardex/${prodId}`)
      .set('Authorization', `Bearer ${mgrToken}`);
    expect(kardexRes.status).toBe(200);
    expect(kardexRes.body.currentStock).toBe(13);
    expect(kardexRes.body.summary.totalOut).toBe(7);
    expect(kardexRes.body.summary.saleCount).toBe(0);
    expect(kardexRes.body.summary.saleValue).toBe(0);

    // 3) Real sale via POST /sales/invoices still logs action="SALE" and increments saleCount & saleValue
    const saleRes = await request(app.getHttpServer())
      .post('/sales/invoices')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({
        idempotencyKey: `f04-sale-${suffix}`,
        warehouseId: whId,
        lines: [
          {
            productId: prodId,
            locationId: shelfAId,
            quantity: 2,
            unitPrice: 150000,
          },
        ],
      });
    expect(saleRes.status).toBe(201);

    const logsAfterSale = await prisma.inventoryLog.findMany({
      where: { productId: prodId },
      orderBy: { createdAt: 'asc' },
    });
    expect(logsAfterSale.map((l) => l.action)).toEqual(['IN', 'OUT', 'OUT', 'SALE']);

    const kardexAfterSale = await request(app.getHttpServer())
      .get(`/inventory/kardex/${prodId}`)
      .set('Authorization', `Bearer ${mgrToken}`);
    expect(kardexAfterSale.status).toBe(200);
    expect(kardexAfterSale.body.currentStock).toBe(11);
    expect(kardexAfterSale.body.summary.saleCount).toBe(1);
    expect(kardexAfterSale.body.summary.saleValue).toBe(300000);
  });
});
