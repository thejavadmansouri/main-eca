#!/usr/bin/env node
/*
 * اجرای آزمون یکپارچهٔ قرارها روی یک دیتابیسِ دورانداختنی.
 *
 * مراحل:
 *   ۱. از `.env` همان هاست/کاربر خوانده می‌شود (اعتبار جدیدی ساخته نمی‌شود).
 *   ۲. اگر دیتابیس `warehouse_os_appt_qa` نبود، ساخته می‌شود.
 *   ۳. schema با `prisma db push` هم‌گام می‌شود (فقط روی همین دیتابیس).
 *   ۴. jest با کانفیگ اختصاصی و همان DATABASE_URL اجرا می‌شود.
 *
 * هیچ‌گاه به `warehouse_os` یا `warehouse_os_qa` وصل نمی‌شود.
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
testUrl.pathname = '/warehouse_os_appt_qa';
if (!testUrl.pathname.endsWith('_appt_qa')) {
  console.error('REFUSING: appointments DB must end with _appt_qa');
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
      "SELECT 1 FROM pg_database WHERE datname = 'warehouse_os_appt_qa'",
    );
    if (!exists.length) {
      await admin.$executeRawUnsafe('CREATE DATABASE "warehouse_os_appt_qa"');
      console.log('created database warehouse_os_appt_qa');
    }
  } finally {
    await admin.$disconnect();
  }

  run(['prisma', 'db', 'push', '--skip-generate', '--accept-data-loss']);
  run(['jest', '--config', 'test/qa/jest-appointments.json', '--runInBand']);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
