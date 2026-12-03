const { PrismaClient } = require('C:/warehouse-os/node_modules/@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('🚀 شروع فرآیند پاکسازی داده‌ها و ساخت کامل سفر مشتری از CRM تا ایستگاه برش (سال ۱۴۰۵)...');

  // ۱. بررسی یا یافتن کاربران سیستمی (مدیر، اپراتور برش، نصاب، راننده)
  let behrouzUser = await prisma.user.findFirst({
    where: { username: 'behrouz.wood' }
  });
  if (!behrouzUser) {
    behrouzUser = await prisma.user.findFirst({
      where: { role: { in: ['WORKER', 'STAFF', 'ADMIN'] } }
    });
  }

  // ۲. پاکسازی سفارش‌های تستی قدیمی
  const oldTestOrders = await prisma.productionOrder.findMany({
    where: {
      OR: [
        { code: { contains: 'TEST' } },
        { customerName: { contains: 'تست' } },
        { code: { contains: 'SMOKE' } },
        { code: { startsWith: 'WOOD-1405-TEMP' } }
      ]
    },
    select: { id: true, code: true }
  });

  console.log(`🧹 پاکسازی ${oldTestOrders.length} سفارش موقت/تستی قبلی...`);
  for (const ord of oldTestOrders) {
    await prisma.cuttingListItem.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.productionStageUpdate.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.productionScanLog.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.productionOrderOperation.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.productionMaterialIssue.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.woodOrderProfile.deleteMany({ where: { productionOrderId: ord.id } });
    await prisma.stationHandoverLog.deleteMany({ where: { productionOrderId: ord.id } }).catch(() => {});
    await prisma.staffNotification.deleteMany({ where: { linkUrl: { contains: ord.id } } });
    await prisma.productionOrder.delete({ where: { id: ord.id } });
  }

  // ۳. ایجاد یا بازیابی دسته‌بندی و پرونده مشتری واقعی در CRM
  let b2bCategory = await prisma.customerCategory.findFirst({
    where: { name: 'معماران و سازندگان VIP' }
  });
  if (!b2bCategory) {
    b2bCategory = await prisma.customerCategory.create({
      data: {
        name: 'معماران و سازندگان VIP',
        color: '#2563eb',
        sortOrder: 1,
        isActive: true
      }
    });
  }

  let customer = await prisma.customer.findFirst({
    where: { nationalId: '0012345678' }
  });
  if (!customer) {
    customer = await prisma.customer.create({
      data: {
        firstName: 'آریا',
        lastName: 'رادمنش',
        fullName: 'مهندس آریا رادمنش',
        nationalId: '0012345678',
        address: 'تهران، فرشته، خیابان مریم غربی، پلاک ۲۴، پنت‌هاوس برج سپهر',
        notes: 'سازنده لوکس و کارفرمای دائمی؛ ترجیح متریال AGT مات و یراق‌آلات بلوم اتریش',
        categoryId: b2bCategory.id,
        creditLimit: 5000000000,
        phones: {
          create: [
            { phone: '09121118899', isPrimary: true, type: 'MOBILE' },
            { phone: '02122334455', isPrimary: false, type: 'WORK' }
          ]
        }
      }
    });
    console.log('✅ کارفرمای رسمی CRM ثبت شد: مهندس آریا رادمنش');
  } else {
    console.log('ℹ️ کارفرمای CRM شناسایی شد:', customer.fullName);
  }

  // ۴. پایپ‌لاین فروش CRM (Lead & Activities)
  let lead = await prisma.crmLead.findFirst({
    where: { customerId: customer.id, title: { contains: 'پنت‌هاوس برج سپهر فرشته' } }
  });

  if (!lead) {
    lead = await prisma.crmLead.create({
      data: {
        title: 'پروژه کابینت مدرن AGT و کلوزت پنت‌هاوس برج سپهر فرشته',
        customerId: customer.id,
        contactName: 'مهندس آریا رادمنش',
        contactPhone: '09121118899',
        stage: 'WON', // با موفقیت بسته شده و به خط تولید رفته
        estimatedValue: 284525000,
        probability: 100,
        notes: 'کارفرما طرح سه‌بعدی را تایید و ۵۰ درصد بیعانه را واریز نمود. دستور کار خط تولید صادر شد.'
      }
    });

    // ثبت زنجیره فعالیت‌های CRM (تماس، بازدید ابعادبرداری، پیش‌فاکتور، تایید قرارداد)
    await prisma.crmLeadActivity.createMany({
      data: [
        {
          leadId: lead.id,
          activityType: 'CALL',
          title: 'تماس اولیه و مشاوره متریال',
          description: 'مهندس رادمنش تماس گرفتند و درخواست استعلام اجرای کابینت مدرن AGT مات و کمد کلوزت اتاق مستر را مطرح نمودند.',
          operatorName: 'واحد فروش کاردو'
        },
        {
          leadId: lead.id,
          activityType: 'MEASUREMENT_VISIT',
          title: 'اعزام کارشناس فنی جهت ابعادبرداری لیزری در محل پروژه',
          description: 'ابعادبرداری دقیق پنت‌هاوس انجام شد: ۸.۵ متر کابینت زمینی، ۶.۲ متر دیواری و جزیره مرکزی ۱۸۰۰×۹۰۰ mm.',
          operatorName: 'مهندس مجید کاظمی'
        },
        {
          leadId: lead.id,
          activityType: 'NOTE',
          title: 'دریافت مشخصات از پورتال طراحان کاردو (کد DSGN-1405-101)',
          description: 'استودیو معماری پارسا ابعاد یونیت‌ها و رندر ۳ بعدی را در پورتال طراح کاردو ثبت نمود.',
          operatorName: 'استودیو معماری پارسا'
        },
        {
          leadId: lead.id,
          activityType: 'STATUS_CHANGE',
          title: 'تایید پیش‌فاکتور رسمی، اعمال صرفه‌جویی انبار پرتی و صدور فاکتور قطعی',
          description: 'پیش‌فاکتور رسمی A4 صادر گردید. با فعال‌سازی تیک استفاده از انبار پرتی و ضایعات، مبلغ ۱۴,۵۰۰,۰۰۰ ریال صرفه‌جویی کسر شد.',
          operatorName: 'مدیریت مالی کارخانه'
        }
      ]
    });
    console.log('✅ پایپ‌لاین کامل CRM و تاریخچه فعالیت‌های مذاکره ثبت گردید.');
  }

  // ۵. ایجاد قطعه در انبار پرتی و ضایعات قابل استفاده کارگاه (WoodOffcut)
  let offcut = await prisma.woodOffcut.findFirst({
    where: { shelfLocation: 'انبار پرتی / قفسه P3' }
  });
  if (!offcut) {
    offcut = await prisma.woodOffcut.create({
      data: {
        barcode: 'OFC-1405-P3-01',
        materialType: 'MDF ۱۶ میل واناچای تایلند',
        lengthMm: 1150,
        widthMm: 600,
        thicknessMm: 16,
        areaSqM: 0.69,
        estimatedValue: 14500000,
        shelfLocation: 'انبار پرتی / قفسه P3',
        status: 'AVAILABLE',
        notes: 'قطعه پرتی سالم با روکش صابونی دوطرفه بدون زدگی - تخصیص یافته به پروژه رادمنش جهت صرفه‌جویی هزینه'
      }
    });
    console.log('✅ قطعه پرتی قابل مصرف در انبار ضایعات کارگاه ثبت شد (قفسه P3).');
  }

  // ۶. ایجاد یا به‌روزرسانی سفارش تولید اصلی کارگاه
  const orderCode = 'WOOD-1405-1001';
  let productionOrder = await prisma.productionOrder.findFirst({
    where: { code: orderCode }
  });

  if (productionOrder) {
    await prisma.cuttingListItem.deleteMany({ where: { productionOrderId: productionOrder.id } });
    await prisma.productionStageUpdate.deleteMany({ where: { productionOrderId: productionOrder.id } });
    await prisma.woodOrderProfile.deleteMany({ where: { productionOrderId: productionOrder.id } });
    await prisma.productionScanLog.deleteMany({ where: { productionOrderId: productionOrder.id } });
    await prisma.stationHandoverLog.deleteMany({ where: { productionOrderId: productionOrder.id } }).catch(() => {});
    await prisma.staffNotification.deleteMany({ where: { linkUrl: { contains: productionOrder.id } } });
    await prisma.productionOrder.delete({ where: { id: productionOrder.id } });
  }

  // یافتن یا ایجاد محصول استاندارد و BOM
  let product = await prisma.product.findFirst({
    where: { sku: 'PRD-WOOD-CAB01' }
  });
  if (!product) {
    product = await prisma.product.create({
      data: {
        name: 'کابینت نئوکلاسیک رنگ پلی‌اورتان و کمد کلوزت‌روم',
        sku: 'PRD-WOOD-CAB01',
        description: 'ام‌دی‌اف مغز واناچای تایلند با هایگلاس ترک AGT مات ضد اثر انگشت و لولای بلوم اتریش',
        unit: 'دست'
      }
    });
  }

  let bom = await prisma.billOfMaterials.findFirst({
    where: { productId: product.id }
  });
  if (!bom) {
    bom = await prisma.billOfMaterials.create({
      data: {
        code: `BOM-${orderCode}`,
        productId: product.id,
        name: `ساختار مواد و فرمول ساخت ${orderCode}`,
        quantity: 1
      }
    });
  }

  const finalTotal = 284525000;
  const depositAmount = 142262500;

  productionOrder = await prisma.productionOrder.create({
    data: {
      code: orderCode,
      productId: product.id,
      bomId: bom.id,
      status: 'PLANNED', // در انتظار تایید دریافت اپراتور ایستگاه
      customerName: 'مهندس آریا رادمنش',
      customerPhone: '09121118899',
      projectTitle: 'کابینت آشپزخانه مدرن هایگلاس AGT و کلوزت پنت‌هاوس برج سپهر',
      currentStage: 'CUTTING', // ایستگاه اول
      progressPercent: 10,
      targetQuantity: 1,
      priority: 2, // اولویت بالا
      dueDate: new Date('2026-05-05T00:00:00.000Z'), // ۱۵ اردیبهشت ۱۴۰۵
      totalCost: finalTotal,
      totalMaterialCost: 200500000,
      totalLaborCost: 85000000,
      notes: [
        '[نوع سند: فاکتور قطعی خط تولید]',
        '[نوع محصول: CABINET]',
        '[متراژ معادل: ۱۶.۴ متر]',
        '[بدنه: MDF ۱۶ میل سفید واناچای]',
        '[درب و نما: های‌گلاس ترک AGT مات ضد اثر انگشت کد ۶۰۱]',
        '[نوار PVC: نوار ۲ میلی‌متر ماوی همرنگ]',
        '[یراق: لولا آرام‌بند کلیپسی بلوم اتریش (Blum)]',
        '[صفحه رویه: سنگ کوارتز توتیا مهندسی ضد خش]',
        '[تیک انبار پرتی: فعال — کسر ۱۴,۵۰۰,۰۰۰ ریال صرفه‌جویی ورق ۱۱۵۰×۶۰۰ قفسه P3]',
        `[مبلغ کل فاکتور: ${finalTotal.toLocaleString('fa-IR')} ریال]`,
        `[بیعانه ۵۰٪: ${depositAmount.toLocaleString('fa-IR')} ریال]`,
        '[راننده: آقای علی قنبری - 09123334455]',
        '[سرپرست نصاب: آقای مجید کاظمی - 09121112233]',
        '[اپراتور برش مسئول: استاد بهروز نجارزاده]'
      ].join('\n')
    }
  });

  console.log(`✅ سفارش تولید ${orderCode} با موفقیت در سیستم ثبت گردید (شناسه: ${productionOrder.id}).`);

  // ۷. صدور پروفایل صنایع چوب با جزئیات کامل
  await prisma.woodOrderProfile.create({
    data: {
      productionOrderId: productionOrder.id,
      itemType: 'PROFILE',
      title: 'پروفیل آلومینیومی دستگیره مخفی مدرن J-Pull',
      dimensions: 'طول ۲۶۰۰ میلی‌متر - رنگ مشکی سمباده‌ای آنودایز',
      quantity: 4,
      unit: 'شاخه',
      barcode: 'PRF-1405-J01',
      status: 'RECEIVED'
    }
  });

  // ۸. ایجاد بارکدهای یکتای قطعات جهت الصاق در ایستگاه برش پانل (CutMaster Nesting List)
  const parts = [
    { name: 'یونیت زمینی دو درب سینک کورین', len: 900, wid: 550, thick: 16, barcode: 'CUT-1405-P01-1' },
    { name: 'باکس کشو سه‌طبقه بلوم (یونیت اول)', len: 800, wid: 550, thick: 16, barcode: 'CUT-1405-P02-1' },
    { name: 'باکس کشو سه‌طبقه بلوم (یونیت دوم)', len: 800, wid: 550, thick: 16, barcode: 'CUT-1405-P02-2' },
    { name: 'یونیت دیواری جک اونتوس HF (چپ)', len: 1000, wid: 320, thick: 16, barcode: 'CUT-1405-P03-1' },
    { name: 'یونیت دیواری جک اونتوس HF (راست)', len: 1000, wid: 320, thick: 16, barcode: 'CUT-1405-P03-2' },
    { name: 'کاور پکیج و کمد ایستاده فر و ماکروفر', len: 600, wid: 2200, thick: 16, barcode: 'CUT-1405-P04-1' },
    { name: 'صفحه جزیره آشپزخانه با اکسسوری مخفی', len: 1800, wid: 900, thick: 25, barcode: 'CUT-1405-P05-1' }
  ];

  for (const p of parts) {
    await prisma.cuttingListItem.create({
      data: {
        productionOrderId: productionOrder.id,
        partName: p.name,
        barcode: p.barcode,
        materialType: 'MDF ۱۶ میل واناچای',
        lengthMm: p.len,
        widthMm: p.wid,
        thicknessMm: p.thick,
        quantity: 1,
        grainDirection: 'طول',
        edgeL1: 'PVC 2mm',
        edgeL2: 'PVC 2mm',
        edgeW1: 'PVC 2mm',
        edgeW2: 'PVC 2mm',
        status: 'PENDING',
        isCut: false,
        isEdged: false,
        isCncDone: false,
        isAssembled: false
      }
    });
  }
  console.log(`✅ تعداد ${parts.length} قطعه با بارکد حرارتی یکتا (${parts[0].barcode} تا ${parts[parts.length-1].barcode}) در لیست برش ثبت شد.`);

  // ۹. ارسال نوتیفیکیشن سیستمی به مسئول ایستگاه برش (استاد بهروز نجارزاده)
  const operatorUserId = behrouzUser ? behrouzUser.id : undefined;
  await prisma.staffNotification.create({
    data: {
      recipientId: operatorUserId,
      title: `سفارش جدید آماده برش: ${orderCode}`,
      message: `سفارش کابینت مهندس آریا رادمنش تایید گردید. لطفا جهت تایید دریافت سفارش و شروع برش قطعات اقدام نمایید.`,
      type: 'TASK',
      linkUrl: `/worker/production?orderId=${productionOrder.id}`
    }
  });
  console.log(`🔔 اعلان سیستمی به مسئول ایستگاه برش (استاد بهروز نجارزاده) ارسال گردید.`);

  // ۱۰. شبیه‌سازی کلیک اپراتور بر روی «تایید دریافت سفارش و شروع به کار در ایستگاه»
  console.log(`⚡ شبیه‌سازی کلیک اپراتور بر روی «تایید دریافت سفارش و شروع به کار در ایستگاه»...`);
  await prisma.productionOrder.update({
    where: { id: productionOrder.id },
    data: {
      status: 'IN_PROGRESS',
      progressPercent: 20
    }
  });

  await prisma.productionStageUpdate.create({
    data: {
      productionOrderId: productionOrder.id,
      stationCode: 'CUTTING',
      title: 'تایید تحویل سفارش و آغاز برش قطعات',
      notes: 'تایید دریافت قطعات در ایستگاه برش توسط استاد بهروز نجارزاده؛ آغاز عملیات برش پانل‌بر اتوماتیک و چاپ بارکدها.',
      operatorName: 'استاد بهروز نجارزاده',
      photos: []
    }
  });

  // ثبت لاگ اسکن بارکد قطعه اول
  await prisma.productionScanLog.create({
    data: {
      productionOrder: { connect: { id: productionOrder.id } },
      barcode: 'CUT-1405-P01-1',
      stationCode: 'CUTTING',
      action: 'CUT',
      operatorName: 'استاد بهروز نجارزاده',
      message: 'بارکد قطعه یونیت سینک با موفقیت اسکن و برش اولیه انجام شد.',
      isSuccess: true
    }
  });

  console.log(`🎉 فرآیند سفارش مهندس آریا رادمنش از CRM تا تحویل ایستگاه برش با موفقیت ۱۰۰٪ اجرا گردید!`);
  await prisma.$disconnect();
}

main().catch(e => {
  console.error('Error running script:', e);
  process.exit(1);
});
