import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import NotificationsCenterPage from "./page";

const api = vi.hoisted(() => ({
  getMyNotificationsPaged: vi.fn(),
  getNotificationPreferences: vi.fn(),
  getSidebarNotifications: vi.fn(),
  dismissSidebarAlerts: vi.fn(),
  restoreSidebarAlerts: vi.fn(),
  listGloballyHiddenSystemAlerts: vi.fn(),
  hideSystemAlertGlobally: vi.fn(),
  restoreSystemAlertGlobally: vi.fn(),
  updateNotificationPreferences: vi.fn(),
  markAllNotificationsAsRead: vi.fn(),
  markNotificationAsRead: vi.fn(),
  markNotificationAsUnread: vi.fn(),
  bulkUpdateNotificationsRead: vi.fn(),
  deleteNotification: vi.fn(),
  bulkDeleteNotifications: vi.fn(),
  clearNotifications: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  user: {
    id: "mgr-1",
    role: "MANAGER",
    permissions: [] as string[],
    fullName: "مدیر",
  },
}));

let mockSearchParams = "tab=preferences";

vi.mock("@/lib/api", () => api);
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: typeof authState) => unknown) => selector(authState),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/notifications",
  useSearchParams: () => new URLSearchParams(mockSearchParams),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mockSearchParams = "tab=preferences";
});

