/**
 * ایمپورت SVG (خروجی CorelDRAW / Illustrator / Inkscape) — بدون وابستگی
 *
 * کورل‌دراو معمولاً «Save As → SVG» می‌دهد؛ شکل‌ها به کانتور تبدیل و سوراخ/شیار
 * بر اساس رنگ استروک یا گروه‌بندی تشخیص داده می‌شوند:
 *   استروک قرمز یا گروه با نام cut/برش   → کانتور برش
 *   استروک سبز یا گروه drill/سوراخ        → سوراخ
 *   استروک آبی یا گروه groove/شیار/mill   → شیار
 *
 * واحد: ویو‌باکس؛ پیش‌فرض بر حسب mm نگه داشته می‌شود (خروجی کورل معمولاً px=mm).
 */

/* دسته‌بندی پیش‌فرض بر اساس نام گروه/لایه یا رنگ استروک */
const CUT_COLORS = ['#ff0000', '#f00', '#e11d48', '#dc2626', 'red'];
const HOLE_COLORS = ['#00ff00', '#0f0', '#22c55e', '#16a34a', 'green'];
const GROOVE_COLORS = ['#0000ff', '#00f', '#2563eb', '#3b82f6', 'blue', '#7c3aed'];

/** دسته‌بندی یک المان بر اساس گروه والد و رنگ استروک */
function classifyByStyle(groupLabel, stroke) {
  const label = (groupLabel || '').toLowerCase();
  if (/drill|hole|سوراخ|hinge|گازور/.test(label)) return 'hole';
  if (/groove|slot|mill|شیار|cnc/.test(label)) return 'groove';
  if (/cut|برش|outer|contour/.test(label)) return 'cut';

  const s = (stroke || '').toLowerCase();
  if (HOLE_COLORS.some((c) => s.includes(c))) return 'hole';
  if (GROOVE_COLORS.some((c) => s.includes(c))) return 'groove';
  if (CUT_COLORS.some((c) => s.includes(c))) return 'cut';
  return 'cut'; // محافظه‌کارانه: استروک ناشناخته = کانتور برش
}

/* ───────────── پارسر مسیر SVG (M L H V C S Q T A Z) ───────────── */

/** نمونه‌گیری منحنی بزیه مکعبی */
function sampleCubic(p0, p1, p2, p3, segments = 16) {
  const pts = [];
  for (let t = 1 / segments; t <= 1.0001; t += 1 / segments) {
    const mt = 1 - t;
    pts.push({
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y,
    });
  }
  return pts;
}

/** نمونه‌گیری کمان SVG (A) — تبدیل پارامترهای مرکزی به نقاط */
function sampleArc(p0, rx, ry, xRotDeg, largeArc, sweep, p1, segments = 24) {
  if (!rx || !ry) return [p1];
  // فرمول تبدیل endpoint به مرکز (استاندارد W3C SVG 1.1 F.6.5)
  const rad = (xRotDeg * Math.PI) / 180;
  const cosR = Math.cos(rad), sinR = Math.sin(rad);
  const dx = (p0.x - p1.x) / 2, dy = (p0.y - p1.y) / 2;
  const x1p = cosR * dx + sinR * dy;
  const y1p = -sinR * dx + cosR * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) { rx *= Math.sqrt(lambda); ry *= Math.sqrt(lambda); }
  const sign = largeArc !== sweep ? 1 : -1;
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const cCoef = den === 0 ? 0 : sign * Math.sqrt(Math.max(0, num / den));
  const cxp = (cCoef * rx * y1p) / ry;
  const cyp = (-cCoef * ry * x1p) / rx;
  const cx = cosR * cxp - sinR * cyp + (p0.x + p1.x) / 2;
  const cy = sinR * cxp + cosR * cyp + (p0.y + p1.y) / 2;

  const angle = (ux, uy, vx, vy) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    let a = Math.acos(Math.min(1, Math.max(-1, dot / (len || 1))));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  };
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

  const pts = [];
  for (let i = 1; i <= segments; i++) {
    const t = theta1 + (dTheta * i) / segments;
    pts.push({
      x: cx + rx * Math.cos(t) * cosR - ry * Math.sin(t) * sinR,
      y: cy + rx * Math.cos(t) * sinR + ry * Math.sin(t) * cosR,
    });
  }
  return pts;
}

