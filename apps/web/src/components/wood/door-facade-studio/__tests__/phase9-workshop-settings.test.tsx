import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  CALIBRATION_KEYS,
  initialWorkshopStandards,
  type WorkshopStandards,
} from "@warehouse-os/wood-engine";
import { useAuthStore } from "@/lib/auth-store";
import { WorkshopSettingsDrawer } from "../WorkshopSettingsDrawer";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";

const mockApiFetch = vi.fn();
vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

function buildCalibratedStandards(
  patch: Partial<WorkshopStandards> = {},
  status: "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED" = "MATERIAL_VERIFIED",
): WorkshopStandards {
  const base = initialWorkshopStandards();
  const calMeta = {
    status,
    verifiedBy: "u-mgr",
    verifiedAt: "2026-12-16T12:00:00.000Z",
    note: "اندازه‌گیری کولیس (کولیس: 18.1mm)",
  };
  const calMap: NonNullable<WorkshopStandards["calibration"]>["standards"] = {};
  for (const k of CALIBRATION_KEYS) {
    calMap[k] = calMeta;
  }
  return {
    ...base,
    ...patch,
    isExperimental: false,
    calibration: { standards: calMap },
  };
}

describe("Phase 9 — Workshop Settings (CNC beds, multi-sheets, real calibration, version history)", () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
    act(() => {
      useAuthStore.setState({
        user: { id: "u-mgr", username: "mgr", fullName: "مدیر کارگاه", role: "MANAGER" } as never,
      });
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft("phase9-order"),
        workshopStandards: initialWorkshopStandards(),
      });
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("keeps CNC bed card visible when empty, supports quick/custom CNC beds, and manages multiple standard sheets synced with project selector", async () => {
    mockApiFetch.mockResolvedValue({
      active: { version: 0, isExperimental: true, settingsJson: initialWorkshopStandards() },
      versions: [],
    });

    render(<WorkshopSettingsDrawer open onOpenChange={() => {}} initialTab="workshop" />);
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalled());

    // CNC bed card must stay visible even when cncBedLimits === {}
    expect(screen.getByTestId("workshop-cnc-beds-card")).toBeTruthy();
    expect(screen.getByTestId("workshop-cnc-beds-empty")).toBeTruthy();

    // Quick add standard CNC bed 3000x2100
    fireEvent.click(screen.getByTestId("workshop-cnc-bed-quick-add"));
    expect(screen.queryByTestId("workshop-cnc-beds-empty")).toBeNull();
    expect(useStudioStore.getState().draft.workshopStandards?.cncBedLimits.cnc_main).toEqual({
      widthMm: 3000,
      heightMm: 2100,
    });

    // Add second custom CNC bed & edit width
    fireEvent.change(screen.getByTestId("workshop-cnc-bed-add-id"), {
      target: { value: "cnc_router_2" },
    });
    const bedWInput = screen.getByTestId("workshop-cnc-bed-add-width") as HTMLInputElement;
    fireEvent.change(bedWInput, { target: { value: "2500" } });
    fireEvent.blur(bedWInput);
    fireEvent.click(screen.getByTestId("workshop-cnc-bed-add-btn"));
    expect(useStudioStore.getState().draft.workshopStandards?.cncBedLimits.cnc_router_2).toEqual({
      widthMm: 2500,
      heightMm: 2100,
    });

    // Delete first CNC bed
    fireEvent.click(screen.getByTestId("workshop-cnc-bed-delete-cnc_main"));
    expect(useStudioStore.getState().draft.workshopStandards?.cncBedLimits.cnc_main).toBeUndefined();
    expect(useStudioStore.getState().draft.workshopStandards?.cncBedLimits.cnc_router_2).toBeDefined();

    // Multiple sheets card: quick add + custom add + edit + sync to project selector
    expect(screen.getByTestId("workshop-sheets-card")).toBeTruthy();
    fireEvent.click(screen.getByTestId("workshop-sheet-quick-add-MDF_3660_1830"));
    fireEvent.change(screen.getByTestId("workshop-sheet-add-id"), {
      target: { value: "MDF_2800_2070" },
    });
    const addSheetW = screen.getByTestId("workshop-sheet-add-width") as HTMLInputElement;
    const addSheetH = screen.getByTestId("workshop-sheet-add-height") as HTMLInputElement;
    fireEvent.change(addSheetW, { target: { value: "2800" } });
    fireEvent.blur(addSheetW);
    fireEvent.change(addSheetH, { target: { value: "2070" } });
    fireEvent.blur(addSheetH);
    fireEvent.click(screen.getByTestId("workshop-sheet-add-btn"));

    const sheets = useStudioStore.getState().draft.workshopStandards?.sheetLimits ?? {};
    expect(sheets.MDF_3660_1830).toEqual({ widthMm: 3660, heightMm: 1830 });
    expect(sheets.MDF_2800_2070).toEqual({ widthMm: 2800, heightMm: 2070 });

    // Edit custom sheet height
    const editSheetH = screen.getByTestId("workshop-sheet-height-MDF_2800_2070") as HTMLInputElement;
    fireEvent.change(editSheetH, { target: { value: "2100" } });
    fireEvent.blur(editSheetH);
    expect(
      useStudioStore.getState().draft.workshopStandards?.sheetLimits.MDF_2800_2070?.heightMm,
    ).toBe(2100);

    // Switch to project tab and confirm new sheet appears in project selector
    fireEvent.click(screen.getByTestId("settings-tab-project"));
    const sheetSelect = screen.getByTestId("project-setting-selectedSheetId") as HTMLSelectElement;
    const optionVals = Array.from(sheetSelect.options).map((o) => o.value);
    expect(optionVals).toContain("MDF_2800_2070");

    // Verify calibrating when server version === 0 omits `version` from POST payload
    fireEvent.click(screen.getByTestId("settings-tab-workshop"));
    fireEvent.click(screen.getByTestId("workshop-calibration-badge"));
    fireEvent.change(screen.getByTestId("calibrate-note-input"), {
      target: { value: "کالیبراسیون اولیه کارگاه" },
    });
    fireEvent.click(screen.getByTestId("calibrate-confirm-btn"));
    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/wood-industry/engineering-settings/calibrate",
        expect.objectContaining({
          method: "POST",
          body: expect.not.objectContaining({ version: expect.anything() }),
        }),
      ),
    );
  });

  it("sends real target & caliperReadingMm on calibration, omits version=0, clears experimental banner, and manages version history", async () => {
    const v1Standards: WorkshopStandards = {
      ...initialWorkshopStandards(),
      sawKerfMm: 3.0,
      sheetLimits: { MDF_2440_1220: { widthMm: 2440, heightMm: 1220 } },
    };
    const v2Standards: WorkshopStandards = {
      ...initialWorkshopStandards(),
      sawKerfMm: 4.0,
      sheetLimits: { MDF_3660_1830: { widthMm: 3660, heightMm: 1830 } },
    };
    const calibratedV2 = buildCalibratedStandards({
      sawKerfMm: 4.0,
      sheetLimits: {
        MDF_3660_1830: { widthMm: 3660, heightMm: 1830, verificationStatus: "MATERIAL_VERIFIED" },
      },
    });

    let calibratedDone = false;
    mockApiFetch.mockImplementation(async (url: string, init?: { method?: string; body?: unknown }) => {
      if (url === "/wood-industry/engineering-settings" && (!init?.method || init.method === "GET")) {
        return {
          active: {
            id: "set-2",
            version: 2,
            isActive: true,
            isExperimental: !calibratedDone,
            calibrationStatus: calibratedDone ? "MATERIAL_VERIFIED" : "DEFAULT",
            settingsJson: calibratedDone ? calibratedV2 : v2Standards,
          },
          versions: [
            {
              id: "set-2",
              version: 2,
              isActive: true,
              isExperimental: !calibratedDone,
              calibrationStatus: calibratedDone ? "MATERIAL_VERIFIED" : "DEFAULT",
              calibratedBy: calibratedDone ? { fullName: "مدیر کارگاه", username: "mgr" } : null,
              calibrationNote: calibratedDone ? "اندازه‌گیری کولیس" : null,
              settingsJson: calibratedDone ? calibratedV2 : v2Standards,
            },
            {
              id: "set-1",
              version: 1,
              isActive: false,
              isExperimental: true,
              calibrationStatus: "DEFAULT",
              settingsJson: v1Standards,
            },
          ],
        };
      }
      if (url === "/wood-industry/engineering-settings/calibrate" && init?.method === "POST") {
        calibratedDone = true;
        return {
          id: "set-2",
          version: 2,
          isActive: true,
          isExperimental: false,
          calibrationStatus: "MATERIAL_VERIFIED",
          settingsJson: calibratedV2,
        };
      }
      if (url === "/wood-industry/engineering-settings" && init?.method === "PUT") {
        return {
          active: {
            id: "set-3",
            version: 3,
            isActive: true,
            isExperimental: true,
            calibrationStatus: "DEFAULT",
            settingsJson: (init.body as { settingsJson: WorkshopStandards }).settingsJson,
          },
          versions: [],
        };
      }
      return {};
    });

    render(<WorkshopSettingsDrawer open onOpenChange={() => {}} initialTab="workshop" />);
    await waitFor(() => expect(screen.getByTestId("workshop-version-row-2")).toBeTruthy());
    expect(screen.getByTestId("workshop-version-row-1")).toBeTruthy();
    expect(screen.getByTestId("workshop-experimental-banner")).toBeTruthy();

    // Open calibration modal, choose target & caliper -> triggers MATERIAL_VERIFIED with real payload
    fireEvent.click(screen.getByTestId("workshop-calibration-badge"));
    fireEvent.change(screen.getByTestId("calibrate-target-select"), {
      target: { value: "all" },
    });
    const caliperInput = screen.getByTestId("calibrate-caliper-input") as HTMLInputElement;
    fireEvent.change(caliperInput, { target: { value: "18.1" } });
    fireEvent.blur(caliperInput);
    fireEvent.change(screen.getByTestId("calibrate-note-input"), {
      target: { value: "اندازه‌گیری کولیس کارگاه" },
    });
    fireEvent.click(screen.getByTestId("calibrate-confirm-btn"));

    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/wood-industry/engineering-settings/calibrate",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            target: "all",
            caliperReadingMm: 18.1,
            calibrationStatus: "MATERIAL_VERIFIED",
            calibrationNote: "اندازه‌گیری کولیس کارگاه",
            version: 2,
          }),
        }),
      ),
    );

    // Experimental banner disappears and calibration badge shows calibrated
    await waitFor(() => expect(screen.queryByTestId("workshop-experimental-banner")).toBeNull());
    expect(screen.getByTestId("workshop-calibration-badge").textContent).toContain("کولیس");

    // Version history: preview diff against v1 & apply v1 to current project
    fireEvent.click(screen.getByTestId("workshop-version-diff-1"));
    expect(screen.getByTestId("workshop-standards-diff-panel")).toBeTruthy();
    fireEvent.click(screen.getByTestId("workshop-apply-upgrade-btn"));
    expect(useStudioStore.getState().draft.workshopStandards?.sawKerfMm).toBe(3.0);
    expect(useStudioStore.getState().draft.projectSettings?.standardsVersion).toBe(1);

    // Saving or restoring when active settings are calibrated shows calibration-reset warning first
    fireEvent.click(screen.getByTestId("workshop-save-server-btn"));
    expect(screen.getByTestId("workshop-calibration-reset-warning")).toBeTruthy();
    fireEvent.click(screen.getByTestId("workshop-calibration-reset-cancel-btn"));
    expect(screen.queryByTestId("workshop-calibration-reset-warning")).toBeNull();

    // Restore v1 to server -> shows warning first, then sends PUT /engineering-settings on confirm
    fireEvent.click(screen.getByTestId("workshop-version-restore-1"));
    expect(screen.getByTestId("workshop-calibration-reset-warning")).toBeTruthy();
    fireEvent.click(screen.getByTestId("workshop-calibration-reset-confirm-btn"));
    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/wood-industry/engineering-settings",
        expect.objectContaining({
          method: "PUT",
          body: expect.objectContaining({
            expectedVersion: 2,
          }),
        }),
      ),
    );
  });

  it("embeds the compact multi-machine & station limits panel inside WorkshopSettingsDrawer", async () => {
    mockApiFetch.mockResolvedValue({
      active: { version: 1, isExperimental: true, settingsJson: initialWorkshopStandards() },
      versions: [],
    });

    render(<WorkshopSettingsDrawer open onOpenChange={() => {}} initialTab="machines_limits" />);
    await waitFor(() => expect(screen.getByTestId("studio-machines-limits-tab")).toBeTruthy());
    expect(screen.getByTestId("settings-tab-machines-limits")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("workshop-limits-panel")).toBeTruthy());
    expect(screen.getByTestId("wl-cnc-section")).toBeTruthy();
    expect(screen.getByTestId("wl-vacuum-section")).toBeTruthy();
    expect(screen.getByTestId("wl-veneer-section")).toBeTruthy();
  });
});
