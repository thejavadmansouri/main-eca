import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { parseBlumDxf, getBlumSampleDxfContent } from "@/components/wood/test-blum/dxf-importer";
import { parseBlumExcel } from "@/components/wood/test-blum/excel-importer";
import {
  importWorkshopCustomerFiles,
  parseArtcamHierarchicalDxf,
} from "@/components/wood/test-blum/workshop-cnc-importer";
import {
  customPartToRawPart,
  rawPartToCustomPart,
} from "@/components/wood/test-blum/ParametricDesignBranch";
import { DxfImportCard } from "@/components/wood/test-blum/DxfImportCard";
import { buildWizardCuttingRows } from "@/components/wood/modern-order-wizard";

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

function rectGCodeMoves(minX: number, minY: number, maxX: number, maxY: number, z: number): string {
  return [
    `G0 X${minX.toFixed(3)} Y${minY.toFixed(3)} Z-17.000`,
    `G1 Z${z.toFixed(3)} F2400.000`,
    `G1 X${maxX.toFixed(3)} Y${minY.toFixed(3)} F10800.000`,
    `X${maxX.toFixed(3)} Y${maxY.toFixed(3)}`,
    `X${minX.toFixed(3)} Y${maxY.toFixed(3)}`,
    `X${minX.toFixed(3)} Y${minY.toFixed(3)}`,
    `G0 Z-17.000`,
  ].join("\n");
}

function dxfPoly(x1: number, y1: number, x2: number, y2: number): string {
  return `0\nLWPOLYLINE\n8\nDefault Layer\n90\n4\n70\n1\n10\n${x1}\n20\n${y1}\n10\n${x2}\n20\n${y1}\n10\n${x2}\n20\n${y2}\n10\n${x1}\n20\n${y2}`;
}

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  cleanup();
});

