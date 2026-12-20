import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  buildKardoSampleRow,
  studioDraftSchema,
  type ParametricAssemblySpec,
} from "@warehouse-os/wood-engine";
import { InspectorFaceCanvasTab } from "../InspectorFaceCanvasTab";
import { InspectorJointsTab } from "../InspectorJointsTab";
import { InspectorOptionsTab } from "../InspectorOptionsTab";
import { InspectorParametricPartCard } from "../InspectorParametricPartCard";
import { Stage2DBlueprintSvg } from "../Stage2DBlueprintSvg";
import { createKardoWorkshopStandards, createPresetRow } from "../studio-presets";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn((url: string) => {
    if (url.includes("/revisions")) return Promise.resolve([]);
    if (url.includes("/materials")) return Promise.resolve([]);
    return Promise.resolve({ templates: [] });
  }),
}));

const DOOR_ID = "p6-door";
const KS10_ID = "p6-ks10";

function loadPhase6Draft() {
  const door = createPresetRow("door_plain", {
    rowId: DOOR_ID,
    rowOrder: 0,
    thicknessMm: 18,
  });
  const ks10 = buildKardoSampleRow("KS10", KS10_ID);
  act(() => {
    useStudioStore.getState().loadDraft({
      ...createDefaultStudioDraft("phase6-order"),
      workshopStandards: createKardoWorkshopStandards(),
      rows: [door, { ...ks10, rowOrder: 1 }],
    });
    useStudioStore.getState().setActiveRow(KS10_ID);
  });
}

const st = () => useStudioStore.getState();
const ks10Spec = () =>
  st().draft.rows.find((r) => r.studioRowId === KS10_ID)!.spec as unknown as ParametricAssemblySpec;

function roundTripReload(rowId: string, faceId?: string | null) {
  const serialized = JSON.parse(JSON.stringify(st().draft));
  const parsed = studioDraftSchema.parse(serialized);
  act(() => {
    st().loadDraft(parsed as typeof serialized);
    st().setActiveRow(rowId);
    if (faceId) st().setActiveFace(faceId);
  });
}

