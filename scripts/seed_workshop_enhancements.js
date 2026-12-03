const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding MDF workshop enhancements...');

  // 1. Seed sample Reusable Offcuts if empty
  const offcutsCount = await prisma.woodOffcut.count();
  if (offcutsCount === 0) {
    console.log('Seeding initial offcuts...');
    await prisma.woodOffcut.createMany({
      data: [
        {
          barcode: 'OFC-1200x600-P301',
          materialType: 'ام‌دی‌اف سفید صابونی ۱۶ میل پاک‌چوب',
          colorCode: 'سفید صابونی ۴۱۰',
          lengthMm: 1200,
          widthMm: 600,
          thicknessMm: 16,
          areaSqM: 0.72,
          estimatedValue: 1296000,
          shelfLocation: 'انبار پرتی P3 - طبقه ۱',
          status: 'AVAILABLE',
          notes: 'لبه‌ها کاملاً گونیا و بدون لب‌پریدگی، مناسب برای کفی و طبقات کمد',
        },
        {
          barcode: 'OFC-950x480-P302',
          materialType: 'هایگلاس طرح سنگ دارک AGT',
          colorCode: 'مشکی رگه‌دار کد ۳۸۰',
          lengthMm: 950,
          widthMm: 480,
          thicknessMm: 16,
          areaSqM: 0.456,
          estimatedValue: 1824000,
          shelfLocation: 'انبار پرتی P3 - طبقه ۲',
          status: 'AVAILABLE',
          notes: 'روکش کاملاً سلفون‌دار، عالی برای درب کشوی جزیره',
        },
        {
          barcode: 'OFC-800x350-P205',
          materialType: 'ام‌دی‌اف گردویی برجسته ایزوفام',
          colorCode: 'گردویی آمریکایی کد ۷۰۲',
          lengthMm: 800,
          widthMm: 350,
          thicknessMm: 16,
          areaSqM: 0.28,
          estimatedValue: 616000,
          shelfLocation: 'انبار پرتی P2 - سبد پرتی‌های کوچک',
          status: 'AVAILABLE',
          notes: 'مناسب باکس دکوری یا زیرپایی یونیت',
        },
      ],
    });
    console.log('✅ Created sample reusable offcuts.');
  }

  // 2. Seed Tools if empty
  const toolsCount = await prisma.workshopTool.count();
  if (toolsCount === 0) {
    console.log('Seeding workshop tools...');
    await prisma.workshopTool.createMany({
      data: [
        {
          code: 'BLD-01',
          name: 'تیغ‌اره دیسکی اصلی فرود ۳۰۰ میلی‌متر (Freud 300mm)',
          toolType: 'MAIN_SAW',
          machineName: 'پانل‌بر کاتینگ پایون',
          currentUsage: 840,
          maxThreshold: 1500,
          sharpeningCount: 2,
          status: 'ACTIVE',
          notes: 'تیغ‌اره ایتالیایی ۹۶ دندانه مخصوص هایگلاس بدون لب‌پریدگی',
        },
        {
          code: 'SCR-01',
          name: 'تیغ‌اره خط‌زن دو تکه ۱۲۰ میلی‌متر (Scorer Blade)',
          toolType: 'SCORER_SAW',
          machineName: 'پانل‌بر کاتینگ پایون',
          currentUsage: 990,
          maxThreshold: 1200,
          sharpeningCount: 3,
          status: 'ACTIVE',
          notes: 'تنظیم لقی خط‌زن متناسب با ضخامت ورق‌های ملامینه',
        },
        {
          code: 'CNC-01',
          name: 'مته شیارزن مارپیچ تنگستن ۱۰ میلی‌متر (Spiral CNC Bit)',
          toolType: 'CNC_BIT',
          machineName: 'سی‌ان‌سی تخت ۳ محوره',
          currentUsage: 48,
          maxThreshold: 60,
          sharpeningCount: 1,
          status: 'ACTIVE',
          notes: 'ساعت کارکرد محاسبه می‌شود (آستانه: ۶۰ ساعت اسپیندل)',
        },
        {
          code: 'HNG-01',
          name: 'مته گازورزن لولا ۳۵ میلی‌متر کارباید (Hinge Boring Bit)',
          toolType: 'ROUTER_BIT',
          machineName: 'دستگاه چند محوره سوراخ‌کاری',
          currentUsage: 72,
          maxThreshold: 80,
          sharpeningCount: 4,
          status: 'ACTIVE',
          notes: 'سوراخ‌کاری جای کاسه لولای آرام‌بند',
        },
      ],
    });
    console.log('✅ Created workshop tools.');
  }

  console.log('🎉 Done seeding enhancements!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
