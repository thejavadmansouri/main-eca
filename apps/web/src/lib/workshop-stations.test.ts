import { describe, expect, it } from "vitest";
import {
  CANONICAL_STATION_ORDER,
  WORKSHOP_STATION_REGISTRY,
  getStationMeta,
  normalizeWorkshopStationCode,
  stationLabelFa,
  stationShortFa,
} from "./workshop-stations";

describe("workshop-stations registry", () => {
  it("contains metadata in order for every canonical station", () => {
    expect(CANONICAL_STATION_ORDER).toHaveLength(16);
    expect(CANONICAL_STATION_ORDER.indexOf("TRIM")).toBe(
      CANONICAL_STATION_ORDER.indexOf("PAINT") - 1,
    );
    expect(WORKSHOP_STATION_REGISTRY).toHaveLength(
      CANONICAL_STATION_ORDER.length,
    );
    CANONICAL_STATION_ORDER.forEach((code, idx) => {
      const meta = getStationMeta(code);
      expect(meta.code).toBe(code);
      expect(meta.order).toBe(idx + 1);
      expect(meta.nameFa.length).toBeGreaterThan(1);
      expect(meta.shortFa.length).toBeGreaterThan(1);
      expect(meta.helpFa.length).toBeGreaterThan(5);
    });
    expect(getStationMeta("TRIM").nameFa).toBe("برش نهایی / تریم");
    expect(normalizeWorkshopStationCode("TRIMMING")).toBe("TRIM");
    expect(normalizeWorkshopStationCode("FINAL_TRIM")).toBe("TRIM");
  });

  it("maps legacy uppercase and lowercase tokens cleanly", () => {
    const cases: Array<[string, string]> = [
      ["CUTTING", "SAW"],
      ["cut", "SAW"],
      ["EDGE_BANDING", "EDGE"],
      ["pvc", "EDGE"],
      ["cnc1", "CNC"],
      ["cnc2", "CNC"],
      ["sand", "SANDING"],
      ["PAINTING", "PAINT"],
      ["FINISHING", "PAINT"],
      ["color", "PAINT"],
      ["ASSEMBLY", "ASSM"],
      ["QC_PACKING", "QC_PACK"],
      ["PACK", "QC_PACK"],
      ["READY_FOR_DELIVERY", "LOAD"],
      ["READY_TO_INSTALL", "LOAD"],
      ["INSTALLATION", "INST"],
      ["INSTALLED", "INST"],
      ["PRESS", "VENEER_PRESS"],
      ["VACUUM_GLUE", "GLUE"],
    ];

    for (const [legacy, expected] of cases) {
      expect(normalizeWorkshopStationCode(legacy)).toBe(expected);
      expect(getStationMeta(legacy).code).toBe(expected);
    }
  });

  it("never falls back to raw English codes for unknown inputs", () => {
    expect(stationLabelFa("MYSTERY_STAGE_99")).toBe("ایستگاه کارگاه");
    expect(stationShortFa("FOO_BAR")).toBe("ایستگاه کارگاه");
    expect(stationLabelFa(null)).toBe("ایستگاه کارگاه");
    expect(stationLabelFa("")).toBe("ایستگاه کارگاه");
  });
});
