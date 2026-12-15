import { newDate as newJalaliDate } from 'date-fns-jalali';

export interface ParsedPersianDateTime {
  dateIso: string | null;
  startIso: string | null;
  hour: number | null;
  minute: number | null;
  dateMatched: boolean;
  timeMatched: boolean;
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export const PERSIAN_NUMBER_WORDS: Record<string, number> = {
  صفر: 0,
  یک: 1,
  یه: 1,
  یکم: 1,
  اول: 1,
  دو: 2,
  دوم: 2,
  سه: 3,
  سوم: 3,
  چهار: 4,
  چهارم: 4,
  پنج: 5,
  پنجم: 5,
  شش: 6,
  ششم: 6,
  شیش: 6,
  هفت: 7,
  هفتم: 7,
  هشت: 8,
  هشتم: 8,
  نه: 9,
  نهم: 9,
  ده: 10,
  دهم: 10,
  یازده: 11,
  یازدهم: 11,
  دوازده: 12,
  دوازدهم: 12,
  سیزده: 13,
  سیزدهم: 13,
  چهارده: 14,
  چهاردهم: 14,
  پانزده: 15,
  پانزدهم: 15,
  شانزده: 16,
  شانزدهم: 16,
  هفده: 17,
  هفدهم: 17,
  هجده: 18,
  هجدهم: 18,
  نوزده: 19,
  نوزدهم: 19,
  بیست: 20,
  بیستم: 20,
  سی: 30,
  چهل: 40,
  پنجاه: 50,
  شصت: 60,
  هفتاد: 70,
  هشتاد: 80,
  نود: 90,
  نیم: 0.5,
  ربع: 0.25,
};

const JALALI_MONTHS: Record<string, number> = {
  فروردین: 1,
  اردیبهشت: 2,
  خرداد: 3,
  تیر: 4,
  مرداد: 5,
  امرداد: 5,
  شهریور: 6,
  مهر: 7,
  آبان: 8,
  آذر: 9,
  دی: 10,
  بهمن: 11,
  اسفند: 12,
};

// Iranian week starts on Saturday (شنبه = 0 ... جمعه = 6)
// توجه: \b در JS فقط برای حروف ASCII کار می‌کند؛ برای فارسی باید مرز یونیکدی استفاده شود.
const PB = '(?<![\\p{L}\\p{N}])';
const PE = '(?![\\p{L}\\p{N}])';

const IRAN_WEEKDAYS: Array<{ pattern: RegExp; index: number }> = [
  { pattern: new RegExp(`${PB}پنج\\s*شنبه${PE}`, 'u'), index: 5 },
  { pattern: new RegExp(`${PB}چهار\\s*شنبه${PE}`, 'u'), index: 4 },
  { pattern: new RegExp(`${PB}سه\\s*شنبه${PE}`, 'u'), index: 3 },
  { pattern: new RegExp(`${PB}دو\\s*شنبه${PE}`, 'u'), index: 2 },
  { pattern: new RegExp(`${PB}یک\\s*شنبه${PE}`, 'u'), index: 1 },
  { pattern: new RegExp(`${PB}جمعه${PE}`, 'u'), index: 6 },
  { pattern: new RegExp(`${PB}شنبه${PE}`, 'u'), index: 0 },
];

const CONTACT_STOP_WORDS = new Set([
  'برای',
  'جهت',
  'بابت',
  'در',
  'ساعت',
  'روز',
  'فردا',
  'امروز',
  'پس',
  'هفته',
  'تلفن',
  'شماره',
  'موبایل',
  'قرار',
  'بازدید',
  'جلسه',
  'نصب',
  'اندازه',
  'اندازه‌گیری',
  'متراژ',
  'تایید',
  'تأیید',
  'طرح',
  'سرویس',
  'تعمیر',
  'یادآوری',
  'تا',
  'از',
  'به',
  'روی',
  'توی',
  'آدرس',
  'نشانی',
  'خیابان',
  'بلوار',
  'میدان',
  'که',
  'هم',
  'با',
]);

const TOPIC_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /کابینت\s*(?:مدرن|هایگلاس|ممبران|نئوکلاسیک|چوبی|فلزی|ام\s*دی\s*اف|mdf)?/i, label: 'کابینت' },
  { pattern: /کمد\s*(?:دیواری|ریلی|لباس)?/i, label: 'کمد دیواری' },
  { pattern: /درب\s*(?:اتاقی|ضد\s*سرقت|چوبی|قاب\s*دار|روکش|ورودی)?/i, label: 'درب' },
  { pattern: /پارتیشن\s*(?:اداری|چوبی|شیشه\s*ای)?/i, label: 'پارتیشن' },
  { pattern: /میز\s*(?:کنفرانس|مدیریت|تحریر|ناهارخوری|کار|تلویزیون)?/i, label: 'میز' },
  { pattern: /تی\s*وی\s*وال|میز\s*تلویزیون/i, label: 'تی‌وی وال' },
  { pattern: /کتابخانه|شلف|قفسه/i, label: 'کتابخانه و شلف' },
  { pattern: /روشویی/i, label: 'روشویی' },
  { pattern: /دکوراسیون|بازسازی/i, label: 'دکوراسیون داخلی' },
];

