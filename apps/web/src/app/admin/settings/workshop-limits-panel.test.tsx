import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { initialWorkshopStandards } from "@warehouse-os/wood-engine";

const mockApiFetch = vi.fn();
vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

import { WorkshopLimitsSettingsPanel } from "./workshop-limits-panel";

describe("WorkshopLimitsSettingsPanel (/admin/settings?tab=workshop-limits)", () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("manages multiple CNC, Vacuum, and Veneer Press machines with unified UI and saves Saw/EdgeBander/Engineering limits", async () => {
    const base = initialWorkshopStandards();
    mockApiFetch.mockImplementation(async (url: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
      if (url === "/wood-industry/engineering-settings" && (!opts || !opts.method)) {
        return {
          active: { version: 1, isExperimental: true, settingsJson: base },
          versions: [{ version: 1, isActive: true, settingsJson: base }],
        };
      }
      if (url === "/wood-industry/engineering-settings" && opts?.method === "PUT") {
        return {
          active: {
            version: 2,
            isExperimental: true,
            settingsJson: opts.body?.settingsJson ?? base,
          },
          versions: [],
        };
      }
      return {};
    });

    render(<WorkshopLimitsSettingsPanel />);
    await waitFor(() => expect(screen.getByTestId("workshop-limits-panel")).toBeTruthy());

    // 1. Add 2 CNC machines (1 via preset, 1 via Add dialog with advanced industrial settings)
    fireEvent.click(screen.getByTestId("wl-cnc-preset-cnc_main"));
    expect(screen.getByTestId("wl-cnc-row-cnc_main")).toBeTruthy();

    fireEvent.click(screen.getByTestId("wl-cnc-add-btn"));
    fireEvent.change(screen.getByTestId("wl-cnc-dialog-label"), {
      target: { value: "سی‌ان‌سی دوم" },
    });
    fireEvent.change(screen.getByTestId("wl-cnc-dialog-id"), {
      target: { value: "cnc_nest_2" },
    });
    const cncW = screen.getByTestId("wl-cnc-dialog-width") as HTMLInputElement;
    fireEvent.focus(cncW);
    fireEvent.change(cncW, { target: { value: "3660" } });
    fireEvent.blur(cncW);
    fireEvent.click(screen.getByTestId("wl-cnc-dialog-advanced-toggle"));
    const cncMaxZ = screen.getByTestId("wl-cnc-dialog-max-thickness") as HTMLInputElement;
    fireEvent.focus(cncMaxZ);
    fireEvent.change(cncMaxZ, { target: { value: "65" } });
    fireEvent.blur(cncMaxZ);
    fireEvent.click(screen.getByTestId("wl-cnc-dialog-submit"));
    expect(screen.getByTestId("wl-cnc-row-cnc_nest_2")).toBeTruthy();

    // 2. Add 2 Vacuum presses with the same unified style
    fireEvent.click(screen.getByTestId("wl-vacuum-preset-vac_2513"));
    fireEvent.click(screen.getByTestId("wl-vacuum-preset-vac_3014"));
    expect(screen.getByTestId("wl-vacuum-row-vac_2513")).toBeTruthy();
    expect(screen.getByTestId("wl-vacuum-row-vac_3014")).toBeTruthy();

    // 3. Add Veneer Press machine with advanced pressType/doubleSided
    fireEvent.click(screen.getByTestId("wl-veneer-preset-veneer_2513"));
    fireEvent.click(screen.getByTestId("wl-veneer-add-btn"));
    fireEvent.change(screen.getByTestId("wl-veneer-dialog-label"), {
      target: { value: "پرس سرد روکش" },
    });
    fireEvent.change(screen.getByTestId("wl-veneer-dialog-id"), {
      target: { value: "veneer_cold" },
    });
    fireEvent.click(screen.getByTestId("wl-veneer-dialog-advanced-toggle"));
    fireEvent.change(screen.getByTestId("wl-veneer-dialog-press-type"), {
      target: { value: "COLD" },
    });
    fireEvent.click(screen.getByTestId("wl-veneer-dialog-double-sided"));
    fireEvent.click(screen.getByTestId("wl-veneer-dialog-submit"));
    expect(screen.getByTestId("wl-veneer-row-veneer_cold")).toBeTruthy();

    // 4. Switch to Stations sub-tab & configure Paint Booth, Saw & Edge Bander limits
    fireEvent.click(screen.getByTestId("wl-subtab-stations"));
    fireEvent.click(screen.getByTestId("wl-paint-preset-paint_main"));
    expect(screen.getByTestId("wl-paint-row-paint_main")).toBeTruthy();

    const sawMaxLen = screen.getByTestId("wl-saw-max-length") as HTMLInputElement;
    fireEvent.focus(sawMaxLen);
    fireEvent.change(sawMaxLen, { target: { value: "3660" } });
    fireEvent.blur(sawMaxLen);

    const edgeMinW = screen.getByTestId("wl-edge-min-width") as HTMLInputElement;
    fireEvent.focus(edgeMinW);
    fireEvent.change(edgeMinW, { target: { value: "70" } });
    fireEvent.blur(edgeMinW);

    // 5. Switch to Engineering sub-tab & update minRemainingWebMm
    fireEvent.click(screen.getByTestId("wl-subtab-engineering"));
    const minWeb = screen.getByTestId("wl-eng-min-web") as HTMLInputElement;
    fireEvent.focus(minWeb);
    fireEvent.change(minWeb, { target: { value: "5" } });
    fireEvent.blur(minWeb);

    // 6. Save and verify complete payload
    fireEvent.click(screen.getByTestId("wl-save-btn"));
    await waitFor(() => {
      const putCall = mockApiFetch.mock.calls.find(
        (c) => c[0] === "/wood-industry/engineering-settings" && c[1]?.method === "PUT",
      );
      expect(putCall).toBeDefined();
      const sent = putCall![1].body.settingsJson;
      expect(Object.keys(sent.cncBedLimits)).toEqual(["cnc_main", "cnc_nest_2"]);
      expect(sent.cncBedLimits.cnc_nest_2.maxThicknessMm).toBe(65);
      expect(Object.keys(sent.vacuumBedLimits)).toEqual(["vac_2513", "vac_3014"]);
      expect(Object.keys(sent.veneerPressLimits)).toEqual(["veneer_2513", "veneer_cold"]);
      expect(sent.veneerPressLimits.veneer_cold.pressType).toBe("COLD");
      expect(sent.veneerPressLimits.veneer_cold.doubleSidedCapable).toBe(true);
      expect(sent.paintBoothLimits.paint_main.widthMm).toBe(3000);
      expect(sent.sawLimits.maxCutLengthMm).toBe(3660);
      expect(sent.edgeBanderLimits.minWidthMm).toBe(70);
      expect(sent.minRemainingWebMm).toBe(5);
    });
  });

  it("supports stationFilter for CNC, VACUUM, VENEER_PRESS, SAW and preserves unrelated limits on save", async () => {
    const base = initialWorkshopStandards();
    const seeded = {
      ...base,
      vacuumBedLimits: { vac_keep: { widthMm: 2500, heightMm: 1300 } },
    };
    const onSavedStandards = vi.fn();

    mockApiFetch.mockImplementation(async (url: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
      if (url === "/wood-industry/engineering-settings" && (!opts || !opts.method)) {
        return { active: { version: 1, isExperimental: true, settingsJson: seeded }, versions: [] };
      }
      if (url === "/wood-industry/engineering-settings" && opts?.method === "PUT") {
        return { active: { version: 2, isExperimental: true, settingsJson: opts.body?.settingsJson ?? seeded }, versions: [] };
      }
      return {};
    });

    // 1. CNC filter shows ONLY CNC table (not Vacuum/Veneer/Saw or subtabs)
    const { rerender } = render(
      <WorkshopLimitsSettingsPanel compact stationFilter="CNC" onSavedStandards={onSavedStandards} />,
    );
    await waitFor(() => expect(screen.getByTestId("wl-cnc-section")).toBeTruthy());
    expect(screen.queryByTestId("wl-subtab-machines")).toBeNull();
    expect(screen.queryByTestId("wl-vacuum-section")).toBeNull();
    expect(screen.queryByTestId("wl-veneer-section")).toBeNull();
    expect(screen.queryByTestId("wl-saw-card")).toBeNull();

    // Add CNC machine and save -> vacuumBedLimits must be preserved & onSavedStandards called
    fireEvent.click(screen.getByTestId("wl-cnc-preset-cnc_main"));
    fireEvent.click(screen.getByTestId("wl-save-btn"));
    await waitFor(() => expect(onSavedStandards).toHaveBeenCalledTimes(1));
    const savedPayload = onSavedStandards.mock.calls[0]![0];
    expect(savedPayload.cncBedLimits.cnc_main).toBeDefined();
    expect(savedPayload.vacuumBedLimits.vac_keep).toBeDefined();
    expect(onSavedStandards.mock.calls[0]![1]).toBe(2);

    // 2. VACUUM filter
    rerender(<WorkshopLimitsSettingsPanel compact stationFilter="VACUUM" />);
    expect(screen.getByTestId("wl-vacuum-section")).toBeTruthy();
    expect(screen.queryByTestId("wl-cnc-section")).toBeNull();

    // 3. VENEER_PRESS filter
    rerender(<WorkshopLimitsSettingsPanel compact stationFilter="VENEER_PRESS" />);
    expect(screen.getByTestId("wl-veneer-section")).toBeTruthy();
    expect(screen.queryByTestId("wl-cnc-section")).toBeNull();

    // 4. SAW filter shows Saw card + Sheets
    rerender(<WorkshopLimitsSettingsPanel compact stationFilter="SAW" />);
    expect(screen.getByTestId("wl-saw-card")).toBeTruthy();
    expect(screen.getByTestId("wl-sheet-section")).toBeTruthy();
    expect(screen.queryByTestId("wl-cnc-section")).toBeNull();
  });
});
