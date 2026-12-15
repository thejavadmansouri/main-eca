import * as React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PieceLabel50 } from "./PieceLabel50";
import { PieceLabelSheet } from "./PieceLabelSheet";
import { OffcutLabel50 } from "./OffcutLabel50";
import { buildOffcutLabelData, buildPieceLabelData } from "@/lib/piece-label";
import { applyTechnicalProfile, buildTemplate, partSnapshot } from "@/lib/design-library";

const ALLOWED_MONOCHROME_COLORS = new Set([
  "",
  "none",
  "#000",
  "#000000",
  "#fff",
  "#ffffff",
  "black",
  "white",
]);

function assertMonochromeSvg(svg: SVGSVGElement) {
  const elements = [svg, ...Array.from(svg.querySelectorAll("*"))];
  for (const el of elements) {
    const fill = (el.getAttribute("fill") ?? "").trim().toLowerCase();
    const stroke = (el.getAttribute("stroke") ?? "").trim().toLowerCase();
    if (fill && !fill.startsWith("url(#")) {
      expect(ALLOWED_MONOCHROME_COLORS.has(fill), `Unexpected fill "${fill}" on <${el.tagName}>`).toBe(true);
    }
    if (stroke) {
      expect(ALLOWED_MONOCHROME_COLORS.has(stroke), `Unexpected stroke "${stroke}" on <${el.tagName}>`).toBe(true);
    }
    if (stroke && stroke !== "none" && !el.closest("defs")) {
      const sw = Number(el.getAttribute("stroke-width"));
      if (Number.isFinite(sw)) {
        // viewBox uses 10 units = 1mm, so 2.5 = 0.25mm
        expect(sw).toBeGreaterThanOrEqual(2.5);
      }
    }
  }
}

function makePocketShakerSnapshot() {
  const build = buildTemplate("KD-CAB-DOOR-SHAKER-CNC", {
    width: 396,
    height: 716,
    thickness: 18,
    borderLeft: 65,
    borderRight: 65,
    borderTop: 65,
    borderBottom: 65,
  })!;
  return partSnapshot(build, build.parts[0], undefined);
}

function makeApprovedGrooveSnapshot() {
  const build = buildTemplate("KD-DOOR-GROOVE-V", {
    width: 396,
    height: 716,
    thickness: 18,
    grooveCount: 5,
    grooveMargin: 45,
    grooveProfile: "V",
  })!;
  const opId = build.cncOps[0]!.id;
  const approved = applyTechnicalProfile(build, {
    machineProfileConfirmed: true,
    approvals: {
      [opId]: {
        opId,
        depthMm: 6,
        toolFamily: "V-Bit 90°",
        machineProfileId: "CNC-01",
        approvedBy: "مسئول فنی",
        approvedAt: "2026-12-01T10:00:00Z",
      },
    },
  });
  return partSnapshot(approved, approved.parts[0]);
}

