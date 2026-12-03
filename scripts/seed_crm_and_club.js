const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding Customer Loyalty Tiers...');

  const tiers = [
    {
      name: 'برنزی',
      color: '#cd7f32',
      minSpend: 0,
      minAreaSqM: 0,
      discountPercent: 0,
      pointsMultiplier: 1.0,
      sortOrder: 1,
      perks: 'دسترسی به پورتال اختصاصی سلف‌سرویس، پیگیری زنده خط تولید، ثبت تیکت پشتیبانی و گارانتی دیجیتال',
    },
    {
      name: 'نقره‌ای',
      color: '#94a3b8',
      minSpend: 500000000, // 50M Toman
      minAreaSqM: 20,
      discountPercent: 3,
      pointsMultiplier: 1.2,
      sortOrder: 2,
      perks: '۳٪ تخفیف روی خدمات کاتینگ و نوار PVC، اولویت دوم در صف برش، اطلاع‌رسانی پیشرفته پیامکی',
    },
    {
      name: 'طلایی',
      color: '#eab308',
      minSpend: 1500000000, // 150M Toman
      minAreaSqM: 60,
      discountPercent: 6,
      pointsMultiplier: 1.5,
      sortOrder: 3,
      perks: '۶٪ تخفیف کلیه خدمات کارخانه (برش، لبه، CNC، رنگ)، رندرهای سه‌بعدی رایگان، مهلت تسویه اعتباری ۴۵ روزه',
    },
    {
      name: 'الماسی / VIP',
      color: '#9333ea',
      minSpend: 4000000000, // 400M Toman
      minAreaSqM: 150,
      discountPercent: 10,
      pointsMultiplier: 2.0,
      sortOrder: 4,
      perks: '۱۰٪ تخفیف ویژه، خط اختصاصی با سرپرست کارخانه، شرایط اقساطی ۶۰ روزه، بیمه و گارانتی طلایی ۳۶ ماهه قطعات',
    },
  ];

  for (const t of tiers) {
    await prisma.customerLoyaltyTier.upsert({
      where: { name: t.name },
      update: t,
      create: t,
    });
  }

  console.log('Seeding Club Global Settings...');
  await prisma.customerClubSettings.upsert({
    where: { id: 'singleton' },
    update: {
      scoringBasis: 'COMBINED',
      pointsPerRial: 0.0001,
      pointsPerSheet: 5,
      pointToRialRate: 1000,
      maxDiscountPercent: 30,
      onTimePaymentBonus: 25,
      referralPoints: 50,
      isClubActive: true,
    },
    create: {
      id: 'singleton',
      scoringBasis: 'COMBINED',
      pointsPerRial: 0.0001,
      pointsPerSheet: 5,
      pointToRialRate: 1000,
      maxDiscountPercent: 30,
      onTimePaymentBonus: 25,
      referralPoints: 50,
      isClubActive: true,
    },
  });

  // Assign Gold Tier to 'مهندس میرزایی تست اصلی'
  const goldTier = await prisma.customerLoyaltyTier.findUnique({ where: { name: 'طلایی' } });
  const customer = await prisma.customer.findFirst({
    where: { lastName: { contains: 'میرزایی' } },
  });

  if (customer && goldTier) {
    console.log('Upgrading customer to Gold Tier:', customer.firstName, customer.lastName);
    await prisma.customer.update({
      where: { id: customer.id },
      data: {
        loyaltyTierId: goldTier.id,
        loyaltyPoints: 340, // 340 points
        totalAreaPurchased: 74.5, // 74.5 m2
        totalPvcPurchased: 245.0, // 245 m PVC
        portalPassword: 'password123',
        portalCanLogin: true,
      },
    });

    // Create wallet transactions
    await prisma.customerWalletTransaction.createMany({
      data: [
        {
          customerId: customer.id,
          type: 'EARNED_ORDER',
          points: 185,
          amountRials: 185000,
          notes: 'پاداش سفارش کمد کلوزت مستر و درب انزو (ORD-MIRZAYI-03)',
        },
        {
          customerId: customer.id,
          type: 'EARNED_ORDER',
          points: 85,
          amountRials: 85000,
          notes: 'پاداش سفارش یونیت‌های هایگلاس (ORD-MIRZAYI-01)',
        },
        {
          customerId: customer.id,
          type: 'ON_TIME_PAYMENT',
          points: 70,
          amountRials: 70000,
          notes: 'امتیاز تشویقی خوش‌حسابی و پاس‌شدن چک صیادی پروژه برج نیاوران',
        },
      ],
    });

    // Create a support ticket for warranty
    await prisma.customerTicket.create({
      data: {
        ticketNumber: 'TCK-1404-0012',
        customerId: customer.id,
        subject: 'درخواست سرویس دوره‌ای و رگلاژ درب‌های انزو پروژه لواسان',
        priority: 'NORMAL',
        status: 'IN_PROGRESS',
        warrantyCovered: true,
        messages: {
          create: [
            {
              senderType: 'CLIENT',
              senderName: 'مهندس میرزایی',
              message: 'با سلام، لطفا در صورت امکان نصاب محترم جهت رگلاژ نهایی لولاهای آرام‌بند یونیت ۳ هماهنگ شود.',
            },
            {
              senderType: 'STAFF',
              senderName: 'پشتیبانی فنی کارخانه (مهندس کریمی)',
              message: 'سلام جناب مهندس، درخواست شما تایید و به آقای مجید رضایی سرپرست تیم نصب جهت بازدید روز دوشنبه ارجاع شد.',
            },
          ],
        },
      },
    });

    // Create sample CRM lead for upcoming project
    await prisma.crmLead.create({
      data: {
        title: 'پروژه کابینت مدرن و کلوزت ویلای دماوند (مهندس میرزایی)',
        customerId: customer.id,
        contactName: 'مهندس میرزایی',
        contactPhone: '09129998877',
        stage: 'DESIGN_3D',
        estimatedValue: 3200000000, // 320M Rials
        probability: 80,
        nextFollowUp: new Date(Date.now() + 3 * 86400000),
        notes: 'مشتری طرح کاتالوگ با روکش گردویی آمریکایی و درب‌های فریم‌لس می‌خواهد. رندر سه‌بعدی ارسال شد.',
        activities: {
          create: [
            {
              activityType: 'CALL',
              title: 'تماس اولیه و بررسی ابعاد نقشه معماری',
              description: 'نقشه‌های اتوکد دریافت شد و به واحد طراحی ارجاع گردید.',
              operatorName: 'کامران شایسته (واحد فروش)',
            },
            {
              activityType: 'MEASUREMENT_VISIT',
              title: 'برداشت میدانی ابعاد در محل ویلا',
              description: 'ابعاد دیوارها، تراز کف و محل لوله‌های فاضلاب با متر لیزری برداشت شد.',
              operatorName: 'مجید رضایی (سرپرست اندازه‌گیری)',
            },
          ],
        },
      },
    });
  }

  console.log('CRM and Customer Club seeding completed successfully!');
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
