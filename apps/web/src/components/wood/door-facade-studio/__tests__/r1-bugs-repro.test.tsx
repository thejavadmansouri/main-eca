import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CompositeColumn, StudioDraft } from "@warehouse-os/wood-engine";
import StudioPreviewPage from "@/app/admin/wood-industry/studio-preview/page";
import { InspectorColumnCurveTab } from "../InspectorColumnCurveTab";
import { InspectorFaceCanvasTab } from "../InspectorFaceCanvasTab";
import { StudioCommandGrid } from "../StudioCommandGrid";
import { createKardoWorkshopStandards, createPresetRow } from "../studio-presets";
import {
  createDefaultStudioDraft,
  resolveRowFaceCanvas,
  useStudioStore,
} from "../studio-store";

const mockApiFetch = vi.fn();

vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

function makeDraftWithPreset(
  presetId: Parameters<typeof createPresetRow>[0],
  rowId = "row-test-1",
): StudioDraft {
  return {
    draftVersion: 2,
    orderId: "ORD-R1-REPRO",
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: "raw_mdf_16",
      materialType: "ام‌دی‌اف خام ۱۶ میل",
      substructureMaterialId: "sub_mdf_16",
      substructureMaterialType: "زیرسازی خام ۱۶ میل",
      thicknessMm: 18,
      pressOversizePerSideMm: { state: "EXPLICIT_ZERO" },
      cncTrimOversizePerSideMm: { state: "EXPLICIT_ZERO" },
    },
    rows: [createPresetRow(presetId, { rowId, rowOrder: 0, thicknessMm: 18 })],
  };
}

