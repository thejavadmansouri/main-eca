import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  CALIBRATION_KEYS,
  initialWorkshopStandards,
  type StudioDraft,
} from "@warehouse-os/wood-engine";
import { StudioInspector } from "../StudioInspector";
import { useStudioStore } from "../studio-store";
import StudioPreviewPage from "@/app/admin/wood-industry/studio-preview/page";

const mockApiFetch = vi.fn();
const mockListStudioTemplates = vi.fn();
const mockCreateStudioTemplate = vi.fn();
const mockDeleteStudioTemplate = vi.fn();

vi.mock("@/lib/api", () => ({
  apiFetch: (...args: any[]) => mockApiFetch(...args),
}));

vi.mock("@/lib/studio-templates-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/studio-templates-api")>();
  return {
    ...actual,
    listStudioTemplates: (...args: any[]) => mockListStudioTemplates(...args),
    createStudioTemplate: (...args: any[]) => mockCreateStudioTemplate(...args),
    deleteStudioTemplate: (...args: any[]) => mockDeleteStudioTemplate(...args),
  };
});

function makeVerifiedStandards() {
  const std = initialWorkshopStandards();
  for (const key of CALIBRATION_KEYS) {
    std.calibration!.standards[key] = {
      status: key === "materialLimits" ? "MATERIAL_VERIFIED" : "WORKSHOP_VERIFIED",
    };
  }
  return std;
}