/** پارس کامل مقدار d یک path → آرایه زیرمسیر، هر زیرمسیر آرایه نقاط */
export function parseSvgPathData(d, samples = 16) {
  const tokenRe = /([MLHVCSQTAZmlhvcsqtaZ])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/g;
  const tokens = [];
  let m;
  while ((m = tokenRe.exec(d))) tokens.push(m[0]);

  const subpaths = [];
  let cur = { x: 0, y: 0 };
  let start = { x: 0, y: 0 };
  let pts = [];
  let cmd = null;
  let nums = [];
  let i = 0;

  const flush = () => { if (pts.length >= 2) subpaths.push(pts); pts = []; };
  const nextNums = (n) => {
    nums = [];
    while (nums.length < n && i < tokens.length && /^[eE0-9.+-]/.test(tokens[i]) && !/^[a-zA-Z]/.test(tokens[i])) {
      nums.push(parseFloat(tokens[i++]));
    }
  };

  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[a-zA-Z]$/.test(t)) { cmd = t; i++; }

    switch (cmd) {
      case 'M': case 'm': {
        nextNums(2);
        if (nums.length < 2) break;
        const p = { x: nums[0] + (cmd === 'm' ? cur.x : 0), y: nums[1] + (cmd === 'm' ? cur.y : 0) };
        flush();
        if (cmd === 'M') { cur = { ...p }; start = { ...p }; pts = [p]; }
        else { cur = { x: cur.x + p.x, y: cur.y + p.y }; start = { ...cur }; pts = [{ ...cur }]; }
        cmd = cmd === 'M' ? 'L' : 'l';
        break;
      }
      case 'L': case 'l': {
        nextNums(2);
        if (nums.length < 2) break;
        cur = { x: nums[0] + (cmd === 'l' ? cur.x : 0), y: nums[1] + (cmd === 'l' ? cur.y : 0) };
        pts.push({ ...cur });
        break;
      }
      case 'H': case 'h': {
        nextNums(1);
        if (!nums.length) break;
        cur = { x: nums[0] + (cmd === 'h' ? cur.x : 0), y: cur.y };
        pts.push({ ...cur });
        break;
      }
      case 'V': case 'v': {
        nextNums(1);
        if (!nums.length) break;
        cur = { x: cur.x, y: nums[0] + (cmd === 'v' ? cur.y : 0) };
        pts.push({ ...cur });
        break;
      }
      case 'C': case 'c': {
        nextNums(6);
        if (nums.length < 6) break;
        const rel = cmd === 'c';
        const p1 = { x: nums[0] + (rel ? cur.x : 0), y: nums[1] + (rel ? cur.y : 0) };
        const p2 = { x: nums[2] + (rel ? cur.x : 0), y: nums[3] + (rel ? cur.y : 0) };
        const p3 = { x: nums[4] + (rel ? cur.x : 0), y: nums[5] + (rel ? cur.y : 0) };
        sampleCubic(cur, p1, p2, p3, samples).forEach((p) => pts.push(p));
        cur = p3;
        break;
      }
      case 'S': case 's': {
        nextNums(4);
        if (nums.length < 4) break;
        const rel = cmd === 's';
        const prev = pts[pts.length - 1] || cur;
        const p1 = { x: 2 * cur.x - prev.x, y: 2 * cur.y - prev.y };
        const p2 = { x: nums[0] + (rel ? cur.x : 0), y: nums[1] + (rel ? cur.y : 0) };
        const p3 = { x: nums[2] + (rel ? cur.x : 0), y: nums[3] + (rel ? cur.y : 0) };
        sampleCubic(cur, p1, p2, p3, samples).forEach((p) => pts.push(p));
        cur = p3;
        break;
      }
      case 'Q': case 'q': {
        nextNums(4);
        if (nums.length < 4) break;
        const rel = cmd === 'q';
        const cx = nums[0] + (rel ? cur.x : 0), cy = nums[1] + (rel ? cur.y : 0);
        const px = nums[2] + (rel ? cur.x : 0), py = nums[3] + (rel ? cur.y : 0);
        for (let s = 1 / samples; s <= 1.0001; s += 1 / samples) {
          pts.push({
            x: (1 - s) * (1 - s) * cur.x + 2 * (1 - s) * s * cx + s * s * px,
            y: (1 - s) * (1 - s) * cur.y + 2 * (1 - s) * s * cy + s * s * py,
          });
        }
        cur = { x: px, y: py };
        break;
      }
      case 'A': case 'a': {
        nextNums(7);
        if (nums.length < 7) break;
        const rel = cmd === 'a';
        const p1 = { x: nums[5] + (rel ? cur.x : 0), y: nums[6] + (rel ? cur.y : 0) };
        sampleArc(cur, nums[0], nums[1], nums[2], nums[3], nums[4], p1).forEach((p) => pts.push(p));
        cur = p1;
        break;
      }
      case 'Z': case 'z': {
        pts.push({ ...start });
        cur = { ...start };
        flush();
        cmd = null;
        break;
      }
      default:
        i++; // فرمان ناشناخته — رد کن
        break;
    }
  }
  flush();
  return subpaths;
}

