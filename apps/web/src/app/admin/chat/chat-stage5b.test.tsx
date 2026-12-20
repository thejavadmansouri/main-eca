import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ChatPage from "./page";
import { QueryProvider } from "@/components/query-provider";
import { useAuthStore } from "@/lib/auth-store";
import {
  enqueueChatOutboxItem,
  loadChatDraft,
  loadChatOutbox,
  saveChatDraft,
} from "@/lib/chat-offline-store";

const api = vi.hoisted(() => ({
  getChannelMessages: vi.fn().mockImplementation(async (channelId: string) =>
    channelId === "general"
      ? [
          {
            id: "msg-ch1",
            content: "پیام اول در عمومی",
            senderId: "u2",
            sender: { id: "u2", fullName: "علی کارگر", role: "STAFF" },
            createdAt: "2026-12-15T07:00:00.000Z",
            attachments: [],
            reactions: [],
          },
        ]
      : [],
  ),
  getDirectMessages: vi.fn().mockResolvedValue([]),
  sendInternalMessage: vi.fn().mockResolvedValue({ id: "sent-new" }),
  getStaffOptions: vi.fn().mockResolvedValue([
    { id: "u2", username: "ali", fullName: "علی کارگر", role: "STAFF" },
  ]),
  getChatUnreadSummary: vi.fn().mockResolvedValue({ totalUnread: 0, channels: [], direct: [] }),
  markChannelAsRead: vi.fn(),
  markDirectAsRead: vi.fn(),
  uploadChatAttachment: vi.fn(),
  getChatAttachmentBlobUrl: vi.fn(),
  downloadChatAttachment: vi.fn(),
  isProtectedChatAttachmentUrl: vi.fn().mockReturnValue(false),
  listChatGroups: vi.fn().mockResolvedValue([]),
  getProjectGroupInfo: vi.fn().mockResolvedValue(null),
  updateProjectGroupSettings: vi.fn(),
  createProjectGroupAsset: vi.fn(),
  deleteProjectGroupAsset: vi.fn(),
  createChatGroup: vi.fn(),
  updateChatGroup: vi.fn(),
  deleteChatGroup: vi.fn(),
  leaveChatGroup: vi.fn(),
  searchChatReferences: vi.fn().mockResolvedValue([]),
  listPinnedMessages: vi.fn().mockResolvedValue([]),
  listBookmarkedMessages: vi.fn().mockResolvedValue([]),
  searchChatMessages: vi.fn().mockResolvedValue({ query: "", total: 0, items: [] }),
  clearClientMediaCaches: vi.fn(),
  getShopSettings: vi.fn().mockResolvedValue({ storedUnit: "TOMAN", panelUnit: "TOMAN" }),
}));

vi.mock("@/lib/api", () => api);
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock("@/lib/use-live-events", () => ({
  useLiveEvents: () => {},
  useFallbackPoll: () => false,
}));

afterEach(() => {
  cleanup();
  useAuthStore.getState().logout();
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe("Stage 5B Web Stabilization — Chat Reply Reset & Logout Cleanup", () => {
  it("STAB-56: switching conversation clears replyingTo so subsequent message does not send stale replyToId from prior channel", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    useAuthStore.setState({
      token: "jwt-u1",
      user: { id: "u1", fullName: "مدیر", username: "mgr", role: "ADMIN" } as any,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("پیام اول در عمومی")).toBeTruthy();

    // کلیک روی دکمه پاسخ به پیام کانال عمومی
    const replyBtn = screen.getByTitle("پاسخ به این پیام");
    fireEvent.click(replyBtn);
    expect(await screen.findByText(/پاسخ به/)).toBeTruthy();

    // تعویض گفتگو به کانال مستقیم با علی کارگر
    fireEvent.click(screen.getByTestId("chat-category-direct"));
    const dmButton = await screen.findByRole("button", { name: /علی کارگر/ });
    fireEvent.click(dmButton);

    const composer = await screen.findByPlaceholderText(/پیام مستقیم به/);
    expect(screen.queryByText(/پاسخ به/)).toBeNull();

    // ارسال پیام در گفتگوی جدید — نباید replyToId کانال عمومی ارسال شود!
    fireEvent.change(composer, { target: { value: "سلام در گفتگوی جدید" } });
    fireEvent.keyDown(composer, { key: "Enter" });

    await waitFor(() => {
      expect(api.sendInternalMessage).toHaveBeenCalled();
    });
    const sentPayload = api.sendInternalMessage.mock.calls[0][0];
    expect(sentPayload.replyToId).toBeUndefined();
    expect(sentPayload.recipientId).toBe("u2");
  });

  it("STAB-58: logging out or switching user clears chat drafts and offline outbox for the previous user from localStorage", async () => {
    useAuthStore.setState({
      token: "jwt-u1",
      user: { id: "u1", fullName: "کاربر اول", username: "u1", role: "STAFF" } as any,
    });

    saveChatDraft("u1", "general", "پیش‌نویس محرمانه کاربر اول");
    enqueueChatOutboxItem("u1", {
      clientMessageId: "outbox-u1-1",
      operatorEmployeeId: "emp-1",
      conversationKey: "general",
      channelId: "general",
      content: "پیام صف کاربر اول",
    });
    expect(loadChatDraft("u1", "general")).toBe("پیش‌نویس محرمانه کاربر اول");
    expect(loadChatOutbox("u1")).toHaveLength(1);

    render(
      <QueryProvider>
        <div>workspace</div>
      </QueryProvider>,
    );

    act(() => {
      useAuthStore.getState().logout();
    });

    await waitFor(() => {
      expect(loadChatDraft("u1", "general")).toBe("");
      expect(loadChatOutbox("u1")).toEqual([]);
    });
  });
});
