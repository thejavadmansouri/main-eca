import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const navMocks = vi.hoisted(() => ({
  pathname: "/admin/wood-industry",
  tab: "tools" as string | null,
  routes: {} as Record<string, { count: number; urgentCount: number; items: unknown[] }>,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navMocks.pathname,
  useSearchParams: () => ({
    get: (k: string) => (k === "tab" ? navMocks.tab : null),
  }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/hooks/use-sidebar-notifications", () => ({
  useSidebarNotifications: () => ({
    data: {
      generatedAt: "2026-12-12T10:00:00.000Z",
      totalCount: Object.values(navMocks.routes).reduce((s, r) => s + r.count, 0),
      routes: navMocks.routes,
    },
  }),
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: unknown) => unknown) =>
    selector({
      user: {
        id: "u1",
        username: "admin",
        fullName: "مدیر کل",
        role: "ADMIN",
        canManageSite: true,
        permissions: ["*"],
      },
      logout: vi.fn(),
    }),
}));

vi.mock("@/lib/installation-modules", () => ({
  licensedNavigation: <T,>(sections: T) => sections,
  useInstallationModules: () => ({ data: { modules: null } }),
}));

vi.mock("@/lib/realtime-store", () => ({
  useRealtimeStore: (selector: (s: { status: "up" | "connecting" | "down" }) => unknown) =>
    selector({ status: "up" }),
}));

vi.mock("@/lib/api", () => ({
  getMySidebarConfig: vi.fn().mockResolvedValue({ config: null }),
  saveMySidebarConfig: vi.fn().mockResolvedValue({ config: null }),
}));

import { AdminSidebar } from "./admin-sidebar";
import {
  createEmptySidebarCustomization,
  writeSidebarCustomization,
} from "@/lib/sidebar-config";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  navMocks.routes = {};
});

