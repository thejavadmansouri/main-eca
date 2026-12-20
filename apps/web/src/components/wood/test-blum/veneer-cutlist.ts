import { toFa } from "@/lib/format";
import type { DesignBuild } from "@/lib/design-library/types";
import type { MultiMaterialNestingResult, PlacedPart } from "./nesting-engine";
import type { RawPartItem } from "./edge-deduction";
import type { WorkflowStep } from "./workflow-generator";
import type { VeneerPiece } from "./veneer-layout";
import { buildVeneerPiece } from "./veneer-compat";

type PhysicalPart = RawPartItem &
  Partial<Pick<PlacedPart, "pieceIndex" | "rotated" | "workflow">> & {
    barcode?: string | null;
  };

type SourceRow = RawPartItem & { barcode?: string | null };

export type PressSurfaceMode = "veneer_press" | "vacuum_membrane";

const WOOD_VENEER_HINT_RE = /بلوط|گردو|راش|ملچ|روکش\s*چوب|چوب\s*طبیعی|فلیس/i;
const VACUUM_MEMBRANE_HINT_RE = /ممبران|وکیوم|pvc|پی[\u200c\s]?وی[\u200c\s]?سی/i;

export function classifyPressSurfaceMode(
  part: PhysicalPart,
  source?: SourceRow,
): PressSurfaceMode | null {
  const canonicalCodes = part.canonicalStationCodes ?? source?.canonicalStationCodes;
  if (Array.isArray(canonicalCodes) && canonicalCodes.length > 0) {
    if (canonicalCodes.includes("VENEER_PRESS")) return "veneer_press";
    if (canonicalCodes.includes("VACUUM")) return "vacuum_membrane";
    return null;
  }

  const design = part.design as DesignBuild | undefined;
  const designPart = design?.parts?.find((p) => p.key === part.designPartKey);
  const material = part.designSnapshot?.material ?? designPart?.material;

  const coatingType = String(material?.coatingType ?? "").trim().toUpperCase();
  if (coatingType === "WOOD_VENEER") return "veneer_press";
  if (coatingType === "PVC_MEMBRANE") return "vacuum_membrane";
  if (coatingType) return null;

  const pipeline = part.workflowPipeline ?? source?.workflowPipeline;
  if (pipeline) {
    if (/پرس\s*روکش|VENEER_PRESS/i.test(pipeline)) return "veneer_press";
    if (/پرس\s*وکیوم|وکیوم|ممبران|VACUUM/i.test(pipeline)) return "vacuum_membrane";
    return null;
  }

  const activeSteps = (part.workflow ?? []).filter((s: WorkflowStep) => s.active);
  if (activeSteps.some((s) => s.stationCode === "VENEER_PRESS")) {
    return "veneer_press";
  }
  if (activeSteps.some((s) => s.stationCode === "VACUUM")) {
    const materialId = String(part.materialId ?? source?.materialId ?? "").trim();
    const combinedText = [
      part.material,
      source?.material,
      part.materialId,
      source?.materialId,
      part.name,
    ]
      .filter(Boolean)
      .join(" ");

    if (
      (WOOD_VENEER_HINT_RE.test(combinedText) ||
        materialId === "oak_18" ||
        materialId === "walnut_18") &&
      !VACUUM_MEMBRANE_HINT_RE.test(combinedText)
    ) {
      return "veneer_press";
    }
    return "vacuum_membrane";
  }

  return null;
}

export function veneerPiecesFromCutlist(
  result: MultiMaterialNestingResult,
  rows: RawPartItem[],
  mode?: PressSurfaceMode,
) {
  const pieces: VeneerPiece[] = [];
  const sawUnplaced: string[] = [];
  const sourceRows = new Map<string, SourceRow>();
  for (const row of rows) if (row.id) sourceRows.set(row.id, row);
  const add = (part: PhysicalPart, waiting: boolean) => {
    const design = part.design as DesignBuild | undefined;
    const designPart = design?.parts?.find((p) => p.key === part.designPartKey);

    const material = part.designSnapshot?.material ?? designPart?.material;
    const installMeta = part.designSnapshot?.installMeta ?? designPart?.installMeta;
    const source = part.baseId ? sourceRows.get(part.baseId) : undefined;
    const classifiedMode = classifyPressSurfaceMode(part, source);
    const matchesMode = mode ? classifiedMode === mode : classifiedMode !== null;
    if (!matchesMode || !part.id) return;
    const copy = part.pieceIndex ?? 1;
    const name = `${part.name} · نسخه ${toFa(copy)}`;
    pieces.push(
      buildVeneerPiece({
        id: part.id,
        name,
        width: part.width,
        height: part.height,
        rotated: part.rotated === true,
        materialLabel: part.material || part.materialId,
        materialId: part.materialId,
        material,
        thickness: part.thickness ?? material?.thicknessMm,
        grain: part.grain ?? material?.grain,
        allowRotation: source?.allowRotation ?? part.allowRotation,
        continuousGrain: installMeta?.continuousGrain,
        grainGroupCode: installMeta?.grainGroupCode,
        barcode: part.barcode ?? source?.barcode,
      }),
    );
    if (waiting) sawUnplaced.push(name);
  };
  for (const group of result.groups) {
    for (const sheet of group.sheets) {
      for (const part of sheet.parts) add(part as unknown as PhysicalPart, false);
    }
    for (const { part } of group.unplacedParts) add(part, true);
  }
  return { pieces, sawUnplaced };
}

export function vacuumPiecesFromCutlist(
  result: MultiMaterialNestingResult,
  rows: RawPartItem[],
) {
  return veneerPiecesFromCutlist(result, rows, "vacuum_membrane");
}
