import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

import { buildTemplate, getTemplate } from "./design-library/templates";
import {
  PLUS_CHOOB_DOORS,
  PLUS_CHOOB_SERIES_META,
  filterPlusChoobDoors,
  getPlusChoobDoorByCode,
} from "./plus-choob-catalog";
import {
  ALL_STANDARD_COLORS,
  NCS_COLORS,
  NOVA_COLORS,
  RAL_COLORS,
  RAL_FAMILIES,
  filterRalColors,
  filterStandardColors,
  findRalColor,
  findStandardColor,
  getSuggestedCabinetColors,
  isValidHex,
} from "./ral-colors";

const EXPECTED_CODES = [
  "DN 2030",
  "DN 2031",
  "DN 2032",
  "DN 2033",
  "DN 2034",
  "DN 2035",
  "DN 2036",
  "DN 2037",
  "DN 2038",
  "DN 2039",
  "DN 2040",
  "DC 2050",
  "DC 2051",
  "DC 2052",
  "DC 2053",
  "DC 2054",
  "DC 2055",
  "DC 2056",
  "DC 2057",
  "DC 2058",
  "DC 2059",
  "DC 2060",
  "DC 2061",
  "DC 2062",
  "DE 2070",
  "DL 2090",
  "DL 2091",
  "DL 2092",
  "DL 2093",
  "DL 2094",
  "DL 2095",
  "DL 2096",
  "DL 2097",
  "DL 2098",
];

const WEB_ROOT = path.resolve(process.cwd());
const REPO_ROOT = path.resolve(WEB_ROOT, "..", "..");
const TEST_BLUM_ROOT = path.join(REPO_ROOT, "test blum");