function makeRichTestDraft(): StudioDraft {
  return {
    draftVersion: 2,
    orderId: "ORD-INSP-1",
    workshopStandards: makeVerifiedStandards(),
    projectDefaults: {
      materialId: "oak_18",
      materialType: "بلوط ۱۸",
      thicknessMm: 18,
      pressOversizePerSideMm: { state: "VALUE", value: 10 },
      options: {
        "finish.coating": { state: "VALUE", value: "POLYURETHANE" },
        "allowance.pressOversizePerSideMm": { state: "VALUE", value: 10 },
      },
    },
    rows: [
      {
        studioRowId: "Door-1",
        rowOrder: 0,
        label: "درب شیکر اول",
        quantity: 1,
        kind: "FLAT_PANEL",
        spec: {
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
          hasHingeCup: true,
          hingeCupDepthMm: 12.5,
          canvas: {
            faceId: "face-door-1",
            margins: { top: 60, bottom: 60, left: 60, right: 60 },
            offsetX: 0,
            offsetY: 0,
            mirror: "NONE",
            symmetric: true,
            split: "VERTICAL",
            dividerMm: 0,
            zones: [
              {
                id: "z-main",
                size: { unit: "FLEX", weight: 1, lockMode: "UNLOCKED" },
                profile: "SHAKER",
                depthMm: 8,
              },
            ],
          },
        },
        options: {
          "finish.coating": { state: "VALUE", value: "POLYURETHANE" },
          "hardware.hingeSide": { state: "VALUE", value: "left" },
        },
      },
      {
        studioRowId: "Door-2",
        rowOrder: 1,
        label: "درب دوم",
        quantity: 1,
        kind: "FLAT_PANEL",
        spec: {
          widthMm: 600,
          heightMm: 720,
          thicknessMm: 18,
        },
        options: {
          "finish.coating": { state: "VALUE", value: "MEMBRANE" },
          "hardware.hingeSide": { state: "VALUE", value: "left" },
        },
      },
      {
        studioRowId: "Col-1",
        rowOrder: 2,
        label: "ستون چهاروجهی",
        quantity: 1,
        kind: "COLUMN",
        spec: {
          columnSpec: {
            kind: "REGULAR",
            heightMm: 2400,
            thicknessMm: 16,
            sideCount: 4,
            diameterMm: 300,
            diameterType: "INSCRIBED",
            generateBulkheads: true,
          },
        },
      },
      {
        studioRowId: "Curve-1",
        rowOrder: 3,
        label: "قوس محدب",
        quantity: 1,
        kind: "CURVE_ARCH",
        spec: {
          maxSheetSpanMmFallback: 2400,
          curveArchSpec: {
            kind: "SINGLE_EDGE",
            heightMm: 800,
            seams: { minStaggerMm: 300, support: "VERTICAL_STUD_CENTER" },
            arc: {
              geometryMode: "RADIUS_ANGLE",
              finishedRadiusMm: 500,
              curveStartMm: 0,
              curveEndMm: 785,
              sweepDeg: 90,
              skin: { method: "5+3" },
              curvatureDirection: "CONVEX",
            },
          },
        },
      },
    ],
  };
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

beforeEach(() => {
  localStorage.clear();
  mockApiFetch.mockReset().mockResolvedValue({
    orderId: "ORD-INSP-1",
    orderCode: "KRD-1001",
    currentRevisionNumber: 2,
    activeRevisionId: "rev-2",
    revisions: [
      {
        id: "rev-1",
        revisionNumber: 1,
        status: "COMPILED",
        reason: "ثبت اولیه مهندسی",
        createdAt: "2026-12-13T00:10:00.000Z",
      },
      {
        id: "rev-2",
        revisionNumber: 2,
        status: "COMPILED",
        reason: "تغییر اضافه پرس پروژه",
        createdAt: "2026-12-13T01:20:00.000Z",
      },
    ],
  });
  mockListStudioTemplates.mockReset().mockResolvedValue([
    {
      id: "tpl-kardo-1",
      code: "KD-DEFAULT-FACE-SHAKER-60",
      nameFa: "قاب شیکر استاندارد ۶ سانتی‌متری",
      descriptionFa: "الگوی پیش‌فرض کاردو",
      level: "KARDO_DEFAULT",
      category: "FACE_CANVAS",
      schemaVersion: 1,
      payload: {
        faceId: "face-main",
        margins: { top: 60, bottom: 60, left: 60, right: 60 },
        offsetX: 0,
        offsetY: 0,
        mirror: "NONE",
        symmetric: true,
        split: "VERTICAL",
        dividerMm: 0,
        zones: [
          {
            id: "shaker-center",
            size: { unit: "FLEX", weight: 1, lockMode: "UNLOCKED" },
            profile: "SHAKER",
            depthMm: 6,
          },
        ],
      },
      ownerUserId: null,
      isActive: true,
      createdAt: "2026-12-13T00:00:00.000Z",
      updatedAt: "2026-12-13T00:00:00.000Z",
    },
    {
      id: "tpl-ws-1",
      code: "WS-FACE-DOUBLE-80",
      nameFa: "دوقاب کارگاهی ۸ سانت",
      descriptionFa: "الگوی اشتراکی کارگاه",
      level: "WORKSHOP_SHARED",
      category: "FACE_CANVAS",
      schemaVersion: 1,
      payload: {
        faceId: "face-main",
        margins: { top: 80, bottom: 80, left: 80, right: 80 },
        offsetX: 0,
        offsetY: 0,
        mirror: "NONE",
        symmetric: true,
        split: "VERTICAL",
        dividerMm: 50,
        zones: [
          {
            id: "z-top",
            size: { unit: "PERCENT", value: 30, lockMode: "FIXED_PERCENT" },
            profile: "DOUBLE_FRAME",
            depthMm: 5,
          },
          {
            id: "z-bot",
            size: { unit: "FLEX", weight: 1, lockMode: "UNLOCKED" },
            profile: "DOUBLE_FRAME",
            depthMm: 5,
          },
        ],
      },
      ownerUserId: null,
      isActive: true,
      createdAt: "2026-12-13T00:00:00.000Z",
      updatedAt: "2026-12-13T00:00:00.000Z",
    },
  ]);
  mockCreateStudioTemplate.mockReset().mockImplementation(async (input: any) => ({
    id: "tpl-new-1",
    code: input.code,
    nameFa: input.nameFa,
    descriptionFa: input.descriptionFa ?? null,
    level: input.level,
    category: input.category,
    schemaVersion: 1,
    payload: input.payload,
    ownerUserId: "user-1",
    isActive: true,
    createdAt: "2026-12-13T01:40:00.000Z",
    updatedAt: "2026-12-13T01:40:00.000Z",
  }));
  mockDeleteStudioTemplate.mockReset().mockResolvedValue({
    deleted: true,
    id: "tpl-ws-1",
    isActive: false,
  });

  useStudioStore.getState().loadDraft(makeRichTestDraft());
  useStudioStore.getState().setDisplayUnit("mm");
  useStudioStore.getState().setActiveRow("Door-1");
  useStudioStore.getState().setSelectedRows([]);
});

afterEach(() => {
  cleanup();
});

describe("2.4 StudioInspector & 4 Engineering Tabs", () => {
  it("renders Options tab with scope switcher, visibleWhen, conflictsWith/requires, 4-state EXPLICIT_ZERO, Reset to INHERITED, and Mixed multi-select", () => {
    render(<StudioInspector orderId="ORD-INSP-1" />);

    // Scope switcher buttons exist
    expect(screen.getByTestId("scope-btn-PROJECT")).toBeTruthy();
    expect(screen.getByTestId("scope-btn-ROW")).toBeTruthy();
    expect(screen.getByTestId("scope-btn-FACE")).toBeTruthy();
    expect(screen.getByTestId("scope-btn-ZONE")).toBeTruthy();
    expect(screen.getByTestId("scope-btn-EDGE")).toBeTruthy();

    // Conditional visibleWhen: Door-1 has hingeSide='left', so hingeCount is visible
    expect(screen.getByTestId("option-card-hardware.hingeCount")).toBeTruthy();

    // Switch hingeSide to 'none' -> hingeCount disappears via visibleWhen
    fireEvent.click(screen.getByTestId("chip-hardware.hingeSide-none"));
    expect(screen.queryByTestId("option-card-hardware.hingeCount")).toBeNull();

    // ConflictsWith validation: set facade.glass='2x2' and facade.slat='vertical' -> OPTION_CONFLICT banner
    fireEvent.click(screen.getByTestId("chip-facade.glass-2x2"));
    fireEvent.click(screen.getByTestId("chip-facade.slat-vertical"));
    expect(screen.getByTestId("options-validation-banner")).toBeTruthy();

    // 4-state explicit control: set pressOversizePerSideMm to EXPLICIT_ZERO -> short-circuits project default 10mm -> 0
    fireEvent.click(screen.getByTestId("state-allowance.pressOversizePerSideMm-EXPLICIT_ZERO"));
    const row1 = useStudioStore.getState().draft.rows.find((r) => r.studioRowId === "Door-1")!;
    expect(row1.options?.["allowance.pressOversizePerSideMm"]).toEqual({
      state: "EXPLICIT_ZERO",
    });
    expect(screen.getByTestId("provenance-pill-allowance.pressOversizePerSideMm").textContent).toContain(
      "صفر صریح",
    );

    // 1-click Reset returns to INHERITED (from PROJECT_DEFAULT 10mm)
    fireEvent.click(screen.getByTestId("reset-option-allowance.pressOversizePerSideMm"));
    expect(
      useStudioStore.getState().draft.rows.find((r) => r.studioRowId === "Door-1")!.options?.[
        "allowance.pressOversizePerSideMm"
      ],
    ).toEqual({ state: "INHERITED" });

    // Multi-select Mixed awareness: Door-1 (POLYURETHANE) + Door-2 (MEMBRANE)
    act(() => {
      useStudioStore.getState().setSelectedRows(["Door-1", "Door-2"]);
    });
    expect(screen.getByTestId("mixed-badge-finish.coating").textContent).toContain("مختلط");

    // Bulk editing hardware.hingeSide -> right preserves differing finish.coating on Door-1 & Door-2
    fireEvent.click(screen.getByTestId("chip-hardware.hingeSide-right"));
    const rowsAfter = useStudioStore.getState().draft.rows;
    expect(rowsAfter[0]!.options?.["finish.coating"]).toEqual({
      state: "VALUE",
      value: "POLYURETHANE",
    });
    expect(rowsAfter[1]!.options?.["finish.coating"]).toEqual({
      state: "VALUE",
      value: "MEMBRANE",
    });
    expect(rowsAfter[0]!.options?.["hardware.hingeSide"]).toEqual({
      state: "VALUE",
      value: "right",
    });
    expect(rowsAfter[1]!.options?.["hardware.hingeSide"]).toEqual({
      state: "VALUE",
      value: "right",
    });
  });

  it("edits FaceCanvas margins, nested splits, lock modes, copies to other rows, and applies/saves 3-level templates", async () => {
    render(<StudioInspector orderId="ORD-INSP-1" />);
    fireEvent.click(screen.getByTestId("inspector-section-toggle-face_canvas"));

    // Margins & solver readout
    const topMarginInput = screen.getByLabelText("حاشیه top") as HTMLInputElement;
    fireEvent.change(topMarginInput, { target: { value: "75" } });
    expect(
      (useStudioStore.getState().draft.rows[0]!.spec as any).canvas.margins.top,
    ).toBe(75);
    expect(screen.getByTestId("face-canvas-solver-status").textContent).toContain("قاب داخلی");

    // Add nested child zone and change lockMode to FIXED_PERCENT (auto-normalizes unit to PERCENT)
    fireEvent.click(screen.getByTestId("add-nested-zone-z-main"));
    const childLockSelect = screen.getByLabelText("قفل z-main-sub-1") as HTMLSelectElement;
    fireEvent.change(childLockSelect, { target: { value: "FIXED_PERCENT" } });
    const updatedCanvas = (useStudioStore.getState().draft.rows[0]!.spec as any).canvas;
    expect(updatedCanvas.zones[0].zones[0].size).toMatchObject({
      unit: "PERCENT",
      lockMode: "FIXED_PERCENT",
    });

    // Copy canvas to other rows
    fireEvent.click(screen.getByTestId("copy-canvas-other-faces"));
    expect((useStudioStore.getState().draft.rows[1]!.spec as any).canvas).toBeTruthy();

    // Open 3-level Template Picker Dialog, load templates, save a personal preset, and apply WORKSHOP_SHARED template
    fireEvent.click(screen.getByTestId("open-face-template-dialog"));
    await waitFor(() => {
      expect(screen.getByTestId("studio-template-item-WS-FACE-DOUBLE-80")).toBeTruthy();
    });

    // Test saving current FaceCanvas as a USER_PERSONAL preset
    fireEvent.click(screen.getByText("ذخیره وضعیت فعلی"));
    fireEvent.change(screen.getByPlaceholderText(/قاب دوتکه/), {
      target: { value: "قاب شخصی تست" },
    });
    fireEvent.click(screen.getByText("ذخیره الگو"));
    await waitFor(() => {
      expect(mockCreateStudioTemplate).toHaveBeenCalledTimes(1);
    });

    const wsCard = screen.getByTestId("studio-template-item-WS-FACE-DOUBLE-80");
    const applyBtn = wsCard.querySelector("button:last-child") as HTMLButtonElement;
    fireEvent.click(applyBtn);

    const door1AfterTpl = useStudioStore.getState().draft.rows[0]!;
    expect(door1AfterTpl.appliedTemplateSnapshot?.code).toBe("WS-FACE-DOUBLE-80");
    expect((door1AfterTpl.spec as any).canvas.margins.top).toBe(80);
  });

  it("supports all 4 Column modes, per-face HIDDEN_WALL overrides, 3 Curve Input Modes with live BLOCKED errors, and live BOM table", () => {
    render(<StudioInspector orderId="ORD-INSP-1" />);
    act(() => {
      useStudioStore.getState().setActiveRow("Col-1");
    });
    expect(screen.getByTestId("inspector-section-body-column_curve")).toBeTruthy();

    // Column mode switching: REGULAR -> COMPOSITE_STRIPS (CUSTOMER_CUTLIST)
    fireEvent.click(screen.getByTestId("column-mode-COMPOSITE_STRIPS"));
    expect((useStudioStore.getState().draft.rows[2]!.spec as any).columnSpec.mode).toBe(
      "CUSTOMER_CUTLIST",
    );
    expect(screen.getByText(/DETACHED_PARTS/)).toBeTruthy();

    // Switch back to RECT_CHAMFERED & CUSTOM_POLYGON
    fireEvent.click(screen.getByTestId("column-mode-RECT_CHAMFERED"));
    expect((useStudioStore.getState().draft.rows[2]!.spec as any).columnSpec.kind).toBe(
      "RECT_CHAMFERED",
    );
    fireEvent.click(screen.getByTestId("column-mode-CUSTOM_POLYGON"));
    expect((useStudioStore.getState().draft.rows[2]!.spec as any).columnSpec.kind).toBe(
      "CUSTOM_POLYGON",
    );

    // Per-face override: mark face-0 as HIDDEN_WALL
    fireEvent.click(screen.getByTestId("col-face-override-btn-face-0"));
    const roleSelect = screen.getByLabelText("نقش وجه ستون") as HTMLSelectElement;
    fireEvent.change(roleSelect, { target: { value: "HIDDEN_WALL" } });
    expect(
      (useStudioStore.getState().draft.rows[2]!.spec as any).faceOverrides["face-0"].role,
    ).toBe("HIDDEN_WALL");

    // Live BOM table renders column staves & bulkheads
    expect(screen.getByTestId("inspector-bom-table")).toBeTruthy();

    // Switch active row to CURVE_ARCH ('Curve-1')
    act(() => {
      useStudioStore.getState().setActiveRow("Curve-1");
    });
    expect(screen.getByTestId("curve-derived-readout").textContent).toContain("500mm");

    // Switch curve input mode to CHORD_SAGITTA -> enter sagitta = 0 -> live BLOCKED error
    fireEvent.click(screen.getByTestId("curve-input-mode-CHORD_SAGITTA"));
    const sagittaInput = screen.getByTestId("curve-input-sagitta") as HTMLInputElement;
    fireEvent.change(sagittaInput, { target: { value: "0" } });
    expect(screen.getByTestId("curve-mode-blocked-error").textContent).toContain(
      "CURVE_INVALID_SPEC",
    );

    // Enter valid chord=800, sagitta=200 -> exact R = 800^2/(8*200) + 100 = 500mm
    fireEvent.change(screen.getByTestId("curve-input-chord"), { target: { value: "800" } });
    fireEvent.change(sagittaInput, { target: { value: "200" } });
    expect(screen.queryByTestId("curve-mode-blocked-error")).toBeNull();
    expect(
      Math.round((useStudioStore.getState().draft.rows[3]!.spec as any).curveArchSpec.arc.finishedRadiusMm),
    ).toBe(500);

    // Switch to RADIUS_CHORD -> enter chord > 2R (1200 > 1000) -> CURVE_CHORD_EXCEEDS_DIAMETER
    fireEvent.click(screen.getByTestId("curve-input-mode-RADIUS_CHORD"));
    fireEvent.change(screen.getByTestId("curve-input-chord"), { target: { value: "1200" } });
    expect(screen.getByTestId("curve-mode-blocked-error").textContent).toContain(
      "CURVE_CHORD_EXCEEDS_DIAMETER",
    );

    // External geometry update (e.g. Stage 2D handle drag) re-syncs draftInputs and clears stale invalid input
    act(() => {
      useStudioStore.getState().updateCurveGeometry("Curve-1", {
        geometryMode: "RADIUS_ANGLE",
        finishedRadiusMm: 750,
        sweepDeg: 120,
      });
    });
    expect((screen.getByTestId("curve-input-radius") as HTMLInputElement).value).toBe("750");
    expect((screen.getByTestId("curve-input-sweep") as HTMLInputElement).value).toBe("120");
    expect(screen.queryByTestId("curve-mode-blocked-error")).toBeNull();

    // Undo restores previous arc geometry and re-syncs draftInputs
    act(() => {
      useStudioStore.getState().undo();
    });
    expect((screen.getByTestId("curve-input-chord") as HTMLInputElement).value).toBe("800");
  });

  it("displays grouped BLOCKED/WARNING DFM issues with Before/After Quick Fix preview, WorkshopStandards status, and Revision history", async () => {
    render(<StudioInspector orderId="ORD-INSP-1" />);
    fireEvent.click(screen.getByTestId("inspector-dfm-bar-toggle"));

    // Door-1 has 18mm thickness, 12.5mm hinge cup, 8mm front groove -> BLOCKED HINGE_GROOVE_INTERFERENCE
    expect(screen.getByTestId("dfm-blocked-group")).toBeTruthy();
    expect(screen.getByTestId("dfm-issue-HINGE_GROOVE_INTERFERENCE")).toBeTruthy();

    // Preview Before/After Quick Fix without mutating store
    fireEvent.click(screen.getByTestId("preview-fix-HINGE_GROOVE_INTERFERENCE"));
    const previewBox = screen.getByTestId("quickfix-preview-HINGE_GROOVE_INTERFERENCE");
    expect(previewBox.textContent).toContain("BLOCKED");
    expect(previewBox.textContent).toContain("OK");
    expect(useStudioStore.getState().compiledPlan.rows[0]!.dfmStatus).toBe("BLOCKED");

    // Apply Quick Fix -> becomes OK and is Undoable
    fireEvent.click(screen.getByTestId("apply-fix-HINGE_GROOVE_INTERFERENCE"));
    expect(useStudioStore.getState().compiledPlan.rows[0]!.dfmStatus).toBe("OK");
    expect(useStudioStore.getState().undo()).toBe(true);
    expect(useStudioStore.getState().compiledPlan.rows[0]!.dfmStatus).toBe("BLOCKED");

    // WorkshopStandards verification status
    expect(screen.getByTestId("workshop-standards-status").textContent).toContain("11/11");

    // Order Revision History fetched from GET /wood-industry/orders/:id/revisions
    await waitFor(() => {
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/wood-industry/orders/ORD-INSP-1/revisions",
      );
      expect(screen.getByTestId("revision-item-1")).toBeTruthy();
      expect(screen.getByTestId("revision-item-2")).toBeTruthy();
    });
  });

  it("renders Wave 2b standalone /admin/wood-industry/studio-preview page composing DoorFacadeStudio + StudioStage2D + StudioInspector", () => {
    act(() => {
      useStudioStore.getState().loadDraft({
        draftVersion: 2,
        orderId: "EMPTY",
        workshopStandards: initialWorkshopStandards(),
        projectDefaults: {},
        rows: [],
      });
    });

    render(<StudioPreviewPage />);

    expect(screen.getByTestId("studio-preview-page")).toBeTruthy();
    expect(screen.getByTestId("room-studio")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", {name: "پیشرفته"}));
    expect(screen.getByTestId("door-facade-studio")).toBeTruthy();
    expect(screen.getByTestId("studio-stage-2d")).toBeTruthy();
    // Inspector is closed by default (progressive disclosure) and opens via "تکمیل خصایص"
    expect(screen.queryByTestId("studio-inspector")).toBeNull();
    fireEvent.click(screen.getByTestId("kw-manager"));
    fireEvent.click(screen.getByTestId("kw-toggle-inspector"));
    fireEvent.click(screen.getByTestId("kw-manager"));
    expect(screen.getByTestId("studio-inspector")).toBeTruthy();
    fireEvent.click(screen.getByTestId("inspector-close-btn"));
    expect(screen.queryByTestId("studio-inspector")).toBeNull();
  });
});