/**
 * پارس ماتریس transform سیستم SVG (translate/scale/rotate/matrix/skewX/skewY)
 * → ماتریس ۶تایی [a, b, c, d, e, f]
 */
export function parseSvgTransform(attr) {
  if (!attr) return null;
  const matrices = [];
  const re = /(translate|scale|rotate|matrix|skewX|skewY)\s*\(([^)]*)\)/g;
  let m;
  while ((m = re.exec(attr))) {
    const nums = m[2].trim().split(/[\s,]+/).map(Number);
    switch (m[1]) {
      case 'translate':
        matrices.push([1, 0, 0, 1, nums[0] || 0, nums[1] || 0]);
        break;
      case 'scale':
        matrices.push([nums[0] ?? 1, 0, 0, nums[1] ?? nums[0] ?? 1, 0, 0]);
        break;
      case 'rotate': {
        const a = ((nums[0] || 0) * Math.PI) / 180;
        const cx = nums[1] || 0, cy = nums[2] || 0;
        // rotate حول نقطه مرکز = translate مرکز، چرخش، برگشت
        const cos = Math.cos(a), sin = Math.sin(a);
        matrices.push([1, 0, 0, 1, cx, cy]);
        matrices.push([cos, sin, -sin, cos, 0, 0]);
        matrices.push([1, 0, 0, 1, -cx, -cy]);
        break;
      }
      case 'matrix':
        matrices.push([nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]]);
        break;
      case 'skewX':
        matrices.push([1, 0, Math.tan(((nums[0] || 0) * Math.PI) / 180), 1, 0, 0]);
        break;
      case 'skewY':
        matrices.push([1, Math.tan(((nums[0] || 0) * Math.PI) / 180), 0, 1, 0, 0]);
        break;
    }
  }
  if (!matrices.length) return null;
  // ضرب ماتریس‌ها به ترتیب اعمال
  return matrices.reduce(mul3x3);
}

