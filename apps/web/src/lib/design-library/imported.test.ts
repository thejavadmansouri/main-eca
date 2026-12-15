import { describe, expect, it } from "vitest";
import { attachRouteStepsToSnapshot, snapshotFromImportedPart } from "./imported";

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

  it("populates cncOps only when the route includes CNC and never sets approval fields", () => {
    const cncSnap = snapshotFromImportedPart({
      id: "gc-1",
      name: "درب G-Code",
      lengthMm: 712,
      widthMm: 522,
      thicknessMm: 18,
      isDoor: true,
      isCnc: true,
      designSource: "DXF",
      allowOutlineFallback: true,
      cncOps: [
        {
          id: "gc-1-cnc-1",
          depthMm: 5.5,
          depthSource: "SOURCE_FILE",
          toolFamily: "T12: T-V 150-60",
        },
      ],
    });
    expect(cncSnap?.cncOps).toHaveLength(1);
    expect(cncSnap?.cncOps[0]).toMatchObject({
      id: "gc-1-cnc-1",
      depthMm: 5.5,
      depthSource: "SOURCE_FILE",
      toolFamily: "T12: T-V 150-60",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
      requiresApproval: true,
    });

    // Never permits TECH_APPROVED even if passed in spec; non-CNC routes get no ops
    const sanitized = snapshotFromImportedPart({
      id: "dxf-2",
      name: "درب DXF",
      lengthMm: 700,
      widthMm: 400,
      thicknessMm: 18,
      isDoor: true,
      isCnc: true,
      designSource: "DXF",
      allowOutlineFallback: true,
      cncOps: [
        {
          depthMm: 0,
          depthSource: "TECH_APPROVED",
          toolFamily: "",
        },
      ],
    });
    expect(sanitized?.cncOps).toHaveLength(1);
    expect(sanitized?.cncOps[0]).toMatchObject({
      depthMm: 0,
      depthSource: "UNSET",
      toolFamily: "",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
    });

    const nonCncSnap = snapshotFromImportedPart({
      id: "plain-1",
      name: "طبقه ساده",
      lengthMm: 600,
      widthMm: 300,
      thicknessMm: 16,
      isCnc: false,
      designSource: "EXCEL",
      allowOutlineFallback: true,
    });
    expect(nonCncSnap?.cncOps).toEqual([]);

    // Removing CNC from route clears cncOps; adding CNC populates one unset op
    const stripped = attachRouteStepsToSnapshot(sanitized!, [
      { id: "cut", kind: "CUT", stationCode: "SAW", title: "برش", required: true },
      { id: "pack", kind: "PACK", stationCode: "QC_PACK", title: "بسته‌بندی", required: true },
    ]);
    expect(stripped.cncOps).toEqual([]);

    const reAdded = attachRouteStepsToSnapshot(nonCncSnap!, [
      { id: "cut", kind: "CUT", stationCode: "SAW", title: "برش", required: true },
      { id: "cnc", kind: "CNC", stationCode: "CNC", title: "CNC", required: true },
    ]);
    expect(reAdded.cncOps).toHaveLength(1);
    expect(reAdded.cncOps[0]).toMatchObject({
      depthMm: 0,
      depthSource: "UNSET",
      toolFamily: "",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
    });
  });
});
