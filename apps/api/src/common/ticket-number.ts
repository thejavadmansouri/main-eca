/**
 * شماره‌گذاری امن تیکت — بدون شمارندهٔ جداگانه.
 *
 * قاعده: شمارهٔ بعدی = بزرگ‌ترین شمارهٔ موجودِ همان سال + ۱. اگر دو درخواست
 * هم‌زمان برسند، یکی از آن‌ها روی قید یکتا می‌خورد و لایهٔ سرویس با تلاش
 * دوباره شمارهٔ بعدی را می‌سازد؛ هیچ شماره‌ای تکراری یا پرش‌کرده نمی‌شود.
 */

/** سال شمسیِ لحظه — با تقویم رسمی مرورگر/نود، بدون وابستگی اضافه. */
export function jalaliYearOf(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
    year: 'numeric',
    timeZone: 'Asia/Tehran',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  return Number(year);
}

/** ماه شمسیِ لحظه (۱ تا ۱۲) — هم‌تراز با jalaliYearOf در منطقهٔ زمانی تهران. */
export function jalaliMonthOf(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
    month: 'numeric',
    timeZone: 'Asia/Tehran',
  }).formatToParts(date);
  const month = parts.find((p) => p.type === 'month')?.value;
  return Number(month);
}

export function ticketPrefix(year: number): string {
  return `TCK-${year}-`;
}

/** عددِ ترتیبی را از شمارهٔ تیکت می‌خواند؛ اگر قالب نخورد null. */
export function parseTicketSequence(
  ticketNumber: string,
  prefix: string,
): number | null {
  if (!ticketNumber.startsWith(prefix)) return null;
  const rest = ticketNumber.slice(prefix.length);
  if (!/^\d+$/.test(rest)) return null;
  const value = Number(rest);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** شمارهٔ بعدی بر اساس فهرست شماره‌های موجودِ همان سال. */
export function nextTicketNumber(existing: string[], year: number): string {
  const prefix = ticketPrefix(year);
  let max = 0;
  for (const number of existing) {
    const seq = parseTicketSequence(number, prefix);
    if (seq !== null && seq > max) max = seq;
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}
