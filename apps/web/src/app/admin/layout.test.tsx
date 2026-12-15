import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { User } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  pathname: "/admin/wood-industry",
  token: "jwt-token" as string | null,
  user: null as User | null,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ replace: mocks.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: { token: string | null; user: User | null }) => unknown) =>
    selector({ token: mocks.token, user: mocks.user }),
}));

vi.mock("@/lib/installation-modules", () => ({
  licensedPage: () => true,
  useInstallationModules: () => ({ data: { modules: null }, isLoading: false, isError: false }),
}));

vi.mock("@/components/layout/admin-sidebar", () => ({
  AdminSidebar: () => <div data-testid="admin-sidebar" />,
}));

vi.mock("@/components/layout/admin-topbar", () => ({
  AdminTopbar: () => <div data-testid="admin-topbar" />,
}));

vi.mock("@/components/layout/section-notifications-banner", () => ({
  SectionNotificationsBanner: () => null,
}));

vi.mock("@/components/connection-banner", () => ({
  ConnectionBanner: () => null,
}));

vi.mock("@/app/admin/pos/_lib/carts-context", () => ({
  CartsProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import AdminLayout from "./layout";

describe("AdminLayout guard (BUG-06 & STAB-04)", () => {
  beforeEach(() => {
    mocks.replace.mockReset();
    mocks.pathname = "/admin/wood-industry";
    mocks.token = "jwt-token";
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it("redirects STAFF with empty permissions and canManageSite=false to /worker and does not render children", () => {
    mocks.user = {
      id: "u-staff",
      username: "worker1",
      fullName: "کارگر",
      role: "STAFF",
      canManageSite: false,
      permissions: [],
    };

    render(
      <AdminLayout>
        <div data-testid="admin-child">محتوای کارگاه</div>
      </AdminLayout>,
    );

    expect(mocks.replace).toHaveBeenCalledWith("/worker");
    expect(screen.queryByTestId("admin-child")).toBeNull();
    expect(screen.queryByTestId("admin-sidebar")).toBeNull();
  });

  it("STAB-04 مجاز: allows regular STAFF onto /admin/inbox, /admin/notifications, /admin/chat, and /admin/profile without admin sidebar or topbar", () => {
    mocks.user = {
      id: "u-staff",
      username: "worker1",
      fullName: "کارگر",
      role: "STAFF",
      canManageSite: false,
      permissions: [],
    };

    for (const allowedPath of [
      "/admin/inbox",
      "/admin/notifications",
      "/admin/chat",
      "/admin/profile",
    ]) {
      mocks.replace.mockReset();
      mocks.pathname = allowedPath;

      render(
        <AdminLayout>
          <div data-testid="self-service-child">محتوای مجاز</div>
        </AdminLayout>,
      );

      expect(mocks.replace).not.toHaveBeenCalled();
      expect(screen.getByTestId("self-service-child")).toBeTruthy();
      expect(screen.queryByTestId("admin-sidebar-aside")).toBeNull();
      expect(screen.queryByTestId("admin-topbar")).toBeNull();
      cleanup();
    }
  });

  it("STAB-04 غیرمجاز: still blocks regular STAFF on /admin, /admin/users, /admin/hr, /admin/treasury, and /admin/reports", () => {
    mocks.user = {
      id: "u-staff",
      username: "worker1",
      fullName: "کارگر",
      role: "STAFF",
      canManageSite: false,
      permissions: [],
    };

    for (const blockedPath of [
      "/admin",
      "/admin/users",
      "/admin/hr",
      "/admin/treasury",
      "/admin/reports",
    ]) {
      mocks.replace.mockReset();
      mocks.pathname = blockedPath;

      render(
        <AdminLayout>
          <div data-testid="secret-admin-child">محتوای مدیریتی</div>
        </AdminLayout>,
      );

      expect(mocks.replace).toHaveBeenCalledWith("/worker");
      expect(screen.queryByTestId("secret-admin-child")).toBeNull();
      cleanup();
    }
  });

  it("allows STAFF when canManageSite is true", () => {
    mocks.user = {
      id: "u-staff-site",
      username: "site-staff",
      fullName: "مسئول سایت",
      role: "STAFF",
      canManageSite: true,
      permissions: [],
    };

    render(
      <AdminLayout>
        <div data-testid="admin-child">محتوای مجاز</div>
      </AdminLayout>,
    );

    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.getByTestId("admin-child")).toBeTruthy();
  });

  it("allows STAFF when explicit permissions are granted", () => {
    mocks.user = {
      id: "u-staff-perm",
      username: "wh-staff",
      fullName: "انباردار",
      role: "STAFF",
      canManageSite: false,
      permissions: ["inventory:view"],
    };

    render(
      <AdminLayout>
        <div data-testid="admin-child">محتوای مجاز</div>
      </AdminLayout>,
    );

    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.getByTestId("admin-child")).toBeTruthy();
  });

  it("keeps ADMIN and MANAGER behavior unchanged", () => {
    for (const role of ["ADMIN", "MANAGER"] as const) {
      mocks.replace.mockReset();
      mocks.user = {
        id: `u-${role}`,
        username: role.toLowerCase(),
        fullName: role,
        role,
        canManageSite: false,
        permissions: [],
      };

      render(
        <AdminLayout>
          <div data-testid="admin-child">پنل {role}</div>
        </AdminLayout>,
      );

      expect(mocks.replace).not.toHaveBeenCalled();
      expect(screen.getByTestId("admin-child")).toBeTruthy();
      cleanup();
    }
  });

  it("redirects unauthenticated users to /login", () => {
    mocks.token = null;
    mocks.user = null;

    render(
      <AdminLayout>
        <div data-testid="admin-child">محتوا</div>
      </AdminLayout>,
    );

    expect(mocks.replace).toHaveBeenCalledWith("/login");
    expect(screen.queryByTestId("admin-child")).toBeNull();
  });
});

describe("AdminLayout resizable sidebar", () => {
  beforeEach(() => {
    mocks.replace.mockReset();
    mocks.pathname = "/admin/wood-industry";
    mocks.token = "jwt-token";
    mocks.user = {
      id: "u-admin",
      username: "admin",
      fullName: "مدیر",
      role: "ADMIN",
      canManageSite: true,
      permissions: ["*"],
    };
    Object.defineProperty(window, "innerWidth", {
      value: 1440,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it("uses 296px default expanded width and exposes accessible resize separator bounds", () => {
    render(
      <AdminLayout>
        <div>محتوا</div>
      </AdminLayout>,
    );

    const aside = screen.getByTestId("admin-sidebar-aside");
    const handle = screen.getByTestId("sidebar-resize-handle");

    expect(aside.style.width).toBe("296px");
    expect(handle.getAttribute("role")).toBe("separator");
    expect(handle.getAttribute("aria-valuemin")).toBe("240");
    expect(handle.getAttribute("aria-valuemax")).toBe("420");
    expect(handle.getAttribute("aria-valuenow")).toBe("296");
  });

  it("widens on pointer drag left, clamps between 240px and 420px, and persists to localStorage", () => {
    render(
      <AdminLayout>
        <div>محتوا</div>
      </AdminLayout>,
    );

    const aside = screen.getByTestId("admin-sidebar-aside");
    const handle = screen.getByTestId("sidebar-resize-handle");

    // Drag left by 80px -> 296 + 80 = 376px
    fireEvent.pointerDown(handle, { clientX: 1000, button: 0 });
    fireEvent.pointerMove(window, { clientX: 920 });
    expect(aside.style.width).toBe("376px");
    fireEvent.pointerUp(window);
    expect(window.localStorage.getItem("kardo:sidebar-width")).toBe("376");

    // Drag far left -> clamps to 420px
    fireEvent.pointerDown(handle, { clientX: 1000, button: 0 });
    fireEvent.pointerMove(window, { clientX: 700 });
    fireEvent.pointerUp(window);
    expect(aside.style.width).toBe("420px");
    expect(window.localStorage.getItem("kardo:sidebar-width")).toBe("420");

    // Drag far right -> clamps to 240px
    fireEvent.pointerDown(handle, { clientX: 1000, button: 0 });
    fireEvent.pointerMove(window, { clientX: 1300 });
    fireEvent.pointerUp(window);
    expect(aside.style.width).toBe("240px");
    expect(window.localStorage.getItem("kardo:sidebar-width")).toBe("240");
  });

  it("resets width to default 296px on double-click and supports keyboard resizing", () => {
    window.localStorage.setItem("kardo:sidebar-width", "380");
    render(
      <AdminLayout>
        <div>محتوا</div>
      </AdminLayout>,
    );

    const aside = screen.getByTestId("admin-sidebar-aside");
    const handle = screen.getByTestId("sidebar-resize-handle");

    expect(aside.style.width).toBe("380px");

    fireEvent.doubleClick(handle);
    expect(aside.style.width).toBe("296px");
    expect(window.localStorage.getItem("kardo:sidebar-width")).toBe("296");

    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(aside.style.width).toBe("312px");

    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(aside.style.width).toBe("296px");

    fireEvent.keyDown(handle, { key: "Home" });
    expect(aside.style.width).toBe("240px");

    fireEvent.keyDown(handle, { key: "End" });
    expect(aside.style.width).toBe("420px");
    expect(window.localStorage.getItem("kardo:sidebar-width")).toBe("420");
  });

  it("clamps oversized stored width and hides handle with 72px width when collapsed via Ctrl+B", () => {
    window.localStorage.setItem("kardo:sidebar-width", "900");
    render(
      <AdminLayout>
        <div>محتوا</div>
      </AdminLayout>,
    );

    const aside = screen.getByTestId("admin-sidebar-aside");
    expect(aside.style.width).toBe("420px");
    expect(screen.getByTestId("sidebar-resize-handle")).toBeTruthy();

    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(aside.style.width).toBe("72px");
    expect(screen.queryByTestId("sidebar-resize-handle")).toBeNull();

    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(aside.style.width).toBe("420px");
    expect(screen.getByTestId("sidebar-resize-handle")).toBeTruthy();
  });
});
