const { PrismaClient } = require('C:/warehouse-os/node_modules/@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('🧹 Cleaning test/smoke data and preparing realistic client project...');

  // 1. پاکسازی رکوردهای تست اسموک میرزایی
  const smokeOrders = await prisma.productionOrder.findMany({
    where: {
      OR: [
        { code: { contains: 'MIRZAYI' } },
        { customerName: { contains: 'تست' } },
        { code: { startsWith: 'TEST' } }
      ]
    },
    select: { id: true, code: true }
  });

  console.log(`Found ${smokeOrders.length} smoke orders to clean.`);
  for (const ord of smokeOrders) {
    // Delete related records first
    await prisma.cuttingListItem.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.woodOrderProfile.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.installationOrder.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.projectContract.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.productionOrderOperation.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.qualityCheck.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.productionOrder.delete({ where: { id: ord.id } });
    console.log(`Deleted smoke order ${ord.code}`);
  }

  // 2. یافتن یا ایجاد محصول استاندارد صنایع چوب
  let woodProduct = await prisma.product.findFirst({
    where: { sku: 'PRD-WOOD-CAB01' }
  });
  if (!woodProduct) {
    woodProduct = await prisma.product.create({
      data: {
        name: 'کابینت نئوکلاسیک رنگ پلی‌اورتان و کمد کلوزت‌روم',
        sku: 'PRD-WOOD-CAB01',
        description: 'ام‌دی‌اف مغز واناچای تایلند با رنگ پلی‌اورتان دوپوششه مات و یراق‌آلات آرام‌بند بلوم',
        unit: 'دست'
      }
    });
  }

  // 3. فرمول ساخت (BOM)
  let bom = await prisma.billOfMaterials.findFirst({
    where: { productId: woodProduct.id }
  });
  if (!bom) {
    bom = await prisma.billOfMaterials.create({
      data: {
        code: 'BOM-WOOD-RAD01',
        name: 'BOM کابینت نئوکلاسیک پروژه ولنجک',
        productId: woodProduct.id,
        quantity: 1,
        unit: 'پروژه',
        version: 1,
        isActive: true
      }
    });
  }

  // 4. ایجاد سفارش اصلی واقعی کارفرما: مهندس کیان رادمنش
  const orderCode = 'ORD-RADMANESH-1405';
  let radmaneshOrder = await prisma.productionOrder.findUnique({
    where: { code: orderCode }
  });

  const dueDate = new Date('2026-06-05T00:00:00.000Z'); // 1405/03/15

  if (!radmaneshOrder) {
    radmaneshOrder = await prisma.productionOrder.create({
      data: {
        code: orderCode,
        productId: woodProduct.id,
        bomId: bom.id,
        targetQuantity: 1,
        completedQuantity: 0,
        status: 'IN_PROGRESS',
        priority: 2, // اولویت بالا
        dueDate: dueDate,
        customerType: 'B2B',
        customerName: 'جناب مهندس کیان رادمنش',
        customerPhone: '09121112233',
        endClientName: 'پنت‌هاوس برج آرامش ولنجک',
        projectTitle: 'کابینت نئوکلاسیک پلی‌اورتان و کمد دیواری کلوزت‌روم (طبقه ۱۱)',
        currentStage: 'EDGE',
        customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'PAINT', 'QC_PACK', 'INST'],
        assignedInstaller: 'استاد علیرضا جلالی (تیم نصب ۱)',
        installerPhone: '09123334455',
        progressPercent: 35,
        notes: 'دقت میلی‌متری در رگه‌بندی تاج و پاخورها، رنگ پلی‌اورتان کد RAL 9010 مات ضدخش'
      }
    });
    console.log('✅ Created real client order:', radmaneshOrder.code);
  } else {
    // بروزرسانی برای اطمینان از صحت اطلاعات
    radmaneshOrder = await prisma.productionOrder.update({
      where: { id: radmaneshOrder.id },
      data: {
        customerName: 'جناب مهندس کیان رادمنش',
        customerPhone: '09121112233',
        endClientName: 'پنت‌هاوس برج آرامش ولنجک',
        projectTitle: 'کابینت نئوکلاسیک پلی‌اورتان و کمد دیواری کلوزت‌روم (طبقه ۱۱)',
        currentStage: 'EDGE',
        customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'PAINT', 'QC_PACK', 'INST'],
        assignedInstaller: 'استاد علیرضا جلالی (تیم نصب ۱)',
        installerPhone: '09123334455',
        progressPercent: 35
      }
    });
  }

  // 5. قطعات واقعی برگه برش (Cutting List)
  await prisma.cuttingListItem.deleteMany({ where: { productionOrderId: radmaneshOrder.id } });

  const parts = [
    {
      partName: 'درب کابینت هوایی راست - قاب‌دار ابزار خورده',
      materialType: 'MDF ۱۸ میل واناچای تایلند رنگ‌پذیر',
      lengthMm: 850,
      widthMm: 450,
      thicknessMm: 18,
      quantity: 4,
      grainDirection: 'LENGTHWISE',
      edgeL1: '2mm PVC همرنگ',
      edgeL2: '2mm PVC همرنگ',
      edgeW1: '2mm PVC همرنگ',
      edgeW2: '2mm PVC همرنگ',
      barcode: 'RAD-1405-P01',
      isCut: true,
      isEdged: true,
      isCncDone: false,
      isAssembled: false,
      currentStationCode: 'CNC',
      status: 'EDGE_DONE',
      notes: 'ماشین‌کاری شیار قاب نئوکلاسیک با تیغه پخ ۳۰ درجه'
    },
    {
      partName: 'درب کابینت هوایی چپ - قاب‌دار ابزار خورده',
      materialType: 'MDF ۱۸ میل واناچای تایلند رنگ‌پذیر',
      lengthMm: 850,
      widthMm: 450,
      thicknessMm: 18,
      quantity: 4,
      grainDirection: 'LENGTHWISE',
      edgeL1: '2mm PVC همرنگ',
      edgeL2: '2mm PVC همرنگ',
      edgeW1: '2mm PVC همرنگ',
      edgeW2: '2mm PVC همرنگ',
      barcode: 'RAD-1405-P02',
      isCut: true,
      isEdged: true,
      isCncDone: false,
      isAssembled: false,
      currentStationCode: 'CNC',
      status: 'EDGE_DONE',
      notes: 'قرینه درب P01 با رعایت جهت رگه‌های چوب'
    },
    {
      partName: 'دیواره راست یونیت جزیره آشپزخانه',
      materialType: 'MDF ۱۶ میل سفید صابونی آرین سینا',
      lengthMm: 720,
      widthMm: 580,
      thicknessMm: 16,
      quantity: 2,
      grainDirection: 'LENGTHWISE',
      edgeL1: '1mm سفید',
      edgeL2: 'بدون نوار',
      edgeW1: '1mm سفید',
      edgeW2: 'بدون نوار',
      barcode: 'RAD-1405-P03',
      isCut: true,
      isEdged: true,
      isCncDone: true,
      isAssembled: false,
      currentStationCode: 'ASSM',
      status: 'CNC_DONE',
      notes: 'سوراخکاری پین طبقات و شیار پشت‌بند ۵ میل'
    },
    {
      partName: 'دیواره چپ یونیت جزیره آشپزخانه',
      materialType: 'MDF ۱۶ میل سفید صابونی آرین سینا',
      lengthMm: 720,
      widthMm: 580,
      thicknessMm: 16,
      quantity: 2,
      grainDirection: 'LENGTHWISE',
      edgeL1: '1mm سفید',
      edgeL2: 'بدون نوار',
      edgeW1: '1mm سفید',
      edgeW2: 'بدون نوار',
      barcode: 'RAD-1405-P04',
      isCut: true,
      isEdged: true,
      isCncDone: true,
      isAssembled: false,
      currentStationCode: 'ASSM',
      status: 'CNC_DONE',
      notes: 'سوراخکاری هماهنگ با دیواره راست'
    },
    {
      partName: 'کف و سقف یونیت سینک ظرفشویی (ضدآب)',
      materialType: 'MDF ۱۶ میل فومیزه PVC کاملاً ضدآب',
      lengthMm: 868,
      widthMm: 560,
      thicknessMm: 16,
      quantity: 2,
      grainDirection: 'WIDTHWISE',
      edgeL1: '2mm سفید براق',
      edgeL2: 'بدون نوار',
      edgeW1: '1mm سفید',
      edgeW2: '1mm سفید',
      barcode: 'RAD-1405-P05',
      isCut: true,
      isEdged: false,
      isCncDone: false,
      isAssembled: false,
      currentStationCode: 'EDGE',
      status: 'CUT_DONE',
      notes: 'تامین شده از انبار پرتی مفید شیت شماره OFC-102'
    },
    {
      partName: 'درب بلند کلوزت‌روم با آینه برنز و فریم آلومینیوم',
      materialType: 'پروفیل آلومینیوم مشکی آنادایز + آینه برنز ۶ میل',
      lengthMm: 2200,
      widthMm: 550,
      thicknessMm: 20,
      quantity: 2,
      grainDirection: 'NONE',
      edgeL1: 'فریم آلومینیوم',
      edgeL2: 'فریم آلومینیوم',
      edgeW1: 'فریم آلومینیوم',
      edgeW2: 'فریم آلومینیوم',
      barcode: 'RAD-1405-P06',
      isCut: true,
      isEdged: true,
      isCncDone: true,
      isAssembled: false,
      currentStationCode: 'ASSM',
      status: 'IN_PROGRESS',
      notes: 'دستگیره مخفی Gola طلایی مات و لولای ۱۱۰ درجه بلوم'
    }
  ];

  for (const p of parts) {
    await prisma.cuttingListItem.create({
      data: {
        ...p,
        productionOrderId: radmaneshOrder.id
      }
    });
  }
  console.log(`✅ Created ${parts.length} cutting parts for Radmanesh project.`);

  // 6. پروفیل و شیشه
  await prisma.woodOrderProfile.deleteMany({ where: { productionOrderId: radmaneshOrder.id } });
  await prisma.woodOrderProfile.create({
    data: {
      productionOrderId: radmaneshOrder.id,
      itemType: 'GLASS',
      title: 'شیشه فلوت دودی سوپرمات ۶ میل سندبلاست با دور تراش فاست',
      dimensions: '2150x500 mm',
      quantity: 4,
      unit: 'جام',
      barcode: 'GLS-1405-01',
      supplierName: 'جام‌نما بلورین پارس',
      notes: 'سکوریت شده و ضدضربه با بست‌های کلیپسی مخفی'
    }
  });

  await prisma.woodOrderProfile.create({
    data: {
      productionOrderId: radmaneshOrder.id,
      itemType: 'ALUMINUM_PROFILE',
      title: 'پروفیل دستگیره مخفی شاخه‌ای Gola طلایی آنادایز مات',
      dimensions: 'شاخه ۴.۲ متری',
      quantity: 6,
      unit: 'شاخه',
      barcode: 'PRF-1405-02',
      supplierName: 'آلوم فرم تبریز',
      notes: 'برش با اره فارسی‌بر الماسه بدون لب‌پریدگی'
    }
  });

  // 7. انبار پرتی‌های مفید قابل مصرف (WoodOffcut)
  const sampleOffcuts = [
    {
      barcode: 'OFC-1405-101',
      materialType: 'MDF ۱۶ میل فومیزه PVC ضدآب',
      colorCode: 'سفید مات فومیزه',
      lengthMm: 1250,
      widthMm: 650,
      thicknessMm: 16,
      areaSqM: (1250 * 650) / 1000000,
      estimatedValue: 450000,
      shelfLocation: 'قفسه پرتی مفید B-04',
      status: 'AVAILABLE',
      notes: 'کاملاً سالم و بدون خط، مناسب یونیت سینک و کف کشو'
    },
    {
      barcode: 'OFC-1405-102',
      materialType: 'MDF ۱۸ میل روکش بلوط کانادایی جناغی',
      colorCode: 'بلوط خودرنگ مات',
      lengthMm: 980,
      widthMm: 520,
      thicknessMm: 18,
      areaSqM: (980 * 520) / 1000000,
      estimatedValue: 850000,
      shelfLocation: 'قفسه پرتی مفید A-01',
      status: 'AVAILABLE',
      notes: 'روکش چوب طبیعی ممتاز، جهت رگه هم‌راستا با طول'
    },
    {
      barcode: 'OFC-1405-103',
      materialType: 'MDF ۲۵ میل واناچای تایلند خام رنگ‌پذیر',
      colorCode: 'خام سوپر واناچای',
      lengthMm: 1800,
      widthMm: 420,
      thicknessMm: 25,
      areaSqM: (1800 * 420) / 1000000,
      estimatedValue: 1200000,
      shelfLocation: 'پالت کف کارگاه C-02',
      status: 'AVAILABLE',
      notes: 'مناسب ستون منبت CNC، پاخور و زیرشاسی جزیره'
    }
  ];

  for (const ofc of sampleOffcuts) {
    const exists = await prisma.woodOffcut.findUnique({
      where: { barcode: ofc.barcode }
    });
    if (!exists) {
      await prisma.woodOffcut.create({ data: ofc });
    }
  }

  // 8. ورود بار به انبار (GRN)
  let warehouse = await prisma.warehouse.findFirst();
  if (!warehouse) {
    warehouse = await prisma.warehouse.create({
      data: {
        code: 'WH-MAIN',
        name: 'انبار مرکزی مواد اولیه و ورق‌های چوب',
        isDefault: true
      }
    });
  }

  const grnExists = await prisma.inboundReceipt.findFirst({
    where: { waybillNumber: 'WB-1405-8821' }
  });
  if (!grnExists) {
    await prisma.inboundReceipt.create({
      data: {
        receiptNumber: 'GRN-1405-0042',
        waybillNumber: 'WB-1405-8821',
        supplierName: 'بازرگانی چوب و ام‌دی‌اف پارس صنعت',
        driverName: 'آقای رضا سلیمانی',
        truckPlate: '۵۸ ع ۷۴۱ ایران ۱۱',
        warehouseId: warehouse.id,
        status: 'VERIFIED',
        verifiedAt: new Date(),
        notes: 'تعداد ۱۲۰ ورق ام‌دی‌اف ۱۸ میل واناچای و ۶۰ ورق روکش بلوط بدون لب‌پریدگی تخلیه شد.'
      }
    });
  }

  // 9. قرارداد رسمی و تسویه مرحله‌ای پروژه
  await prisma.projectContract.deleteMany({ where: { productionOrderId: radmaneshOrder.id } });
  await prisma.projectContract.create({
    data: {
      productionOrderId: radmaneshOrder.id,
      contractNumber: 'CTR-1405-0101',
      totalAmount: 245000000, // ۲۴۵ میلیون تومان
      paidAmount: 183750000, // ۷۵٪ پرداخت شده (پیش‌پرداخت + برش)
      discount: 0,
      tax: 0,
      warrantyMonths: 24,
      status: 'ACTIVE',
      signedAt: new Date('2026-04-10T10:00:00.000Z'),
      terms: 'کلیه یراق‌آلات بلوم اتریش با ضمانت ۵ ساله، تحویل مطابق با رندر و نقشه شاپ ممهور به امضای کارفرما',
      milestones: {
        create: [
          {
            stepNumber: 1,
            title: 'پیش‌پرداخت عقد قرارداد و خرید ورق‌های بلوط',
            percentage: 50,
            amount: 122500000,
            dueStage: 'SAW',
            status: 'PAID',
            paidAmount: 122500000,
            paidAt: new Date('2026-04-10T11:00:00.000Z'),
            notes: 'واریز به حساب جاری بازرگانی کاردو'
          },
          {
            stepNumber: 2,
            title: 'قسط دوم: اتمام برش و لبه‌چسبان PVC',
            percentage: 25,
            amount: 61250000,
            dueStage: 'EDGE',
            status: 'PAID',
            paidAmount: 61250000,
            paidAt: new Date('2026-04-25T14:30:00.000Z'),
            notes: 'تایید کنترل کیفیت ابعاد و تسویه چک دوم'
          },
          {
            stepNumber: 3,
            title: 'قسط نهایی: تراز، رگلاژ و تحویل قطعی در محل پروژه',
            percentage: 25,
            amount: 61250000,
            dueStage: 'INSTALLATION',
            status: 'PENDING',
            paidAmount: 0,
            notes: 'تسویه نهایی همزمان با امضای صورتجلسه تحویل پروژه پنت‌هاوس'
          }
        ]
      }
    }
  });

  // 10. پیام‌های رسمی در پیام‌رسان کاردو (کانال کارگاه)
  await prisma.internalMessage.deleteMany({
    where: { channelId: 'workshop', content: { contains: 'رادمنش' } }
  });

  const adminUser = await prisma.user.findFirst({ where: { username: 'admin' } });
  if (adminUser) {
    await prisma.internalMessage.create({
      data: {
        senderId: adminUser.id,
        channelId: 'workshop',
        content: '📢 دستور کار پروژه پنت‌هاوس ولنجک (جناب مهندس رادمنش):\nکلیه قطعات با روکش بلوط واناچای برش داده شده و برای مرحله لبه‌چسبان PVC و شیارزنی CNC به ایستگاه ارسال شد.',
        createdAt: new Date()
      }
    });

    await prisma.internalMessage.create({
      data: {
        senderId: adminUser.id,
        channelId: 'workshop',
        content: '✅ بهینه‌سازی انبار پرتی: کف و سقف یونیت سینک مستقیماً از شیت پرتی مفید فومیزه ضدآب (کد B-04) استخراج شد و از هدررفت یک ورق نو جلوگیری گردید.',
        createdAt: new Date(Date.now() + 1000)
      }
    });
  }

  console.log('🎉 Data cleanup and real client seed completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