describe("NotificationsCenterPage Preferences", () => {
  it("renders granular Switch controls and persists preference toggles", async () => {
    api.getMyNotificationsPaged.mockResolvedValue({
      items: [],
      total: 0,
      unread: 0,
      totalAll: 0,
      limit: 20,
      offset: 0,
    });
    api.getSidebarNotifications.mockResolvedValue({
      generatedAt: "2026-12-12T10:00:00.000Z",
      totalCount: 0,
      dismissedCount: 0,
      routes: {},
    });
    api.getNotificationPreferences.mockResolvedValue({
      id: "pref-1",
      userId: "u-1",
      inAppEnabled: true,
      soundEnabled: true,
      browserPushEnabled: false,
      smsAlertsEnabled: false,
      mutedTypes: ["INFO"],
      updatedAt: new Date().toISOString(),
    });
    api.updateNotificationPreferences.mockResolvedValue({
      id: "pref-1",
      userId: "u-1",
      inAppEnabled: true,
      soundEnabled: false,
      browserPushEnabled: false,
      smsAlertsEnabled: false,
      mutedTypes: ["INFO"],
      updatedAt: new Date().toISOString(),
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NotificationsCenterPage />
      </QueryClientProvider>,
    );

    const soundSwitch = await screen.findByRole("switch", {
      name: "پخش صدای هشدار",
    });
    expect(soundSwitch.getAttribute("data-state")).toBe("checked");

    const infoSwitch = screen.getByRole("switch", {
      name: "دریافت اعلان اطلاع‌رسانی",
    });
    expect(infoSwitch.getAttribute("data-state")).toBe("unchecked");

    fireEvent.click(soundSwitch);

    await waitFor(() =>
      expect(api.updateNotificationPreferences).toHaveBeenCalledWith(
        { soundEnabled: false },
        expect.anything(),
      ),
    );
  });
});

describe("NotificationsCenterPage Management", () => {
  it("supports selecting notifications, bulk deleting, and clearing all", async () => {
    mockSearchParams = "";
    api.getMyNotificationsPaged.mockResolvedValue({
      items: [
        {
          id: "n-1",
          title: "هشدار کسری چوب",
          message: "موجودی ام‌دی‌اف کم است",
          type: "URGENT",
          isRead: false,
          createdAt: "2026-12-10T10:00:00.000Z",
          sender: { fullName: "مدیر تولید" },
        },
        {
          id: "n-2",
          title: "اطلاعیه جلسه",
          message: "جلسه هفتگی ساعت ۱۰",
          type: "ANNOUNCEMENT",
          isRead: true,
          createdAt: "2026-12-09T10:00:00.000Z",
          sender: { fullName: "مدیریت" },
        },
      ],
      total: 2,
      unread: 1,
      totalAll: 2,
      limit: 20,
      offset: 0,
    });
    api.bulkDeleteNotifications.mockResolvedValue({ deleted: 1 });
    api.clearNotifications.mockResolvedValue({ deleted: 2 });
    api.getSidebarNotifications.mockResolvedValue({
      generatedAt: "2026-12-12T10:00:00.000Z",
      totalCount: 0,
      dismissedCount: 0,
      routes: {},
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NotificationsCenterPage />
      </QueryClientProvider>,
    );

    const firstCheckbox = await screen.findByRole("checkbox", {
      name: "انتخاب اعلان هشدار کسری چوب",
    });
    fireEvent.click(firstCheckbox);

    const bulkDeleteBtn = await screen.findByRole("button", { name: "حذف انتخاب‌شده‌ها" });
    fireEvent.click(bulkDeleteBtn);

    const confirmBtn = await screen.findByRole("button", { name: "تأیید و حذف" });
    fireEvent.click(confirmBtn);

    await waitFor(() =>
      expect(api.bulkDeleteNotifications).toHaveBeenCalledWith(["n-1"], expect.anything()),
    );

    const clearAllBtn = screen.getByRole("button", { name: "پاک کردن همه" });
    fireEvent.click(clearAllBtn);

    const confirmClearBtn = await screen.findByRole("button", { name: "تأیید و حذف" });
    fireEvent.click(confirmClearBtn);

    await waitFor(() =>
      expect(api.clearNotifications).toHaveBeenCalledWith({}, expect.anything()),
    );
  });
});

describe("NotificationsCenterPage Section Alerts Management", () => {
  it("اعلان‌های بخش‌ها مانند انبارگردانی را نمایش می‌دهد و امکان پاک‌کردن و بازگردانی را فراهم می‌کند", async () => {
    mockSearchParams = "tab=sections";
    api.getMyNotificationsPaged.mockResolvedValue({
      items: [],
      total: 0,
      unread: 0,
      totalAll: 0,
      limit: 20,
      offset: 0,
    });
    api.getSidebarNotifications.mockResolvedValue({
      generatedAt: "2026-12-12T10:00:00.000Z",
      totalCount: 26,
      dismissedCount: 1,
      routes: {
        "/admin/inventory-count": {
          count: 26,
          urgentCount: 0,
          systemCount: 26,
          items: [
            {
              id: "inv-count:ic-1",
              title: "انبارگردانی باز: قفسه A1",
              reason: "شمارش انبارگردانی برای قفسه A1 هنوز تکمیل نشده است.",
              severity: "TASK",
              source: "system",
              createdAt: "2026-12-12T08:00:00.000Z",
              linkUrl: "/admin/inventory-count/ic-1",
            },
          ],
        },
      },
    });
    api.dismissSidebarAlerts.mockResolvedValue({ dismissed: true, scope: "route" });
    api.restoreSidebarAlerts.mockResolvedValue({ restored: 1 });
    api.listGloballyHiddenSystemAlerts.mockResolvedValue({
      items: [
        {
          id: "gh-1",
          alertKey: "shortage:s-1",
          scope: "GLOBAL",
          title: "کسری کالا: ورق سفید",
          status: "HIDDEN",
          reason: "سفارش تأمین ثبت شد",
          hiddenAt: "2026-12-15T08:00:00.000Z",
          actor: { id: "mgr-1", fullName: "مدیر", username: "mgr" },
        },
      ],
      total: 1,
    });
    api.hideSystemAlertGlobally.mockResolvedValue({
      id: "gh-2",
      alertKey: "inv-count:ic-1",
      status: "HIDDEN",
    });
    api.restoreSystemAlertGlobally.mockResolvedValue({
      id: "gh-1",
      alertKey: "shortage:s-1",
      status: "ACTIVE",
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NotificationsCenterPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("۲۶ اعلان فعال در ۱ بخش")).toBeTruthy();
    expect(screen.getByText("انبارگردانی باز: قفسه A1")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "پاک کردن همهٔ این بخش" }));
    await waitFor(() =>
      expect(api.dismissSidebarAlerts).toHaveBeenCalledWith(
        { route: "/admin/inventory-count" },
        expect.anything(),
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "بازگردانی هشدارهای پاک‌شده" }));
    await waitFor(() =>
      expect(api.restoreSidebarAlerts).toHaveBeenCalled(),
    );

    // پنهان‌سازی سراسری هشدار محاسبه‌شده و بازگردانی سراسری
    fireEvent.click(screen.getByRole("button", { name: "پنهان سراسری" }));
    const reasonInput = await screen.findByLabelText(/دلیل پنهان‌سازی/);
    fireEvent.change(reasonInput, { target: { value: "پیگیری انجام شد" } });
    fireEvent.click(screen.getByRole("button", { name: "تأیید پنهان‌سازی سراسری" }));
    await waitFor(() =>
      expect(api.hideSystemAlertGlobally).toHaveBeenCalledWith(
        expect.objectContaining({
          alertKey: "inv-count:ic-1",
          route: "/admin/inventory-count",
          reason: "پیگیری انجام شد",
        }),
        expect.anything(),
      ),
    );

    expect(await screen.findByText("کسری کالا: ورق سفید")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "بازگردانی سراسری" }));
    await waitFor(() =>
      expect(api.restoreSystemAlertGlobally).toHaveBeenCalledWith(
        { alertKey: "shortage:s-1" },
        expect.anything(),
      ),
    );
  });
});
