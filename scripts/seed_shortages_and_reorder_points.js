const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding shortages and reorder points (minStock)...');

  const warehouse = await prisma.warehouse.findFirst({ where: { isActive: true } });
  if (!warehouse) {
    console.log('No active warehouse found.');
    process.exit(1);
  }

  const user = await prisma.user.findFirst({ where: { username: 'admin' } });
  const mirzayi = await prisma.customer.findFirst({ where: { firstName: { contains: 'میرزایی' } } });

  // 1. Update some products with realistic minStock (نقطه سفارش)
  const products = await prisma.product.findMany({ take: 15 });
  console.log(`Found ${products.length} products to evaluate.`);

  // Set minStock on first 6 products
  const minStockValues = [40, 25, 100, 50, 80, 30];
  for (let i = 0; i < Math.min(products.length, minStockValues.length); i++) {
    const prod = products[i];
    await prisma.product.update({
      where: { id: prod.id },
      data: { minStock: minStockValues[i] },
    });
    console.log(`Updated product "${prod.name}" with minStock = ${minStockValues[i]}`);
  }

  // 2. Create realistic ProductShortage records
  const shortagesData = [
    {
      productName: products[0] ? products[0].name : 'ورق MDF واناچای تایلند ۱۶ میل مغز خام',
      productId: products[0] ? products[0].id : null,
      quantity: 50,
      warehouseId: warehouse.id,
      userId: user ? user.id : null,
      customerId: mirzayi ? mirzayi.id : null,
      status: 'OPEN',
      note: 'نیاز فوری خط برش CNC برای پروژه ویلای لواسان و کابینت میرزایی',
    },
    {
      productName: products[1] ? products[1].name : 'نوار پی‌وی‌سی ۲ میل مشکی سوپرمات عرض ۲۱',
      productId: products[1] ? products[1].id : null,
      quantity: 300,
      warehouseId: warehouse.id,
      userId: user ? user.id : null,
      status: 'OPEN',
      note: 'موجودی رول‌های مشکی لبه‌چسبان تمام شده و ۳ سفارش در صف انتظارند',
    },
    {
      productName: products[2] ? products[2].name : 'لولا گازور آرام‌بند کلیپسی بلوم اتریش (Blum)',
      productId: products[2] ? products[2].id : null,
      quantity: 120,
      warehouseId: warehouse.id,
      userId: user ? user.id : null,
      status: 'ORDERED',
      note: 'سفارش خرید به شرکت یراق گستر صادر شده؛ زمان تحویل فردا ظهر',
    },
    {
      productName: 'دستگیره مخفی پروفیلی شاخه‌ای مشکی مات (شاخه ۳ متری)',
      productId: null,
      quantity: 15,
      warehouseId: warehouse.id,
      userId: user ? user.id : null,
      customerId: mirzayi ? mirzayi.id : null,
      status: 'OPEN',
      note: 'تقاضای کارفرما جهت کمد دیواری بدون دستگیره',
    },
  ];

  for (const s of shortagesData) {
    const existing = await prisma.productShortage.findFirst({
      where: { productName: s.productName, status: s.status },
    });
    if (!existing) {
      await prisma.productShortage.create({ data: s });
      console.log(`Created shortage for: ${s.productName}`);
    }
  }

  console.log('Finished seeding shortages and reorder points.');
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
