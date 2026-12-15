import * as React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";

import { buildTemplate } from "./templates";
import { buildDesignDxf } from "./dxf";
import { DesignPreview } from "../../components/wood/design-preview";
import type { GrooveLineSpec } from "./types";

describe("Per-Line CAD Parameters (SVG + DXF + Engine)", () => {
  afterEach(() => {
    cleanup();
  });

  it("updates groove primitives deterministically with per-line bit, diameter, depth, spacing, and pass count", () => {
    const lineSpecs: GrooveLineSpec[] = [
      { lineIndex: 1, bitType: "V_BIT", bitDiameterMm: 12, cutDepthMm: 4.5, spacingMm: 70, passCount: 2 },
      { lineIndex: 2, bitType: "BALL_NOSE", bitDiameterMm: 8, cutDepthMm: 3, spacingMm: 110, passCount: 1 },
    ];

    const buildA = buildTemplate("KD-DOOR-GROOVE-V", {
      width: 600,
      height: 720,
      grooveCount: 2,
      grooveMargin: 50,
      grooveLines: lineSpecs,
    });
    const buildB = buildTemplate("KD-DOOR-GROOVE-V", {
      width: 600,
      height: 720,
      grooveCount: 2,
      grooveMargin: 50,
      grooveLines: lineSpecs,
    });

    expect(buildA).toBeTruthy();
    expect(buildA?.paramsSignature).toBe(buildB?.paramsSignature);

    const grooves = buildA!.geometry.primitives.filter(
      (p): p is Extract<typeof p, { kind: "line" }> => p.kind === "line" && p.layer === "GROOVE",
    );
    expect(grooves).toHaveLength(2);
    // Line 1: margin (50) + spacing (70) = 120
    expect(grooves[0].x1).toBe(120);
    expect(grooves[0].bitType).toBe("V_BIT");
    expect(grooves[0].bitDiameterMm).toBe(12);
    expect(grooves[0].cutDepthMm).toBe(4.5);
    expect(grooves[0].passCount).toBe(2);

    // Line 2: 120 + spacing (110) = 230
    expect(grooves[1].x1).toBe(230);
    expect(grooves[1].bitType).toBe("BALL_NOSE");
    expect(grooves[1].bitDiameterMm).toBe(8);
    expect(grooves[1].cutDepthMm).toBe(3);
    expect(grooves[1].passCount).toBe(1);

    // Changing line 2 spacing deterministically shifts line 2 and updates paramsSignature
    const buildMoved = buildTemplate("KD-DOOR-GROOVE-V", {
      width: 600,
      height: 720,
      grooveCount: 2,
      grooveMargin: 50,
      grooveLines: [
        lineSpecs[0],
        { ...lineSpecs[1], spacingMm: 160 },
      ],
    });
    const movedGrooves = buildMoved!.geometry.primitives.filter(
      (p): p is Extract<typeof p, { kind: "line" }> => p.kind === "line" && p.layer === "GROOVE",
    );
    expect(movedGrooves[0].x1).toBe(120);
    expect(movedGrooves[1].x1).toBe(280);
    expect(buildMoved!.paramsSignature).not.toBe(buildA!.paramsSignature);
  });

  it("renders per-line CAD attributes in DesignPreview SVG and selects lines on click", () => {
    const onSelectLine = vi.fn();
    const build = buildTemplate("KD-DOOR-GROOVE-V", {
      width: 600,
      height: 720,
      grooveCount: 2,
      grooveMargin: 50,
      grooveLines: [
        { lineIndex: 1, bitType: "END_MILL", bitDiameterMm: 15, cutDepthMm: 6, spacingMm: 90, passCount: 3 },
        { lineIndex: 2, bitType: "V_BIT", bitDiameterMm: 6, cutDepthMm: 2.5, spacingMm: 90, passCount: 1 },
      ],
    })!;

    const { container } = render(
      <DesignPreview
        geometry={build.geometry}
        showCrossSection
        selectedLineIndex={1}
        onSelectLine={onSelectLine}
      />,
    );

    const line1 = container.querySelector('line[data-line-index="1"]')!;
    const line2 = container.querySelector('line[data-line-index="2"]')!;
    expect(line1).toBeTruthy();
    expect(line2).toBeTruthy();
    expect(line1.getAttribute("data-bit-diameter")).toBe("15");
    expect(line1.getAttribute("data-cut-depth")).toBe("6");
    expect(line1.getAttribute("data-pass-count")).toBe("3");
    expect(line2.getAttribute("data-bit-diameter")).toBe("6");

    fireEvent.click(line2);
    expect(onSelectLine).toHaveBeenCalledWith(2);

    // Cross-section summary displays per-line specs
    expect(container.textContent).toContain("Ø15mm");
    expect(container.textContent).toContain("Z6mm");
  });

  it("generates deterministic DXF reflecting per-line CAD edits", async () => {
    const baseBuild = buildTemplate("KD-DOOR-GROOVE-V", {
      width: 600,
      height: 720,
      grooveCount: 2,
      grooveMargin: 50,
      grooveLines: [
        { lineIndex: 1, bitType: "V_BIT", bitDiameterMm: 10, cutDepthMm: 4, spacingMm: 80, passCount: 2 },
        { lineIndex: 2, bitType: "END_MILL", bitDiameterMm: 6, cutDepthMm: 3, spacingMm: 100, passCount: 1 },
      ],
    })!;

    const dxf1 = await buildDesignDxf(baseBuild, "leaf");
    const dxf1Repeat = await buildDesignDxf(baseBuild, "leaf");
    expect(dxf1?.content).toBe(dxf1Repeat?.content);
    expect(dxf1?.content).toContain("GROOVE_LINE #1 | BIT=V_BIT D=10mm | DEPTH=4mm | PASSES=2");
    expect(dxf1?.content).toContain("GROOVE_LINE #2 | BIT=END_MILL D=6mm | DEPTH=3mm | PASSES=1");

    const editedBuild = buildTemplate("KD-DOOR-GROOVE-V", {
      width: 600,
      height: 720,
      grooveCount: 2,
      grooveMargin: 50,
      grooveLines: [
        { lineIndex: 1, bitType: "V_BIT", bitDiameterMm: 14, cutDepthMm: 5.5, spacingMm: 95, passCount: 3 },
        { lineIndex: 2, bitType: "END_MILL", bitDiameterMm: 6, cutDepthMm: 3, spacingMm: 100, passCount: 1 },
      ],
    })!;
    const dxf2 = await buildDesignDxf(editedBuild, "leaf");
    expect(dxf2?.content).not.toBe(dxf1?.content);
    expect(dxf2?.content).toContain("GROOVE_LINE #1 | BIT=V_BIT D=14mm | DEPTH=5.5mm | PASSES=3");
  });

  it("supports per-line CAD specs inside cabinet leafConfigs", () => {
    const cab = buildTemplate(
      "KD-CABINET-BASE-UNIT",
      { width: 800, height: 720, depth: 550 },
      {
        "front-1": {
          slotKey: "front-1",
          label: "درب چپ",
          kind: "DOOR",
          leafSide: "LEFT",
          style: "GROOVE_V",
          colorSlot: 1,
          grooveCount: 2,
          grooveLines: [
            { lineIndex: 1, bitType: "BALL_NOSE", bitDiameterMm: 8, cutDepthMm: 3.5, spacingMm: 65, passCount: 2 },
          ],
        },
      },
    )!;
    const grooveLine = cab.geometry.primitives.find(
      (p): p is Extract<typeof p, { kind: "line" }> =>
        p.kind === "line" && p.layer === "GROOVE" && p.slotKey === "front-1" && p.lineIndex === 1,
    );
    expect(grooveLine).toBeTruthy();
    expect(grooveLine?.bitType).toBe("BALL_NOSE");
    expect(grooveLine?.bitDiameterMm).toBe(8);
    expect(grooveLine?.cutDepthMm).toBe(3.5);
  });
});
