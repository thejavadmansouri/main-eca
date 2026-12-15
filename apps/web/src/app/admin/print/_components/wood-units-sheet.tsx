"use client";

import * as React from "react";
import { faDate, toFa } from "@/lib/format";
import { calculateHardwarePackage } from "@/lib/kardo-ai/kardo-ai-engine";
import {
  auditOrderCutlist,
  buildUnitSheetCards,
  computeCutlistFingerprint,
  computePvcTapeSummary,
  formatWorkshopDim,
  normalizeOrderPartsForPdf,
  paginateUnitCards,
  renderUnitIsometricSvg,
  resolveOrderSmartCutPlan,
  type NormalizedOrderPart,
  type UnitCardModel,
} from "@/lib/wood-pdf";
import type { ShopSettings } from "@/lib/types";

export interface WoodUnitsSheetProps {
  order: any;
  shop?: Partial<ShopSettings> | null;
  dimUnit?: "cm" | "mm";
  showCutDims?: boolean;
}

function DimSpan({
  val,
  edgeCount,
}: {
  val: string;
  edgeCount: 0 | 1 | 2;
}) {
  const style: React.CSSProperties | undefined =
    edgeCount === 2
      ? { borderBottom: "3.5px double #000", paddingBottom: "0.5px" }
      : edgeCount === 1
        ? { borderBottom: "1.5px solid #000", paddingBottom: "0.5px" }
        : undefined;

  return (
    <span className="dim-num" style={style}>
      {val}
    </span>
  );
}

function PartDimCell({
  part,
  dimUnit,
  showCutDims,
}: {
  part: NormalizedOrderPart;
  dimUnit: "cm" | "mm";
  showCutDims: boolean;
}) {
  const lStr = formatWorkshopDim(part.finishedLengthMm, dimUnit);
  const wStr = formatWorkshopDim(part.finishedWidthMm, dimUnit);
  const hasDeduction =
    part.cutLengthMm !== part.finishedLengthMm || part.cutWidthMm !== part.finishedWidthMm;

  return (
    <div className="dim-cell">
      <div className="dim-main" dir="ltr">
        <DimSpan val={lStr} edgeCount={part.lengthEdgeCount} />
        <span className="dim-sep"> * </span>
        <DimSpan val={wStr} edgeCount={part.widthEdgeCount} />
      </div>
      {showCutDims && hasDeduction && (
        <div className="dim-cut" dir="ltr">
          برش: {formatWorkshopDim(part.cutLengthMm, dimUnit)} ×{" "}
          {formatWorkshopDim(part.cutWidthMm, dimUnit)}
        </div>
      )}
    </div>
  );
}

