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
  process.env.JWT_SECRET || 'kardo-f07-f08-postgres-e2e-secret-at-least-32';

import { AppModule } from '../src/app.module';
import { AppExceptionFilter } from '../src/common/filters/app-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(120_000);

function binaryParser(
  res: any,
  callback: (err: Error | null, data: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

function readWorkbook(res: request.Response): XLSX.WorkBook {
  const buf = Buffer.isBuffer(res.body)
    ? res.body
    : Buffer.from(res.text || '', 'binary');
  return XLSX.read(buf, { type: 'buffer' });
}

describe('03.05-F07 & 03.05-F08 Real PostgreSQL HTTP E2E — Kardex Rebuild Accuracy & Unified Excel Exports', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const suffix = Date.now().toString(36);
  const wh1Id = randomUUID();
  const wh2Id = randomUUID();
  const locAId = randomUUID();
  const locBId = randomUUID();
  const locCId = randomUUID();

  const mgrAllId = randomUUID();
  const mgrWh1Id = randomUUID();
  let mgrAllToken: string;
  let mgrWh1Token: string;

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

    const pwdHash = await argon2.hash('KardoTest#123');
    await prisma.user.createMany({
      data: [
        {
          id: mgrAllId,
          username: `f07_mgr_all_${suffix}`,
          password: pwdHash,
          fullName: 'مدیر کل انبار',
          role: Role.MANAGER,
          isActive: true,
          activeSessionId: `sid-f07a-${suffix}`,
        },
        {
          id: mgrWh1Id,
          username: `f07_mgr_wh1_${suffix}`,
          password: pwdHash,
          fullName: 'مدیر محدود انبار ۱',
          role: Role.MANAGER,
          isActive: true,
          activeSessionId: `sid-f07w-${suffix}`,
        },
      ],
    });

    await prisma.warehouse.createMany({
      data: [
        { id: wh1Id, code: `F07W1-${suffix}`, name: 'انبار یک F07' },
        { id: wh2Id, code: `F07W2-${suffix}`, name: 'انبار دو F07' },
      ],
    });

    await prisma.userWarehouseAccess.create({
      data: { userId: mgrWh1Id, warehouseId: wh1Id },
    });

    const lt1 = await prisma.locationType.create({
      data: { warehouseId: wh1Id, name: 'قفسه', depth: 1 },
    });
    const lt2 = await prisma.locationType.create({
      data: { warehouseId: wh2Id, name: 'قفسه', depth: 1 },
    });

    await prisma.location.createMany({
      data: [
        {
          id: locAId,
          name: 'قفسه A',
          code: `F07-A-${suffix}`,
          barcode: `LOC-F07A-${suffix}`,
          path: 'W1 > A',
          depth: 1,
          warehouseId: wh1Id,
          typeId: lt1.id,
        },
        {
          id: locBId,
          name: 'قفسه B',
          code: `F07-B-${suffix}`,
          barcode: `LOC-F07B-${suffix}`,
          path: 'W1 > B',
          depth: 1,
          warehouseId: wh1Id,
          typeId: lt1.id,
        },
        {
          id: locCId,
          name: 'قفسه C',
          code: `F07-C-${suffix}`,
          barcode: `LOC-F07C-${suffix}`,
          path: 'W2 > C',
          depth: 1,
          warehouseId: wh2Id,
          typeId: lt2.id,
        },
      ],
    });

    mgrAllToken = jwtService.sign({
      sub: mgrAllId,
      username: `f07_mgr_all_${suffix}`,
      role: Role.MANAGER,
      sid: `sid-f07a-${suffix}`,
    });
    mgrWh1Token = jwtService.sign({
      sub: mgrWh1Id,
      username: `f07_mgr_wh1_${suffix}`,
      role: Role.MANAGER,
      sid: `sid-f07w-${suffix}`,
    });
  });

  afterAll(async () => {
    await prisma.inventoryLog.deleteMany({
      where: { productId: { in: createdProductIds } },
    });
    await prisma.inventory.deleteMany({
      where: { productId: { in: createdProductIds } },
    });
    await prisma.product.deleteMany({
      where: { id: { in: createdProductIds } },
    });
    await prisma.userWarehouseAccess.deleteMany({
      where: { userId: { in: [mgrAllId, mgrWh1Id] } },
    });
    await prisma.location.deleteMany({
      where: { warehouseId: { in: [wh1Id, wh2Id] } },
    });
    await prisma.locationType.deleteMany({
      where: { warehouseId: { in: [wh1Id, wh2Id] } },
    });
    await prisma.warehouse.deleteMany({
      where: { id: { in: [wh1Id, wh2Id] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [mgrAllId, mgrWh1Id] } },
    });
    await app.close();
  });

  it('03.05-F07: per-location & per-warehouse kardex with openingBalance, product.unit, 400 on invalid dates, and neutralized intra-scope TRANSFER totals', async () => {
    const productId = randomUUID();
    createdProductIds.push(productId);
    await prisma.product.create({
      data: {
        id: productId,
        name: `کالای کاردکس F07 ${suffix}`,
        sku: `00F07-${suffix}`,
        searchTokens: ['f07', suffix],
        unit: 'ورق',
        minStock: 5,
      },
    });

    // 1) IN +20 on A
    const inRes = await request(app.getHttpServer())
      .post('/inventory')
      .set('Authorization', `Bearer ${mgrAllToken}`)
      .send({
        productId,
        locationId: locAId,
        quantity: 20,
        withoutPrice: true,
        note: 'ورود اولیه A',
      });
    expect(inRes.status).toBe(201);

    // 2) TRANSFER 5 from A -> B (both in W1)
    const txRes = await request(app.getHttpServer())
      .post('/inventory-transfer')
      .set('Authorization', `Bearer ${mgrAllToken}`)
      .send({
        productId,
        fromLocationId: locAId,
        toLocationId: locBId,
        quantity: 5,
        note: 'انتقال بین قفسه‌های یک انبار',
      });
    expect([200, 201]).toContain(txRes.status);

    // Wait 50ms so subsequent startDate falls cleanly after initial movements
    await new Promise((r) => setTimeout(r, 50));
    const afterTransferIso = new Date().toISOString();

    // Check location A: balance=15, totalIn=20, totalOut=5, unit='ورق', openingBalance=0
    const kardexA = await request(app.getHttpServer())
      .get(`/inventory/kardex/${productId}?locationId=${locAId}`)
      .set('Authorization', `Bearer ${mgrAllToken}`);
    expect(kardexA.status).toBe(200);
    expect(kardexA.body.product.unit).toBe('ورق');
    expect(kardexA.body.openingBalance).toBe(0);
    expect(kardexA.body.currentStock).toBe(15);
    expect(kardexA.body.summary.totalIn).toBe(20);
    expect(kardexA.body.summary.totalOut).toBe(5);
    expect(kardexA.body.rows.data[0].balance).toBe(15);

    // Check location B: balance=5, totalIn=5, totalOut=0
    const kardexB = await request(app.getHttpServer())
      .get(`/inventory/kardex/${productId}?locationId=${locBId}`)
      .set('Authorization', `Bearer ${mgrAllToken}`);
    expect(kardexB.status).toBe(200);
    expect(kardexB.body.openingBalance).toBe(0);
    expect(kardexB.body.currentStock).toBe(5);
    expect(kardexB.body.summary.totalIn).toBe(5);
    expect(kardexB.body.summary.totalOut).toBe(0);
    expect(kardexB.body.rows.data[0].balance).toBe(5);

    // Check warehouse W1 (intra-scope transfer neutralized!): currentStock=20, totalIn=20, totalOut=0
    const kardexW1 = await request(app.getHttpServer())
      .get(`/inventory/kardex/${productId}?warehouseId=${wh1Id}`)
      .set('Authorization', `Bearer ${mgrAllToken}`);
    expect(kardexW1.status).toBe(200);
    expect(kardexW1.body.openingBalance).toBe(0);
    expect(kardexW1.body.currentStock).toBe(20);
    expect(kardexW1.body.summary.totalIn).toBe(20);
    expect(kardexW1.body.summary.totalOut).toBe(0);
    expect(kardexW1.body.rows.data[0].balance).toBe(20);

    // Check subsequent empty period with startDate -> openingBalance must still reflect prior movements!
    const nextA = await request(app.getHttpServer())
      .get(
        `/inventory/kardex/${productId}?locationId=${locAId}&startDate=${encodeURIComponent(afterTransferIso)}`,
      )
      .set('Authorization', `Bearer ${mgrAllToken}`);
    expect(nextA.status).toBe(200);
    expect(nextA.body.openingBalance).toBe(15);
    expect(nextA.body.rows.data).toHaveLength(0);

    const nextB = await request(app.getHttpServer())
      .get(
        `/inventory/kardex/${productId}?locationId=${locBId}&startDate=${encodeURIComponent(afterTransferIso)}`,
      )
      .set('Authorization', `Bearer ${mgrAllToken}`);
    expect(nextB.status).toBe(200);
    expect(nextB.body.openingBalance).toBe(5);

    const nextW1 = await request(app.getHttpServer())
      .get(
        `/inventory/kardex/${productId}?warehouseId=${wh1Id}&startDate=${encodeURIComponent(afterTransferIso)}`,
      )
      .set('Authorization', `Bearer ${mgrAllToken}`);
    expect(nextW1.status).toBe(200);
    expect(nextW1.body.openingBalance).toBe(20);

    // Invalid startDate / endDate -> 400 (never 500)
    const badStart = await request(app.getHttpServer())
      .get(`/inventory/kardex/${productId}?startDate=not-a-date`)
      .set('Authorization', `Bearer ${mgrAllToken}`);
    expect(badStart.status).toBe(400);

    const badEnd = await request(app.getHttpServer())
      .get(`/inventory/kardex/${productId}?endDate=invalid-date`)
      .set('Authorization', `Bearer ${mgrAllToken}`);
    expect(badEnd.status).toBe(400);

    // Restricted manager querying W2 or locC -> 403
    const forbiddenWh = await request(app.getHttpServer())
      .get(`/inventory/kardex/${productId}?warehouseId=${wh2Id}`)
      .set('Authorization', `Bearer ${mgrWh1Token}`);
    expect(forbiddenWh.status).toBe(403);

    const forbiddenLoc = await request(app.getHttpServer())
      .get(`/inventory/kardex/${productId}?locationId=${locCId}`)
      .set('Authorization', `Bearer ${mgrWh1Token}`);
    expect(forbiddenLoc.status).toBe(403);
  });

  it('03.05-F08: unifies /export/kardex.xlsx and /inventory/kardex/:id?format=excel with Persian SKU Content-Disposition, WarehouseAccess, and <= minStock parity', async () => {
    const productId = randomUUID();
    const persianSku = `00فیلتر هوا ${suffix}`;
    createdProductIds.push(productId);

    await prisma.product.create({
      data: {
        id: productId,
        name: `کالای اکسل واحد ${suffix}`,
        sku: persianSku,
        searchTokens: ['f08', suffix],
        unit: 'عدد',
        minStock: 5,
      },
    });

    // Put exactly 5 in W1 (quantity === minStock === 5) and 2 in W2 (hidden from mgrWh1)
    await prisma.inventory.createMany({
      data: [
        { productId, locationId: locAId, quantity: 5 },
        { productId, locationId: locCId, quantity: 2 },
      ],
    });
    await prisma.inventoryLog.createMany({
      data: [
        {
          productId,
          locationId: locAId,
          quantity: 5,
          action: 'IN',
          source: 'MANUAL',
          note: 'ورود انبار ۱',
        },
        {
          productId,
          locationId: locCId,
          quantity: 2,
          action: 'IN',
          source: 'MANUAL',
          note: 'ورود انبار ۲',
        },
      ],
    });

    // 1) /export/inventory.xlsx for W1 -> quantity=5, minStock=5 -> 'زیر حداقل ⚠', leading zero preserved
    const invXlsxRes = await request(app.getHttpServer())
      .get(`/export/inventory.xlsx?warehouseId=${wh1Id}`)
      .set('Authorization', `Bearer ${mgrWh1Token}`)
      .buffer(true)
      .parse(binaryParser);
    expect(invXlsxRes.status).toBe(200);
    const invWb = readWorkbook(invXlsxRes);
    const invWs = invWb.Sheets[invWb.SheetNames[0]];
    const invRows = XLSX.utils.sheet_to_json<Record<string, any>>(invWs);
    const invRowIdx = invRows.findIndex((r) => r['کد کالا'] === persianSku);
    expect(invRowIdx).toBeGreaterThanOrEqual(0);
    expect(invRows[invRowIdx]['موجودی']).toBe(5);
    expect(invRows[invRowIdx]['حداقل موجودی']).toBe(5);
    expect(invRows[invRowIdx]['وضعیت']).toBe('زیر حداقل ⚠');

    // Check cell type of SKU cell in column A is string (preserving leading zeros)
    const skuCell = invWs[`A${invRowIdx + 2}`];
    expect(skuCell?.t).toBe('s');
    expect(skuCell?.v).toBe(persianSku);

    // 2) Both /export/kardex.xlsx and /inventory/kardex/:id?format=excel return identical Persian Kardex structure,
    // RFC5987 Content-Disposition for Persian/space SKU, and exclude W2 rows for restricted mgrWh1!
    const [exportKardexRes, invKardexRes] = await Promise.all([
      request(app.getHttpServer())
        .get(`/export/kardex.xlsx?productId=${productId}`)
        .set('Authorization', `Bearer ${mgrWh1Token}`)
        .buffer(true)
        .parse(binaryParser),
      request(app.getHttpServer())
        .get(`/inventory/kardex/${productId}?format=excel`)
        .set('Authorization', `Bearer ${mgrWh1Token}`)
        .buffer(true)
        .parse(binaryParser),
    ]);

    expect(exportKardexRes.status).toBe(200);
    expect(invKardexRes.status).toBe(200);
    expect(exportKardexRes.headers['content-disposition']).toContain(
      "filename*=UTF-8''",
    );
    expect(invKardexRes.headers['content-disposition']).toContain(
      "filename*=UTF-8''",
    );

    const exportWb = readWorkbook(exportKardexRes);
    const invKardexWb = readWorkbook(invKardexRes);
    const exportRows = XLSX.utils.sheet_to_json<Record<string, any>>(
      exportWb.Sheets[exportWb.SheetNames[0]],
    );
    const invKardexRows = XLSX.utils.sheet_to_json<Record<string, any>>(
      invKardexWb.Sheets[invKardexWb.SheetNames[0]],
    );

    expect(exportRows).toHaveLength(1);
    expect(invKardexRows).toHaveLength(1);
    expect(exportRows[0]).toMatchObject({
      'نوع حرکت': 'ورود',
      مکان: 'قفسه A',
      وارد: 5,
      مانده: 5,
    });
    expect(invKardexRows[0]).toEqual(exportRows[0]);
  });
});
