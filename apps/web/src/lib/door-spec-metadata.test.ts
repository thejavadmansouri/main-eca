import { describe, expect, it } from "vitest";
import {
  applyDoorMetadataToSnapshot,
  buildDoorSpecDisplay,
  extractDoorPartMetadata,
  formatLinerLabelFa,
} from "./door-spec-metadata";
import { buildTemplate, partSnapshot } from "./design-library";

describe("door-spec-metadata", () => {
  it("formats liner values accurately including vertical/horizontal and recessed/surface", () => {
    expect(formatLinerLabelFa("vertical")).toBe("لاینر عمودی");
    expect(formatLinerLabelFa("horizontal")).toBe("لاینر افقی");
    expect(formatLinerLabelFa("recessed")).toBe("لاینر توکار");
    expect(formatLinerLabelFa("surface")).toBe("لاینر روکار");
    expect(formatLinerLabelFa("none")).toBeNull();
    expect(formatLinerLabelFa("")).toBeNull();
  });

  it("extracts metadata from top-level fields and falls back to designSnapshot.params", () => {
    const build = buildTemplate("KD-CAB-DOOR-SHAKER-CNC", {
      width: 400,
      height: 716,
      thickness: 18,
    })!;
    const baseSnap = partSnapshot(build, build.parts[0]);
    const enriched = applyDoorMetadataToSnapshot(baseSnap, {
      itemKind: "DOOR",
      doorModelCode: "DN 2030",
      ralCode: "RAL 7035",
      ralNameFa: "طوسی روشن",
      colorHex: "#D7D7D7",
      colorAssignMode: "RAL",
      hingeSide: "left",
      hingeCount: 2,
      hasHingeHoles: true,
      steelStrip: "gold",
      liner: "vertical",
      miter: "45_top",
      doorControlSpecs: {
        finishType: "POLYURETHANE",
        glassPattern: "2x2",
        packaging: "premium",
      },
    });

    const extracted = extractDoorPartMetadata(undefined, enriched);
    expect(extracted).toMatchObject({
      itemKind: "DOOR",
      doorModelCode: "DN 2030",
      ralCode: "RAL 7035",
      ralNameFa: "طوسی روشن",
      colorHex: "#D7D7D7",
      colorAssignMode: "RAL",
      hingeSide: "left",
      hingeCount: 2,
      hasHingeHoles: true,
      steelStrip: "gold",
      liner: "vertical",
      miter: "45_top",
      doorControlSpecs: {
        finishType: "POLYURETHANE",
        glassPattern: "2x2",
        packaging: "premium",
      },
    });

    // Preserves readiness & never spoofs CNC approval
    expect(enriched.readiness).toEqual(baseSnap.readiness);
    expect(enriched.cncOps.every((op) => op.depthSource !== "TECH_APPROVED")).toBe(true);

    // Idempotent when applied again with same metadata
    const secondPass = applyDoorMetadataToSnapshot(enriched, extracted);
    expect(secondPass).toBe(enriched);

    // Display formatting
    const display = buildDoorSpecDisplay(extracted);
    expect(display.modelBadge).toBe("DN 2030");
    expect(display.ralBadge).toBe("RAL 7035 (طوسی روشن)");
    expect(display.hingeBadge).toBe("گازور چپ (2)");
    expect(display.optionBadges).toEqual([
      "شیشه 2x2",
      "استیل طلایی",
      "لاینر عمودی",
      "فارسی‌بر بالا",
      "بسته ویژه",
    ]);
  });

  it("clears RAL metadata when colorAssignMode is UNASSIGNED without mutating unrelated snapshots", () => {
    const build = buildTemplate("KD-DOOR-FLAT", { width: 400, height: 700, thickness: 16 })!;
    const baseSnap = partSnapshot(build, build.parts[0]);

    // Neutral metadata on a snapshot without RAL preserves exact object reference
    const untouched = applyDoorMetadataToSnapshot(baseSnap, {
      itemKind: "BODY",
      colorAssignMode: "UNASSIGNED",
      steelStrip: "none",
      liner: "none",
      miter: "none",
      pvcCode: "0",
      doorControlSpecs: {
        finishType: "POLYURETHANE",
        glassPattern: "none",
      },
    });
    expect(untouched).toBe(baseSnap);

    // Explicitly clearing an existing RAL updates params cleanly
    const withRal = applyDoorMetadataToSnapshot(baseSnap, {
      ralCode: "RAL 9010",
      ralNameFa: "سفید خالص",
      colorHex: "#FFFFFF",
      colorAssignMode: "RAL",
    });
    expect(withRal.params.ralCode).toBe("RAL 9010");
    const cleared = applyDoorMetadataToSnapshot(withRal, {
      ralCode: "",
      ralNameFa: "",
      colorAssignMode: "UNASSIGNED",
    });
    expect(cleared.params.ralCode).toBe("");
    expect(cleared.params.colorAssignMode).toBe("UNASSIGNED");
  });

  it("extracts, formats, and preserves reference equality for extended Phase 1 specs", () => {
    const build = buildTemplate("KD-DOOR-FLAT", { width: 560, height: 720, thickness: 16 })!;
    const baseSnap = partSnapshot(build, build.parts[0]);

    const untouched = applyDoorMetadataToSnapshot(baseSnap, {
      itemKind: "BODY",
      doorControlSpecs: {
        handleType: "none",
        doubleSidedFinish: "none",
        backGroove: "none",
        shelfPins: "none",
        cornerRadiusMm: "0",
        edgeThicknessMm: "2",
        grainDirection: "auto",
      },
    });
    expect(untouched).toBe(baseSnap);

    const enriched = applyDoorMetadataToSnapshot(baseSnap, {
      itemKind: "BODY",
      doorControlSpecs: {
        handleType: "two_hole_160",
        doubleSidedFinish: "same_color",
        backGroove: "back_left",
        shelfPins: "system32_full",
        cornerRadiusMm: "20",
      },
    });
    const extracted = extractDoorPartMetadata(undefined, enriched);
    expect(extracted.doorControlSpecs).toMatchObject({
      handleType: "two_hole_160",
      doubleSidedFinish: "same_color",
      backGroove: "back_left",
      shelfPins: "system32_full",
      cornerRadiusMm: "20",
    });

    const display = buildDoorSpecDisplay(extracted);
    expect(display.optionBadges).toEqual([
      "دستگیره دوپیچ ۱۶۰",
      "دورو رنگ",
      "شیار فیبر چپ",
      "پین طبقه (سیستم ۳۲ کامل)",
      "گوشه‌گرد R20",
    ]);
  });
});
