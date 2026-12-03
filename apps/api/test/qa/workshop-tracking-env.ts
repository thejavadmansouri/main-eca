/**
 * Dedicated disposable database for the workshop report, work-session and
 * piece-label tests. Never points at warehouse_os or warehouse_os_qa.
 */
import * as fs from 'fs';
import * as path from 'path';

const envPath = path.resolve(__dirname, '../../.env');
const raw = fs.readFileSync(envPath, 'utf8');
const match = raw.match(/^DATABASE_URL\s*=\s*"?([^"\n\r]+)"?/m);
if (!match) throw new Error('DATABASE_URL not found in apps/api/.env');

const url = new URL(match[1]);
url.pathname = '/warehouse_workshop_qa';

if (!url.pathname.endsWith('_workshop_qa')) {
  throw new Error('REFUSING: workshop test DB must end with _workshop_qa');
}
if (url.pathname === '/warehouse_os' || url.pathname === '/warehouse_os_qa') {
  throw new Error('REFUSING: workshop test DB is not isolated');
}

process.env.DATABASE_URL = url.toString();
process.env.NODE_ENV = 'test';
process.env.SMS_PROVIDER = 'console';
delete process.env.KAVENEGAR_API_KEY;
