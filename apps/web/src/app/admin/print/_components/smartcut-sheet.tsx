"use client";

import * as React from "react";
import { faDate, toFa } from "@/lib/format";
import type { PlacedPart, SheetResult, StockOffcutInput } from "@/components/wood/test-blum/nesting-engine";
import {
  getPlacedPartVisualEdges,
  normalizeOrderPartsForPdf,
  resolveOrderSmartCutPlan,
  type NormalizedOrderPart,
  type OrderSmartCutOptions,
} from "@/lib/wood-pdf";
import type { ShopSettings } from "@/lib/types";

export interface SmartCutSheetProps {
  order: any;
  shop?: Partial<ShopSettings> | null;
  availableOffcuts?: StockOffcutInput[];
  orientation?: "landscape" | "portrait";
  colorMode?: "color" | "bw";
  deductPvc?: boolean;
  includeNumberedCutLines?: boolean;
  includeCuttingSequence?: boolean;
  sheetSizeOverride?: { width: number; height: number } | null;
}

function formatEdgeSummary(part?: NormalizedOrderPart, placed?: PlacedPart): string {
  if (part) {
    const tags: string[] = [];
    if (part.edges.L1.banded) tags.push(`L1(${part.edges.L1.thicknessMm})`);
    if (part.edges.L2.banded) tags.push(`L2(${part.edges.L2.thicknessMm})`);
    if (part.edges.W1.banded) tags.push(`W1(${part.edges.W1.thicknessMm})`);
    if (part.edges.W2.banded) tags.push(`W2(${part.edges.W2.thicknessMm})`);
    return tags.length > 0 ? tags.join(" + ") : "—";
  }
  const e = placed?.edges;
  if (!e) return "—";
  const tags = [
    e.top ? "L1" : "",
    e.bottom ? "L2" : "",
    e.left ? "W1" : "",
    e.right ? "W2" : "",
  ].filter(Boolean);
  return tags.length > 0 ? tags.join("+") : "—";
}

