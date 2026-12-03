import { toFa } from "@/lib/format";
import type { DesignBuild, DesignPartSnapshot } from "@/lib/design-library/types";
import type { MultiMaterialNestingResult, PlacedPart } from "./nesting-engine";
import type { RawPartItem } from "./edge-deduction";
import type { WorkflowStep } from "./workflow-generator";
import type { VeneerPiece } from "./veneer-layout";
import { buildVeneerPiece } from "./veneer-compat";

type PhysicalPart = RawPartItem & Partial<Pick<PlacedPart, "pieceIndex" | "rotated" | "workflow">> & {
  designSnapshot?: DesignPartSnapshot;
  barcode?: string | null;
};

type SourceRow = RawPartItem & { barcode?: string | null };

export function veneerPiecesFromCutlist(result: MultiMaterialNestingResult, rows: RawPartItem[]) {
  const pieces: VeneerPiece[] = [];
  const sawUnplaced: string[] = [];
  const sourceRows = new Map<string, SourceRow>();
  for (const row of rows) if (row.id) sourceRows.set(row.id, row);
  const add = (part: PhysicalPart, waiting: boolean) => {
    const design = part.design as DesignBuild | undefined;
    const designPart = design?.parts?.find(p => p.key === part.designPartKey);

    const material = part.designSnapshot?.material ?? designPart?.material;
    const installMeta = part.designSnapshot?.installMeta ?? designPart?.installMeta;
    const routeUsesPress = part.workflowPipeline
      ? /پرس\s*(?:وکیوم|روکش)|VACUUM/i.test(part.workflowPipeline)
      : material?.coatingType ? ["WOOD_VENEER", "PVC_MEMBRANE"].includes(material.coatingType)
      : part.workflow?.some((s: WorkflowStep) => s.active && s.stationCode === "VACUUM");
    if (!routeUsesPress || !part.id) return;
    const copy = part.pieceIndex ?? 1;
    const name = `${part.name} · نسخه ${toFa(copy)}`;
    const source = part.baseId ? sourceRows.get(part.baseId) : undefined;
    pieces.push(buildVeneerPiece({
      id: part.id, name,
      width: part.width, height: part.height, rotated: part.rotated === true,
      materialLabel: part.material || part.materialId, materialId: part.materialId,
      material, thickness: part.thickness ?? material?.thicknessMm,
      grain: part.grain ?? material?.grain,
      allowRotation: source?.allowRotation ?? part.allowRotation,
      continuousGrain: installMeta?.continuousGrain,
      grainGroupCode: installMeta?.grainGroupCode,
      barcode: part.barcode ?? source?.barcode,
    }));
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



