import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, clearClientMediaCaches, getAssetImageUrl } from "./api";
import { useAuthStore } from "./auth-store";
import {
  type ActiveKioskOperator,
  useKioskOperatorStore,
} from "./kiosk-operator-store";
import type { User } from "./types";

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "station-1",
    username: "station_one",
    fullName: "ایستگاه ۱",
    role: "STAFF",
    ...overrides,
  };
}

function makeOperator(
  overrides: Partial<ActiveKioskOperator> = {},
): ActiveKioskOperator {
  return {
    employeeId: "emp-a",
    linkedUserId: "u-op-a",
    personnelCode: "101",
    fullName: "اپراتور الف",
    jobTitle: "اپراتور برش",
    departmentId: "dep-1",
    departmentName: "برش",
    avatarAssetId: null,
    ...overrides,
  };
}

describe("NEW-07-03 & NEW-07-01 — apiFetch station & kiosk operator 401 race isolation", () => {
  const originalFetch = globalThis.fetch;
  const originalLocation = window.location;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const origLogout = useAuthStore.getState().logout;
  const origKioskClear = useKioskOperatorStore.getState().clear;
  const origMarkExpired = useKioskOperatorStore.getState().markExpired;

  let locationStub: { pathname: string; href: string };
  let objectUrlSeq = 0;

  beforeEach(() => {
    useAuthStore.setState({ logout: origLogout });
    useKioskOperatorStore.setState({
      clear: origKioskClear,
      markExpired: origMarkExpired,
    });
    objectUrlSeq = 0;
    locationStub = {
      pathname: "/admin/shop-floor",
      href: "http://localhost:3001/admin/shop-floor",
    };
    Object.defineProperty(window, "location", {
      configurable: true,
      writable: true,
      value: locationStub,
    });
    URL.createObjectURL = vi.fn(() => `blob:test-media-${++objectUrlSeq}`);
    URL.revokeObjectURL = vi.fn();

    clearClientMediaCaches();
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(window, "location", {
      configurable: true,
      writable: true,
      value: originalLocation,
    });
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;

    vi.restoreAllMocks();
    useAuthStore.setState({ logout: origLogout });
    useKioskOperatorStore.setState({
      clear: origKioskClear,
      markExpired: origMarkExpired,
    });
    clearClientMediaCaches();
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
    localStorage.clear();
    sessionStorage.clear();
  });

  async function seedMediaCacheForActiveStation(assetId: string) {
    const prevFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(new Blob(["img-bytes"], { type: "image/png" }), {
        status: 200,
        headers: { "content-type": "image/png" },
      }),
    );
    const url = await getAssetImageUrl(assetId, "thumb");
    globalThis.fetch = prevFetch;
    return url;
  }

  describe("NEW-07-03: stale 401 from old station/anonymous session must not hijack current session", () => {
    it.each([
      {
        label: "SESSION_REPLACED",
        response: () =>
          jsonResponse(
            { error: "SESSION_REPLACED", message: "نشست جایگزین شد" },
            401,
          ),
      },
      {
        label: "401 without error code",
        response: () => new Response(null, { status: 401 }),
      },
    ])(
      "T-07-03-a ($label): late 401 from Station 1 after logout & Station 2 login preserves Station 2, media cache, kiosk operator, and location",
      async ({ response }) => {
        useAuthStore
          .getState()
          .setAuth("sess-st1", makeUser({ id: "st-1", fullName: "ایستگاه ۱" }));
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-1",
          operatorToken: "op-tok-a",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: makeOperator({ employeeId: "emp-a", fullName: "اپراتور الف" }),
        });

        const deferredOld = createDeferred<Response>();
        globalThis.fetch = vi.fn(() => deferredOld.promise);

        const staleReq = apiFetch("/wood-industry/workstations");
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);

        // Station 1 logs out and Station 2 logs in with its own kiosk operator & cached media
        useAuthStore.getState().logout();
        useKioskOperatorStore.getState().clear();
        clearClientMediaCaches();
        useAuthStore
          .getState()
          .setAuth("sess-st2", makeUser({ id: "st-2", fullName: "ایستگاه ۲" }));
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-2",
          operatorToken: "op-tok-b",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: makeOperator({
            employeeId: "emp-b",
            personnelCode: "102",
            fullName: "اپراتور ب",
          }),
        });
        const cachedSt2Url = await seedMediaCacheForActiveStation("asset-st2");

        const logoutSpy = vi.spyOn(useAuthStore.getState(), "logout");
        const kioskClearSpy = vi.spyOn(useKioskOperatorStore.getState(), "clear");

        deferredOld.resolve(response());

        await expect(staleReq).rejects.toMatchObject({ status: 401 });

        expect(logoutSpy).not.toHaveBeenCalled();
        expect(kioskClearSpy).not.toHaveBeenCalled();
        expect(URL.revokeObjectURL).not.toHaveBeenCalled();
        expect(useAuthStore.getState().token).toBe("sess-st2");
        expect(useAuthStore.getState().user?.id).toBe("st-2");
        expect(useKioskOperatorStore.getState().operatorToken).toBe("op-tok-b");
        expect(useKioskOperatorStore.getState().operator?.employeeId).toBe("emp-b");
        expect(locationStub.href).toBe("http://localhost:3001/admin/shop-floor");

        // Verify Station 2's media cache entry is still intact (no network refetch)
        const fetchProbe = vi.fn();
        globalThis.fetch = fetchProbe;
        await expect(getAssetImageUrl("asset-st2", "thumb")).resolves.toBe(
          cachedSt2Url,
        );
        expect(fetchProbe).not.toHaveBeenCalled();
      },
    );

    it.each([
      {
        label: "SESSION_REPLACED",
        response: () =>
          jsonResponse(
            { error: "SESSION_REPLACED", message: "نشست جایگزین شد" },
            401,
          ),
      },
      {
        label: "generic 401",
        response: () => new Response(null, { status: 401 }),
      },
    ])(
      "T-07-03-b ($label): same-user logout & re-login (bumped sessionEpoch) is NOT logged out by late 401 from old token",
      async ({ response }) => {
        const userU = makeUser({ id: "user-u", username: "ali", fullName: "علی" });
        useAuthStore.getState().setAuth("sess-u-1", userU);

        const deferredOld = createDeferred<Response>();
        globalThis.fetch = vi.fn(() => deferredOld.promise);

        const staleReq = apiFetch("/auth/me");
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);

        // Same user U logs out and logs back in (new token + bumped sessionEpoch)
        useAuthStore.getState().logout();
        useAuthStore.getState().setAuth("sess-u-2", userU);
        const cachedUUrl = await seedMediaCacheForActiveStation("asset-u2");

        const logoutSpy = vi.spyOn(useAuthStore.getState(), "logout");

        deferredOld.resolve(response());

        await expect(staleReq).rejects.toMatchObject({ status: 401 });

        expect(logoutSpy).not.toHaveBeenCalled();
        expect(URL.revokeObjectURL).not.toHaveBeenCalled();
        expect(useAuthStore.getState().token).toBe("sess-u-2");
        expect(useAuthStore.getState().user?.id).toBe("user-u");
        expect(locationStub.href).toBe("http://localhost:3001/admin/shop-floor");

        const fetchProbe = vi.fn();
        globalThis.fetch = fetchProbe;
        await expect(getAssetImageUrl("asset-u2", "thumb")).resolves.toBe(
          cachedUUrl,
        );
        expect(fetchProbe).not.toHaveBeenCalled();
      },
    );

    it("T-07-03-c: late 401 from anonymous/logged-out request arriving AFTER a new login must NOT clear or log out the new user", async () => {
      // Started before login (token = null, user = null)
      expect(useAuthStore.getState().token).toBeNull();
      const deferredAnon = createDeferred<Response>();
      globalThis.fetch = vi.fn(() => deferredAnon.promise);

      const anonReq = apiFetch("/auth/me");
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);

      // User logs in while anonymous request is still in-flight
      useAuthStore
        .getState()
        .setAuth("sess-fresh", makeUser({ id: "u-fresh", fullName: "کاربر جدید" }));
      useKioskOperatorStore.getState().setOperatorSession({
        stationUserId: "u-fresh",
        operatorToken: "op-fresh",
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        operator: makeOperator({ employeeId: "emp-fresh" }),
      });
      const cachedUrl = await seedMediaCacheForActiveStation("asset-fresh");

      const logoutSpy = vi.spyOn(useAuthStore.getState(), "logout");
      const kioskClearSpy = vi.spyOn(useKioskOperatorStore.getState(), "clear");

      deferredAnon.resolve(
        jsonResponse({ error: "UNAUTHORIZED", message: "احراز هویت نشده" }, 401),
      );

      await expect(anonReq).rejects.toMatchObject({ status: 401 });

      expect(logoutSpy).not.toHaveBeenCalled();
      expect(kioskClearSpy).not.toHaveBeenCalled();
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
      expect(useAuthStore.getState().token).toBe("sess-fresh");
      expect(useAuthStore.getState().user?.id).toBe("u-fresh");
      expect(useKioskOperatorStore.getState().operatorToken).toBe("op-fresh");
      expect(locationStub.href).toBe("http://localhost:3001/admin/shop-floor");

      const fetchProbe = vi.fn();
      globalThis.fetch = fetchProbe;
      await expect(getAssetImageUrl("asset-fresh", "thumb")).resolves.toBe(
        cachedUrl,
      );
      expect(fetchProbe).not.toHaveBeenCalled();
    });

    it.each([
      {
        label: "genuine SESSION_REPLACED",
        response: () =>
          jsonResponse(
            { error: "SESSION_REPLACED", message: "نشست جایگزین شد" },
            401,
          ),
        expectedHref: "/login?reason=session",
      },
      {
        label: "genuine 401 without error code",
        response: () => new Response(null, { status: 401 }),
        expectedHref: "/login",
      },
    ])(
      "T-07-03-d ($label): genuine 401 on unchanged active station clears media cache, clears kiosk store, logs out, and redirects",
      async ({ response, expectedHref }) => {
        useAuthStore
          .getState()
          .setAuth("sess-active", makeUser({ id: "st-active" }));
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-active",
          operatorToken: "op-active",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: makeOperator(),
        });
        await seedMediaCacheForActiveStation("asset-active");

        globalThis.fetch = vi.fn().mockResolvedValueOnce(response());

        await expect(
          apiFetch("/wood-industry/workstations"),
        ).rejects.toMatchObject({ status: 401 });

        expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
        expect(useAuthStore.getState().token).toBeNull();
        expect(useAuthStore.getState().user).toBeNull();
        expect(useKioskOperatorStore.getState().operatorToken).toBeNull();
        expect(useKioskOperatorStore.getState().operator).toBeNull();
        expect(locationStub.href).toBe(expectedHref);
      },
    );
  });

  describe("NEW-07-01: late 401 INVALID_OPERATOR_TOKEN / OPERATOR_TOKEN_EXPIRED must not invalidate switched or renewed operator", () => {
    it.each([
      { code: "INVALID_OPERATOR_TOKEN" },
      { code: "OPERATOR_TOKEN_EXPIRED" },
    ])(
      "T-07-01-a ($code): late 401 from Operator A after Operator B started shift does NOT call markExpired or alter Operator B",
      async ({ code }) => {
        useAuthStore.getState().setAuth("sess-st1", makeUser({ id: "st-1" }));
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-1",
          operatorToken: "op-tok-a",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: makeOperator({ employeeId: "emp-a", fullName: "اپراتور الف" }),
        });

        const deferredA = createDeferred<Response>();
        globalThis.fetch = vi.fn(() => deferredA.promise);

        const reqA = apiFetch("/wood-industry/scan", {
          method: "POST",
          body: { barcode: "B1", stationCode: "SAW" },
        });
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);

        // Operator B starts shift before A's response returns
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-1",
          operatorToken: "op-tok-b",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: makeOperator({
            employeeId: "emp-b",
            personnelCode: "102",
            fullName: "اپراتور ب",
          }),
        });

        const markExpiredSpy = vi.spyOn(
          useKioskOperatorStore.getState(),
          "markExpired",
        );

        deferredA.resolve(
          jsonResponse({ error: code, message: "توکن اپراتور منقضی است" }, 401),
        );

        await expect(reqA).rejects.toMatchObject({ status: 401, code });

        expect(markExpiredSpy).not.toHaveBeenCalled();
        expect(useKioskOperatorStore.getState().operatorToken).toBe("op-tok-b");
        expect(useKioskOperatorStore.getState().operator?.employeeId).toBe("emp-b");
        expect(useKioskOperatorStore.getState().expiredOperator).toBeNull();
        expect(useAuthStore.getState().token).toBe("sess-st1");
      },
    );

    it.each([
      { code: "INVALID_OPERATOR_TOKEN" },
      { code: "OPERATOR_TOKEN_EXPIRED" },
    ])(
      "T-07-01-b ($code): late 401 from Operator A old shift after clear() & PIN re-entry (new kioskEpoch) does NOT expire new shift",
      async ({ code }) => {
        useAuthStore.getState().setAuth("sess-st1", makeUser({ id: "st-1" }));
        const opA = makeOperator({ employeeId: "emp-a", fullName: "اپراتور الف" });
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-1",
          operatorToken: "op-tok-a-shift1",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: opA,
        });

        const deferredShift1 = createDeferred<Response>();
        globalThis.fetch = vi.fn(() => deferredShift1.promise);

        const reqShift1 = apiFetch("/wood-industry/defects", {
          method: "POST",
          body: { title: "نقص تست" },
        });

        // Operator A ends shift and re-enters PIN for a fresh shift
        useKioskOperatorStore.getState().clear();
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-1",
          operatorToken: "op-tok-a-shift2",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: opA,
        });

        const markExpiredSpy = vi.spyOn(
          useKioskOperatorStore.getState(),
          "markExpired",
        );

        deferredShift1.resolve(
          jsonResponse({ error: code, message: "توکن شیفت قبلی باطل است" }, 401),
        );

        await expect(reqShift1).rejects.toMatchObject({ status: 401, code });

        expect(markExpiredSpy).not.toHaveBeenCalled();
        expect(useKioskOperatorStore.getState().operatorToken).toBe(
          "op-tok-a-shift2",
        );
        expect(useKioskOperatorStore.getState().operator?.employeeId).toBe("emp-a");
        expect(useKioskOperatorStore.getState().expiredOperator).toBeNull();
      },
    );

    it.each([
      { code: "INVALID_OPERATOR_TOKEN" },
      { code: "OPERATOR_TOKEN_EXPIRED" },
    ])(
      "T-07-01-c ($code): late 401 from Station 1 after station switch to Station 2 does NOT mark Station 2 operator expired",
      async ({ code }) => {
        useAuthStore.getState().setAuth("sess-st1", makeUser({ id: "st-1" }));
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-1",
          operatorToken: "op-tok-a",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: makeOperator({ employeeId: "emp-a" }),
        });

        const deferredOld = createDeferred<Response>();
        globalThis.fetch = vi.fn(() => deferredOld.promise);

        const reqSt1 = apiFetch("/wood-industry/scan", {
          method: "POST",
          body: { barcode: "B1", stationCode: "SAW" },
        });

        useAuthStore.getState().logout();
        useKioskOperatorStore.getState().clear();
        useAuthStore.getState().setAuth("sess-st2", makeUser({ id: "st-2" }));
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-2",
          operatorToken: "op-tok-c",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: makeOperator({ employeeId: "emp-c", fullName: "اپراتور ج" }),
        });

        const markExpiredSpy = vi.spyOn(
          useKioskOperatorStore.getState(),
          "markExpired",
        );

        deferredOld.resolve(
          jsonResponse({ error: code, message: "توکن منقضی" }, 401),
        );

        await expect(reqSt1).rejects.toMatchObject({ status: 401, code });

        expect(markExpiredSpy).not.toHaveBeenCalled();
        expect(useAuthStore.getState().user?.id).toBe("st-2");
        expect(useKioskOperatorStore.getState().operatorToken).toBe("op-tok-c");
        expect(useKioskOperatorStore.getState().expiredOperator).toBeNull();
      },
    );

    it.each([
      { order: "B_200_then_A_401" as const },
      { order: "A_401_then_B_200" as const },
    ])(
      "T-07-01-d ($order): concurrent requests for A and B with out-of-order responses keep B's session valid",
      async ({ order }) => {
        useAuthStore.getState().setAuth("sess-st1", makeUser({ id: "st-1" }));
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-1",
          operatorToken: "op-tok-a",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: makeOperator({ employeeId: "emp-a", fullName: "اپراتور الف" }),
        });

        const deferredA = createDeferred<Response>();
        const deferredB = createDeferred<Response>();
        let callIdx = 0;
        globalThis.fetch = vi.fn(() => {
          callIdx += 1;
          return callIdx === 1 ? deferredA.promise : deferredB.promise;
        });

        const reqA = apiFetch<{ ok: boolean }>("/wood-industry/scan", {
          method: "POST",
          body: { barcode: "A-1", stationCode: "SAW" },
        });

        // Switch to Operator B and issue concurrent reqB
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-1",
          operatorToken: "op-tok-b",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: makeOperator({ employeeId: "emp-b", fullName: "اپراتور ب" }),
        });

        const reqB = apiFetch<{ ok: boolean }>("/wood-industry/scan", {
          method: "POST",
          body: { barcode: "B-1", stationCode: "SAW" },
        });

        expect(globalThis.fetch).toHaveBeenCalledTimes(2);

        if (order === "B_200_then_A_401") {
          deferredB.resolve(jsonResponse({ ok: true }, 200));
          await expect(reqB).resolves.toEqual({ ok: true });

          deferredA.resolve(
            jsonResponse(
              { error: "INVALID_OPERATOR_TOKEN", message: "توکن نامعتبر" },
              401,
            ),
          );
          await expect(reqA).rejects.toMatchObject({
            status: 401,
            code: "INVALID_OPERATOR_TOKEN",
          });
        } else {
          deferredA.resolve(
            jsonResponse(
              { error: "OPERATOR_TOKEN_EXPIRED", message: "توکن منقضی" },
              401,
            ),
          );
          await expect(reqA).rejects.toMatchObject({
            status: 401,
            code: "OPERATOR_TOKEN_EXPIRED",
          });

          deferredB.resolve(jsonResponse({ ok: true }, 200));
          await expect(reqB).resolves.toEqual({ ok: true });
        }

        expect(useKioskOperatorStore.getState().operatorToken).toBe("op-tok-b");
        expect(useKioskOperatorStore.getState().operator?.employeeId).toBe("emp-b");
        expect(useKioskOperatorStore.getState().expiredOperator).toBeNull();
      },
    );

    it.each([
      { code: "INVALID_OPERATOR_TOKEN" },
      { code: "OPERATOR_TOKEN_EXPIRED" },
    ])(
      "T-07-01-e ($code): genuine 401 on CURRENT unchanged operator token still calls markExpired(reqStationUserId) while keeping station logged in",
      async ({ code }) => {
        useAuthStore.getState().setAuth("sess-st1", makeUser({ id: "st-1" }));
        const opA = makeOperator({ employeeId: "emp-a", fullName: "اپراتور الف" });
        useKioskOperatorStore.getState().setOperatorSession({
          stationUserId: "st-1",
          operatorToken: "op-tok-a",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          operator: opA,
        });

        const markExpiredSpy = vi.spyOn(
          useKioskOperatorStore.getState(),
          "markExpired",
        );

        globalThis.fetch = vi.fn().mockResolvedValueOnce(
          jsonResponse({ error: code, message: "توکن اپراتور منقضی" }, 401),
        );

        await expect(
          apiFetch("/wood-industry/scan", {
            method: "POST",
            body: { barcode: "A-GEN", stationCode: "SAW" },
          }),
        ).rejects.toMatchObject({ status: 401, code });

        expect(markExpiredSpy).toHaveBeenCalledTimes(1);
        expect(markExpiredSpy).toHaveBeenCalledWith("st-1");
        expect(useKioskOperatorStore.getState().operatorToken).toBeNull();
        expect(useKioskOperatorStore.getState().operator).toBeNull();
        expect(useKioskOperatorStore.getState().expiredOperator?.employeeId).toBe(
          "emp-a",
        );
        expect(useAuthStore.getState().token).toBe("sess-st1");
      },
    );
  });
});