function SmartCutSheetSvg({
  sheet,
  bw,
  includeNumberedCutLines,
  patternId,
}: {
  sheet: SheetResult;
  bw: boolean;
  includeNumberedCutLines: boolean;
  patternId: string;
}) {
  // حاشیه خط‌کش میلی‌متری در اطراف ورق
  const rulerLeft = 95;
  const rulerTop = 75;
  const vbW = sheet.width + rulerLeft + 25;
  const vbH = sheet.height + rulerTop + 25;

  const stepX = sheet.width >= 3000 ? 500 : 400;
  const stepY = sheet.height >= 1600 ? 300 : 200;

  const xTicks: number[] = [];
  for (let x = 0; x <= sheet.width; x += stepX) xTicks.push(x);
  if (xTicks[xTicks.length - 1] !== sheet.width) xTicks.push(sheet.width);

  const yTicks: number[] = [];
  for (let y = 0; y <= sheet.height; y += stepY) yTicks.push(y);
  if (yTicks[yTicks.length - 1] !== sheet.height) yTicks.push(sheet.height);

  const bg = bw ? "#ffffff" : "#f8fafc";
  const borderStroke = "#0f172a";
  const partFill = bw ? "#f1f5f9" : "#e0f2fe";
  const partStroke = bw ? "#0f172a" : "#0369a1";
  const edgeStroke = bw ? "#000000" : "#ea580c";

  return (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      className="sc-svg"
      xmlns="http://www.w3.org/2000/svg"
      style={{ direction: "ltr" }}
    >
      <defs>
        <pattern
          id={patternId}
          width="24"
          height="24"
          patternTransform="rotate(45 0 0)"
          patternUnits="userSpaceOnUse"
        >
          <line x1="0" y1="0" x2="0" y2="24" stroke="#cbd5e1" strokeWidth="2.5" />
        </pattern>
      </defs>

      {/* خط‌کش افقی بالا (محور X به میلی‌متر) */}
      <line
        x1={rulerLeft}
        y1={rulerTop - 16}
        x2={rulerLeft + sheet.width}
        y2={rulerTop - 16}
        stroke="#475569"
        strokeWidth="2.5"
      />
      {xTicks.map((tx) => (
        <g key={`xt-${tx}`}>
          <line
            x1={rulerLeft + tx}
            y1={rulerTop - 26}
            x2={rulerLeft + tx}
            y2={rulerTop - 8}
            stroke="#475569"
            strokeWidth="2.5"
          />
          <text
            x={rulerLeft + tx}
            y={rulerTop - 32}
            fontSize="26"
            fontFamily="monospace"
            fill="#334155"
            textAnchor="middle"
          >
            {tx}
          </text>
        </g>
      ))}

      {/* خط‌کش عمودی چپ (محور Y به میلی‌متر) */}
      <line
        x1={rulerLeft - 16}
        y1={rulerTop}
        x2={rulerLeft - 16}
        y2={rulerTop + sheet.height}
        stroke="#475569"
        strokeWidth="2.5"
      />
      {yTicks.map((ty) => (
        <g key={`yt-${ty}`}>
          <line
            x1={rulerLeft - 26}
            y1={rulerTop + ty}
            x2={rulerLeft - 8}
            y2={rulerTop + ty}
            stroke="#475569"
            strokeWidth="2.5"
          />
          <text
            x={rulerLeft - 32}
            y={rulerTop + ty + 8}
            fontSize="26"
            fontFamily="monospace"
            fill="#334155"
            textAnchor="end"
          >
            {ty}
          </text>
        </g>
      ))}

      {/* ورق اصلی */}
      <g transform={`translate(${rulerLeft}, ${rulerTop})`}>
        <rect
          x={0}
          y={0}
          width={sheet.width}
          height={sheet.height}
          fill={bg}
          stroke={borderStroke}
          strokeWidth="5"
        />
        {sheet.trim > 0 && (
          <rect
            x={sheet.trim}
            y={sheet.trim}
            width={sheet.usableWidth}
            height={sheet.usableHeight}
            fill="none"
            stroke="#64748b"
            strokeWidth="2.5"
            strokeDasharray="14 10"
          />
        )}

        {/* پرتی‌ها و فضاهای آزاد */}
        {(sheet.offcuts || []).map((o, idx) => {
          const isReusable = Math.min(o.width, o.height) >= 150 && Math.max(o.width, o.height) >= 300;
          const fill = isReusable ? (bw ? "#ffffff" : "#fef3c7") : `url(#${patternId})`;
          const stroke = isReusable ? (bw ? "#334155" : "#d97706") : "#94a3b8";
          return (
            <g key={`off-${idx}`}>
              <rect
                x={o.x}
                y={o.y}
                width={o.width}
                height={o.height}
                fill={fill}
                stroke={stroke}
                strokeWidth="2"
                strokeDasharray="10 6"
              />
              {o.width >= 150 && o.height >= 75 && (
                <text
                  x={o.x + o.width / 2}
                  y={o.y + o.height / 2}
                  fontSize={Math.max(20, Math.min(34, Math.min(o.width, o.height) / 4))}
                  fontFamily="monospace"
                  fill="#475569"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {Math.round(o.width)}×{Math.round(o.height)}
                </text>
              )}
            </g>
          );
        })}

        {/* قطعات چیده‌شده */}
        {sheet.parts.map((p, idx) => {
          const visualEdges = getPlacedPartVisualEdges(p);
          const dash = bw ? "12 6" : undefined;
          const fontSize = Math.max(18, Math.min(38, Math.min(p.width, p.height) / 5.5));
          const cx = p.x + p.width / 2;
          const cy = p.y + p.height / 2;
          const showFullLabel = p.width >= 100 && p.height >= 65;

          return (
            <g key={`${p.id}-${idx}`}>
              <rect
                x={p.x}
                y={p.y}
                width={p.width}
                height={p.height}
                fill={partFill}
                stroke={partStroke}
                strokeWidth="3"
              />
              {visualEdges.top && (
                <line
                  x1={p.x + 2}
                  y1={p.y + 5}
                  x2={p.x + p.width - 2}
                  y2={p.y + 5}
                  stroke={edgeStroke}
                  strokeWidth="7"
                  strokeDasharray={dash}
                />
              )}
              {visualEdges.bottom && (
                <line
                  x1={p.x + 2}
                  y1={p.y + p.height - 5}
                  x2={p.x + p.width - 2}
                  y2={p.y + p.height - 5}
                  stroke={edgeStroke}
                  strokeWidth="7"
                  strokeDasharray={dash}
                />
              )}
              {visualEdges.left && (
                <line
                  x1={p.x + 5}
                  y1={p.y + 2}
                  x2={p.x + 5}
                  y2={p.y + p.height - 2}
                  stroke={edgeStroke}
                  strokeWidth="7"
                  strokeDasharray={dash}
                />
              )}
              {visualEdges.right && (
                <line
                  x1={p.x + p.width - 5}
                  y1={p.y + 2}
                  x2={p.x + p.width - 5}
                  y2={p.y + p.height - 2}
                  stroke={edgeStroke}
                  strokeWidth="7"
                  strokeDasharray={dash}
                />
              )}

              {showFullLabel ? (
                <>
                  <text
                    x={cx}
                    y={cy - fontSize * 0.45}
                    fontSize={fontSize}
                    fontWeight="bold"
                    fill="#0f172a"
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    #{idx + 1} {p.name}
                  </text>
                  <text
                    x={cx}
                    y={cy + fontSize * 0.65}
                    fontSize={Math.max(16, fontSize * 0.85)}
                    fontFamily="monospace"
                    fill="#1e293b"
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {Math.round(p.width)}×{Math.round(p.height)}
                    {p.rotated ? " ↻" : ""}
                  </text>
                </>
              ) : (
                <text
                  x={cx}
                  y={cy}
                  fontSize={Math.max(16, fontSize * 0.8)}
                  fontFamily="monospace"
                  fontWeight="bold"
                  fill="#0f172a"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  #{idx + 1}
                </text>
              )}
            </g>
          );
        })}

        {/* خطوط برش گیوتینی شماره‌گذاری‌شده */}
        {includeNumberedCutLines &&
          sheet.cuttingSequence?.map((c) => {
            const mx = (c.x1 + c.x2) / 2;
            const my = (c.y1 + c.y2) / 2;
            const lineStroke = bw ? "#000000" : "#dc2626";
            return (
              <g key={`cut-${c.stepNumber}`}>
                <line
                  x1={c.x1}
                  y1={c.y1}
                  x2={c.x2}
                  y2={c.y2}
                  stroke={lineStroke}
                  strokeWidth="3.5"
                  strokeDasharray="18 10"
                />
                <circle
                  cx={mx}
                  cy={my}
                  r="20"
                  fill={bw ? "#ffffff" : "#dc2626"}
                  stroke={lineStroke}
                  strokeWidth="2.5"
                />
                <text
                  x={mx}
                  y={my + 1}
                  fontSize="20"
                  fontWeight="bold"
                  fontFamily="monospace"
                  fill={bw ? "#000000" : "#ffffff"}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {c.stepNumber}
                </text>
              </g>
            );
          })}
      </g>
    </svg>
  );
}

