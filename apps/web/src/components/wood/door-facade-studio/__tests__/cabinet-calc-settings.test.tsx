import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  CABINET_CALC_PRESETS,
  exportCabinetCalcToJson,
  initialWorkshopStandards,
} from "@warehouse-os/wood-engine";
import { useAuthStore } from "@/lib/auth-store";
import { WorkshopSettingsDrawer } from "../WorkshopSettingsDrawer";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";

const mockApiFetch = vi.fn();
vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

describe("CabinetCalcSettingsPanel inside WorkshopSettingsDrawer", () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
    mockApiFetch.mockResolvedValue({
      active: { version: 3, isExperimental: false, settingsJson: initialWorkshopStandards() },
      versions: [],
    });
    act(() => {
      useAuthStore.setState({
        user: { id: "u-mgr", username: "mgr", fullName: "مدیر کارگاه", role: "MANAGER" } as never,
      });
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft("calc-settings-order"),
        workshopStandards: initialWorkshopStandards(),
      });
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("applies Kabinetkar preset, switches cm/mm unit display, updates live preview cleanly, imports JSON, and saves", async () => {
    render(<WorkshopSettingsDrawer open onOpenChange={() => {}} initialTab="cabinet_calc" />);
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalled());

    expect(screen.getByTestId("cabinet-calc-settings-panel")).toBeTruthy();

    // 1. Apply KABINETKAR_IR preset -> boardThicknessMm=16 -> displays 1.6 in cm mode, 16 in mm mode
    fireEvent.click(screen.getByTestId("calc-preset-KABINETKAR_IR"));
    const thicknessInput = screen.getByTestId("calc-boardThicknessMm") as HTMLInputElement;
    expect(thicknessInput.value).toBe("1.6");

    fireEvent.click(screen.getByTestId("calc-unit-mm"));
    expect((screen.getByTestId("calc-boardThicknessMm") as HTMLInputElement).value).toBe("16");

    fireEvent.click(screen.getByTestId("calc-unit-cm"));
    expect((screen.getByTestId("calc-boardThicknessMm") as HTMLInputElement).value).toBe("1.6");

    // 2. Switch to accessoriesAndLighting, disable wall fitting, switch sink material to MDF -> live preview updates
    fireEvent.click(screen.getByTestId("calc-cat-accessoriesAndLighting"));
    const livePreview = screen.getByTestId("calc-live-preview");
    expect(livePreview.textContent).toContain("محاسبه می‌شود");
    expect(livePreview.textContent).toContain("PVC");

    fireEvent.click(screen.getByTestId("calc-calculateWallFitting"));
    fireEvent.click(screen.getByTestId("calc-sink-MDF"));

    expect(livePreview.textContent).toContain("غیرفعال");
    expect(livePreview.textContent).toContain("MDF");

    // 3. Import JSON exported from EUROPEAN_BLUM_18 preset via calc-import-file-input
    const jsonPayload = exportCabinetCalcToJson(CABINET_CALC_PRESETS.EUROPEAN_BLUM_18.settings);
    const fileInput = screen.getByTestId("calc-import-file-input") as HTMLInputElement;
    const syntheticFile = {
      name: "european-blum.json",
      text: async () => jsonPayload,
    } as unknown as File;
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [syntheticFile] } });
    });

    await waitFor(() => {
      expect(screen.getByTestId("calc-status-banner").textContent).toContain("european-blum.json");
    });
    expect(
      useStudioStore.getState().draft.workshopStandards?.cabinetCalc?.carcass.carcassJoineryMethod,
    ).toBe("DOWEL");
    expect(
      useStudioStore.getState().draft.workshopStandards?.cabinetCalc?.carcass.bottomMountMode,
    ).toBe("BETWEEN_SIDES");

    // 4. Save to server via calc-save-btn -> calls apiFetch PUT and updates banner
    fireEvent.click(screen.getByTestId("calc-save-btn"));
    await waitFor(() => {
      const putCall = mockApiFetch.mock.calls.find(
        (c) => typeof c[1] === "object" && c[1] !== null && (c[1] as { method?: string }).method === "PUT",
      );
      expect(putCall).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("calc-status-banner").textContent).toContain("ذخیره شد");
    });
  });
});
