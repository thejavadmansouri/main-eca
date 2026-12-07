import { describe, expect, it } from "vitest";
import { veneerPiecesFromCutlist } from "./veneer-cutlist";
import { veneerPiecesFromStation } from "./veneer-station";
import type { VeneerPiece } from "./veneer-layout";
import type { RawPartItem } from "./edge-deduction";

const baseMaterial = {
  core: "MDF",
  code: "OAK-01",
  finish: "روکش بلوط",
  displayColor: "گردو",
  thicknessMm: 18,
  grain: "NONE",
  realSampleCode: "SAMPLE-42",
  coatingType: "WOOD_VENEER",
  glossLevel: "MATTE",
  backFinish: "PVC",
  colorSlot: 2,
  provenance: "WORKSHOP_CONFIRMED",
  edges: {},
} as any;

const baseInstallMeta = { continuousGrain: false, grainGroupCode: "G-1" };

interface InputOptions {
  material?: any;
  installMeta?: any;
  thickness?: number;
  width?: number;
  height?: number;
  allowRotation?: boolean;
}

function cutlistRoute(options: InputOptions = {}) {
  const material = options.material ?? baseMaterial;
  const installMeta = options.installMeta ?? baseInstallMeta;
  const width = options.width ?? 700;
  const height = options.height ?? 400;
  const thickness = options.thickness ?? 18;
  const source = {
    id: "row-1", baseId: "row-1", name: "درب", width, height, count: 1,
    thickness, material: "MDF روکش بلوط", materialId: "oak_18",
    allowRotation: options.allowRotation ?? true, grain: material.grain,
    designSnapshot: { material, installMeta } as unknown as RawPartItem["designSnapshot"],
  };
  const placed = {
    ...source, id: "row-1-1", pieceIndex: 1, rotated: true,
    width: height, height: width, workflowPipeline: "پرس وکیوم",
  };
  const result = { groups: [{ sheets: [{ parts: [placed] }], unplacedParts: [] }] } as any;
  return veneerPiecesFromCutlist(result, [source]).pieces[0];
}

function stationRoute(options: InputOptions = {}) {
  const material = options.material ?? baseMaterial;
  const installMeta = options.installMeta ?? baseInstallMeta;
  return veneerPiecesFromStation([{
    id: "row-1-1", name: "درب", pieceIndex: 1, barcode: "row-1-1",
    width: options.width ?? 700, height: options.height ?? 400,
    thickness: options.thickness ?? 18, material: "MDF روکش بلوط",
    grainDirection: material.grain, allowRotation: options.allowRotation ?? true,
    snapshot: { material, installMeta },
  }])[0];
}

const contract = (piece: VeneerPiece) => ({
  group: piece.group,
  groupKey: piece.groupKey,
  width: piece.width,
  height: piece.height,
  allowRotation: piece.allowRotation,
});

describe("shared veneer compatibility", () => {
  it("produces the same physical contract from equivalent cutlist and station inputs", () => {
    const fromCutlist = cutlistRoute();
    const fromStation = stationRoute();
    expect(contract(fromCutlist)).toEqual(contract(fromStation));
    expect(fromCutlist.width).toBe(700);
    expect(fromCutlist.height).toBe(400);
    expect(fromCutlist.allowRotation).toBe(true);
    expect(fromStation.barcode).toBe("row-1-1");
    expect(fromStation.name).not.toContain("row-1-1");
  });

  it("never mixes pieces that differ in finish, colour, sample, coating, gloss, back, thickness or grain group", () => {
    const variants: Array<[string, Partial<InputOptions>]> = [
      ["finish", { material: { ...baseMaterial, finish: "روکش گردو" } }],
      ["colour slot", { material: { ...baseMaterial, colorSlot: 3 } }],
      ["display colour", { material: { ...baseMaterial, displayColor: "سفید" } }],
      ["sample", { material: { ...baseMaterial, realSampleCode: "SAMPLE-99" } }],
      ["coating", { material: { ...baseMaterial, coatingType: "PVC_MEMBRANE" } }],
      ["gloss", { material: { ...baseMaterial, glossLevel: "GLOSS" } }],
      ["back", { material: { ...baseMaterial, backFinish: "MELAMINE" } }],
      ["thickness", { thickness: 19, material: { ...baseMaterial, thicknessMm: 19 } }],
      ["grain group", { installMeta: { ...baseInstallMeta, grainGroupCode: "G-2" } }],
    ];

    for (const [label, variant] of variants) {
      const cutlistBase = cutlistRoute().groupKey;
      const stationBase = stationRoute().groupKey;
      expect(cutlistBase, `${label}: routes agree on baseline`).toBe(stationBase);
      expect(cutlistRoute(variant).groupKey, `${label}: cutlist must not mix`).not.toBe(cutlistBase);
      expect(stationRoute(variant).groupKey, `${label}: station must not mix`).not.toBe(stationBase);
    }
  });

  it("rotates only grain-free pieces without continuous grain or explicit denial", () => {
    const cases = [
      { name: "grain-free", material: baseMaterial, installMeta: baseInstallMeta, allowRotation: true, expected: true },
      { name: "explicit denial", material: baseMaterial, installMeta: baseInstallMeta, allowRotation: false, expected: false },
      {
        name: "continuous grain",
        material: baseMaterial,
        installMeta: { ...baseInstallMeta, continuousGrain: true },
        allowRotation: true,
        expected: false,
      },
      {
        name: "directional grain",
        material: { ...baseMaterial, grain: "VERTICAL" },
        installMeta: baseInstallMeta,
        allowRotation: true,
        expected: false,
      },
      {
        name: "unspecified grain",
        material: { ...baseMaterial, grain: undefined },
        installMeta: baseInstallMeta,
        allowRotation: true,
        expected: false,
      },
    ];

    for (const testCase of cases) {
      const options = {
        material: testCase.material,
        installMeta: testCase.installMeta,
        allowRotation: testCase.allowRotation,
      };
      expect(cutlistRoute(options).allowRotation, `${testCase.name}: cutlist`).toBe(testCase.expected);
      expect(stationRoute(options).allowRotation, `${testCase.name}: station`).toBe(testCase.expected);
    }
  });
});
