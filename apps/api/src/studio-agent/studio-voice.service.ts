import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { AiSettingsService } from './ai-settings.service';
import { AiUsageService } from './ai-usage.service';
import { safeParseJsonRecord } from './studio-agent.utils';
import { StudioToolActor } from './studio-tools.service';

export const STUDIO_VOICE_MAX_BYTES = 25 * 1024 * 1024;

export const WOODWORKING_STT_GLOSSARY_FA =
  'کافی‌بار، جزیره کپسولی، جزیره L شکل، دیواره آبشاری، واترفال، شیاردار، فلووت، فارسی‌بر ۴۵ درجه، طاق قوسی، خم ۵+۳، خم ۳+۳+۳، شیش‌لته، ۶ لته، پاخور، تاج سه‌پله، درب شیکر، دوقاب، طرح ۲۰۳۵، DN 2035، گولا، جاگیلاسی، جالیوانی، کانترتاپ، برش سینک، برش گاز، گرومت، پیشخوان بار دوطبقه، شلف، قفسه، MDF، PVC، پلی‌اورتان، ممبران، هایگلاس، روکش چوب، کد رنگ RAL';

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
]);

interface GeminiTranscribeResponse {
  error?: { message?: string };
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
      }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    totalTokenCount?: number;
  };
}

export interface StudioVoiceTranscribeResult {
  text: string;
  provider: string;
  model: string;
  costToman: number;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}

@Injectable()
export class StudioVoiceService {
  private readonly logger = new Logger(StudioVoiceService.name);

  constructor(
    private readonly aiSettings: AiSettingsService,
    private readonly aiUsage: AiUsageService,
  ) {}

  normalizeMime(raw?: string | null): string {
    return (raw || '').split(';')[0].trim().toLowerCase();
  }

  private scrubSecret(msg: string, secret?: string): string {
    if (!secret || secret.length < 6) return msg;
    return msg.split(secret).join('***');
  }

