import * as React from "react";

export function TechnicalBlueprintBg() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      {/* هاله‌های نوری محیطی بسیار ملایم (Ambient Radial Glow) */}
      <div className="absolute -top-40 -right-40 h-[500px] w-[500px] rounded-full bg-primary/10 blur-[130px]" />
      <div className="absolute -bottom-40 -left-40 h-[500px] w-[500px] rounded-full bg-blue-500/10 blur-[130px]" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[600px] w-[600px] rounded-full bg-emerald-500/5 blur-[160px]" />

      {/* شبکه مشبک زمینه (Blueprint Grid) */}
      <svg
        className="absolute inset-0 h-full w-full stroke-foreground/10 [mask-image:radial-gradient(100%_100%_at_top_center,white,transparent)]"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id="blueprint-small-grid"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <path d="M 24 0 L 0 0 0 24" fill="none" strokeWidth="0.5" strokeDasharray="2 2" />
          </pattern>
          <pattern
            id="blueprint-large-grid"
            width="120"
            height="120"
            patternUnits="userSpaceOnUse"
          >
            <rect width="120" height="120" fill="url(#blueprint-small-grid)" />
            <path d="M 120 0 L 0 0 0 120" fill="none" strokeWidth="1" opacity="0.8" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#blueprint-large-grid)" />
      </svg>

      {/* دیاگرام‌ها و نقشه‌های فنی برش ورق MDF، اندازه‌گذاری و CNC */}
      <svg
        className="absolute inset-0 h-full w-full text-foreground opacity-[0.07] dark:opacity-[0.11]"
        viewBox="0 0 1600 1000"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
      >
        {/* ── نقشه ۱: بهینه‌ساز برش ورق کامل MDF ۲۸۰۰ × ۱۲۲۰ (گوشه بالا راست) ── */}
        <g transform="translate(950, 40)">
          {/* کادر کل ورق MDF */}
          <rect x="0" y="0" width="580" height="340" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 2" />
          <text x="15" y="-10" fill="currentColor" fontSize="12" fontFamily="monospace" fontWeight="bold">
            MDF SHEET: 2800 × 1220 × 16 mm [WHITE ARIAN]
          </text>

          {/* قطعه ۱: دیواره راست کابینت زمینی (BASE RIGHT PANEL) */}
          <rect x="15" y="15" width="180" height="310" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.04" />
          <text x="30" y="45" fill="currentColor" fontSize="11" fontFamily="monospace" fontWeight="bold">
            P-01: BASE_SIDE_R
          </text>
          <text x="30" y="65" fill="currentColor" fontSize="10" fontFamily="monospace">
            720 × 550 mm [PVC 2mm]
          </text>
          {/* خط‌چین سوراخ لولا */}
          <circle cx="50" cy="100" r="14" stroke="currentColor" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="30" y1="100" x2="70" y2="100" stroke="currentColor" strokeWidth="0.8" />
          <line x1="50" y1="80" x2="50" y2="120" stroke="currentColor" strokeWidth="0.8" />
          <text x="75" y="104" fill="currentColor" fontSize="9" fontFamily="monospace">⌀35 HINGE</text>

          <circle cx="50" cy="240" r="14" stroke="currentColor" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="30" y1="240" x2="70" y2="240" stroke="currentColor" strokeWidth="0.8" />
          <line x1="50" y1="220" x2="50" y2="260" stroke="currentColor" strokeWidth="0.8" />

          {/* قطعه ۲: دیواره چپ کابینت زمینی */}
          <rect x="205" y="15" width="180" height="310" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.04" />
          <text x="220" y="45" fill="currentColor" fontSize="11" fontFamily="monospace" fontWeight="bold">
            P-02: BASE_SIDE_L
          </text>
          <text x="220" y="65" fill="currentColor" fontSize="10" fontFamily="monospace">
            720 × 550 mm
          </text>
          {/* شیار فیبر پشت ۳ میل */}
          <line x1="365" y1="25" x2="365" y2="315" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
          <text x="280" y="160" fill="currentColor" fontSize="9" fontFamily="monospace" transform="rotate(-90 280 160)">
            GROOVE: 4 × 8 mm
          </text>

          {/* قطعات کف و طاق یونیت ۹۰ */}
          <rect x="395" y="15" width="170" height="145" stroke="currentColor" strokeWidth="1.2" />
          <text x="410" y="40" fill="currentColor" fontSize="10" fontFamily="monospace" fontWeight="bold">
            P-03: BOTTOM_90
          </text>
          <text x="410" y="58" fill="currentColor" fontSize="9" fontFamily="monospace">
            868 × 530 mm
          </text>

          <rect x="395" y="170" width="170" height="145" stroke="currentColor" strokeWidth="1.2" />
          <text x="410" y="195" fill="currentColor" fontSize="10" fontFamily="monospace" fontWeight="bold">
            P-04: SHELF_ADJ
          </text>
          <text x="410" y="213" fill="currentColor" fontSize="9" fontFamily="monospace">
            866 × 510 mm
          </text>

          {/* خطوط اندازه‌گذاری و فلش‌های فنی */}
          <line x1="0" y1="355" x2="580" y2="355" stroke="currentColor" strokeWidth="1" />
          <polygon points="0,355 8,352 8,358" fill="currentColor" />
          <polygon points="580,355 572,352 572,358" fill="currentColor" />
          <text x="260" y="372" fill="currentColor" fontSize="11" fontFamily="monospace">
            ◄ 2800 mm ►
          </text>
        </g>

        {/* ── نقشه ۲: نقشه اتصالات مونتاژ و پیچ الیت (گوشه پایین چپ) ── */}
        <g transform="translate(60, 520)">
          {/* نمای مقطع اتصال فارسی‌بر و قفل الیت (Cam Lock Joint) */}
          <rect x="0" y="0" width="220" height="280" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 2" />
          <text x="15" y="-10" fill="currentColor" fontSize="12" fontFamily="monospace" fontWeight="bold">
            DETAIL D-02: MINIFIX & CAM-LOCK
          </text>

          {/* پانل افقی */}
          <rect x="30" y="30" width="160" height="35" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.05" />
          {/* پانل عمودی */}
          <rect x="155" y="65" width="35" height="180" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.05" />

          {/* مهره و پیچ الیت */}
          <circle cx="110" cy="47" r="8" stroke="currentColor" strokeWidth="1.2" />
          <line x1="110" y1="47" x2="172" y2="47" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="172" cy="110" r="10" stroke="currentColor" strokeWidth="1.2" />
          <path d="M 166 110 L 178 110 M 172 104 L 172 116" stroke="currentColor" strokeWidth="1.2" />

          {/* پین چوبی (دوبل ۸ میلی‌متر) */}
          <rect x="167" y="170" width="10" height="30" rx="3" stroke="currentColor" strokeWidth="1" strokeDasharray="2 1" />
          <text x="25" y="190" fill="currentColor" fontSize="9" fontFamily="monospace">
            DOWEL: ⌀8 × 35mm
          </text>

          {/* فلش شعاع نوار PVC */}
          <path d="M 30 30 Q 25 35 30 65" stroke="currentColor" strokeWidth="2" />
          <text x="35" y="90" fill="currentColor" fontSize="9" fontFamily="monospace">
            R=2.0 mm PVC
          </text>

          <text x="20" y="250" fill="currentColor" fontSize="10" fontFamily="monospace">
            TOLERANCE: ±0.2 mm
          </text>
        </g>

        {/* ── نقشه ۳: ایستگاه برش CNC و محورهای سوراخ‌کاری (گوشه بالا چپ) ── */}
        <g transform="translate(80, 80)">
          {/* مختصات محور X / Y کارگاهی */}
          <line x1="20" y1="200" x2="220" y2="200" stroke="currentColor" strokeWidth="1.5" />
          <polygon points="220,200 212,196 212,204" fill="currentColor" />
          <text x="225" y="204" fill="currentColor" fontSize="12" fontFamily="monospace" fontWeight="bold">X+</text>

          <line x1="20" y1="200" x2="20" y2="20" stroke="currentColor" strokeWidth="1.5" />
          <polygon points="20,20 16,28 24,28" fill="currentColor" />
          <text x="15" y="15" fill="currentColor" fontSize="12" fontFamily="monospace" fontWeight="bold">Y+</text>

          <circle cx="20" cy="200" r="5" fill="currentColor" />
          <text x="30" y="215" fill="currentColor" fontSize="10" fontFamily="monospace">ORIGIN (0,0)</text>

          {/* مسیر ابزار برش (CNC Toolpath) */}
          <path
            d="M 50 160 L 160 160 L 160 70 L 110 70 A 20 20 0 0 0 90 90 L 50 90 Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="4 2"
            fill="currentColor"
            fillOpacity="0.03"
          />
          <text x="60" y="125" fill="currentColor" fontSize="10" fontFamily="monospace">
            CNC ROUTE #01
          </text>

          {/* ردیف سوراخ‌های ۳۲ میلی‌متری قفسه (System 32 Drilling) */}
          <circle cx="80" cy="180" r="2.5" fill="currentColor" />
          <circle cx="112" cy="180" r="2.5" fill="currentColor" />
          <circle cx="144" cy="180" r="2.5" fill="currentColor" />
          <circle cx="176" cy="180" r="2.5" fill="currentColor" />
          <text x="80" y="195" fill="currentColor" fontSize="8" fontFamily="monospace">
            PITCH: 32 mm
          </text>
        </g>

        {/* ── نقشه ۴: خط کش ابعاد و جدول فنی پروژه کاردو (گوشه پایین راست) ── */}
        <g transform="translate(1000, 680)">
          {/* جدول مشخصات فنی نقشه ساخت (Title Block) */}
          <rect x="0" y="0" width="520" height="180" stroke="currentColor" strokeWidth="1.5" />
          <line x1="0" y1="40" x2="520" y2="40" stroke="currentColor" strokeWidth="1" />
          <line x1="0" y1="85" x2="520" y2="85" stroke="currentColor" strokeWidth="1" />
          <line x1="0" y1="130" x2="520" y2="130" stroke="currentColor" strokeWidth="1" />
          <line x1="260" y1="0" x2="260" y2="180" stroke="currentColor" strokeWidth="1" />

          <text x="15" y="25" fill="currentColor" fontSize="11" fontFamily="monospace" fontWeight="bold">
            PROJECT: KARDO_PRODUCTION_WMS
          </text>
          <text x="275" y="25" fill="currentColor" fontSize="11" fontFamily="monospace">
            DOC NO: DWG-WOOD-1405-A1
          </text>

          <text x="15" y="65" fill="currentColor" fontSize="10" fontFamily="monospace">
            MATERIAL: MDF 16mm + HIGH-GLOSS AGT
          </text>
          <text x="275" y="65" fill="currentColor" fontSize="10" fontFamily="monospace">
            OPTIMIZATION: OPTICUT_V8.2
          </text>

          <text x="15" y="110" fill="currentColor" fontSize="10" fontFamily="monospace">
            SAW KERF: 3.2 mm (MAIN) + 2.8 mm
          </text>
          <text x="275" y="110" fill="currentColor" fontSize="10" fontFamily="monospace">
            EDGE BANDING: PVC 2mm (4-EDGES)
          </text>

          <text x="15" y="155" fill="currentColor" fontSize="10" fontFamily="monospace">
            SCALE: 1:1 METRIC (mm)
          </text>
          <text x="275" y="155" fill="currentColor" fontSize="10" fontFamily="monospace" fontWeight="bold">
            STATUS: APPROVED FOR SHOPFLOOR
          </text>
        </g>
      </svg>
    </div>
  );
}
