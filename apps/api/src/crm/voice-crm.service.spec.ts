import { BadRequestException } from '@nestjs/common';
import { VoiceCrmService } from './voice-crm.service';
import { CrmService } from './crm.service';

describe('VoiceCrmService', () => {
  let crmService: { createLead: jest.Mock };
  let voiceService: VoiceCrmService;
  const originalOpenAiKey = process.env.OPENAI_API_KEY;

  beforeEach(() => {
    crmService = {
      createLead: jest.fn().mockResolvedValue({ id: 'lead-100' }),
    };
    voiceService = new VoiceCrmService(crmService as unknown as CrmService);
    delete process.env.OPENAI_API_KEY;
  });

  afterEach(() => {
    if (originalOpenAiKey !== undefined) {
      process.env.OPENAI_API_KEY = originalOpenAiKey;
    } else {
      delete process.env.OPENAI_API_KEY;
    }
    jest.restoreAllMocks();
  });

  it('اطلاعات تماس، محصول، مرحله، ارزش ریالی و زمان پیگیری را از متن فارسی استخراج می‌کند', () => {
    const transcript =
      'سلام آقای مهندس رضایی تماس گرفتن شماره ۰۹۱۲۳۴۵۶۷۸۹ برای کابینت مدرن هایگلاس حدود ۴۵۰ میلیون تومان بودجه دارند فردا برای اندازه‌گیری پیگیری کنیم';

    const extracted = voiceService.parsePersianTranscript(transcript);

    expect(extracted.contactName).toContain('رضایی');
    expect(extracted.contactPhone).toBe('09123456789');
    expect(extracted.productType).toContain('کابینت');
    expect(extracted.estimatedValue).toBe(4_500_000_000);
    expect(extracted.stage).toBe('MEASUREMENT');
    expect(extracted.suggestedFollowUpDays).toBe(1);
    expect(extracted.title).toContain('کابینت');
  });

  it('مبالغ میلیاردی، اعداد حروفی و پیش‌فاکتور را درست پارس می‌کند', () => {
    const transcript =
      'خانم کریمی 0912 888 7766 برای کمد دیواری و پارتیشن پیش‌فاکتور می‌خوان مبلغ حدود ۱.۵ میلیارد تومان ۳ روز دیگه تماس بگیریم';

    const extracted = voiceService.parsePersianTranscript(transcript);

    expect(extracted.contactName).toContain('کریمی');
    expect(extracted.contactPhone).toBe('09128887766');
    expect(extracted.stage).toBe('QUOTATION');
    expect(extracted.estimatedValue).toBe(15_000_000_000);
    expect(extracted.suggestedFollowUpDays).toBe(3);
  });

  it('اعداد حروفی فارسی مانند «صد میلیون تومان» را به ریال تبدیل می‌کند', () => {
    const extracted = voiceService.parsePersianTranscript(
      'آقای احمدی برای درب چوبی حدود صد میلیون تومان بودجه دارند هفته آینده پیگیری شود',
    );

    expect(extracted.estimatedValue).toBe(1_000_000_000);
    expect(extracted.suggestedFollowUpDays).toBe(7);
  });

  it('در صورت نبود کلید OpenAI و ارسال فایل صوتی، پاسخ fallback بدون خطای سرور برمی‌گرداند', async () => {
    const mockFile = {
      buffer: Buffer.from('audio-bytes'),
      mimetype: 'audio/webm',
      originalname: 'note.webm',
    } as Express.Multer.File;

    const result = await voiceService.processIntake({ file: mockFile });

    expect(result.transcriptionMode).toBe('fallback');
    expect(result.extracted.stage).toBe('LEAD');
    expect(result.extracted.notes).toContain('OPENAI_API_KEY');
  });

  it('در صورت نبود متن و فایل، خطای ۴۰۰ می‌دهد', async () => {
    await expect(voiceService.processIntake({})).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('با autoCreate=true، لید را همراه با sourceTranscript ایجاد می‌کند', async () => {
    const transcript =
      'آقای حسینی شماره ۰۹۱۳۱۱۱۲۲۳۳ سفارش کابینت نئوکلاسیک ۳۰۰ میلیون تومان فردا پیگیری';
    const result = await voiceService.processIntake({
      transcript,
      autoCreate: true,
      operatorName: 'منشی فروش',
    });

    expect(result.transcriptionMode).toBe('text');
    expect(crmService.createLead).toHaveBeenCalledWith(
      expect.objectContaining({
        contactPhone: '09131112233',
        estimatedValue: 3_000_000_000,
        source: 'VOICE',
        sourceTranscript: transcript,
      }),
      'منشی فروش',
    );
    expect(result.createdLead).toEqual({ id: 'lead-100' });
  });

  it('وقتی کلید OpenAI موجود باشد فایل صوتی را به Whisper می‌فرستد و متن را پارس می‌کند', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({
        ok: true,
        json: async () => ({
          text: 'آقای شریفی ۰۹۱۲۲۲۲۳۳۴۴ برای میز کنفرانس ۲۰۰ میلیون تومان',
        }),
      } as Response);

    const mockFile = {
      buffer: Buffer.from('webm-audio'),
      mimetype: 'audio/webm',
      originalname: 'voice.webm',
    } as Express.Multer.File;

    const result = await voiceService.processIntake({ file: mockFile });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result.transcriptionMode).toBe('whisper');
    expect(result.extracted.contactPhone).toBe('09122223344');
    expect(result.extracted.estimatedValue).toBe(2_000_000_000);
  });

  it('موارد مرزی: متن بدون عدد، «۲۰۰ میلیون تومان»، «نیم میلیارد ریال»، بدون تلفن و متن خالی', async () => {
    const noNums = voiceService.parsePersianTranscript('مشتری برای کمد دیواری تماس گرفت');
    expect(noNums.estimatedValue).toBe(0);
    expect(noNums.contactPhone).toBe('');
    expect(noNums.productType).toContain('کمد دیواری');

    const twoHundredM = voiceService.parsePersianTranscript('بودجه ۲۰۰ میلیون تومان برای کابینت');
    expect(twoHundredM.estimatedValue).toBe(2_000_000_000);

    const halfBillionRial = voiceService.parsePersianTranscript('ارزش پروژه نیم میلیارد ریال برآورد شد');
    expect(halfBillionRial.estimatedValue).toBe(500_000_000);

    const emptyParsed = voiceService.parsePersianTranscript('   ');
    expect(emptyParsed.title).toBe('فرصت فروش صوتی جدید');
    expect(emptyParsed.estimatedValue).toBe(0);

    await expect(voiceService.processIntake({ transcript: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );

    await voiceService.processIntake({
      transcript: 'آقای نادری برای میز مدیریت پیام داد',
      autoCreate: true,
    });
    expect(crmService.createLead).toHaveBeenCalledWith(
      expect.objectContaining({
        contactPhone: 'نامشخص',
        estimatedValue: 0,
      }),
      expect.any(String),
    );
  });
});
