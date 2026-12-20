import * as crypto from 'crypto';

const PREFIX = 'gcm:v1:';
const AAD = Buffer.from('kardo-ai-secret-v1', 'utf8');

function deriveKey(): Buffer {
  const raw =
    process.env.AI_CONFIG_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    'dev-kardo-ai-secret-fallback-do-not-use-in-prod';
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptAiSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv);
  cipher.setAAD(AAD);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptAiSecret(ciphertext: string): string {
  if (!ciphertext.startsWith(PREFIX)) {
    throw new Error('فرمت رمزنگاری کلید AI معتبر نیست.');
  }
  const rest = ciphertext.slice(PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 3) {
    throw new Error('ساختار رمزنگاری کلید AI نامعتبر است.');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const data = Buffer.from(dataHex, 'hex');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('طول بردار رمزنگاری کلید AI نامعتبر است.');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), iv);
  decipher.setAAD(AAD);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]);
  return plain.toString('utf8');
}

export function safeDecryptAiSecret(
  ciphertext?: string | null,
): string | undefined {
  if (!ciphertext) return undefined;
  try {
    return decryptAiSecret(ciphertext);
  } catch {
    return undefined;
  }
}

export function extractKeyLast4(secret: string): string {
  const clean = secret.trim();
  if (!clean) return '';
  return clean.length <= 4 ? clean : clean.slice(-4);
}
