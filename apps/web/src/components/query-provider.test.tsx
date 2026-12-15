import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryProvider } from "./query-provider";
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
});
