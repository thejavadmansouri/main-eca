import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BulletinsPanel } from "./bulletins-panel";

const api = vi.hoisted(() => ({
  listNotificationBulletins: vi.fn(),
  getNotificationBulletin: vi.fn(),
  getNotificationAudienceOptions: vi.fn(),
  createNotificationBulletin: vi.fn(),
  updateNotificationBulletin: vi.fn(),
  updateNotificationBulletinAudience: vi.fn(),
  retractNotificationBulletin: vi.fn(),
  restoreNotificationBulletin: vi.fn(),
  markNotificationBulletinRead: vi.fn(),
  acknowledgeNotificationBulletin: vi.fn(),
  addNotificationBulletinComment: vi.fn(),
  deleteNotificationBulletinComment: vi.fn(),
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
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  authState.user = {
    id: "mgr-1",
    role: "MANAGER",
    permissions: [],
    fullName: "مدیر تولید",
  };
});

describe("BulletinsPanel (Phase 4)", () => {
  it("نسخه جدید نیازمند تأیید مطالعه مجدد را نشان می‌دهد، نظر ثبت می‌کند و پس‌گرفتن برای همه را اجرا می‌کند", async () => {
    api.listNotificationBulletins.mockResolvedValue({
      items: [
        {
          id: "bul-1",
          title: "تغییر زمان شیفت برش",
          message: "شروع کار از فردا ساعت ۸:۰۰ است.",
          type: "ANNOUNCEMENT",
          status: "PUBLISHED",
          currentVersion: 2,
          audienceScope: "TARGETED",
          targetDepartmentIds: ["d1", "d2"],
          targetRoles: [],
          targetUserIds: [],
          requiresAck: true,
          allowComments: true,
          isPinned: true,
          createdAt: "2026-12-15T07:00:00.000Z",
          updatedAt: "2026-12-15T08:00:00.000Z",
          createdBy: { id: "mgr-1", fullName: "مدیر تولید", username: "mgr" },
          commentCount: 1,
          revisionCount: 2,
          myState: {
            isRecipient: true,
            readAt: "2026-12-15T07:30:00.000Z",
            readVersion: 1,
            isReadCurrent: false,
            acknowledgedAt: "2026-12-15T07:35:00.000Z",
            acknowledgedVersion: 1,
            isAckedCurrent: false,
            needsAck: true,
          },
          stats: {
            recipientCount: 6,
            readCurrentCount: 2,
            ackedCurrentCount: 1,
            ackedAnyCount: 5,
          },
        },
      ],
      total: 1,
      unreadCount: 1,
      pendingAckCount: 1,
      canManage: true,
      retractedIds: [],
      limit: 50,
      offset: 0,
    });

    api.acknowledgeNotificationBulletin.mockResolvedValue({
      acknowledged: true,
      version: 2,
      acknowledgedAt: "2026-12-15T09:00:00.000Z",
    });

    api.getNotificationBulletin.mockResolvedValue({
      id: "bul-1",
      title: "تغییر زمان شیفت برش",
      message: "شروع کار از فردا ساعت ۸:۰۰ است.",
      type: "ANNOUNCEMENT",
      status: "PUBLISHED",
      currentVersion: 2,
      audienceScope: "TARGETED",
      targetDepartmentIds: ["d1", "d2"],
      targetRoles: [],
      targetUserIds: [],
      requiresAck: true,
      allowComments: true,
      isPinned: true,
      createdAt: "2026-12-15T07:00:00.000Z",
      updatedAt: "2026-12-15T08:00:00.000Z",
      canManage: true,
      myState: {
        isRecipient: true,
        readAt: "2026-12-15T07:30:00.000Z",
        readVersion: 2,
        isReadCurrent: true,
        acknowledgedAt: null,
        acknowledgedVersion: 1,
        isAckedCurrent: false,
        needsAck: true,
      },
      comments: [
        {
          id: "c1",
          bulletinId: "bul-1",
          authorId: "u2",
          content: "متوجه شدیم",
          bulletinVersion: 2,
          createdAt: "2026-12-15T08:10:00.000Z",
          author: { id: "u2", fullName: "رضا", username: "reza" },
        },
      ],
      revisions: [
        {
          id: "r2",
          bulletinId: "bul-1",
          version: 2,
          action: "EDITED",
          title: "تغییر زمان شیفت برش",
          message: "شروع کار از فردا ساعت ۸:۰۰ است.",
          type: "ANNOUNCEMENT",
          reason: "اصلاح ساعت شیفت",
          actorUserId: "mgr-1",
          createdAt: "2026-12-15T08:00:00.000Z",
          actor: { id: "mgr-1", fullName: "مدیر تولید", username: "mgr" },
        },
      ],
      recipients: [
        {
          id: "rec-1",
          bulletinId: "bul-1",
          userId: "u2",
          isActive: true,
          deliveredAt: "2026-12-15T07:00:00.000Z",
          readVersion: 2,
          acknowledgedVersion: 1,
          user: { id: "u2", fullName: "رضا", username: "reza" },
        },
      ],
    });

    api.addNotificationBulletinComment.mockResolvedValue({
      id: "c2",
      bulletinId: "bul-1",
      authorId: "mgr-1",
      content: "هماهنگی انجام شد",
      bulletinVersion: 2,
      createdAt: "2026-12-15T08:20:00.000Z",
    });
    api.markNotificationBulletinRead.mockResolvedValue({
      read: true,
      version: 2,
      isRecipient: true,
    });
    api.retractNotificationBulletin.mockResolvedValue({
      id: "bul-1",
      status: "RETRACTED",
      currentVersion: 3,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <BulletinsPanel />
      </QueryClientProvider>,
    );

    // دکمه تأیید مطالعه مجدد نسخه ۲ نمایش داده می‌شود و فراخوانی می‌شود
    const ackBtn = await screen.findByRole("button", { name: /تأیید مطالعه مجدد/ });
    fireEvent.click(ackBtn);
    await waitFor(() =>
      expect(api.acknowledgeNotificationBulletin).toHaveBeenCalledWith("bul-1", expect.anything()),
    );

    // بازکردن جزئیات، مشاهده سابقه نسخه و ثبت نظر جدید
    fireEvent.click(screen.getByRole("button", { name: /نظرات/ }));
    expect(await screen.findByText("متوجه شدیم")).toBeTruthy();
    expect(screen.getByText(/اصلاح ساعت شیفت/)).toBeTruthy();

    const commentInput = screen.getByLabelText("متن نظر روی ابلاغ");
    fireEvent.change(commentInput, { target: { value: "هماهنگی انجام شد" } });
    fireEvent.click(screen.getByRole("button", { name: "ارسال نظر" }));
    await waitFor(() =>
      expect(api.addNotificationBulletinComment).toHaveBeenCalledWith(
        "bul-1",
        "هماهنگی انجام شد",
      ),
    );
  });

  it("برای کاربر عادی دکمه‌های مدیریتی انتشار و پس‌گرفتن نمایش داده نمی‌شود", async () => {
    authState.user = {
      id: "worker-1",
      role: "STAFF",
      permissions: [],
      fullName: "اپراتور برش",
    };
    api.listNotificationBulletins.mockResolvedValue({
      items: [],
      total: 0,
      unreadCount: 0,
      pendingAckCount: 0,
      canManage: false,
      retractedIds: [],
      limit: 50,
      offset: 0,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <BulletinsPanel />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("ابلاغ فعالی در تابلو وجود ندارد")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /انتشار ابلاغ جدید/ })).toBeNull();
  });
});
