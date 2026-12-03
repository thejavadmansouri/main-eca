const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('🚀 Setting up 3 comprehensive production orders for مهندس میرزایی تست اصلی...');

  // 1. Get Customer
  const customer = await prisma.customer.findFirst({
    where: { searchName: { contains: 'میرزایی' } },
  });
  if (!customer) throw new Error('مشتری مهندس میرزایی یافت نشد!');

  // 2. Products & BOMs
  const cabProduct = await prisma.product.findUnique({ where: { sku: 'PRD-WOOD-CAB01' } });
  const cabBom = await prisma.billOfMaterials.findUnique({ where: { code: 'BOM-WOOD-001' } });

  const clsProduct = await prisma.product.findUnique({ where: { sku: 'PRD-CLS-MASTER' } });
  const clsBom = await prisma.billOfMaterials.findUnique({ where: { code: 'BOM-PRD-CLS-MASTER' } });

  // Ensure Service Product exists for pure cutting services
  let srvProduct = await prisma.product.findFirst({ where: { sku: 'SRV-CUT-CNC' } });
  if (!srvProduct) {
    srvProduct = await prisma.product.create({
      data: {
        name: 'خدمات تخصصی کاتینگ شیت، نوار لبه PVC و ماشین‌کاری CNC',
        sku: 'SRV-CUT-CNC',
        description: 'خدمات کارگاهی برش پانل‌بر، نوار لبه ۱ و ۲ میل، سوراخ‌کاری لولا و شیارزنی CNC',
        unit: 'متر',
      },
    });
  }

  let srvBom = await prisma.billOfMaterials.findFirst({ where: { code: 'BOM-SRV-CUT' } });
  if (!srvBom) {
    srvBom = await prisma.billOfMaterials.create({
      data: {
        code: 'BOM-SRV-CUT',
        name: 'فرمول استاندارد خدمات متراژی کاتینگ و CNC',
        productId: srvProduct.id,
        quantity: 1,
        unit: 'متر',
        version: 1,
        isActive: true,
      },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // سفارش ۱: یونیت کاتالوگی (حالت اول - B2B یونیت آماده)
  // ─────────────────────────────────────────────────────────────
  console.log('📦 Creating Order 1 (Catalog Unit)...');
  let order1 = await prisma.productionOrder.findFirst({ where: { code: 'ORD-MIRZAYI-01' } });
  if (order1) {
    await prisma.productionOrder.delete({ where: { id: order1.id } });
  }

  order1 = await prisma.productionOrder.create({
    data: {
      code: 'ORD-MIRZAYI-01',
      productId: cabProduct.id,
      bomId: cabBom.id,
      targetQuantity: 4,
      completedQuantity: 0,
      customerType: 'B2B',
      customerName: 'مهندس میرزایی تست اصلی',
      endClientName: 'پروژه ویلایی لواسان (کارفرمای نهایی)',
      projectTitle: 'یونیت‌های زمینی دو درب هایگلاس با کشو',
      assignedInstaller: 'مجید رضایی (سرپرست تیم نصب)',
      installerPhone: '09123344556',
      currentStage: 'CUTTING',
      progressPercent: 15,
      trackingToken: 'TRK-MIRZAYI-01-' + Math.random().toString(36).substring(2, 7).toUpperCase(),
      dueDate: new Date(Date.now() + 10 * 24 * 3600 * 1000),
      totalMaterialCost: 38500000,
      totalLaborCost: 14200000,
      totalOverheadCost: 5800000,
      totalCost: 58500000,
      notes: 'سفارش B2B کاتالوگی — شامل ۴ یونیت هایگلاس براق با لولای آرام‌بند — تسویه نسیه اعتباری',
    },
  });

  // ثبت اقلام لیست برش سفارش ۱ با نوار ۴ لبه
  const parts1 = [
    { partName: 'دیواره چپ یونیت زمینی', mat: 'ام‌دی‌اف سفید صابونی ۱۶ میل', L: 720, W: 550, qty: 8, l1: 'PVC 1mm', l2: 'بدون نوار', w1: 'PVC 1mm', w2: 'بدون نوار' },
    { partName: 'دیواره راست یونیت زمینی', mat: 'ام‌دی‌اف سفید صابونی ۱۶ میل', L: 720, W: 550, qty: 8, l1: 'PVC 1mm', l2: 'بدون نوار', w1: 'PVC 1mm', w2: 'بدون نوار' },
    { partName: 'کفی یونیت زمینی ۹۰ سانت', mat: 'ام‌دی‌اف سفید صابونی ۱۶ میل', L: 868, W: 550, qty: 4, l1: 'PVC 1mm', l2: 'بدون نوار', w1: 'بدون نوار', w2: 'بدون نوار' },
    { partName: 'قیدهای اتصال طاق یونیت', mat: 'ام‌دی‌اف سفید صابونی ۱۶ میل', L: 868, W: 80, qty: 8, l1: 'PVC 1mm', l2: 'بدون نوار', w1: 'بدون نوار', w2: 'بدون نوار' },
    { partName: 'طبقه متحرک داخلی', mat: 'ام‌دی‌اف سفید صابونی ۱۶ میل', L: 866, W: 530, qty: 4, l1: 'PVC 2mm', l2: 'بدون نوار', w1: 'بدون نوار', w2: 'بدون نوار' },
    { partName: 'درب نما هایگلاس (دو لنگه)', mat: 'هایگلاس سفید براق ترک AGT', L: 716, W: 445, qty: 8, l1: 'PVC 2mm', l2: 'PVC 2mm', w1: 'PVC 2mm', w2: 'PVC 2mm' },
    { partName: 'فیبر ۳ میل پشت‌بند سفید', mat: 'فیبر ۳ میلیمتر واناچای', L: 716, W: 896, qty: 4, l1: null, l2: null, w1: null, w2: null },
  ];

  for (let i = 0; i < parts1.length; i++) {
    const p = parts1[i];
    await prisma.cuttingListItem.create({
      data: {
        productionOrderId: order1.id,
        partName: p.partName,
        materialType: p.mat,
        lengthMm: p.L,
        widthMm: p.W,
        thicknessMm: 16,
        quantity: p.qty,
        edgeL1: p.l1,
        edgeL2: p.l2,
        edgeW1: p.w1,
        edgeW2: p.w2,
        barcode: `CUT-M1-${(i + 1).toString().padStart(3, '0')}`,
        status: i === 0 ? 'CUT' : 'PENDING',
        isCut: i === 0,
        isEdged: false,
        isCncDone: false,
        isAssembled: false,
      },
    });
  }

  // ثبت قرارداد مالی نسیه ۴۵ روزه
  await prisma.projectContract.create({
    data: {
      contractNumber: 'CTR-MIRZAYI-01',
      productionOrderId: order1.id,
      totalAmount: 85000000,
      paidAmount: 25000000, // ۲۵ میلیون بیعانه اولیه
      terms: 'حساب اعتباری همکار — مانده ۶۰ میلیون تومان در قالب فاکتور نسیه ۴۵ روزه',
      status: 'ACTIVE',
      warrantyMonths: 24,
    },
  });

  // ─────────────────────────────────────────────────────────────
  // سفارش ۲: خدمات خالص متراژی (حالت دوم - شیت خام، برش، نوار، CNC)
  // ─────────────────────────────────────────────────────────────
  console.log('📐 Creating Order 2 (Custom Cutting & CNC Services)...');
  let order2 = await prisma.productionOrder.findFirst({ where: { code: 'ORD-MIRZAYI-02' } });
  if (order2) {
    await prisma.productionOrder.delete({ where: { id: order2.id } });
  }

  order2 = await prisma.productionOrder.create({
    data: {
      code: 'ORD-MIRZAYI-02',
      productId: srvProduct.id,
      bomId: srvBom.id,
      targetQuantity: 1,
      completedQuantity: 0,
      customerType: 'B2B',
      customerName: 'مهندس میرزایی تست اصلی',
      endClientName: 'پروژه برج باغ نیاوران (واحد ۱۲)',
      projectTitle: 'خدمات متراژی کاتینگ شیت گردویی، شیارزنی CNC و نوار ۲ میل',
      assignedInstaller: 'مجید رضایی',
      installerPhone: '09123344556',
      currentStage: 'EDGE_BANDING',
      progressPercent: 40,
      trackingToken: 'TRK-MIRZAYI-02-' + Math.random().toString(36).substring(2, 7).toUpperCase(),
      dueDate: new Date(Date.now() + 5 * 24 * 3600 * 1000),
      totalMaterialCost: 24000000,
      totalLaborCost: 9500000,
      totalOverheadCost: 3500000,
      totalCost: 37000000,
      notes: 'خدمات خالص برش و نوار برای همکار بر اساس نقشه CAD — تسویه دفتری اعتباری',
    },
  });

  const parts2 = [
    { partName: 'پانل‌های دیواری شیاردار موجی (CNC)', mat: 'ام‌دی‌اف گردویی طرح برجسته ایزوفام', L: 2400, W: 600, qty: 6, l1: 'PVC 2mm', l2: 'PVC 2mm', w1: 'PVC 2mm', w2: 'PVC 2mm' },
    { partName: 'شلف‌های معلق ضخامت دوبل ۳۲ میل', mat: 'ام‌دی‌اف گردویی دوبل‌شده', L: 1400, W: 250, qty: 4, l1: 'PVC 2mm', l2: 'PVC 2mm', w1: 'PVC 2mm', w2: 'PVC 2mm' },
    { partName: 'صفحه تاپ میز بار شیارخورده', mat: 'ام‌دی‌اف ۱۶ میل روکش چوب طبیعی راش', L: 2000, W: 800, qty: 1, l1: 'فارسی‌بر ۴۵ درجه', l2: 'نوار راش', w1: 'نوار راش', w2: 'نوار راش' },
  ];

  for (let i = 0; i < parts2.length; i++) {
    const p = parts2[i];
    await prisma.cuttingListItem.create({
      data: {
        productionOrderId: order2.id,
        partName: p.partName,
        materialType: p.mat,
        lengthMm: p.L,
        widthMm: p.W,
        thicknessMm: 16,
        quantity: p.qty,
        edgeL1: p.l1,
        edgeL2: p.l2,
        edgeW1: p.w1,
        edgeW2: p.w2,
        barcode: `CUT-M2-${(i + 1).toString().padStart(3, '0')}`,
        status: 'CUT',
        isCut: true,
        isEdged: i === 0,
        isCncDone: i === 0,
        isAssembled: false,
      },
    });
  }

  await prisma.projectContract.create({
    data: {
      contractNumber: 'CTR-MIRZAYI-02',
      productionOrderId: order2.id,
      totalAmount: 52000000,
      paidAmount: 0, // صد در صد نسیه اعتباری
      terms: 'تسویه کامل پس از اتمام نوار و CNC با صورتحساب نسیه ۴۵ روزه',
      status: 'ACTIVE',
      warrantyMonths: 12,
    },
  });

  // ─────────────────────────────────────────────────────────────
  // سفارش ۳: ترکیبی (حالت سوم - یونیت کاتالوگی کلوزت + خدمات رنگ و CNC)
  // ─────────────────────────────────────────────────────────────
  console.log('🎨 Creating Order 3 (Hybrid: Closet Units + Carved CNC + Polyurethane Paint)...');
  let order3 = await prisma.productionOrder.findFirst({ where: { code: 'ORD-MIRZAYI-03' } });
  if (order3) {
    await prisma.productionOrder.delete({ where: { id: order3.id } });
  }

  order3 = await prisma.productionOrder.create({
    data: {
      code: 'ORD-MIRZAYI-03',
      productId: clsProduct.id,
      bomId: clsBom.id,
      targetQuantity: 2,
      completedQuantity: 0,
      customerType: 'B2B',
      customerName: 'مهندس میرزایی تست اصلی',
      endClientName: 'پنت‌هاوس خیابان فرشته (دکتر پارسا)',
      projectTitle: 'کلوزت واک‌این شیشه‌ای با درب‌های انزو رنگ سوپر پلی‌اورتان مات',
      assignedInstaller: 'مجید رضایی',
      installerPhone: '09123344556',
      currentStage: 'FINISHING', // در سالن رنگ
      progressPercent: 65,
      trackingToken: 'TRK-MIRZAYI-03-' + Math.random().toString(36).substring(2, 7).toUpperCase(),
      dueDate: new Date(Date.now() + 14 * 24 * 3600 * 1000),
      totalMaterialCost: 78000000,
      totalLaborCost: 32000000,
      totalOverheadCost: 14000000,
      totalCost: 124000000,
      notes: 'پروژه لوکس ترکیبی — بدنه کاتالوگی + درب‌های CNC ابزارخورده انزو با رنگ پلی‌اورتان خودرویی طوسی مات',
    },
  });

  const parts3 = [
    { partName: 'بدنه کمد کلوزت ارتفاع ۲۴۰', mat: 'ام‌دی‌اف ۱۶ میل کتان طوسی', L: 2368, W: 600, qty: 4, l1: 'PVC 1mm', l2: 'بدون نوار', w1: 'PVC 1mm', w2: 'بدون نوار' },
    { partName: 'طبقات متحرک با نورپردازی مخفی شیاردار', mat: 'ام‌دی‌اف ۱۶ میل کتان طوسی', L: 868, W: 580, qty: 8, l1: 'PVC 2mm', l2: 'شیار ال‌ای‌دی', w1: 'بدون نوار', w2: 'بدون نوار' },
    { partName: 'درب‌های انزو ابزارخورده CNC جهت رنگ', mat: 'ام‌دی‌اف ۲۵ میل خام واناچای (مخصوص رنگ)', L: 2360, W: 445, qty: 4, l1: 'شیار ابزار کلاسیک', l2: 'سنباده‌خورده', w1: 'ابزار لبه', w2: 'ابزار لبه' },
    { partName: 'فریم آلومینیومی درب شیشه‌ای دودی', mat: 'پروفیل مشکی آنودایز + شیشه ۶ میل دودی', L: 2360, W: 445, qty: 2, l1: 'پروفیل', l2: 'پروفیل', w1: 'پروفیل', w2: 'پروفیل' },
  ];

  for (let i = 0; i < parts3.length; i++) {
    const p = parts3[i];
    await prisma.cuttingListItem.create({
      data: {
        productionOrderId: order3.id,
        partName: p.partName,
        materialType: p.mat,
        lengthMm: p.L,
        widthMm: p.W,
        thicknessMm: 25,
        quantity: p.qty,
        edgeL1: p.l1,
        edgeL2: p.l2,
        edgeW1: p.w1,
        edgeW2: p.w2,
        barcode: `CUT-M3-${(i + 1).toString().padStart(3, '0')}`,
        status: i === 2 ? 'CNC_DONE' : 'EDGED',
        isCut: true,
        isEdged: true,
        isCncDone: true,
        isAssembled: false,
      },
    });
  }

  await prisma.projectContract.create({
    data: {
      contractNumber: 'CTR-MIRZAYI-03',
      productionOrderId: order3.id,
      totalAmount: 185000000,
      paidAmount: 55000000, // ۵۵ میلیون بیعانه نقد
      terms: 'مانده ۱۳۰ میلیون تومان تسویه اعتباری نسیه پس از تایید نهایی نصب',
      status: 'ACTIVE',
      warrantyMonths: 36,
    },
  });

  // ثبت بچ رنگ واقعی برای سفارش ۳ در سالن پاشش
  const paintBatch = await prisma.paintMixingBatch.create({
    data: {
      batchNumber: 'PNT-1404-0388',
      productionOrderId: order3.id,
      coatingType: 'POLYURETHANE',
      colorCode: 'طوسی سوپر مات پلی‌اورتان کد RAL 7035',
      surfaceAreaSqM: 8.5,
      coatsCount: 2,
      baseWeightGrams: 1870,
      hardenerWeightGrams: 935,
      thinnerWeightGrams: 468,
      actualWeightGrams: 3270,
      curingMinutes: 240,
      operatorName: 'استادکار سالن رنگ (مرادی)',
      status: 'MIXED',
      notes: 'درب‌های انزو سفارش ۳ مهندس میرزایی — پاشش ۲ دست آستر پلی‌اورتان + ۱ دست رنگ مات نهایی',
    },
  });

  // ثبت لاگ اسکن و آپدیت مرحله در خط زمانی
  await prisma.productionStageUpdate.create({
    data: {
      productionOrderId: order3.id,
      stationCode: 'FINISHING',
      title: 'اتمام پاشش رنگ و انتقال به اتاق خشک‌کن (Curing Room)',
      notes: `بچ رنگ #${paintBatch.batchNumber} ساخته شد. درب‌ها به اتاق خشک‌کن با دمای ۳۵ درجه و رطوبت کنترل‌شده منتقل شدند.`,
      operatorName: 'مرادی (استادکار رنگ)',
    },
  });

  // ثبت سفارش نصب و اعزام
  await prisma.installationOrder.create({
    data: {
      orderNumber: 'INST-MIRZAYI-03',
      productionOrderId: order3.id,
      customerId: customer.id,
      projectAddress: 'تهران، خیابان فرشته، برج آناهیتا، پنت‌هاوس غربی، پلاک ۲۴',
      customerName: 'مهندس میرزایی تست اصلی (تحویل به دکتر پارسا)',
      contactPhone: '09129998877',
      driverName: 'علی کاظمی (وانت اختصاصی کارگاه)',
      installerLead: 'مجید رضایی (سرپرست نصاب‌ها)',
      scheduledDate: new Date(Date.now() + 14 * 24 * 3600 * 1000),
      status: 'SCHEDULED',
      completionNotes: 'نصب شیشه‌های دودی و رگلاژ یراق‌آلات بلوم اتریش در محل',
    },
  });

  console.log('🎉 Successfully created 3 Orders, Cutting Lists, Paint Batches, Contracts & Installation for مهندس میرزایی!');
}

main()
  .catch((e) => {
    console.error('Setup error:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
