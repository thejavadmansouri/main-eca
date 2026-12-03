const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('👤 Creating B2B Customer: مهندس میرزایی تست اصلی...');

  const customer = await prisma.customer.create({
    data: {
      firstName: 'مهندس',
      lastName: 'میرزایی تست اصلی',
      searchName: 'مهندس میرزایی تست اصلی',
      address: 'تهران، شهرک صنعتی چهاردانگه، بلوار صنعتگر، خیابان ۲۴، پلاک ۱۸',
      nationalId: '0012345678',
      note: 'مشتری همکار VIP (B2B) — حساب اعتباری و نسیه ۴۵ روزه — تولید سفارشی و خدمات متراژی',
      creditLimit: 500000000, // ۵۰ میلیون تومان سقف اعتبار
      creditDays: 45,         // مهلت تسویه ۴۵ روزه
      chequeRateBp: 0,
      isActive: true,
      phones: {
        create: [
          {
            phone: '09129998877',
            label: 'همراه کاری / واتساپ',
            kind: 'MOBILE',
            isPrimary: true,
          },
        ],
      },
    },
    include: {
      phones: true,
    },
  });

  console.log('✅ B2B Customer Created Successfully:');
  console.log(`- ID: ${customer.id}`);
  console.log(`- Name: ${customer.firstName} ${customer.lastName}`);
  console.log(`- Phone: ${customer.phones[0]?.phone}`);
  console.log(`- Credit Limit: ${customer.creditLimit.toLocaleString()} Rials`);
  console.log(`- Credit Days: ${customer.creditDays} Days`);
}

main()
  .catch((e) => {
    console.error('Error creating customer:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
