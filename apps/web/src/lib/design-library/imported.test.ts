import { describe, expect, it } from "vitest";
import { snapshotFromImportedPart } from "./imported";

describe("snapshotFromImportedPart", () => {
  it("never invents an outline when the source has no geometry and fallback is disabled", () => {
    const snapshot = snapshotFromImportedPart({
      id: "dxf-1",
      name: "قطعهٔ DXF بدون کانتور",
      lengthMm: 700,
      widthMm: 400,
      designSource: "DXF",
      allowOutlineFallback: false,
    });

    expect(snapshot).toBeNull();
  });

  it("builds a dimension outline only when the caller explicitly allows it", () => {
    const snapshot = snapshotFromImportedPart({
      id: "parametric-1",
      name: "طبقهٔ پارامتریک",
      lengthMm: 700,
      widthMm: 400,
      thicknessMm: 16,
      designSource: "PARAMETRIC",
      allowOutlineFallback: true,
    });

    expect(snapshot).not.toBeNull();
    expect(snapshot!.geometry.widthMm).toBe(400);
    expect(snapshot!.geometry.heightMm).toBe(700);
    expect(snapshot!.geometry.primitives).toHaveLength(1);
    expect(snapshot!.geometry.primitives[0]).toMatchObject({
      kind: "rect",
      layer: "OUTLINE",
      role: "cut",
      x: 0,
      y: 0,
      w: 400,
      h: 700,
    });
  });

  it("keeps the real source contour, its order and its geometry dimensions", () => {
    const points: Array<[number, number]> = [
      [0, 0],
      [400, 0],
      [400, 500],
      [200, 700],
      [0, 500],
    ];

    const snapshot = snapshotFromImportedPart({
      id: "dxf-arch",
      name: "درب قوسی DXF",
      lengthMm: 700,
      widthMm: 400,
      thicknessMm: 18,
      geometry: [
        {
          id: "dxf-arch-outline",
          kind: "polyline",
          layer: "OUTLINE",
          role: "cut",
          points,
          closed: true,
        },
      ],
      geometryWidthMm: 400,
      geometryHeightMm: 700,
      designSource: "DXF",
      allowOutlineFallback: false,
    });

    expect(snapshot).not.toBeNull();
    expect(snapshot!.geometry.widthMm).toBe(400);
    expect(snapshot!.geometry.heightMm).toBe(700);
    expect(snapshot!.geometry.primitives).toHaveLength(1);
    expect(snapshot!.geometry.primitives[0]).toMatchObject({
      id: "dxf-arch-outline",
      kind: "polyline",
      layer: "OUTLINE",
      role: "cut",
      closed: true,
      points,
    });
  });

  it("returns a deep copy that callers cannot mutate through their input", () => {
    const points: Array<[number, number]> = [
      [0, 0],
      [400, 0],
      [400, 700],
      [0, 700],
    ];

    const snapshot = snapshotFromImportedPart({
      name: "درب DXF",
      lengthMm: 700,
      widthMm: 400,
      geometry: [
        {
          id: "outline",
          kind: "polyline",
          layer: "OUTLINE",
          role: "cut",
          points,
          closed: true,
        },
      ],
      designSource: "DXF",
      allowOutlineFallback: false,
    });

    points[0][0] = 999;
    points.push([999, 999]);

    const geometry = snapshot!.geometry.primitives[0];
    expect(geometry.kind).toBe("polyline");
    if (geometry.kind === "polyline") {
      expect(geometry.points[0]).toEqual([0, 0]);
      expect(geometry.points).toHaveLength(4);
    }
  });
});
