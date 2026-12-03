const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
(async () => {
  const users = await p.user.findMany({ select: { id: true, username: true, role: true, permissions: true, isActive: true, employee: { select: { id: true } } } });
  console.log(JSON.stringify(users, null, 1));
  console.log("employees", await p.employee.count(), "assets", await p.asset.count());
  await p.$disconnect();
})().catch(e => { console.error(e); process.exit(1); });
