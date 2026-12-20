import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "./api";
import { useAuthStore } from "./auth-store";
import {
  KIOSK_STATION_BINDING_KEY,
  MISSING_OPERATOR_IDENTITY_MESSAGE,
  readKioskStationBinding,
  resolveWorkshopOperatorIdentity,
  useKioskOperatorStore,
} from "./kiosk-operator-store";
import type { User } from "./types";

afterEach(() => {
  useKioskOperatorStore.getState().clear();
});

describe("useKioskOperatorStore (DEC-02)", () => {
  const sampleOperator = {
    employeeId: "emp-1",
    linkedUserId: "u-reza",
    personnelCode: "1001",
    fullName: "رضا احمدی",
    jobTitle: "اپراتور CNC",
    departmentId: "dep-1",
    departmentName: "تولید",
    avatarAssetId: null,
  };

  it("returns token only for matching stationUserId and unexpired session", () => {
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-1",
      operatorToken: "op-jwt-1",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: sampleOperator,
    });

    expect(useKioskOperatorStore.getState().getValidToken("station-1")).toBe("op-jwt-1");
    expect(useKioskOperatorStore.getState().getValidOperator("station-1")?.fullName).toBe(
      "رضا احمدی",
    );

    // تغییر حساب ایستگاه روی تبلت مشترک توکن اپراتور قبلی را پاک می‌کند
    expect(useKioskOperatorStore.getState().getValidToken("station-2")).toBeNull();
    expect(useKioskOperatorStore.getState().operator).toBeNull();
  });

  it("auto-clears expired operator tokens", () => {
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-1",
      operatorToken: "op-jwt-expired",
      expiresAt: new Date(Date.now() - 1000).toISOString(),
      operator: sampleOperator,
    });

    expect(useKioskOperatorStore.getState().getValidToken("station-1")).toBeNull();
    expect(useKioskOperatorStore.getState().operatorToken).toBeNull();
  });
});

describe("NEW-07-04: Kiosk station binding & post-restart / post-clear policy", () => {
  const originalFetch = globalThis.fetch;
  const sampleOperator = {
    employeeId: "emp-1",
    linkedUserId: "u-reza",
    personnelCode: "1001",
    fullName: "رضا احمدی",
    jobTitle: "اپراتور CNC",
    departmentId: "dep-1",
    departmentName: "تولید",
    avatarAssetId: null,
  };
  const stationUser: User = {
    id: "station-saw-1",
    username: "station_saw",
    fullName: "تبلت ایستگاه برش",
    role: "STAFF",
  };

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("persists ONLY non-secret { stationUserId, operatorRequired: true } in localStorage on setOperatorSession", () => {
    useAuthStore.getState().setAuth("station-jwt-1", stationUser);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: stationUser.id,
      operatorToken: "op-secret-jwt-should-never-be-in-binding",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: sampleOperator,
    });

    const raw = localStorage.getItem(KIOSK_STATION_BINDING_KEY);
    expect(raw).not.toBeNull();
    expect(raw).not.toContain("op-secret-jwt-should-never-be-in-binding");
    expect(raw).not.toContain("operatorToken");
    expect(JSON.parse(raw!)).toEqual({
      stationUserId: "station-saw-1",
      operatorRequired: true,
    });
    expect(readKioskStationBinding()).toEqual({
      stationUserId: "station-saw-1",
      operatorRequired: true,
    });
  });

  it("browser restart (sessionStorage wiped, localStorage auth + kiosk binding intact) returns status='missing' and blocks workshop mutation", async () => {
    useAuthStore.getState().setAuth("station-jwt-1", stationUser);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: stationUser.id,
      operatorToken: "op-jwt-1",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: sampleOperator,
    });

    // Simulate browser restart: sessionStorage is wiped and JS memory resets, while localStorage persists
    const savedAuth = localStorage.getItem("auto-parts-auth");
    expect(savedAuth).not.toBeNull();
    sessionStorage.clear();
    useKioskOperatorStore.setState({
      stationUserId: null,
      operatorToken: null,
      expiresAt: null,
      operator: null,
      expiredOperator: null,
      expiredAt: null,
    });
    useAuthStore.setState({ token: null, user: null });
    localStorage.setItem("auto-parts-auth", savedAuth!);
    await useKioskOperatorStore.persist.rehydrate();
    await useAuthStore.persist.rehydrate();
    expect(useAuthStore.getState().user?.id).toBe("station-saw-1");

    const identity = resolveWorkshopOperatorIdentity({
      user: useAuthStore.getState().user,
      kioskState: useKioskOperatorStore.getState(),
    });
    expect(identity).toEqual({
      status: "missing",
      source: "none",
      message: MISSING_OPERATOR_IDENTITY_MESSAGE,
    });

    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;
    await expect(
      apiFetch("/wood-industry/scan", {
        method: "POST",
        body: { barcode: "59C01K-001", stationCode: "SAW" },
      }),
    ).rejects.toMatchObject({
      status: 401,
      code: "OPERATOR_IDENTITY_REQUIRED",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("clear() ('پایان نوبت') retains station kiosk lock while explicit logout() or station switch clears it", () => {
    useAuthStore.getState().setAuth("station-jwt-1", stationUser);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: stationUser.id,
      operatorToken: "op-jwt-1",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: sampleOperator,
    });

    // End shift: operator cleared, station still locked as kiosk
    useKioskOperatorStore.getState().clear();
    expect(readKioskStationBinding()).toEqual({
      stationUserId: "station-saw-1",
      operatorRequired: true,
    });
    expect(
      resolveWorkshopOperatorIdentity({
        user: useAuthStore.getState().user,
        kioskState: useKioskOperatorStore.getState(),
      }),
    ).toMatchObject({ status: "missing", source: "none" });

    // Switching station user clears previous station's kiosk lock
    const otherUser: User = {
      id: "personal-user-2",
      username: "reza_personal",
      fullName: "رضا شخصی",
      role: "STAFF",
    };
    useAuthStore.getState().setAuth("personal-jwt-2", otherUser);
    expect(readKioskStationBinding()).toBeNull();
    expect(
      resolveWorkshopOperatorIdentity({
        user: useAuthStore.getState().user,
        kioskState: useKioskOperatorStore.getState(),
      }),
    ).toEqual({ status: "valid", source: "user", name: "رضا شخصی" });

    // Explicit logout clears any kiosk lock
    useAuthStore.getState().setAuth("station-jwt-1", stationUser);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: stationUser.id,
      operatorToken: "op-jwt-2",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: sampleOperator,
    });
    expect(readKioskStationBinding()).not.toBeNull();
    useAuthStore.getState().logout();
    expect(readKioskStationBinding()).toBeNull();
  });

  it("allows normal personal account without kiosk binding and honors explicit isSharedKiosk=true contract flag", () => {
    const personalUser: User = {
      id: "personal-1",
      username: "ahmad",
      fullName: "احمد شخصی",
      role: "STAFF",
    };
    expect(
      resolveWorkshopOperatorIdentity({
        user: personalUser,
        kioskState: useKioskOperatorStore.getState(),
      }),
    ).toEqual({ status: "valid", source: "user", name: "احمد شخصی" });

    expect(
      resolveWorkshopOperatorIdentity({
        user: { ...personalUser, isSharedKiosk: true },
        kioskState: useKioskOperatorStore.getState(),
      }),
    ).toEqual({
      status: "missing",
      source: "none",
      message: MISSING_OPERATOR_IDENTITY_MESSAGE,
    });
  });
});
