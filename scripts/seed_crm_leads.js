const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding rich CRM leads...');

  // Find or use Mirzaei
  const mirzayi = await prisma.customer.findFirst({
    where: { firstName: { contains: 'میرزایی' } },
  });

  const leadsData = [
    {
      title: 'طراحی و ساخت کابینت نئوکلاسیک پلی‌اورتان فرمانیه',
      contactName: 'دکتر بهرامی (شرکت ساختمانی آراد)',
      contactPhone: '09123456781',
      stage: 'LEAD',
      estimatedValue: 5800000000, // 580M Tomans
      probability: 30,
      notes: 'پروژه پنت‌هاوس ۴۵۰ متری؛ نیازمند بازدید کارشناسی و کاتالوگ رنگ و سوپرمات',
    },
    {
      title: 'برداشت پلان و لیزر متر ویلای کردان (آشپزخانه و ۳ کلوزت)',
      contactName: 'مهندس سهرابی',
      contactPhone: '09121122334',
      stage: 'MEASUREMENT',
      estimatedValue: 2400000000,
      probability: 45,
      notes: 'هماهنگی اندازه‌گیری دقیق با تراز لیزری برای فردا ساعت ۱۰ صبح',
    },
    {
      title: 'خدمات برش CNC و نوار PVC تیراژ ۱۲۰ ورق هایگلاس',
      contactName: 'کارگاه برادران حسینی (B2B)',
      contactPhone: '09358899001',
      stage: 'QUOTATION',
      estimatedValue: 850000000,
      probability: 75,
      notes: 'شیت‌بندی کات‌مستر انجام شده، پیش‌فاکتور برش و پی‌وی‌سی ارسال شده است',
    },
    {
      title: 'مذاکره نهایی پیش‌پرداخت و دریافت چک صیادی پروژه سعادت‌آباد',
      contactName: 'سرکار خانم دکتر افشار',
      contactPhone: '09127766554',
      stage: 'NEGOTIATION',
      estimatedValue: 4100000000,
      probability: 90,
      notes: 'پیش‌فاکتور تایید شده، شرایط تسویه: ۵۰٪ نقد، ۳۰٪ چک ۴۵ روزه، ۲۰٪ تحویل نهایی',
    },
    {
      title: 'قرارداد قطعی و ارسال به خط تولید (کابینت مات AGT واحد ۸)',
      contactName: 'مهندس پرهام کیان',
      contactPhone: '09129988776',
      stage: 'WON',
      estimatedValue: 1950000000,
      probability: 100,
      notes: 'قرارداد رسمی امضا و پیش‌پرداخت واریز شد. دستور کار و فایل کات به ایستگاه CNC تحویل گردید.',
    },
    {
      title: 'کمد دیواری ریلی MDF پروژه تجریش',
      contactName: 'آقای شمس',
      contactPhone: '09125544332',
      stage: 'LOST',
      estimatedValue: 620000000,
      probability: 0,
      notes: 'به دلیل تعویق در زمان ساخت توسط کارفرما پروژه لغو گردید.',
    },
  ];

  for (const item of leadsData) {
    const existing = await prisma.crmLead.findFirst({
      where: { title: item.title },
    });
    if (!existing) {
      await prisma.crmLead.create({
        data: {
          title: item.title,
          contactName: item.contactName,
          contactPhone: item.contactPhone,
          stage: item.stage,
          estimatedValue: item.estimatedValue,
          probability: item.probability,
          notes: item.notes,
          customerId: mirzayi ? mirzayi.id : null,
          activities: {
            create: [
              {
                activityType: item.stage === 'MEASUREMENT' ? 'MEASUREMENT_VISIT' : item.stage === 'NEGOTIATION' ? 'MEETING' : 'CALL',
                title: `پیگیری مرحله ${item.stage}`,
                description: item.notes,
                operatorName: 'مدیر فروش کاردو',
              },
            ],
          },
        },
      });
      console.log('Created lead:', item.title);
    }
  }

  // Also add a couple more tickets
  const ticketsData = [
    {
      ticketNumber: 'TCK-1404-0015',
      subject: 'درخواست رگلاژ آرام‌بند جک‌های بلوم کابینت هوایی',
      priority: 'HIGH',
      status: 'OPEN',
      warrantyCovered: true,
      message: 'یکی از جک‌های اونتوس بلوم نیاز به تنظیم نرمی بسته شدن دارد.',
    },
    {
      ticketNumber: 'TCK-1404-0016',
      subject: 'تحویل و تعویض دستگیره پروفیلی شاخه‌ای کمد دیواری',
      priority: 'MEDIUM',
      status: 'RESOLVED',
      warrantyCovered: true,
      message: 'دستگیره شاخه‌ای مشکی مات تعویض و تراز شد.',
    },
  ];

  for (const t of ticketsData) {
    const existing = await prisma.customerTicket.findUnique({
      where: { ticketNumber: t.ticketNumber },
    });
    if (!existing && mirzayi) {
      await prisma.customerTicket.create({
        data: {
          customerId: mirzayi.id,
          ticketNumber: t.ticketNumber,
          subject: t.subject,
          priority: t.priority,
          status: t.status,
          warrantyCovered: t.warrantyCovered,
          messages: {
            create: [
              {
                senderType: 'CLIENT',
                senderName: mirzayi.fullName || mirzayi.firstName,
                message: t.message,
              },
              {
                senderType: 'STAFF',
                senderName: 'کارشناس خدمات پس از فروش کاردو',
                message: 'درخواست شما ثبت شد؛ نصاب مجرب جهت بازدید و سرویس هماهنگ می‌گردد.',
              },
            ],
          },
        },
      });
      console.log('Created ticket:', t.ticketNumber);
    }
  }

  console.log('Done seeding rich CRM data.');
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
