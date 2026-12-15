import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { CrmService } from './crm.service';

export interface VoiceCrmExtracted {
  title: string;
  contactName: string;
  contactPhone: string;
  stage: string;
  estimatedValue: number;
  productType: string | null;
  notes: string | null;
  suggestedFollowUpDays: number | null;
}

export interface VoiceCrmIntakeResponse {
  transcript: string;
  extracted: VoiceCrmExtracted;
  transcriptionMode: 'text' | 'whisper' | 'fallback';
  createdLead?: unknown;
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

const PERSIAN_NUMBER_WORDS: Record<string, number> = {
  یک: 1,
  یه: 1,
  دو: 2,
  سه: 3,
  چهار: 4,
  پنج: 5,
  شش: 6,
  هفت: 7,
  هشت: 8,
  نه: 9,
  ده: 10,
  یازده: 11,
  دوازده: 12,
  پانزده: 15,
  بیست: 20,
  سی: 30,
  چهل: 40,
  پنجاه: 50,
  شصت: 60,
  هفتاد: 70,
  هشتاد: 80,
  نود: 90,
  صد: 100,
  یکصد: 100,
  دویست: 200,
  سیصد: 300,
  چهارصد: 400,
  پانصد: 500,
  ششصد: 600,
  هفتصد: 700,
  هشتصد: 800,
  نهصد: 900,
  نیم: 0.5,
};

const PRODUCT_KEYWORDS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /کابینت\s*(?:مدرن|هایگلاس|ممبران|نئوکلاسیک|چوبی|فلزی|ام\s*دی\s*اف|mdf)?/i, label: 'کابینت' },
  { pattern: /کمد\s*(?:دیواری|ریلی|لباس)?/i, label: 'کمد دیواری' },
  { pattern: /درب\s*(?:اتاقی|ضد\s*سرقت|چوبی|قاب\s*دار|روکش|ورودی)?/i, label: 'درب چوبی' },
  { pattern: /پارتیشن\s*(?:اداری|چوبی|شیشه\s*ای)?/i, label: 'پارتیشن' },
  { pattern: /میز\s*(?:کنفرانس|مدیریت|تحریر|ناهارخوری|کار|تلویزیون)?/i, label: 'میز' },
  { pattern: /تی\s*وی\s*وال|میز\s*تلویزیون/i, label: 'تی‌وی وال' },
  { pattern: /کتابخانه|شلف|قفسه/i, label: 'کتابخانه و شلف' },
  { pattern: /روشویی|سرویس/i, label: 'کابین روشویی' },
  { pattern: /دکوراسیون|بازسازی/i, label: 'دکوراسیون داخلی' },
  { pattern: /هایگلاس|ممبران|نئوکلاسیک|ام[\u200c\s]*دی[\u200c\s]*اف|mdf|چوب\s*طبیعی|روکش\s*چوب/i, label: 'سفارش چوبی' },
];

const STOP_NAME_WORDS = new Set([
  'برای',
  'تماس',
  'پروژه',
  'سفارش',
  'شماره',
  'مبلغ',
  'بودجه',
  'حدود',
  'میلیون',
  'میلیارد',
  'تومان',
  'تومن',
  'ریال',
  'فردا',
  'امروز',
  'در',
  'با',
  'به',
  'از',
  'که',
  'میخواد',
  'می‌خواد',
  'میخواهد',
  'می‌خواهد',
  'گرفت',
  'گرفتن',
  'زنگ',
  'داد',
  'هست',
  'هستند',
]);

@Injectable()
export class VoiceCrmService {
  private readonly logger = new Logger(VoiceCrmService.name);

  constructor(private readonly crmService: CrmService) {}