describe("PieceLabel50 & PieceLabelSheet", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders 15mm raw QR (never JSON), 2-line installLine, edge banding, route chips, and hides CNC drawing on non-CNC pieces", () => {
    const data = buildPieceLabelData(
      {
        code: "WOOD-1405-44",
        shortCode: "59C01K",
        customerName: "سارا محمدی",
        projectTitle: "پروژه الهیه",
        totalOrderPieces: 200,
        customRoute: ["SAW", "EDGE", "ASSM", "QC_PACK"],
      },
      {
        id: "p-plain",
        partName: "دیواره راست",
        materialType: "ام‌دی‌اف سفید ۱۶",
        lengthMm: 720,
        widthMm: 560,
        thicknessMm: 16,
        quantity: 1,
        grainDirection: "LENGTHWISE",
        edgeL1: "2mm سفید",
        edgeL2: "بدون نوار",
        edgeW1: "-",
        edgeW2: "0",
        unitName: "یونیت زمینی ۶۰",
        leafSide: "RIGHT",
        installPosition: "ردیف پایین سمت راست",
        pieceStatuses: [{ index: 1, pieceBarcode: "59C01K-007" }],
      },
      1,
    );

    const view = render(<PieceLabel50 data={data} />);
    const card = within(view.getByTestId("piece-label-50"));

    // QR value is raw code string, never JSON, size 15mm
    const qr = view.container.querySelector('[data-qr-value="59C01K-007"]') as SVGElement | null;
    expect(qr).toBeTruthy();
    expect(qr?.getAttribute("data-qr-value")).toBe("59C01K-007");
    expect(qr?.style.width).toBe("15mm");
    expect(qr?.style.height).toBe("15mm");

    // Header: piece code + seq/total
    expect(card.getByText("59C01K-007")).toBeTruthy();
    expect(card.getByText("7/200")).toBeTruthy();

    // installLine allows 2 lines (line-clamp-2 instead of truncate)
    const installEl = view.getByTestId("install-line");
    expect(installEl.className).toContain("line-clamp-2");
    expect(installEl.className).not.toContain("truncate");

    // Dimensions, grain, customer/project
    expect(card.getByText("720×560×16 mm")).toBeTruthy();
    expect(card.getByLabelText("رگه طولی")).toBeTruthy();
    expect(card.getByText(/سارا محمدی · پروژه الهیه/)).toBeTruthy();

    // Edges: only L1 is banded
    expect(view.container.querySelector('[data-edge-side="L1"]')?.getAttribute("data-edge-banded")).toBe("true");
    expect(view.container.querySelector('[data-edge-side="L2"]')?.getAttribute("data-edge-banded")).toBe("false");
    expect(view.container.querySelector('[data-edge-side="W1"]')?.getAttribute("data-edge-banded")).toBe("false");
    expect(view.container.querySelector('[data-edge-side="W2"]')?.getAttribute("data-edge-banded")).toBe("false");

    // Route chips with next station emphasized
    expect(view.container.querySelector('[data-station-chip="EDGE"]')?.getAttribute("data-next-station")).toBe("true");
    expect(view.container.querySelector('[data-station-chip="SAW"]')?.getAttribute("data-next-station")).toBe("false");

    // No CNC drawing for plain piece
    expect(view.queryByTestId("cnc-design-thumbnail")).toBeNull();
    expect(view.queryByTestId("cnc-part-drawing")).toBeNull();
  });

  it("renders 12mm QR, monochrome B&W 2D groove drawing with LTR dimensions, and spec line for V-groove CNC piece", () => {
    const snapshot = makeApprovedGrooveSnapshot();
    const data = buildPieceLabelData(
      {
        shortCode: "59C01K",
        customerName: "حسینی",
        projectTitle: "آشپزخانه ولنجک",
        totalOrderPieces: 200,
      },
      {
        id: "p-groove",
        partName: "درب کابینت شیاردار",
        materialType: "MDF خام ۱۸",
        lengthMm: 716,
        widthMm: 396,
        thicknessMm: 18,
        quantity: 1,
        pieceStatuses: [{ index: 1, pieceBarcode: "59C01K-142" }],
        designSnapshot: snapshot,
      },
      1,
    );

    const view = render(<PieceLabel50 data={data} />);
    const qr = view.container.querySelector('[data-qr-value="59C01K-142"]') as SVGElement | null;
    expect(qr).toBeTruthy();
    expect(qr?.style.width).toBe("12mm");
    expect(qr?.style.height).toBe("12mm");

    const thumb = view.getByTestId("cnc-design-thumbnail");
    expect(thumb.style.width).toBe("26mm");

    const svg = within(thumb).getByTestId("cnc-part-drawing") as unknown as SVGSVGElement;
    assertMonochromeSvg(svg);

    // Overall W/H + groove placement dimensions in Latin digits & monospace
    expect(svg.querySelector('[data-dim="width"]')?.textContent).toBe("396");
    expect(svg.querySelector('[data-dim="height"]')?.textContent).toBe("716");
    expect(svg.querySelector('[data-dim="margin"]')?.textContent).toBe("96");
    expect(svg.querySelector('[data-dim="pitch"]')?.textContent).toBe("51");
    expect(svg.querySelector('[data-dim="end-margin"]')?.textContent).toBe("45");

    const dimTexts = Array.from(svg.querySelectorAll("text"));
    expect(dimTexts.length).toBeGreaterThanOrEqual(5);
    for (const t of dimTexts) {
      expect(t.style.direction).toBe("ltr");
      expect(t.style.fontFamily).toContain("monospace");
      expect(t.style.fontFeatureSettings).toContain('"ss01" 0');
      expect(t.textContent).toMatch(/^[0-9.]+$/);
    }

    expect(view.getByTestId("cnc-spec-line").textContent).toBe(
      "شیار V ×۵ · لبه ۹۶ · گام ۵۱ · عمق ۶ · V-Bit 90°",
    );
  });

  it("renders 12mm QR, monochrome pocket/frame drawing with offset dimensions, and spec line for Shaker CNC piece", () => {
    const snapshot = makePocketShakerSnapshot();
    const data = buildPieceLabelData(
      {
        shortCode: "59C01K",
        customerName: "کارفرما",
        projectTitle: "ویلا",
        totalOrderPieces: 50,
      },
      {
        id: "p-cnc",
        partName: "درب شیکر",
        materialType: "MDF خام ۱۸",
        lengthMm: 716,
        widthMm: 396,
        thicknessMm: 18,
        quantity: 1,
        pieceStatuses: [{ index: 1, pieceBarcode: "59C01K-012" }],
        designSnapshot: {
          ...snapshot,
          installMeta: {
            unitName: "کابینت دیواری",
            leafSide: "RIGHT",
            installPosition: "بالا راست",
          },
        },
      },
      1,
    );

    const view = render(<PieceLabel50 data={data} />);
    const qr = view.container.querySelector('[data-qr-value="59C01K-012"]') as SVGElement | null;
    expect(qr?.style.width).toBe("12mm");

    const svg = view.getByTestId("cnc-part-drawing") as unknown as SVGSVGElement;
    assertMonochromeSvg(svg);

    expect(svg.querySelector('[data-dim="width"]')?.textContent).toBe("396");
    expect(svg.querySelector('[data-dim="height"]')?.textContent).toBe("716");
    expect(svg.querySelector('[data-dim="frame-left"]')?.textContent).toBe("65");
    expect(svg.querySelector('[data-dim="frame-top"]')?.textContent).toBe("65");
    expect(view.getByTestId("cnc-spec-line").textContent).toBe("پاکت · لبه ۶۵");

    // installMeta shown
    expect(view.getByText(/کابینت دیواری · لنگه راست · بالا راست/)).toBeTruthy();
  });

  it("shows CNC drawing and 12mm QR even when nextStation is EDGE or SAW", () => {
    const baseSnapshot = makeApprovedGrooveSnapshot();

    // Case 1: route starts SAW -> EDGE -> CNC -> QC_PACK so nextStation at SAW is EDGE
    const edgeFirstSnapshot = {
      ...baseSnapshot,
      route: {
        partFamily: "FRONT",
        partKeys: [baseSnapshot.partKey],
        steps: [
          { id: "cut", kind: "CUT" as const, stationCode: "SAW", title: "برش", required: true },
          { id: "edge", kind: "EDGE" as const, stationCode: "EDGE", title: "نوار لبه", required: true },
          { id: "cnc", kind: "CNC" as const, stationCode: "CNC", title: "CNC", required: true },
          { id: "pack", kind: "PACK" as const, stationCode: "QC_PACK", title: "بسته‌بندی", required: true },
        ],
      },
    };
    const edgeNextData = buildPieceLabelData(
      { shortCode: "59C01K", totalOrderPieces: 10 },
      {
        id: "cnc-edge-first",
        partName: "درب نوار-قبل-CNC",
        materialType: "MDF ۱۸",
        lengthMm: 716,
        widthMm: 396,
        thicknessMm: 18,
        quantity: 1,
        pieceStatuses: [{ index: 1, pieceBarcode: "59C01K-021" }],
        designSnapshot: edgeFirstSnapshot,
      },
      1,
    );
    expect(edgeNextData.nextStationCode).toBe("EDGE");
    expect(edgeNextData.isCnc).toBe(true);

    const viewEdge = render(<PieceLabel50 data={edgeNextData} />);
    expect(viewEdge.getByTestId("cnc-part-drawing")).toBeTruthy();
    expect((viewEdge.container.querySelector('[data-qr-value="59C01K-021"]') as SVGElement).style.width).toBe("12mm");
    expect(viewEdge.container.querySelector('[data-station-chip="EDGE"]')?.getAttribute("data-next-station")).toBe("true");
    cleanup();

    // Case 2: nextStation is SAW (e.g. only SAW in route or remaining station is SAW, while cncOps is present)
    const sawOnlySnapshot = {
      ...baseSnapshot,
      route: {
        partFamily: "FRONT",
        partKeys: [baseSnapshot.partKey],
        steps: [{ id: "cut", kind: "CUT" as const, stationCode: "SAW", title: "برش", required: true }],
      },
    };
    const sawNextData = buildPieceLabelData(
      { shortCode: "59C01K", totalOrderPieces: 10 },
      {
        id: "cnc-saw-next",
        partName: "درب CNC با ایستگاه بعدی SAW",
        materialType: "MDF ۱۸",
        lengthMm: 716,
        widthMm: 396,
        thicknessMm: 18,
        quantity: 1,
        pieceStatuses: [{ index: 1, pieceBarcode: "59C01K-022" }],
        designSnapshot: sawOnlySnapshot,
      },
      1,
    );
    expect(sawNextData.nextStationCode).toBe("SAW");
    expect(sawNextData.isCnc).toBe(true);

    const viewSaw = render(<PieceLabel50 data={sawNextData} />);
    expect(viewSaw.getByTestId("cnc-part-drawing")).toBeTruthy();
    expect((viewSaw.container.querySelector('[data-qr-value="59C01K-022"]') as SVGElement).style.width).toBe("12mm");
    expect(viewSaw.container.querySelector('[data-station-chip="SAW"]')?.getAttribute("data-next-station")).toBe("true");
  });

  it("PieceLabelSheet batch renders all pieces on separate 50x50 page containers", () => {
    const order = { shortCode: "59C01K", totalOrderPieces: 20, customRoute: ["SAW", "EDGE", "QC_PACK"] };
    const labels = [1, 2, 3].map((idx) =>
      buildPieceLabelData(
        order,
        {
          id: `item-${idx}`,
          partName: `قطعه ${idx}`,
          materialType: "MDF ۱۶",
          lengthMm: 600,
          widthMm: 400,
          thicknessMm: 16,
          quantity: 1,
          pieceStatuses: [{ index: 1, pieceBarcode: `59C01K-00${idx}` }],
        },
        1,
      ),
    );

    const view = render(<PieceLabelSheet labels={labels} />);
    const pages = view.container.querySelectorAll(".piece-label-50-page");
    expect(pages.length).toBe(3);
    expect(view.container.querySelector('[data-qr-value="59C01K-001"]')).toBeTruthy();
    expect(view.container.querySelector('[data-qr-value="59C01K-002"]')).toBeTruthy();
    expect(view.container.querySelector('[data-qr-value="59C01K-003"]')).toBeTruthy();
  });

  it("OffcutLabel50 renders QR with raw offcut barcode", () => {
    const data = buildOffcutLabelData({
      barcode: "OFC-1200x600-A1B2-X9Z",
      materialType: "MDF سفید ۱۶",
      lengthMm: 1200,
      widthMm: 600,
      thicknessMm: 16,
      shelfLocation: "A-03",
    });

    const view = render(<OffcutLabel50 data={data} />);
    expect(view.container.querySelector('[data-qr-value="OFC-1200x600-A1B2-X9Z"]')).toBeTruthy();
    expect(screen.getByText("OFC-1200x600-A1B2-X9Z")).toBeTruthy();
    expect(screen.getByText("قفسه: A-03")).toBeTruthy();
  });

  it("renders monochrome door-spec-line with model code, RAL, hinge, and options without breaking B&W rules", () => {
    const data = buildPieceLabelData(
      { shortCode: "59C01K", totalOrderPieces: 10 },
      {
        id: "door-spec-1",
        partName: "درب کابینت",
        materialType: "MDF خام ۱۸",
        lengthMm: 716,
        widthMm: 396,
        thicknessMm: 18,
        quantity: 1,
        doorModelCode: "DN 2030",
        ralCode: "RAL 7035",
        ralNameFa: "طوسی روشن",
        hingeSide: "left",
        hingeCount: 2,
        steelStrip: "gold",
        liner: "vertical",
        doorControlSpecs: {
          finishType: "POLYURETHANE",
          glassPattern: "2x2",
        },
        pieceStatuses: [{ index: 1, pieceBarcode: "59C01K-099" }],
        designSnapshot: makePocketShakerSnapshot(),
      },
      1,
    );

    const view = render(<PieceLabel50 data={data} />);
    const specEl = view.getByTestId("door-spec-line");
    expect(specEl.textContent).toContain("DN 2030");
    expect(specEl.textContent).toContain("RAL 7035");
    expect(specEl.textContent).toContain("گازور چپ (2)");
    expect(specEl.textContent).toContain("استیل طلایی");
    expect(specEl.textContent).toContain("لاینر عمودی");
    const svg = view.getByTestId("cnc-part-drawing") as unknown as SVGSVGElement;
    assertMonochromeSvg(svg);
  });
});
