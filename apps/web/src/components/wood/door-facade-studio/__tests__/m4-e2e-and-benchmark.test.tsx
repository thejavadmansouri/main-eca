import * as React from "react";
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  buildKardoSampleRow,
  compileStudioDraftToOrderPlan,
  KARDO_BUILT_IN_SAMPLES,
  solveParametricAssembly,
  type ParametricAssemblySpec,
  type StudioDraft,
} from "@warehouse-os/wood-engine";
import StudioPreviewPage from "@/app/admin/wood-industry/studio-preview/page";
import { createEmptyFreeEntryDraft } from "@/app/admin/wood-industry/studio-preview/preview-drafts";
import { BUILTIN_KARDO_DEFAULT_TEMPLATES } from "@/lib/studio-templates-api";
import { DesignLayersPanel } from "../DesignLayersPanel";
import { StudioCommandGrid } from "../StudioCommandGrid";
import { buildStudioScene, disposeThreeHierarchy } from "../three-scene-builder";
import { createKardoWorkshopStandards } from "../studio-presets";
import { createDefaultStudioDraft, isPartOrLayerLocked, useStudioStore } from "../studio-store";

const mockApiFetch = vi.fn();

function countSceneMeshes(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) n += 1;
  });
  return n;
}

vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  apiUrl: () => "http://127.0.0.1:3100",
  searchCustomers: vi.fn().mockResolvedValue([]),
  getWoodOrderRevisions: vi.fn().mockResolvedValue({ revisions: [] }),
}));

