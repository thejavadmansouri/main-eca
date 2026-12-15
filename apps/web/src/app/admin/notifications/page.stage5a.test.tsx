import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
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
    fullName: "مدیر تولید",
  },
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: typeof authState) => unknown) => selector(authState),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/notifications",
  useSearchParams: () => new URLSearchParams("tab=sections"),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("STAB-47 NotificationsCenterPage Hide-Global Guard", () => {
  it("hides 'پنهان سراسری' button on chat alerts (chat-ch: / chat-dm:) while keeping it on shortage system alerts", async () => {
    api.getMyNotificationsPaged.mockResolvedValue({
      items: [],
      total: 0,
      unread: 0,
      totalAll: 0,
      limit: 20,
      offset: 0,
    });
    api.getNotificationPreferences.mockResolvedValue({
      inAppEnabled: true,
      soundEnabled: true,
      browserPushEnabled: false,
      smsAlertsEnabled: false,
      mutedTypes: [],
    });
    api.listGloballyHiddenSystemAlerts.mockResolvedValue([]);
    api.getSidebarNotifications.mockResolvedValue({
      generatedAt: "2026-12-15T07:00:00.000Z",
      totalCount: 2,
      dismissedCount: 0,
      routes: {
        "/admin/chat": {
          count: 1,
          urgentCount: 0,
          systemCount: 1,
          items: [
            {
              id: "chat-ch:general",
              title: "۲ پیام خوانده‌نشده در کانال عمومی",
              reason: "گفتگو در کانال عمومی",
              severity: "INFO",
              source: "system",
              linkUrl: "/admin/chat?channel=general",
            },
          ],
        },
        "/admin/inventory": {
          count: 1,
          urgentCount: 1,
          systemCount: 1,
          items: [
            {
              id: "shortage:sh-1",
              title: "کسری کالا: ام‌دی‌اف سفید",
              reason: "موجودی کمتر از حد حداقل",
              severity: "URGENT",
              source: "system",
              linkUrl: "/admin/shortages",
            },
          ],
        },
      },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NotificationsCenterPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("۲ پیام خوانده‌نشده در کانال عمومی")).toBeTruthy();
    expect(screen.getByText("کسری کالا: ام‌دی‌اف سفید")).toBeTruthy();

    // فقط برای کسری کالا باید دکمهٔ «پنهان سراسری» وجود داشته باشد (۱ دکمه، نه ۲ دکمه)
    const hideButtons = screen.getAllByRole("button", { name: "پنهان سراسری" });
    expect(hideButtons).toHaveLength(1);
  });
});
