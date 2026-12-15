import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHash } from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service';

export const VOICE_STORAGE_ROOT = path.resolve(process.cwd(), 'storage', 'voice-notes');
export const VOICE_PUBLIC_PREFIX = '/storage/voice-notes/';
export const VOICE_MAX_AUDIO_BYTES = 15 * 1024 * 1024;

const ALLOWED_AUDIO_MIME_TO_EXT: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/wave': 'wav',
  'audio/x-wav': 'wav',
};

export interface SavedVoiceAudio {
  path: string;
  mime: string;
  expiresAt: Date;
}

@Injectable()
export class VoiceStorageService {
  private readonly log = new Logger(VoiceStorageService.name);

  constructor(private readonly prisma: PrismaService) {}

  normalizeAudioMime(rawMime?: string | null): string {
    return (rawMime || '').split(';')[0].trim().toLowerCase();
  }

  private resolveWithinRoot(filename: string): string {
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      throw new BadRequestException('مسیر فایل صوتی نامعتبر است.');
    }
    const resolved = path.resolve(VOICE_STORAGE_ROOT, filename);
    if (!resolved.startsWith(VOICE_STORAGE_ROOT + path.sep)) {
      throw new BadRequestException('مسیر فایل صوتی خارج از محدودهٔ مجاز است.');
    }
    return resolved;
  }

  async transcribeAudio(
    file?: Express.Multer.File,
    transcript?: string,
  ): Promise<{ transcript: string; mode: 'text' | 'whisper' | 'fallback' }> {
    const cleanTranscript = transcript?.trim() || '';
    if (cleanTranscript) {
      return { transcript: cleanTranscript, mode: 'text' };
    }

    if (!file) {
      return { transcript: '', mode: 'text' };
    }

    if (file.mimetype?.startsWith('text/')) {
      return {
        transcript: file.buffer.toString('utf8').trim(),
        mode: 'text',
      };
    }

    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      return { transcript: '', mode: 'fallback' };
    }

    const text = await this.transcribeWithWhisper(file, apiKey);
    return { transcript: text, mode: 'whisper' };
  }

  private async transcribeWithWhisper(
    file: Express.Multer.File,
    apiKey: string,
  ): Promise<string> {
    const baseUrl = (
      process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1'
    ).replace(/\/+$/, '');
    const form = new FormData();
    const mime = this.normalizeAudioMime(file.mimetype) || 'audio/webm';
    const blob = new Blob([Uint8Array.from(file.buffer)], { type: mime });
    form.append('file', blob, file.originalname || 'voice-intake.webm');
    form.append('model', process.env.OPENAI_WHISPER_MODEL || 'whisper-1');
    form.append('language', 'fa');

    try {
      const res = await fetch(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      if (!res.ok) {
        const msg = await res.text().catch(() => '');
        this.log.warn(`Whisper error ${res.status}: ${msg}`);
        throw new BadRequestException(
          'تبدیل فایل صوتی به متن انجام نشد؛ لطفاً متن را دستی وارد کنید.',
        );
      }
      const data = (await res.json()) as { text?: string };
      return (data.text || '').trim();
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      this.log.warn('Whisper request failed', error);
      throw new BadRequestException(
        'ارتباط با سرویس تبدیل گفتار برقرار نشد؛ می‌توانید متن قرار را مستقیم بنویسید.',
      );
    }
  }

  async saveAudio(file: Express.Multer.File, retentionDays: number): Promise<SavedVoiceAudio> {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException('فایل صوتی خالی است.');
    }
    if (file.size > VOICE_MAX_AUDIO_BYTES || file.buffer.length > VOICE_MAX_AUDIO_BYTES) {
      throw new BadRequestException('حجم فایل صوتی نباید بیشتر از ۱۵ مگابایت باشد.');
    }
    const normalizedMime = this.normalizeAudioMime(file.mimetype);
    const ext = ALLOWED_AUDIO_MIME_TO_EXT[normalizedMime];
    if (!ext) {
      throw new BadRequestException(
        'فرمت فایل صوتی پشتیبانی نمی‌شود (webm, ogg, mp3, m4a, wav مجاز است).',
      );
    }

    await fs.mkdir(VOICE_STORAGE_ROOT, { recursive: true });
    const digest = createHash('sha256').update(file.buffer).digest('hex').slice(0, 16);
    const filename = `${Date.now()}-${digest}.${ext}`;
    const dest = this.resolveWithinRoot(filename);
    await fs.writeFile(dest, file.buffer);

    const safeRetention = Math.max(1, Math.min(3650, Math.round(retentionDays || 30)));
    const expiresAt = new Date(Date.now() + safeRetention * 86_400_000);
    return {
      path: `${VOICE_PUBLIC_PREFIX}${filename}`,
      mime: normalizedMime,
      expiresAt,
    };
  }

  async resolveAudioFile(relPath: string): Promise<{ absolute: string } | null> {
    if (!relPath || !relPath.startsWith(VOICE_PUBLIC_PREFIX)) {
      return null;
    }
    const filename = relPath.slice(VOICE_PUBLIC_PREFIX.length);
    try {
      const absolute = this.resolveWithinRoot(filename);
      await fs.access(absolute);
      return { absolute };
    } catch {
      return null;
    }
  }

  async deleteAudio(relPath?: string | null): Promise<void> {
    if (!relPath || !relPath.startsWith(VOICE_PUBLIC_PREFIX)) return;
    const filename = relPath.slice(VOICE_PUBLIC_PREFIX.length);
    try {
      const absolute = this.resolveWithinRoot(filename);
      await fs.unlink(absolute);
    } catch (err: any) {
      if (err?.code !== 'ENOENT') {
        this.log.warn(`Failed deleting voice file ${relPath}: ${err?.message || err}`);
      }
    }
  }

  /** پاکسازی روزانهٔ فایل‌های صوتی منقضی‌شده مطابق تنظیم مدت نگهداری. */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgeExpiredAppointmentAudio(): Promise<number> {
    const expired = await this.prisma.appointment.findMany({
      where: {
        voiceAudioPath: { not: null },
        voiceAudioExpiresAt: { lt: new Date() },
      },
      select: { id: true, voiceAudioPath: true },
      take: 200,
    });
    if (!expired.length) return 0;

    for (const row of expired) {
      await this.deleteAudio(row.voiceAudioPath);
      await this.prisma.appointment.update({
        where: { id: row.id },
        data: {
          voiceAudioPath: null,
          voiceAudioMime: null,
          voiceAudioExpiresAt: null,
        },
      });
    }
    this.log.log(`Purged ${expired.length} expired appointment voice audio files.`);
    return expired.length;
  }
}
