import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIX = 'gcm:v1:';
const context = Buffer.from('kardo:sms-api-key:v1');

function encryptionKey() {
  const value = process.env.SMS_CONFIG_ENCRYPTION_KEY ?? '';
  return /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value, 'hex') : null;
}

export function canStoreSmsSecret() {
  return encryptionKey() !== null;
}

export function encryptSmsSecret(secret: string) {
  const key = encryptionKey();
  if (!key) throw new Error('SMS_SECRET_STORAGE_NOT_CONFIGURED');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(context);
  const blob = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return PREFIX + [iv, cipher.getAuthTag(), blob].map((b) => b.toString('base64url')).join('.');
}

export function readSmsSecret(stored: string) {
  // Read-only compatibility: existing plaintext gets migrated on the next save.
  if (!stored.startsWith(PREFIX)) return stored;
  const key = encryptionKey();
  if (!key) throw new Error('SMS_SECRET_STORAGE_NOT_CONFIGURED');
  const segments = stored.slice(PREFIX.length).split('.');
  if (segments.length !== 3) throw new Error('SMS_SECRET_INVALID');
  const [iv, tag, blob] = segments.map((s) => Buffer.from(s, 'base64url'));
  if (iv.length !== 12 || tag.length !== 16 || !blob.length) throw new Error('SMS_SECRET_INVALID');
  try {
    const cipher = createDecipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(context);
    cipher.setAuthTag(tag);
    return Buffer.concat([cipher.update(blob), cipher.final()]).toString('utf8');
  } catch {
    throw new Error('SMS_SECRET_INVALID');
  }
}