describe("Phase 6 — 4-face selector, joint delete, and shared edge selection", () => {
  beforeEach(() => loadPhase6Draft());
  afterEach(() => cleanup());

  describe("1. Parametric 4-face selector (FRONT / BACK / BOTTOM / INNER)", () => {
    it("switches faces independently across InspectorFaceCanvasTab, PartCard, store, blueprint, and BOM", () => {
      const part = ks10Spec().parts[0]!;
      act(() => st().setActiveFace(`part:${part.partId}:FRONT`));

      render(
        <>
          <InspectorParametricPartCard />
          <InspectorFaceCanvasTab />
        </>,
      );

      // Select BOTTOM in PartCard -> activeFaceId switches cleanly without bleeding FRONT
      fireEvent.click(screen.getByTestId("part-editor-face-btn-BOTTOM"));
      expect(st().activeFaceId).toBe(`part:${part.partId}:BOTTOM`);
      expect(screen.getByTestId("parametric-face-btn-BOTTOM").getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByTestId("part-editor-face-btn-BOTTOM").getAttribute("aria-pressed")).toBe("true");

      // Add a face canvas / groove on FRONT vs circular hole on BACK -> strictly isolated
      fireEvent.click(screen.getByTestId("parametric-face-btn-FRONT"));
      fireEvent.click(screen.getByTestId("create-face-canvas-btn"));
      expect(ks10Spec().parts[0]!.faces.FRONT?.canvas).toBeDefined();
      expect(ks10Spec().parts[0]!.faces.BACK?.canvas).toBeUndefined();

      fireEvent.click(screen.getByTestId("parametric-face-btn-BACK"));
      // FRONT canvas must NOT bleed into BACK or INNER
      expect(screen.queryByTestId("create-face-canvas-btn")).toBeTruthy();

      fireEvent.click(screen.getByTestId("add-feature-circular-hole"));
      const updatedPart = ks10Spec().parts[0]!;
      expect(updatedPart.faces.BACK?.features?.length).toBe(1);
      expect(updatedPart.faces.BACK?.features?.[0]?.face).toBe("BACK");
      expect(updatedPart.faces.FRONT?.features ?? []).toEqual([]);
      expect(updatedPart.faces.INNER).toBeUndefined();

      // Write an operation to BOTTOM face and verify round-trip + compiled BOM cncOps
      fireEvent.click(screen.getByTestId("parametric-face-btn-BOTTOM"));
      fireEvent.click(screen.getByTestId("create-face-canvas-btn"));
      expect(ks10Spec().parts[0]!.faces.BOTTOM?.canvas).toBeDefined();
      expect(ks10Spec().parts[0]!.faces.BOTTOM?.canvas?.faceId).toBe("BOTTOM");

      roundTripReload(KS10_ID, `part:${part.partId}:INNER`);
      expect(ks10Spec().parts[0]!.faces.FRONT?.canvas).toBeDefined();
      expect(ks10Spec().parts[0]!.faces.BACK?.features?.length).toBe(1);
      expect(ks10Spec().parts[0]!.faces.BOTTOM?.canvas).toBeDefined();

      const compiledKs10 = st().compiledPlan.rows.find((r) => r.studioRowId === KS10_ID)!;
      const bomItem = compiledKs10.bomItems.find((b) => b.partKey === part.partKey)!;
      expect(bomItem.cncOps.length).toBeGreaterThan(0);

      // Blueprint displays active face badge matching INNER
      render(
        <Stage2DBlueprintSvg
          row={st().draft.rows.find((r) => r.studioRowId === KS10_ID)!}
          compiledRow={compiledKs10}
          activeFaceId={st().activeFaceId}
          activeZoneId={null}
          onSelectZone={() => {}}
          displayUnit="mm"
        />,
      );
      expect(screen.getByTestId("blueprint-parametric-face-badge").textContent).toContain("INNER");
    });
  });

  describe("2. Joint delete & lock enforcement", () => {
    it("deletes a joint cleanly, saves on round-trip, and is undoable in one step", () => {
      render(<InspectorJointsTab />);
      const initialJoints = ks10Spec().joints;
      expect(initialJoints.length).toBeGreaterThan(0);
      const firstJoint = initialJoints[0]!;
      const topBefore = ks10Spec().parts.find((p) => p.partId === firstJoint.partBId || p.partId === firstJoint.partAId);
      expect(topBefore).toBeDefined();

      fireEvent.click(screen.getByTestId(`joint-delete-btn-${firstJoint.jointId}`));
      expect(ks10Spec().joints.some((j) => j.jointId === firstJoint.jointId)).toBe(false);
      expect(ks10Spec().joints.length).toBe(initialJoints.length - 1);

      // Save / reload preserves deletion
      roundTripReload(KS10_ID);
      expect(ks10Spec().joints.some((j) => j.jointId === firstJoint.jointId)).toBe(false);

      // Undo via new action before reload isn't kept across loadDraft, so delete a second joint & undo
      const secondJoint = ks10Spec().joints[0];
      if (secondJoint) {
        fireEvent.click(screen.getByTestId(`joint-delete-btn-${secondJoint.jointId}`));
        expect(ks10Spec().joints.some((j) => j.jointId === secondJoint.jointId)).toBe(false);
        act(() => {
          st().undo();
        });
        expect(ks10Spec().joints.some((j) => j.jointId === secondJoint.jointId)).toBe(true);
      }
    });

    it("blocks joint deletion and creation when either connected part is locked, and rejects self-joints", () => {
      const targetJoint = ks10Spec().joints[0]!;
      act(() => st().togglePartLock(KS10_ID, targetJoint.partAId, true));
      render(<InspectorJointsTab />);

      const delBtn = screen.getByTestId(`joint-delete-btn-${targetJoint.jointId}`) as HTMLButtonElement;
      expect(delBtn.disabled).toBe(true);

      // Even calling store directly must be blocked and show lock message
      let removed = true;
      act(() => {
        removed = st().removeParametricPartJoint(KS10_ID, targetJoint.jointId);
      });
      expect(removed).toBe(false);
      expect(st().lockBlockedMessage).toBeTruthy();

      let added = true;
      act(() => {
        added = st().addParametricPartJoint(KS10_ID, {
          jointId: "j-blocked",
          partAId: targetJoint.partAId,
          edgeOrFaceA: "END",
          partBId: targetJoint.partBId,
          edgeOrFaceB: "FACE",
          kind: "INSET",
          deductFrom: "PART_A",
          clearanceMm: 0,
        });
      });
      expect(added).toBe(false);

      // Self-joint must always be rejected even on unlocked parts
      act(() => st().togglePartLock(KS10_ID, targetJoint.partAId, false));
      act(() => {
        added = st().addParametricPartJoint(KS10_ID, {
          jointId: "j-self",
          partAId: targetJoint.partAId,
          edgeOrFaceA: "END",
          partBId: targetJoint.partAId,
          edgeOrFaceB: "FACE",
          kind: "INSET",
          deductFrom: "PART_A",
          clearanceMm: 0,
        });
      });
      expect(added).toBe(false);
    });
  });

  describe("3. Shared edge selection (L1 / L2 / W1 / W2)", () => {
    it("clicking a 2D edge syncs activeEdgeCode -> InspectorOptionsTab EDGE scope -> BOM edgeBandsMm & resets on row switch", () => {
      act(() => st().setActiveRow(DOOR_ID));
      const doorRow = st().draft.rows.find((r) => r.studioRowId === DOOR_ID)!;
      const compiledDoor = st().compiledPlan.rows.find((r) => r.studioRowId === DOOR_ID)!;

      render(
        <>
          <Stage2DBlueprintSvg
            row={doorRow}
            compiledRow={compiledDoor}
            activeFaceId={null}
            activeZoneId={null}
            onSelectZone={() => {}}
            displayUnit="mm"
          />
          <InspectorOptionsTab />
        </>,
      );

      // Default mount scope stays ROW when activeEdgeCode is null
      expect(st().activeEdgeCode).toBeNull();
      expect(screen.queryByTestId("options-edge-target-badge")).toBeNull();

      // Click W1 directly on the 2D SVG blueprint edge line -> switches Options to EDGE / W1
      fireEvent.click(screen.getByTestId("blueprint-edge-W1"));
      expect(st().activeEdgeCode).toBe("W1");
      expect(screen.getByTestId("blueprint-edge-btn-W1").getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByTestId("options-edge-target-badge").textContent).toContain("W1");
      expect(screen.getByTestId("options-edge-btn-W1").getAttribute("aria-pressed")).toBe("true");

      // Click L2 from the blueprint edge bar and assign 2mm edge thickness -> compiles to BOM edgeBandsMm.L2
      fireEvent.click(screen.getByTestId("blueprint-edge-btn-L2"));
      expect(st().activeEdgeCode).toBe("L2");
      expect(screen.getByTestId("options-edge-btn-L2").getAttribute("aria-pressed")).toBe("true");

      fireEvent.click(screen.getByTestId("chip-edge.thicknessMm-2"));
      const doorBomAfter = st().compiledPlan.rows.find((r) => r.studioRowId === DOOR_ID)!.bomItems[0]!;
      expect(doorBomAfter.edgeBandsMm.L2).toBe(2);

      // Survives save/reload round-trip
      roundTripReload(DOOR_ID);
      expect(st().compiledPlan.rows.find((r) => r.studioRowId === DOOR_ID)!.bomItems[0]!.edgeBandsMm.L2).toBe(2);

      // Select L1 then switch active row -> activeEdgeCode clears to null
      act(() => st().setActiveEdge("L1"));
      expect(st().activeEdgeCode).toBe("L1");
      act(() => st().setActiveRow(KS10_ID));
      expect(st().activeEdgeCode).toBeNull();
    });
  });
});
