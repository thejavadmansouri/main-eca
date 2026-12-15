import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SmsConfigPanel } from "./sms-config-panel";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as any;
  }
});

const api = vi.hoisted(() => ({
  getSmsConfig: vi.fn(),
  updateSmsConfig: vi.fn(),
  testSendSms: vi.fn(),
}));

vi.mock("@/lib/api", () => api);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SmsConfigPanel Multi-Provider", () => {
  it("unlocks all 7 providers, uses Switch instead of raw checkbox, and triggers testSendSms", async () => {
    api.getSmsConfig.mockResolvedValue({
      provider: "kavenegar",
      apiUrl: null,
      username: null,
      hasPassword: false,
      patternCode: null,
      extraConfig: null,
      sender: "3000",
      otpTemplate: "otp",
      dailyCap: 200,
      isActive: false,
      hasApiKey: true,
      keyUsable: true,
      canStoreApiKey: true,
      source: "database",
    });
    api.testSendSms.mockResolvedValue({ ok: true, message: "ارسال شد" });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <SmsConfigPanel />
      </QueryClientProvider>,
    );

    const select = (await screen.findByLabelText("ارائه‌دهنده (درگاه پیامک)")) as HTMLSelectElement;
    const options = Array.from(select.options);
    expect(options.map((o) => o.value)).toEqual([
      "console",
      "kavenegar",
      "sms_ir",
      "melipayamak",
      "farazsms",
      "payamresan",
      "generic_http",
    ]);
    expect(options.every((o) => !o.disabled)).toBe(true);

    expect(
      container.querySelector('input[type="checkbox"]:not([aria-hidden="true"])'),
    ).toBeNull();
    expect(screen.getByRole("switch", { name: "ارسال واقعی پیامک فعال باشد" })).toBeDefined();

    fireEvent.change(select, { target: { value: "generic_http" } });
    expect(screen.getByLabelText(/آدرس وب‌سرویس/)).toBeDefined();

    fireEvent.change(screen.getByLabelText("شماره موبایل گیرنده"), {
      target: { value: "09121234567" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ارسال تست/ }));

    await waitFor(() =>
      expect(api.testSendSms).toHaveBeenCalledWith(
        "09121234567",
        "پیامک آزمایشی سامانه کاردو (Warehouse OS)",
      ),
    );
  });
});
