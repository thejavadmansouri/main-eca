import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import type { ShopSettings } from "@/lib/types";
import { ShopSettingsPanel } from "./page";

const api = vi.hoisted(() => ({
  getShopSettings: vi.fn(),
  updateShopSettings: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  getShopSettings: api.getShopSettings,
  updateShopSettings: api.updateShopSettings,
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const serverSettings: ShopSettings = {
  name: "کارگاه کاردو",
  phone: "02188888888",
  address: "تهران، شهرک صنعتی",
  cardNumber: "6037991800000000",
  cardHolder: "کاردو",
  footer: "",
  chequeRateBp: 250,
  chequeRateMode: "MONTHLY",
  storedUnit: "RIAL",
  panelUnit: "TOMAN",
  siteUnit: "TOMAN",
  watermarkEnabled: true,
  watermarkText: "",
  watermarkOpacity: 25,
  watermarkPosition: "bottom-right",
  autoPublishOnline: false,
};

describe("ShopSettingsPanel (#81)", () => {
  it("هنگام ذخیره تنظیمات کارگاه، storedUnit / panelUnit / siteUnit را به TOMAN تغییر نمی‌دهد و حفظ می‌کند (#81)", async () => {
    api.getShopSettings.mockResolvedValue(serverSettings);
    api.updateShopSettings.mockResolvedValue({ ...serverSettings, name: "کارگاه کاردو ۲" });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ShopSettingsPanel />
      </QueryClientProvider>,
    );

    const nameInput = await screen.findByPlaceholderText("مثال: صنایع چوب و دکوراسیون کاردو");
    expect((nameInput as HTMLInputElement).value).toBe("کارگاه کاردو");

    fireEvent.change(nameInput, { target: { value: "کارگاه کاردو ۲" } });

    const saveBtn = await screen.findByRole("button", { name: /ذخیره تغییرات/ });
    fireEvent.click(saveBtn);

    await waitFor(() => expect(api.updateShopSettings).toHaveBeenCalledTimes(1));
    const payload = api.updateShopSettings.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.name).toBe("کارگاه کاردو ۲");
    expect(payload).not.toHaveProperty("storedUnit");
    expect(payload).not.toHaveProperty("panelUnit");
    expect(payload).not.toHaveProperty("siteUnit");
  });
});
