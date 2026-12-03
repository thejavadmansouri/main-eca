const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding dashboard realistic data...');

  const warehouse = await prisma.warehouse.findFirst({ where: { isActive: true } });
  const user = await prisma.user.findFirst({ where: { username: 'admin' } });
  let customer = await prisma.customer.findFirst();
  if (!customer) {
    customer = await prisma.customer.create({
      data: {
        firstName: 'مهندس علیزاده',
        lastName: '(کارفرما)',
        creditLimit: 500000000,
        phones: { create: [{ phone: '09121234567' }] },
      },
    });
  }

  // 1. Cheques
  await prisma.cheque.deleteMany({ where: { number: { in: ['74829104', '38291055'] } } });
  await prisma.cheque.create({
    data: {
      number: '74829104',
      sayadId: '1234567890123456',
      amount: 450000000, // 45M Tomans (in Rials)
      bankName: 'بانک ملت',
      branch: 'شعبه مرکزی',
      holderName: 'مهندس علیزاده',
      dueDate: new Date(Date.now() + 2 * 86400000), // 2 days from now
      status: 'IN_HAND',
    },
  });
  await prisma.cheque.create({
    data: {
      number: '38291055',
      sayadId: '6543210987654321',
      amount: 280000000, // 28M Tomans
      bankName: 'بانک صادرات',
      branch: 'سعادت‌آباد',
      holderName: 'سرکار خانم رادمنش',
      dueDate: new Date(Date.now() + 6 * 86400000), // 6 days from now
      status: 'IN_HAND',
    },
  });
  console.log('✓ Created 2 upcoming cheques');

  // 2. Wood Orders
  let product = await prisma.product.findFirst();
  if (!product) {
    product = await prisma.product.create({
      data: {
        name: 'کابینت MDF سفارشی',
        sku: 'CAB-MDF-01',
        unit: 'دست',
        salePrice: 150000000,
        purchasePrice: 100000000,
        type: 'MANUFACTURED',
      },
    });
  }

  let bom = await prisma.billOfMaterials.findFirst();
  if (!bom) {
    bom = await prisma.billOfMaterials.create({
      data: {
        code: 'BOM-CAB-001',
        name: 'فرمول ساخت کابینت مدرن',
        productId: product.id,
        quantity: 1,
        unit: 'دست',
      },
    });
  }

  await prisma.productionOrder.deleteMany({
    where: { code: { in: ['WOOD-1405-ATTN-1', 'WOOD-1405-ATTN-2', 'WOOD-1405-PROG-3'] } },
  });

  const order1 = await prisma.productionOrder.create({
    data: {
      code: 'WOOD-1405-ATTN-1',
      bomId: bom.id,
      productId: product.id,
      targetQuantity: 1,
      completedQuantity: 0,
      scrapQuantity: 2,
      status: 'IN_PROGRESS',
      priority: 2,
      currentStage: 'CNC',
      progressPercent: 45,
      projectTitle: 'کابینت های‌گلاس و کمد دیواری فرمانیه',
      customerName: 'مهندس علیزاده',
      customerId: customer.id,
      notes: 'هشدار کیفیت: ۲ قطعه به علت پلیسه نوار نیازمند اصلاح و بازتولید در CNC است.',
    },
  });

  const order2 = await prisma.productionOrder.create({
    data: {
      code: 'WOOD-1405-ATTN-2',
      bomId: bom.id,
      productId: product.id,
      targetQuantity: 1,
      completedQuantity: 0,
      scrapQuantity: 0,
      status: 'DRAFT',
      priority: 1,
      currentStage: 'DESIGN_3D',
      progressPercent: 10,
      projectTitle: 'دکور فروشگاهی برج میلاد',
      customerName: 'شرکت پارس دکور',
      customerId: customer.id,
      notes: 'در انتظار پرداخت بیعانه یا مجوز اعتباری مدیر جهت صدور برگه خروج شیت به خط برش.',
    },
  });

  const order3 = await prisma.productionOrder.create({
    data: {
      code: 'WOOD-1405-PROG-3',
      bomId: bom.id,
      productId: product.id,
      targetQuantity: 1,
      completedQuantity: 0,
      scrapQuantity: 0,
      status: 'IN_PROGRESS',
      priority: 1,
      currentStage: 'EDGE_BANDING',
      progressPercent: 70,
      projectTitle: 'آشپزخانه ممبران کلاسیک پاسداران',
      customerName: 'سرکار خانم رادمنش',
      customerId: customer.id,
    },
  });
  console.log('✓ Created 3 realistic wood production orders');

  // 3. Today Sales & Profit
  const now = new Date();
  await prisma.saleInvoice.create({
    data: {
      warehouseId: warehouse.id,
      userId: user.id,
      customerId: customer.id,
      subtotal: 120000000,
      total: 120000000,
      paidAmount: 120000000,
      profit: 36000000,
      status: 'CONFIRMED',
      createdAt: now,
    },
  });
  await prisma.saleInvoice.create({
    data: {
      warehouseId: warehouse.id,
      userId: user.id,
      customerId: customer.id,
      subtotal: 65000000,
      total: 65000000,
      paidAmount: 65000000,
      profit: 19500000,
      status: 'CONFIRMED',
      createdAt: now,
    },
  });
  console.log('✓ Created 2 sales invoices for today');

  console.log('Seeding dashboard realistic data finished successfully.');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
