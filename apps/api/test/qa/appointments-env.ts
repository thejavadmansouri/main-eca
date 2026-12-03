/**
 * فقط برای آزمون یکپارچهٔ قرارها.
 *
 * دیتابیسِ مخصوص آزمون از روی همان هاست/کاربرِ `.env` ساخته می‌شود، ولی نامش
 * عمداً `_appt_qa` است تا هیچ‌گاه به دیتابیس زنده یا دیتابیسِ QA مشترک نخورد.
 * این فایل هیچ نوشتنی روی `.env` ندارد؛ فقط `DATABASE_URL` فرایند را عوض می‌کند.
 */
import * as fs from 'fs';
import * as path from 'path';

const envPath = path.resolve(__dirname, '../../.env');
const raw = fs.readFileSync(envPath, 'utf8');
const match = raw.match(/^DATABASE_URL\s*=\s*"?([^"\n\r]+)"?/m);
if (!match) throw new Error('DATABASE_URL not found in apps/api/.env');

const url = new URL(match[1]);
url.pathname = '/warehouse_os_appt_qa';

if (!url.pathname.endsWith('_appt_qa')) {
  throw new Error(
    'REFUSING TO RUN: appointments test DB must end with _appt_qa',
  );
}
if (url.pathname === '/warehouse_os' || url.pathname === '/warehouse_os_qa') {
  throw new Error('REFUSING TO RUN: appointments test DB is not isolated');
}

// پیامک/ایمیل فقط صف می‌شوند؛ هیچ ارسال بیرونی در این آزمون انجام نمی‌شود.
process.env.DATABASE_URL = url.toString();
process.env.NODE_ENV = 'test';
process.env.SMS_PROVIDER = 'console';
delete process.env.KAVENEGAR_API_KEY;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.GOOGLE_CLIENT_SECRET;
