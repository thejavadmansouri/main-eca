import 'reflect-metadata';
import { PrismaClient } from '@prisma/client';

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

import { InventoryOperationService } from '../src/inventory-operation/inventory-operation.service';
import { InventoryService } from '../src/inventory/inventory.service';
import { ReservationService } from '../src/inventory/reservation.service';
import { SystemLocationsService } from '../src/inventory/system-locations.service';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(120_000);

describe('03.05-F01 Real 2-Connection PostgreSQL Concurrency — zeroOutNegatives', () => {
  let prismaConn1: PrismaService;
  let prismaConn2: PrismaService;
  let prismaConn3: PrismaService;
  let op1: InventoryOperationService;
  let op2: InventoryOperationService;
  let op3: InventoryOperationService;
  let inventoryService: InventoryService;
  let sysLocs: SystemLocationsService;

  const suffix = Date.now().toString(36);
  const createdWarehouseIds: string[] = [];
  const createdProductIds: string[] = [];

  beforeAll(async () => {
    prismaConn1 = new PrismaService();
    prismaConn2 = new PrismaService();
    prismaConn3 = new PrismaService();
    await Promise.all([
      prismaConn1.$connect(),
      prismaConn2.$connect(),
      prismaConn3.$connect(),
    ]);

    const noopRealtime = { broadcast: jest.fn() } as any;
    op1 = new InventoryOperationService(prismaConn1, noopRealtime);
    op2 = new InventoryOperationService(prismaConn2, noopRealtime);
    op3 = new InventoryOperationService(prismaConn3, noopRealtime);
    const reservations = new ReservationService(prismaConn1);
    inventoryService = new InventoryService(prismaConn1, op1, reservations);
    sysLocs = new SystemLocationsService();
  });

  afterAll(async () => {
    for (const pid of createdProductIds) {
      await prismaConn1.inventoryLog.deleteMany({ where: { productId: pid } });
      await prismaConn1.inventory.deleteMany({ where: { productId: pid } });
      await prismaConn1.product.deleteMany({ where: { id: pid } });
    }
    for (const wid of createdWarehouseIds) {
      await prismaConn1.location.deleteMany({ where: { warehouseId: wid } });
      await prismaConn1.locationType.deleteMany({ where: { warehouseId: wid } });
      await prismaConn1.warehouse.deleteMany({ where: { id: wid } });
    }
    await Promise.all([
      prismaConn1.$disconnect(),
      prismaConn2.$disconnect(),
      prismaConn3.$disconnect(),
    ]);
  });

  async function seedNegativeUnregFixture(tag: string) {
    const wh = await prismaConn1.warehouse.create({
      data: { code: `F01W-${tag}-${suffix}`, name: `انبار تست F01 ${tag}` },
    });
    createdWarehouseIds.push(wh.id);

    const locType = await prismaConn1.locationType.create({
      data: { warehouseId: wh.id, name: 'قفسه', depth: 1 },
    });

    const shelfA = await prismaConn1.location.create({
      data: {
        name: 'قفسه A1',
        code: `F01A-${tag}-${suffix}`,
        barcode: `LOC-F01A-${tag}-${suffix}`,
        path: `${wh.code} > A1`,
        depth: 1,
        warehouseId: wh.id,
        typeId: locType.id,
      },
    });

    const unregId = await prismaConn1.$transaction((tx) =>
      sysLocs.unregisteredStock(tx, wh.id),
    );

    const product = await prismaConn1.product.create({
      data: {
        name: `کالا F01 ${tag}`,
        sku: `F01-SKU-${tag}-${suffix}`,
        searchTokens: ['f01', tag],
        unit: 'عدد',
      },
    });
    createdProductIds.push(product.id);

    // Start at -5 on SYS-UNREG with matching SALE ledger entry (-5)
    await op1.execute({
      type: 'SALE',
      productId: product.id,
      locationId: unregId,
      quantity: 5,
      allowNegative: true,
      source: 'SALE',
      note: 'فروش اولیه ثبت‌نشده',
    });

    return { wh, shelfA, unregId, product };
  }

  it('03.05-F01: deterministic 2-connection barrier between SALE (allowNegative) and IN (zeroOutNegatives) keeps Inventory === Kardex', async () => {
    const { shelfA, unregId, product } = await seedNegativeUnregFixture('barrier');

    // Connection 1 starts a transaction, decrements SYS-UNREG from -5 to -8 (holds row lock),
    // signals when ready, and commits 150ms later AFTER Connection 2 has already called zeroOutNegatives.
    let releaseConn1Lock!: () => void;
    const conn1Locked = new Promise<void>((resolve) => {
      releaseConn1Lock = resolve;
    });

    const conn1Promise = prismaConn1.$transaction(async (tx) => {
      await op1.execute(
        {
          type: 'SALE',
          productId: product.id,
          locationId: unregId,
          quantity: 3,
          allowNegative: true,
          source: 'SALE',
          note: 'فروش هم‌زمان روی منفی',
        },
        tx,
      );
      releaseConn1Lock();
      await new Promise((r) => setTimeout(r, 150));
    });

    await conn1Locked;

    // Connection 2 runs IN (+10) on shelfA concurrently while Connection 1 holds lock on SYS-UNREG.
    // Without FOR UPDATE, Connection 2 reads stale -5, overwrites -8 -> 0, and logs ADJUST +5 (divergence of 3!).
    // With FOR UPDATE, Connection 2 waits for Connection 1 to commit -8, then zeroes -8 -> 0 with ADJUST +8.
    const conn2Promise = op2.execute({
      type: 'IN',
      productId: product.id,
      locationId: shelfA.id,
      quantity: 10,
      source: 'MANUAL',
      note: 'ورود هم‌زمان',
    });

    await Promise.all([conn1Promise, conn2Promise]);

    const invSum = await prismaConn1.inventory.aggregate({
      where: { productId: product.id },
      _sum: { quantity: true },
    });
    const kardex = await inventoryService.kardex(product.id, {});
    const adjustLogs = await prismaConn1.inventoryLog.findMany({
      where: { productId: product.id, action: 'ADJUST' },
    });

    expect(invSum._sum.quantity).toBe(10);
    expect(kardex.currentStock).toBe(10);
    expect(kardex.rows.data[0].balance).toBe(10);
    expect(adjustLogs).toHaveLength(1);
    expect(adjustLogs[0].quantity).toBe(8);
  });

  it('03.05-F01: concurrent Promise.all IN (+10, +20) from -5 on SYS-UNREG writes exactly ONE ADJUST (+5) and matches Kardex', async () => {
    const { shelfA, product } = await seedNegativeUnregFixture('two-in');

    // Run on two independent DB connections concurrently
    await Promise.all([
      op1.execute({
        type: 'IN',
        productId: product.id,
        locationId: shelfA.id,
        quantity: 10,
        source: 'MANUAL',
        note: 'ورود اول',
      }),
      op2.execute({
        type: 'IN',
        productId: product.id,
        locationId: shelfA.id,
        quantity: 20,
        source: 'MANUAL',
        note: 'ورود دوم',
      }),
    ]);

    const invSum = await prismaConn1.inventory.aggregate({
      where: { productId: product.id },
      _sum: { quantity: true },
    });
    const kardex = await inventoryService.kardex(product.id, {});
    const adjustLogs = await prismaConn1.inventoryLog.findMany({
      where: { productId: product.id, action: 'ADJUST' },
    });

    expect(invSum._sum.quantity).toBe(30);
    expect(kardex.currentStock).toBe(30);
    expect(kardex.rows.data[0].balance).toBe(30);
    expect(adjustLogs).toHaveLength(1);
    expect(adjustLogs[0].quantity).toBe(5);
  });

  it('03.05-F01: Promise.all concurrent IN (+10, +20) and SALE (allowNegative: true, qty 3) from -5 on SYS-UNREG maintains SUM(Inventory) === kardex().rows.data[0].balance', async () => {
    const { shelfA, unregId, product } = await seedNegativeUnregFixture('three-way');

    await Promise.all([
      op1.execute({
        type: 'IN',
        productId: product.id,
        locationId: shelfA.id,
        quantity: 10,
        source: 'MANUAL',
        note: 'ورود ۱۰',
      }),
      op2.execute({
        type: 'IN',
        productId: product.id,
        locationId: shelfA.id,
        quantity: 20,
        source: 'MANUAL',
        note: 'ورود ۲۰',
      }),
      op3.execute({
        type: 'SALE',
        productId: product.id,
        locationId: unregId,
        quantity: 3,
        allowNegative: true,
        source: 'SALE',
        note: 'فروش هم‌زمان ۳',
      }),
    ]);

    const invSum = await prismaConn1.inventory.aggregate({
      where: { productId: product.id },
      _sum: { quantity: true },
    });
    const kardex = await inventoryService.kardex(product.id, {});
    const adjustLogs = await prismaConn1.inventoryLog.findMany({
      where: { productId: product.id, action: 'ADJUST' },
    });
    const adjustTotal = adjustLogs.reduce((s, l) => s + l.quantity, 0);

    // Every Inventory row change must match Kardex running balance exactly
    expect(invSum._sum.quantity).toBe(kardex.rows.data[0].balance);
    expect(kardex.currentStock).toBe(kardex.rows.data[0].balance);

    // Real deficit zeroed out is 5 (if SALE ran last -> inventory 27) or 8 (if SALE ran before an IN -> inventory 30)
    const unregRow = await prismaConn1.inventory.findUnique({
      where: { productId_locationId: { productId: product.id, locationId: unregId } },
    });
    if (unregRow?.quantity === -3) {
      expect(invSum._sum.quantity).toBe(27);
      expect(adjustLogs).toHaveLength(1);
      expect(adjustTotal).toBe(5);
    } else {
      expect(unregRow?.quantity).toBe(0);
      expect(invSum._sum.quantity).toBe(30);
      expect(adjustTotal).toBe(8);
    }
  });
});
