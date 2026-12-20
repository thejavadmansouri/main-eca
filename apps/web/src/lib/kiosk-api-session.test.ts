import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, verifyKioskPin } from "./api";
import { useAuthStore } from "./auth-store";
import { useKioskOperatorStore } from "./kiosk-operator-store";

describe("Stabilization Stage 3 — Web Kiosk PIN & Operator Token 401 isolation (STAB-26)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    useAuthStore.getState().setAuth("station-jwt-1", {
      id: "station-user-1",
      username: "station_cnc",
      fullName: "تبلت CNC",
      role: "STAFF",
    } as any);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-user-1",
      operatorToken: "op-jwt-valid",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      operator: {
        employeeId: "emp-1",
        linkedUserId: "u-op-1",
        personnelCode: "101",
        fullName: "علی برشکار",
        jobTitle: "اپراتور CNC",
        departmentId: null,
        departmentName: null,
        avatarAssetId: null,
      },
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    useAuthStore.getState().logout();
    useKioskOperatorStore.getState().clear();
  });

  it("STAB-26: 401 INVALID_KIOSK_PIN from verifyKioskPin must NOT log out the shared tablet", async () => {
    const logoutSpy = vi.spyOn(useAuthStore.getState(), "logout");
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: "INVALID_KIOSK_PIN",
          message: "پین اپراتور اشتباه است.",
        }),
        {
          status: 401,
          headers: { "content-type": "application/json" },
        },
      ),
    ) as any;

    await expect(
      verifyKioskPin({ employeeId: "emp-1", pin: "9999" }),
    ).rejects.toMatchObject({
      status: 401,
      code: "INVALID_KIOSK_PIN",
    });

    expect(logoutSpy).not.toHaveBeenCalled();
    expect(useAuthStore.getState().token).toBe("station-jwt-1");
    expect(useAuthStore.getState().user?.id).toBe("station-user-1");

    // همچنین نباید هدر X-Operator-Token قدیمی روی verify-pin ارسال شود
    const [, calledInit] = (globalThis.fetch as any).mock.calls[0];
    const sentHeaders = (calledInit?.headers ?? {}) as Record<string, string>;
    expect(sentHeaders["X-Operator-Token"]).toBeUndefined();
  });

  it("STAB-26: legacy generic 401 without error code on verifyKioskPin must NOT log out the shared tablet", async () => {
    const logoutSpy = vi.spyOn(useAuthStore.getState(), "logout");
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "پین نامعتبر است" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
    ) as any;

    await expect(
      verifyKioskPin({ employeeId: "emp-1", pin: "0000" }),
    ).rejects.toMatchObject({
      status: 401,
      code: "HTTP_401",
    });

    expect(logoutSpy).not.toHaveBeenCalled();
    expect(useAuthStore.getState().token).toBe("station-jwt-1");
    expect(useKioskOperatorStore.getState().operatorToken).toBe("op-jwt-valid");
  });

  it("STAB-26: 401 SESSION_REPLACED even on verifyKioskPin logs out station and clears kiosk operator", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: "SESSION_REPLACED",
          message: "این حساب روی دستگاه دیگری وارد شده است",
        }),
        {
          status: 401,
          headers: { "content-type": "application/json" },
        },
      ),
    ) as any;

    await expect(
      verifyKioskPin({ employeeId: "emp-1", pin: "2468" }),
    ).rejects.toMatchObject({
      status: 401,
      code: "SESSION_REPLACED",
    });

    expect(useAuthStore.getState().token).toBeNull();
    expect(useKioskOperatorStore.getState().operatorToken).toBeNull();
  });

  it("STAB-26: 401 INVALID_OPERATOR_TOKEN clears ONLY kiosk operator store and keeps station logged in", async () => {
    const logoutSpy = vi.spyOn(useAuthStore.getState(), "logout");
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: "INVALID_OPERATOR_TOKEN",
          message: "توکن اپراتور ایستگاه منقضی یا نامعتبر است.",
        }),
        {
          status: 401,
          headers: { "content-type": "application/json" },
        },
      ),
    ) as any;

    await expect(apiFetch("/wood-industry/defects")).rejects.toMatchObject({
      status: 401,
      code: "INVALID_OPERATOR_TOKEN",
    });

    expect(logoutSpy).not.toHaveBeenCalled();
    expect(useAuthStore.getState().token).toBe("station-jwt-1");
    expect(useKioskOperatorStore.getState().operatorToken).toBeNull();
    expect(useKioskOperatorStore.getState().operator).toBeNull();
  });

  it("STAB-26: genuine 401 SESSION_REPLACED still logs out the station and clears kiosk operator", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: "SESSION_REPLACED",
          message: "این حساب روی دستگاه دیگری وارد شده است",
        }),
        {
          status: 401,
          headers: { "content-type": "application/json" },
        },
      ),
    ) as any;

    await expect(apiFetch("/wood-industry/defects")).rejects.toMatchObject({
      status: 401,
      code: "SESSION_REPLACED",
    });

    expect(useAuthStore.getState().token).toBeNull();
    expect(useKioskOperatorStore.getState().operatorToken).toBeNull();
  });

  it("STAB-28 Addendum: mid-shift token expiry blocks silent fallback on workshop writes while keeping station logged in", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    globalThis.fetch = fetchSpy as any;

    // تنظیم توکن منقضی‌شده در میانهٔ شیفت
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-user-1",
      operatorToken: "op-jwt-expired-midshift",
      expiresAt: new Date(Date.now() - 5_000).toISOString(),
      operator: {
        employeeId: "emp-1",
        linkedUserId: "u-op-1",
        personnelCode: "101",
        fullName: "علی برشکار",
        jobTitle: "اپراتور CNC",
        departmentId: null,
        departmentName: null,
        avatarAssetId: null,
      },
    });

    // ثبت عملیات کارگاهی پس از انقضا باید بدون ارسال بی‌صدا به نام ایستگاه رد شود
    await expect(
      apiFetch("/wood-industry/defects", {
        method: "POST",
        body: { title: "تست انقضا" },
      }),
    ).rejects.toMatchObject({
      status: 401,
      code: "OPERATOR_TOKEN_EXPIRED",
    });

    // هیچ درخواستی بدون X-Operator-Token به سرور ارسال نشده و نشست تبلت هم سالم است
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(useAuthStore.getState().token).toBe("station-jwt-1");
    expect((useKioskOperatorStore.getState() as any).isSessionExpired?.("station-user-1")).toBe(true);

    // اما مسیر دریافت لیست اپراتورها و تأیید مجدد پین همچنان کار می‌کند
    await expect(apiFetch("/auth/kiosk/operators")).resolves.toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("STAB-28 Addendum: detects expiring-soon window (<30 min) for pre-expiry warning", () => {
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-user-1",
      operatorToken: "op-jwt-soon",
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      operator: {
        employeeId: "emp-1",
        linkedUserId: "u-op-1",
        personnelCode: "101",
        fullName: "علی برشکار",
        jobTitle: "اپراتور CNC",
        departmentId: null,
        departmentName: null,
        avatarAssetId: null,
      },
    });
    expect((useKioskOperatorStore.getState() as any).isExpiringSoon?.("station-user-1")).toBe(true);

    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-user-1",
      operatorToken: "op-jwt-fresh",
      expiresAt: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
      operator: {
        employeeId: "emp-1",
        linkedUserId: "u-op-1",
        personnelCode: "101",
        fullName: "علی برشکار",
        jobTitle: "اپراتور CNC",
        departmentId: null,
        departmentName: null,
        avatarAssetId: null,
      },
    });
    expect((useKioskOperatorStore.getState() as any).isExpiringSoon?.("station-user-1")).toBe(false);
  });
});
