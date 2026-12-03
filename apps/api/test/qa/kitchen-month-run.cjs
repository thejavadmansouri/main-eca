const fs = require('fs');
const { spawnSync } = require('child_process');
const { PrismaClient } = require('@prisma/client');
process.chdir(require('path').resolve(__dirname, '../..'));
const base = new URL(
  fs
    .readFileSync('.env', 'utf8')
    .match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)/m)[1],
);
if (!['localhost', '127.0.0.1'].includes(base.hostname))
  throw Error('local database required');
const dbname = 'kardo_month_qa_' + Date.now();
async function run() {
  const historical = new PrismaClient({
    datasources: { db: { url: base.toString() } },
  });
  try {
    console.log(
      'History counts only',
      await historical.productionOrder.count(),
      await historical.productionOrder.count({
        where: { actualMinutes: { gt: 0 } },
      }),
    );
  } finally {
    await historical.$disconnect();
  }
  base.pathname = '/postgres';
  const admin = new PrismaClient({
    datasources: { db: { url: base.toString() } },
  });
  try {
    await admin.$executeRawUnsafe('CREATE DATABASE ' + dbname);
  } finally {
    await admin.$disconnect();
  }
  base.pathname = '/' + dbname;
  process.env.DATABASE_URL = base.toString();
  const result = spawnSync(
    process.execPath,
    [require.resolve('prisma/build/index.js'), 'db', 'push', '--skip-generate'],
    { stdio: 'pipe' },
  );
  if (result.status)
    throw Error(result.stderr.toString().replaceAll(base.toString(), '[db]'));
  console.log(dbname);
  require('ts-node/register/transpile-only');
  await require('./kitchen-month-workload.cjs')(new PrismaClient(), dbname);
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