  normalizePersian(raw: string): string {
    return raw
      .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/\u200c+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * استخراج ساختاریافتهٔ اطلاعات فرصت فروش از متن فارسی.
   * بدون نیاز به سرویس بیرونی کار می‌کند و همیشه خروجی امن برمی‌گرداند.
   */
  parsePersianTranscript(rawTranscript: string): VoiceCrmExtracted {
    const text = this.normalizePersian(rawTranscript);
    if (!text) {
      return {
        title: 'فرصت فروش صوتی جدید',
        contactName: 'مشتری صوتی',
        contactPhone: '',
        stage: 'LEAD',
        estimatedValue: 0,
        productType: null,
        notes: null,
        suggestedFollowUpDays: 1,
      };
    }

    const contactPhone = this.extractPhone(text);
    const contactName = this.extractContactName(text);
    const productType = this.extractProductType(text);
    const estimatedValue = this.extractEstimatedValueRials(text);
    const stage = this.extractStage(text);
    const suggestedFollowUpDays = this.extractFollowUpDays(text);

    let title = '';
    if (productType && contactName !== 'مشتری صوتی') {
      title = `${productType} — ${contactName}`;
    } else if (productType) {
      title = `سفارش ${productType}`;
    } else if (contactName !== 'مشتری صوتی') {
      title = `پروژه ${contactName}`;
    } else {
      const cleaned = text.replace(/09\d{9}/g, '').trim();
      title =
        cleaned.length > 60
          ? `${cleaned.slice(0, 57).trim()}...`
          : cleaned || 'فرصت فروش صوتی جدید';
    }

    return {
      title,
      contactName,
      contactPhone,
      stage,
      estimatedValue,
      productType,
      notes: rawTranscript.trim(),
      suggestedFollowUpDays,
    };
  }

  async processIntake(input: {
    transcript?: string;
    file?: Express.Multer.File;
    autoCreate?: boolean;
    operatorName?: string;
    assignedUserId?: string;
  }): Promise<VoiceCrmIntakeResponse> {
    let transcript = input.transcript?.trim() || '';
    let transcriptionMode: 'text' | 'whisper' | 'fallback' = 'text';

    if (!transcript && input.file) {
      if (input.file.mimetype?.startsWith('text/')) {
        transcript = input.file.buffer.toString('utf8').trim();
        transcriptionMode = 'text';
      } else {
        const apiKey = process.env.OPENAI_API_KEY?.trim();
        if (apiKey) {
          transcript = await this.transcribeWithWhisper(input.file, apiKey);
          transcriptionMode = 'whisper';
        } else {
          transcriptionMode = 'fallback';
          const extracted: VoiceCrmExtracted = {
            title: 'فرصت فروش صوتی جدید',
            contactName: 'مشتری صوتی',
            contactPhone: '',
            stage: 'LEAD',
            estimatedValue: 0,
            productType: null,
            notes:
              'فایل صوتی دریافت شد؛ سرویس تبدیل گفتار به متن (OPENAI_API_KEY) پیکربندی نشده است. لطفاً متن را وارد یا ویرایش نمایید.',
            suggestedFollowUpDays: 1,
          };
          return {
            transcript: '',
            extracted,
            transcriptionMode,
          };
        }
      }
    }

    if (!transcript) {
      throw new BadRequestException(
        'لطفاً فایل صوتی یا متن مکالمه را ارسال کنید.',
      );
    }

    const extracted = this.parsePersianTranscript(transcript);

    let createdLead: unknown;
    if (input.autoCreate) {
      const followUpDate =
        extracted.suggestedFollowUpDays !== null
          ? new Date(
              Date.now() + extracted.suggestedFollowUpDays * 24 * 60 * 60 * 1000,
            ).toISOString()
          : undefined;
      createdLead = await this.crmService.createLead(
        {
          title: extracted.title,
          contactName: extracted.contactName,
          contactPhone: extracted.contactPhone || 'نامشخص',
          stage: extracted.stage as any,
          estimatedValue: extracted.estimatedValue,
          probability: this.defaultProbabilityForStage(extracted.stage),
          notes: extracted.notes || undefined,
          source: 'VOICE',
          sourceTranscript: transcript,
          assignedUserId: input.assignedUserId,
          nextFollowUp: followUpDate,
        },
        input.operatorName || 'ثبت صوتی CRM',
      );
    }

    return {
      transcript,
      extracted,
      transcriptionMode,
      ...(createdLead ? { createdLead } : {}),
    };
  }

  private async transcribeWithWhisper(
    file: Express.Multer.File,
    apiKey: string,
  ): Promise<string> {
    const baseUrl = (
      process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1'
    ).replace(/\/+$/, '');
    const form = new FormData();
    const blob = new Blob([Uint8Array.from(file.buffer)], {
      type: file.mimetype || 'audio/webm',
    });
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
        this.logger.warn(`Whisper error ${res.status}: ${msg}`);
        throw new BadRequestException(
          'تبدیل فایل صوتی به متن انجام نشد؛ لطفاً متن را دستی وارد کنید.',
        );
      }
      const data = (await res.json()) as { text?: string };
      return (data.text || '').trim();
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      this.logger.warn('Whisper request failed', error);
      throw new BadRequestException(
        'ارتباط با سرویس تبدیل گفتار برقرار نشد؛ می‌توانید متن مکالمه را مستقیم بنویسید.',
      );
    }
  }

  private extractPhone(text: string): string {
    const mobileMatch = text.match(
      /(?:\+?98|0098|98|0)?[-\s]*(9\d{2})[-\s]*(\d{3})[-\s]*(\d{4})/,
    );
    if (mobileMatch) {
      return `0${mobileMatch[1]}${mobileMatch[2]}${mobileMatch[3]}`;
    }
    const landlineMatch = text.match(/\b(0\d{2,3})[-\s]*(\d{7,8})\b/);
    if (landlineMatch) {
      return `${landlineMatch[1]}${landlineMatch[2]}`;
    }
    return '';
  }

  private extractContactName(text: string): string {
    const patterns = [
      /(?:آقای|خانم|مهندس|دکتر|جناب|سرکار)\s+(?:مهندس\s+|دکتر\s+)?([\u0600-\u06FF]{2,}(?:\s+[\u0600-\u06FF]{2,})?)/,
      /(?:نام\s*(?:مشتری|کارفرما)?|مشتری|کارفرما|از\s+طرف)\s*[:\-]?\s*([\u0600-\u06FF]{2,}(?:\s+[\u0600-\u06FF]{2,})?)/,
    ];

    for (const pattern of patterns) {
      const m = text.match(pattern);
      if (!m) continue;
      const prefixMatch = m[0].match(/^(آقای|خانم|مهندس|دکتر|جناب|سرکار)/);
      const tokens = m[1]
        .trim()
        .split(/\s+/)
        .filter((tok) => tok && !STOP_NAME_WORDS.has(tok));
      if (tokens.length > 0) {
        const cleanName = tokens.slice(0, 2).join(' ');
        if (prefixMatch && prefixMatch[1]) {
          return `${prefixMatch[1]} ${cleanName}`;
        }
        return cleanName;
      }
    }
    return 'مشتری صوتی';
  }

  private extractProductType(text: string): string | null {
    for (const entry of PRODUCT_KEYWORDS) {
      const m = text.match(entry.pattern);
      if (m) {
        return m[0].trim();
      }
    }
    return null;
  }

  private extractEstimatedValueRials(text: string): number {
    // ۱. ترکیب «X میلیارد و Y میلیون»
    const comboMatch = text.match(
      /(\d+(?:[./]\d+)?)\s*(?:میلیارد|ملیارد)\s*(?:و\s*(\d+(?:[./]\d+)?)\s*(?:میلیون|ملیون))?\s*(تومان|تومن|ریال)?/,
    );
    if (comboMatch) {
      const billions = parseFloat(comboMatch[1].replace('/', '.')) || 0;
      const millions = comboMatch[2]
        ? parseFloat(comboMatch[2].replace('/', '.')) || 0
        : 0;
      const isRial = comboMatch[3] === 'ریال';
      const totalInUnit = billions * 1_000_000_000 + millions * 1_000_000;
      return Math.round(isRial ? totalInUnit : totalInUnit * 10);
    }

    // ۲. عدد + میلیون
    const millionMatch = text.match(
      /(\d[\d,]*(?:[./]\d+)?)\s*(?:میلیون|ملیون|م\.?\s*ت|م\.?\s*تومان)\s*(تومان|تومن|ریال)?/,
    );
    if (millionMatch) {
      const val =
        parseFloat(millionMatch[1].replace(/,/g, '').replace('/', '.')) || 0;
      const isRial = millionMatch[2] === 'ریال';
      return Math.round(val * (isRial ? 1_000_000 : 10_000_000));
    }

    // ۳. عدد حروفی فارسی + میلیون/میلیارد (مثل «صد میلیون تومان»)
    const wordMoneyMatch = text.match(
      new RegExp(
        `(${Object.keys(PERSIAN_NUMBER_WORDS).join('|')})\\s*(میلیارد|ملیارد|میلیون|ملیون)\\s*(تومان|تومن|ریال)?`,
      ),
    );
    if (wordMoneyMatch) {
      const num = PERSIAN_NUMBER_WORDS[wordMoneyMatch[1]] ?? 0;
      const scale = wordMoneyMatch[2].includes('میلیارد') || wordMoneyMatch[2].includes('ملیارد')
        ? 1_000_000_000
        : 1_000_000;
      const isRial = wordMoneyMatch[3] === 'ریال';
      return Math.round(num * scale * (isRial ? 1 : 10));
    }

    // ۴. عدد + هزار
    const thousandMatch = text.match(
      /(\d[\d,]*)\s*هزار\s*(تومان|تومن|ریال)?/,
    );
    if (thousandMatch) {
      const val = parseFloat(thousandMatch[1].replace(/,/g, '')) || 0;
      const isRial = thousandMatch[2] === 'ریال';
      return Math.round(val * (isRial ? 1_000 : 10_000));
    }

    // ۵. عدد صریح همراه واحد ریال یا تومان
    const directMatch = text.match(/(\d[\d,]{4,})\s*(تومان|تومن|ریال)/);
    if (directMatch) {
      const val = parseFloat(directMatch[1].replace(/,/g, '')) || 0;
      const isRial = directMatch[2] === 'ریال';
      return Math.round(isRial ? val : val * 10);
    }

    return 0;
  }

  private extractStage(text: string): string {
    if (/عقد\s*قرارداد|قرارداد\s*بسته|بیعانه|قطعی\s*شد|واریز\s*کرد/.test(text)) {
      return 'WON';
    }
    if (/انصراف|لغو\s*شد|کنسل\s*شد|نمی\s*خواد/.test(text)) {
      return 'LOST';
    }
    if (/مذاکره|تخفیف|شرایط\s*پرداخت|چک\s*صیادی/.test(text)) {
      return 'NEGOTIATION';
    }
    if (/پیش[\s\u200c]*فاکتور|استعلام\s*قیمت|اعلام\s*قیمت|برآورد\s*قیمت/.test(text)) {
      return 'QUOTATION';
    }
    if (/طراحی|سه[\s\u200c]*بعدی|3d|رندر|نقشه\s*کشی/i.test(text)) {
      return 'DESIGN_3D';
    }
    if (/اندازه[\s\u200c]*گیری|بازدید|برداشت\s*پلان|متراژ/.test(text)) {
      return 'MEASUREMENT';
    }
    return 'LEAD';
  }

  private extractFollowUpDays(text: string): number | null {
    if (/امروز/.test(text)) return 0;
    if (/پس[\s\u200c]*فردا/.test(text)) return 2;
    if (/فردا/.test(text)) return 1;
    if (/هفته\s*(?:آینده|بعد)|یک\s*هفته/.test(text)) return 7;
    if (/ماه\s*(?:آینده|بعد)|یک\s*ماه/.test(text)) return 30;

    const daysNumMatch = text.match(/(\d+)\s*روز\s*(?:دیگه|دیگر|آینده|بعد)?/);
    if (daysNumMatch) {
      const days = parseInt(daysNumMatch[1], 10);
      return Number.isFinite(days) ? Math.min(90, Math.max(0, days)) : 2;
    }

    const daysWordMatch = text.match(
      /(یک|دو|سه|چهار|پنج|شش|هفت|ده|پانزده)\s*روز\s*(?:دیگه|دیگر|آینده|بعد)?/,
    );
    if (daysWordMatch) {
      return PERSIAN_NUMBER_WORDS[daysWordMatch[1]] ?? 2;
    }

    return 2;
  }

  private defaultProbabilityForStage(stage: string): number {
    switch (stage) {
      case 'MEASUREMENT':
        return 40;
      case 'DESIGN_3D':
        return 60;
      case 'QUOTATION':
        return 75;
      case 'NEGOTIATION':
        return 90;
      case 'WON':
        return 100;
      case 'LOST':
        return 0;
      default:
        return 25;
    }
  }
}
