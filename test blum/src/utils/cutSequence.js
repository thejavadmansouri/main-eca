/**
 * استخراج توالی برش سرتاسری گیلوتینی (Guillotine Cut Sequence) برای اپراتور دورکن و پانل‌بر
 * ترتیب برش‌ها را به شکل درخت بازگشتی (ابتدا برش‌های طولی/ستونی و سپس عرضی داخل هر نوار) محاسبه می‌کند.
 */

export function extractGuillotineCutSequence(sheet) {
  if (!sheet || !Array.isArray(sheet.parts) || sheet.parts.length === 0) return [];

  const kerf = Number(sheet.kerf ?? 4);
  const trim = Number(sheet.trim ?? 0);
  const startX = trim;
  const startY = trim;
  const startW = sheet.usableWidth || Math.max(1, sheet.width - trim * 2);
  const startH = sheet.usableHeight || Math.max(1, sheet.height - trim * 2);

  const rawParts = sheet.parts.map((p) => ({
    x: Number(p.x || 0),
    y: Number(p.y || 0),
    width: Number(p.width || 0),
    height: Number(p.height || 0),
    kind: 'part',
  }));

  const cuts = [];
  const seenKeys = new Set();

  function addCut(axis, linePos, rx, ry, rw, rh) {
    const coord = Math.round(linePos);
    const x1 = axis === 'V' ? linePos : rx;
    const y1 = axis === 'V' ? ry : linePos;
    const x2 = axis === 'V' ? linePos : rx + rw;
    const y2 = axis === 'V' ? ry + rh : linePos;
    const len = Math.round(axis === 'V' ? rh : rw);
    if (len < 15) return;
    const key = `${axis}|${coord}|${Math.round(x1)}|${Math.round(y1)}|${len}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    const step = cuts.length + 1;
    cuts.push({
      step,
      axis,
      coordMm: coord,
      x1,
      y1,
      x2,
      y2,
      lengthMm: len,
      desc: `${axis === 'V' ? 'عمودی' : 'افقی'} در ${coord}mm (طول ${len}mm)`,
    });
  }

  function splitRegion(rx, ry, rw, rh, subParts, depth = 0) {
    if (depth > 80 || subParts.length === 0 || rw <= 2 || rh <= 2) return;

    // اگر فقط ۱ قطعه باقی مانده باشد، لبه‌های اضافی کنار یا پایین آن را برای جدا شدن برش می‌زنیم
    if (subParts.length === 1) {
      const p = subParts[0];
      const cutRightX = p.x + p.width + kerf / 2;
      const cutLeftX = p.x - kerf / 2;
      const cutBottomY = p.y + p.height + kerf / 2;
      const cutTopY = p.y - kerf / 2;

      if (p.x > rx + kerf + 1 && cutLeftX > rx + 2) {
        addCut('V', cutLeftX, rx, ry, rw, rh);
        rw = rx + rw - (p.x);
        rx = p.x;
      }
      if (p.x + p.width < rx + rw - kerf - 1 && cutRightX < rx + rw - 2) {
        addCut('V', cutRightX, rx, ry, rw, rh);
        rw = p.x + p.width - rx;
      }
      if (p.y > ry + kerf + 1 && cutTopY > ry + 2) {
        addCut('H', cutTopY, rx, ry, rw, rh);
        rh = ry + rh - p.y;
        ry = p.y;
      }
      if (p.y + p.height < ry + rh - kerf - 1 && cutBottomY < ry + rh - 2) {
        addCut('H', cutBottomY, rx, ry, rw, rh);
      }
      return;
    }

    const vSet = new Set();
    const hSet = new Set();
    subParts.forEach((p) => {
      const lx = p.x - kerf / 2;
      const rxLine = p.x + p.width + kerf / 2;
      const ty = p.y - kerf / 2;
      const by = p.y + p.height + kerf / 2;
      if (lx > rx + 2 && lx < rx + rw - 2) vSet.add(Number(lx.toFixed(2)));
      if (rxLine > rx + 2 && rxLine < rx + rw - 2) vSet.add(Number(rxLine.toFixed(2)));
      if (ty > ry + 2 && ty < ry + rh - 2) hSet.add(Number(ty.toFixed(2)));
      if (by > ry + 2 && by < ry + rh - 2) hSet.add(Number(by.toFixed(2)));
    });

    const vCands = [...vSet]
      .sort((a, b) => a - b)
      .filter((xc) => {
        const crosses = subParts.some((p) => p.x < xc - 0.5 && p.x + p.width > xc + 0.5);
        if (crosses) return false;
        const leftAny = subParts.some((p) => p.x + p.width <= xc + 0.5);
        const rightAny = subParts.some((p) => p.x >= xc - 0.5);
        return leftAny && rightAny;
      });

    const hCands = [...hSet]
      .sort((a, b) => a - b)
      .filter((yc) => {
        const crosses = subParts.some((p) => p.y < yc - 0.5 && p.y + p.height > yc + 0.5);
        if (crosses) return false;
        const topAny = subParts.some((p) => p.y + p.height <= yc + 0.5);
        const botAny = subParts.some((p) => p.y >= yc - 0.5);
        return topAny && botAny;
      });

    if (vCands.length === 0 && hCands.length === 0) return;

    // اولویت برش سرتاسری عمودی روی ورق عریض و افقی درون نوارهای باریک
    let useVertical = false;
    if (vCands.length > 0 && hCands.length > 0) {
      useVertical = rw >= rh * 0.85;
    } else {
      useVertical = vCands.length > 0;
    }

    if (useVertical) {
      const cutX = vCands[0];
      addCut('V', cutX, rx, ry, rw, rh);
      const leftParts = subParts.filter((p) => p.x + p.width <= cutX + 0.5);
      const rightParts = subParts.filter((p) => p.x >= cutX - 0.5);
      splitRegion(rx, ry, Math.max(0, cutX - kerf / 2 - rx), rh, leftParts, depth + 1);
      splitRegion(cutX + kerf / 2, ry, Math.max(0, rx + rw - (cutX + kerf / 2)), rh, rightParts, depth + 1);
    } else {
      const cutY = hCands[0];
      addCut('H', cutY, rx, ry, rw, rh);
      const topParts = subParts.filter((p) => p.y + p.height <= cutY + 0.5);
      const botParts = subParts.filter((p) => p.y >= cutY - 0.5);
      splitRegion(rx, ry, rw, Math.max(0, cutY - kerf / 2 - ry), topParts, depth + 1);
      splitRegion(rx, cutY + kerf / 2, rw, Math.max(0, ry + rh - (cutY + kerf / 2)), botParts, depth + 1);
    }
  }

  splitRegion(startX, startY, startW, startH, rawParts, 0);
  return cuts;
}