describe("Plus Choob 34-door catalog & assets", () => {
  it("contains all 34 exact codes DN 2030..DL 2098 with isCnc === true", () => {
    expect(PLUS_CHOOB_DOORS).toHaveLength(34);
    expect(PLUS_CHOOB_DOORS.map((d) => d.code)).toEqual(EXPECTED_CODES);
    for (const door of PLUS_CHOOB_DOORS) {
      expect(door.isCnc).toBe(true);
      expect(door.maker).toBe("پلاس چوب");
      expect(door.thicknessesMm.length).toBeGreaterThan(0);
      expect(isValidHex(door.defaultColorHex)).toBe(true);
      expect(["KD-CAB-DOOR-SHAKER-CNC", "KD-DOOR-GROOVE-V"]).toContain(door.kardoTemplateCode);
      if (door.series === "DL") {
        expect(door.kardoTemplateCode).toBe("KD-DOOR-GROOVE-V");
      } else {
        expect(door.kardoTemplateCode).toBe("KD-CAB-DOOR-SHAKER-CNC");
      }
      expect(getPlusChoobDoorByCode(door.code)?.id).toBe(door.id);
      expect(getPlusChoobDoorByCode(door.numericCode)?.code).toBe(door.code);
    }
    expect(PLUS_CHOOB_SERIES_META.reduce((sum, s) => sum + s.count, 0)).toBe(34);
    expect(filterPlusChoobDoors({ series: "DN" })).toHaveLength(11);
    expect(filterPlusChoobDoors({ series: "DC" })).toHaveLength(13);
    expect(filterPlusChoobDoors({ series: "DE" })).toHaveLength(1);
    expect(filterPlusChoobDoors({ series: "DL" })).toHaveLength(9);
  });

  it("has all 34 .webp images on disk in both apps/web and test blum", () => {
    for (const door of PLUS_CHOOB_DOORS) {
      const rel = door.imagePath.replace(/^\/+/, "");
      const webFile = path.join(WEB_ROOT, "public", rel);
      const blumFile = path.join(TEST_BLUM_ROOT, "public", rel);
      expect(fs.existsSync(webFile), `Missing in apps/web: ${webFile}`).toBe(true);
      expect(fs.existsSync(blumFile), `Missing in test blum: ${blumFile}`).toBe(true);
      expect(fs.statSync(webFile).size).toBeGreaterThan(1000);
      expect(fs.statSync(blumFile).size).toBeGreaterThan(1000);
    }
  });

  it("builds every one of the 34 doors as a valid 1-piece CNC FRONT door without blockers", () => {
    for (const door of PLUS_CHOOB_DOORS) {
      const tpl = getTemplate(door.kardoTemplateCode);
      expect(tpl, `Missing template ${door.kardoTemplateCode}`).toBeTruthy();
      const build = buildTemplate(door.kardoTemplateCode, {
        ...tpl!.defaults,
        ...door.kardoTemplateParams,
        width: 400,
        height: 716,
        thickness: door.thicknessesMm[0],
        leaves: 1,
      });
      expect(build).toBeTruthy();
      const frontParts = build!.parts.filter((p) => p.category === "FRONT");
      expect(frontParts).toHaveLength(1);
      expect(frontParts[0].key).toBe("leaf");
      expect(build!.cncOps.length).toBeGreaterThan(0);
      expect(build!.readiness.design).not.toBe("BLOCKED");
    }
  });

  it("has exact 34-door parity with test blum/src/utils/plusChoobCatalog.js", async () => {
    const blumCatalogUrl = pathToFileURL(
      path.join(TEST_BLUM_ROOT, "src", "utils", "plusChoobCatalog.js"),
    ).href;
    const blumCatalog = await import(/* @vite-ignore */ blumCatalogUrl);
    expect(blumCatalog.PLUS_CHOOB_DOORS).toHaveLength(34);
    expect(blumCatalog.PLUS_CHOOB_DOORS.map((d: { code: string }) => d.code)).toEqual(EXPECTED_CODES);

    for (const tsDoor of PLUS_CHOOB_DOORS) {
      const jsDoor = blumCatalog.getPlusChoobDoorByCode(tsDoor.code);
      expect(jsDoor).toBeTruthy();
      expect(jsDoor.id).toBe(tsDoor.id);
      expect(jsDoor.numericCode).toBe(tsDoor.numericCode);
      expect(jsDoor.series).toBe(tsDoor.series);
      expect(jsDoor.isCnc).toBe(true);
      expect(jsDoor.thicknessesMm).toEqual(tsDoor.thicknessesMm);
      expect(jsDoor.thicknessLabelFa).toBe(tsDoor.thicknessLabelFa);
      expect(jsDoor.supportsPolyurethane).toBe(tsDoor.supportsPolyurethane);
      expect(jsDoor.supportsMembrane).toBe(tsDoor.supportsMembrane);
      expect(jsDoor.imagePath).toBe(tsDoor.imagePath);
      expect(jsDoor.studioStyleId).toBe(tsDoor.studioStyleId);
      expect(jsDoor.kardoTemplateCode).toBe(tsDoor.kardoTemplateCode);
      expect(jsDoor.kardoTemplateParams).toEqual(tsDoor.kardoTemplateParams);
      expect(jsDoor.defaultFinish).toBe(tsDoor.defaultFinish);
      expect(jsDoor.defaultColorHex).toBe(tsDoor.defaultColorHex);
      expect(blumCatalog.resolvePlusChoobImageUrl(jsDoor)).toMatch(/doors\/plus-choob\/.+\.webp$/);
    }
  });
});

