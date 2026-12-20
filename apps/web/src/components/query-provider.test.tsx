import * as React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryProvider } from "./query-provider";
import { unitLabel } from "@/lib/currency";
import { useAuthStore } from "@/lib/auth-store";
import { useKioskOperatorStore } from "@/lib/kiosk-operator-store";

const apiMocks = vi.hoisted(() => ({
  getShopSettings: vi.fn().mockResolvedValue({ storedUnit: "TOMAN", panelUnit: "TOMAN" }),
  clearClientMediaCaches: vi.fn(),
}));

vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/lib/use-live-events", () => ({
  useLiveEvents: () => {},
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useAuthStore.getState().logout();
  useKioskOperatorStore.getState().clear();
});

describe("QueryProvider — SessionIsolationBridge (Phase 1)", () => {
  it("clears React Query cache, media caches, and kiosk operator when user changes or logs out", async () => {
    let capturedClient: ReturnType<typeof useQueryClient> | null = null;
    function Probe() {
      capturedClient = useQueryClient();
      return null;
    }

    useAuthStore.getState().setAuth("tok-1", {
      id: "user-A",
      username: "ali",
      fullName: "علی",
      role: "STAFF",
    } as any);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "user-A",
      operatorToken: "op-tok",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: {
        employeeId: "emp-1",
        linkedUserId: "user-A",
        personnelCode: "101",
        fullName: "علی",
        jobTitle: "برش",
        departmentId: null,
        departmentName: null,
        avatarAssetId: null,
      },
    });

    render(
      <QueryProvider>
        <Probe />
      </QueryProvider>,
    );

    expect(capturedClient).not.toBeNull();
    capturedClient!.setQueryData(["chat-unread-summary", "user-A"], { totalUnread: 7 });
    expect(capturedClient!.getQueryData(["chat-unread-summary", "user-A"])).toEqual({
      totalUnread: 7,
    });

    // تغییر حساب روی تبلت مشترک (user-A -> user-B)
    await act(async () => {
      useAuthStore.getState().setAuth("tok-2", {
        id: "user-B",
        username: "reza",
        fullName: "رضا",
        role: "STAFF",
      } as any);
    });

    expect(capturedClient!.getQueryData(["chat-unread-summary", "user-A"])).toBeUndefined();
    expect(apiMocks.clearClientMediaCaches).toHaveBeenCalledTimes(1);
    expect(useKioskOperatorStore.getState().operatorToken).toBeNull();
  });

  it("02.05-F06: clears POS saved carts for previous user and legacy un-scoped key on user switch or logout", async () => {
    window.localStorage.setItem("warehouse-os.pos-carts:user-A", JSON.stringify({ version: 3, carts: [] }));
    window.localStorage.setItem("warehouse-os.pos-carts", JSON.stringify({ version: 3, carts: [] }));

    useAuthStore.getState().setAuth("tok-1", {
      id: "user-A",
      username: "ali",
      fullName: "علی",
      role: "SALES",
    } as any);

    render(
      <QueryProvider>
        <div />
      </QueryProvider>,
    );

    await act(async () => {
      useAuthStore.getState().setAuth("tok-2", {
        id: "user-B",
        username: "reza",
        fullName: "رضا",
        role: "SALES",
      } as any);
    });

    expect(window.localStorage.getItem("warehouse-os.pos-carts:user-A")).toBeNull();
    expect(window.localStorage.getItem("warehouse-os.pos-carts")).toBeNull();
  });
});

describe("QueryProvider — CurrencyBridge (02.05-F02)", () => {
  it("با دریافت stored=TOMAN و panel=TOMAN نسبت به پیش‌فرض RIAL/RIAL دوباره رندر می‌شود و برچسب تومان نشان می‌دهد", async () => {
    vi.resetModules();
    const { setCurrencyConfig, unitLabel: freshUnitLabel } = await import("@/lib/currency");
    const { QueryProvider: FreshProvider } = await import("./query-provider");
    expect(freshUnitLabel()).toBe("ریال");
    apiMocks.getShopSettings.mockResolvedValueOnce({ storedUnit: "TOMAN", panelUnit: "TOMAN" });

    function LabelProbe() {
      return <span data-testid="unit-label">{freshUnitLabel()}</span>;
    }

    render(
      <FreshProvider>
        <LabelProbe />
      </FreshProvider>,
    );

    expect(await screen.findByText("تومان")).toBeTruthy();
    setCurrencyConfig({ stored: "RIAL", panel: "RIAL" });
  });

  it("با دریافت stored=RIAL و panel=TOMAN درخت را دوباره رندر می‌کند", async () => {
    vi.resetModules();
    const { setCurrencyConfig, unitLabel: freshUnitLabel } = await import("@/lib/currency");
    const { QueryProvider: FreshProvider } = await import("./query-provider");
    apiMocks.getShopSettings.mockResolvedValueOnce({ storedUnit: "RIAL", panelUnit: "TOMAN" });

    function LabelProbe() {
      return <span data-testid="unit-label">{freshUnitLabel()}</span>;
    }

    render(
      <FreshProvider>
        <LabelProbe />
      </FreshProvider>,
    );

    expect(await screen.findByText("تومان")).toBeTruthy();
    expect(unitLabel()).toBeDefined();
    setCurrencyConfig({ stored: "RIAL", panel: "RIAL" });
  });
});
