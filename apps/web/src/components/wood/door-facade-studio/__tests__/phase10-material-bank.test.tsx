import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { initialWorkshopStandards } from "@warehouse-os/wood-engine";
import { useAuthStore } from "@/lib/auth-store";
import { type WoodMaterialBankItem } from "@/lib/studio-free-entry-api";
import { MaterialPicker } from "../MaterialPicker";
import { WorkshopSettingsDrawer } from "../WorkshopSettingsDrawer";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";

const mockApiFetch = vi.fn();
vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

function makeInitialBank(): WoodMaterialBankItem[] {
  return [
    {
      id: "mat-exp-1",
      code: "MAT-MDF-18-RAW",
      nameFa: "ام‌دی‌اف خام ۱۸ میل",
      productId: null,
      mappingStatus: "EXPERIMENTAL",
      materialKind: "MDF",
      nominalThicknessMm: 18,
      actualThicknessMm: null,
      allowedSheetSizes: [{ widthMm: 3660, heightMm: 1830 }],
      hasGrain: false,
      grainDirection: "NONE",
      allowRotation: true,
      bendable: false,
      isExperimental: true,
      product: null,
    },
    {
      id: "mat-mapped-1",
      code: "MAT-MDF-16-WALNUT",
      nameFa: "ام‌دی‌اف ۱۶ میل گردو",
      productId: "prod-99",
      mappingStatus: "MAPPED",
      materialKind: "MDF",
      nominalThicknessMm: 16,
      actualThicknessMm: 16.2,
      allowedSheetSizes: [{ widthMm: 2440, heightMm: 1220 }],
      hasGrain: true,
      grainDirection: "LENGTHWISE",
      allowRotation: false,
      bendable: false,
      isExperimental: false,
      product: {
        id: "prod-99",
        sku: "SKU-W-16",
        name: "ورق گردو ۱۶ میل کارخانه",
        unit: "ورق",
        isActive: true,
        inventorySummary: { totalQuantity: 14, locationCount: 2 },
      },
    },
  ];
}