  async transcribeAudio(
    file: Express.Multer.File | undefined,
    actor: StudioToolActor,
    draftId?: string,
  ): Promise<StudioVoiceTranscribeResult> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('فایل صوتی ارسال نشده یا خالی است.');
    }
    if (
      file.size > STUDIO_VOICE_MAX_BYTES ||
      file.buffer.length > STUDIO_VOICE_MAX_BYTES
    ) {
      throw new BadRequestException(
        'حجم فایل صوتی نباید بیشتر از ۲۵ مگابایت باشد.',
      );
    }

    const mime = this.normalizeMime(file.mimetype);
    if (!ALLOWED_AUDIO_MIMES.has(mime)) {
      throw new BadRequestException(
        'فرمت فایل صوتی پشتیبانی نمی‌شود (webm، ogg، mp4، mp3، wav مجاز است).',
      );
    }

    const startedAt = Date.now();
    const cfg = await this.aiSettings.getEffectiveRuntimeConfig();

    const budget = await this.aiUsage.isOverBudget(cfg.monthlyBudgetToman);
    if (budget.over && budget.budgetToman) {
      throw new BadRequestException(
        `سقف بودجه ماهانه هوش مصنوعی (${Math.round(budget.budgetToman).toLocaleString('fa-IR')} تومان) تکمیل شده است.`,
      );
    }

    if (cfg.provider === 'gemini') {
      if (!cfg.apiKey) {
        throw new BadRequestException('کلید API جمینی تنظیم نشده است.');
      }
      const base = (
        cfg.baseUrl || 'https://generativelanguage.googleapis.com/v1beta'
      ).replace(/\/+$/, '');
      const url = `${base}/models/${encodeURIComponent(cfg.model)}:generateContent`;

      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cfg.apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `این فایل صوتی فارسی را با دقت کامل و بدون توضیح اضافه به متن فارسی تبدیل کن. اعداد، ابعاد (سانتی‌متر/میلی‌متر)، کد رنگ و اصطلاحات کارگاه چوب و کابینت را دقیق بنویس (واژگان تخصصی رایج: ${WOODWORKING_STT_GLOSSARY_FA}). اگر صدایی وجود ندارد رشته خالی برگردان.`,
                  },
                  {
                    inlineData: {
                      mimeType: mime,
                      data: file.buffer.toString('base64'),
                    },
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0 },
          }),
          signal: AbortSignal.timeout(120_000),
        });

        const rawText = await res.text();
        const payload = safeParseJsonRecord(
          rawText,
        ) as GeminiTranscribeResponse | null;

        if (!res.ok) {
          const msg =
            payload?.error?.message ||
            rawText.slice(0, 240) ||
            `HTTP ${res.status}`;
          throw new Error(`خطای سرویس Gemini (${res.status}): ${msg}`);
        }

        const parts = payload?.candidates?.[0]?.content?.parts ?? [];
        const text = parts
          .filter((p) => !p.thought && typeof p.text === 'string')
          .map((p) => p.text ?? '')
          .join('\n')
          .trim();

        const um = payload?.usageMetadata;
        const inputTokens =
          typeof um?.promptTokenCount === 'number' ? um.promptTokenCount : 0;
        const thoughtsTokens =
          typeof um?.thoughtsTokenCount === 'number'
            ? um.thoughtsTokenCount
            : 0;
        const candidatesTokens =
          typeof um?.candidatesTokenCount === 'number'
            ? um.candidatesTokenCount
            : 0;
        const outputTokens = candidatesTokens + thoughtsTokens;

        const cost = await this.aiUsage.computeCost({
          provider: cfg.provider,
          model: cfg.model,
          inputTokens,
          outputTokens,
          exchangeRate: cfg.usdToTomanRate,
        });

        await this.aiUsage.record({
          userId: actor.userId,
          draftId: draftId ?? null,
          source: 'ai',
          purpose: 'general',
          intent: 'voice_transcribe',
          provider: cfg.provider,
          model: cfg.model,
          inputTokens,
          outputTokens,
          thoughtsTokens,
          costUsd: cost.costUsd,
          costToman: cost.costToman,
          exchangeRate: cfg.usdToTomanRate,
          durationMs: Date.now() - startedAt,
          ok: true,
        });

        return {
          text,
          provider: cfg.provider,
          model: cfg.model,
          costToman: cost.costToman,
          costUsd: cost.costUsd,
          inputTokens,
          outputTokens,
        };
      } catch (err: unknown) {
        const cleanMsg = this.scrubSecret(
          err instanceof Error ? err.message : 'خطا در تبدیل صوت به متن',
          cfg.apiKey,
        );
        await this.aiUsage.record({
          userId: actor.userId,
          draftId: draftId ?? null,
          source: 'ai',
          purpose: 'general',
          intent: 'voice_transcribe',
          provider: cfg.provider,
          model: cfg.model,
          durationMs: Date.now() - startedAt,
          ok: false,
          errorMessage: cleanMsg,
        });
        this.logger.warn(`Voice transcribe failed (gemini): ${cleanMsg}`);
        throw new BadRequestException(cleanMsg);
      }
    }

    if (cfg.provider === 'openai' || cfg.provider === 'openai-compatible') {
      if (cfg.provider === 'openai' && !cfg.apiKey) {
        throw new BadRequestException('کلید API تنظیم نشده است.');
      }
      const base = (cfg.baseUrl || 'https://api.openai.com/v1').replace(
        /\/+$/,
        '',
      );
      const form = new FormData();
      const blob = new Blob([Uint8Array.from(file.buffer)], { type: mime });
      form.append('file', blob, file.originalname || 'voice-note.webm');
      form.append('model', process.env.OPENAI_WHISPER_MODEL || 'whisper-1');
      form.append('language', 'fa');
      form.append('prompt', WOODWORKING_STT_GLOSSARY_FA);

      try {
        const headers: Record<string, string> = {};
        if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
        const res = await fetch(`${base}/audio/transcriptions`, {
          method: 'POST',
          headers,
          body: form,
          signal: AbortSignal.timeout(120_000),
        });
        const rawText = await res.text();
        const parsed = safeParseJsonRecord(rawText);
        if (!res.ok) {
          throw new Error(rawText.slice(0, 240) || `HTTP ${res.status}`);
        }
        const text = typeof parsed?.text === 'string' ? parsed.text.trim() : '';
        await this.aiUsage.record({
          userId: actor.userId,
          draftId: draftId ?? null,
          source: 'ai',
          purpose: 'general',
          intent: 'voice_transcribe',
          provider: cfg.provider,
          model: process.env.OPENAI_WHISPER_MODEL || 'whisper-1',
          costUsd: 0,
          costToman: 0,
          exchangeRate: cfg.usdToTomanRate,
          durationMs: Date.now() - startedAt,
          ok: true,
        });
        return {
          text,
          provider: cfg.provider,
          model: process.env.OPENAI_WHISPER_MODEL || 'whisper-1',
          costToman: 0,
          costUsd: 0,
          inputTokens: 0,
          outputTokens: 0,
        };
      } catch (err: unknown) {
        const cleanMsg = this.scrubSecret(
          err instanceof Error ? err.message : 'خطا در تبدیل صوت به متن',
          cfg.apiKey,
        );
        await this.aiUsage.record({
          userId: actor.userId,
          draftId: draftId ?? null,
          source: 'ai',
          purpose: 'general',
          intent: 'voice_transcribe',
          provider: cfg.provider,
          model: 'whisper-1',
          durationMs: Date.now() - startedAt,
          ok: false,
          errorMessage: cleanMsg,
        });
        throw new BadRequestException(cleanMsg);
      }
    }

    throw new BadRequestException(
      'تبدیل صوت سمت سرور فقط با ارائه‌دهنده Gemini یا OpenAI فعال است؛ از مرورگر Chrome/Edge برای ویس مستقیم رایگان استفاده کنید.',
    );
  }
}
