import { planSheets, type CutPart } from "./wood-sheet-plan";

type Door = CutPart & {id: string; partType?: string; facade?: {
  style: string; frame?: boolean; rise?: number; rows?: number; cols?: number; glass?: boolean
}};

export function planDoorOperations(parts: Door[], layout: ReturnType<typeof planSheets>) {
  if (layout.errors.length) return [];
  const byId = new Map(parts.map(part => [part.id, part]));
  return layout.sheets.flatMap((sheet, sheetIndex) => sheet.cuts.flatMap(cut => {
    const part = cut.partId ? byId.get(cut.partId) : undefined;
    if (!part || (part.partType !== "DOOR" && !part.facade)) return [];
    const face = part.facade;
    const cnc = face && (face.style === "lines" || (face.frame ?? face.style === "frame") || (face.rise ?? 0) > 0);
    const route = cnc ? (sheet.cuts.length > 1 ? ["SAW","CNC"] : ["CNC"]) : ["SAW"];
    const review = !face || !!face.glass || (face.rows ?? 1)>1 || (face.cols ?? 1)>1;
    return [{partId:part.id, name:part.name, piece:cut.pieceIndex, sheet:sheetIndex+1, route, review}];
  }));
}