export function normalizePersian(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripContactHonorifics(name: string): string {
  return normalizePersian(name)
    .replace(/^(?:آقای|اقای|آقا|اقا|خانم|مهندس|دکتر|استاد|جناب|سرکار)\s+/, '')
    .trim();
}

export function parsePersianNumber(raw: string): number | null {
  const clean = normalizePersian(raw)
    .replace(/\s+و\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return null;
  if (/^\d+(?:\.\d+)?$/.test(clean)) return Number(clean);

  const tokens = clean.split(' ');
  let total = 0;
  let matchedAny = false;
  for (const tok of tokens) {
    if (/^\d+(?:\.\d+)?$/.test(tok)) {
      total += Number(tok);
      matchedAny = true;
      continue;
    }
    const wordVal = PERSIAN_NUMBER_WORDS[tok];
    if (wordVal !== undefined) {
      total += wordVal;
      matchedAny = true;
    } else if (tokens.length === 1) {
      return null;
    }
  }
  return matchedAny ? total : null;
}

export function extractPhone(raw: string): string {
  const text = normalizePersian(raw);
  const mobile = text.match(/(?:\+?98|0)?\s*(9\d{2})[\s-]?(\d{3})[\s-]?(\d{4})\b/);
  if (mobile) {
    return `0${mobile[1]}${mobile[2]}${mobile[3]}`;
  }
  const landline = text.match(/\b(0\d{2,3})[\s-]?(\d{7,8})\b/);
  if (landline) {
    return `${landline[1]}${landline[2]}`;
  }
  return '';
}

export function extractContactName(raw: string): string | null {
  const text = normalizePersian(raw);
  if (!text) return null;

  const honorificRe = /(?:^|\s)(?:با\s+)?(آقای|اقای|آقا|اقا|خانم|مهندس|دکتر|استاد)\s+([^\s،,.؛:!؟()]+)(?:\s+([^\s،,.؛:!؟()]+))?/;
  const m = honorificRe.exec(text);
  if (m) {
    const title = m[1] === 'اقای' ? 'آقای' : m[1] === 'اقا' ? 'آقا' : m[1];
    const first = m[2];
    if (!first || CONTACT_STOP_WORDS.has(first) || /^\d+$/.test(first)) {
      return null;
    }
    const second = m[3];
    if (second && !CONTACT_STOP_WORDS.has(second) && !/^\d+$/.test(second)) {
      return `${title} ${first} ${second}`;
    }
    return `${title} ${first}`;
  }

  const withRe = new RegExp(`${PB}با\\s+([^\\s،,.؛:!؟()]+)(?:\\s+([^\\s،,.؛:!؟()]+))?`, 'u');
  const mWith = withRe.exec(text);
  if (mWith) {
    const first = mWith[1];
    if (first && !CONTACT_STOP_WORDS.has(first) && !/^\d+$/.test(first) && !extractPhone(first)) {
      const second = mWith[2];
      if (second && !CONTACT_STOP_WORDS.has(second) && !/^\d+$/.test(second)) {
        return `${first} ${second}`;
      }
      return first;
    }
  }
  return null;
}

export function extractAddress(raw: string): string | null {
  const text = normalizePersian(raw);
  const m = new RegExp(
    `(?:آدرس|نشانی)\\s*[:：]?\\s*([^،,.؛!؟]+?)(?=\\s+(?:ساعت|شماره|تلفن|موبایل|یادآوری|یادآور|قرار|برای\\s+ساعت)${PE}|$)`,
    'iu',
  ).exec(text);
  if (m?.[1]?.trim()) {
    return m[1].trim();
  }
  const street = new RegExp(
    `${PB}((?:خیابان|بلوار|میدان|کوچه|محله|منطقه)\\s+[^،,.؛!؟]{3,60}?)(?=\\s+(?:ساعت|شماره|تلفن|موبایل|یادآوری|یادآور)${PE}|$)`,
    'iu',
  ).exec(text);
  return street?.[1]?.trim() || null;
}

export function extractReminderHoursBefore(raw: string): number | null {
  const text = normalizePersian(raw);
  if (!text) return null;

  // الگوی ۱: «دو ساعت قبل هم یادآوری کن» / «30 دقیقه قبل یادآوری» / «یک روز قبل یادآور»
  const beforeRe =
    /((?:\d+(?:\.\d+)?|[آ-ی]+(?:\s+و\s+(?:نیم|ربع))?))\s+(ساعت|روز|دقیقه)\s+(?:قبل|پیش|زودتر)[^،,.؛\n]{0,25}یادآور/i;
  const m1 = beforeRe.exec(text);

  // الگوی ۲: «یادآوری دو ساعت قبل»
  const afterRe =
    /یادآور[ی]?\s+(?:برای\s+)?((?:\d+(?:\.\d+)?|[آ-ی]+(?:\s+و\s+(?:نیم|ربع))?))\s+(ساعت|روز|دقیقه)\s+(?:قبل|پیش|زودتر)/i;
  const m = m1 ?? afterRe.exec(text);
  if (!m) return null;

  const num = parsePersianNumber(m[1]);
  if (num === null || num < 0) return null;
  const unit = m[2];
  if (unit === 'روز') return Math.max(1, Math.round(num * 24));
  if (unit === 'دقیقه') return Math.max(1, Math.ceil(num / 60));
  return Math.max(1, Math.round(num));
}

export function extractDurationMinutes(raw: string): number | null {
  const text = normalizePersian(raw);
  if (!text) return null;

  // حذف عبارت‌های «X ساعت/دقیقه قبل» تا با زمان یادآوری اشتباه نشود
  const cleaned = text.replace(
    /(?:\d+(?:\.\d+)?|[آ-ی]+(?:\s+و\s+(?:نیم|ربع))?)\s+(?:ساعت|روز|دقیقه)\s+(?:قبل|پیش|زودتر)/g,
    ' ',
  );

  if (new RegExp(`${PB}(?:به\\s*مدت|مدت|طول)?\\s*نیم\\s+ساعت${PE}`, 'u').test(cleaned)) {
    return 30;
  }
  const hourHalf = new RegExp(
    `(?:به\\s*مدت|مدت|برای)?\\s*(\\d+|[آ-ی]+)\\s+ساعت\\s+و\\s+نیم${PE}`,
    'u',
  ).exec(cleaned);
  if (hourHalf) {
    const h = parsePersianNumber(hourHalf[1]);
    if (h && h > 0) return Math.round(h * 60 + 30);
  }

  const hoursOnly = new RegExp(
    `(?:به\\s*مدت|مدت)?\\s*(\\d+|[آ-ی]+)\\s+ساعت(?!\\s+(?:قبل|پیش|زودتر|عصر|صبح|ظهر|شب|بعد))`,
    'u',
  ).exec(cleaned);
  if (hoursOnly) {
    const h = parsePersianNumber(hoursOnly[1]);
    if (h && h > 0 && h <= 12) return Math.round(h * 60);
  }

  const mins = new RegExp(
    `(\\d+|[آ-ی]+)\\s+دقیقه${PE}(?!\\s+(?:قبل|پیش|زودتر))`,
    'u',
  ).exec(cleaned);
  if (mins) {
    const m = parsePersianNumber(mins[1]);
    if (m && m >= 5 && m <= 720) return Math.round(m);
  }
  return null;
}

export function extractAppointmentTypeCode(raw: string): string | null {
  const text = normalizePersian(raw);
  if (!text) return null;
  if (/اندازه\s*گیری|متراژ|بازدید/.test(text)) return 'MEASUREMENT_VISIT';
  if (/ت[اأ]یید\s*طرح|طراحی|تری\s*دی|\b3d\b|نقشه/.test(text)) return 'DESIGN_CONFIRMATION';
  if (/شوروم|نمایشگاه|جلسه\s*حضوری/.test(text)) return 'SHOWROOM_MEETING';
  if (/نصب|مونتاژ|اجرا/.test(text)) return 'INSTALLATION';
  if (/سرویس|تعمیر|خدمات|رفع\s*ایراد|ریگلاژ/.test(text)) return 'SERVICE';
  return null;
}

export function extractTopic(raw: string): string | null {
  const text = normalizePersian(raw);
  for (const item of TOPIC_PATTERNS) {
    const match = text.match(item.pattern);
    if (match?.[0]) {
      return match[0].trim();
    }
  }
  return null;
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export function getZonedParts(date: Date, timezone = 'Asia/Tehran'): ZonedParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
  };
}

export function zonedDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone = 'Asia/Tehran',
): Date {
  const targetUtcApprox = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = targetUtcApprox;
  for (let i = 0; i < 2; i += 1) {
    const p = getZonedParts(new Date(guess), timezone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
    const diff = targetUtcApprox - asUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

function addGregorianDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number,
): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays, 12, 0, 0));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function iranianWeekdayIndex(year: number, month: number, day: number): number {
  const jsDay = new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();
  // JS: Sun=0..Sat=6 → Iranian: Sat=0, Sun=1..Fri=6
  return (jsDay + 1) % 7;
}

