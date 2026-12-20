import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { InventoryAction, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import request from 'supertest';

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
  process.env.JWT_SECRET || 'kardo-wave4-postgres-e2e-secret-at-least-32';

import { AppModule } from '../src/app.module';
import { AppExceptionFilter } from '../src/common/filters/app-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(120_000);

describe('Wave 4 Domain 03 Real PostgreSQL HTTP E2E — F09 Idempotency & Active Guards, F10 Location/Logs Contract', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const suffix = Date.now().toString(36);
  const whAId = randomUUID();
  const whBId = randomUUID();
  const locActiveId = randomUUID();
  const locInactiveId = randomUUID();
  const locDeletedId = randomUUID();
  const locBId = randomUUID();
  const activeProductId = randomUUID();
  const deletedProductId = randomUUID();
  const mgrAId = randomUUID();
  const sessionId = randomUUID();

  let mgrAToken: string;
  const createdIdempotencyKeys: string[] = [];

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

    const pwdHash = await argon2.hash('KardoWave4#123');
    await prisma.user.create({
      data: {
        id: mgrAId,
        username: `w4_mgr_${suffix}`,
        password: pwdHash,
        fullName: 'مدیر تست موج ۴',
        role: Role.MANAGER,
        isActive: true,
        activeSessionId: `sid-w4-${suffix}`,
      },
    });

    await prisma.warehouse.createMany({
      data: [
        { id: whAId, code: `W4A-${suffix}`, name: 'انبار الف موج ۴' },
        { id: whBId, code: `W4B-${suffix}`, name: 'انبار ب موج ۴' },
      ],
    });

    await prisma.userWarehouseAccess.create({
      data: { userId: mgrAId, warehouseId: whAId },
    });

    const ltA = await prisma.locationType.create({
      data: { warehouseId: whAId, name: 'قفسه الف', depth: 1 },
    });
    const ltB = await prisma.locationType.create({
      data: { warehouseId: whBId, name: 'قفسه ب', depth: 1 },
    });

    await prisma.location.createMany({
      data: [
        {
          id: locActiveId,
          name: 'قفسه فعال',
          code: `W4-ACT-${suffix}`,
          barcode: `LOC-W4-ACT-${suffix}`,
          path: 'A > 1',
          depth: 1,
          warehouseId: whAId,
          typeId: ltA.id,
          isActive: true,
        },
        {
          id: locInactiveId,
          name: 'قفسه غیرفعال',
          code: `W4-INA-${suffix}`,
          barcode: `LOC-W4-INA-${suffix}`,
          path: 'A > 2',
          depth: 1,
          warehouseId: whAId,
          typeId: ltA.id,
          isActive: false,
        },
        {
          id: locDeletedId,
          name: 'قفسه حذف‌شده',
          code: `W4-DEL-${suffix}`,
          barcode: `LOC-W4-DEL-${suffix}`,
          path: 'A > 3',
          depth: 1,
          warehouseId: whAId,
          typeId: ltA.id,
          isActive: true,
          deletedAt: new Date(),
        },
        {
          id: locBId,
          name: 'قفسه انبار ب',
          code: `W4-B-${suffix}`,
          barcode: `LOC-W4-B-${suffix}`,
          path: 'B > 1',
          depth: 1,
          warehouseId: whBId,
          typeId: ltB.id,
          isActive: true,
        },
      ],
    });

    await prisma.product.createMany({
      data: [
        {
          id: activeProductId,
          name: `کالای فعال موج ۴ ${suffix}`,
          sku: `W4-ACT-${suffix}`,
          searchTokens: ['w4', 'active', suffix],
          unit: 'عدد',
          minStock: 2,
        },
        {
          id: deletedProductId,
          name: `کالای حذف‌شده موج ۴ ${suffix}`,
          sku: `W4-DEL-${suffix}`,
          searchTokens: ['w4', 'deleted', suffix],
          unit: 'عدد',
          minStock: 2,
          deletedAt: new Date(),
        },
      ],
    });

    await prisma.inventorySession.create({
      data: {
        id: sessionId,
        warehouseId: whAId,
        userId: mgrAId,
        status: 'OPEN',
      },
    });

    mgrAToken = jwtService.sign({
      sub: mgrAId,
      username: `w4_mgr_${suffix}`,
      role: Role.MANAGER,
      sid: `sid-w4-${suffix}`,
    });
  });

  afterAll(async () => {
    if (createdIdempotencyKeys.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          entity: 'InventoryOperationIdempotency',
          entityId: { in: createdIdempotencyKeys },
        },
      });
    }
    await prisma.inventoryLog.deleteMany({
      where: { productId: { in: [activeProductId, deletedProductId] } },
    });
    await prisma.inventory.deleteMany({
      where: { productId: { in: [activeProductId, deletedProductId] } },
    });
    await prisma.inventorySession.deleteMany({ where: { id: sessionId } });
    await prisma.productPrice.deleteMany({
      where: { productId: { in: [activeProductId, deletedProductId] } },
    });
    await prisma.product.deleteMany({
      where: { id: { in: [activeProductId, deletedProductId] } },
    });
    await prisma.userWarehouseAccess.deleteMany({ where: { userId: mgrAId } });
    await prisma.location.deleteMany({
      where: { warehouseId: { in: [whAId, whBId] } },
    });
    await prisma.locationType.deleteMany({
      where: { warehouseId: { in: [whAId, whBId] } },
    });
    await prisma.warehouse.deleteMany({
      where: { id: { in: [whAId, whBId] } },
    });
    await prisma.user.deleteMany({ where: { id: mgrAId } });
    await app.close();
  });

  it('03.05-F09: POST /inventory deduplicates sequential & concurrent idempotencyKey retries and returns 409 Conflict on payload mismatch', async () => {
    const idemKey = `w4-in-${suffix}`;
    createdIdempotencyKeys.push(idemKey);

    // Concurrent identical requests must execute only once via advisory lock
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/inventory')
        .set('Authorization', `Bearer ${mgrAToken}`)
        .send({
          productId: activeProductId,
          locationId: locActiveId,
          quantity: 10,
          withoutPrice: true,
          note: 'ورود یکتا هم‌زمان',
          idempotencyKey: idemKey,
        }),
      request(app.getHttpServer())
        .post('/inventory')
        .set('Authorization', `Bearer ${mgrAToken}`)
        .send({
          productId: activeProductId,
          locationId: locActiveId,
          quantity: 10,
          withoutPrice: true,
          note: 'ورود یکتا هم‌زمان',
          idempotencyKey: idemKey,
        }),
    ]);

    expect([200, 201]).toContain(r1.status);
    expect([200, 201]).toContain(r2.status);
    expect(r1.body.inventoryLogId).toBeTruthy();
    expect(r2.body.inventoryLogId).toBe(r1.body.inventoryLogId);

    // Sequential replay via Idempotency-Key header returns identical prior result
    const r3 = await request(app.getHttpServer())
      .post('/inventory')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .set('Idempotency-Key', idemKey)
      .send({
        productId: activeProductId,
        locationId: locActiveId,
        quantity: 10,
        withoutPrice: true,
        note: 'ورود یکتا هم‌زمان',
      });
    expect([200, 201]).toContain(r3.status);
    expect(r3.body.inventoryLogId).toBe(r1.body.inventoryLogId);

    // Reusing same key with DIFFERENT payload -> 409 Conflict
    const conflictRes = await request(app.getHttpServer())
      .post('/inventory')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        productId: activeProductId,
        locationId: locActiveId,
        quantity: 15,
        withoutPrice: true,
        note: 'ورود یکتا هم‌زمان',
        idempotencyKey: idemKey,
      });
    expect(conflictRes.status).toBe(409);

    // Reusing same key across different operation (OUT) -> 409 Conflict
    const crossOpConflict = await request(app.getHttpServer())
      .post('/inventory/out')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        productId: activeProductId,
        locationId: locActiveId,
        quantity: 10,
        idempotencyKey: idemKey,
      });
    expect(crossOpConflict.status).toBe(409);

    // Verify DB has exactly 10 units and 1 InventoryLog for this product
    const inv = await prisma.inventory.findUnique({
      where: {
        productId_locationId: {
          productId: activeProductId,
          locationId: locActiveId,
        },
      },
    });
    const logs = await prisma.inventoryLog.findMany({
      where: { productId: activeProductId, locationId: locActiveId },
    });
    expect(inv?.quantity).toBe(10);
    expect(logs).toHaveLength(1);
  });

  it('03.05-F09: rejects soft-deleted products and inactive/deleted locations across IN, OUT, scan-out, ADJUST, and voice/confirm with zero mutation', async () => {
    const logsBefore = await prisma.inventoryLog.count({
      where: { productId: { in: [activeProductId, deletedProductId] } },
    });

    // 1) Soft-deleted product on IN -> 404
    const inDeletedProd = await request(app.getHttpServer())
      .post('/inventory')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        productId: deletedProductId,
        locationId: locActiveId,
        quantity: 3,
        withoutPrice: true,
      });
    expect(inDeletedProd.status).toBe(404);

    // 2) Inactive location on IN -> 400
    const inInactiveLoc = await request(app.getHttpServer())
      .post('/inventory')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        productId: activeProductId,
        locationId: locInactiveId,
        quantity: 3,
        withoutPrice: true,
      });
    expect(inInactiveLoc.status).toBe(400);

    // 3) Soft-deleted location on OUT -> 400
    const outDeletedLoc = await request(app.getHttpServer())
      .post('/inventory/out')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        productId: activeProductId,
        locationId: locDeletedId,
        quantity: 1,
      });
    expect(outDeletedLoc.status).toBe(400);

    // 4) Soft-deleted product on OUT -> 404
    const outDeletedProd = await request(app.getHttpServer())
      .post('/inventory/out')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        productId: deletedProductId,
        locationId: locActiveId,
        quantity: 1,
      });
    expect(outDeletedProd.status).toBe(404);

    // 5) Inactive location on scan-out -> 400
    const scanOutInactive = await request(app.getHttpServer())
      .post('/inventory/scan-out')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        barcode: `W4-ACT-${suffix}`,
        locationId: locInactiveId,
        quantity: 1,
      });
    expect(scanOutInactive.status).toBe(400);

    // 6) Inactive location & deleted product on ADJUST -> 400 / 404
    const adjustInactive = await request(app.getHttpServer())
      .post('/inventory/adjust')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        productId: activeProductId,
        locationId: locInactiveId,
        targetQuantity: 5,
      });
    expect(adjustInactive.status).toBe(400);

    const adjustDeletedProd = await request(app.getHttpServer())
      .post('/inventory/adjust')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        productId: deletedProductId,
        locationId: locActiveId,
        targetQuantity: 5,
      });
    expect(adjustDeletedProd.status).toBe(404);

    // 7) Inactive location & deleted product on voice/confirm -> 400 / 404
    const voiceInactive = await request(app.getHttpServer())
      .post('/inventory/voice/confirm')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        productId: activeProductId,
        locationBarcode: `LOC-W4-INA-${suffix}`,
        quantity: 1,
        sessionId,
      });
    expect(voiceInactive.status).toBe(400);

    const voiceDeletedProd = await request(app.getHttpServer())
      .post('/inventory/voice/confirm')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        productId: deletedProductId,
        locationBarcode: `LOC-W4-ACT-${suffix}`,
        quantity: 1,
        sessionId,
      });
    expect(voiceDeletedProd.status).toBe(404);

    const logsAfter = await prisma.inventoryLog.count({
      where: { productId: { in: [activeProductId, deletedProductId] } },
    });
    expect(logsAfter).toBe(logsBefore);

    const inactiveInv = await prisma.inventory.findUnique({
      where: {
        productId_locationId: {
          productId: activeProductId,
          locationId: locInactiveId,
        },
      },
    });
    expect(inactiveInv).toBeNull();
  });

  it('03.05-F10: validates GET /inventory/location/:locationId contract/bounds and GET /inventory/logs limits, dates, COUNT rejection, and .999 Tehran end-of-day', async () => {
    // Seed a log right at 23:59:59.999 Tehran (+03:30)
    const boundaryAt = new Date('2026-05-10T23:59:59.999+03:30');
    const boundaryLog = await prisma.inventoryLog.create({
      data: {
        productId: activeProductId,
        locationId: locActiveId,
        quantity: 2,
        action: InventoryAction.OUT,
        note: 'تست مرز انتهای روز تهران',
        createdAt: boundaryAt,
      },
    });

    // GET /inventory/location/:locationId returns raw array (matching api.ts)
    const locRes = await request(app.getHttpServer())
      .get(`/inventory/location/${locActiveId}?limit=1&page=1`)
      .set('Authorization', `Bearer ${mgrAToken}`);
    expect(locRes.status).toBe(200);
    expect(Array.isArray(locRes.body)).toBe(true);
    expect(locRes.body).toHaveLength(1);

    // Out-of-scope warehouse -> 403
    const locForbidden = await request(app.getHttpServer())
      .get(`/inventory/location/${locBId}`)
      .set('Authorization', `Bearer ${mgrAToken}`);
    expect(locForbidden.status).toBe(403);

    // Missing location -> 404
    const locMissing = await request(app.getHttpServer())
      .get(`/inventory/location/${randomUUID()}`)
      .set('Authorization', `Bearer ${mgrAToken}`);
    expect(locMissing.status).toBe(404);

    // Excessive limit on location/:locationId -> 400
    const locBadLimit = await request(app.getHttpServer())
      .get(`/inventory/location/${locActiveId}?limit=9999`)
      .set('Authorization', `Bearer ${mgrAToken}`);
    expect(locBadLimit.status).toBe(400);

    // GET /inventory/logs rejects limit > 200, invalid dates, inverted dates, and dead COUNT
    const badLimit = await request(app.getHttpServer())
      .get('/inventory/logs?limit=100000')
      .set('Authorization', `Bearer ${mgrAToken}`);
    expect(badLimit.status).toBe(400);

    const badDate = await request(app.getHttpServer())
      .get('/inventory/logs?from=invalid')
      .set('Authorization', `Bearer ${mgrAToken}`);
    expect(badDate.status).toBe(400);

    const invertedDates = await request(app.getHttpServer())
      .get('/inventory/logs?from=2026-05-12&to=2026-05-10')
      .set('Authorization', `Bearer ${mgrAToken}`);
    expect(invertedDates.status).toBe(400);

    const deadCount = await request(app.getHttpServer())
      .get('/inventory/logs?action=COUNT')
      .set('Authorization', `Bearer ${mgrAToken}`);
    expect(deadCount.status).toBe(400);

    // End-of-day .999 precision on Tehran day includes boundaryLog
    const eodRes = await request(app.getHttpServer())
      .get(
        `/inventory/logs?productId=${activeProductId}&from=2026-05-10&to=2026-05-10`,
      )
      .set('Authorization', `Bearer ${mgrAToken}`);
    expect(eodRes.status).toBe(200);
    expect(
      (eodRes.body.items as Array<{ id: string }>).some(
        (item) => item.id === boundaryLog.id,
      ),
    ).toBe(true);

    // UTC :59 without milliseconds also upgrades to .999
    const eodUtcRes = await request(app.getHttpServer())
      .get(
        `/inventory/logs?productId=${activeProductId}&from=2026-05-10T00:00:00Z&to=2026-05-10T20:29:59Z`,
      )
      .set('Authorization', `Bearer ${mgrAToken}`);
    expect(eodUtcRes.status).toBe(200);
    expect(
      (eodUtcRes.body.items as Array<{ id: string }>).some(
        (item) => item.id === boundaryLog.id,
      ),
    ).toBe(true);
  });
});
