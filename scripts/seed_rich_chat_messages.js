const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding rich internal chat messages...');

  const admin = await prisma.user.findFirst({ where: { username: 'admin' } });
  const manager = await prisma.user.findFirst({ where: { role: 'MANAGER' } });
  const worker = await prisma.user.findFirst({ where: { role: 'STAFF' } });

  if (!admin) {
    console.log('No admin user found.');
    process.exit(1);
  }

  const msgs = [
    {
      channelId: 'general',
      senderId: admin.id,
      content: '📢 اطلاعیه مهم: فردا ساعت ۱۰ صبح جلسه هماهنگی پروژه‌های تحویل هفته آینده در دفتر مدیریت برگزار می‌شود.',
      attachments: null,
    },
    {
      channelId: 'workshop',
      senderId: worker ? worker.id : admin.id,
      content: 'سلام مهندس، شیت‌بندی ورق‌های هایگلاس پروژه سعادت‌آباد در نرم‌افزار کات‌مستر تکمیل شد. خروجی G-Code به دستگاه CNC شماره ۲ ارسال گردید.',
      attachments: [
        {
          type: 'image',
          url: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80',
          name: 'چیدمان_برش_CNC_پروژه_سعادت_اباد.jpg'
        }
      ],
    },
    {
      channelId: 'workshop',
      senderId: admin.id,
      content: 'خسته نباشید. حتما قبل از استارت برش، تنظیم باد مکنده و گونیای پنل‌بر را چک کنید تا لبه‌های ورق بدون لب‌پریدگی برش بخورد.',
      attachments: null,
    },
    {
      channelId: 'sales',
      senderId: manager ? manager.id : admin.id,
      content: 'پیش‌فاکتور پروژه کابینت نئوکلاسیک مهندس میرزایی با تخفیف رده طلایی باشگاه مشتریان تایید و پیش‌پرداخت صادر گردید.',
      attachments: [
        {
          type: 'image',
          url: 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&w=800&q=80',
          name: 'رندر_سه_بعدی_اشپزخانه_میرزایی.jpg'
        }
      ],
    },
    {
      channelId: 'warehouse',
      senderId: worker ? worker.id : admin.id,
      content: 'محموله جدید ورق‌های MDF خام واناچای تایلند و رول‌های نوار پی‌وی‌سی ۲ میل مشکی مات تخلیه و در پالت A-04 انبار چیدمان شد.',
      attachments: null,
    },
  ];

  for (const m of msgs) {
    const exists = await prisma.internalMessage.findFirst({
      where: { content: m.content },
    });
    if (!exists) {
      await prisma.internalMessage.create({ data: m });
      console.log('Created msg in channel:', m.channelId);
    }
  }

  console.log('Finished seeding chat messages.');
  process.exit(0);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
