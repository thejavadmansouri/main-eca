import { formatWorkshopDim, type UnitCardModel } from "./unit-grouping";

function escXml(val: string): string {
  return val
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * تولید SVG مهندسی ایزومتریک سیمی (سبک نقشه‌های کارگاهی Wood House) با ابعاد واقعی تأییدشده
 */
export function renderUnitIsometricSvg(
  unit: UnitCardModel,
  dimUnit: "cm" | "mm" = "cm",
): string {
  const vw = 210;
  const vh = 235;

  const dims = unit.outerDimsMm;
  const wLabel = dims ? formatWorkshopDim(dims.width, dimUnit) : "";
  const hLabel = dims ? formatWorkshopDim(dims.height, dimUnit) : "";
  const dLabel = dims ? formatWorkshopDim(dims.depth, dimUnit) : "";

  if (unit.schematic.kind === "PANEL_TRIM") {
    // نمای دو پانل عمودی کنار یخچال/فر + لبه برگشت ۱۰/۶ سانتی (مشابه برگه ۱ و ۱۲ Wood House)
    const panelH = dims?.height ? formatWorkshopDim(dims.height, dimUnit) : "";
    const panelD = dims?.width ? formatWorkshopDim(dims.width, dimUnit) : "";

    return `<svg viewBox="0 0 ${vw} ${vh}" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" dir="ltr">
      <rect x="0" y="0" width="${vw}" height="${vh}" fill="#ffffff" />
      <!-- پانل پشتی چپ -->
      <polygon points="48,46 82,22 82,166 48,190" fill="#ffffff" stroke="#0f172a" stroke-width="1.3" stroke-linejoin="round" />
      <polygon points="48,46 53,46 87,22 82,22" fill="#f8fafc" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round" />
      <polygon points="48,46 53,46 53,190 48,190" fill="#ffffff" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round" />
      <!-- نوار برگردان جلو -->
      <polygon points="53,190 67,196 67,52 53,46" fill="#ffffff" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round" />
      <polygon points="48,190 62,196 67,196 53,190" fill="#f1f5f9" stroke="#0f172a" stroke-width="1" stroke-linejoin="round" />

      <!-- پانل جلویی راست -->
      <polygon points="94,76 144,42 144,186 94,220" fill="#ffffff" stroke="#0f172a" stroke-width="1.35" stroke-linejoin="round" />
      <polygon points="94,76 100,76 150,42 144,42" fill="#f8fafc" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round" />
      <polygon points="144,42 150,42 150,186 144,186" fill="#ffffff" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round" />

      <!-- خطوط اندازه -->
      ${
        panelH
          ? `<line x1="160" y1="42" x2="160" y2="186" stroke="#334155" stroke-width="0.8" />
             <line x1="156" y1="42" x2="164" y2="42" stroke="#334155" stroke-width="0.8" />
             <line x1="156" y1="186" x2="164" y2="186" stroke="#334155" stroke-width="0.8" />
             <text x="166" y="116" font-size="11" font-family="Tahoma, Arial, sans-serif" font-weight="bold" fill="#0f172a">${escXml(panelH)}</text>`
          : ""
      }
      ${
        panelD
          ? `<line x1="94" y1="226" x2="144" y2="192" stroke="#334155" stroke-width="0.8" />
             <text x="128" y="218" font-size="11" font-family="Tahoma, Arial, sans-serif" font-weight="bold" fill="#0f172a">${escXml(panelD)}</text>`
          : ""
      }
    </svg>`;
  }

  // محاسبه نسبت ابعاد واقعی یونیت برای ترسیم ایزومتریک متناسب
  const rawW = dims?.width ?? 600;
  const rawH = dims?.height ?? 720;
  const rawD = dims?.depth ?? 550;

  // نرمال‌سازی به باکس نمایشی با حفظ تناسب قابل‌تشخیص
  const clampedH = Math.max(85, Math.min(155, (rawH / Math.max(rawW, rawH, rawD)) * 150));
  const clampedW = Math.max(42, Math.min(108, (rawW / Math.max(rawW, rawH, rawD)) * 105));
  const clampedD = Math.max(24, Math.min(62, (rawD / Math.max(rawW, rawH, rawD)) * 62));

  // بردارهای ایزومتریک:
  // محور X (عرض جلو-پایین به راست و کمی پایین)
  const wx = clampedW * 0.92;
  const wy = clampedW * 0.34;
  // محور D (عمق به راست و بالا)
  const dx = clampedD * 0.85;
  const dy = -clampedD * 0.5;

  // نقطه مرجع جلو-پایین-چپ
  const totalSpanX = wx + dx;
  const x0 = Math.max(20, (vw - 28 - totalSpanX) / 2 + 6);
  const y0 = Math.min(vh - 28, Math.max(clampedH + Math.abs(dy) + 22, vh - 32 - wy));

  // ۸ رأس بیرونی باکس
  const FBL: [number, number] = [x0, y0];
  const FBR: [number, number] = [x0 + wx, y0 + wy];
  const BBR: [number, number] = [FBR[0] + dx, FBR[1] + dy];
  const BBL: [number, number] = [FBL[0] + dx, FBL[1] + dy];

  const FTL: [number, number] = [FBL[0], FBL[1] - clampedH];
  const FTR: [number, number] = [FBR[0], FBR[1] - clampedH];
  const BTR: [number, number] = [BBR[0], BBR[1] - clampedH];
  const BTL: [number, number] = [BBL[0], BBL[1] - clampedH];

  // ضخامت نمایشی ورق (مقیاس‌یافته)
  const t = 4.2;
  const pt = (p: [number, number]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const lerp = (a: [number, number], b: [number, number], u: number): [number, number] => [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
  ];

  // خطوط داخلی سقف/قیدها، کف، طبقات، کشوها
  const innerElements: string[] = [];

  // خطوط پنهان پشتی (نقاط داخل کادر)
  innerElements.push(
    `<line x1="${FTL[0]}" y1="${FTL[1]}" x2="${BTL[0]}" y2="${BTL[1]}" stroke="#0f172a" stroke-width="1.2" />`,
  );
  innerElements.push(
    `<line x1="${BTL[0]}" y1="${BTL[1]}" x2="${BBL[0]}" y2="${BBL[1]}" stroke="#0f172a" stroke-width="0.9" stroke-dasharray="3 2" />`,
  );
  innerElements.push(
    `<line x1="${BBL[0]}" y1="${BBL[1]}" x2="${FBL[0]}" y2="${FBL[1]}" stroke="#0f172a" stroke-width="0.9" stroke-dasharray="3 2" />`,
  );
  innerElements.push(
    `<line x1="${BBL[0]}" y1="${BBL[1]}" x2="${BBR[0]}" y2="${BBR[1]}" stroke="#0f172a" stroke-width="0.9" stroke-dasharray="3 2" />`,
  );

  // ضخامت دیواره چپ و راست روی نمای جلو
  const iFBL = lerp(FBL, FBR, t / wx);
  const iFTL = lerp(FTL, FTR, t / wx);
  const iFBR = lerp(FBR, FBL, t / wx);
  const iFTR = lerp(FTR, FTL, t / wx);

  innerElements.push(
    `<line x1="${iFBL[0].toFixed(1)}" y1="${iFBL[1].toFixed(1)}" x2="${iFTL[0].toFixed(1)}" y2="${iFTL[1].toFixed(1)}" stroke="#0f172a" stroke-width="0.95" />`,
    `<line x1="${iFBR[0].toFixed(1)}" y1="${iFBR[1].toFixed(1)}" x2="${iFTR[0].toFixed(1)}" y2="${iFTR[1].toFixed(1)}" stroke="#0f172a" stroke-width="0.95" />`,
  );

  // ضخامت کف
  const floorTopL: [number, number] = [iFBL[0], iFBL[1] - t];
  const floorTopR: [number, number] = [iFBR[0], iFBR[1] - t];
  const floorBackL: [number, number] = [floorTopL[0] + dx * 0.85, floorTopL[1] + dy * 0.85];
  const floorBackR: [number, number] = [floorTopR[0] + dx * 0.85, floorTopR[1] + dy * 0.85];

  innerElements.push(
    `<line x1="${floorTopL[0].toFixed(1)}" y1="${floorTopL[1].toFixed(1)}" x2="${floorTopR[0].toFixed(1)}" y2="${floorTopR[1].toFixed(1)}" stroke="#0f172a" stroke-width="1" />`,
    `<line x1="${floorTopL[0].toFixed(1)}" y1="${floorTopL[1].toFixed(1)}" x2="${floorBackL[0].toFixed(1)}" y2="${floorBackL[1].toFixed(1)}" stroke="#64748b" stroke-width="0.8" />`,
    `<line x1="${floorBackL[0].toFixed(1)}" y1="${floorBackL[1].toFixed(1)}" x2="${floorBackR[0].toFixed(1)}" y2="${floorBackR[1].toFixed(1)}" stroke="#64748b" stroke-width="0.8" />`,
  );

  // سقف کامل یا قیدهای بالا
  if (unit.schematic.hasTopRails && !unit.schematic.hasFullTop) {
    // قید جلو و قید عقب
    const railD = 0.22;
    const fRailBackL = lerp(FTL, BTL, railD);
    const fRailBackR = lerp(FTR, BTR, railD);
    const bRailFrontL = lerp(BTL, FTL, railD);
    const bRailFrontR = lerp(BTR, FTR, railD);
    innerElements.push(
      `<polygon points="${pt(iFTL)} ${pt(iFTR)} ${pt(fRailBackR)} ${pt(fRailBackL)}" fill="#f8fafc" stroke="#0f172a" stroke-width="0.95" />`,
      `<polygon points="${pt(bRailFrontL)} ${pt(bRailFrontR)} ${pt(BTR)} ${pt(BTL)}" fill="#f8fafc" stroke="#0f172a" stroke-width="0.95" />`,
      `<line x1="${iFTL[0].toFixed(1)}" y1="${(iFTL[1] + t).toFixed(1)}" x2="${iFTR[0].toFixed(1)}" y2="${(iFTR[1] + t).toFixed(1)}" stroke="#0f172a" stroke-width="0.9" />`,
    );
  } else {
    // سقف کامل با ضخامت
    const ceilBotL: [number, number] = [iFTL[0], iFTL[1] + t];
    const ceilBotR: [number, number] = [iFTR[0], iFTR[1] + t];
    innerElements.push(
      `<line x1="${ceilBotL[0].toFixed(1)}" y1="${ceilBotL[1].toFixed(1)}" x2="${ceilBotR[0].toFixed(1)}" y2="${ceilBotR[1].toFixed(1)}" stroke="#0f172a" stroke-width="0.95" />`,
    );
  }

  // قید عمودی میانی (در صورت وجود)
  if (unit.schematic.hasCenterStile) {
    const midTop = lerp(iFTL, iFTR, 0.5);
    const midBot = lerp(floorTopL, floorTopR, 0.5);
    innerElements.push(
      `<rect x="${(midTop[0] - 2).toFixed(1)}" y="${(midTop[1] + t).toFixed(1)}" width="4" height="${Math.max(10, midBot[1] - midTop[1] - t).toFixed(1)}" fill="#ffffff" stroke="#0f172a" stroke-width="0.95" />`,
    );
  }

  // طبقات داخلی
  const shelvesToDraw = Math.min(6, unit.schematic.shelfCount);
  if (shelvesToDraw > 0) {
    for (let i = 1; i <= shelvesToDraw; i++) {
      const frac = i / (shelvesToDraw + 1);
      const yOff = (clampedH - t * 2) * frac;
      const sL: [number, number] = [iFTL[0], iFTL[1] + t + yOff];
      const sR: [number, number] = [iFTR[0], iFTR[1] + t + yOff];
      const sBL: [number, number] = [sL[0] + dx * 0.72, sL[1] + dy * 0.72];
      const sBR: [number, number] = [sR[0] + dx * 0.72, sR[1] + dy * 0.72];
      innerElements.push(
        `<polygon points="${pt(sL)} ${pt(sR)} ${pt(sBR)} ${pt(sBL)}" fill="#ffffff" stroke="#0f172a" stroke-width="0.9" />`,
        `<line x1="${sL[0].toFixed(1)}" y1="${(sL[1] + 2.8).toFixed(1)}" x2="${sR[0].toFixed(1)}" y2="${(sR[1] + 2.8).toFixed(1)}" stroke="#334155" stroke-width="0.8" />`,
      );
    }
  }

  // باکس‌های کشو
  const drawersToDraw = Math.min(4, unit.schematic.drawerCount);
  if (drawersToDraw > 0) {
    for (let i = 0; i < drawersToDraw; i++) {
      const topFrac = 0.14 + i * (0.78 / drawersToDraw);
      const boxH = Math.max(11, (clampedH * 0.56) / drawersToDraw);
      const dL: [number, number] = [iFTL[0] + 2, iFTL[1] + clampedH * topFrac];
      const dR: [number, number] = [iFTR[0] - 2, iFTR[1] + clampedH * topFrac];
      const dBL: [number, number] = [dL[0], dL[1] + boxH];
      const dBR: [number, number] = [dR[0], dR[1] + boxH];
      const dBackL: [number, number] = [dL[0] + dx * 0.55, dL[1] + dy * 0.55];
      const dBackR: [number, number] = [dR[0] + dx * 0.55, dR[1] + dy * 0.55];
      innerElements.push(
        `<polygon points="${pt(dL)} ${pt(dR)} ${pt(dBR)} ${pt(dBL)}" fill="#f8fafc" stroke="#0f172a" stroke-width="0.9" />`,
        `<polyline points="${pt(dL)} ${pt(dBackL)} ${pt(dBackR)} ${pt(dR)}" fill="none" stroke="#475569" stroke-width="0.75" />`,
      );
    }
  }

  // علامت برش گولا (5 x 2.5) روی پیشانی دیواره در صورت وجود
  if (unit.schematic.hasTopGolaNotch) {
    innerElements.push(
      `<polyline points="${(FTL[0] - 2).toFixed(1)},${(FTL[1] + 10).toFixed(1)} ${(FTL[0] + 5).toFixed(1)},${(FTL[1] + 10).toFixed(1)} ${(FTL[0] + 5).toFixed(1)},${FTL[1].toFixed(1)}" fill="none" stroke="#0f172a" stroke-width="0.9" />`,
      `<text x="${(FTL[0] - 13).toFixed(1)}" y="${(FTL[1] + 9).toFixed(1)}" font-size="8" font-family="Tahoma, Arial, sans-serif" fill="#334155">5×2.5</text>`,
    );
  }

  // وجه قابل‌دیدن سقف و دیواره راست و جلوی قاب
  const outerBox = `
    <!-- دیواره سمت راست (وجه بیرونی) -->
    <polygon points="${pt(FBR)} ${pt(BBR)} ${pt(BTR)} ${pt(FTR)}" fill="#ffffff" stroke="#0f172a" stroke-width="1.3" stroke-linejoin="round" />
    <!-- نمای جلویی -->
    <polygon points="${pt(FBL)} ${pt(FBR)} ${pt(FTR)} ${pt(FTL)}" fill="none" stroke="#0f172a" stroke-width="1.35" stroke-linejoin="round" />
    <!-- خط بالای عقبی -->
    <line x1="${BTL[0].toFixed(1)}" y1="${BTL[1].toFixed(1)}" x2="${BTR[0].toFixed(1)}" y2="${BTR[1].toFixed(1)}" stroke="#0f172a" stroke-width="1.2" />
  `;

  // خطوط اندازه و لیبل ابعاد واقعی
  const dimLines: string[] = [];
  if (hLabel) {
    const hx = Math.max(BTR[0], BBR[0]) + 10;
    dimLines.push(
      `<line x1="${hx.toFixed(1)}" y1="${BTR[1].toFixed(1)}" x2="${hx.toFixed(1)}" y2="${BBR[1].toFixed(1)}" stroke="#334155" stroke-width="0.8" />`,
      `<line x1="${(hx - 3).toFixed(1)}" y1="${BTR[1].toFixed(1)}" x2="${(hx + 3).toFixed(1)}" y2="${BTR[1].toFixed(1)}" stroke="#334155" stroke-width="0.8" />`,
      `<line x1="${(hx - 3).toFixed(1)}" y1="${BBR[1].toFixed(1)}" x2="${(hx + 3).toFixed(1)}" y2="${BBR[1].toFixed(1)}" stroke="#334155" stroke-width="0.8" />`,
      `<text x="${(hx + 4).toFixed(1)}" y="${((BTR[1] + BBR[1]) / 2 + 3).toFixed(1)}" font-size="11" font-family="Tahoma, Arial, sans-serif" font-weight="bold" fill="#0f172a">${escXml(hLabel)}</text>`,
    );
  }
  if (wLabel) {
    const wMidX = (FBL[0] + FBR[0]) / 2;
    const wMidY = (FBL[1] + FBR[1]) / 2;
    dimLines.push(
      `<line x1="${FBL[0].toFixed(1)}" y1="${(FBL[1] + 9).toFixed(1)}" x2="${FBR[0].toFixed(1)}" y2="${(FBR[1] + 9).toFixed(1)}" stroke="#334155" stroke-width="0.8" />`,
      `<rect x="${(wMidX - 18).toFixed(1)}" y="${(wMidY + 2).toFixed(1)}" width="36" height="13" fill="#ffffff" />`,
      `<text x="${wMidX.toFixed(1)}" y="${(wMidY + 12).toFixed(1)}" font-size="11" font-family="Tahoma, Arial, sans-serif" font-weight="bold" text-anchor="middle" fill="#0f172a">${escXml(wLabel)}</text>`,
    );
  }
  if (dLabel) {
    const dMidX = (FBR[0] + BBR[0]) / 2;
    const dMidY = (FBR[1] + BBR[1]) / 2;
    dimLines.push(
      `<line x1="${(FBR[0] + 4).toFixed(1)}" y1="${(FBR[1] + 7).toFixed(1)}" x2="${(BBR[0] + 4).toFixed(1)}" y2="${(BBR[1] + 7).toFixed(1)}" stroke="#334155" stroke-width="0.8" />`,
      `<text x="${(dMidX + 8).toFixed(1)}" y="${(dMidY + 16).toFixed(1)}" font-size="10.5" font-family="Tahoma, Arial, sans-serif" font-weight="bold" fill="#0f172a">${escXml(dLabel)}</text>`,
    );
  }

  return `<svg viewBox="0 0 ${vw} ${vh}" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" dir="ltr">
    <rect x="0" y="0" width="${vw}" height="${vh}" fill="#ffffff" />
    ${innerElements.join("\n")}
    ${outerBox}
    ${dimLines.join("\n")}
  </svg>`;
}
