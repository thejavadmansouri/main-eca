import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QuickEntryGrid, edgesToPvcCode, parseEdgeCode } from "./QuickEntryGrid";
import { applyEdgeDeduction, type RawPartItem } from "./edge-deduction";
import { customPartToRawPart, rawPartToCustomPart } from "./ParametricDesignBranch";
import { buildWizardCuttingRows } from "../modern-order-wizard";
import { snapshotFromImportedPart } from "@/lib/design-library/imported";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("provides the latest keyboard edits to the wizard before opening nesting", () => {
  const ref = React.createRef<() => RawPartItem[] | undefined>();
  const nesting = vi.fn();
  const view = render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={nesting} />);
  const lengthInput = screen.getByLabelText("طول (mm) ردیف 1");
  const widthInput = screen.getByLabelText("عرض (mm) ردیف 1");
  fireEvent.change(lengthInput, { target: { value: "845" } });
  fireEvent.change(widthInput, { target: { value: "580" } });
  expect(ref.current?.()?.[0]).toMatchObject({ length: 845, height: 845, width: 580, count: 1 });
  expect(nesting).not.toHaveBeenCalled();
  fireEvent.change(lengthInput, { target: { value: "" } });
  fireEvent.change(widthInput, { target: { value: "" } });
  expect(ref.current?.()).toBeUndefined();
  view.unmount();
  expect(ref.current).toBeNull();
});

it("preserves length/width orientation when hydrating initialParts and applying edge deduction (Bug #33)", () => {
  const ref = React.createRef<() => RawPartItem[] | undefined>();
  const nesting = vi.fn();
  const initialParts: RawPartItem[] = [
    {
      id: "side-panel",
      name: "دیواره کابینت",
      length: 720,
      height: 720,
      width: 560,
      count: 2,
      thickness: 16,
      materialId: "white_16",
      material: "ام‌دی‌اف سفید صابونی ۱۶ میل",
      edges: { top: true, bottom: true, left: true, right: false },
      edgeThickness: 2,
    },
  ];
  const view = render(
    <QuickEntryGrid readPartsRef={ref} initialParts={initialParts} onDirectNesting={nesting} />,
  );

  const lengthInput = screen.getByLabelText("طول (mm) ردیف 1") as HTMLInputElement;
  const widthInput = screen.getByLabelText("عرض (mm) ردیف 1") as HTMLInputElement;
  expect(lengthInput.value).toBe("720");
  expect(widthInput.value).toBe("560");

  const read = ref.current?.();
  expect(read?.[0]).toMatchObject({ length: 720, height: 720, width: 560, count: 2 });

  const deducted = applyEdgeDeduction(read!);
  // Contract #3: top+bottom (2+2=4mm) deducted from width (560 -> 556); left (2mm) deducted from length/height (720 -> 718)
  expect(deducted[0]).toMatchObject({
    finishedHeight: 720,
    finishedWidth: 560,
    height: 718,
    length: 718,
    width: 556,
  });

  view.unmount();
});

