import { stock } from "@/lib/wood-sheet-plan";

export interface BoardPieceLike {
  id: string;
  name: string;
  barcode: string;
  width?: number | null;
  height?: number | null;
  thickness?: number | null;
}

export interface PlacedBoardItem<T extends BoardPieceLike> {
  piece: T;
  slotNumber: number;
  x: number;
  y: number;
  drawW: number;
  drawH: number;
  rotated: boolean;
}

export interface VisualBoard<T extends BoardPieceLike> {
  id: string;
  title: string;
  subtitle: string;
  kind: "NESTED_SHEET" | "WORKBENCH";
  boardWidth: number;
  boardHeight: number;
  trimMm: number;
  items: PlacedBoardItem<T>[];
}

const PAD_MM = 56;
const GAP_MM = 44;
const MAX_ITEMS_PER_BOARD = 16;
const MAX_BOARD_HEIGHT_MM = 1750;

function resolveVisualDims(piece: BoardPieceLike): {
  drawW: number;
  drawH: number;
  rotated: boolean;
} {
  const rawW = Number(piece.width) > 0 ? Number(piece.width) : 450;
  const rawH = Number(piece.height) > 0 ? Number(piece.height) : 700;

  // برای خوانایی روی بورد بصری: اگر قطعه خیلی باریک و کشیده بود (مثل پاخور یا استیو ۶۰×۲۴۰۰)،
  // حداقل ضخامت بصری خوانا می‌دهیم در حالی که ابعاد واقعی دقیق روی برچسب چاپ می‌شود.
  let w = Math.max(140, Math.min(rawW, 2400));
  let h = Math.max(140, Math.min(rawH, 2400));

  // اگر نسبت خیلی کشیده عمودی بود و جاگیری افقی روی میز خواناتر است، افقی نمایش می‌دهیم
  if (h > w * 2.6 && h > 950) {
    return { drawW: h, drawH: Math.max(160, w), rotated: true };
  }
  if (w > h * 2.6 && w > 950) {
    h = Math.max(160, h);
  }
  return { drawW: w, drawH: h, rotated: false };
}

/**
 * چیدمان بصری خودکار قطعات روی یک یا چند میز/صفحه (شبیه نقشه ورق در قسمت برش)
 * به طوری که تمام قطعات حتی در حالت review یا ایستگاه‌های غیربرش با مقیاس خوانا و شماره‌گذاری هماهنگ با جدول دیده شوند.
 */
export function buildWorkbenchBoards<T extends BoardPieceLike>(
  pieces: T[],
  options?: {
    boardLabelPrefix?: string;
    slotNumberById?: Map<string, number>;
    startIndex?: number;
  },
): VisualBoard<T>[] {
  if (pieces.length === 0) return [];
  const prefix = options?.boardLabelPrefix ?? "نمای میز";
  const slotMap = options?.slotNumberById;
  const startIndex = options?.startIndex ?? 1;

  const measured = pieces.map((piece, idx) => {
    const dims = resolveVisualDims(piece);
    return {
      piece,
      slotNumber: slotMap?.get(piece.id) ?? idx + 1,
      ...dims,
    };
  });

  const boards: VisualBoard<T>[] = [];
  let cursor = 0;

  while (cursor < measured.length) {
    const slice = measured.slice(cursor, cursor + MAX_ITEMS_PER_BOARD);
    const totalArea = slice.reduce(
      (sum, item) => sum + (item.drawW + GAP_MM) * (item.drawH + GAP_MM),
      0,
    );
    const maxItemW = Math.max(...slice.map((i) => i.drawW));
    const targetRowW = Math.min(
      2800,
      Math.max(maxItemW + PAD_MM * 2, Math.sqrt(totalArea * 1.85) + PAD_MM * 2, 1200),
    );

    const placed: PlacedBoardItem<T>[] = [];
    let curX = PAD_MM;
    let curY = PAD_MM;
    let rowMaxH = 0;
    let maxUsedX = PAD_MM;
    let consumed = 0;

    for (const item of slice) {
      if (curX > PAD_MM && curX + item.drawW + PAD_MM > targetRowW) {
        curX = PAD_MM;
        curY += rowMaxH + GAP_MM;
        rowMaxH = 0;
      }

      if (placed.length > 0 && curY + item.drawH + PAD_MM > MAX_BOARD_HEIGHT_MM) {
        break;
      }

      placed.push({
        piece: item.piece,
        slotNumber: item.slotNumber,
        x: curX,
        y: curY,
        drawW: item.drawW,
        drawH: item.drawH,
        rotated: item.rotated,
      });

      curX += item.drawW + GAP_MM;
      maxUsedX = Math.max(maxUsedX, curX - GAP_MM);
      rowMaxH = Math.max(rowMaxH, item.drawH);
      consumed += 1;
    }

    if (consumed === 0) {
      const fallback = slice[0]!;
      placed.push({
        piece: fallback.piece,
        slotNumber: fallback.slotNumber,
        x: PAD_MM,
        y: PAD_MM,
        drawW: fallback.drawW,
        drawH: fallback.drawH,
        rotated: fallback.rotated,
      });
      maxUsedX = PAD_MM + fallback.drawW;
      rowMaxH = fallback.drawH;
      consumed = 1;
    }

    const boardWidth = Math.max(600, Math.round(maxUsedX + PAD_MM));
    const boardHeight = Math.max(420, Math.round(curY + rowMaxH + PAD_MM));
    const boardIdx = startIndex + boards.length;

    boards.push({
      id: `wb-${boardIdx}`,
      title: `${prefix} ${boardIdx}`,
      subtitle: `${placed.length} قطعه`,
      kind: "WORKBENCH",
      boardWidth,
      boardHeight,
      trimMm: 18,
      items: placed,
    });

    cursor += consumed;
  }

  return boards;
}

/**
 * ترکیب ورق‌های چیدمان‌شده CNC (در صورت آماده بودن) و قطعات صف بررسی (review)
 * در یک لیست یکپارچه از بوردهای بصری شبیه تب‌های ورق در قسمت برش.
 */
export function buildCncVisualBoards<T extends BoardPieceLike>(
  allPieces: T[],
  nestedSheets: (T & { x: number; y: number; l: number; w: number })[][],
  reviewPieces: T[],
): VisualBoard<T>[] {
  const slotNumberById = new Map<string, number>();
  allPieces.forEach((p, idx) => slotNumberById.set(p.id, idx + 1));

  const boards: VisualBoard<T>[] = [];

  nestedSheets.forEach((sheet, idx) => {
    boards.push({
      id: `cnc-sheet-${idx + 1}`,
      title: `ورق CNC ${idx + 1}`,
      subtitle: `${sheet[0]?.name ?? "چیدمان هم‌شکل"} · ${sheet.length} قطعه`,
      kind: "NESTED_SHEET",
      boardWidth: stock.length,
      boardHeight: stock.width,
      trimMm: stock.trim,
      items: sheet.map((cut) => ({
        piece: cut,
        slotNumber: slotNumberById.get(cut.id) ?? 1,
        x: cut.x,
        y: cut.y,
        drawW: cut.l,
        drawH: cut.w,
        rotated: cut.l !== Number(cut.width),
      })),
    });
  });

  if (reviewPieces.length > 0) {
    const wbBoards = buildWorkbenchBoards(reviewPieces, {
      boardLabelPrefix: nestedSheets.length > 0 ? "میز CNC (بررسی)" : "میز CNC",
      slotNumberById,
      startIndex: 1,
    });
    boards.push(...wbBoards);
  }

  return boards;
}