function extractSpokenTime(text: string): { hour: number; minute: number } | null {
  // ساعت 16:30 یا 16:30
  const numericColon = /(?:ساعت\s*)?\b([01]?\d|2[0-3]):([0-5]\d)\b(?:\s*(صبح|ظهر|عصر|بعد\s*از\s*ظهر|شب))?/.exec(
    text,
  );
  if (numericColon) {
    let hour = Number(numericColon[1]);
    const minute = Number(numericColon[2]);
    const period = numericColon[3];
    if (period && /عصر|بعد\s*از\s*ظهر|شب/.test(period) && hour >= 1 && hour <= 11) {
      hour += 12;
    } else if (period === 'شب' && hour === 12) {
      hour = 0;
    }
    return { hour, minute };
  }

  // ساعت چهار و نیم عصر / ساعت ۱۰ صبح / ساعت 4 بعد از ظهر / ساعت ۸ شب
  const spokenRe =
    /ساعت\s+(\d{1,2}|[آ-ی]+)(?:\s+و\s+(نیم|ربع|\d{1,2}|[آ-ی]+)(?:\s+دقیقه)?)?(?:\s+(صبح|ظهر|عصر|بعد\s*از\s*ظهر|شب))?/;
  const m = spokenRe.exec(text);
  if (!m) return null;

  const parsedHour = parsePersianNumber(m[1]);
  if (parsedHour === null || parsedHour < 0 || parsedHour > 23) return null;
  let hour = Math.trunc(parsedHour);

  let minute = 0;
  if (m[2]) {
    if (m[2] === 'نیم') minute = 30;
    else if (m[2] === 'ربع') minute = 15;
    else {
      const parsedMin = parsePersianNumber(m[2]);
      if (parsedMin !== null && parsedMin >= 0 && parsedMin <= 59) {
        minute = Math.trunc(parsedMin);
      }
    }
  }

  const period = m[3] || '';
  if (/عصر|بعد\s*از\s*ظهر|شب/.test(period)) {
    if (hour >= 1 && hour <= 11) hour += 12;
    else if (/شب/.test(period) && hour === 12) hour = 0;
  } else if (/ظهر/.test(period) && hour >= 1 && hour <= 4) {
    hour += 12;
  }

  return { hour, minute };
}