describe("QuickEntryGrid Contract #3, metadata preservation, Persian digits, debounce & shortcuts", () => {
  it("aligns parseEdgeCode and edgesToPvcCode with Contract #3", () => {
    expect(parseEdgeCode("1t")).toEqual({ top: true, bottom: false, left: false, right: false });
    expect(parseEdgeCode("1a")).toEqual({ top: false, bottom: false, left: true, right: false });
    expect(parseEdgeCode("2t1a")).toEqual({ top: true, bottom: true, left: true, right: false });
    expect(edgesToPvcCode({ top: false, bottom: true, left: true, right: false })).toBe("1t1a");
    expect(edgesToPvcCode({ top: true, bottom: true, left: false, right: true })).toBe("2t1a");
  });

  it("supports Persian digits on length, width, count, and editable thicknessMm", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "۱,۲۰۰" } });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "۵۶۰" } });
    fireEvent.change(screen.getByLabelText("تعداد ردیف 1"), { target: { value: "۳" } });
    fireEvent.change(screen.getByLabelText("ضخامت (mm) ردیف 1"), { target: { value: "۱۸" } });

    const parts = ref.current?.();
    expect(parts).toHaveLength(1);
    expect(parts?.[0]).toMatchObject({
      length: 1200,
      height: 1200,
      width: 560,
      count: 3,
      thickness: 18,
    });
  });

  it("preserves rich RawPartItem metadata by id and clears materialProductId only when material changes", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    const snap = snapshotFromImportedPart({
      id: "rich-1",
      name: "درب CNC",
      lengthMm: 716,
      widthMm: 396,
      thicknessMm: 18,
      material: "روکش گردو طبیعی ۱۸ میل",
      materialId: "walnut_18",
      isDoor: true,
      isCnc: true,
      allowOutlineFallback: true,
    });
    const customWf = [
      { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱", active: true, done: false, note: "" },
    ];
    const routeSteps = [{ id: "r1", kind: "CUT" as const, stationCode: "SAW", title: "برش", required: true }];
    const initialParts: RawPartItem[] = [
      {
        id: "rich-1",
        name: "درب CNC",
        length: 716,
        height: 716,
        width: 396,
        thickness: 18,
        count: 2,
        materialId: "walnut_18",
        material: "کالای انبار گردو",
        rawMaterial: "روکش گردو طبیعی ۱۸ میل",
        materialProductId: "prod-walnut-1",
        grain: "VERTICAL",
        allowRotation: false,
        designSnapshot: snap,
        design: { templateCode: "KD-TEST" },
        customWorkflowSteps: customWf,
        designRouteSteps: routeSteps,
        pieceBarcodes: ["BC-1", "BC-2"],
        pieceStatuses: [{ index: 1, pieceBarcode: "BC-1", currentStationCode: "SAW" }],
      },
    ];

    render(<QuickEntryGrid readPartsRef={ref} initialParts={initialParts} onDirectNesting={vi.fn()} />);

    // Edit length without changing material -> all metadata + materialProductId must survive
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });
    const editedSameMat = ref.current?.()?.[0] as any;
    expect(editedSameMat.length).toBe(720);
    expect(editedSameMat.designSnapshot).toBe(snap);
    expect(editedSameMat.design).toEqual({ templateCode: "KD-TEST" });
    expect(editedSameMat.customWorkflowSteps).toEqual(customWf);
    expect(editedSameMat.designRouteSteps).toEqual(routeSteps);
    expect(editedSameMat.pieceBarcodes).toEqual(["BC-1", "BC-2"]);
    expect(editedSameMat.pieceStatuses).toEqual([{ index: 1, pieceBarcode: "BC-1", currentStationCode: "SAW" }]);
    expect(editedSameMat.grain).toBe("VERTICAL");
    expect(editedSameMat.rawMaterial).toBe("روکش گردو طبیعی ۱۸ میل");
    expect(editedSameMat.materialProductId).toBe("prod-walnut-1");

    // Switch away from grained wood (walnut_18 -> white_16) -> allowRotation resets to true & materialProductId clears
    fireEvent.change(screen.getByLabelText("جنس و متریال ردیف 1"), { target: { value: "white_16" } });
    const switchedMat = ref.current?.()?.[0] as any;
    expect(switchedMat.allowRotation).toBe(true);
    expect(switchedMat.materialProductId).toBeUndefined();
    expect(switchedMat.materialId).toBe("white_16");
    expect(switchedMat.designSnapshot).toBe(snap);
  });

  it("debounces live onRowsChange by 300ms while keeping readPartsRef synchronous and emitting [] when cleared", () => {
    vi.useFakeTimers();
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    const onRowsChange = vi.fn();

    render(
      <QuickEntryGrid
        readPartsRef={ref}
        onRowsChange={onRowsChange}
        onDirectNesting={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "800" } });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "500" } });

    // Synchronous readPartsRef is immediately up-to-date while debounced onRowsChange waits 300ms
    expect(ref.current?.()?.[0]).toMatchObject({ length: 800, width: 500 });
    expect(onRowsChange).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(onRowsChange).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onRowsChange).toHaveBeenCalledTimes(1);
    expect(onRowsChange.mock.calls[0][0]).toHaveLength(1);

    // Clear all rows -> emits [] after 300ms
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "" } });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onRowsChange).toHaveBeenLastCalledWith([]);
  });

  it("allows Ctrl+D on row 0 and resyncs rows when initialParts IDs change externally", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    const { rerender } = render(
      <QuickEntryGrid
        readPartsRef={ref}
        initialParts={[
          { id: "p-1", name: "پنل الف", length: 700, width: 400, count: 1 },
        ]}
        onDirectNesting={vi.fn()}
      />,
    );

    const lenInput = screen.getByLabelText("طول (mm) ردیف 1");
    fireEvent.keyDown(lenInput, { key: "d", code: "KeyD", ctrlKey: true });

    expect(screen.getByLabelText("طول (mm) ردیف 2")).toBeTruthy();
    const afterDup = ref.current?.();
    expect(afterDup).toHaveLength(2);
    expect(afterDup?.[1].name).toBe("پنل الف (کپی)");

    // External resync when IDs change
    rerender(
      <QuickEntryGrid
        readPartsRef={ref}
        initialParts={[
          { id: "p-99", name: "پنل جدید", length: 900, width: 350, count: 4 },
        ]}
        onDirectNesting={vi.fn()}
      />,
    );
    expect((screen.getByLabelText("طول (mm) ردیف 1") as HTMLInputElement).value).toBe("900");
    expect(ref.current?.()?.[0]).toMatchObject({ id: "p-99", name: "پنل جدید", length: 900, width: 350, count: 4 });
  });

  it("propagates per-row RAL, finish and 8 door options inside the row options popover", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    const onRalColorChange = vi.fn();
    render(
      <QuickEntryGrid
        readPartsRef={ref}
        onDirectNesting={vi.fn()}
        onRalColorChange={onRalColorChange}
      />,
    );

    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), {
      target: { value: "DOOR" },
    });
    fireEvent.change(screen.getByLabelText("کد طرح ردیف 1"), { target: { value: "DN 2030" } });
    fireEvent.change(screen.getByLabelText("کد رنگ (RAL) ردیف 1"), { target: { value: "9010" } });

    fireEvent.click(screen.getByTestId("row-options-trigger-1"));
    expect(screen.getByTestId("row-options-popover")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("نوع پوشش / رنگ"), { target: { value: "POLYURETHANE" } });
    fireEvent.change(screen.getByLabelText("طرح شیشه‌خور"), { target: { value: "2x2" } });
    fireEvent.change(screen.getByLabelText("طرح میله‌ای"), { target: { value: "vertical" } });
    fireEvent.change(screen.getByLabelText("گل و سرستون"), { target: { value: "classic" } });
    fireEvent.change(screen.getByLabelText("طرح تاج و پاخور"), { target: { value: "neoclassic" } });
    fireEvent.change(screen.getByLabelText("طرح راه‌راه"), { target: { value: "vertical" } });
    fireEvent.change(screen.getByLabelText("نوار استیل"), { target: { value: "gold" } });
    fireEvent.change(screen.getByLabelText("لاینر"), { target: { value: "vertical" } });
    fireEvent.change(screen.getByLabelText("بسته‌بندی"), { target: { value: "premium" } });

    const triggerText = screen.getByTestId("row-options-trigger-1").textContent ?? "";
    expect(triggerText).toContain("شیشه 2x2");
    expect(triggerText).toContain("استیل طلایی");

    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "596" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "604" } });

    expect(onRalColorChange).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "RAL", ralCode: "RAL 9010", hex: "#FFFFFF" }),
    );
    const parts = ref.current?.();
    expect(parts).toHaveLength(1);
    expect(parts?.[0]).toMatchObject({
      isDoor: true,
      isCnc: true,
      itemKind: "DOOR",
      doorModelCode: "DN 2030",
      material: "MDF خام ۱۸ (CNC)",
      thickness: 18,
      ralCode: "RAL 9010",
      steelStrip: "gold",
      liner: "vertical",
      doorControlSpecs: {
        finishType: "POLYURETHANE",
        glassPattern: "2x2",
        slatPattern: "vertical",
        columnFlower: "classic",
        crownPlinth: "neoclassic",
        stripedPattern: "vertical",
        packaging: "premium",
      },
    });
  });

  it("exposes all 13 grouped part kinds with smart defaults and disables hinge/handle on non-applicable kinds", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    const kindSelect = screen.getByLabelText("نوع کنترل ردیف 1") as HTMLSelectElement;
    expect(Array.from(kindSelect.options).map((o) => o.value)).toEqual([
      "DOOR",
      "DRAWER",
      "COVER_PANEL",
      "COLUMN",
      "CROWN_PLINTH",
      "PLINTH",
      "FLUTED_PANEL",
      "BODY",
      "SHELF",
      "BACK_PANEL",
      "DRAWER_BOX",
      "COUNTERTOP",
      "SPECIAL_PART",
    ]);

    const hingeSelect = screen.getByLabelText("گازور ردیف 1") as HTMLSelectElement;
    const handleSelect = screen.getByLabelText("دستگیره ردیف 1") as HTMLSelectElement;
    expect(hingeSelect.disabled).toBe(false);
    expect(hingeSelect.value).toBe("right");
    expect(handleSelect.disabled).toBe(false);

    // BODY -> white_16, 16mm, 1t PVC, hinge & handle disabled
    fireEvent.change(kindSelect, { target: { value: "BODY" } });
    expect(hingeSelect.disabled).toBe(true);
    expect(hingeSelect.value).toBe("none");
    expect(handleSelect.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "560" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });
    expect(ref.current?.()?.[0]).toMatchObject({
      itemKind: "BODY",
      isDoor: false,
      materialId: "white_16",
      thickness: 16,
      pvcCode: "1t",
      hingeSide: "none",
      hingeCount: 0,
    });

    // BACK_PANEL -> fiber_4, 4mm, 0 PVC
    fireEvent.change(kindSelect, { target: { value: "BACK_PANEL" } });
    expect(ref.current?.()?.[0]).toMatchObject({
      itemKind: "BACK_PANEL",
      isDoor: false,
      materialId: "fiber_4",
      thickness: 4,
      pvcCode: "0",
    });

    // COLUMN -> raw_mdf_25, 25mm, 0 PVC
    fireEvent.change(kindSelect, { target: { value: "COLUMN" } });
    expect(hingeSelect.disabled).toBe(true);
    expect(hingeSelect.value).toBe("none");
    expect(ref.current?.()?.[0]).toMatchObject({
      itemKind: "COLUMN",
      isDoor: false,
      thickness: 25,
      hingeSide: "none",
      hingeCount: 0,
    });

    // COUNTERTOP -> top_32, 32mm, 2t1a PVC
    fireEvent.change(kindSelect, { target: { value: "COUNTERTOP" } });
    expect(ref.current?.()?.[0]).toMatchObject({
      itemKind: "COUNTERTOP",
      thickness: 32,
      pvcCode: "2t1a",
    });
  });

  it("keeps per-row RAL and base defaults independent across rows while resetting special options to blank on new rows", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "596" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "604" } });
    fireEvent.change(screen.getByLabelText("کد رنگ (RAL) ردیف 1"), { target: { value: "9010" } });
    fireEvent.change(screen.getByLabelText("گازور ردیف 1"), { target: { value: "none" } });

    fireEvent.click(screen.getByTestId("row-options-trigger-1"));
    fireEvent.change(screen.getByLabelText("طرح شیشه‌خور"), { target: { value: "2x2" } });
    fireEvent.change(screen.getByLabelText("نوار استیل"), { target: { value: "gold" } });
    fireEvent.keyDown(screen.getByTestId("row-options-popover"), { key: "Enter" });

    fireEvent.click(screen.getByRole("button", { name: /افزودن ردیف جدید/ }));

    expect((screen.getByLabelText("کد رنگ (RAL) ردیف 2") as HTMLInputElement).value).toBe("RAL 9010");
    expect((screen.getByLabelText("گازور ردیف 2") as HTMLSelectElement).value).toBe("none");
    expect(screen.getByTestId("row-options-trigger-2").textContent).toContain("+ آپشن");

    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 2"), { target: { value: "460" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 2"), { target: { value: "596" } });
    fireEvent.change(screen.getByLabelText("کد رنگ (RAL) ردیف 2"), { target: { value: "7035" } });
    fireEvent.click(screen.getByTestId("row-options-trigger-2"));
    fireEvent.change(screen.getByLabelText("لاینر"), { target: { value: "vertical" } });
    fireEvent.keyDown(screen.getByTestId("row-options-popover"), { key: "Enter" });

    const parts = ref.current?.();
    expect(parts).toHaveLength(2);
    expect(parts?.[0]).toMatchObject({
      ralCode: "RAL 9010",
      hingeSide: "none",
      steelStrip: "gold",
      liner: "none",
      doorControlSpecs: expect.objectContaining({
        glassPattern: "2x2",
      }),
    });
    expect(parts?.[1]).toMatchObject({
      ralCode: "RAL 7035",
      hingeSide: "none",
      steelStrip: "none",
      liner: "vertical",
      doorControlSpecs: expect.objectContaining({
        glassPattern: "none",
      }),
    });
  });

  it("supports pure keyboard navigation in row options popover (F2 / 1-9 / 0 / Enter / Escape)", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    const width1 = screen.getByLabelText("عرض (mm) ردیف 1");
    fireEvent.change(width1, { target: { value: "596" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "604" } });

    fireEvent.keyDown(width1, { key: "F2" });
    const popover = screen.getByTestId("row-options-popover");
    fireEvent.keyDown(popover, { key: "2" }); // 1x1
    fireEvent.keyDown(popover, { key: "2" }); // 2x2
    fireEvent.keyDown(popover, { key: "7" }); // steelStrip: gold
    expect(ref.current?.()?.[0]?.doorControlSpecs?.glassPattern).toBe("2x2");
    expect(ref.current?.()?.[0]?.steelStrip).toBe("gold");

    fireEvent.keyDown(popover, { key: "0" }); // reset highlighted steelStrip -> none
    expect(ref.current?.()?.[0]?.steelStrip).toBe("none");

    fireEvent.keyDown(popover, { key: "Enter" });
    expect(screen.queryByTestId("row-options-popover")).toBeNull();

    // Open with Enter on trigger button and close with Escape
    const trigger1 = screen.getByTestId("row-options-trigger-1");
    fireEvent.keyDown(trigger1, { key: "Enter" });
    expect(screen.getByTestId("row-options-popover")).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId("row-options-popover"), { key: "Escape" });
    expect(screen.queryByTestId("row-options-popover")).toBeNull();
  });

  it("supports cm mode (e.g. 59.6 x 60.4 and 46 x 59.6) converting accurately to mm", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "سانتی‌متر (cm)" }));
    fireEvent.change(screen.getByLabelText("عرض (cm) ردیف 1"), { target: { value: "59.6" } });
    fireEvent.change(screen.getByLabelText("طول (cm) ردیف 1"), { target: { value: "60.4" } });

    fireEvent.click(screen.getByRole("button", { name: /افزودن ردیف جدید/ }));
    fireEvent.change(screen.getByLabelText("عرض (cm) ردیف 2"), { target: { value: "46" } });
    fireEvent.change(screen.getByLabelText("طول (cm) ردیف 2"), { target: { value: "59.6" } });

    const parts = ref.current?.();
    expect(parts).toHaveLength(2);
    expect(parts?.[0]).toMatchObject({ width: 596, height: 604, length: 604 });
    expect(parts?.[1]).toMatchObject({ width: 460, height: 596, length: 596 });
  });

  it("resolves door design code + hinge boring and renders live 2D & 3D schematic preview immediately", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "سانتی‌متر (cm)" }));
    fireEvent.change(screen.getByLabelText("عرض (cm) ردیف 1"), { target: { value: "46" } });
    fireEvent.change(screen.getByLabelText("طول (cm) ردیف 1"), { target: { value: "59.6" } });
    fireEvent.change(screen.getByLabelText("کد طرح ردیف 1"), { target: { value: "DN 2030" } });
    fireEvent.change(screen.getByLabelText("گازور ردیف 1"), { target: { value: "left" } });

    const parts = ref.current?.();
    expect(parts?.[0]).toMatchObject({
      isDoor: true,
      isCnc: true,
      doorModelCode: "DN 2030",
      hasHingeHoles: true,
      hingeSide: "left",
      hingeCount: 2,
      width: 460,
      height: 596,
    });

    const preview = screen.getByLabelText("شماتیک زنده ردیف 1");
    expect(preview.textContent).toContain("DN 2030");
    expect(preview.textContent).toContain("46 × 59.6 cm");
    expect(preview.textContent).toContain("460 × 596 mm");
    expect(preview.textContent).toContain("m²");
    expect(preview.textContent).toContain("kg");
    expect(preview.textContent).toContain("مسیر کارگاهی پیشنهادی");
    expect(screen.getByLabelText(/پیش‌نمای .* — نمای اندازه‌دار/)).toBeTruthy();
    expect(screen.getByLabelText("پیشنمایش سهبعدی قطعه")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "پشت / گازور" }));
    expect(preview.textContent).toContain("Edge 22.5mm");
    expect(preview.textContent).toContain("Y:");

    fireEvent.change(screen.getByLabelText("نام قطعه ردیف فعال"), {
      target: { value: "درب کابینت بالا" },
    });
    fireEvent.change(screen.getByLabelText("نوار PVC ردیف فعال"), {
      target: { value: "4" },
    });
    const updatedParts = ref.current?.();
    expect(updatedParts?.[0]).toMatchObject({
      name: "درب کابینت بالا",
      pvcCode: "4",
      edges: { top: true, bottom: true, left: true, right: true },
    });
  });

  it("confirms current row and focuses next row width on Ctrl+Enter or Enter on last cell", () => {
    render(<QuickEntryGrid onDirectNesting={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), {
      target: { value: "DOOR" },
    });
    const width1 = screen.getByLabelText("عرض (mm) ردیف 1");
    fireEvent.change(width1, { target: { value: "596" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "604" } });

    // Ctrl+Enter from any cell confirms row 1 and moves focus to row 2 width
    fireEvent.keyDown(width1, { key: "Enter", ctrlKey: true });

    expect(screen.getByLabelText("ردیف 1 تأیید شده")).toBeTruthy();
    const width2 = screen.getByLabelText("عرض (mm) ردیف 2");
    expect(document.activeElement).toBe(width2);

    // Enter on last cell (توضیحات) of row 2 confirms row 2 and jumps to row 3 width
    fireEvent.change(width2, { target: { value: "460" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 2"), { target: { value: "596" } });
    fireEvent.keyDown(screen.getByLabelText("توضیحات ردیف 2"), { key: "Enter" });

    expect(screen.getByLabelText("ردیف 2 تأیید شده")).toBeTruthy();
    const width3 = screen.getByLabelText("عرض (mm) ردیف 3");
    expect(document.activeElement).toBe(width3);
  });

  it("defaults painted/membrane doors to pvcCode '0' (zero unintended width deduction) and supports cncOversizeMm", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "716" } });

    const parts = ref.current?.();
    expect(parts).toHaveLength(1);
    expect(parts?.[0]?.pvcCode).toBe("0");
    expect(parts?.[0]?.edgeThickness).toBe(0);

    const [deducted] = applyEdgeDeduction(parts!);
    expect(deducted?.width).toBe(400);
    expect(deducted?.height).toBe(716);
    expect(deducted?.edgeDeducted).toBe(false);

    const [oversized] = applyEdgeDeduction([{ ...parts![0]!, cncOversizeMm: 3 }]);
    expect(oversized?.finishedWidth).toBe(400);
    expect(oversized?.finishedHeight).toBe(716);
    expect(oversized?.width).toBe(406);
    expect(oversized?.height).toBe(722);
    expect(oversized?.edgeDeducted).toBe(true);
  });

  it("survives full QuickEntryGrid -> CustomPart -> RawPart -> buildWizardCuttingRows round-trip with geometry & all door specs", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "596" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "716" } });
    fireEvent.change(screen.getByLabelText("کد طرح ردیف 1"), { target: { value: "DN 2030" } });
    fireEvent.change(screen.getByLabelText("کد رنگ (RAL) ردیف 1"), { target: { value: "7035" } });
    fireEvent.change(screen.getByLabelText("گازور ردیف 1"), { target: { value: "left" } });

    fireEvent.click(screen.getByTestId("row-options-trigger-1"));
    fireEvent.change(screen.getByLabelText("طرح شیشه‌خور"), { target: { value: "2x2" } });
    fireEvent.change(screen.getByLabelText("نوار استیل"), { target: { value: "gold" } });
    fireEvent.change(screen.getByLabelText("لاینر"), { target: { value: "vertical" } });
    fireEvent.change(screen.getByLabelText("بسته‌بندی"), { target: { value: "premium" } });
    fireEvent.keyDown(screen.getByTestId("row-options-popover"), { key: "Enter" });

    fireEvent.change(screen.getByLabelText("فارسی‌بر ردیف فعال"), { target: { value: "2" } });

    const quickParts = ref.current?.()!;
    expect(quickParts).toHaveLength(1);
    expect(quickParts[0]?.designPartKey).toBeTruthy();
    expect(quickParts[0]?.designSnapshot?.geometry?.primitives?.length).toBeGreaterThan(1);

    const customPart = rawPartToCustomPart(quickParts[0]!, 0);
    expect(customPart).toMatchObject({
      itemKind: "DOOR",
      doorModelCode: "DN 2030",
      ralCode: "RAL 7035",
      hingeSide: "left",
      hingeCount: 2,
      hasHingeHoles: true,
      steelStrip: "gold",
      liner: "vertical",
      miter: "2",
      hasMiter45: true,
      hasLedGroove: true,
      doorControlSpecs: expect.objectContaining({
        finishType: "POLYURETHANE",
        glassPattern: "2x2",
        packaging: "premium",
      }),
    });

    const backToRaw = customPartToRawPart(customPart, 0);
    expect(backToRaw).toMatchObject({
      itemKind: "DOOR",
      doorModelCode: "DN 2030",
      ralCode: "RAL 7035",
      hingeSide: "left",
      steelStrip: "gold",
      liner: "vertical",
      miter: "2",
    });

    const rows = buildWizardCuttingRows([customPart]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      doorModelCode: "DN 2030",
      ralCode: "RAL 7035",
      hingeSide: "left",
      hingeCount: 2,
      hasHingeHoles: true,
      steelStrip: "gold",
      liner: "vertical",
      miter: "2",
      hasMiter45: true,
      hasGlassRebate: true,
    });
    expect(rows[0]?.designSnapshot?.geometry?.primitives?.length).toBeGreaterThan(1);
    expect(rows[0]?.designSnapshot?.params).toMatchObject({
      doorModelCode: "DN 2030",
      ralCode: "RAL 7035",
      hingeSide: "left",
      steelStrip: "gold",
      liner: "vertical",
      glassPattern: "2x2",
      packaging: "premium",
    });
  });

  it("supports NCS and NOVA color code entry as well as the compact row color palette popover", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    const onRalColorChange = vi.fn();
    render(
      <QuickEntryGrid
        readPartsRef={ref}
        onDirectNesting={vi.fn()}
        onRalColorChange={onRalColorChange}
      />,
    );

    // Enter dimensions so row is populated and emitted by readPartsRef
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "716" } });

    // Direct NCS code input (short form "0502-Y")
    fireEvent.change(screen.getByLabelText("کد رنگ (RAL) ردیف 1"), {
      target: { value: "0502-Y" },
    });
    expect(onRalColorChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        mode: "NCS",
        ralCode: "NCS S 0502-Y",
        hex: "#F3EFE3",
      }),
    );

    // Open row color palette popover and pick NOVA F497 suggestion
    fireEvent.click(screen.getByLabelText("پالت رنگ ردیف 1"));
    const popover = screen.getByTestId("row-color-popover");
    fireEvent.click(within(popover).getByRole("button", { name: "پیشنهاد NOVA F497" }));

    expect(onRalColorChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        mode: "NOVA",
        ralCode: "NOVA F497",
        hex: "#F5F5F2",
      }),
    );
    const parts = ref.current?.();
    expect(parts?.[0]).toMatchObject({
      ralCode: "NOVA F497",
      colorAssignMode: "NOVA",
    });
  });

  it("renders dedicated 2D, Cross-Section, and 3D previews for non-door parts and syncs Contract #3 4-edge PVC widget", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), { target: { value: "BODY" } });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "560" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });

    // Default BODY has 1t PVC -> toggle L2 and W1 via 4-edge selector -> becomes 2t1a
    fireEvent.click(screen.getByLabelText("نوار لبه طول ۲ (چپ)"));
    fireEvent.click(screen.getByLabelText("نوار لبه عرض ۱ (بالا)"));

    const parts = ref.current?.()!;
    expect(parts[0]).toMatchObject({
      itemKind: "BODY",
      pvcCode: "2t1a",
      edges: { top: true, bottom: true, left: true, right: false },
      edgeThickness: 2,
    });

    // Contract #3: 2t1a (top+bottom = 4mm off width 560 -> 556; left = 2mm off height 720 -> 718)
    const [deducted] = applyEdgeDeduction(parts);
    expect(deducted).toMatchObject({
      finishedWidth: 560,
      finishedHeight: 720,
      width: 556,
      height: 718,
      length: 718,
    });

    const preview = screen.getByLabelText("شماتیک زنده ردیف 1");
    expect(preview.textContent).toContain("556 × 718 mm");
    expect(screen.getByLabelText("مقطع جانبی قطعه")).toBeTruthy();
    expect(screen.getByLabelText(/پیش‌نمای .* — نمای اندازه‌دار/)).toBeTruthy();
    expect(screen.getByLabelText("پیشنمایش سهبعدی قطعه")).toBeTruthy();
  });

  it("supports inline handle selection + context-aware F2 specs and round-trips BODY backGroove/shelfPins/grain/edgeThickness", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    // First verify inline handle on DOOR
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "716" } });
    fireEvent.change(screen.getByLabelText("دستگیره ردیف 1"), { target: { value: "two_hole_160" } });
    expect(ref.current?.()?.[0]?.doorControlSpecs?.handleType).toBe("two_hole_160");

    // Switch to BODY and set specialized carcass specs in F2 popover
    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), { target: { value: "BODY" } });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "560" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });

    fireEvent.click(screen.getByTestId("row-options-trigger-1"));
    fireEvent.change(screen.getByLabelText("شیار فیبر پشت ردیف"), { target: { value: "back_left" } });
    fireEvent.change(screen.getByLabelText("پین طبقه ردیف"), { target: { value: "system32_full" } });
    fireEvent.change(screen.getByLabelText("ضخامت نوار PVC ردیف"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("جهت رگه ردیف"), { target: { value: "horizontal" } });
    fireEvent.keyDown(screen.getByTestId("row-options-popover"), { key: "Enter" });

    const quickParts = ref.current?.()!;
    expect(quickParts[0]).toMatchObject({
      itemKind: "BODY",
      hasBackGroove: true,
      edgeThickness: 1,
      grain: "HORIZONTAL",
      allowRotation: false,
      doorControlSpecs: expect.objectContaining({
        backGroove: "back_left",
        shelfPins: "system32_full",
        edgeThicknessMm: "1",
        grainDirection: "horizontal",
      }),
    });

    const [deducted] = applyEdgeDeduction(quickParts);
    // BODY defaults to 1t (top=true -> deduct 1mm from width 560 -> 559)
    expect(deducted).toMatchObject({
      width: 559,
      height: 720,
      deductedThickness: 1,
    });

    const customPart = rawPartToCustomPart(quickParts[0]!, 0);
    expect(customPart).toMatchObject({
      partType: "CARCASS",
      hasBackGroove: true,
      grain: "HORIZONTAL",
    });

    const backToRaw = customPartToRawPart(customPart, 0);
    expect(backToRaw).toMatchObject({
      hasBackGroove: true,
      grain: "HORIZONTAL",
      edgeThickness: 1,
    });

    const rows = buildWizardCuttingRows([customPart]);
    expect(rows[0]).toMatchObject({
      hasBackGroove: true,
      grainDirection: "WIDTHWISE",
    });
  });

  it("clears pre-deducted flags & stale edgeThicknessBySide when hydrating, and preserves exact L2/W2 4-edge PVC selection", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    const initialParts: RawPartItem[] = [
      {
        id: "pre-deducted-1",
        name: "بدنه کسرشده قبلی",
        itemKind: "BODY",
        width: 592,
        height: 720,
        length: 720,
        finishedWidth: 596,
        finishedHeight: 720,
        edgeDeducted: true,
        count: 1,
        thickness: 16,
        materialId: "white_16",
        edges: { top: true, bottom: true, left: false, right: false },
        edgeThickness: 2,
        edgeThicknessBySide: { top: 2, bottom: 2, left: 0, right: 0 },
      },
    ];

    render(<QuickEntryGrid readPartsRef={ref} initialParts={initialParts} onDirectNesting={vi.fn()} />);

    // Hydrated pre-deducted part must re-emit finishedWidth (596) with edgeDeducted cleared so applyEdgeDeduction deducts cleanly once
    const hydratedOut = ref.current?.()!;
    expect(hydratedOut[0]?.width).toBe(596);
    expect(hydratedOut[0]?.edgeDeducted).toBeUndefined();
    expect(applyEdgeDeduction(hydratedOut)[0]).toMatchObject({
      finishedWidth: 596,
      width: 592,
      height: 720,
    });

    // Change edgeThickness to 1mm -> stale edgeThicknessBySide must be cleared so 1mm applies to all active edges
    fireEvent.click(screen.getByTestId("row-options-trigger-1"));
    fireEvent.change(screen.getByLabelText("ضخامت نوار PVC ردیف"), { target: { value: "1" } });
    fireEvent.keyDown(screen.getByTestId("row-options-popover"), { key: "Enter" });
    const afterEdgeMm = ref.current?.()!;
    expect(afterEdgeMm[0]?.edgeThicknessBySide).toBeUndefined();
    expect(applyEdgeDeduction(afterEdgeMm)[0]).toMatchObject({
      finishedWidth: 596,
      width: 594,
    });

    // Clear all PVC, then toggle ONLY L2 (طول ۲ / bottom) and ONLY W2 (عرض ۲ / right) -> must NOT jump to L1/W1
    fireEvent.change(screen.getByLabelText("نوار PVC ردیف 1"), { target: { value: "0" } });
    fireEvent.click(screen.getByLabelText("نوار لبه طول ۲ (چپ)"));
    expect(ref.current?.()?.[0]?.edges).toEqual({
      top: false,
      bottom: true,
      left: false,
      right: false,
    });
    fireEvent.click(screen.getByLabelText("نوار لبه عرض ۲ (پایین)"));
    expect(ref.current?.()?.[0]?.edges).toEqual({
      top: false,
      bottom: true,
      left: false,
      right: true,
    });
    // Clicking L2 again turns L2 off cleanly
    fireEvent.click(screen.getByLabelText("نوار لبه طول ۲ (چپ)"));
    expect(ref.current?.()?.[0]?.edges).toEqual({
      top: false,
      bottom: false,
      left: false,
      right: true,
    });
  });

  it("clears cncOversizeMm on 0, clears door designCode on BACK_PANEL, preserves DRAWER partType, and syncs wood grain & resetAllRowOptions", () => {
    const ref = React.createRef<() => RawPartItem[] | undefined>();
    render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={vi.fn()} />);

    // 1. Set oversize 5mm then reset back to 0 -> cncOversizeMm must be removed
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "716" } });
    fireEvent.change(screen.getByLabelText("کد طرح ردیف 1"), { target: { value: "DN 2030" } });
    fireEvent.click(screen.getByTestId("row-options-trigger-1"));
    fireEvent.change(screen.getByLabelText("اضافه برش CNC ردیف"), { target: { value: "5" } });
    expect(ref.current?.()?.[0]?.cncOversizeMm).toBe(5);
    fireEvent.change(screen.getByLabelText("اضافه برش CNC ردیف"), { target: { value: "0" } });
    expect(ref.current?.()?.[0]?.cncOversizeMm).toBeUndefined();
    fireEvent.keyDown(screen.getByTestId("row-options-popover"), { key: "Enter" });

    // 2. Switch DOOR (with DN 2030) to BACK_PANEL -> clears designCode, sets isCnc: false, disables designCode input
    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), { target: { value: "BACK_PANEL" } });
    const designInput = screen.getByLabelText("کد طرح ردیف 1") as HTMLInputElement;
    expect(designInput.disabled).toBe(true);
    const backPanelPart = ref.current?.()?.[0];
    expect(backPanelPart).toMatchObject({
      itemKind: "BACK_PANEL",
      isCnc: false,
    });
    expect(backPanelPart?.doorModelCode).toBeUndefined();

    // 3. DRAWER maps to partType: "DRAWER" (not "DOOR")
    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), { target: { value: "DRAWER" } });
    const drawerPart = rawPartToCustomPart(ref.current?.()?.[0]!, 0);
    expect(drawerPart.partType).toBe("DRAWER");

    // 4. New row with grained oak_18 emits grain: "VERTICAL" and allowRotation: false
    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), { target: { value: "DOOR" } });
    fireEvent.change(screen.getByLabelText("جنس و متریال ردیف 1"), { target: { value: "oak_18" } });
    expect(ref.current?.()?.[0]).toMatchObject({
      grain: "VERTICAL",
      allowRotation: false,
    });

    // 5. resetAllRowOptions resets miter, handleType, and allowRotation
    fireEvent.change(screen.getByLabelText("دستگیره ردیف 1"), { target: { value: "two_hole_160" } });
    fireEvent.change(screen.getByLabelText("فارسی‌بر ردیف فعال"), { target: { value: "45_top" } });
    fireEvent.click(screen.getByTestId("row-options-trigger-1"));
    fireEvent.click(screen.getByRole("button", { name: "پاک کردن آپشن‌ها" }));
    expect(ref.current?.()?.[0]).toMatchObject({
      miter: "none",
      hasMiter45: false,
      allowRotation: false,
    });
    expect(ref.current?.()?.[0]?.doorControlSpecs?.handleType).toBeUndefined();
  });
});
