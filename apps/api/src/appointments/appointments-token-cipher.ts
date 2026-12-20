import { Injectable } from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

/**
 * رمزگذاری متقارن توکن‌های OAuth گوگل.
 *
 * توکن در ستونِ متنِ ساده ذخیره نمی‌شود — با AES-256-GCM و کلیدی که از
 * `APPOINTMENT_TOKEN_KEY` (محیطِ اجرا) گرفته می‌شود رمزگذاری می‌شود. IV و برچسبِ
 * احراز هویت کنار ciphertext ذخیره می‌شوند تا تغییرِ کلید فقط همان مقدار را
 * غیرقابل‌خواندن کند، نه کل رکوردها را خراب.
 *
 * ⚠️ اگر کلید ست نشده باشد، از یک کلیدِ توسعه استفاده می‌شود تا فرایند توسعه
 * متوقف نشود — ولی هرگز نباید در نصبِ واقعی با این کلید کار کرد.
 */
@Injectable()
export class AppointmentsTokenCipher {
  private key(): Buffer {
    const envSecret = process.env.APPOINTMENT_TOKEN_KEY?.trim();
    if (!envSecret && process.env.NODE_ENV === 'production') {
      throw new Error(
        'APPOINTMENT_TOKEN_KEY باید در محیط عملیاتی (production) تنظیم شود.',
      );
    }
    const secret = envSecret || 'kardo-dev-only-token-key';
    return createHash('sha256').update(secret).digest();
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [iv.toString('base64'), tag.toString('base64'), enc.toString('base64')].join('.');
  }

  decrypt(payload: string): string | null {
    try {
      const [ivB64, tagB64, dataB64] = payload.split('.');
      if (!ivB64 || !tagB64 || !dataB64) return null;
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.key(),
        Buffer.from(ivB64, 'base64'),
      );
      decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
      const dec = Buffer.concat([
        decipher.update(Buffer.from(dataB64, 'base64')),
        decipher.final(),
      ]);
      return dec.toString('utf8');
    } catch {
      return null;
    }
  }
}
