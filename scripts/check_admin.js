const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function checkAdmin() {
  const users = await prisma.user.findMany({ select: { id: true, username: true, fullName: true, role: true } });
  console.log('Current users:', users);
}

checkAdmin().finally(() => prisma.$disconnect());
