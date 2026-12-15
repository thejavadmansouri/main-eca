import {
  extractAddress,
  extractAppointmentTypeCode,
  extractContactName,
  extractDurationMinutes,
  extractPhone,
  extractReminderHoursBefore,
  extractTopic,
  getZonedParts,
  normalizePersian,
  parsePersianDateTime,
} from './persian-voice.util';

describe('persian-voice.util', () => {
  // شنبه 2026-12-12 ساعت 10:00 به وقت تهران (06:30 UTC)
  const refSaturday = new Date('2026-12-12T06:30:00.000Z');

  it('عبارت نمونهٔ کاربر را با تاریخ، ساعت، مشتری، نوع قرار و یادآوری دقیق استخراج می‌کند', () => {
    const prompt =
      'سه‌شنبه هفته بعد ساعت چهار عصر با آقای احمدی برای اندازه‌گیری کابینت قرار بذار، دو ساعت قبل هم یادآوری کن';

    const dt = parsePersianDateTime(prompt, refSaturday, 'Asia/Tehran');
    expect(dt.dateMatched).toBe(true);
    expect(dt.timeMatched).toBe(true);
    // شنبه 12 دسامبر -> هفته بعد: شنبه 19 دسامبر، سه‌شنبه 22 دسامبر 2026
    expect(dt.dateIso).toBe('2026-12-22');
    expect(dt.hour).toBe(16);
    expect(dt.minute).toBe(0);
    expect(dt.startIso).toBeTruthy();

    const tehranParts = getZonedParts(new Date(dt.startIso!), 'Asia/Tehran');
    expect(tehranParts).toEqual({
      year: 2026,
      month: 12,
      day: 22,
      hour: 16,
      minute: 0,
    });

    expect(extractContactName(prompt)).toBe('آقای احمدی');
    expect(extractAppointmentTypeCode(prompt)).toBe('MEASUREMENT_VISIT');
    expect(extractTopic(prompt)).toBe('کابینت');
    expect(extractReminderHoursBefore(prompt)).toBe(2);
    expect(extractDurationMinutes(prompt)).toBeNull();
  });

  it('تاریخ‌های نسبی امروز، فردا و پس‌فردا را به‌درستی محاسبه می‌کند', () => {
    expect(parsePersianDateTime('امروز ساعت ۱۰ صبح', refSaturday).dateIso).toBe('2026-12-12');
    expect(parsePersianDateTime('فردا ساعت ۱۰ صبح', refSaturday).dateIso).toBe('2026-12-13');
    expect(parsePersianDateTime('پس‌فردا ساعت ۴ و نیم عصر', refSaturday)).toMatchObject({
      dateIso: '2026-12-14',
      hour: 16,
      minute: 30,
    });
  });

  it('تاریخ‌های صریح جلالی (عددی و نام ماه) را به میلادی صحیح تبدیل می‌کند', () => {
    const numeric = parsePersianDateTime('۱۴۰۵/۱۰/۱۵ ساعت 16:30', refSaturday);
    expect(numeric.dateIso).toBe('2027-01-05');
    expect(numeric.hour).toBe(16);
    expect(numeric.minute).toBe(30);

    const named = parsePersianDateTime('۱۵ دی ۱۴۰۵ ساعت ۸ شب', refSaturday);
    expect(named.dateIso).toBe('2027-01-05');
    expect(named.hour).toBe(20);
    expect(named.minute).toBe(0);
  });

  it('شماره موبایل، آدرس و مدت‌زمان را بدون تداخل با زمان یادآوری استخراج می‌کند', () => {
    const text =
      'نصب کمد دیواری برای خانم کریمی ۰۹۱۲۳۴۵۶۷۸۹ به مدت یک ساعت و نیم آدرس خیابان ولیعصر پلاک ۱۲ ساعت ۱۱ صبح';
    expect(extractPhone(text)).toBe('09123456789');
    expect(extractContactName(text)).toBe('خانم کریمی');
    expect(extractAppointmentTypeCode(text)).toBe('INSTALLATION');
    expect(extractDurationMinutes(text)).toBe(90);
    expect(extractAddress(text)).toBe('خیابان ولیعصر پلاک 12');
  });

  it('ورودی خالی یا مبهم را بدون خطا و با خروجی امن برمی‌گرداند', () => {
    expect(normalizePersian('  سلام   ۱۲۳ ')).toBe('سلام 123');
    expect(parsePersianDateTime('', refSaturday)).toEqual({
      dateIso: null,
      startIso: null,
      hour: null,
      minute: null,
      dateMatched: false,
      timeMatched: false,
    });
    expect(parsePersianDateTime('فقط یک یادداشت متنی بدون زمان', refSaturday).dateMatched).toBe(
      false,
    );
    expect(extractContactName('قرار بدون نام')).toBeNull();
    expect(extractReminderHoursBefore('قرار بدون یادآوری')).toBeNull();
  });
});