describe("Imported designSnapshot.cncOps population and wizard round-trip", () => {
  it("populates G-code cncOps with SOURCE_FILE depth, toolFamily, and no approval fields", () => {
    const gcWithTpl = importWorkshopCustomerFiles([
      { name: "2061 toolpath.tpl", bytes: new Uint8Array(Buffer.from("T-V 150-60\0TBN 6-5\0Endmill 10\0", "utf16le")) },
      { name: "2080-250.GC", text: ["T11", rectGCodeMoves(50, 50, 2000, 180, 3), "M30"].join("\n") },
    ]);
    expect(gcWithTpl.parts).toHaveLength(1);
    const gcOps = gcWithTpl.parts[0]!.designSnapshot?.cncOps ?? [];
    expect(gcOps).toHaveLength(1);
    expect(gcOps[0]).toMatchObject({
      depthMm: 3,
      depthSource: "SOURCE_FILE",
      toolFamily: "T11: Endmill 10",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
      requiresApproval: true,
    });
    expect(gcOps[0]!.depthSource).not.toBe("TECH_APPROVED");

    // G-code strip blank with 0 depth falls back to UNSET and empty toolFamily
    const ambiguous = importWorkshopCustomerFiles([
      {
        name: "300-100----200-100.GC",
        text: ["T4", rectGCodeMoves(320, 20, 430, 30, 3), rectGCodeMoves(20, 120, 130, 130, 3)].join("\n"),
      },
    ]);
    expect(ambiguous.parts).toHaveLength(2);
    for (const part of ambiguous.parts) {
      expect(part.designSnapshot?.cncOps).toHaveLength(1);
      expect(part.designSnapshot?.cncOps[0]).toMatchObject({
        depthMm: 0,
        depthSource: "UNSET",
        toolFamily: "",
        machineProfileId: "",
        approvedBy: "",
        approvedAt: "",
      });
    }
  });

  it("populates hierarchical DXF CNC parts with UNSET depth=0 and non-CNC DXF parts with cncOps=[]", () => {
    const dxf = [
      "0\nSECTION\n2\nENTITIES",
      // CNC door (has inner contours)
      dxfPoly(0, 0, 500, 720),
      dxfPoly(65, 65, 435, 655),
      // Non-CNC plain panel (no children)
      dxfPoly(1000, 0, 1400, 600),
      "0\nENDSEC\n0\nEOF",
    ].join("\n");

    const res = parseArtcamHierarchicalDxf(dxf, "mixed.dxf");
    expect(res.parts).toHaveLength(2);

    const cncPart = res.parts.find((p) => p.isCnc)!;
    expect(cncPart.customWorkflowSteps.some((s) => s.stationCode === "CNC")).toBe(true);
    expect(cncPart.designSnapshot?.cncOps).toHaveLength(1);
    expect(cncPart.designSnapshot?.cncOps[0]).toMatchObject({
      depthMm: 0,
      depthSource: "UNSET",
      toolFamily: "",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
      requiresApproval: true,
    });

    const plainPart = res.parts.find((p) => !p.isCnc)!;
    expect(plainPart.customWorkflowSteps.some((s) => s.stationCode === "CNC")).toBe(false);
    expect(plainPart.designSnapshot?.cncOps).toEqual([]);
  });

  it("populates Blum DXF CNC parts with UNSET depth=0 and non-CNC parts with cncOps=[]", () => {
    const blumRes = parseBlumDxf(getBlumSampleDxfContent(), "cabinet-test.dxf");
    const door = blumRes.parts.find((p) => p.isDoor)!;
    expect(door.designSnapshot?.route?.steps.some((s) => s.stationCode === "CNC")).toBe(true);
    expect(door.designSnapshot?.cncOps).toHaveLength(1);
    expect(door.designSnapshot?.cncOps[0]).toMatchObject({
      depthMm: 0,
      depthSource: "UNSET",
      toolFamily: "",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
    });

    const bottom = blumRes.parts.find((p) => p.name.includes("کف یونیت"))!;
    expect(bottom.isCnc).toBe(false);
    expect(bottom.designSnapshot?.route?.steps.some((s) => s.stationCode === "CNC")).toBe(false);
    expect(bottom.designSnapshot?.cncOps).toEqual([]);
  });

  it("populates Excel CNC parts with UNSET depth=0 and non-CNC parts with cncOps=[]", () => {
    const csv = [
      '"نام قطعه","نقش قطعه","جنس و متریال","طول","عرض","تعداد","عملیات CNC","نوع ماشین‌کاری CNC"',
      '"نمای کشو ابزارخور","نمای کشو","MDF سفید","596","247","2","دارد","طرح درب CNC"',
      '"پاخور جلو","فیلر","MDF سفید","598","100","1","ندارد","ندارد"',
    ].join("\n");

    const parsed = parseBlumExcel(csv, "cutlist.csv");
    expect(parsed.parts).toHaveLength(2);

    const cncPart = parsed.parts[0]!;
    expect(cncPart.isCnc).toBe(true);
    expect(cncPart.designSnapshot?.route?.steps.some((s) => s.stationCode === "CNC")).toBe(true);
    expect(cncPart.designSnapshot?.cncOps).toHaveLength(1);
    expect(cncPart.designSnapshot?.cncOps[0]).toMatchObject({
      depthMm: 0,
      depthSource: "UNSET",
      toolFamily: "",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
    });

    const nonCncPart = parsed.parts[1]!;
    expect(nonCncPart.isCnc).toBe(false);
    expect(nonCncPart.designSnapshot?.route?.steps.some((s) => s.stationCode === "CNC")).toBe(false);
    expect(nonCncPart.designSnapshot?.cncOps).toEqual([]);
  });

  it("round-trips DXF and Excel CNC/non-CNC parts through buildWizardCuttingRows", () => {
    const blumRes = parseBlumDxf(getBlumSampleDxfContent(), "cabinet-test.dxf");
    const doorRaw = blumRes.parts.find((p) => p.isDoor)!;
    const bottomRaw = blumRes.parts.find((p) => p.name.includes("کف یونیت"))!;

    const customItems = [
      rawPartToCustomPart(doorRaw, 0),
      rawPartToCustomPart(bottomRaw, 1),
    ];
    const reRaw = customItems.map((u, idx) => customPartToRawPart(u, idx));
    expect(reRaw[0]!.designSnapshot?.cncOps).toHaveLength(1);
    expect(reRaw[1]!.designSnapshot?.cncOps).toEqual([]);

    const cuttingRows = buildWizardCuttingRows(customItems);
    expect(cuttingRows).toHaveLength(2);
    expect(cuttingRows[0]!.designSnapshot?.cncOps).toHaveLength(1);
    expect(cuttingRows[0]!.designSnapshot?.cncOps[0]).toMatchObject({
      depthMm: 0,
      depthSource: "UNSET",
      toolFamily: "",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
    });
    expect(cuttingRows[1]!.designSnapshot?.cncOps).toEqual([]);
  });

  it("shows Persian technical-approval notice with op count per CNC part in DxfImportCard", async () => {
    const dxf = [
      "0\nSECTION\n2\nENTITIES",
      dxfPoly(0, 0, 500, 720),
      dxfPoly(65, 65, 435, 655),
      dxfPoly(1000, 0, 1400, 600),
      "0\nENDSEC\n0\nEOF",
    ].join("\n");

    render(React.createElement(DxfImportCard, { onImport: vi.fn() }));
    const fileInput = document.querySelector('input[type="file"][accept*=".dxf"]') as HTMLInputElement;
    const file = new File([dxf], "mixed.dxf", { type: "text/plain" });
    Object.defineProperty(file, "text", { value: async () => dxf });

    fireEvent.change(fileInput, { target: { files: [file] } });

    const notices = await screen.findAllByText(/نیازمند تأیید فنی CNC پس از ثبت سفارش/);
    expect(notices.length).toBeGreaterThan(0);
    // The active CNC part has 1 op and the non-CNC part shows "فقط برش / نوار"
    expect(screen.getByText(/فقط برش \/ نوار/)).toBeTruthy();
    expect(screen.getAllByText(/۱ عملیات/).length).toBeGreaterThan(0);
  });
});