function UnitCardBlock({
  unit,
  dimUnit,
  showCutDims,
}: {
  unit: UnitCardModel;
  dimUnit: "cm" | "mm";
  showCutDims: boolean;
}) {
  const isoSvg = React.useMemo(
    () => renderUnitIsometricSvg(unit, dimUnit),
    [unit, dimUnit],
  );

  // پر کردن ردیف‌های خالی برای حفظ ساختار جدول منظم کارگاهی (حداقل ۸ ردیف بدنه، ۵ ردیف درب/نما)
  const minCarcassRows = 9;
  const carcassPad = Math.max(0, minCarcassRows - unit.carcassRows.length);
  const minFrontRows = 7;
  const frontPad = Math.max(0, minFrontRows - unit.frontRows.length);
  const minBackRows = 2;
  const backPad = Math.max(0, minBackRows - unit.backRows.length);

  return (
    <div className="unit-block">
      {/* ردیف متادیتای بالای یونیت */}
      <div className="unit-meta-row">
        <div className="meta-box meta-qty">
          <span className="meta-lbl">تعداد یونیت</span>
          <span className="meta-val">{toFa(unit.unitQuantity)}</span>
        </div>
        <div className="meta-box meta-num">
          <span className="meta-lbl">شماره یونیت</span>
          <span className="meta-val">{unit.unitNumberLabel}</span>
          <span className="meta-sub" title={unit.unitTitle}>
            {unit.unitTitle}
          </span>
        </div>
        <div className="meta-box meta-mat">
          <span className="meta-lbl">بدنه:</span>
          <span className="meta-mat-val">{unit.carcassMaterialLabel}</span>
        </div>
        <div className="meta-box meta-back-mat">
          <span className="meta-lbl">سه میل:</span>
          <span className="meta-mat-val">{unit.backMaterialLabel}</span>
        </div>
      </div>

      {(unit.assemblyGroupId || unit.miterTimingBadgeFa) && (
        <div className="column-group-bar" data-testid={`pdf-unit-group-bar-${unit.id}`}>
          {unit.assemblyGroupId && (
            <span className="badge-mark">گروه مونتاژ: {unit.assemblyGroupId}</span>
          )}
          {unit.miterTimingBadgeFa && (
            <span className="badge-mark" title={unit.miterTiming ?? ""}>
              {unit.miterTimingBadgeFa}
              {unit.miterTiming === "AFTER_COATING" ? " (MITER_AFTER_COATING)" : ""}
            </span>
          )}
        </div>
      )}

      {/* بدنه ۳ ستونه یونیت */}
      <div className="unit-grid">
        {/* ستون چپ (در RTL آخرین ستون، اما در طراحی چپ جدول‌ها): نقشه ایزومتریک + توضیحات */}
        <div className="unit-drawing-col">
          <div
            className="iso-box"
            dangerouslySetInnerHTML={{ __html: isoSvg }}
          />
          <div className="notes-box">
            <span className="notes-lbl">توضیحات:</span>
            <span className="notes-txt">
              {unit.notes.length > 0 ? unit.notes.join(" | ") : "—"}
            </span>
          </div>
        </div>

        {/* ستون وسط: قطعات بدنه */}
        <div className="unit-table-col">
          <table className="wh-table">
            <thead>
              <tr>
                <th className="col-chk">check</th>
                <th className="col-role">قطعه</th>
                <th className="col-dim">ابعاد ({dimUnit === "cm" ? "cm" : "mm"})</th>
                <th className="col-qty">تعداد</th>
              </tr>
            </thead>
            <tbody>
              {unit.carcassRows.map((row) => (
                <tr key={row.part.id}>
                  <td className="col-chk">
                    <span className="chk-circle" />
                  </td>
                  <td className="col-role">
                    <div className="role-wrap">
                      <span>{row.roleLabel}</span>
                      <span className="role-badges">
                        {row.part.hasBackGroove && (
                          <span className="badge-mark" title="شیار فیبر پشت">
                            ش
                          </span>
                        )}
                        {row.part.hasMiter45 && (
                          <span className="badge-mark" title="فارسی‌بر ۴۵ درجه">
                            {row.part.miterEdgeTagFa ?? (row.part.miterSideCount >= 2 ? "۲ طول" : "۱ طول")}
                          </span>
                        )}
                        {row.part.surfaceElementTags?.map((tag, tagIdx) => (
                          <span key={tagIdx} className="badge-mark" title={tag}>
                            {tag}
                          </span>
                        ))}
                      </span>
                    </div>
                  </td>
                  <td className="col-dim">
                    <PartDimCell
                      part={row.part}
                      dimUnit={dimUnit}
                      showCutDims={showCutDims}
                    />
                  </td>
                  <td className="col-qty">{toFa(row.part.quantity)}</td>
                </tr>
              ))}
              {Array.from({ length: carcassPad }).map((_, idx) => (
                <tr key={`cpad-${idx}`} className="empty-row">
                  <td className="col-chk">
                    <span className="chk-circle" />
                  </td>
                  <td className="col-role">&nbsp;</td>
                  <td className="col-dim">&nbsp;</td>
                  <td className="col-qty">&nbsp;</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ستون راست (در طراحی): پشت سه‌میل + درب و نما */}
        <div className="unit-right-col">
          <table className="wh-table">
            <thead>
              <tr>
                <th className="col-chk">check</th>
                <th className="col-role">پشت / سه‌میل</th>
                <th className="col-dim">ابعاد</th>
                <th className="col-qty">تعداد</th>
              </tr>
            </thead>
            <tbody>
              {unit.backRows.map((row) => (
                <tr key={row.part.id}>
                  <td className="col-chk">
                    <span className="chk-circle" />
                  </td>
                  <td className="col-role">{row.roleLabel}</td>
                  <td className="col-dim">
                    <PartDimCell
                      part={row.part}
                      dimUnit={dimUnit}
                      showCutDims={false}
                    />
                  </td>
                  <td className="col-qty">{toFa(row.part.quantity)}</td>
                </tr>
              ))}
              {Array.from({ length: backPad }).map((_, idx) => (
                <tr key={`bpad-${idx}`} className="empty-row">
                  <td className="col-chk">
                    <span className="chk-circle" />
                  </td>
                  <td className="col-role">&nbsp;</td>
                  <td className="col-dim">&nbsp;</td>
                  <td className="col-qty">&nbsp;</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="front-banner">
            <span>درب و نما:</span>
            <span className="front-mat">{unit.frontMaterialLabel}</span>
          </div>

          <table className="wh-table">
            <thead>
              <tr>
                <th className="col-chk">check</th>
                <th className="col-role">درب / نما</th>
                <th className="col-dim">ابعاد</th>
                <th className="col-qty">تعداد</th>
              </tr>
            </thead>
            <tbody>
              {unit.frontRows.map((row) => (
                <tr key={row.part.id}>
                  <td className="col-chk">
                    <span className="chk-circle" />
                  </td>
                  <td className="col-role">
                    <div className="role-wrap">
                      <span>{row.roleLabel}</span>
                      <span className="role-badges">
                        {row.part.hasMiter45 && (
                          <span className="badge-mark" title="فارسی‌بر ۴۵ درجه">
                            {row.part.miterEdgeTagFa ?? (row.part.miterSideCount >= 2 ? "۲ طول" : "۱ طول")}
                          </span>
                        )}
                        {row.part.miterTimingBadgeFa && !unit.miterTimingBadgeFa && (
                          <span className="badge-mark">{row.part.miterTimingBadgeFa}</span>
                        )}
                        {row.part.surfaceElementTags?.map((tag, tagIdx) => (
                          <span key={tagIdx} className="badge-mark" title={tag}>
                            {tag}
                          </span>
                        ))}
                        {row.part.hasBackGroove && (
                          <span className="badge-mark">ش</span>
                        )}
                      </span>
                    </div>
                  </td>
                  <td className="col-dim">
                    <PartDimCell
                      part={row.part}
                      dimUnit={dimUnit}
                      showCutDims={showCutDims}
                    />
                  </td>
                  <td className="col-qty">{toFa(row.part.quantity)}</td>
                </tr>
              ))}
              {Array.from({ length: frontPad }).map((_, idx) => (
                <tr key={`fpad-${idx}`} className="empty-row">
                  <td className="col-chk">
                    <span className="chk-circle" />
                  </td>
                  <td className="col-role">&nbsp;</td>
                  <td className="col-dim">&nbsp;</td>
                  <td className="col-qty">&nbsp;</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {unit.isColumnCard && unit.aggregatedCutlist && unit.aggregatedCutlist.length > 0 && (
        <div className="agg-cutlist-box" data-testid={`pdf-unit-agg-cutlist-${unit.id}`}>
          <div className="agg-cutlist-title">لیست برش تجمیعی ستون (برش واقعی):</div>
          <div className="agg-cutlist-items">
            {unit.aggregatedCutlist.map((agg) => (
              <span key={agg.key} className="badge-mark">
                {agg.partName}: {formatWorkshopDim(agg.cutLengthMm, dimUnit)}×
                {formatWorkshopDim(agg.cutWidthMm, dimUnit)} ({toFa(agg.quantity)} عدد)
                {agg.miterEdgeTagFa ? ` · ${agg.miterEdgeTagFa}` : ""}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function WoodUnitsSheet({
  order,
  shop,
  dimUnit = "cm",
  showCutDims = false,
}: WoodUnitsSheetProps) {
  const parts = React.useMemo(
    () => normalizeOrderPartsForPdf(order, undefined, true),
    [order],
  );
  const unitCards = React.useMemo(() => buildUnitSheetCards(parts), [parts]);
  const pages = React.useMemo(() => paginateUnitCards(unitCards, 2), [unitCards]);
  const smartCutPlan = React.useMemo(
    () => resolveOrderSmartCutPlan(order, parts),
    [order, parts],
  );
  const pvcSummary = React.useMemo(() => computePvcTapeSummary(parts), [parts]);
  const fingerprint = React.useMemo(() => computeCutlistFingerprint(parts), [parts]);
  const auditIssues = React.useMemo(
    () => auditOrderCutlist(parts, unitCards, smartCutPlan),
    [parts, unitCards, smartCutPlan],
  );
  const hardwareList = React.useMemo(
    () => calculateHardwarePackage(parts.map((p) => p.rawPart)),
    [parts],
  );

  // تجمیع مساحت خالص به تفکیک متریال
  const materialTotals = React.useMemo(() => {
    const map = new Map<
      string,
      {
        materialName: string;
        thicknessMm: number;
        rowsCount: number;
        piecesCount: number;
        netAreaM2: number;
        sheetsNeeded: number;
      }
    >();

    for (const p of parts) {
      const key = `${p.materialId}::${p.materialName}::${p.thicknessMm}`;
      const existing = map.get(key);
      const areaM2 = (p.finishedLengthMm * p.finishedWidthMm * p.quantity) / 1_000_000;
      if (existing) {
        existing.rowsCount += 1;
        existing.piecesCount += p.quantity;
        existing.netAreaM2 += areaM2;
      } else {
        map.set(key, {
          materialName: p.materialName,
          thicknessMm: p.thicknessMm,
          rowsCount: 1,
          piecesCount: p.quantity,
          netAreaM2: areaM2,
          sheetsNeeded: 0,
        });
      }
    }

    for (const grp of smartCutPlan.nestingResult.groups) {
      const target = Array.from(map.values()).find(
        (m) => m.materialName === grp.materialName || grp.materialName.includes(m.materialName),
      );
      if (target) {
        target.sheetsNeeded += grp.totalSheetsCount;
      }
    }

    return Array.from(map.values());
  }, [parts, smartCutPlan]);

  const shopName = shop?.name?.trim() || "کاردو — کارگاه صنایع چوب";
  const shopPhone = shop?.phone?.trim() || "";
  const customerName = order?.customerName || order?.customer?.fullName || "—";
  const projectTitle = order?.projectTitle || order?.productName || "پروژه صنایع چوب";
  const dateLabel = order?.createdAt ? faDate(order.createdAt) : faDate(new Date().toISOString());
  const totalPagesCount = pages.length + 1;

  return (
    <div className="wh-root" dir="rtl">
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
        .wh-root {
          color: #000;
          font-family: "Vazirmatn Variable", Tahoma, Arial, sans-serif;
        }
        .wh-page {
          width: 210mm;
          min-height: 297mm;
          margin: 10px auto;
          background: #ffffff;
          padding: 6mm 7mm;
          box-shadow: 0 2px 10px rgba(15, 23, 42, 0.16);
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          box-sizing: border-box;
          page-break-after: always;
          break-after: page;
        }
        .wh-page:last-child {
          page-break-after: auto;
          break-after: auto;
        }
        .wh-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          border: 1.5px solid #000;
          border-radius: 6px;
          padding: 2mm 3.5mm;
          margin-bottom: 2.5mm;
          gap: 3mm;
        }
        .wh-brand {
          display: flex;
          flex-direction: column;
          min-width: 40mm;
        }
        .wh-brand-name {
          font-size: 13px;
          font-weight: 800;
          letter-spacing: -0.2px;
        }
        .wh-brand-sub {
          font-size: 9px;
          color: #334155;
        }
        .wh-page-badge {
          width: 9mm;
          height: 9mm;
          border-radius: 999px;
          border: 2px dotted #000;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 12px;
          font-weight: 800;
          flex-shrink: 0;
        }
        .wh-client-box {
          flex: 1;
          border: 1px solid #334155;
          border-radius: 4px;
          padding: 1.2mm 2.5mm;
          font-size: 10px;
          font-weight: 700;
          text-align: center;
        }
        .wh-date-box {
          border: 1px solid #334155;
          border-radius: 4px;
          padding: 1.2mm 2.5mm;
          font-size: 9.5px;
          text-align: center;
          min-width: 34mm;
        }
        .wh-cards-wrap {
          flex: 1;
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          gap: 2.5mm;
        }
        .wh-hatch-sep {
          height: 4mm;
          border-top: 1px solid #000;
          border-bottom: 1px solid #000;
          background: repeating-linear-gradient(
            -45deg,
            #ffffff,
            #ffffff 3px,
            #475569 3px,
            #475569 4.2px
          );
          margin: 1mm 0;
        }
        .unit-block {
          border: 1.5px solid #000;
          border-radius: 4px;
          padding: 2mm;
          background: #fff;
        }
        .unit-meta-row {
          display: grid;
          grid-template-columns: 24mm 42mm 1fr 48mm;
          gap: 1.5mm;
          margin-bottom: 1.8mm;
        }
        .meta-box {
          border: 1.2px solid #000;
          border-radius: 3px;
          padding: 0.8mm 1.8mm;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1.5mm;
          font-size: 9.5px;
          min-width: 0;
        }
        .meta-lbl {
          font-weight: 700;
          white-space: nowrap;
        }
        .meta-val {
          font-weight: 800;
          font-size: 11px;
        }
        .meta-sub {
          font-size: 8.5px;
          color: #334155;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .meta-mat-val {
          font-weight: 700;
          font-size: 9px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .unit-grid {
          display: grid;
          grid-template-columns: 58mm 1fr 64mm;
          gap: 1.8mm;
          align-items: stretch;
        }
        .unit-drawing-col {
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          border: 1.2px solid #000;
          border-radius: 3px;
          padding: 1mm;
        }
        .iso-box {
          width: 100%;
          height: 76mm;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }
        .notes-box {
          border-top: 1px solid #000;
          padding-top: 1mm;
          font-size: 8.5px;
          line-height: 1.35;
          min-height: 8mm;
        }
        .notes-lbl {
          font-weight: 800;
          margin-left: 3px;
        }
        .unit-table-col,
        .unit-right-col {
          display: flex;
          flex-direction: column;
          gap: 1.2mm;
        }
        .wh-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 9px;
        }
        .wh-table th,
        .wh-table td {
          border: 1px solid #000;
          padding: 0.7mm 1mm;
          text-align: center;
          vertical-align: middle;
          line-height: 1.25;
        }
        .wh-table th {
          background: #f1f5f9;
          font-weight: 800;
          font-size: 8.5px;
        }
        .col-chk {
          width: 7mm;
        }
        .col-role {
          text-align: right !important;
          font-weight: 700;
        }
        .col-dim {
          width: 27mm;
          font-family: Tahoma, Arial, sans-serif;
        }
        .col-qty {
          width: 9mm;
          font-weight: 800;
        }
        .chk-circle {
          display: inline-block;
          width: 3.3mm;
          height: 3.3mm;
          border: 1.2px solid #000;
          border-radius: 999px;
          vertical-align: middle;
        }
        .role-wrap {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 2px;
          flex-wrap: wrap;
        }
        .role-badges {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          flex-wrap: wrap;
        }
        .column-group-bar {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 2mm;
          margin-bottom: 1.4mm;
        }
        .agg-cutlist-box {
          margin-top: 1.4mm;
          border-top: 1px dashed #94a3b8;
          padding-top: 1mm;
          font-size: 8px;
        }
        .agg-cutlist-title {
          font-weight: 800;
          margin-bottom: 0.6mm;
        }
        .agg-cutlist-items {
          display: flex;
          flex-wrap: wrap;
          gap: 1.2mm;
        }
        .badge-mark {
          display: inline-block;
          border: 1px solid #000;
          border-radius: 2px;
          padding: 0 2px;
          font-size: 7.5px;
          font-weight: 800;
          background: #f8fafc;
        }
        .dim-cell {
          display: flex;
          flex-direction: column;
          align-items: center;
        }
        .dim-main {
          font-size: 10px;
          font-weight: 700;
          white-space: nowrap;
        }
        .dim-cut {
          font-size: 7.5px;
          color: #475569;
          margin-top: 0.3mm;
        }
        .front-banner {
          border: 1.2px solid #000;
          background: #f1f5f9;
          padding: 0.7mm 1.5mm;
          font-size: 8.5px;
          font-weight: 800;
          display: flex;
          justify-content: space-between;
          gap: 2mm;
        }
        .front-mat {
          font-weight: 700;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .wh-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-top: 1px solid #94a3b8;
          padding-top: 1.5mm;
          margin-top: 2mm;
          font-size: 8px;
          color: #334155;
        }
        .summary-section {
          border: 1.2px solid #000;
          border-radius: 4px;
          padding: 2.5mm 3mm;
          margin-bottom: 2.5mm;
        }
        .summary-title {
          font-size: 11px;
          font-weight: 800;
          margin-bottom: 1.5mm;
          border-bottom: 1px solid #cbd5e1;
          padding-bottom: 1mm;
        }
        .audit-ok {
          border: 1.5px solid #16a34a;
          background: #f0fdf4;
          color: #14532d;
          padding: 2mm 3mm;
          border-radius: 4px;
          font-size: 9.5px;
          font-weight: 700;
        }
        .audit-item {
          border: 1px solid #dc2626;
          background: #fef2f2;
          color: #7f1d1d;
          padding: 1.5mm 2.5mm;
          border-radius: 4px;
          font-size: 9px;
          margin-bottom: 1mm;
        }
        .audit-item.warn {
          border-color: #d97706;
          background: #fffbeb;
          color: #78350f;
        }
        .sign-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 3mm;
          margin-top: 3mm;
        }
        .sign-box {
          border: 1px solid #000;
          border-radius: 3px;
          padding: 2mm;
          min-height: 16mm;
          font-size: 8.5px;
          font-weight: 700;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
        }
        @page {
          size: A4 portrait;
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
          .wh-page {
            margin: 0 !important;
            box-shadow: none !important;
            width: 210mm !important;
            min-height: 297mm !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      {pages.length === 0 ? (
        <div className="wh-page">
          <div className="wh-header">
            <div className="wh-brand">
              <span className="wh-brand-name">{shopName}</span>
              {shopPhone && <span className="wh-brand-sub">{toFa(shopPhone)}</span>}
            </div>
            <div className="wh-client-box">
              کارفرما: {customerName} — {projectTitle} ({order?.code || "—"})
            </div>
            <div className="wh-date-box">{dateLabel}</div>
          </div>
          <div className="summary-section" style={{ textAlign: "center", padding: "20mm" }}>
            هنوز هیچ قطعه یا لیست برشی برای این سفارش ثبت نشده است.
          </div>
          <div className="wh-footer">
            <span>{fingerprint}</span>
            <span>واحد: {dimUnit === "cm" ? "سانتی‌متر" : "میلی‌متر"}</span>
          </div>
        </div>
      ) : (
        pages.map((pair, pageIdx) => (
          <div key={`page-${pageIdx}`} className="wh-page">
            <div>
              <div className="wh-header">
                <div className="wh-brand">
                  <span className="wh-brand-name">{shopName}</span>
                  {shopPhone && <span className="wh-brand-sub">تلفن: {toFa(shopPhone)}</span>}
                </div>
                <div className="wh-page-badge">{toFa(pageIdx + 1)}</div>
                <div className="wh-client-box">
                  کارفرما: {customerName} — {projectTitle} | کد: {order?.code || "—"}
                </div>
                <div className="wh-date-box">
                  <div>{dateLabel}</div>
                  <div style={{ fontSize: "8px", color: "#475569" }}>
                    واحد: {dimUnit === "cm" ? "سانتی‌متر" : "میلی‌متر"}
                  </div>
                </div>
              </div>

              <div className="wh-cards-wrap">
                {pair[0] && (
                  <UnitCardBlock
                    unit={pair[0]}
                    dimUnit={dimUnit}
                    showCutDims={showCutDims}
                  />
                )}
                {pair.length > 1 && (
                  <>
                    <div className="wh-hatch-sep" />
                    <UnitCardBlock
                      unit={pair[1]}
                      dimUnit={dimUnit}
                      showCutDims={showCutDims}
                    />
                  </>
                )}
              </div>
            </div>

            <div className="wh-footer">
              <span>
                راهنما: خط زیر عدد (— = ۱ لبه نوار | ═ = ۲ لبه نوار) • ش = شیار • ف = فارسی‌بر ۴۵° • ف ف = دو طرف فارسی
              </span>
              <span>
                صفحه {toFa(pageIdx + 1)} از {toFa(totalPagesCount)} | {fingerprint}
              </span>
            </div>
          </div>
        ))
      )}

      {/* صفحه پایانی: جمع‌بندی متریال، نوار PVC، یراق‌آلات و ممیزی فنی */}
      <div className="wh-page">
        <div>
          <div className="wh-header">
            <div className="wh-brand">
              <span className="wh-brand-name">{shopName}</span>
              <span className="wh-brand-sub">برگه جمع‌بندی و کنترل مهندسی</span>
            </div>
            <div className="wh-page-badge">{toFa(totalPagesCount)}</div>
            <div className="wh-client-box">
              کارفرما: {customerName} — {projectTitle} | کد: {order?.code || "—"}
            </div>
            <div className="wh-date-box">
              <div>{dateLabel}</div>
              <div style={{ fontSize: "8px", color: "#475569" }}>{fingerprint}</div>
            </div>
          </div>

          {parts.some((p) => p.isPreliminary) && (
            <div className="audit-item warn" style={{ marginBottom: "2.5mm" }}>
              توجه: این برگه بر اساس قطعات پیش‌نویس سفارش (پیش از قفل نهایی لیست برش کارگاه) تولید شده است.
            </div>
          )}

          <div className="summary-section">
            <div className="summary-title">۱. خلاصه مصرف ورق و قطعات برش</div>
            <table className="wh-table">
              <thead>
                <tr>
                  <th>متریال</th>
                  <th>ضخامت</th>
                  <th>تعداد ردیف</th>
                  <th>تعداد کل قطعه</th>
                  <th>مساحت خالص (m²)</th>
                  <th>ورق برآوردی (طبق چیدمان)</th>
                </tr>
              </thead>
              <tbody>
                {materialTotals.map((m, i) => (
                  <tr key={i}>
                    <td className="col-role">{m.materialName}</td>
                    <td>{toFa(m.thicknessMm)} mm</td>
                    <td>{toFa(m.rowsCount)}</td>
                    <td>{toFa(m.piecesCount)}</td>
                    <td dir="ltr">{m.netAreaM2.toFixed(2)}</td>
                    <td>{toFa(m.sheetsNeeded || Math.ceil((m.netAreaM2 * 1.18) / 2.97))} ورق</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="summary-section">
            <div className="summary-title">۲. متراژ دقیق نوار لبه PVC (بر اساس ابعاد تمام‌شده)</div>
            <table className="wh-table">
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
                  <td dir="ltr">{pvcSummary.byThicknessMm["0.4"].toFixed(2)}</td>
                  <td dir="ltr">{pvcSummary.byThicknessMm["1"].toFixed(2)}</td>
                  <td dir="ltr">{pvcSummary.byThicknessMm["2"].toFixed(2)}</td>
                  <td dir="ltr">{pvcSummary.byThicknessMm.other.toFixed(2)}</td>
                  <td dir="ltr" style={{ fontWeight: 800 }}>
                    {pvcSummary.totalMeters.toFixed(2)} m
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {smartCutPlan.nonSheetParts.length > 0 && (
            <div className="summary-section">
              <div className="summary-title">۳. اقلام غیرورقی (شیشه / پروفیل / اکسسوری مستقل)</div>
              <table className="wh-table">
                <thead>
                  <tr>
                    <th>نام قطعه</th>
                    <th>متریال</th>
                    <th>ابعاد ({dimUnit})</th>
                    <th>تعداد</th>
                  </tr>
                </thead>
                <tbody>
                  {smartCutPlan.nonSheetParts.map((p) => (
                    <tr key={p.id}>
                      <td className="col-role">{p.partName}</td>
                      <td>{p.materialName}</td>
                      <td dir="ltr">
                        {formatWorkshopDim(p.finishedLengthMm, dimUnit)} ×{" "}
                        {formatWorkshopDim(p.finishedWidthMm, dimUnit)}
                      </td>
                      <td>{toFa(p.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="summary-section">
            <div className="summary-title">۴. یراق‌آلات و اتصالات پیشنهادی سفارش</div>
            <table className="wh-table">
              <thead>
                <tr>
                  <th>شرح یراق</th>
                  <th>تعداد</th>
                  <th>واحد</th>
                  <th>مشخصات فنی</th>
                </tr>
              </thead>
              <tbody>
                {hardwareList.map((hw) => (
                  <tr key={hw.id}>
                    <td className="col-role">{hw.name}</td>
                    <td>{toFa(hw.quantity)}</td>
                    <td>{hw.unit}</td>
                    <td className="col-role" style={{ fontWeight: 400 }}>{hw.specs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="summary-section">
            <div className="summary-title">۵. نتیجه ممیزی خودکار فنی پیش از برش</div>
            {auditIssues.length === 0 ? (
              <div className="audit-ok">
                ✓ همه بررسی‌های مهندسی (ابعاد، تعداد، هم‌خوانی درب و بدنه، پشت‌بند شیاردار و جاگذاری ورق) بدون خطا تأیید شد.
              </div>
            ) : (
              <div>
                {auditIssues.map((issue) => (
                  <div
                    key={issue.id}
                    className={`audit-item ${issue.severity === "warning" ? "warn" : ""}`}
                  >
                    <strong>{issue.severity === "error" ? "✕ خطا:" : "⚠ هشدار:"} {issue.title}</strong>
                    <div>{issue.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="sign-grid">
            <div className="sign-box">
              <span>تایید طراح / نقشه‌کش</span>
              <span style={{ color: "#64748b", fontWeight: 400 }}>امضا و تاریخ:</span>
            </div>
            <div className="sign-box">
              <span>کنترل فنی پیش از برش</span>
              <span style={{ color: "#64748b", fontWeight: 400 }}>امضا و تاریخ:</span>
            </div>
            <div className="sign-box">
              <span>اپراتور برش / CNC</span>
              <span style={{ color: "#64748b", fontWeight: 400 }}>امضا و تاریخ:</span>
            </div>
            <div className="sign-box">
              <span>مونتاژکار و کنترل نهایی</span>
              <span style={{ color: "#64748b", fontWeight: 400 }}>امضا و تاریخ:</span>
            </div>
          </div>

          <div className="wh-footer">
            <span>سند رسمی کارگاه کاردو • قابل استناد برای برش و مونتاژ</span>
            <span>
              صفحه {toFa(totalPagesCount)} از {toFa(totalPagesCount)} | {fingerprint}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
