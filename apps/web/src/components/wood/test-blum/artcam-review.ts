import { resolveMaterialReference, validateMaterialThickness } from "@warehouse-os/wood-engine";
import type { RawPartItem } from "./edge-deduction";
import type { OrderPartsToFreeformResult } from "./cnc-order-parts";
import { sheetStockKey, type FreeformNestingResult } from "./freeform-nesting";
import { projectSheetOperations } from "./sheet-operations";
import { buildFreeformSheetDxf } from "./sheet-dxf-exporter";

export type ReviewProject = {
  projectId: string;
  revision: number;
  engineVersion: string;
  planRevision: number;
  calibration?:import("@warehouse-os/wood-engine").RoomCalibration;
  minRemainingWebMm?: number;
  warnings: string[];
};

// Compare the actual sheets to the original conversion, not to the editable list.
// A deleted copy must not be masked by an extra copy of another part.
export function checkArtcamOrder(result: FreeformNestingResult, inputs: RawPartItem[],
    original: OrderPartsToFreeformResult) {
  const issues = new Set<string>();
  const expected = new Map(original.parts.map(p => [p.sourcePartId, p]));
  const seen = new Set<string>();
  let required = 0;
  if (expected.size !== original.parts.length) issues.add("شناسه قطعات تکراری است.");
  if (original.unsupported.length) issues.add("هندسه بعضی قطعات قابل چیدمان نیست.");
  if (!original.parts.length) issues.add("قطعه‌ای برای بازبینی وجود ندارد.");
  for (const part of original.parts) {
    required += part.count;
    if (!part.thicknessMm || !(part.material || part.materialId || part.materialProductId))
      issues.add("جنس یا ضخامت نامشخص · " + part.name);
    const { profile } = resolveMaterialReference(part.materialId);
    const source=inputs.find(p=>(p.id||p.baseId)===part.sourcePartId) as (RawPartItem & {stockTolerance?:number})|undefined;
    if (profile && part.thicknessMm && validateMaterialThickness(profile, part.thicknessMm,{toleranceMm:source?.stockTolerance}))
      issues.add(part.name + " · ضخامت " + part.thicknessMm + " با «" + profile.nameFa + "» سازگار نیست. جنس ورق را در طراحی بررسی کنید.");
  }
  for (const item of result.unplacedParts) issues.add(item.part.name + " · " + item.reason);
  let operationCount = 0;
  const sheets = result.sheets.map(sheet => {
    const { operations, skipped } = projectSheetOperations(sheet, inputs);
    operationCount += operations.length;
    for (const name of skipped) issues.add("عملیات ناقص در ورق " + sheet.sheetNumber + " · " + name);
    for (const piece of sheet.parts) {
      const source = expected.get(piece.sourcePartId);
      if (!source || !piece.sourcePartId || piece.geometryProvenance !== source.geometryProvenance) {
        issues.add("قطعه خارج از فهرست پروژه · " + piece.name);
        continue;
      }
      if (!sheet.stock || sheetStockKey(sheet.stock) !== sheetStockKey(source))
        issues.add("جنس یا ضخامت با ورق همخوانی ندارد · " + piece.name);
      if (source.allowRotation === false && piece.rotationDeg !== 0)
        issues.add("جهت رگه تغییر کرده است · " + piece.name);
      if (!Number.isInteger(piece.pieceIndex) || piece.pieceIndex < 1 || piece.pieceIndex > source.count ||
          piece.id !== source.id + "-" + piece.pieceIndex || seen.has(piece.id)) {
        issues.add("نسخه نامعتبر یا تکراری · " + piece.name);
        continue;
      }
      seen.add(piece.id);
    }
    return { sheet, operations, skipped };
  });
  if (seen.size !== required && !result.unplacedParts.length)
    issues.add("تعداد قطعات با فهرست پروژه یکسان نیست.");
  return { sheets, issues: [...issues], required, matched: seen.size, operationCount };
}

export async function buildArtcamReviewFiles(review: ReturnType<typeof checkArtcamOrder>, project: ReviewProject) {
  if (review.issues.length || !review.sheets.length) throw Error("Incomplete ArtCAM review");
  const files: {name:string; content:string}[] = [];
  const manifest: Record<string, unknown>[] = [];
  // Use the same closed-contour checks and layers as the individual ArtCAM preview.
  for (const { sheet, operations } of review.sheets) {
    const file = await buildFreeformSheetDxf(sheet, {}, operations);
    files.push({ name: file.filename, content: file.content });
    const { sheetNumber, stock, widthMm, heightMm, edgeClearanceMm, minSeparationMm } = sheet;
    manifest.push({
      file: file.filename, sheetNumber, stock, widthMm, heightMm, edgeClearanceMm, minSeparationMm,
      exclusionZones: sheet.exclusionZones.length,
      pieces: sheet.parts.map(p => ({
        id: p.id, sourcePartId: p.sourcePartId, copy: p.pieceIndex, name: p.name,
        rotationDegClockwise: p.rotationDeg,
        boundsMm: {
          left: Math.min(...p.vertices.map(v => v.x)),
          bottom: heightMm - Math.max(...p.vertices.map(v => v.y)),
          width: p.bboxWidth, height: p.bboxHeight,
        },
      })),
      operations: operations.map(op => ({
        pieceId: op.pieceId, kind: op.drill?.kind ?? (op.external ? "outline" : op.through ? "through" : "pocket"),
        face: op.drill?.face ?? "FRONT", diameterMm: op.drill?.diameter,
        depthMm: op.depth, remainingMm: op.remaining,
      })),
    });
  }
  files.push({ name: "manifest.json", content: JSON.stringify({
    ...project, purpose: "review-only", unit: "mm", origin: "bottom-left",
    backBores: "front-view-no-flip", exclusionLayer: "EXCLUSION_ZONES",
    pieceCount: review.matched, operationCount: review.operationCount, sheets: manifest,
  }, null, 2) });
  return files;
}
