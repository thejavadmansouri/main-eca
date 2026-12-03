/**
 * سقف اعتبار مشتری — تصمیمِ خالص، جدا از Prisma.
 *
 * چرا تابعِ جدا: سرویسِ فاکتور هفت وابسته دارد و تستِ کاملش شکننده است، ولی
 * این قاعده تنها چیزی است که واقعاً باید محافظت شود. اینجا هیچ I/O ای نیست،
 * پس تستش سه خط است و مرزهایش (سقفِ صفر، ماندهٔ بستانکار، تساویِ دقیق) روشن.
 */

export interface CreditLimitViolation {
  /** مانده پیش از این فاکتور — مثبت یعنی بدهکار، منفی یعنی بستانکار. */
  balance: number;
  /** بخش نسیهٔ همین فاکتور. */
  dueAmount: number;
  creditLimit: number;
  /** چقدر هنوز جا دارد؛ هرگز منفی نمی‌شود. */
  available: number;
}

/**
 * اگر این فاکتور از سقف رد شود، جزئیاتِ تخلف برمی‌گردد؛ وگرنه null.
 *
 * - `limit <= 0` یعنی «سقف تعیین نشده» — پیش‌فرضِ مدل صفر است و اگر معنای
 *   «صفر ریال اعتبار» می‌داد، همهٔ مشتریانِ قدیمی یک‌باره از نسیه محروم می‌شدند.
 * - فروشِ نقدی (`dueAmount <= 0`) هرگز به سقف برخورد نمی‌کند.
 * - ماندهٔ منفی (بستانکار) اعتبارِ آزاد را بیشتر می‌کند، نه این‌که نادیده بماند.
 * - تساویِ دقیق با سقف مجاز است؛ فقط «بیشتر از سقف» رد می‌شود.
 */
export function creditLimitViolation(
  balance: number,
  dueAmount: number,
  creditLimit: number,
): CreditLimitViolation | null {
  if (creditLimit <= 0 || dueAmount <= 0) return null;
  if (balance + dueAmount <= creditLimit) return null;

  return {
    balance,
    dueAmount,
    creditLimit,
    available: Math.max(0, creditLimit - balance),
  };
}
