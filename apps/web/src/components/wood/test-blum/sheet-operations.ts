import { validPanelOutline } from "@warehouse-os/wood-engine";
import { validProfile } from "../door-facade-studio/profile-solid";
import type { RawPartItem } from "./edge-deduction";
import type { FreeformSheetResult, Point2D } from "./freeform-nesting";

type SourcePart = RawPartItem & { faceInsetMm?: number; cncOps?: Record<string, unknown>[] };
export type SheetOperation = {
  part: string;
  pieceId: string;
  depth: number;
  through: boolean;
  external?: boolean;
  drill?: { center: Point2D; diameter: number; face: 'FRONT' | 'BACK'; kind: 'hinge' | 'slide' | 'fitting' };
  remaining: number;
  vertices: Point2D[];
};

export function projectSheetOperations(sheet: FreeformSheetResult, inputs: SourcePart[]) {
  const operations: SheetOperation[] = [];
  const skipped = new Set<string>();
  const lookup = new Map<string, SourcePart[]>();
  for (const input of inputs) {
    const key = input.id || input.baseId;
    if (key) lookup.set(key, [...(lookup.get(key) ?? []), input]);
  }
  for (const piece of sheet.parts) {
    const matches = lookup.get(piece.sourcePartId ?? "") ?? [];
    if (!matches.some(p => p.cncOps?.length)) continue;
    const source = matches[0];
    const w = source.width, h = source.height, t = source.thickness;
    const [a,b,c,d] = piece.vertices;
    const inset = source.faceInsetMm ?? 0;
    const faceW = source.finishedWidth ?? w, faceH = source.finishedHeight ?? h;
    if (matches.length !== 1 || piece.kind !== "rect" || piece.geometryProvenance !== "order" ||
        piece.vertices.length !== 4 || !h || !t || ![w,h,t].every(n => Number.isFinite(n) && n > 0) ||
        !faceH || !faceW || !Number.isFinite(inset) || inset < 0 || faceW + 2*inset !== w || faceH + 2*inset !== h) {
      skipped.add(piece.name);
      continue;
    }
    // Sheet vertices are the rotated top-left, top-right, bottom-right and bottom-left.
    // Face features are measured from bottom-left. Keep the same rotation and translation.
    const rad = piece.rotationDeg * Math.PI / 180;
    const sin = Math.sin(rad), cos = Math.cos(rad);
    const project = (x: number, y: number) => ({
      x: d.x + x * cos + y * sin, y: d.y + x * sin - y * cos,
    });
    const close = (p: Point2D, q: Point2D) => Math.hypot(p.x-q.x, p.y-q.y) < 0.003;
    if (!close(a,project(0,h)) || !close(b,project(w,h)) || !close(c,project(w,0))) {
      skipped.add(piece.name);
      continue;
    }
    for (const op of source.cncOps ?? []) {
      const { vertices, depthMm, through } = op;
      if (op.type === 'CIRCULAR_HOLE' && (op.hardware === 'hinge' || op.hardware === 'slide' || op.hardware === 'fitting')) {
        const { centerXMm: x, centerYMm: y, diameterMm: diameter, face } = op;
        // Back-side bores are projected onto the SAME front datum for review.
        // No flip axis or machine registration is inferred from a sheet layout.
        if ((face !== 'BACK' && face !== 'FRONT') || typeof through !== 'boolean' || (through && op.hardware !== 'fitting') ||
            typeof x !== 'number' || typeof y !== 'number' || typeof diameter !== 'number' ||
            typeof depthMm !== 'number' || ![x,y,diameter,depthMm].every(Number.isFinite) ||
            diameter <= 0 || depthMm <= 0 || (through ? depthMm !== t : depthMm >= t) ||
            Math.min(x,y,faceW-x,faceH-y) <= diameter/2) {
          skipped.add(piece.name);
          continue;
        }
        operations.push({ pieceId: piece.id, part: piece.name, depth: depthMm, through,
          drill: { center: project(x+inset,y+inset), diameter, face, kind: op.hardware },
          remaining: Number((t-depthMm).toFixed(3)), vertices: [] });
        continue;
      }
      const external = op.type === "PANEL_OUTLINE";
      if ((!external && op.type !== "CUSTOM_POLYGON") || op.face !== "FRONT" ||
          typeof through !== "boolean" || typeof depthMm !== "number" ||
          !Number.isFinite(depthMm) || depthMm <= 0 || (through ? depthMm !== t : depthMm >= t) ||
          !validProfile(vertices) ||
          (external ? !through || !validPanelOutline(vertices,faceW,faceH) :
            vertices.some(p => p.xMm <= 0 || p.xMm >= faceW || p.yMm <= 0 || p.yMm >= faceH))) {
        skipped.add(piece.name);
        continue;
      }
      operations.push({
        pieceId: piece.id, part: piece.name, through, depth: depthMm,
        ...(external ? {external:true} : {}),
        remaining: Number((t-depthMm).toFixed(3)),
        vertices: vertices.map(p => project(p.xMm + inset,p.yMm + inset)),
      });
    }
  }
  return { operations, skipped: [...skipped] };
}