describe("Phase 10 — Material Bank Create/Edit & Warehouse Product Mapping", () => {
  let bankStore: WoodMaterialBankItem[] = [];

  beforeEach(() => {
    mockApiFetch.mockReset();
    bankStore = makeInitialBank();
    act(() => {
      useAuthStore.setState({
        user: { id: "u-mgr", username: "mgr", fullName: "مدیر", role: "MANAGER" } as never,
      });
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft("phase10-order"),
        workshopStandards: initialWorkshopStandards(),
      });
    });

    mockApiFetch.mockImplementation(
      async (url: string, init?: { method?: string; body?: Record<string, unknown> }) => {
        if (url === "/wood-industry/engineering-settings") {
          return {
            active: { version: 1, isExperimental: true, settingsJson: initialWorkshopStandards() },
            versions: [],
          };
        }
        if (url === "/wood-industry/materials" && (!init?.method || init.method === "GET")) {
          return { items: bankStore, total: bankStore.length };
        }
        if (url === "/wood-industry/materials" && init?.method === "POST") {
          const b = init.body ?? {};
          const created: WoodMaterialBankItem = {
            id: "mat-created-1",
            code: String(b.code),
            nameFa: String(b.nameFa),
            productId: (b.productId as string | null) ?? null,
            mappingStatus: b.productId ? "MAPPED" : "EXPERIMENTAL",
            materialKind: b.materialKind as WoodMaterialBankItem["materialKind"],
            nominalThicknessMm: Number(b.nominalThicknessMm),
            actualThicknessMm:
              typeof b.actualThicknessMm === "number" ? b.actualThicknessMm : null,
            allowedSheetSizes: (b.allowedSheetSizes as WoodMaterialBankItem["allowedSheetSizes"]) ?? [],
            hasGrain: Boolean(b.hasGrain),
            grainDirection: (b.defaultGrain as WoodMaterialBankItem["grainDirection"]) ?? "NONE",
            allowRotation: b.allowRotation !== false,
            bendable: Boolean(b.bendable),
            minBendRadiusMm: typeof b.minBendRadiusMm === "number" ? b.minBendRadiusMm : null,
            isExperimental: !b.productId,
            product: null,
          };
          bankStore = [...bankStore, created];
          return created;
        }
        if (url.startsWith("/wood-industry/materials/") && init?.method === "PATCH") {
          const id = decodeURIComponent(url.split("/").pop() ?? "");
          const b = init.body ?? {};
          bankStore = bankStore.map((m) => {
            if (m.id !== id) return m;
            const nextProdId = b.productId !== undefined ? (b.productId as string | null) : m.productId;
            return {
              ...m,
              ...(b.nameFa !== undefined ? { nameFa: String(b.nameFa) } : {}),
              productId: nextProdId,
              mappingStatus: nextProdId ? "MAPPED" : "NEEDS_MAPPING",
              isExperimental: !nextProdId,
              product: nextProdId
                ? {
                    id: String(nextProdId),
                    sku: "SKU-OAK-18",
                    name: "ورق ام‌دی‌اف ۱۸ بلوط",
                    unit: "ورق",
                    isActive: true,
                    inventorySummary: { totalQuantity: 25, locationCount: 1 },
                  }
                : null,
            };
          });
          return bankStore.find((m) => m.id === id);
        }
        if (url.startsWith("/products/search")) {
          return [
            { id: "prod-1", sku: "SKU-OAK-18", name: "ورق ام‌دی‌اف ۱۸ بلوط", unit: "ورق" },
          ];
        }
        return {};
      },
    );
  });

  afterEach(() => {
    cleanup();
  });

  it("creates a material, maps and unlinks a warehouse product, and syncs live with MaterialPicker", async () => {
    render(
      <>
        <WorkshopSettingsDrawer open onOpenChange={() => {}} initialTab="project" />
        <MaterialPicker
          valueMaterialId="mat-exp-1"
          onChange={() => {}}
          data-testid="live-picker"
        />
      </>,
    );

    fireEvent.click(screen.getByTestId("settings-tab-materials"));
    await waitFor(() => expect(screen.getByTestId("material-bank-row-mat-exp-1")).toBeTruthy());

    // 1. Create a new material
    fireEvent.click(screen.getByTestId("material-bank-new-btn"));
    fireEvent.change(screen.getByTestId("material-form-code"), {
      target: { value: "MAT-MDF-18-OAK" },
    });
    fireEvent.change(screen.getByTestId("material-form-nameFa"), {
      target: { value: "ام‌دی‌اف ۱۸ بلوط جدید" },
    });
    fireEvent.change(screen.getByTestId("material-form-grain"), {
      target: { value: "LENGTHWISE" },
    });
    fireEvent.click(screen.getByTestId("material-form-submit"));

    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/wood-industry/materials",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            code: "MAT-MDF-18-OAK",
            nameFa: "ام‌دی‌اف ۱۸ بلوط جدید",
            materialKind: "MDF",
            nominalThicknessMm: 18,
            hasGrain: true,
            defaultGrain: "LENGTHWISE",
            allowedSheetSizes: [{ widthMm: 3660, heightMm: 1830 }],
          }),
        }),
      ),
    );
    await waitFor(() => expect(screen.getByTestId("material-bank-row-mat-created-1")).toBeTruthy());

    // 2. Edit EXPERIMENTAL material -> search warehouse products -> map prod-1 -> MAPPED
    fireEvent.click(screen.getByTestId("material-bank-edit-mat-exp-1"));
    fireEvent.change(screen.getByTestId("material-form-product-search"), {
      target: { value: "بلوط" },
    });
    fireEvent.click(screen.getByTestId("material-form-product-search-btn"));
    await waitFor(() => expect(screen.getByTestId("material-form-product-option-prod-1")).toBeTruthy());

    fireEvent.click(screen.getByTestId("material-form-product-option-prod-1"));
    expect(screen.getByTestId("material-form-selected-product").textContent).toContain("ورق ام‌دی‌اف ۱۸ بلوط");
    fireEvent.click(screen.getByTestId("material-form-submit"));

    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/wood-industry/materials/mat-exp-1",
        expect.objectContaining({
          method: "PATCH",
          body: expect.objectContaining({
            productId: "prod-1",
          }),
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId("material-bank-product-mat-exp-1").textContent).toContain("SKU-OAK-18"),
    );

    // 3. Unlink mapped product -> sends productId: null & row transitions to NEEDS_MAPPING
    fireEvent.click(screen.getByTestId("material-bank-edit-mat-mapped-1"));
    fireEvent.click(screen.getByTestId("material-form-unlink-product"));
    fireEvent.click(screen.getByTestId("material-form-submit"));

    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/wood-industry/materials/mat-mapped-1",
        expect.objectContaining({
          method: "PATCH",
          body: expect.objectContaining({
            productId: null,
          }),
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId("material-bank-row-mat-mapped-1").textContent).toContain("نیازمند تطبیق"),
    );

    // 4. Mounted MaterialPicker synced live on WOOD_MATERIALS_UPDATED_EVENT and includes newly created material
    fireEvent.click(screen.getByTestId("live-picker-trigger"));
    await waitFor(() =>
      expect(screen.getByTestId("live-picker-option-mat-created-1")).toBeTruthy(),
    );
  });

  it("enforces read-only RBAC for STAFF role", async () => {
    act(() => {
      useAuthStore.setState({
        user: { id: "u-staff", username: "staff", fullName: "اپراتور", role: "STAFF" } as never,
      });
    });

    render(<WorkshopSettingsDrawer open onOpenChange={() => {}} initialTab="materials" />);
    await waitFor(() => expect(screen.getByTestId("material-bank-rbac-note")).toBeTruthy());
    expect(screen.queryByTestId("material-bank-new-btn")).toBeNull();
    expect(screen.queryByTestId("material-bank-edit-mat-exp-1")).toBeNull();
  });
});
