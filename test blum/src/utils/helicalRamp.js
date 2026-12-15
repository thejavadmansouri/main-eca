/**
 * ورود مارپیچی (Helical Ramp Entry) برای دستگاه CNC
 *
 * سناریو: ورق‌های شکننده (هایگلاس، شیشه، روکش نازک) با ورود مستقیم عمودی
 * ترک می‌خورند. ورود مارپیچی (Helical Ramp) به‌جای plunge مستقیم، ابزار را
 * به‌صورت مارپیچی وارد ماده می‌کند تا فشار ناگهانی نداشته باشد.
 *
 * الهام: Vectric Aspire → Toolpath → "Ramp on plunge"
 */

export const RAMP_TYPES = {
  none: { id: 'none', label: 'ورود مستقیم (Plunge)' },
  helical: { id: 'helical', label: 'ورود مارپیچی (Helical)' },
  zigzag: { id: 'zigzag', label: 'ورود زیگزاگ (Zigzag)' },
};

/**
 * تولید خطوط G-Code ورود مارپیچی
 * @param {object} opts
 *   - x, y: مختصات نقطهٔ شروع برش
 *   - zTarget: عمق هدف (منفی)
 *   - zSafe: ارتفاع ایمن (مثبت)
 *   - toolDiameter: قطر ابزار (mm)
 *   - rampAngle: زاویهٔ ورود (درجه — ۳–۱۰° استاندارد)
 *   - feedCut: نرخ برش
 *   - feedPlunge: نرخ فرورفتن
 * @returns {Array<string>} خطوط G-Code ورود مارپیچی
 */
export function generateHelicalRamp({ x, y, zTarget, zSafe, toolDiameter = 6, rampAngle = 5, feedCut = 4500, feedPlunge = 1400 }) {
  const lines = [];
  const safeAngle = Number.isFinite(Number(rampAngle)) && Number(rampAngle) > 0 ? Math.min(89, Number(rampAngle)) : 5;
  const safeDiameter = Number.isFinite(Number(toolDiameter)) && Number(toolDiameter) > 0 ? Number(toolDiameter) : 6;
  const safeZ = Number.isFinite(Number(zSafe)) ? Number(zSafe) : 8;
  const targetZ = Number.isFinite(Number(zTarget)) ? Number(zTarget) : -18;
  const rampDepth = safeZ - targetZ; // کل عمق فرود: از ارتفاع ایمن تا عمق هدف
  const rampRadius = safeDiameter * 1.5; // شعاع مارپیچ = ۱.۵ برابر ابزار
  const rampAngleRad = (safeAngle * Math.PI) / 180;

  if (rampDepth <= 0) {
    lines.push(`( Helical Ramp Entry — direct at Z=${fmt(targetZ)} )`);
    lines.push(`G0 X${fmt(x)} Y${fmt(y)}`);
    lines.push(`G0 Z${fmt(safeZ)}`);
    lines.push(`G1 Z${fmt(targetZ)} F${feedPlunge}`);
    lines.push(`G1 X${fmt(x)} Y${fmt(y)} F${feedCut}`);
    return lines;
  }

  // طول مسیر مارپیچ بر اساس زاویه و عمق
  const rampLength = rampDepth / Math.tan(rampAngleRad);

  // تعداد دورهای مارپیچ = طول مسیر / محیط مارپیچ
  const circumference = 2 * Math.PI * rampRadius;
  const revolutions = Math.min(500, Math.max(1, Math.ceil(rampLength / circumference)));

  lines.push(`( Helical Ramp Entry — ${revolutions} revolutions, angle=${safeAngle}deg, radius=${rampRadius}mm )`);
  lines.push(`G0 X${fmt(x)} Y${fmt(y)}`);
  lines.push(`G0 Z${fmt(safeZ)}`);

  // حرکت مارپیچی پیوسته به پایین با درون‌یابی همزمان Z روی قوس G3 (مرکز بیرون قطعه در x - rampRadius)
  for (let rev = 0; rev < revolutions; rev++) {
    const zEnd = safeZ - (rampDepth / revolutions) * (rev + 1);
    lines.push(
      `G3 X${fmt(x)} Y${fmt(y)} Z${fmt(zEnd)} I${fmt(-rampRadius)} J0.000 F${feedCut} ( Rev ${rev + 1} )`
    );
  }

  // تثبیت عمق نهایی و اتصال به نقطهٔ شروع اصلی
  lines.push(`G1 Z${fmt(targetZ)} F${feedPlunge}`);
  lines.push(`G1 X${fmt(x)} Y${fmt(y)} F${feedCut}`);
  return lines;
}