describe("AdminSidebar (R1/R3/R4 navigation invariants)", () => {
  it("highlights /admin/wood-industry?tab=tools directly instead of collapsing into contracts, and omits search bar & removed routes", () => {
    navMocks.pathname = "/admin/wood-industry";
    navMocks.tab = "tools";

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <AdminSidebar collapsed={false} />
      </QueryClientProvider>,
    );

    const toolsLink = screen.getByRole("link", { name: "ابزارآلات و دارایی‌ها" });
    const woodLink = screen.getByRole("link", { name: "کارگاه چوب و پروژه‌ها" });
    expect(toolsLink.getAttribute("href")).toBe("/admin/wood-industry?tab=tools");
    expect(toolsLink.getAttribute("aria-current")).toBe("page");
    expect(woodLink.getAttribute("aria-current")).toBeNull();

    // No duplicate Cmd+K search bar inside sidebar
    expect(container.textContent).not.toContain("جستجو در کاردو");

    // Zero removed routes in rendered links
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) =>
      a.getAttribute("href"),
    );
    expect(hrefs).not.toContain("/admin/repairs");
    expect(hrefs).not.toContain("/admin/site-products");
    expect(hrefs).not.toContain("/admin/product-images");
  });

  it("renders larger bold section headers and rolled-up numeric notification counters for sections, sub-menus, and nested groups", () => {
    navMocks.pathname = "/admin/wood-industry";
    navMocks.tab = null;
    navMocks.routes = {
      "/admin/crm": { count: 5, urgentCount: 0, items: [] },
      "/admin/customers": { count: 10, urgentCount: 0, items: [] },
      "/admin/wood-industry": { count: 5, urgentCount: 0, items: [] },
      "/admin/wood-industry/station": { count: 5, urgentCount: 1, items: [] },
      "/admin/inventory?tab=operations": { count: 3, urgentCount: 0, items: [] },
      "/admin/inventory-count": { count: 4, urgentCount: 1, items: [] },
    };

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AdminSidebar collapsed={false} />
      </QueryClientProvider>,
    );

    // سربرگ‌ها بزرگ‌تر و بولدتر شده باشند
    const salesHeaderLabel = screen.getByText("فروش و مشتریان");
    expect(salesHeaderLabel.className).toContain("text-[13.5px]");
    expect(salesHeaderLabel.className).toContain("font-bold");

    // جمع اعلان‌های سرگروه «فروش و مشتریان» حتی وقتی بسته است (۵ + ۱۰ = ۱۵)
    expect(screen.getByTestId("section-badge-فروش و مشتریان").textContent).toBe("۱۵");

    // کارگاه و تولید باز است: هم جمع کل (۱۰) و هم شمارنده هر زیرمنو (۵ و ۵) دیده می‌شود
    expect(screen.getByTestId("section-badge-کارگاه و تولید").textContent).toBe("۱۰");
    expect(screen.getByTestId("nav-badge-/admin/wood-industry").textContent).toBe("۵");
    expect(screen.getByTestId("nav-badge-/admin/wood-industry/station").textContent).toBe("۵");

    // باز کردن بخش «انبار و لجستیک» و گروه تو در توی «عملیات و انبارگردانی»
    expect(screen.getByTestId("section-badge-انبار و لجستیک").textContent).toBe("۷");
    fireEvent.click(screen.getByRole("button", { name: /انبار و لجستیک/ }));

    const opsGroupBadge = screen.getByTestId("nav-group-badge-عملیات و انبارگردانی");
    expect(opsGroupBadge.textContent).toBe("۷");
    fireEvent.click(screen.getByRole("button", { name: /عملیات و انبارگردانی/ }));
    expect(screen.getByTestId("nav-badge-/admin/inventory?tab=operations").textContent).toBe("۳");
    expect(screen.getByTestId("nav-badge-/admin/inventory-count").textContent).toBe("۴");
  });

  it("shows rolled-up badges and opens section flyout popovers when the sidebar is collapsed", () => {
    navMocks.pathname = "/admin/wood-industry";
    navMocks.tab = null;
    navMocks.routes = {
      "/admin/wood-industry": { count: 4, urgentCount: 1, items: [] },
    };

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AdminSidebar collapsed={true} />
      </QueryClientProvider>,
    );

    expect(screen.getByTestId("section-badge-کارگاه و تولید").textContent).toBe("۴");
    fireEvent.click(screen.getByRole("button", { name: "کارگاه و تولید" }));
    expect(screen.getByTestId("nav-badge-/admin/wood-industry").textContent).toBe("۴");
  });

  it("supports workspace mode switching, alert-only filter, personal pinned favorites, multi-open accordion, and live-status footer", () => {
    navMocks.pathname = "/admin/wood-industry";
    navMocks.tab = null;
    navMocks.routes = {
      "/admin/wood-industry": { count: 4, urgentCount: 1, items: [] },
      "/admin/inventory-count": { count: 2, urgentCount: 0, items: [] },
    };

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AdminSidebar collapsed={false} />
      </QueryClientProvider>,
    );

    // Live-status footer replaces duplicate profile/logout footer
    expect(screen.getByText("اتصال زنده")).toBeTruthy();
    expect(screen.queryByText("خروج از حساب")).toBeNull();

    // Workspace mode switcher ("کارگاه" hides مالی و خزانه‌داری, "جامع" restores it)
    fireEvent.click(screen.getByRole("tab", { name: "کارگاه" }));
    expect(screen.queryByRole("button", { name: /مالی و خزانه‌داری/ })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "جامع" }));
    expect(screen.getByRole("button", { name: /مالی و خزانه‌داری/ })).toBeTruthy();

    // Pinning / unpinning personal favorites
    fireEvent.click(screen.getByRole("button", { name: "سنجاق کردن کارگاه چوب و پروژه‌ها" }));
    expect(screen.getByTestId("sidebar-pinned-favorites")).toBeTruthy();
    fireEvent.click(
      screen.getAllByRole("button", { name: "حذف سنجاق کارگاه چوب و پروژه‌ها" })[0],
    );
    expect(screen.queryByTestId("sidebar-pinned-favorites")).toBeNull();

    // Smart multi-open accordion (max 2 open non-pinned sections) + active dot on close
    fireEvent.click(screen.getByRole("button", { name: /انبار و لجستیک/ }));
    expect(screen.getByText("کارگاه چوب و پروژه‌ها")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /مالی و خزانه‌داری/ }));
    expect(screen.queryByText("کارگاه چوب و پروژه‌ها")).toBeNull();
    expect(screen.getByTestId("section-active-dot-کارگاه و تولید")).toBeTruthy();

    // Alert-only filter pill
    fireEvent.click(screen.getByRole("button", { name: /فقط اعلان‌دارها/ }));
    expect(screen.queryByRole("button", { name: /مالی و خزانه‌داری/ })).toBeNull();
    expect(screen.getByRole("button", { name: /کارگاه و تولید/ })).toBeTruthy();
  });

  it("applies per-user sidebar customization (hide/rename/custom section) and exposes the settings gear button", () => {
    navMocks.pathname = "/admin/wood-industry";
    navMocks.tab = null;

    writeSidebarCustomization(
      "u1",
      {
        ...createEmptySidebarCustomization(),
        hiddenSections: ["hr"],
        hiddenItems: ["/admin/wood-industry?tab=tools"],
        sectionTitles: { workshop: "تولید اختصاصی من" },
        itemTitles: { "/admin/wood-industry": "پروژه‌های فوری چوب" },
        customSections: [
          { id: "custom:fav", title: "میانبرهای روزمره", icon: "star", color: "blue" },
        ],
        itemSectionOverrides: { "/admin/crm": "custom:fav" },
      },
      false,
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AdminSidebar collapsed={false} />
      </QueryClientProvider>,
    );

    // دکمه چرخ‌دنده شخصی‌سازی منو در پایین سایدبار
    const gearLink = screen.getByTestId("sidebar-customize-button");
    expect(gearLink.getAttribute("href")).toBe("/admin/settings?tab=sidebar");

    // بخش مخفی‌شده دیگر در سایدبار نیست
    expect(screen.queryByRole("button", { name: /منابع انسانی/ })).toBeNull();
    // بخش و زیرمنوی تغییرنام‌یافته با نام جدید دیده می‌شود
    expect(screen.getByText("تولید اختصاصی من")).toBeTruthy();
    expect(screen.getByRole("link", { name: "پروژه‌های فوری چوب" })).toBeTruthy();
    // زیرمنوی حذف‌شده در سایدبار دیده نمی‌شود
    expect(screen.queryByRole("link", { name: "ابزارآلات و دارایی‌ها" })).toBeNull();
    // گروه سفارشی کاربر نمایش داده می‌شود و آیتم منتقل‌شده داخلش است
    fireEvent.click(screen.getByRole("button", { name: /میانبرهای روزمره/ }));
    expect(screen.getByRole("link", { name: "فرصت‌های فروش و پیگیری مشتری" })).toBeTruthy();
  });
});