function jalaliYmdToGregorian(jy: number, jm: number, jd: number): {
  year: number;
  month: number;
  day: number;
} | null {
  if (jm < 1 || jm > 12 || jd < 1 || jd > 31) return null;
  const localNoon = newJalaliDate(jy, jm - 1, jd, 12, 0, 0);
  if (Number.isNaN(localNoon.getTime())) return null;
  return {
    year: localNoon.getFullYear(),
    month: localNoon.getMonth() + 1,
    day: localNoon.getDate(),
  };
}

export function parsePersianDateTime(
  raw: string,
  referenceNow: Date = new Date(),
  timezone = 'Asia/Tehran',
): ParsedPersianDateTime {
  const text = normalizePersian(raw);
  if (!text) {
    return {
      dateIso: null,
      startIso: null,
      hour: null,
      minute: null,
      dateMatched: false,
      timeMatched: false,
    };
  }

  const ref = getZonedParts(referenceNow, timezone);
  const currentJalaliParts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
    timeZone: timezone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(referenceNow);
  const currentJy = Number(
    currentJalaliParts.find((p) => p.type === 'year')?.value ?? 1405,
  );
  const currentJm = Number(
    currentJalaliParts.find((p) => p.type === 'month')?.value ?? 1,
  );

  let targetDate: { year: number; month: number; day: number } | null = null;
  let dateMatched = false;

  // ۱. تاریخ عددی جلالی: 1405/10/15 یا 1405-10-15
  const numericJalali = /\b(1[34]\d{2})[/-](\d{1,2})[/-](\d{1,2})\b/.exec(text);
  if (numericJalali) {
    targetDate = jalaliYmdToGregorian(
      Number(numericJalali[1]),
      Number(numericJalali[2]),
      Number(numericJalali[3]),
    );
    dateMatched = Boolean(targetDate);
  }

  // ۲. تاریخ با نام ماه جلالی: «15 دی 1405» یا «پانزدهم دی»
  if (!targetDate) {
    const monthNames = Object.keys(JALALI_MONTHS).join('|');
    const namedJalali = new RegExp(
      `(?:^|\\s)(\\d{1,2}|[آ-ی]+)\\s+(${monthNames})(?:\\s+(1[34]\\d{2}))?(?=\\s|$|[،,.؛])`,
    ).exec(text);
    if (namedJalali) {
      const dayNum = parsePersianNumber(namedJalali[1]);
      const monthNum = JALALI_MONTHS[namedJalali[2]];
      if (dayNum && monthNum && dayNum >= 1 && dayNum <= 31) {
        let jy = namedJalali[3] ? Number(namedJalali[3]) : currentJy;
        if (!namedJalali[3] && monthNum < currentJm) {
          jy += 1;
        }
        targetDate = jalaliYmdToGregorian(jy, monthNum, Math.trunc(dayNum));
        dateMatched = Boolean(targetDate);
      }
    }
  }

  // ۳. پس‌فردا / فردا / امروز
  if (!targetDate) {
    if (new RegExp(`${PB}پس\\s*فردا${PE}`, 'u').test(text)) {
      targetDate = addGregorianDays(ref.year, ref.month, ref.day, 2);
      dateMatched = true;
    } else if (new RegExp(`${PB}فردا${PE}`, 'u').test(text)) {
      targetDate = addGregorianDays(ref.year, ref.month, ref.day, 1);
      dateMatched = true;
    } else if (new RegExp(`${PB}امروز${PE}`, 'u').test(text)) {
      targetDate = { year: ref.year, month: ref.month, day: ref.day };
      dateMatched = true;
    }
  }

  // ۴. روز هفته + «هفته بعد/آینده» یا نزدیک‌ترین روز هفته
  if (!targetDate) {
    const nextWeekMentioned = new RegExp(`${PB}هفته\\s*(?:بعد|آینده|دیگه)${PE}`, 'u').test(text);
    for (const wd of IRAN_WEEKDAYS) {
      if (wd.pattern.test(text)) {
        const refWd = iranianWeekdayIndex(ref.year, ref.month, ref.day);
        let deltaDays: number;
        if (nextWeekMentioned) {
          // ابتدای هفته ایرانیِ بعدی = (7 - refWd) روز بعد از امروز
          deltaDays = 7 - refWd + wd.index;
        } else {
          deltaDays = wd.index - refWd;
          if (deltaDays <= 0) deltaDays += 7;
        }
        targetDate = addGregorianDays(ref.year, ref.month, ref.day, deltaDays);
        dateMatched = true;
        break;
      }
    }
  }

  const time = extractSpokenTime(text);
  const timeMatched = Boolean(time);

  if (!dateMatched && !timeMatched) {
    return {
      dateIso: null,
      startIso: null,
      hour: null,
      minute: null,
      dateMatched: false,
      timeMatched: false,
    };
  }

  const finalDate = targetDate ?? { year: ref.year, month: ref.month, day: ref.day };
  const finalHour = time?.hour ?? 10;
  const finalMinute = time?.minute ?? 0;

  if (!dateMatched && timeMatched) {
    const todayAttempt = zonedDateTimeToUtc(
      finalDate.year,
      finalDate.month,
      finalDate.day,
      finalHour,
      finalMinute,
      timezone,
    );
    if (todayAttempt.getTime() < referenceNow.getTime()) {
      const nextDay = addGregorianDays(finalDate.year, finalDate.month, finalDate.day, 1);
      finalDate.year = nextDay.year;
      finalDate.month = nextDay.month;
      finalDate.day = nextDay.day;
    }
  }

  const startUtc = zonedDateTimeToUtc(
    finalDate.year,
    finalDate.month,
    finalDate.day,
    finalHour,
    finalMinute,
    timezone,
  );
  const dateIso = `${String(finalDate.year).padStart(4, '0')}-${String(
    finalDate.month,
  ).padStart(2, '0')}-${String(finalDate.day).padStart(2, '0')}`;

  return {
    dateIso,
    startIso: startUtc.toISOString(),
    hour: finalHour,
    minute: finalMinute,
    dateMatched,
    timeMatched,
  };
}
