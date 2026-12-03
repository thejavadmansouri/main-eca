const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const categories = await prisma.customerCategory.findMany();
  console.log('Customer Categories:', categories);
  const userCount = await prisma.user.count();
  console.log('User count:', userCount);
  const supplierCount = await prisma.supplier.count();
  console.log('Supplier count:', supplierCount);
  const customerCount = await prisma.customer.count();
  console.log('Customer count:', customerCount);
}

main().finally(() => prisma.$disconnect());
