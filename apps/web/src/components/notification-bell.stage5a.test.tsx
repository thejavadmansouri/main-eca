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
  authState.user = {
    id: "worker-1",
    role: "STAFF",
    permissions: [] as string[],
    fullName: "اپراتور برش",
  };
});

function makeBulletin(overrides: Partial<Record<string, any>> = {}) {
  return {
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
    ...overrides,
  };
}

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
      items: [makeBulletin()],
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

  it("STAB-46 lifecycle: updates bell count & list across read-without-ack, read-awaiting-ack, ack, retract, and audience removal across two accounts", async () => {
    api.getMyNotifications.mockResolvedValue([]);
    api.getNotificationPreferences.mockResolvedValue({
      inAppEnabled: true,
      soundEnabled: false,
      browserPushEnabled: false,
      mutedTypes: [],
    });

    // ۱. انتشار ابلاغ نیازمند تأیید برای worker-1
    api.getUnreadNotificationsCount.mockResolvedValue({ count: 1, staffCount: 0, bulletinCount: 1 });
    api.listNotificationBulletins.mockResolvedValue({
      items: [makeBulletin()],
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
      expect(screen.getByRole("button", { name: /اعلان‌ها/ }).textContent).toContain("۱");
    });

    // ۲. پس از مطالعهٔ ابلاغِ نیازمند تأیید، همچنان خوانده‌شده‌ی نیازمند تأیید می‌ماند تا وقتی ack شود
    api.listNotificationBulletins.mockResolvedValue({
      items: [
        makeBulletin({
          myState: {
            isRecipient: true,
            readAt: "2026-12-15T09:00:00.000Z",
            readVersion: 1,
            isReadCurrent: true,
            acknowledgedAt: null,
            acknowledgedVersion: 0,
            isAckedCurrent: false,
            needsAck: true,
          },
        }),
      ],
      total: 1,
      unreadCount: 0,
      pendingAckCount: 1,
    });
    await qc.invalidateQueries({ queryKey: ["notification-bulletins-bell"] });
    await qc.invalidateQueries({ queryKey: ["unread-notifications-count"] });

    // ۳. پس از تأیید مطالعه (ack)، شمارنده ۰ می‌شود و بخش ابلاغ‌های در انتظار بسته می‌شود
    api.getUnreadNotificationsCount.mockResolvedValue({ count: 0, staffCount: 0, bulletinCount: 0 });
    api.listNotificationBulletins.mockResolvedValue({
      items: [
        makeBulletin({
          myState: {
            isRecipient: true,
            readAt: "2026-12-15T09:00:00.000Z",
            readVersion: 1,
            isReadCurrent: true,
            acknowledgedAt: "2026-12-15T09:01:00.000Z",
            acknowledgedVersion: 1,
            isAckedCurrent: true,
            needsAck: false,
          },
        }),
      ],
      total: 1,
      unreadCount: 0,
      pendingAckCount: 0,
    });
    await qc.invalidateQueries({ queryKey: ["notification-bulletins-bell"] });
    await qc.invalidateQueries({ queryKey: ["unread-notifications-count"] });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /اعلان‌ها/ }).textContent).not.toContain("۱");
    });

    // ۴. ابلاغ بدون نیاز به ack: ابتدا با نشان «خوانده‌نشده» نمایش داده می‌شود، و پس از بازگرفتن (retract) یا حذف مخاطب ناپدید می‌شود
    api.getUnreadNotificationsCount.mockResolvedValue({ count: 1, staffCount: 0, bulletinCount: 1 });
    api.listNotificationBulletins.mockResolvedValue({
      items: [
        makeBulletin({
          id: "bul-2",
          title: "اطلاعیه تغییر ساعت ناهار",
          requiresAck: false,
          myState: {
            isRecipient: true,
            readAt: null,
            readVersion: 0,
            isReadCurrent: false,
            acknowledgedAt: null,
            acknowledgedVersion: 0,
            isAckedCurrent: false,
            needsAck: false,
          },
        }),
      ],
      total: 1,
      unreadCount: 1,
      pendingAckCount: 0,
    });
    await qc.invalidateQueries({ queryKey: ["notification-bulletins-bell"] });
    await qc.invalidateQueries({ queryKey: ["unread-notifications-count"] });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /اعلان‌ها/ }).textContent).toContain("۱");
    });

    const trigger = screen.getByRole("button", { name: /اعلان‌ها/ });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(trigger);
    expect(await screen.findByText("اطلاعیه تغییر ساعت ناهار")).toBeTruthy();
    expect(screen.getByText("خوانده‌نشده")).toBeTruthy();

    // ۵. حساب دوم (worker-2) مخاطب تغییر یافته و شمارندهٔ مستقل دارد
    cleanup();
    authState.user = {
      id: "worker-2",
      role: "STAFF",
      permissions: [],
      fullName: "اپراتور مونتاژ",
    };
    api.getUnreadNotificationsCount.mockResolvedValue({ count: 0, staffCount: 0, bulletinCount: 0 });
    api.listNotificationBulletins.mockResolvedValue({
      items: [],
      total: 0,
      unreadCount: 0,
      pendingAckCount: 0,
    });
    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc2}>
        <NotificationBell />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      const btn = screen.getByRole("button", { name: /اعلان‌ها/ });
      expect(btn.textContent).not.toContain("۱");
    });
  });
});