describe("R1 Bug Reproductions & Preserved Seams (M0)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useStudioStore.getState().loadDraft(createDefaultStudioDraft());
    useStudioStore.getState().setDisplayUnit("mm");
  });

  afterEach(() => {
    cleanup();
  });

  // ── Bug R1-1: Target fixed behavior (expected FAIL before M3) ──
  it("[Bug R1-1 repro] resizing a COMPOSITE_PROJECT row in StudioCommandGrid persists the new dimension and updates compiledPlan instead of reverting/no-op", () => {
    const draft = makeDraftWithPreset("coffee_bar_project_classic", "cb-classic-1");
    useStudioStore.getState().loadDraft(draft);
    useStudioStore.getState().setActiveRow("cb-classic-1");

    const beforeHash = useStudioStore.getState().compiledPlan.rows[0]?.rowEngineeringHash;
    const beforeSubBom = useStudioStore
      .getState()
      .compiledPlan.rows[0]?.bomItems.find((b) => b.partKind === "SUB_ASSEMBLY");

    render(<StudioCommandGrid />);

    const dim1Input = document.querySelector(
      'input[data-grid-row="0"][data-grid-col="1"]',
    ) as HTMLInputElement | null;
    const dim2Input = document.querySelector(
      'input[data-grid-row="0"][data-grid-col="2"]',
    ) as HTMLInputElement | null;
    expect(dim1Input).not.toBeNull();
    expect(dim2Input).not.toBeNull();

    const initialW = Number(dim1Input!.value);
    const initialH = Number(dim2Input!.value);
    expect(initialW).toBeGreaterThan(0);
    expect(initialH).toBeGreaterThan(0);

    const targetWidthMm = initialW + 300;
    const targetHeightMm = initialH + 200;

    fireEvent.focus(dim1Input!);
    fireEvent.change(dim1Input!, { target: { value: String(targetWidthMm) } });
    fireEvent.blur(dim1Input!);

    fireEvent.focus(dim2Input!);
    fireEvent.change(dim2Input!, { target: { value: String(targetHeightMm) } });
    fireEvent.blur(dim2Input!);

    // Target fixed behavior: store & compiledPlan must update (and toggling unit must not revert input)
    act(() => {
      useStudioStore.getState().setDisplayUnit("cm");
    });
    act(() => {
      useStudioStore.getState().setDisplayUnit("mm");
    });

    const afterHash = useStudioStore.getState().compiledPlan.rows[0]?.rowEngineeringHash;
    const afterSubBom = useStudioStore
      .getState()
      .compiledPlan.rows[0]?.bomItems.find((b) => b.partKind === "SUB_ASSEMBLY");

    expect(afterHash).not.toBe(beforeHash);
    expect(afterSubBom?.finishedDims).not.toEqual(beforeSubBom?.finishedDims);
    expect(Number(dim1Input!.value)).toBe(targetWidthMm);
    expect(Number(dim2Input!.value)).toBe(targetHeightMm);
  });

  // ── Bug R1-2: Target fixed behavior (expected FAIL before M3) ──
  it("[Bug R1-2 repro] InspectorFaceCanvasTab & studio-store resolve and edit the real sub-part face inside COMPOSITE_PROJECT", () => {
    const draft = makeDraftWithPreset("coffee_bar_project_classic", "cb-classic-2");
    useStudioStore.getState().loadDraft(draft);
    useStudioStore.getState().setActiveRow("cb-classic-2");
    // back-fluted-liner in coffee_bar_project_classic is 1000 x 2400 x 18
    useStudioStore.getState().setActiveFace("back-fluted-liner");

    const row = useStudioStore.getState().draft.rows[0]!;
    // Give the sub-item an explicit FaceCanvas to ensure resolver reads it instead of returning null
    const subItemCanvas = {
      faceId: "back-fluted-liner",
      margins: { top: 45, bottom: 45, left: 45, right: 45 },
      offsetX: 0,
      offsetY: 0,
      mirror: "NONE" as const,
      symmetric: true,
      split: "VERTICAL" as const,
      dividerMm: 0,
      zones: [
        {
          id: "sub-z1",
          size: { unit: "FLEX" as const, weight: 1, lockMode: "UNLOCKED" as const },
          profile: "SHAKER" as const,
          depthMm: 4,
        },
      ],
    };
    const subItems = (row.spec as { subItems: Array<Record<string, unknown>> }).subItems;
    const targetSub = subItems.find((s) => s.subItemId === "back-fluted-liner") as {
      spec: Record<string, unknown>;
    };
    targetSub.spec.canvas = subItemCanvas;

    useStudioStore.getState().loadDraft({
      ...draft,
      rows: [row],
    });
    useStudioStore.getState().setActiveRow("cb-classic-2");
    useStudioStore.getState().setActiveFace("back-fluted-liner");

    // 1. Store resolver must return the sub-item's real FaceCanvas (not null)
    const resolved = resolveRowFaceCanvas(
      useStudioStore.getState().draft.rows[0]!,
      "back-fluted-liner",
    );
    expect(resolved).not.toBeNull();
    expect(resolved?.faceId).toBe("back-fluted-liner");

    // 2. InspectorFaceCanvasTab must display real sub-part dims 1000×2400 (not hardcoded 600×900)
    render(<InspectorFaceCanvasTab />);
    const inspectorText = document.body.textContent ?? "";
    expect(inspectorText).toContain("1000");
    expect(inspectorText).toContain("2400");
    expect(inspectorText).not.toContain("600×900");
  });

  // ── Bug R1-3: Target fixed behavior (expected FAIL before M3) ──
  it("[Bug R1-3 repro] StudioPreviewPage generates a non-fixed project ID and preserves empty project without auto-refilling STUDIO-PREVIEW-1", () => {
    useStudioStore.getState().loadDraft(createDefaultStudioDraft());
    render(<StudioPreviewPage />);

    const firstOrderId = useStudioStore.getState().draft.orderId;
    expect(firstOrderId).not.toBe("STUDIO-PREVIEW-1");

    // Explicit empty draft must remain empty instead of auto-filling 4 sample rows
    act(() => {
      useStudioStore.getState().loadDraft(createDefaultStudioDraft());
    });
    expect(useStudioStore.getState().draft.rows.length).toBe(0);
  });

  // ── Preserved R1 Seam: PASSING before M3 ──
  it("[Preserved Seam] InspectorColumnCurveTab supports COMPOSITE_STRIPS mode switch and FROM/TO/NEITHER joint editing", () => {
    const colRow = createPresetRow("col_composite_strips", {
      rowId: "col-comp-seam",
      rowOrder: 0,
      thicknessMm: 16,
    });
    const draft: StudioDraft = {
      draftVersion: 2,
      orderId: "ORD-SEAM-1",
      workshopStandards: createKardoWorkshopStandards(),
      projectDefaults: {
        materialId: "raw_mdf_16",
        materialType: "ام‌دی‌اف خام ۱۶ میل",
        thicknessMm: 16,
      },
      rows: [colRow],
    };

    useStudioStore.getState().loadDraft(draft);
    useStudioStore.getState().setActiveRow("col-comp-seam");

    render(<InspectorColumnCurveTab />);

    // 1. Switch CUSTOMER_CUTLIST -> PARAMETRIC_ASSEMBLY
    const paramBtn = screen.getByTestId("composite-mode-PARAMETRIC_ASSEMBLY");
    fireEvent.click(paramBtn);

    let spec = useStudioStore.getState().draft.rows[0]!.spec as {
      columnSpec: CompositeColumn;
    };
    expect(spec.columnSpec.mode).toBe("PARAMETRIC_ASSEMBLY");
    if (spec.columnSpec.mode === "PARAMETRIC_ASSEMBLY") {
      expect(spec.columnSpec.joints.length).toBe(1);
      expect(spec.columnSpec.joints[0]!.deductFrom).toBe("NEITHER");
      expect(spec.columnSpec.joints[0]!.kind).toBe("MITER");
    }

    // 2. Edit joint kind -> BUTT, deductFrom -> TO, from.edge -> W1
    const kindSelect = screen.getByDisplayValue("فارسی (MITER)") as HTMLSelectElement;
    fireEvent.change(kindSelect, { target: { value: "BUTT" } });

    const deductSelect = screen.getByDisplayValue("بدون کسر") as HTMLSelectElement;
    fireEvent.change(deductSelect, { target: { value: "TO" } });

    const edgeSelect = screen.getByDisplayValue("L2") as HTMLSelectElement;
    fireEvent.change(edgeSelect, { target: { value: "W1" } });

    spec = useStudioStore.getState().draft.rows[0]!.spec as {
      columnSpec: CompositeColumn;
    };
    expect(spec.columnSpec.mode).toBe("PARAMETRIC_ASSEMBLY");
    if (spec.columnSpec.mode === "PARAMETRIC_ASSEMBLY") {
      expect(spec.columnSpec.joints[0]!.kind).toBe("BUTT");
      expect(spec.columnSpec.joints[0]!.deductFrom).toBe("TO");
      expect(spec.columnSpec.joints[0]!.from.edge).toBe("W1");
    }

    // 3. Switch back to CUSTOMER_CUTLIST preserving strips
    const cutlistBtn = screen.getByTestId("composite-mode-CUSTOMER_CUTLIST");
    fireEvent.click(cutlistBtn);

    spec = useStudioStore.getState().draft.rows[0]!.spec as {
      columnSpec: CompositeColumn;
    };
    expect(spec.columnSpec.mode).toBe("CUSTOMER_CUTLIST");
    expect(spec.columnSpec.strips.length).toBe(3);
  });
});
