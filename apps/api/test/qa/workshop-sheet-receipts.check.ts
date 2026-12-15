import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../src/prisma/prisma.service';
import { InventoryOperationService } from '../../src/inventory-operation/inventory-operation.service';
import { EventsGateway } from '../../src/realtime/events.gateway';
import { JwtService } from '@nestjs/jwt';
import { WoodIndustryService } from '../../src/wood-industry/wood-industry.service';
import { SheetReceiptsService } from '../../src/wood-industry/sheet-receipts.service';

// Run against a disposable, migrated QA database. Each run owns its fixtures.
async function main() {
  if (
    !process.env.DATABASE_URL ||
    new URL(process.env.DATABASE_URL).pathname !==
      '/warehouse_sheet_receipts_qa'
  ) {
    throw new Error(
      'A dedicated warehouse_sheet_receipts_qa database is required.',
    );
  }
  const db = new PrismaService();
  try {
    const tag = randomUUID();
    const warehouse = await db.warehouse.create({
      data: { code: tag, name: 'MDF' },
    });
    const type = await db.locationType.create({
      data: { warehouseId: warehouse.id, name: 'Shelf', depth: 1 },
    });
    const location = await db.location.create({
      data: {
        code: tag,
        name: 'A',
        barcode: tag,
        path: 'A',
        depth: 1,
        typeId: type.id,
        warehouseId: warehouse.id,
      },
    });
    const product = await db.product.create({
      data: { sku: tag, name: 'MDF white' },
    });
    const bom = await db.billOfMaterials.create({
      data: { code: tag, name: 'MDF', productId: product.id },
    });
    const order = await db.productionOrder.create({
      data: {
        code: tag,
        bomId: bom.id,
        productId: product.id,
        warehouseId: warehouse.id,
        targetQuantity: 1,
      },
    });
    const user = await db.user.create({
      data: {
        username: tag,
        fullName: 'QA',
        password: 'unused',
        role: 'STAFF',
      },
    });
    const events = new EventsGateway(new JwtService(), db);
    const stock = new InventoryOperationService(db, events);
    const service = new SheetReceiptsService(
      db,
      stock,
      new WoodIndustryService(db, { post: async () => ({ id: "check", number: 0 }) } as any, events, stock),
      events,
    );
    const productId = product.id,
      locationId = location.id;
    await db.inventory.create({ data: { productId, locationId, quantity: 4 } });
    const issue = {
      kind: 'issue' as const,
      data: {
        productId,
        locationId,
        lengthMm: 2800,
        widthMm: 1220,
        thicknessMm: 16,
        quantity: 3,
        requestId: randomUUID(),
      },
    };
    const record = (entry: Parameters<typeof service.record>[2]) =>
      service.record(order.id, user.id, entry);
    const balance = async () =>
      (
        await db.inventory.findUniqueOrThrow({
          where: { productId_locationId: { productId, locationId } },
        })
      ).quantity;
    const [a, b] = await Promise.all([record(issue), record(issue)]);
    assert.equal(a.id, b.id);
    assert.equal(await balance(), 1);
    await assert.rejects(
      record({ ...issue, data: { ...issue.data, quantity: 2 } }),
    );
    await assert.rejects(
      record({ ...issue, data: { ...issue.data, requestId: randomUUID() } }),
    );
    const sheetReturn = {
      kind: 'return' as const,
      issueId: a.id,
      data: { requestId: randomUUID(), quantity: 1 },
    };
    await Promise.all([record(sheetReturn), record(sheetReturn)]);
    assert.equal(await balance(), 2);
    const offcut = {
      kind: 'offcut' as const,
      issueId: a.id,
      data: {
        requestId: randomUUID(),
        lengthMm: 800,
        widthMm: 1200,
        shelfLocation: 'P3',
        colorCode: 'W',
      },
    };
    await Promise.all([record(offcut), record(offcut)]);
    assert.equal(
      await db.woodOffcut.count({ where: { sourceOrderId: order.id } }),
      1,
    );
    assert.equal(await balance(), 2);
    await assert.rejects(
      record({
        ...sheetReturn,
        data: { requestId: randomUUID(), quantity: 2 },
      }),
    );
    await assert.rejects(
      record({
        ...offcut,
        data: { ...offcut.data, requestId: randomUUID(), widthMm: 3000 },
      }),
    );
    const ledger = await service.list(order.id);
    assert.equal(ledger.issues.length, 1);
    assert.equal(ledger.issues[0].returns.length, 2);
    const concurrent = await Promise.allSettled(
      [1, 2].map(() =>
        record({
          ...sheetReturn,
          data: { requestId: randomUUID(), quantity: 1 },
        }),
      ),
    );
    assert.equal(concurrent.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await balance(), 3);
    console.log(
      'PASS: issue, full return, offcut, receipt replay, insufficient stock and simultaneous returns',
    );
  } finally {
    await db.$disconnect();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