/** ضرب دو ماتریس آفین ۶تایی */
function mul3x3(A, B) {
  const [a1, b1, c1, d1, e1, f1] = A;
  const [a2, b2, c2, d2, e2, f2] = B;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

/** اعمال ماتریس آفین روی یک نقطه */
function applyMatrix(M, p) {
  if (!M) return p;
  return {
    x: M[0] * p.x + M[2] * p.y + M[4],
    y: M[1] * p.x + M[3] * p.y + M[5],
  };
}

/**
 * پارس کل فایل SVG → قطعات
 * @param {string} svgText
 * @param {object} options {thickness, strokeWidthAsGroove}
 */
export function parseSvgFile(svgText, options = {}) {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  if (doc.querySelector('parsererror')) throw new Error('فایل SVG معتبر نیست');

  const root = doc.documentElement;

  const items = []; // {category, pts|circle, label}

  /* تگ‌های شکل و تگ‌های رندرنشده و تگ‌های ظرف (مثل <a> و <g>) */
  const SHAPE_TAGS = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line']);
  const SKIP_TAGS = new Set(['defs', 'clippath', 'mask', 'marker', 'pattern', 'symbol', 'style', 'title']);

  const walk = (el, groupLabel, parentMatrix) => {
    const label = el.getAttribute && (el.getAttribute('id') || el.getAttribute('inkscape:label')) || groupLabel;
    const stroke = el.getAttribute ? el.getAttribute('stroke') || '' : '';
    const matrix = parentMatrix;
    const localMatrix = parseSvgTransform(el.getAttribute && el.getAttribute('transform'));
    const combined = localMatrix && matrix ? mul3x3(matrix, localMatrix) : localMatrix || matrix;

    for (const child of el.children) {
      const tag = (child.tagName || '').toLowerCase();
      if (SKIP_TAGS.has(tag)) continue;

      // تگ ظرف (a/svg/g سفارشی) — نفوذ به داخل با ارث‌بری ماتریس
      if (!SHAPE_TAGS.has(tag)) {
        walk(child, child.getAttribute('id') || label, combined);
        continue;
      }

      const childStroke = child.getAttribute('stroke') || stroke;
      const childLabel = child.getAttribute('id') || label;

      const category = classifyByStyle(childLabel, childStroke);
      const fill = child.getAttribute('fill');

      if (tag === 'path') {
        const d = child.getAttribute('d');
        if (!d) continue;
        const elMatrix = parseSvgTransform(child.getAttribute('transform'));
        const eff = elMatrix && combined ? mul3x3(combined, elMatrix) : elMatrix || combined;
        parseSvgPathData(d).forEach((pts) =>
          items.push({ category, pts: pts.map((p) => applyMatrix(eff, p)), fill })
        );
      } else if (tag === 'rect') {
        const x = parseFloat(child.getAttribute('x') || 0);
        const y = parseFloat(child.getAttribute('y') || 0);
        const w = parseFloat(child.getAttribute('width') || 0);
        const h = parseFloat(child.getAttribute('height') || 0);
        const elMatrix = parseSvgTransform(child.getAttribute('transform'));
        const eff = elMatrix && combined ? mul3x3(combined, elMatrix) : elMatrix || combined;
        const pts = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y }];
        items.push({ category, pts: pts.map((p) => applyMatrix(eff, p)) });
      } else if (tag === 'circle' || tag === 'ellipse') {
        const cx = parseFloat(child.getAttribute('cx') || 0);
        const cy = parseFloat(child.getAttribute('cy') || 0);
        const r = tag === 'circle'
          ? parseFloat(child.getAttribute('r') || 0)
          : Math.min(parseFloat(child.getAttribute('rx') || 0), parseFloat(child.getAttribute('ry') || 0));
        if (r > 0) {
          const elMatrix = parseSvgTransform(child.getAttribute('transform'));
          const eff = elMatrix && combined ? mul3x3(combined, elMatrix) : elMatrix || combined;
          const center = applyMatrix(eff, { x: cx, y: cy });
          // شعاع تحت مقیاس غیر یکنواخت — بزرگترین ضریب محافظه‌کارانه
          const scale = eff ? Math.max(Math.hypot(eff[0], eff[1]), Math.hypot(eff[2], eff[3])) : 1;
          items.push({ category: category === 'cut' ? 'hole' : category, circle: { cx: center.x, cy: center.y, r: r * scale } });
        }
      } else if (tag === 'polygon' || tag === 'polyline') {
        const nums = (child.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
        const pts = [];
        for (let k = 0; k + 1 < nums.length; k += 2) pts.push({ x: nums[k], y: nums[k + 1] });
        if (pts.length >= 3) {
          const elMatrix = parseSvgTransform(child.getAttribute('transform'));
          const eff = elMatrix && combined ? mul3x3(combined, elMatrix) : elMatrix || combined;
          items.push({ category, pts: pts.map((p) => applyMatrix(eff, p)) });
        }
      } else if (tag === 'line') {
        // خط = کاندید شیار (مسیر دو نقطه‌ای) — در کانتور هم قابل استفاده
        const elMatrix = parseSvgTransform(child.getAttribute('transform'));
        const eff = elMatrix && combined ? mul3x3(combined, elMatrix) : elMatrix || combined;
        items.push({
          category: category === 'cut' ? 'groove' : category,
          pts: [
            applyMatrix(eff, { x: parseFloat(child.getAttribute('x1') || 0), y: parseFloat(child.getAttribute('y1') || 0) }),
            applyMatrix(eff, { x: parseFloat(child.getAttribute('x2') || 0), y: parseFloat(child.getAttribute('y2') || 0) }),
          ],
        });
      }
    }
  };
  walk(root, '', null);

  // گروه‌بندی بر اساس دسته
  const cutItems = items.filter((it) => it.category === 'cut' && it.pts);
  const holeItems = items.filter((it) => it.category === 'hole');
  const grooveItems = items.filter((it) => it.category === 'groove' && it.pts);

  const bounds = (pts) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  };

  const contours = cutItems
    .map((it) => ({ pts: it.pts, b: bounds(it.pts) }))
    .filter((c) => c.b.width > 10 && c.b.height > 10)
    .sort((a, b) => b.b.width * b.b.height - a.b.width * a.b.height);

  const parts = contours.map((c, idx) => {
    const localHoles = [];
    holeItems.forEach((h) => {
      const { cx, cy, r } = h.circle;
      if (cx >= c.b.minX && cx <= c.b.maxX && cy >= c.b.minY && cy <= c.b.maxY) {
        localHoles.push({
          x: Number((cx - c.b.minX).toFixed(2)),
          y: Number((cy - c.b.minY).toFixed(2)),
          d: Number((r * 2).toFixed(2)),
          depth: 12.5,
          fromSide: 'B',
        });
      }
    });

    const localGrooves = grooveItems
      .filter((g) => {
        const gb = bounds(g.pts);
        return gb.minX >= c.b.minX && gb.maxX <= c.b.maxX && gb.minY >= c.b.minY && gb.maxY <= c.b.maxY;
      })
      .map((g) => ({
        path: g.pts.map((p) => ({
          x: Number((p.x - c.b.minX).toFixed(2)),
          y: Number((p.y - c.b.minY).toFixed(2)),
        })),
        width: options.defaultGrooveWidth ?? 4,
        depth: options.defaultGrooveDepth ?? 8,
      }));

    return {
      id: `svg_${idx + 1}`,
      name: `قطعه SVG ${idx + 1}`,
      length: Number(c.b.height.toFixed(1)),
      width: Number(c.b.width.toFixed(1)),
      thickness: options.thickness ?? 18,
      contour: c.pts.map((p) => ({
        x: Number((p.x - c.b.minX).toFixed(2)),
        y: Number((p.y - c.b.minY).toFixed(2)),
      })),
      holes: localHoles,
      grooves: localGrooves,
      source: 'svg',
      count: 1,
    };
  });

  return {
    viewBox: root.getAttribute('viewBox') || null,
    parts,
    entityCount: items.length,
  };
}
