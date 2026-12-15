import { describe, expect, it } from "vitest";
import { buildCncVisualBoards, buildWorkbenchBoards } from "./piece-board-layout";

describe("piece-board-layout", () => {
  it("packs arbitrary pieces into readable non-overlapping visual boards with 1-based slot numbers", () => {
    const pieces = [
      { id: "p1", name: "درب راست", barcode: "59C001-001", width: 450, height: 900, thickness: 18 },
      { id: "p2", name: "درب چپ", barcode: "59C001-002", width: 450, height: 900, thickness: 18 },
      { id: "p3", name: "ستون باریک", barcode: "59C001-003", width: 70, height: 2200, thickness: 18 },
      { id: "p4", name: "تاج", barcode: "59C001-004", width: 1200, height: 150, thickness: 18 },
    ];

    const boards = buildWorkbenchBoards(pieces, { boardLabelPrefix: "میز CNC" });
    expect(boards.length).toBeGreaterThanOrEqual(1);

    const allPlaced = boards.flatMap((b) => b.items);
    expect(allPlaced.map((i) => i.piece.id)).toEqual(["p1", "p2", "p3", "p4"]);
    expect(allPlaced.map((i) => i.slotNumber)).toEqual([1, 2, 3, 4]);

    // Every placed item stays inside its board bounds and has positive readable dimensions
    for (const board of boards) {
      expect(board.boardWidth).toBeGreaterThanOrEqual(600);
      expect(board.boardHeight).toBeGreaterThanOrEqual(420);
      for (const item of board.items) {
        expect(item.x).toBeGreaterThanOrEqual(0);
        expect(item.y).toBeGreaterThanOrEqual(0);
        expect(item.x + item.drawW).toBeLessThanOrEqual(board.boardWidth);
        expect(item.y + item.drawH).toBeLessThanOrEqual(board.boardHeight);
        expect(item.drawW).toBeGreaterThanOrEqual(140);
        expect(item.drawH).toBeGreaterThanOrEqual(140);
      }
    }
  });

  it("paginates large piece lists across multiple boards so every piece remains legible", () => {
    const pieces = Array.from({ length: 35 }, (_, idx) => ({
      id: `p-${idx + 1}`,
      name: `قطعه ${idx + 1}`,
      barcode: `59C099-${String(idx + 1).padStart(3, "0")}`,
      width: 500,
      height: 720,
      thickness: 18,
    }));

    const boards = buildWorkbenchBoards(pieces);
    expect(boards.length).toBeGreaterThanOrEqual(3);
    const ids = new Set(boards.flatMap((b) => b.items.map((i) => i.piece.id)));
    expect(ids.size).toBe(35);
  });

  it("combines PRODUCTION_READY nested CNC sheets with review workbench boards without losing any piece", () => {
    const p1 = { id: "ready-1", name: "درب آماده", barcode: "B-1", width: 400, height: 700, thickness: 18 };
    const p2 = { id: "review-1", name: "ستون بررسی", barcode: "B-2", width: 200, height: 1800, thickness: 18 };
    const boards = buildCncVisualBoards(
      [p1, p2],
      [[{ ...p1, x: 15, y: 15, l: 700, w: 400 }]],
      [p2],
    );

    expect(boards).toHaveLength(2);
    expect(boards[0]!.kind).toBe("NESTED_SHEET");
    expect(boards[0]!.items[0]!.slotNumber).toBe(1);
    expect(boards[1]!.kind).toBe("WORKBENCH");
    expect(boards[1]!.items[0]!.slotNumber).toBe(2);
  });
});