/**
 * تولید خطوط G-Code ورود زیگزاگ (برای ابزارهای کوچک که مارپیچی نمی‌توانند)
 */
export function generateZigzagRamp({ x, y, zTarget, zSafe, toolDiameter = 6, rampAngle = 8, feedCut = 4500, feedPlunge = 1400 }) {
  const lines = [];
  const safeAngle = Number.isFinite(Number(rampAngle)) && Number(rampAngle) > 0 ? Math.min(89, Number(rampAngle)) : 8;
  const safeDiameter = Number.isFinite(Number(toolDiameter)) && Number(toolDiameter) > 0 ? Number(toolDiameter) : 6;
  const safeZ = Number.isFinite(Number(zSafe)) ? Number(zSafe) : 8;
  const targetZ = Number.isFinite(Number(zTarget)) ? Number(zTarget) : -18;
  const rampDepth = safeZ - targetZ; // کل عمق فرود: از ارتفاع ایمن تا عمق هدف

  if (rampDepth <= 0) {
    lines.push(`( Zigzag Ramp Entry — direct at Z=${fmt(targetZ)} )`);
    lines.push(`G0 X${fmt(x)} Y${fmt(y)}`);
    lines.push(`G0 Z${fmt(safeZ)}`);
    lines.push(`G1 Z${fmt(targetZ)} F${feedPlunge}`);
    lines.push(`G1 X${fmt(x)} Y${fmt(y)} F${feedCut}`);
    return lines;
  }

  const rampLength = rampDepth / Math.tan((safeAngle * Math.PI) / 180);
  const zigzagWidth = safeDiameter * 2;
  const zigzagCount = Math.min(500, Math.max(2, Math.ceil(rampLength / zigzagWidth)));

  lines.push(`( Zigzag Ramp Entry — ${zigzagCount} passes, angle=${safeAngle}deg )`);
  lines.push(`G0 X${fmt(x - zigzagWidth / 2)} Y${fmt(y)}`);
  lines.push(`G0 Z${fmt(safeZ)}`);

  let currentZ = safeZ;
  let direction = 1;
  for (let i = 0; i < zigzagCount; i++) {
    const zStep = rampDepth / zigzagCount;
    const nextZ = currentZ - zStep;
    const nextX = direction > 0 ? x + zigzagWidth / 2 : x - zigzagWidth / 2;
    lines.push(`G1 X${fmt(nextX)} Z${fmt(nextZ)} F${feedPlunge}`);
    direction = -direction;
    currentZ = nextZ;
  }

  // اتصال به نقطهٔ شروع
  lines.push(`G1 X${fmt(x)} Y${fmt(y)} F${feedCut}`);
  return lines;
}

function fmt(n) {
  return Number(n || 0).toFixed(3);
}

/**
 * انتخاب نوع ورود بر اساس متریال و ابزار
 * - شکننده (شیشه/هایگلاس) → helical
 * - ابزار کوچک (⌀≤۴mm) → zigzag
 * - استاندارد MDF → none (plunge مستقیم کافی است)
 */
export function selectRampType(materialCore = 'MDF', toolDiameter = 6) {
  if (materialCore === 'GLASS' || materialCore === 'ACRYLIC') return 'helical';
  if (toolDiameter <= 4) return 'zigzag';
  if (materialCore === 'WOOD') return 'helical';
  return 'none';
}
