#!/usr/bin/env node
/*
 * Run the workshop report / sessions / piece-label integration test on a
 * disposable database. It reads host/user from apps/api/.env but replaces the
 * database name with warehouse_workshop_qa and never touches production.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { PrismaClient } = require('@prisma/client');

const root = path.resolve(__dirname, '../..');
const envPath = path.join(root, '.env');
const raw = fs.readFileSync(envPath, 'utf8');
const match = raw.match(/^DATABASE_URL\s*=\s*"?([^"\n\r]+)"?/m);
if (!match) {
  console.error('DATABASE_URL not found in apps/api/.env');
  process.exit(1);
}

const base = new URL(match[1]);
const testUrl = new URL(base.toString());
testUrl.pathname = '/warehouse_workshop_qa';
if (!testUrl.pathname.endsWith('_workshop_qa')) {
  console.error('REFUSING: workshop DB must end with _workshop_qa');
  process.exit(1);
}

const adminUrl = new URL(base.toString());
adminUrl.pathname = '/postgres';

const run = (args, extraEnv) => {
  const res = spawnSync('npx', args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, DATABASE_URL: testUrl.toString(), ...extraEnv },
  });
  if (res.error) {
    console.error(res.error);
    process.exit(1);
  }
  if (res.status !== 0) process.exit(res.status ?? 1);
};

(async () => {
  const admin = new PrismaClient({
    datasources: { db: { url: adminUrl.toString() } },
  });
  try {
    const exists = await admin.$queryRawUnsafe(
      "SELECT 1 FROM pg_database WHERE datname = 'warehouse_workshop_qa'",
    );
    if (!exists.length) {
      await admin.$executeRawUnsafe('CREATE DATABASE "warehouse_workshop_qa"');
      console.log('created database warehouse_workshop_qa');
    }
  } finally {
    await admin.$disconnect();
  }

  run(['prisma', 'db', 'push', '--skip-generate', '--accept-data-loss']);
  run(['jest', '--config', 'test/qa/jest-workshop.json', '--runInBand']);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
