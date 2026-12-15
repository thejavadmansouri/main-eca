import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SectionNotificationsBanner } from "./section-notifications-banner";

const navMocks = vi.hoisted(() => ({
  pathname: "/admin/crm",
  tab: null as string | null,
  routes: {} as Record<
    string,
    {
      count: number;
      urgentCount: number;
      systemCount?: number;
      items: Array<{
        id: string;
        title: string;
        reason: string;
        severity: "URGENT" | "WARNING" | "TASK" | "INFO";
        source: "staff" | "system";
        createdAt?: string | null;
        linkUrl?: string | null;
        notificationId?: string;
        sourceLabel?: string;
      }>;
    }
  >,
}));

const apiMocks = vi.hoisted(() => ({
  markNotificationAsRead: vi.fn(),
  dismissSidebarAlerts: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navMocks.pathname,
  useSearchParams: () => ({
    get: (k: string) => (k === "tab" ? navMocks.tab : null),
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
    }),
}));

vi.mock("@/lib/installation-modules", () => ({
  licensedNavigation: <T,>(sections: T) => sections,
  useInstallationModules: () => ({ data: { modules: null } }),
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

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/lib/api", () => apiMocks);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navMocks.pathname = "/admin/crm";
  navMocks.tab = null;
  navMocks.routes = {};
});

describe("SectionNotificationsBanner", () => {
  it("در صورت نبود اعلان برای بخش فعلی هیچ بنری نمایش نمی‌دهد", () => {
    navMocks.routes = {};
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <SectionNotificationsBanner />
      </QueryClientProvider>,
    );
    expect(container.firstChild).toBeNull();
  });

  it("به‌صورت پیش‌فرض نوار باریک و جمع‌شده نشان می‌دهد و امکان پاک کردن اعلان‌های سیستمی و پرسنلی را می‌دهد", async () => {
    apiMocks.markNotificationAsRead.mockResolvedValue({ count: 1 });
    apiMocks.dismissSidebarAlerts.mockResolvedValue({ dismissed: true, scope: "route" });

    navMocks.pathname = "/admin/inventory-count";
    navMocks.routes = {
      "/admin/inventory-count": {
        count: 26,
        urgentCount: 1,
        systemCount: 25,
        items: [
          {
            id: "inv-count:ic-1",
            title: "انبارگردانی باز: قفسه A1",
            reason: "شمارش انبارگردانی برای قفسه A1 هنوز تکمیل نشده است.",
            severity: "URGENT",
            source: "system",
            createdAt: "2026-12-12T08:00:00.000Z",
            linkUrl: "/admin/inventory-count/ic-1",
            sourceLabel: "انبارگردانی",
          },
          {
            id: "staff:n-1",
            notificationId: "n-1",
            title: "تأکید سرپرست انبار",
            reason: "لطفاً امروز شمارش این قفسه را ببندید.",
            severity: "TASK",
            source: "staff",
            createdAt: "2026-12-12T09:00:00.000Z",
            linkUrl: "/admin/inventory-count",
            sourceLabel: "مدیر کل",
          },
        ],
      },
    };

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

    render(
      <QueryClientProvider client={qc}>
        <SectionNotificationsBanner />
      </QueryClientProvider>,
    );

    const toggleBtn = screen.getByRole("button", { name: /۲۶ اعلان/ });
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("۱ فوری")).toBeTruthy();

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("true");

    // پاک کردن اعلان سیستمی به‌صورت تکی
    fireEvent.click(screen.getByRole("button", { name: "پاک کردن" }));
    await waitFor(() =>
      expect(apiMocks.dismissSidebarAlerts).toHaveBeenCalledWith({
        alertIds: ["inv-count:ic-1"],
      }),
    );
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["sidebar-notifications"] });

    // خواندن اعلان پرسنلی به‌صورت تکی
    fireEvent.click(screen.getByRole("button", { name: "خوانده شد" }));
    await waitFor(() =>
      expect(apiMocks.markNotificationAsRead).toHaveBeenCalledWith("n-1", expect.anything()),
    );

    // پاک کردن کل اعلان‌های بخش انبارگردانی
    fireEvent.click(screen.getByRole("button", { name: "پاک کردن همه" }));
    await waitFor(() =>
      expect(apiMocks.dismissSidebarAlerts).toHaveBeenCalledWith({
        route: "/admin/inventory-count",
      }),
    );
  });
});
