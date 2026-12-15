import { describe, expect, it } from "vitest";
import { applyTechnicalProfile, buildTemplate, partSnapshot } from "./design-library";
import { extractLabelDrawingSpec } from "./label-drawing";
import { snapshotFromImportedPart } from "./design-library/imported";

describe("label-drawing", () => {
  it("extracts V-groove placement, count, margin, pitch, and TECH_APPROVED depth from KD-DOOR-GROOVE-V", () => {
    const rawBuild = buildTemplate("KD-DOOR-GROOVE-V", {
      width: 396,
      height: 716,
      thickness: 18,
      grooveCount: 5,
      grooveMargin: 45,
      grooveProfile: "V",
    })!;
    const approvedBuild = applyTechnicalProfile(rawBuild, {
      machineProfileConfirmed: true,
      approvals: {
        "cnc-leaf-1": {
          opId: "cnc-leaf-1",
          depthMm: 6,
          toolFamily: "V-Bit 90°",
          machineProfileId: "CNC-01",
          approvedBy: "مسئول فنی",
          approvedAt: "2026-12-01T10:00:00Z",
        },
      },
    });
    const snapshot = partSnapshot(approvedBuild, approvedBuild.parts[0]);
    const spec = extractLabelDrawingSpec(snapshot)!;

    expect(spec).toBeTruthy();
    expect(spec.hasMachiningGeometry).toBe(true);
    expect(spec.outline.widthMm).toBe(396);
    expect(spec.outline.heightMm).toBe(716);
    expect(spec.grooveType).toBe("V");
    expect(spec.count).toBe(5);
    expect(spec.grooveDirection).toBe("V");
    // buildLeaf puts first vertical groove at margin + pitch = 45 + 306/6 = 96, pitch = 51
    expect(spec.edgeMarginMm).toBe(96);
    expect(spec.endMarginMm).toBe(45);
    expect(spec.pitchMm).toBe(51);
    expect(spec.depthMm).toBe(6);
    expect(spec.toolFamily).toBe("V-Bit 90°");
    expect(spec.specLine).toBe("شیار V ×۵ · لبه ۹۶ · گام ۵۱ · عمق ۶ · V-Bit 90°");
  });

  it("extracts fractional pitch and hides depth when depthSource is UNSET", () => {
    const spec = extractLabelDrawingSpec({
      geometry: {
        widthMm: 396,
        heightMm: 716,
        unit: "mm",
        origin: "TOP_LEFT",
        axes: "X_RIGHT_Y_DOWN",
        primitives: [
          { id: "o", kind: "rect", layer: "OUTLINE", role: "cut", x: 0, y: 0, w: 396, h: 716 },
          { id: "g1", kind: "line", layer: "GROOVE", role: "groove", x1: 45, y1: 45, x2: 45, y2: 671, bitType: "V_BIT" },
          { id: "g2", kind: "line", layer: "GROOVE", role: "groove", x1: 121.5, y1: 45, x2: 121.5, y2: 671, bitType: "V_BIT" },
          { id: "g3", kind: "line", layer: "GROOVE", role: "groove", x1: 198, y1: 45, x2: 198, y2: 671, bitType: "V_BIT" },
          { id: "g4", kind: "line", layer: "GROOVE", role: "groove", x1: 274.5, y1: 45, x2: 274.5, y2: 671, bitType: "V_BIT" },
          { id: "g5", kind: "line", layer: "GROOVE", role: "groove", x1: 351, y1: 45, x2: 351, y2: 671, bitType: "V_BIT" },
        ],
      },
      cncOps: [
        {
          id: "op-1",
          partKey: "leaf",
          face: "FRONT",
          type: "GROOVE",
          label: "شیار V",
          geometryIds: ["g1", "g2", "g3", "g4", "g5"],
          depthMm: 6, // even if non-null, UNSET must not be shown as approved depth
          depthSource: "UNSET",
          depthReference: "FRONT_FACE",
          toolFamily: null,
          passes: null,
          passDepthMm: null,
          order: 1,
          prerequisite: [],
          requiresApproval: true,
        },
      ],
    })!;

    expect(spec.grooveType).toBe("V");
    expect(spec.count).toBe(5);
    expect(spec.edgeMarginMm).toBe(45);
    expect(spec.pitchMm).toBe(76.5);
    expect(spec.depthMm).toBeNull();
    expect(spec.specLine).toBe("شیار V ×۵ · لبه ۴۵ · گام ۷۶٫۵");
  });

  it("extracts U (BALL_NOSE) and flat (END_MILL) groove types and handles variable spacing", () => {
    const ballNoseSpec = extractLabelDrawingSpec({
      geometry: {
        widthMm: 600,
        heightMm: 720,
        unit: "mm",
        origin: "TOP_LEFT",
        axes: "X_RIGHT_Y_DOWN",
        primitives: [
          { id: "o", kind: "rect", layer: "OUTLINE", role: "cut", x: 0, y: 0, w: 600, h: 720 },
          { id: "g1", kind: "line", layer: "GROOVE", role: "groove", x1: 50, y1: 100, x2: 550, y2: 100, bitType: "BALL_NOSE" },
          { id: "g2", kind: "line", layer: "GROOVE", role: "groove", x1: 50, y1: 220, x2: 550, y2: 220, bitType: "BALL_NOSE" },
          { id: "g3", kind: "line", layer: "GROOVE", role: "groove", x1: 50, y1: 380, x2: 550, y2: 380, bitType: "BALL_NOSE" },
        ],
      },
      cncOps: [],
    })!;

    expect(ballNoseSpec.grooveType).toBe("U");
    expect(ballNoseSpec.grooveDirection).toBe("H");
    expect(ballNoseSpec.edgeMarginMm).toBe(100);
    expect(ballNoseSpec.endMarginMm).toBe(50);
    expect(ballNoseSpec.pitchMm).toBeNull();
    expect(ballNoseSpec.specLine).toBe("شیار U ×۳ · لبه ۱۰۰");

    const flatBuild = buildTemplate("KD-DOOR-GROOVE-H", {
      width: 600,
      height: 720,
      grooveCount: 3,
      grooveMargin: 60,
      grooveProfile: "RECT",
    })!;
    const flatSnap = partSnapshot(flatBuild, flatBuild.parts[0]);
    const flatSpec = extractLabelDrawingSpec(flatSnap)!;
    expect(flatSpec.grooveType).toBe("flat");
    expect(flatSpec.grooveDirection).toBe("H");
    expect(flatSpec.count).toBe(3);
  });

  it("extracts frameOffsets for pocket shaker door (KD-CAB-DOOR-SHAKER-CNC)", () => {
    const rawBuild = buildTemplate("KD-CAB-DOOR-SHAKER-CNC", {
      width: 396,
      height: 716,
      thickness: 18,
      borderLeft: 65,
      borderRight: 65,
      borderTop: 65,
      borderBottom: 65,
    })!;
    const pocketOpId = rawBuild.cncOps[0]!.id;
    const approved = applyTechnicalProfile(rawBuild, {
      machineProfileConfirmed: true,
      approvals: {
        [pocketOpId]: {
          opId: pocketOpId,
          depthMm: 5.5,
          toolFamily: "Endmill 16",
          machineProfileId: "CNC-01",
          approvedBy: "فنی",
          approvedAt: "2026-12-01T10:00:00Z",
        },
      },
    });
    const snapshot = partSnapshot(approved, approved.parts[0]);
    const spec = extractLabelDrawingSpec(snapshot)!;

    expect(spec.grooveType).toBe("pocket");
    expect(spec.count).toBe(1);
    expect(spec.frameOffsets).toEqual({
      leftMm: 65,
      topMm: 65,
      rightMm: 65,
      bottomMm: 65,
      innerWidthMm: 266,
      innerHeightMm: 586,
    });
    expect(spec.depthMm).toBe(5.5);
    expect(spec.toolFamily).toBe("Endmill 16");
    expect(spec.specLine).toBe("پاکت · لبه ۶۵ · عمق ۵٫۵ · Endmill 16");
  });

  it("extracts frame offsets and SOURCE_FILE depth from imported ArtCAM G-Code and handles outline-only DXF honestly", () => {
    const gcodeSnap = snapshotFromImportedPart({
      id: "gc-1",
      name: "نوار شیاردار",
      lengthMm: 1850,
      widthMm: 100,
      thicknessMm: 18,
      isCnc: true,
      designSource: "DXF",
      geometry: [
        { id: "o", kind: "rect", layer: "OUTLINE", role: "cut", x: 0, y: 0, w: 1850, h: 100 },
        {
          id: "g1",
          kind: "polyline",
          layer: "GROOVE",
          role: "groove",
          closed: true,
          points: [
            [145, 20],
            [1705, 20],
            [1705, 30],
            [145, 30],
            [145, 20],
          ],
        },
        {
          id: "g2",
          kind: "polyline",
          layer: "GROOVE",
          role: "groove",
          closed: true,
          points: [
            [145, 60],
            [1705, 60],
            [1705, 70],
            [145, 70],
            [145, 60],
          ],
        },
      ],
      cncOps: [
        {
          id: "gc-cnc-1",
          depthMm: 3,
          depthSource: "SOURCE_FILE",
          toolFamily: "T4",
        },
      ],
    })!;
    const gcSpec = extractLabelDrawingSpec(gcodeSnap)!;
    expect(gcSpec.hasMachiningGeometry).toBe(true);
    expect(gcSpec.grooveDirection).toBe("H");
    expect(gcSpec.count).toBe(2);
    expect(gcSpec.edgeMarginMm).toBe(25);
    expect(gcSpec.pitchMm).toBe(40);
    expect(gcSpec.depthMm).toBe(3);
    expect(gcSpec.toolFamily).toBe("T4");

    const outlineOnlySnap = snapshotFromImportedPart({
      id: "blum-1",
      name: "درب بلوم",
      lengthMm: 716,
      widthMm: 396,
      thicknessMm: 16,
      isDoor: true,
      isCnc: true,
      designSource: "DXF",
      allowOutlineFallback: true,
      cncOps: [{ id: "dxf-1-cnc", type: "DRILL", depthMm: 0, depthSource: "UNSET", toolFamily: "" }],
    })!;
    const outlineSpec = extractLabelDrawingSpec(outlineOnlySnap)!;
    expect(outlineSpec.hasMachiningGeometry).toBe(false);
    expect(outlineSpec.grooveType).toBe("drill");
    expect(outlineSpec.count).toBe(0);
    expect(outlineSpec.specLine).toBe("سوراخکاری CNC · فقط کانتور بیرونی");
  });
});
