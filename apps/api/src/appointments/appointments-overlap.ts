/**
 * منطقِ خالصِ تداخل — بدون دیتابیس، برای آزمونِ واحد و استفادهٔ سرور.
 *
 * بازه‌ها **نیمه‌باز** هستند: `[start, end)`؛ یعنی پایانِ یک قرار دقیقاً برابر
 * شروعِ قرارِ بعدی باشد، تداخلی نیست (بدون فاصلهٔ لازم).
 */

/** بازهٔ مؤثرِ یک قرار با احتساب فاصلهٔ قبل/بعد (رفتوآمد). */
export function effectiveRange(
  start: Date,
  end: Date,
  bufferBeforeMinutes: number,
  bufferAfterMinutes: number,
): { start: Date; end: Date } {
  return {
    start: new Date(start.getTime() - bufferBeforeMinutes * 60_000),
    end: new Date(end.getTime() + bufferAfterMinutes * 60_000),
  };
}

/** تداخلِ نیمه‌باز بین دو بازه. */
export function intervalsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return aStart < bEnd && aEnd > bStart;
}
