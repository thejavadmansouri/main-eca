const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const customerId = 'e9b3cc28-a97a-4ebf-895f-127eaa6bb43f';
  const customer = await prisma.customer.findUnique({ where: { id: customerId } });
  if (!customer) throw new Error('Customer not found');

  const adminUser = await prisma.user.findFirst();
  const warehouse = await prisma.warehouse.findFirst();

  console.log('Seeding official sale invoices for Mirzayi...');

  // 1. Invoice 1: 145,000,000 Tomans (Credit / Cheque)
  const inv1 = await prisma.saleInvoice.create({
    data: {
      number: 14040182,
      customerId,
      userId: adminUser?.id,
      warehouseId: warehouse?.id || 'default-wh',
      subtotal: 1450000000,
      discount: 0,
      total: 1450000000,
      paidAmount: 600000000,
      dueAmount: 850000000,
      status: 'CONFIRMED',
      note: 'فاکتور پروژه کابینت مدرن AGT و یونیت‌های کمد دیواری - با اعمال اعتبار و چک صیادی',
      createdAt: new Date(Date.now() - 5 * 24 * 3600 * 1000),
    },
  });

  // 2. Invoice 2: 42,000,000 Tomans (Paid in full)
  const inv2 = await prisma.saleInvoice.create({
    data: {
      number: 14040195,
      customerId,
      userId: adminUser?.id,
      warehouseId: warehouse?.id || 'default-wh',
      subtotal: 420000000,
      discount: 25200000, // 6% Gold tier discount
      total: 394800000,
      paidAmount: 394800000,
      dueAmount: 0,
      status: 'CONFIRMED',
      note: 'خدمات برش CNC و نوار لبه PVC - با کسر تخفیف ۶٪ رده طلایی کاردو',
      createdAt: new Date(Date.now() - 2 * 24 * 3600 * 1000),
    },
  });

  // 3. Receipt Payment for Cash part
  await prisma.receipt.create({
    data: {
      customerId,
      userId: adminUser?.id,
      amount: 600000000,
      method: 'CASH',
      note: 'پیش‌پرداخت نقدی قرارداد کابینت ویلای دماوند',
      createdAt: new Date(Date.now() - 5 * 24 * 3600 * 1000),
    },
  });

  // 4. Update Customer Ledger
  await prisma.customerLedger.create({
    data: {
      customerId,
      type: 'INVOICE',
      amount: 850000000, // مانده نسیه بدهکار
      refId: inv1.id,
      description: 'مانده فاکتور فروش شماره ۱۴۰۴۰۱۸۲ (نسیه سررسیددار)',
    },
  });

  console.log('Invoices and ledger seeded successfully for Mirzayi!');
}

main().catch(console.error).finally(() => prisma.$disconnect());
