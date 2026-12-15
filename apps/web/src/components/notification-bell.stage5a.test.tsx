import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NotificationBell } from "./notification-bell";

const api = vi.hoisted(() => ({
  clearNotifications: vi.fn(),
  deleteNotification: vi.fn(),
  dismissSidebarAlerts: vi.fn(),
  getMyNotifications: vi.fn(),
  getUnreadNotificationsCount: vi.fn(),
  getNotificationPreferences: vi.fn(),
  listNotificationBulletins: vi.fn(),
  markNotificationAsRead: vi.fn(),
  markAllNotificationsAsRead: vi.fn(),
  restoreSidebarAlerts: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  user: {
    id: "worker-1",
    role: "STAFF",
    permissions: [] as string[],
    fullName: "اپراتور برش",
  },
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: typeof authState) => unknown) => selector(authState),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock("@/hooks/use-sidebar-notifications", () => ({
  useSidebarNotifications: () => ({
    data: {
      dismissedCount: 0,
      routes: {
        "/admin/notifications": {
          count: 1,
          urgentCount: 0,
          systemCount: 0,
          items: [
            {
              id: "bulletin:bul-1",
              title: "ابلاغ ایمنی کارگاه",
              reason: "نسخهٔ ۱ — استفاده از عینک الزامی است.",
              severity: "WARNING",
              source: "staff",
              linkUrl: "/admin/notifications?tab=bulletins&bulletin=bul-1",
            },
          ],
        },
      },
    },
  }),
}));
vi.mock("./send-notification-dialog", () => ({
  SendNotificationDialog: () => null,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("STAB-46 NotificationBell Bulletins Integration", () => {
  it("displays unread/pending-ack bulletins in NotificationBell dropdown and counts them once in bell badge", async () => {
    api.getMyNotifications.mockResolvedValue([]);
    api.getUnreadNotificationsCount.mockResolvedValue({ count: 1 });
    api.getNotificationPreferences.mockResolvedValue({
      inAppEnabled: true,
      soundEnabled: false,
      browserPushEnabled: false,
      mutedTypes: [],
    });
    api.listNotificationBulletins.mockResolvedValue({
      items: [
        {
          id: "bul-1",
          title: "ابلاغ ایمنی کارگاه",
          message: "استفاده از عینک محافظ در ایستگاه برش الزامی است.",
          type: "ANNOUNCEMENT",
          status: "PUBLISHED",
          currentVersion: 1,
          requiresAck: true,
          myState: {
            isRecipient: true,
            readAt: null,
            readVersion: 0,
            isReadCurrent: false,
            acknowledgedAt: null,
            acknowledgedVersion: 0,
            isAckedCurrent: false,
            needsAck: true,
          },
        },
      ],
      total: 1,
      unreadCount: 1,
      pendingAckCount: 1,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NotificationBell />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      const trigger = screen.getByRole("button", { name: /اعلان‌ها/ });
      expect(trigger.textContent).toContain("۱");
    });

    const trigger = screen.getByRole("button", { name: /اعلان‌ها/ });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(trigger);
    expect(await screen.findByText("ابلاغ‌های رسمی")).toBeTruthy();
    expect(screen.getByText("ابلاغ ایمنی کارگاه")).toBeTruthy();
    expect(screen.getByText("نیازمند تأیید مطالعه")).toBeTruthy();
  });
});
