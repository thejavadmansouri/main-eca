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
  process.env.JWT_SECRET || 'kardo-f02-postgres-e2e-secret-at-least-32-chars';

import { AppModule } from '../src/app.module';
import { AppExceptionFilter } from '../src/common/filters/app-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(120_000);

function parseXlsx(res: request.Response): Record<string, any>[] {
  const buf = Buffer.isBuffer(res.body) ? res.body : Buffer.from(res.text || '', 'binary');
  const wb = XLSX.read(buf, { type: 'buffer' });
  return XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[wb.SheetNames[0]]);
}

function binaryParser(res: any, callback: (err: Error | null, data: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

describe('03.05-F02 Real PostgreSQL HTTP E2E — UserWarehouseAccess in Export & Products', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const suffix = Date.now().toString(36);
  const whAId = randomUUID();
  const whBId = randomUUID();
  const whCId = randomUUID();
  const locAId = randomUUID();
  const locBId = randomUUID();
  const locCId = randomUUID();
  const productId = randomUUID();
  const sku = `F02-SKU-${suffix}`;
  const productName = `کالای تست انبار ${suffix}`;

  const adminUserId = randomUUID();
  const unrestrictedMgrId = randomUUID();
  const singleWhMgrId = randomUUID();
  const multiWhMgrId = randomUUID();
  const singleWhSalesId = randomUUID();

  let adminToken: string;
  let unrestrictedMgrToken: string;
  let singleWhMgrToken: string;
  let multiWhMgrToken: string;
  let singleWhSalesToken: string;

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

    await prisma.$executeRawUnsafe(`
      CREATE MATERIALIZED VIEW IF NOT EXISTS "ProductPopularity" AS
      SELECT
        l."productId" AS "productId",
        SUM(
          CASE
            WHEN l."createdAt" > now() - interval '90 days'  THEN 3
            WHEN l."createdAt" > now() - interval '365 days' THEN 1
            ELSE 0
          END
        )::int AS score,
        COUNT(*)::int AS "salesCount",
        MAX(l."createdAt") AS "lastSoldAt"
      FROM "InventoryLog" l
      WHERE l.action = 'SALE'
      GROUP BY l."productId"
    `);

    const pwdHash = await argon2.hash('KardoTest#123');

    await prisma.user.createMany({
      data: [
        {
          id: adminUserId,
          username: `f02_admin_${suffix}`,
          password: pwdHash,
          fullName: 'ادمین کل',
          role: Role.ADMIN,
          isActive: true,
          activeSessionId: `sid-adm-${suffix}`,
        },
        {
          id: unrestrictedMgrId,
          username: `f02_mgr_all_${suffix}`,
          password: pwdHash,
          fullName: 'مدیر بدون محدودیت',
          role: Role.MANAGER,
          isActive: true,
          activeSessionId: `sid-mall-${suffix}`,
        },
        {
          id: singleWhMgrId,
          username: `f02_mgr_a_${suffix}`,
          password: pwdHash,
          fullName: 'مدیر انبار الف',
          role: Role.MANAGER,
          isActive: true,
          activeSessionId: `sid-ma-${suffix}`,
        },
        {
          id: multiWhMgrId,
          username: `f02_mgr_ac_${suffix}`,
          password: pwdHash,
          fullName: 'مدیر انبار الف و ج',
          role: Role.MANAGER,
          isActive: true,
          activeSessionId: `sid-mac-${suffix}`,
        },
        {
          id: singleWhSalesId,
          username: `f02_sales_a_${suffix}`,
          password: pwdHash,
          fullName: 'فروشنده انبار الف',
          role: Role.SALES,
          isActive: true,
          activeSessionId: `sid-sa-${suffix}`,
        },
      ],
    });

    await prisma.warehouse.createMany({
      data: [
        { id: whAId, code: `F02A-${suffix}`, name: 'انبار الف F02' },
        { id: whBId, code: `F02B-${suffix}`, name: 'انبار ب F02' },
        { id: whCId, code: `F02C-${suffix}`, name: 'انبار ج F02' },
      ],
    });

    const ltA = await prisma.locationType.create({
      data: { warehouseId: whAId, name: 'قفسه', depth: 1 },
    });
    const ltB = await prisma.locationType.create({
      data: { warehouseId: whBId, name: 'قفسه', depth: 1 },
    });
    const ltC = await prisma.locationType.create({
      data: { warehouseId: whCId, name: 'قفسه', depth: 1 },
    });

    await prisma.location.createMany({
      data: [
        {
          id: locAId,
          name: `قفسه الف-${suffix}`,
          code: `F02-LA-${suffix}`,
          barcode: `LOC-F02A-${suffix}`,
          path: 'A > 1',
          depth: 1,
          warehouseId: whAId,
          typeId: ltA.id,
        },
        {
          id: locBId,
          name: `قفسه ب-${suffix}`,
          code: `F02-LB-${suffix}`,
          barcode: `LOC-F02B-${suffix}`,
          path: 'B > 1',
          depth: 1,
          warehouseId: whBId,
          typeId: ltB.id,
        },
        {
          id: locCId,
          name: `قفسه ج-${suffix}`,
          code: `F02-LC-${suffix}`,
          barcode: `LOC-F02C-${suffix}`,
          path: 'C > 1',
          depth: 1,
          warehouseId: whCId,
          typeId: ltC.id,
        },
      ],
    });

    // Empty access for adminUserId & unrestrictedMgrId; single for singleWhMgrId & singleWhSalesId; multi for multiWhMgrId
    await prisma.userWarehouseAccess.createMany({
      data: [
        { userId: singleWhMgrId, warehouseId: whAId },
        { userId: singleWhSalesId, warehouseId: whAId },
        { userId: multiWhMgrId, warehouseId: whAId },
        { userId: multiWhMgrId, warehouseId: whCId },
      ],
    });

    await prisma.product.create({
      data: {
        id: productId,
        name: productName,
        sku,
        searchTokens: ['f02', sku.toLowerCase(), suffix],
        unit: 'عدد',
        minStock: 2,
      },
    });

    await prisma.inventory.createMany({
      data: [
        { productId, locationId: locAId, quantity: 10 },
        { productId, locationId: locBId, quantity: 25 },
        { productId, locationId: locCId, quantity: 5 },
      ],
    });

    await prisma.inventoryLog.createMany({
      data: [
        { productId, locationId: locAId, quantity: 10, action: 'IN', source: 'MANUAL', note: 'ورود الف' },
        { productId, locationId: locBId, quantity: 25, action: 'IN', source: 'MANUAL', note: 'ورود ب' },
        { productId, locationId: locCId, quantity: 5, action: 'IN', source: 'MANUAL', note: 'ورود ج' },
      ],
    });

    adminToken = jwtService.sign({
      sub: adminUserId,
      username: `f02_admin_${suffix}`,
      role: Role.ADMIN,
      sid: `sid-adm-${suffix}`,
    });
    unrestrictedMgrToken = jwtService.sign({
      sub: unrestrictedMgrId,
      username: `f02_mgr_all_${suffix}`,
      role: Role.MANAGER,
      sid: `sid-mall-${suffix}`,
    });
    singleWhMgrToken = jwtService.sign({
      sub: singleWhMgrId,
      username: `f02_mgr_a_${suffix}`,
      role: Role.MANAGER,
      sid: `sid-ma-${suffix}`,
    });
    multiWhMgrToken = jwtService.sign({
      sub: multiWhMgrId,
      username: `f02_mgr_ac_${suffix}`,
      role: Role.MANAGER,
      sid: `sid-mac-${suffix}`,
    });
    singleWhSalesToken = jwtService.sign({
      sub: singleWhSalesId,
      username: `f02_sales_a_${suffix}`,
      role: Role.SALES,
      sid: `sid-sa-${suffix}`,
    });
  });

  afterAll(async () => {
    await prisma.inventoryLog.deleteMany({ where: { productId } });
    await prisma.inventory.deleteMany({ where: { productId } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.userWarehouseAccess.deleteMany({
      where: { userId: { in: [singleWhMgrId, singleWhSalesId, multiWhMgrId] } },
    });
    await prisma.location.deleteMany({
      where: { warehouseId: { in: [whAId, whBId, whCId] } },
    });
    await prisma.locationType.deleteMany({
      where: { warehouseId: { in: [whAId, whBId, whCId] } },
    });
    await prisma.warehouse.deleteMany({
      where: { id: { in: [whAId, whBId, whCId] } },
    });
    await prisma.user.deleteMany({
      where: {
        id: {
          in: [
            adminUserId,
            unrestrictedMgrId,
            singleWhMgrId,
            multiWhMgrId,
            singleWhSalesId,
          ],
        },
      },
    });
    await app.close();
  });

  it('03.05-F02: GET /export/inventory.xlsx enforces 403 WAREHOUSE_ACCESS_DENIED on unauthorized warehouseId and scopes totals for single/multi/empty access', async () => {
    // 1. Single-warehouse MANAGER requesting Warehouse B -> 403 WAREHOUSE_ACCESS_DENIED
    const deniedRes = await request(app.getHttpServer())
      .get(`/export/inventory.xlsx?warehouseId=${whBId}`)
      .set('Authorization', `Bearer ${singleWhMgrToken}`);
    expect(deniedRes.status).toBe(403);
    expect(deniedRes.body?.error).toBe('WAREHOUSE_ACCESS_DENIED');

    // 2. Single-warehouse MANAGER requesting without warehouseId -> only Warehouse A stock (10)
    const singleAllRes = await request(app.getHttpServer())
      .get('/export/inventory.xlsx')
      .set('Authorization', `Bearer ${singleWhMgrToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(singleAllRes.status).toBe(200);
    const singleRows = parseXlsx(singleAllRes);
    const singleProd = singleRows.find((r) => r['کد کالا'] === sku);
    expect(singleProd?.['موجودی']).toBe(10);

    // 3. Multi-warehouse MANAGER (A & C) requesting Warehouse B -> 403; requesting without warehouseId -> A+C (15)
    const multiDeniedRes = await request(app.getHttpServer())
      .get(`/export/inventory.xlsx?warehouseId=${whBId}`)
      .set('Authorization', `Bearer ${multiWhMgrToken}`);
    expect(multiDeniedRes.status).toBe(403);

    const multiAllRes = await request(app.getHttpServer())
      .get('/export/inventory.xlsx')
      .set('Authorization', `Bearer ${multiWhMgrToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(multiAllRes.status).toBe(200);
    const multiRows = parseXlsx(multiAllRes);
    const multiProd = multiRows.find((r) => r['کد کالا'] === sku);
    expect(multiProd?.['موجودی']).toBe(15);

    // 4. Empty UserWarehouseAccess (unrestricted MANAGER) and ADMIN -> all warehouses (40) and Warehouse B (25)
    const unresRes = await request(app.getHttpServer())
      .get('/export/inventory.xlsx')
      .set('Authorization', `Bearer ${unrestrictedMgrToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(unresRes.status).toBe(200);
    expect(parseXlsx(unresRes).find((r) => r['کد کالا'] === sku)?.['موجودی']).toBe(40);

    const adminBRes = await request(app.getHttpServer())
      .get(`/export/inventory.xlsx?warehouseId=${whBId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(adminBRes.status).toBe(200);
    expect(parseXlsx(adminBRes).find((r) => r['کد کالا'] === sku)?.['موجودی']).toBe(25);
  });

  it('03.05-F02: GET /export/kardex.xlsx filters InventoryLog rows by UserWarehouseAccess', async () => {
    const singleRes = await request(app.getHttpServer())
      .get(`/export/kardex.xlsx?productId=${productId}`)
      .set('Authorization', `Bearer ${singleWhMgrToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(singleRes.status).toBe(200);
    const singleRows = parseXlsx(singleRes);
    expect(singleRows).toHaveLength(1);
    expect(singleRows[0]['مکان']).toBe(`قفسه الف-${suffix}`);
    expect(singleRows[0]['وارد']).toBe(10);
    expect(singleRows[0]['مانده']).toBe(10);

    const multiRes = await request(app.getHttpServer())
      .get(`/export/kardex.xlsx?productId=${productId}`)
      .set('Authorization', `Bearer ${multiWhMgrToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(multiRes.status).toBe(200);
    const multiRows = parseXlsx(multiRes);
    expect(multiRows).toHaveLength(2);
    expect(multiRows.map((r) => r['مکان']).sort()).toEqual(
      [`قفسه الف-${suffix}`, `قفسه ج-${suffix}`].sort(),
    );

    const unresRes = await request(app.getHttpServer())
      .get(`/export/kardex.xlsx?productId=${productId}`)
      .set('Authorization', `Bearer ${unrestrictedMgrToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(unresRes.status).toBe(200);
    expect(parseXlsx(unresRes)).toHaveLength(3);
  });

  it('03.05-F02: GET /products/locate, /products/:id/pos-stock, and /products/stock-batch enforce UserWarehouseAccess across single, multi, and unrestricted users', async () => {
    // locate — single-warehouse MANAGER & SALES
    for (const token of [singleWhMgrToken, singleWhSalesToken]) {
      const locateRes = await request(app.getHttpServer())
        .get(`/products/locate?q=${encodeURIComponent(sku)}`)
        .set('Authorization', `Bearer ${token}`);
      expect(locateRes.status).toBe(200);
      const item = locateRes.body.find((p: any) => p.id === productId);
      expect(item).toBeDefined();
      expect(item.totalStock).toBe(10);
      expect(item.locations.map((l: any) => l.locationId)).toEqual([locAId]);

      const posStockRes = await request(app.getHttpServer())
        .get(`/products/${productId}/pos-stock`)
        .set('Authorization', `Bearer ${token}`);
      expect(posStockRes.status).toBe(200);
      expect(posStockRes.body.totalStock).toBe(10);
      expect(posStockRes.body.locations.map((l: any) => l.locationId)).toEqual([locAId]);

      const batchRes = await request(app.getHttpServer())
        .get(`/products/stock-batch?ids=${productId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(batchRes.status).toBe(200);
      expect(batchRes.body).toHaveLength(1);
      expect(batchRes.body[0].totalStock).toBe(10);
      expect(batchRes.body[0].locations.map((l: any) => l.locationId)).toEqual([locAId]);
    }

    // multi-warehouse MANAGER (A + C -> 15)
    const multiPosRes = await request(app.getHttpServer())
      .get(`/products/${productId}/pos-stock`)
      .set('Authorization', `Bearer ${multiWhMgrToken}`);
    expect(multiPosRes.status).toBe(200);
    expect(multiPosRes.body.totalStock).toBe(15);
    expect(multiPosRes.body.locations.map((l: any) => l.locationId).sort()).toEqual(
      [locAId, locCId].sort(),
    );

    // empty UserWarehouseAccess (unrestricted MANAGER) -> 40 across all 3 warehouses
    const unresBatchRes = await request(app.getHttpServer())
      .get(`/products/stock-batch?ids=${productId}`)
      .set('Authorization', `Bearer ${unrestrictedMgrToken}`);
    expect(unresBatchRes.status).toBe(200);
    expect(unresBatchRes.body[0].totalStock).toBe(40);
    expect(unresBatchRes.body[0].locations).toHaveLength(3);
  });
});
