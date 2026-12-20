import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildConvertedOrderHref } from "@/lib/studio-free-entry-api";
import { DoorFacadeStudio } from "../DoorFacadeStudio";
import { snapDragOffsetMm } from "../Stage2DSurfaceObjectsOverlay";
import { StudioInspector } from "../StudioInspector";
import { createKardoWorkshopStandards, createPresetRow } from "../studio-presets";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn(() => Promise.resolve([])),
}));

function loadSingleDoorDraft() {
  const doorRow = createPresetRow("door_plain", {
    rowId: "phase1-door",
    rowOrder: 0,
    thicknessMm: 18,
  });
  act(() => {
    useStudioStore.getState().loadDraft({
      ...createDefaultStudioDraft(),
      workshopStandards: createKardoWorkshopStandards(),
      rows: [doorRow],
    });
    useStudioStore.getState().setActiveRow("phase1-door");
  });
}

function rowLabel(): string | undefined {
  return useStudioStore.getState().draft.rows.find((r) => r.studioRowId === "phase1-door")?.label;
}

describe("Phase 1 — trustworthy studio controls", () => {
  beforeEach(() => {
    loadSingleDoorDraft();
  });

  afterEach(() => {
    cleanup();
  });

  describe("snap grid for 2D drag (snapDragOffsetMm)", () => {
    it("snaps to the selected step and clamps inside the panel span", () => {
      expect(snapDragOffsetMm(12.4, 5, 500)).toBe(10);
      expect(snapDragOffsetMm(12.6, 5, 500)).toBe(15);
      expect(snapDragOffsetMm(37.2, 10, 500)).toBe(40);
      expect(snapDragOffsetMm(37.26, 1, 500)).toBe(37);
      expect(snapDragOffsetMm(37.26, 0.1, 500)).toBe(37.3);
      // Clamp to [0, max]
      expect(snapDragOffsetMm(-8, 5, 500)).toBe(0);
      expect(snapDragOffsetMm(512, 5, 498)).toBe(498);
    });

    it("never produces floating-point noise or NaN", () => {
      expect(snapDragOffsetMm(0.3, 0.1, 100)).toBe(0.3);
      expect(snapDragOffsetMm(Number.NaN, 5, 100)).toBe(0);
      expect(snapDragOffsetMm(20, 0, 100)).toBe(20);
      expect(snapDragOffsetMm(20, Number.NaN, 100)).toBe(20);
      expect(snapDragOffsetMm(20, 5, Number.NaN)).toBe(0);
    });
  });

  describe("keyboard Undo / Redo", () => {
    it("Ctrl+Z undoes and Ctrl+Y / Ctrl+Shift+Z redo the last studio command", () => {
      act(() => {
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "درب اول" }));
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "درب دوم" }));
      });
      render(<DoorFacadeStudio orderId="ord-phase1" />);
      expect(rowLabel()).toBe("درب دوم");

      act(() => {
        fireEvent.keyDown(window, { key: "z", code: "KeyZ", ctrlKey: true });
      });
      expect(rowLabel()).toBe("درب اول");

      act(() => {
        fireEvent.keyDown(window, { key: "y", code: "KeyY", ctrlKey: true });
      });
      expect(rowLabel()).toBe("درب دوم");

      act(() => {
        fireEvent.keyDown(window, { key: "z", code: "KeyZ", ctrlKey: true });
      });
      expect(rowLabel()).toBe("درب اول");

      act(() => {
        fireEvent.keyDown(window, { key: "Z", code: "KeyZ", ctrlKey: true, shiftKey: true });
      });
      expect(rowLabel()).toBe("درب دوم");
    });

    it("works on the Persian keyboard layout (uses physical key code) and with Cmd on macOS", () => {
      act(() => {
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "قبل" }));
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "بعد" }));
      });
      render(<DoorFacadeStudio orderId="ord-phase1" />);

      act(() => {
        // Persian layout: physical Z key produces "ظ"
        fireEvent.keyDown(window, { key: "ظ", code: "KeyZ", ctrlKey: true });
      });
      expect(rowLabel()).toBe("قبل");

      act(() => {
        fireEvent.keyDown(window, { key: "y", code: "KeyY", metaKey: true });
      });
      expect(rowLabel()).toBe("بعد");
    });

    it("does not hijack native text undo while typing in an input", () => {
      act(() => {
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "قبل" }));
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "بعد" }));
      });
      render(
        <>
          <DoorFacadeStudio orderId="ord-phase1" />
          <input data-testid="phase1-text-input" defaultValue="متن" />
        </>,
      );
      const input = screen.getByTestId("phase1-text-input");
      input.focus();
      act(() => {
        fireEvent.keyDown(input, { key: "z", code: "KeyZ", ctrlKey: true });
      });
      expect(rowLabel()).toBe("بعد");
    });

    it("ignores plain Z / Alt+Z without Ctrl or Cmd", () => {
      act(() => {
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "قبل" }));
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "بعد" }));
      });
      render(<DoorFacadeStudio orderId="ord-phase1" />);
      act(() => {
        fireEvent.keyDown(window, { key: "z", code: "KeyZ" });
        fireEvent.keyDown(window, { key: "z", code: "KeyZ", ctrlKey: true, altKey: true });
      });
      expect(rowLabel()).toBe("بعد");
    });

    it("removes the keyboard listener on unmount", () => {
      act(() => {
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "قبل" }));
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "بعد" }));
      });
      const { unmount } = render(<DoorFacadeStudio orderId="ord-phase1" />);
      unmount();
      act(() => {
        fireEvent.keyDown(window, { key: "z", code: "KeyZ", ctrlKey: true });
      });
      expect(rowLabel()).toBe("بعد");
    });
  });

  describe("inspector live-apply indicator (replaces fake save-piece button)", () => {
    it("has no fake save button and shows an honest applied state after an edit", () => {
      window.localStorage.removeItem("kardo-studio-inspector-last-saved");
      render(<StudioInspector orderId="draft-order" />);
      expect(screen.queryByTestId("inspector-save-piece-btn")).toBeNull();
      const indicator = screen.getByTestId("inspector-live-apply-indicator");
      expect(indicator.tagName).not.toBe("BUTTON");
      expect(indicator.textContent).toContain("اعمال زنده");

      act(() => {
        useStudioStore.getState().updateRow("phase1-door", (r) => ({ ...r, label: "ویرایش زنده" }));
      });
      expect(screen.getByTestId("inspector-live-apply-indicator").textContent).toContain("اعمال شد");
      expect(window.localStorage.getItem("kardo-studio-inspector-last-saved")).toBeNull();
    });
  });

  describe("converted order link", () => {
    it("points to the existing workshop deep link instead of the missing /orders/:id route", () => {
      expect(buildConvertedOrderHref("ord-123")).toBe("/admin/wood-industry?order=ord-123");
      expect(buildConvertedOrderHref("ord/ab c")).toBe("/admin/wood-industry?order=ord%2Fab%20c");
      expect(buildConvertedOrderHref("x")).not.toContain("/admin/wood-industry/orders/");
    });
  });
});
