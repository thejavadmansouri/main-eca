import { BadRequestException } from '@nestjs/common';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { randomUUID } from 'crypto';
import { basename, extname, join, resolve, sep } from 'path';

/**
 * ذخیره‌سازی و اعتبارسنجی پیوست‌های پیام‌رسان.
 *
 * قاعده: هیچ فایلی با MIME ادعاییِ کلاینت و بدون بررسی ماجیک‌بایت ذخیره
 * نمی‌شود. عکس/صوت با نوعِ تأییدشده inline سرو می‌شوند؛ بقیهٔ فایل‌ها همیشه با
 * Content-Disposition: attachment و nosniff برمی‌گردند تا HTML/SVG آپلودشده
 * هرگز در اوریجین API اجرا نشود.
 */

export const CHAT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const CHAT_UPLOAD_DIR = join(process.cwd(), 'storage', 'chat');

/** نوع‌های تصویریِ مجاز (SVG عمداً نیست: می‌تواند اسکریپت داشته باشد). */
const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
/** نوع‌های صوتیِ مجاز. */
const AUDIO_MIME = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
]);

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.zip': 'application/zip',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.dwg': 'application/octet-stream',
  '.dxf': 'application/octet-stream',
};

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/zip': '.zip',
};

function startsWith(buffer: Buffer, bytes: number[], offset = 0): boolean {
  if (buffer.length < offset + bytes.length) return false;
  return bytes.every((b, i) => buffer[offset + i] === b);
}

/**
 * تشخیص نوع واقعی از روی ماجیک‌بایت. اگر ناشناخته بود، فقط MIMEهای «بی‌خطر»
 * (متن/PDF/ZIP/آفیس) با پسوند اصلی پذیرفته می‌شوند؛ بقیه octet-stream می‌شوند.
 */
export function sniffChatMime(buffer: Buffer, originalName: string, declared: string): string {
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(buffer, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (
    startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp';
  }
  if (startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) && startsWith(buffer, [0x57, 0x41, 0x56, 0x45], 8)) {
    return 'audio/wav';
  }
  // A video or Matroska file must remain downloadable even if its container supports audio.
  const ext = extname(originalName).toLowerCase();
  const audio = declared.startsWith('audio/') || ['.m4a', '.ogg', '.oga', '.weba'].includes(ext);
  if (audio && startsWith(buffer, [0x1a, 0x45, 0xdf, 0xa3])) return 'audio/webm';
  if (audio && startsWith(buffer, [0x4f, 0x67, 0x67, 0x53])) return 'audio/ogg';
  if (audio && buffer.toString('ascii', 4, 8) === 'ftyp') return 'audio/mp4';
  if (startsWith(buffer, [0xff, 0xf1]) || startsWith(buffer, [0xff, 0xf9])) return 'audio/aac';
  if (startsWith(buffer, [0x49, 0x44, 0x33])) return 'audio/mpeg';
  if (startsWith(buffer, [0xff, 0xfb]) || startsWith(buffer, [0xff, 0xf3]) || startsWith(buffer, [0xff, 0xf2])) {
    return 'audio/mpeg';
  }
  if (startsWith(buffer, [0x25, 0x50, 0x44, 0x46])) return 'application/pdf';

  const byExt = MIME_BY_EXT[ext];
  if (byExt) return byExt;

  return 'application/octet-stream';
}

export function chatAttachmentKind(mimeType: string): 'image' | 'file' | 'audio' {
  if (IMAGE_MIME.has(mimeType)) return 'image';
  if (AUDIO_MIME.has(mimeType)) return 'audio';
  return 'file';
}

/** نام فایل امن برای نمایش (بدون مسیر و کاراکترهای کنترلی). */
export function safeDisplayName(originalName: string, mimeType: string): string {
  // Browser multipart names can arrive as UTF-8 bytes decoded by Multer as Latin-1.
  const name = originalName || '';
  const decoded = /^[\x00-\xff]+$/.test(name) ? Buffer.from(name, 'latin1').toString('utf8') : name;
  const base = basename(decoded.includes('\ufffd') ? name : decoded)
    .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069<>:"/\\|?*]/g, '').trim();
  if (base) {
    const ext = extname(base);
    if (base.length <= 200) return base;
    const suffix = ext.length <= 32 ? ext : '';
    return base.slice(0, 200 - suffix.length).replace(/[\ud800-\udbff]$/, '') + suffix;
  }
  return `file${EXT_BY_MIME[mimeType] ?? ''}`;
}

export interface StoredChatFile {
  kind: 'image' | 'file' | 'audio';
  fileName: string;
  mimeType: string;
  bytes: number;
  storagePath: string;
}

/** فایل را زیر storage/chat ذخیره می‌کند و متادیتای امن برمی‌گرداند. */
export function storeChatFile(
  buffer: Buffer,
  originalName: string,
  declaredMime: string,
): StoredChatFile {
  if (!buffer?.length) throw new BadRequestException('فایل پیوست خالی است.');
  if (buffer.length > CHAT_UPLOAD_MAX_BYTES) {
    throw new BadRequestException('حجم فایل پیوست حداکثر ۱۰ مگابایت است.');
  }

  const mimeType = sniffChatMime(buffer, originalName, declaredMime);
  const kind = chatAttachmentKind(mimeType);
  const ext = EXT_BY_MIME[mimeType] ?? '.bin';
  const id = randomUUID();
  const fileName = safeDisplayName(originalName, mimeType);
  const storagePath = `storage/chat/${id}${ext}`;

  if (!existsSync(CHAT_UPLOAD_DIR)) mkdirSync(CHAT_UPLOAD_DIR, { recursive: true });
  writeFileSync(join(process.cwd(), storagePath), buffer);

  return { kind, fileName, mimeType, bytes: buffer.length, storagePath };
}

/** آیا این URL به endpoint احرازشدهٔ پیوست‌های چت اشاره می‌کند؟ */
export function isChatAttachmentUrl(url: string): boolean {
  return /^\/notifications\/messages\/attachments\/[0-9a-f-]{36}$/i.test(url);
}

export function chatAttachmentIdFromUrl(url: string): string | null {
  const m = /^\/notifications\/messages\/attachments\/([0-9a-f-]{36})$/i.exec(url);
  return m ? m[1] : null;
}

/** مسیر مطلق فایل از مسیر نسبیِ ذخیره‌شده (بدون اجازهٔ خروج از storage/chat). */
export function absoluteChatFilePath(storagePath: string): string {
  const root = resolve(process.cwd(), 'storage', 'chat');
  const absolute = resolve(process.cwd(), storagePath);
  if (absolute === root || !absolute.startsWith(root + sep)) {
    throw new BadRequestException('مسیر فایل پیوست معتبر نیست.');
  }
  return absolute;
}
