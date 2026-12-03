const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');
const prisma = new PrismaClient();

async function main() {
  const hash = await argon2.hash('admin123');
  const u = await prisma.user.update({
    where: { username: 'admin' },
    data: { password: hash, isActive: true }
  });
  console.log('Admin password updated to admin123 for user:', u.username, u.id);
  process.exit(0);
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