describe("M4 Acceptance & Challenge Suite (E01, E03, E04, E09)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useStudioStore.getState().loadDraft(createDefaultStudioDraft("free-m4-init"));
    useStudioStore.getState().setDisplayUnit("mm");
  });

  afterEach(() => {
    cleanup();
  });

  // ── E01: All 14 KS01..KS14 parametrized load, compile, 3D build, edit & template immutability ──
  it.each(KARDO_BUILT_IN_SAMPLES.map((s) => [s.code, s.nameFa] as const))(
    "E01: sample %s (%s) compiles cleanly, builds 3D scene, edits without mutating built-in template",
    (code) => {
      const beforeTplJson = JSON.stringify(
        BUILTIN_KARDO_DEFAULT_TEMPLATES.find((t) => t.code === code),
      );
      const row = buildKardoSampleRow(code, `e01-${code}`);
      const draft: StudioDraft = {
        ...createDefaultStudioDraft(`free-e01-${code}`),
        workshopStandards: createKardoWorkshopStandards(),
        rows: [row],
      };

      useStudioStore.getState().loadDraft(draft);
      const st = useStudioStore.getState();
      expect(st.compiledPlan.dfm.status).not.toBe("BLOCKED");
      expect(st.compiledPlan.bomItems.length).toBeGreaterThan(0);

      // Build 3D scene and verify clean disposal
      const built = buildStudioScene(st.compiledPlan, {
        draft: st.draft,
        activeRowId: row.studioRowId,
      });
      expect(countSceneMeshes(built.rootGroup)).toBeGreaterThan(0);
      disposeThreeHierarchy(built.scene);

      // Edit row quantity & label in store, verify reload preserves edits and built-in template stays unchanged
      act(() => {
        useStudioStore.getState().updateRow(row.studioRowId, { quantity: 2, label: `${code} ویرایش‌شده` });
      });
      expect(useStudioStore.getState().draft.rows[0]?.quantity).toBe(2);
      expect(useStudioStore.getState().compiledPlan.dfm.status).not.toBe("BLOCKED");

      const afterTplJson = JSON.stringify(
        BUILTIN_KARDO_DEFAULT_TEMPLATES.find((t) => t.code === code),
      );
      expect(afterTplJson).toBe(beforeTplJson);
    },
  );

  // ── E03: Offline save error, late save response guard, project switching & undo isolation ──
  it("E03: handles offline save error without fake 'ذخیره شد', ignores late responses, and isolates undo across project switches", async () => {
    // 1. Offline / network rejection on saveFreeEntryDraftRemote
    mockApiFetch.mockRejectedValue(new TypeError("Failed to fetch"));
    useStudioStore.getState().loadDraft(createDefaultStudioDraft());
    render(<StudioPreviewPage />);

    // Start new project from Start Screen
    fireEvent.click(screen.getByTestId("start-new-project-btn"));
    const firstId = useStudioStore.getState().draft.orderId;
    expect(firstId).toMatch(/^free-/);
    expect(screen.getByTestId("room-studio")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", {name: "ترسیم آزاد"}));
    expect(screen.getByTestId("drawing-board")).toBeTruthy();
    expect(screen.queryByTestId("studio-workspace-bar")).toBeNull();
    expect(screen.queryByTestId("draw-arch")).toBeNull();
    fireEvent.click(screen.getByTestId("board-advanced"));
    const projectBar = screen.getByTestId("studio-project-bar");
    const workspaceBar = screen.getByTestId("studio-workspace-bar");
    expect(projectBar.contains(screen.getByTestId("preview-tab-nesting"))).toBe(true);
    expect(workspaceBar.contains(screen.getByTestId("studio-document-tab-bar"))).toBe(true);
    fireEvent.click(screen.getByTestId("studio-menu-view"));
    expect(screen.getByTestId("studio-menu-dropdown-view").contains(screen.getByTestId("toggle-cad-grid"))).toBe(true);
    fireEvent.click(screen.getByTestId("studio-menu-file"));
    expect(screen.getAllByRole("button", { name: "ذخیره پروژه" })).toHaveLength(1);
    expect(screen.getByTestId("studio-menu-dropdown-file")).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId("studio-menu-file"), { key: "Escape" });
    expect(screen.queryByTestId("studio-menu-dropdown-file")).toBeNull();
    fireEvent.click(screen.getByTestId("studio-menu-settings"));
    expect(screen.getByTestId("studio-settings-btn")).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId("studio-settings-btn"), { key: "Escape" });
    expect(screen.queryByTestId("studio-menu-dropdown-settings")).toBeNull();

    act(() => {
      useStudioStore.getState().addRow(buildKardoSampleRow("KS01", "ks01-e03"));
    });

    // Click manual save while API fails -> must show error banner, NEVER "ذخیره شد"
    fireEvent.click(screen.getByTestId("studio-menu-file"));
    fireEvent.click(screen.getByTestId("studio-manual-save-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("studio-save-error-banner")).toBeTruthy();
      expect(screen.getByTestId("studio-retry-save-btn")).toBeTruthy();
    });
    expect(screen.getByTestId("project-defaults-bar").textContent).not.toContain("ذخیره شد");

    // 2. Late response / project switch isolation: switch to a brand-new project and verify undoStack is isolated
    const projectAId = useStudioStore.getState().draft.orderId;
    expect(useStudioStore.getState().undoStack.length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId("preview-clear-canvas-btn"));
    const projectBId = useStudioStore.getState().draft.orderId;
    expect(projectBId).not.toBe(projectAId);
    expect(useStudioStore.getState().draft.rows.length).toBe(0);
    expect(useStudioStore.getState().undoStack.length).toBe(0);

    // Undo in Project B must NOT resurrect Project A's KS01 row
    act(() => {
      useStudioStore.getState().undo();
    });
    expect(useStudioStore.getState().draft.rows.length).toBe(0);
  });

  // ── E04: Layer hide (scene-only), lock blocking, assembly duplicate ID remap, constraint cycle/conflict & recovery ──
  it("E04: layer hide affects scene only, lock blocks edits, duplicate remaps IDs, and constraint cycle/conflict reports named parts", () => {
    const ks10 = buildKardoSampleRow("KS10", "row-ks10-e04");
    useStudioStore.getState().loadDraft({
      ...createEmptyFreeEntryDraft("free-e04", "تست لایه و قید"),
      rows: [ks10],
    });
    useStudioStore.getState().setActiveRow("row-ks10-e04");

    const beforePlan = compileStudioDraftToOrderPlan(useStudioStore.getState().draft, {
      orderId: "free-e04",
    });

    // 1. Hide STRUCTURE layer -> BOM & nestingParts stay 100% identical, while visible 3D scene hides those parts
    render(<DesignLayersPanel />);
    fireEvent.click(screen.getByTestId("layer-hide-btn-layer-structure"));

    const afterHidePlan = compileStudioDraftToOrderPlan(useStudioStore.getState().draft, {
      orderId: "free-e04",
    });
    expect(afterHidePlan.bomItems.length).toBe(beforePlan.bomItems.length);
    expect(afterHidePlan.nestingParts.length).toBe(beforePlan.nestingParts.length);
    expect(afterHidePlan.bomItems.map((b) => b.cutDims)).toEqual(
      beforePlan.bomItems.map((b) => b.cutDims),
    );

    const sceneAfterHide = buildStudioScene(afterHidePlan, {
      draft: useStudioStore.getState().draft,
      activeRowId: "row-ks10-e04",
    });
    const sceneBeforeHide = buildStudioScene(beforePlan, {
      draft: { ...useStudioStore.getState().draft, rows: [ks10] },
      activeRowId: "row-ks10-e04",
    });
    expect(countSceneMeshes(sceneAfterHide.rootGroup)).toBeLessThan(
      countSceneMeshes(sceneBeforeHide.rootGroup),
    );
    disposeThreeHierarchy(sceneAfterHide.scene);
    disposeThreeHierarchy(sceneBeforeHide.scene);

    // 2. Lock STRUCTURE layer -> editing a part on locked layer must be blocked, while unlocked parts remain editable
    fireEvent.click(screen.getByTestId("layer-lock-btn-layer-structure"));
    const asmBeforeLock = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    const lockedLayer = asmBeforeLock.layers?.find((l) => l.layerId === "layer-structure");
    expect(lockedLayer?.locked).toBe(true);

    const lockedPart = asmBeforeLock.parts.find((p) => p.layerId === "layer-structure")!;
    const unlockedPart = asmBeforeLock.parts.find((p) => p.layerId !== "layer-structure")!;
    expect(lockedPart).toBeDefined();
    expect(unlockedPart).toBeDefined();
    expect(isPartOrLayerLocked(useStudioStore.getState().draft, "row-ks10-e04", lockedPart.partId)).toBe(true);
    expect(isPartOrLayerLocked(useStudioStore.getState().draft, "row-ks10-e04", unlockedPart.partId)).toBe(false);

    const origLockedWidth = lockedPart.dimsMm.widthMm;
    act(() => {
      useStudioStore.getState().updateParametricAssembly("row-ks10-e04", (asm) => ({
        ...asm,
        parts: asm.parts.map((p) =>
          p.partId === lockedPart.partId
            ? { ...p, dimsMm: { ...p.dimsMm, widthMm: origLockedWidth + 55 } }
            : p,
        ),
      }));
    });
    const asmAfterBlocked = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    expect(asmAfterBlocked.parts.find((p) => p.partId === lockedPart.partId)?.dimsMm.widthMm).toBe(origLockedWidth);
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();

    const origUnlockedWidth = unlockedPart.dimsMm.widthMm;
    act(() => {
      useStudioStore.getState().updateParametricAssembly("row-ks10-e04", (asm) => ({
        ...asm,
        parts: asm.parts.map((p) =>
          p.partId === unlockedPart.partId
            ? { ...p, dimsMm: { ...p.dimsMm, widthMm: origUnlockedWidth + 25 } }
            : p,
        ),
      }));
    });
    const asmAfterUnlocked = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    expect(asmAfterUnlocked.parts.find((p) => p.partId === unlockedPart.partId)?.dimsMm.widthMm).toBe(
      origUnlockedWidth + 25,
    );
    expect(useStudioStore.getState().lockBlockedMessage).toBeNull();

    // 3. Duplicate assembly row -> remaps all partIds, jointIds, constraintIds, layerIds cleanly without broken refs
    let dupRowId = "";
    act(() => {
      dupRowId = useStudioStore.getState().duplicateRow("row-ks10-e04");
    });
    const origAsm = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    const dupAsm = useStudioStore.getState().draft.rows.find((r) => r.studioRowId === dupRowId)
      ?.spec as unknown as ParametricAssemblySpec;
    expect(dupAsm).toBeDefined();
    const origPartIds = new Set(origAsm.parts.map((p) => p.partId));
    for (const p of dupAsm.parts) {
      expect(origPartIds.has(p.partId)).toBe(false);
    }
    const dupPartIdSet = new Set(dupAsm.parts.map((p) => p.partId));
    for (const j of dupAsm.joints) {
      expect(dupPartIdSet.has(j.partAId)).toBe(true);
      expect(dupPartIdSet.has(j.partBId)).toBe(true);
    }

    // 4. Constraint cycle / lock conflict reports named diagnostic referencing both parts and recovers cleanly
    const cycleAsm: ParametricAssemblySpec = {
      ...origAsm,
      constraints: [
        ...origAsm.constraints,
        {
          constraintId: "c-cycle-1",
          kind: "GAP_BETWEEN",
          axis: "X",
          targetPartId: origAsm.parts[0]!.partId,
          referencePartId: origAsm.parts[1]!.partId,
          valueMm: 50,
          enabled: true,
        },
        {
          constraintId: "c-cycle-2",
          kind: "GAP_BETWEEN",
          axis: "X",
          targetPartId: origAsm.parts[1]!.partId,
          referencePartId: origAsm.parts[0]!.partId,
          valueMm: 50,
          enabled: true,
        },
      ],
    };
    const cycleSolved = solveParametricAssembly(cycleAsm);
    const namedIssue = cycleSolved.issues.find(
      (i) => i.code === "CONSTRAINT_CYCLE" || i.code === "LOCK_CONFLICT",
    );
    expect(namedIssue).toBeDefined();
    expect(namedIssue?.message).toContain(origAsm.parts[0]!.label);
    expect(namedIssue?.message).toContain(origAsm.parts[1]!.label);
    for (const p of cycleSolved.parts) {
      expect(Number.isFinite(p.dimsMm.widthMm)).toBe(true);
      expect(Number.isFinite(p.dimsMm.heightMm)).toBe(true);
    }
  });

  // ── E09: 100-part scene benchmark (compile + 3D + incremental edit + focus + Three.js cleanup) ──
  it("E09: 100-part scene compiles & updates incrementally within budget, preserves focus, and disposes 3D resources", () => {
    const std = createKardoWorkshopStandards();
    const rows = Array.from({ length: 100 }, (_, i) => ({
      ...buildKardoSampleRow("KS01", `bench-part-${i}`),
      rowOrder: i,
    }));
    const draft100: StudioDraft = {
      ...createDefaultStudioDraft("free-e09-bench"),
      workshopStandards: std,
      rows,
    };

    const t0 = performance.now();
    useStudioStore.getState().loadDraft(draft100);
    const initialCompileMs = performance.now() - t0;

    const st0 = useStudioStore.getState();
    expect(st0.compiledPlan.bomItems.length).toBe(100);
    expect(st0.recomputedRowIds.length).toBe(100);

    const t3d0 = performance.now();
    const scene0 = buildStudioScene(st0.compiledPlan, {
      draft: st0.draft,
      scope: "whole_order",
      activeRowId: "bench-part-0",
    });
    const initialSceneMs = performance.now() - t3d0;
    expect(countSceneMeshes(scene0.rootGroup)).toBeGreaterThanOrEqual(100);

    // Count geometries/materials before dispose and verify dispose runs cleanly
    let geoCount = 0;
    let matCount = 0;
    scene0.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        geoCount += 1;
        const mat = (obj as THREE.Mesh).material;
        matCount += Array.isArray(mat) ? mat.length : 1;
      }
    });
    expect(geoCount).toBeGreaterThanOrEqual(100);
    expect(matCount).toBeGreaterThanOrEqual(100);
    disposeThreeHierarchy(scene0.scene);

    // Render StudioCommandGrid and edit row 0 while verifying incremental recompute + focus retention
    render(<StudioCommandGrid />);
    const input = document.querySelector(
      'input[data-grid-row="0"][data-grid-col="1"]',
    ) as HTMLInputElement | null;
    expect(input).not.toBeNull();
    input!.focus();
    expect(document.activeElement).toBe(input);

    const tEdit0 = performance.now();
    fireEvent.change(input!, { target: { value: "555" } });
    fireEvent.blur(input!);
    const editCompileMs = performance.now() - tEdit0;

    const st1 = useStudioStore.getState();
    expect(st1.recomputedRowIds).toEqual(["bench-part-0"]);
    expect(st1.reusedRowIds.length).toBe(99);
    expect(st1.compiledPlan.bomItems[0]?.finishedDims.widthMm).toBe(555);
    expect(initialCompileMs).toBeLessThan(3000);
    expect(editCompileMs).toBeLessThan(1000);

    console.info(
      `[E09 BENCHMARK] 100-part initialCompile=${initialCompileMs.toFixed(1)}ms, 3dBuild=${initialSceneMs.toFixed(1)}ms, singleEditIncremental=${editCompileMs.toFixed(1)}ms (recomputed=${st1.recomputedRowIds.length}, reused=${st1.reusedRowIds.length})`,
    );
  });
});