describe("Standard RAL Classic catalog", () => {
  it("contains standard RAL Classic colors (>= 48) with valid #RRGGBB hex values and popular highlights", () => {
    expect(RAL_COLORS.length).toBeGreaterThanOrEqual(48);
    expect(RAL_FAMILIES).toHaveLength(6);

    const seenCodes = new Set<string>();
    for (const entry of RAL_COLORS) {
      expect(entry.ralCode).toMatch(/^RAL \d{4}$/);
      expect(entry.number).toMatch(/^\d{4}$/);
      expect(isValidHex(entry.hex)).toBe(true);
      expect(seenCodes.has(entry.ralCode)).toBe(false);
      seenCodes.add(entry.ralCode);
    }

    for (const popularCode of [
      "RAL 9010",
      "RAL 9003",
      "RAL 9001",
      "RAL 7035",
      "RAL 7016",
      "RAL 7047",
      "RAL 1013",
      "RAL 9005",
    ]) {
      const found = findRalColor(popularCode);
      expect(found, `Missing ${popularCode}`).toBeTruthy();
      expect(found!.isPopularCabinet).toBe(true);
    }

    expect(findRalColor("7035")?.ralCode).toBe("RAL 7035");
    expect(filterRalColors({ query: "7035" })[0]?.ralCode).toBe("RAL 7035");
    expect(filterRalColors({ family: "POPULAR" }).length).toBeGreaterThanOrEqual(8);
    expect(isValidHex("#D7D7D7")).toBe(true);
    expect(isValidHex("D7D7D7")).toBe(false);
  });

  it("has exact RAL catalog parity with test blum/src/utils/ralColors.js", async () => {
    const blumRalUrl = pathToFileURL(
      path.join(TEST_BLUM_ROOT, "src", "utils", "ralColors.js"),
    ).href;
    const blumRal = await import(/* @vite-ignore */ blumRalUrl);
    expect(blumRal.RAL_COLORS).toHaveLength(RAL_COLORS.length);
    for (const tsEntry of RAL_COLORS) {
      const jsEntry = blumRal.findRalColor(tsEntry.ralCode);
      expect(jsEntry).toEqual(tsEntry);
    }

    expect(blumRal.NCS_COLORS).toHaveLength(NCS_COLORS.length);
    for (const tsEntry of NCS_COLORS) {
      const jsEntry = blumRal.findStandardColor(tsEntry.ralCode);
      expect(jsEntry).toEqual(tsEntry);
    }

    expect(blumRal.NOVA_COLORS).toHaveLength(NOVA_COLORS.length);
    for (const tsEntry of NOVA_COLORS) {
      const jsEntry = blumRal.findStandardColor(tsEntry.ralCode);
      expect(jsEntry).toEqual(tsEntry);
    }
  });

  it("includes standard NCS and NOVA catalogs with lookup, normalization, and quick cabinet suggestions", () => {
    expect(NCS_COLORS.length).toBeGreaterThanOrEqual(40);
    expect(NOVA_COLORS.length).toBeGreaterThanOrEqual(40);
    expect(ALL_STANDARD_COLORS).toHaveLength(
      RAL_COLORS.length + NCS_COLORS.length + NOVA_COLORS.length,
    );

    const seenAll = new Set<string>();
    for (const entry of [...NCS_COLORS, ...NOVA_COLORS]) {
      expect(isValidHex(entry.hex)).toBe(true);
      expect(seenAll.has(entry.ralCode)).toBe(false);
      seenAll.add(entry.ralCode);
    }

    expect(findStandardColor("0502-Y")?.ralCode).toBe("NCS S 0502-Y");
    expect(findStandardColor("NCS S 2005-Y50R")?.system).toBe("NCS");
    expect(findStandardColor("F497")?.ralCode).toBe("NOVA F497");
    expect(findStandardColor("nova-h484")?.system).toBe("NOVA");
    expect(filterStandardColors({ system: "NCS", query: "0502" })[0]?.ralCode).toBe("NCS S 0502-Y");
    expect(filterStandardColors({ system: "NOVA", query: "F497" })[0]?.ralCode).toBe("NOVA F497");

    const suggestions = getSuggestedCabinetColors();
    expect(suggestions.length).toBeGreaterThanOrEqual(6);
    expect(suggestions.some((c) => c.system === "RAL")).toBe(true);
    expect(suggestions.some((c) => c.system === "NCS")).toBe(true);
    expect(suggestions.some((c) => c.system === "NOVA")).toBe(true);
  });
});
