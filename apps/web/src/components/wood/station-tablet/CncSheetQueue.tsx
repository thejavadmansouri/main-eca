import * as React from "react";
import { planSheets, stock } from "@/lib/wood-sheet-plan";
import type { DesignPartSnapshot } from "@/lib/design-library/types";

type Piece = {
  id: string; name: string; barcode: string; material?: string | null;
  width?: number | null; height?: number | null; thickness?: number | null;
  snapshot?: DesignPartSnapshot | null; notes?: string | null;
};

export function cncSheetQueue(pieces: Piece[]) {
  const groups = new Map<string, Piece[]>();
  const review: Piece[] = [];
  for (const piece of pieces) {
    const design = piece.snapshot;
    if (!design?.geometry?.primitives?.length || !design.cncOps?.length ||
        !design.material?.code || !design.material.grain || !design.workFace ||
        design.installMeta?.continuousGrain || !(Number(piece.thickness) > 0) ||
        !design.templateVersion || design.readiness?.production !== "PRODUCTION_READY") {
      review.push(piece);
      continue;
    }
    const key = JSON.stringify([piece.width, piece.height, piece.thickness, piece.material,
      piece.notes, design.material, design.geometry, design.cncOps, design.workFace,
      design.templateCode, design.templateVersion, design.route, design.hardwareSpec]);
    const group = groups.get(key);
    if (group) group.push(piece);
    else groups.set(key, [piece]);
  }
  const sheets: (Piece & { x: number; y: number; l: number; w: number })[][] = [];
  for (const group of groups.values()) {
    const first = group[0];
    const plan = planSheets([{ name: first.name, material: first.snapshot!.material.code,
      lengthMm: Number(first.height), widthMm: Number(first.width), thicknessMm: Number(first.thickness),
      count: group.length, grain: first.snapshot!.material.grain, continuousGrain: true }]);
    if (plan.errors.length) review.push(...group);
    else for (const sheet of plan.sheets) sheets.push(sheet.cuts.map(cut => ({
      ...group[cut.pieceIndex - 1], x: cut.x, y: cut.y, l: cut.l, w: cut.w,
    })));
  }
  return { sheets, review };
}

export function CncSheetQueue({ pieces, completed, inspect }: {
  pieces: Piece[]; completed: Record<string, { isCut?: boolean }>; inspect: (id: string) => void;
}) {
  const { sheets, review } = React.useMemo(() => cncSheetQueue(pieces), [pieces]);
  function members(group: Piece[]) {
    return <ul className="flex flex-wrap gap-2 p-2">{group.map(piece =>
      <li key={piece.id}><button type="button" className="rounded border p-2 hover:bg-muted"
        onClick={() => inspect(piece.id)}>{piece.name} · <bdi>{piece.barcode}</bdi>{completed[piece.id]?.isCut && " · تکمیل شده"}</button></li>)}</ul>;
  }
  return <section className="space-y-2 rounded-xl border p-4">
    <h3 className="font-bold">چیدمان پیشنهادی قطعات هم‌شکل</h3>
    <p className="text-sm text-muted-foreground">برآورد مستطیلی برای ورق {stock.length} × {stock.width} میلی‌متر، حاشیه {stock.trim} و فاصله برش {stock.kerf} میلی‌متر. ابعاد ورق و فضای مهار ابزار را پیش از اجرا بررسی کنید.</p>
    {sheets.map((sheet, index) => <details key={sheet[0].id}><summary className="cursor-pointer py-2">
      ورق {index + 1} · {sheet[0].name} · {sheet.length} قطعه</summary>
      <div dir="ltr" className="relative my-2 w-full max-w-2xl border bg-muted" style={{ aspectRatio: stock.length / stock.width }}>
        {sheet.map((piece, slot) => <button type="button" key={piece.id}
          aria-label={`جایگاه ${slot + 1}، ${piece.name}، ${piece.barcode}`}
          onClick={() => inspect(piece.id)}
          className="absolute overflow-hidden rounded-sm border border-primary bg-background text-xs hover:bg-accent"
          style={{ left: `${100 * piece.x / stock.length}%`, top: `${100 * piece.y / stock.width}%`,
            width: `${100 * piece.l / stock.length}%`, height: `${100 * piece.w / stock.width}%` }}>
          {slot + 1}
        </button>)}
      </div>{members(sheet)}</details>)}
    {review.length > 0 && <details><summary className="cursor-pointer py-2">نیازمند بررسی طرح یا ابعاد ورق · {review.length} قطعه</summary>{members(review)}</details>}
  </section>;
}