export function SmartCutSheet({
  order,
  shop,
  availableOffcuts = [],
  orientation = "landscape",
  colorMode = "color",
  deductPvc = true,
  includeNumberedCutLines = true,
  includeCuttingSequence = true,
  sheetSizeOverride = null,
}: SmartCutSheetProps) {
  const bw = colorMode === "bw";

  const parts = React.useMemo(
    () => normalizeOrderPartsForPdf(order, undefined, deductPvc),
    [order, deductPvc],
  );

  const smartPlanOpts: OrderSmartCutOptions = React.useMemo(
    () => ({
      deductPvc,
      availableOffcuts,
      ...(sheetSizeOverride
        ? {
            sheetWidth: sheetSizeOverride.width,
            sheetHeight: sheetSizeOverride.height,
            forceRecompute: true,
          }
        : {}),
    }),
    [deductPvc, availableOffcuts, sheetSizeOverride],
  );

  const plan = React.useMemo(
    () => resolveOrderSmartCutPlan(order, parts, smartPlanOpts),
    [order, parts, smartPlanOpts],
  );

  const partLookup = React.useMemo(() => {
    const map = new Map<string, NormalizedOrderPart>();
    for (const p of parts) {
      map.set(p.id, p);
      if (p.barcode) map.set(p.barcode, p);
    }
    return map;
  }, [parts]);

  const findNormPart = (placed: PlacedPart): NormalizedOrderPart | undefined => {
    if (placed.baseId && partLookup.has(placed.baseId)) return partLookup.get(placed.baseId);
    if (placed.id && partLookup.has(placed.id)) return partLookup.get(placed.id);
    if (placed.barcode && partLookup.has(placed.barcode)) return partLookup.get(placed.barcode);
    return parts.find((p) => p.partName === placed.name);
  };

  const shopName = shop?.name?.trim() || "کاردو — بهینه‌ساز برش SmartCut";
  const customerName = order?.customerName || order?.customer?.fullName || "—";
  const projectTitle = order?.projectTitle || order?.productName || "پروژه صنایع چوب";
  const dateLabel = order?.createdAt ? faDate(order.createdAt) : faDate(new Date().toISOString());

  const flatSheets = React.useMemo(
    () =>
      plan.nestingResult.groups.flatMap((g) =>
        g.sheets.map((sheet) => ({ group: g, sheet })),
      ),
    [plan],
  );

  const totalPages = 2 + flatSheets.length;
  const pageWidthCss = orientation === "landscape" ? "297mm" : "210mm";
  const pageHeightCss = orientation === "landscape" ? "210mm" : "297mm";

  return (
    <div className={`sc-root ${bw ? "sc-bw" : ""}`} dir="rtl">
      <style jsx global>{`
        :root {
          color-scheme: light;
        }
        html,
        body {
          margin: 0;
          padding: 0;
          background: #e2e8f0;
          font-family: "Vazirmatn Variable", Tahoma, Arial, sans-serif;
        }
        .sc-root {
          color: #0f172a;
          font-family: "Vazirmatn Variable", Tahoma, Arial, sans-serif;
        }
        .sc-page {
          width: ${pageWidthCss};
          min-height: ${pageHeightCss};
          margin: 10px auto;
          background: #ffffff;
          padding: 6mm 8mm;
          box-shadow: 0 2px 10px rgba(15, 23, 42, 0.16);
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          box-sizing: border-box;
          page-break-after: always;
          break-after: page;
        }
        .sc-page:last-child {
          page-break-after: auto;
          break-after: auto;
        }
        .sc-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-bottom: 2px solid #0f172a;
          padding-bottom: 2mm;
          margin-bottom: 2.5mm;
          gap: 3mm;
        }
        .sc-title {
          font-size: 14px;
          font-weight: 800;
        }
        .sc-sub {
          font-size: 9.5px;
          color: #475569;
        }
        .sc-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 1.5mm;
        }
        .sc-pill {
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          border-radius: 999px;
          padding: 0.6mm 2.2mm;
          font-size: 8.5px;
          font-weight: 700;
        }
        .sc-kpi-grid {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 2.5mm;
          margin-bottom: 3mm;
        }
        .sc-kpi {
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          border-radius: 5px;
          padding: 2mm 2.5mm;
        }
        .sc-kpi-lbl {
          font-size: 8.5px;
          color: #475569;
          font-weight: 600;
        }
        .sc-kpi-val {
          font-size: 13px;
          font-weight: 800;
          font-family: Tahoma, Arial, sans-serif;
          margin-top: 0.8mm;
        }
        .sc-section-title {
          font-size: 11px;
          font-weight: 800;
          margin: 2.5mm 0 1.5mm;
          padding-bottom: 0.8mm;
          border-bottom: 1.5px solid #cbd5e1;
        }
        .sc-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 8.5px;
          margin-bottom: 2.5mm;
        }
        .sc-table th,
        .sc-table td {
          border: 1px solid #94a3b8;
          padding: 0.8mm 1.5mm;
          text-align: right;
          line-height: 1.3;
        }
        .sc-table th {
          background: #f1f5f9;
          font-weight: 800;
        }
        .sc-mono {
          font-family: Tahoma, Arial, sans-serif;
          direction: ltr;
          text-align: center !important;
          white-space: nowrap;
        }
        .sc-alert-danger {
          border: 2px solid #dc2626;
          background: #fef2f2;
          color: #7f1d1d;
          border-radius: 6px;
          padding: 2.5mm 3mm;
          margin-bottom: 2.5mm;
        }
        .sc-alert-warn {
          border: 1.5px solid #d97706;
          background: #fffbeb;
          color: #78350f;
          border-radius: 6px;
          padding: 2mm 3mm;
          margin-bottom: 2.5mm;
          font-size: 9px;
        }
        .sc-sheet-banner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: #f1f5f9;
          border: 1.2px solid #0f172a;
          border-radius: 4px;
          padding: 1.2mm 3mm;
          font-size: 10px;
          font-weight: 800;
          margin-bottom: 2mm;
        }
        .sc-svg-wrap {
          width: 100%;
          display: flex;
          justify-content: center;
          margin-bottom: 2mm;
        }
        .sc-svg {
          width: 100%;
          max-height: ${orientation === "landscape" ? "96mm" : "130mm"};
          display: block;
        }
        .sc-footer {
          display: flex;
          justify-content: space-between;
          border-top: 1px solid #cbd5e1;
          padding-top: 1.2mm;
          font-size: 8px;
          color: #475569;
          margin-top: 2mm;
        }
        .sc-two-col {
          display: grid;
          grid-template-columns: ${orientation === "landscape" ? "1.6fr 1fr" : "1fr"};
          gap: 2.5mm;
          align-items: start;
        }
        @page {
          size: A4 ${orientation};
          margin: 0;
        }
        @media print {
          html,
          body {
            background: #ffffff !important;
          }
          .no-print {
            display: none !important;
          }
          .sc-page {
            margin: 0 !important;
            box-shadow: none !important;
            width: ${pageWidthCss} !important;
            min-height: ${pageHeightCss} !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      {/* صفحه ۱: خلاصه اجرایی اسمارت‌کات */}
      <div className="sc-page">
        <div>
          <div className="sc-header">
            <div>
              <div className="sc-title">
                نقشه هوشمند برش ورق (SmartCut) — {shopName}
              </div>
              <div className="sc-sub">
                کارفرما: <strong>{customerName}</strong> • پروژه: <strong>{projectTitle}</strong> • کد سفارش:{" "}
                <strong dir="ltr">{order?.code || "—"}</strong> • تاریخ: {dateLabel}
              </div>
            </div>
            <div className="sc-pills">
              <span className="sc-pill">تیغ اره: {toFa(plan.appliedSawOptions.kerfMm)} mm</span>
              <span className="sc-pill">دوربُر: {toFa(plan.appliedSawOptions.trimMm)} mm</span>
              <span className="sc-pill">
                کسر نوار PVC: {plan.appliedSawOptions.deductPvc ? "فعال" : "غیرفعال"}
              </span>
              <span className="sc-pill">
                {plan.isFromLockedPlan ? "🔒 نقشه قفل‌شده" : plan.appliedSawOptions.sheetOverrideLabel}
              </span>
              <span className="sc-pill">{plan.fingerprint}</span>
            </div>
          </div>

          {plan.isPreliminary && (
            <div className="sc-alert-warn">
              توجه: این چیدمان از قطعات پیش‌نویس سفارش محاسبه شده و پس از نهایی‌شدن لیست برش، قابل به‌روزرسانی است.
            </div>
          )}

          {plan.unplacedParts.length > 0 && (
            <div className="sc-alert-danger">
              <div style={{ fontWeight: 800, fontSize: "11px", marginBottom: "1.5mm" }}>
                ⚠ هشدار بحرانی: {toFa(plan.totalUnplacedPieces)} قطعه ({toFa(plan.unplacedParts.length)} ردیف) روی ابعاد ورق فعلی جا نشدند!
              </div>
              <table className="sc-table" style={{ marginBottom: 0 }}>
                <thead>
                  <tr>
                    <th>متریال</th>
                    <th>نام قطعه</th>
                    <th>ابعاد برش (mm)</th>
                    <th>تعداد</th>
                    <th>علت عدم جاگذاری</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.unplacedParts.map((u, i) => (
                    <tr key={i}>
                      <td>{u.materialName}</td>
                      <td>{u.item.part.name}</td>
                      <td className="sc-mono">
                        {u.item.part.width} × {u.item.part.height ?? u.item.part.length ?? 0}
                      </td>
                      <td className="sc-mono">{u.item.part.count || u.item.part.quantity || 1}</td>
                      <td>{u.item.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="sc-kpi-grid">
            <div className="sc-kpi">
              <div className="sc-kpi-lbl">کل ورق‌ها (نو / پرتی انبار)</div>
              <div className="sc-kpi-val">
                {toFa(plan.nestingResult.grandTotalSheets)} ({toFa(plan.nestingResult.grandNewSheets)} /{" "}
                {toFa(plan.nestingResult.grandReusedOffcuts)})
              </div>
            </div>
            <div className="sc-kpi">
              <div className="sc-kpi-lbl">قطعات چیده‌شده از کل</div>
              <div className="sc-kpi-val">
                {toFa(plan.totalPlacedPieces)} از {toFa(plan.totalRequestedPieces)}
              </div>
            </div>
            <div className="sc-kpi">
              <div className="sc-kpi-lbl">راندمان کل چیدمان</div>
              <div className="sc-kpi-val">{toFa(plan.nestingResult.overallEfficiency)}%</div>
            </div>
            <div className="sc-kpi">
              <div className="sc-kpi-lbl">مساحت کل / مفید</div>
              <div className="sc-kpi-val" dir="ltr">
                {plan.nestingResult.grandUsedAreaM2} / {plan.nestingResult.grandTotalAreaM2} m²
              </div>
            </div>
            <div className="sc-kpi">
              <div className="sc-kpi-lbl">برش اره / نوار PVC</div>
              <div className="sc-kpi-val" dir="ltr">
                {plan.nestingResult.grandTotalCutMeters} m | {plan.pvcSummary.totalMeters.toFixed(1)} m
              </div>
            </div>
          </div>

          <div className="sc-section-title">۱. تفکیک مصرف ورق بر اساس متریال و ضخامت</div>
          <table className="sc-table">
            <thead>
              <tr>
                <th>متریال</th>
                <th>سایز ورق (mm)</th>
                <th>ورق نو</th>
                <th>پرتی بازیافتی</th>
                <th>قطعات چیده‌شده</th>
                <th>مساحت کل (m²)</th>
                <th>مفید (m²)</th>
                <th>پرت (m²)</th>
                <th>راندمان</th>
                <th>طول برش (m)</th>
              </tr>
            </thead>
            <tbody>
              {plan.nestingResult.groups.map((g) => {
                const firstSheet = g.sheets[0];
                return (
                  <tr key={g.groupKey}>
                    <td style={{ fontWeight: 700 }}>{g.materialName}</td>
                    <td className="sc-mono">
                      {firstSheet ? `${firstSheet.width}×${firstSheet.height}` : "—"}
                    </td>
                    <td className="sc-mono">{g.newSheetsCount}</td>
                    <td className="sc-mono">{g.reusedOffcutsCount}</td>
                    <td className="sc-mono">
                      {g.placedPartsCount} / {g.totalPartsCount}
                    </td>
                    <td className="sc-mono">{g.totalAreaM2}</td>
                    <td className="sc-mono">{g.usedAreaM2}</td>
                    <td className="sc-mono">{g.wasteAreaM2}</td>
                    <td className="sc-mono">{g.averageEfficiency}%</td>
                    <td className="sc-mono">{g.totalCutLengthMeters}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="sc-section-title">۲. متراژ دقیق نوار لبه PVC به تفکیک ضخامت</div>
          <table className="sc-table">
            <thead>
              <tr>
                <th>نوار ۰.۴ میل (m)</th>
                <th>نوار ۱ میل (m)</th>
                <th>نوار ۲ میل (m)</th>
                <th>سایر (m)</th>
                <th>جمع کل نوار PVC (متر طول)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="sc-mono">{plan.pvcSummary.byThicknessMm["0.4"].toFixed(2)}</td>
                <td className="sc-mono">{plan.pvcSummary.byThicknessMm["1"].toFixed(2)}</td>
                <td className="sc-mono">{plan.pvcSummary.byThicknessMm["2"].toFixed(2)}</td>
                <td className="sc-mono">{plan.pvcSummary.byThicknessMm.other.toFixed(2)}</td>
                <td className="sc-mono" style={{ fontWeight: 800 }}>
                  {plan.pvcSummary.totalMeters.toFixed(2)} m
                </td>
              </tr>
            </tbody>
          </table>

          {plan.nonSheetParts.length > 0 && (
            <>
              <div className="sc-section-title">۳. اقلام غیرورقی (مستثنی از برش ورق MDF)</div>
              <table className="sc-table">
                <thead>
                  <tr>
                    <th>نام قطعه</th>
                    <th>متریال</th>
                    <th>ابعاد تمام‌شده (mm)</th>
                    <th>تعداد</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.nonSheetParts.map((p) => (
                    <tr key={p.id}>
                      <td>{p.partName}</td>
                      <td>{p.materialName}</td>
                      <td className="sc-mono">
                        {p.finishedLengthMm} × {p.finishedWidthMm}
                      </td>
                      <td className="sc-mono">{p.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>

        <div className="sc-footer">
          <span>
            انطباق شمارش قطعات: {plan.isReconciled ? "✓ تایید شده (۱۰۰٪ منطبق)" : "⚠ نیازمند بازبینی"} • رنگ‌نوار:{" "}
            {bw ? "خط‌چین مشکی" : "نارنجی روی لبه"}
          </span>
          <span>
            صفحه ۱ از {toFa(totalPages)} | {plan.fingerprint}
          </span>
        </div>
      </div>

      {/* یک صفحه کامل A4 برای هر ورق */}
      {flatSheets.map(({ group, sheet }, idx) => {
        const pageNo = idx + 2;
        const wastePct = Math.max(0, 100 - sheet.efficiency).toFixed(1);
        return (
          <div key={`${group.groupKey}-${sheet.sheetNumber}-${idx}`} className="sc-page">
            <div>
              <div className="sc-sheet-banner">
                <span>
                  ورق {toFa(idx + 1)} از {toFa(flatSheets.length)} ({sheet.isOffcut ? `♻ ${sheet.sheetNumber}` : `شماره ${toFa(sheet.sheetNumber)}`}) — {group.materialName}
                </span>
                <span className="sc-mono">
                  {sheet.width}×{sheet.height} mm | Kerf {sheet.kerf} | Trim {sheet.trim} | {sheet.parts.length} pcs | راندمان {sheet.efficiency}% | پرت {wastePct}%
                </span>
              </div>

              <div className="sc-svg-wrap">
                <SmartCutSheetSvg
                  sheet={sheet}
                  bw={bw}
                  includeNumberedCutLines={includeNumberedCutLines}
                  patternId={`hatch-sc-${idx}`}
                />
              </div>

              <div className={includeCuttingSequence && sheet.cuttingSequence?.length ? "sc-two-col" : ""}>
                <div>
                  <div className="sc-section-title" style={{ marginTop: 0 }}>
                    قطعات روی این ورق ({toFa(sheet.parts.length)} عدد)
                  </div>
                  <table className="sc-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>نام قطعه / یونیت</th>
                        <th>نهایی (mm)</th>
                        <th>برش خالص (mm)</th>
                        <th>نوار PVC</th>
                        <th>عملیات</th>
                        <th>چرخش</th>
                        <th>بارکد</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.parts.map((p, pIdx) => {
                        const norm = findNormPart(p);
                        const finW = Math.round(norm?.finishedWidthMm ?? p.finishedWidth ?? p.width);
                        const finL = Math.round(norm?.finishedLengthMm ?? p.finishedHeight ?? p.height);
                        const opsTags = [
                          norm?.hasBackGroove ? "ش" : "",
                          norm?.hasMiter45 ? (norm.miterSideCount >= 2 ? "ف ف" : "ف") : "",
                        ]
                          .filter(Boolean)
                          .join(" ");

                        return (
                          <tr key={`${p.id}-${pIdx}`}>
                            <td className="sc-mono">{pIdx + 1}</td>
                            <td>
                              <strong>{p.name}</strong>
                              {norm?.unitName ? ` (${norm.unitName})` : ""}
                            </td>
                            <td className="sc-mono">
                              {finL}×{finW}
                            </td>
                            <td className="sc-mono" style={{ fontWeight: 800 }}>
                              {Math.round(p.height)}×{Math.round(p.width)}
                            </td>
                            <td>{formatEdgeSummary(norm, p)}</td>
                            <td className="sc-mono">{opsTags || "—"}</td>
                            <td className="sc-mono">{p.rotated ? "۹۰° ↻" : "خیر"}</td>
                            <td className="sc-mono">{p.barcode || norm?.barcode || "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {includeCuttingSequence && sheet.cuttingSequence && sheet.cuttingSequence.length > 0 && (
                  <div>
                    <div className="sc-section-title" style={{ marginTop: 0 }}>
                      دنباله گونیا ({toFa(sheet.cuttingSequence.length)} برش)
                    </div>
                    <table className="sc-table">
                      <thead>
                        <tr>
                          <th>گام</th>
                          <th>جهت</th>
                          <th>گونیا (mm)</th>
                          <th>طول (mm)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sheet.cuttingSequence.slice(0, 18).map((c) => (
                          <tr key={c.stepNumber}>
                            <td className="sc-mono">{c.stepNumber}</td>
                            <td>{c.orientation === "H" ? "افقی" : "عمودی"}</td>
                            <td className="sc-mono" style={{ fontWeight: 800 }}>
                              {Math.round(c.fenceSettingMm)}
                            </td>
                            <td className="sc-mono">{Math.round(c.cutLengthMm)}</td>
                          </tr>
                        ))}
                        {sheet.cuttingSequence.length > 18 && (
                          <tr>
                            <td colSpan={4} style={{ textAlign: "center", color: "#475569" }}>
                              + {toFa(sheet.cuttingSequence.length - 18)} برش جزئی تکمیلی روی نقشه
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="sc-footer">
              <span>
                کد سفارش: {order?.code || "—"} • {customerName}
              </span>
              <span>
                صفحه {toFa(pageNo)} از {toFa(totalPages)} | {plan.fingerprint}
              </span>
            </div>
          </div>
        );
      })}

      {/* صفحه پایانی: لیست مرجع کل قطعات و پرتی‌های قابل بازیافت */}
      <div className="sc-page">
        <div>
          <div className="sc-header">
            <div>
              <div className="sc-title">لیست مرجع کل برش و انبار پرتی‌ها — {order?.code || "—"}</div>
              <div className="sc-sub">
                مقایسه دقیق ابعاد تمام‌شده (مبنای مونتاژ) و ابعاد برش خالص اره (پس از کسر ضخامت نوار PVC)
              </div>
            </div>
            <div className="sc-pills">
              <span className="sc-pill">{plan.fingerprint}</span>
            </div>
          </div>

          <div className="sc-section-title">۱. جدول تجمیعی تمام قطعات برش‌خور</div>
          <table className="sc-table">
            <thead>
              <tr>
                <th>#</th>
                <th>یونیت / قطعه</th>
                <th>متریال</th>
                <th>ضخامت</th>
                <th>ابعاد نهایی (mm)</th>
                <th>ابعاد برش اره (mm)</th>
                <th>تعداد</th>
                <th>نوار PVC</th>
                <th>رگه</th>
                <th>شیار/فارسی</th>
              </tr>
            </thead>
            <tbody>
              {plan.sheetNestableParts.map((p, idx) => (
                <tr key={p.id}>
                  <td className="sc-mono">{idx + 1}</td>
                  <td>
                    {p.unitName ? `${p.unitName} — ` : ""}
                    <strong>{p.partName}</strong>
                  </td>
                  <td>{p.materialName}</td>
                  <td className="sc-mono">{p.thicknessMm}</td>
                  <td className="sc-mono">
                    {p.finishedLengthMm} × {p.finishedWidthMm}
                  </td>
                  <td className="sc-mono" style={{ fontWeight: 800 }}>
                    {p.cutLengthMm} × {p.cutWidthMm}
                  </td>
                  <td className="sc-mono">{p.quantity}</td>
                  <td>{formatEdgeSummary(p)}</td>
                  <td>
                    {p.grain === "VERTICAL"
                      ? "طولی"
                      : p.grain === "HORIZONTAL"
                        ? "عرضی"
                        : "آزاد"}
                  </td>
                  <td className="sc-mono">
                    {[p.hasBackGroove ? "ش" : "", p.hasMiter45 ? "ف" : ""]
                      .filter(Boolean)
                      .join(" ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="sc-section-title">۲. پرتی‌های قابل بازیافت برای انبار کارگاه</div>
          <table className="sc-table">
            <thead>
              <tr>
                <th>ورق</th>
                <th>متریال</th>
                <th>عرض (mm)</th>
                <th>طول (mm)</th>
                <th>مساحت (m²)</th>
                <th>وضعیت پیشنهادی</th>
              </tr>
            </thead>
            <tbody>
              {flatSheets.flatMap(({ group, sheet }, sIdx) =>
                (sheet.reusableOffcuts || []).map((o, oIdx) => (
                  <tr key={`re-${sIdx}-${oIdx}`}>
                    <td className="sc-mono">#{sIdx + 1}</td>
                    <td>{group.materialName}</td>
                    <td className="sc-mono">{Math.round(o.width)}</td>
                    <td className="sc-mono">{Math.round(o.height)}</td>
                    <td className="sc-mono">{((o.width * o.height) / 1_000_000).toFixed(3)}</td>
                    <td>♻ ذخیره با لیبل در قفسه پرتی</td>
                  </tr>
                )),
              )}
              {flatSheets.every(({ sheet }) => !(sheet.reusableOffcuts?.length)) && (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", color: "#64748b" }}>
                    پرتی قابل بازیافت بزرگی باقی نمانده است (مصرف بهینه).
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="sc-footer">
          <span>سند رسمی SmartCut کاردو • واحد تمام ابعاد: میلی‌متر (mm)</span>
          <span>
            صفحه {toFa(totalPages)} از {toFa(totalPages)} | {plan.fingerprint}
          </span>
        </div>
      </div>
    </div>
  );
}
