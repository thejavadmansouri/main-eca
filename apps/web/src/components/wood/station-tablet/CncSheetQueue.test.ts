import { expect, it } from "vitest";
import type { DesignPartSnapshot } from "@/lib/design-library/types";
import { cncSheetQueue } from "./CncSheetQueue";

it("accounts for every barcode in a 600-piece order, separating tool, face and unplanned pieces", () => {
  const snapshot = {
    templateVersion: "1", templateCode: "door", readiness: { production: "PRODUCTION_READY" },
    material: { code: "M18", grain: "VERTICAL" }, workFace: "FRONT",
    geometry: { primitives: [{ id: "outline" }] }, cncOps: [{ toolProfile: "A" }],
  } as unknown as DesignPartSnapshot;
  const pieces = Array.from({ length: 600 }, (_, index) => ({
    id: String(index), barcode: "B" + index, name: "درب", thickness: 18, width: 400, height: 700,
    snapshot: index === 599 ? null : index === 598 ? { ...snapshot, workFace: "BACK" as const }
      : index === 597 ? { ...snapshot, cncOps: [{ ...snapshot.cncOps[0], toolProfile: "B" }] } : snapshot,
  }));
  const plan = cncSheetQueue(pieces);
  expect(plan.review.map(piece => piece.id)).toEqual(["599"]);
  expect(new Set([...plan.sheets.flat(), ...plan.review].map(piece => piece.barcode)).size).toBe(600);
  expect(plan.sheets.every(sheet => sheet.length <= 9)).toBe(true);
  for (const id of ["597", "598"]) {
    expect(plan.sheets.find(sheet => sheet.some(piece => piece.id === id))).toHaveLength(1);
  }
});
