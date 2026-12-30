/**
 * Safe development-only baseline seed for Codespaces / fresh local dev databases.
 * Never runs in production (NODE_ENV=production) and never overwrites existing records.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.log('⏭️  Skipping dev seed in production.');
    return;
  }

  const existingWarehouse = await prisma.warehouse.findFirst({
    where: { code: 'W01' },
  });

  if (!existingWarehouse) {
    const warehouse = await prisma.warehouse.create({
      data: {
        code: 'W01',
        name: 'انبار مرکزی (توسعه)',
      },
    });

    const floorType = await prisma.locationType.create({
      data: {
        warehouseId: warehouse.id,
        name: 'طبقه',
        depth: 0,
      },
    });

    const shelfType = await prisma.locationType.create({
      data: {
        warehouseId: warehouse.id,
        name: 'قفسه',
        depth: 1,
      },
    });

    const floor1 = await prisma.location.create({
      data: {
        warehouseId: warehouse.id,
        typeId: floorType.id,
        code: 'W01-01',
        name: 'طبقه ۱',
        barcode: 'LOC-W01-01',
        path: 'طبقه ۱',
        depth: 0,
      },
    });

    await prisma.location.create({
      data: {
        warehouseId: warehouse.id,
        typeId: shelfType.id,
        parentId: floor1.id,
        code: 'W01-01-01',
        name: 'قفسه ۱',
        barcode: 'LOC-W01-01-01',
        path: 'طبقه ۱ > قفسه ۱',
        depth: 1,
      },
    });

    console.log('✅ Dev warehouse W01 and default location W01-01-01 created.');
  } else {
    console.log('ℹ️  Warehouse W01 already exists, skipping dev warehouse seed.');
  }
}

main()
  .catch((e) => {
    console.error('❌ Dev seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
