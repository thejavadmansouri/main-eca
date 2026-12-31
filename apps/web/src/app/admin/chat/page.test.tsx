import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ChatPage from "./page";

const api = vi.hoisted(() => ({
  getChannelMessages: vi.fn().mockResolvedValue([]),
  getDirectMessages: vi.fn().mockResolvedValue([]),
  sendInternalMessage: vi.fn().mockResolvedValue({ id: "sent-1" }),
  editInternalMessage: vi.fn(),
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
  listDefaultChatChannels: vi.fn().mockResolvedValue([]),
  updateDefaultChatChannel: vi.fn().mockResolvedValue({
    id: "general",
    name: "اطلاعیه‌های اصلی کارگاه",
    description: "اخبار روزانه",
    icon: "🏢",
  }),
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
  toggleMessageReaction: vi.fn().mockResolvedValue({
    messageId: "m1",
    emoji: "👍",
    action: "added",
    reactions: [{ emoji: "👍", count: 1, reactedByMe: true }],
  }),
  toggleMessagePin: vi.fn().mockResolvedValue({
    messageId: "m1",
    conversationKey: "general",
    isPinned: true,
  }),
  listPinnedMessages: vi.fn().mockResolvedValue([]),
  toggleMessageBookmark: vi.fn().mockResolvedValue({
    messageId: "m1",
    isBookmarked: true,
  }),
  listBookmarkedMessages: vi.fn().mockResolvedValue([]),
  searchChatMessages: vi.fn().mockResolvedValue({ query: "", total: 0, items: [] }),
  updateConversationMute: vi.fn().mockResolvedValue({
    conversationKey: "general",
    isMuted: true,
    mutedUntil: "2099-12-31T23:59:59.000Z",
  }),
  uploadMyAvatar: vi.fn().mockResolvedValue({ avatarAssetId: "avatar-1" }),
  deleteMyAvatar: vi.fn().mockResolvedValue({ avatarAssetId: null }),
  getAssetImageUrl: vi.fn().mockResolvedValue("blob:http://localhost/avatar-1"),
}));
const authMocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  role: "ADMIN",
}));

vi.mock("@/lib/api", () => api);
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: any) =>
    selector({
      user: { id: "u1", fullName: "مدیر", role: authMocks.role, avatarAssetId: null },
      updateUser: authMocks.updateUser,
    }),
}));

afterEach(() => {
  authMocks.role = "ADMIN";
  cleanup();
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe("ChatPage Layout & Search Fixes", () => {
  function renderChat() {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}><ChatPage /></QueryClientProvider>);
  }

  it("hides edit actions on a staff member's own messages", async () => {
    authMocks.role = "STAFF";
    api.getChannelMessages.mockResolvedValueOnce([
      { id: "staff-msg", senderId: "u1", content: "پیام کارمند", createdAt: new Date().toISOString() },
    ]);
    renderChat();
    expect(await screen.findByText("پیام کارمند")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ویرایش پیام" })).toBeNull();
  });

  it("edits only the manager's own message and keeps the draft intact", async () => {
    const msg = { id: "old", senderId: "u1", content: "متن قبلی", createdAt: new Date().toISOString() };
    const other = { ...msg, id: "other", senderId: "u2", content: "پیام همکار" };
    const updated = { ...msg, content: "متن اصلاحی", editedAt: new Date().toISOString() };
    api.getChannelMessages.mockResolvedValueOnce([msg, other]).mockResolvedValueOnce([updated, other]);
    api.editInternalMessage.mockResolvedValueOnce(updated);
    renderChat();
    const input = await screen.findByPlaceholderText(/پیام در کانال/);
    fireEvent.change(input, { target: { value: "پیش‌نویس" } });
    fireEvent.click(await screen.findByRole("button", { name: "ویرایش پیام" }));
    const text = screen.getByLabelText("متن پیام برای ویرایش") as HTMLTextAreaElement;
    expect(text.value).toBe(msg.content);
    fireEvent.change(text, { target: { value: "  " } });
    expect((screen.getByText("ذخیره تغییرات") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(text, { target: { value: "  متن اصلاحی " } });
    fireEvent.keyDown(text, { key: "Enter", ctrlKey: true });
    expect(await screen.findByText("ویرایش‌شده")).toBeTruthy();
    expect(api.editInternalMessage).toHaveBeenCalledWith("old", "متن اصلاحی");
    expect(api.sendInternalMessage).not.toHaveBeenCalled();
    expect((input as HTMLInputElement).value).toBe("پیش‌نویس");
  });

  it("uses the same unrestricted picker and drop path, keeping successful files until send", async () => {
    const { container } = renderChat();
    const picker = container.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
    expect(picker.hasAttribute("accept")).toBe(false);
    const main = container.querySelector("main")!;
    const files = ["job.nc", "bad.7z", "نقشه.skp"].map((name) => new File(["data"], name));
    const dataTransfer = { types: ["Files"], files };
    api.uploadChatAttachment.mockImplementation(async (file: File) => {
      if (file.name === "bad.7z") throw new Error("failed");
      return { name: file.name, url: "/file/" + file.name, type: "file" };
    });
    fireEvent.dragEnter(main, { dataTransfer });
    expect(screen.getByText("فایل‌ها را اینجا رها کنید")).toBeTruthy();
    fireEvent.drop(main, { dataTransfer });
    expect(await screen.findByText("نقشه.skp")).toBeTruthy();
    expect(screen.queryByText("bad.7z")).toBeNull();
    expect(api.sendInternalMessage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("حذف job.nc"));
    fireEvent.change(picker, { target: { files: [new File(["data"], "no-extension")] } });
    expect(await screen.findByText("no-extension")).toBeTruthy();
    fireEvent.keyDown(screen.getByPlaceholderText(/پیام در کانال/), { key: "Enter" });
    await waitFor(() => expect(api.sendInternalMessage).toHaveBeenCalledWith(expect.objectContaining({
      attachments: [expect.objectContaining({ name: "نقشه.skp" }), expect.objectContaining({ name: "no-extension" })],
    })));
  });

  it("rejects oversized or empty files and prevents delayed uploads crossing conversations", async () => {
    const { container } = renderChat();
    const main = container.querySelector("main")!;
    const drop = (files: File[]) => fireEvent.drop(main, { dataTransfer: { types: ["Files"], files } });
    drop([new File([], "empty"), new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big")]);
    drop(Array.from({ length: 6 }, () => new File(["1"], "a")));
    expect(api.uploadChatAttachment).not.toHaveBeenCalled();
    let finish!: (value: unknown) => void;
    api.uploadChatAttachment.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    drop([new File(["data"], "private.rar")]);
    expect(api.uploadChatAttachment).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId("chat-category-direct"));
    fireEvent.click(await screen.findByRole("button", { name: /علی کارگر/ }));
    finish({ name: "private.rar", type: "file", url: "/private" });
    await screen.findByPlaceholderText(/پیام مستقیم به/);
    expect(screen.queryByText("private.rar")).toBeNull();
  });

  it("constrains ALL pane scrolling inside container and uses RTL ps-8 search inputs without channel desc clutter", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("h-[calc(100dvh-5.5rem)]");
    expect(root.className).toContain("min-h-0");

    fireEvent.click(screen.getByTestId("chat-category-direct"));
    const userSearchInput = await screen.findByPlaceholderText("جستجوی نام همکار...");
    expect(userSearchInput.className).toContain("ps-8");

    expect(
      screen.queryByText("اطلاعیه‌های رسمی، بخشنامه‌ها و گفتگوی عمومی"),
    ).toBeNull();

    const searchBtn = screen.getByTitle("جستجو در پیام‌ها");
    fireEvent.click(searchBtn);

    const inChatInput = await screen.findByPlaceholderText("جستجو در پیام‌های این گفتگو...");
    expect(inChatInput.className).toContain("ps-8");
  });

  it("collapses into a slim icon rail with unread badges, re-expands from footer toggle, and persists collapsed state", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    api.getChatUnreadSummary.mockResolvedValue({
      totalUnread: 5,
      channels: [{ channelId: "general", unread: 2 }],
      direct: [{ userId: "u2", unread: 3 }],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    const aside = screen.getByTestId("chat-sidebar-aside");
    expect(aside.getAttribute("data-collapsed")).toBe("false");
    expect(aside.style.getPropertyValue("--chat-sidebar-w")).toBe("320px");

    expect(screen.getByTestId("chat-category-tabs")).toBeTruthy();

    const headerToggle = screen.getByTestId("chat-sidebar-toggle");
    fireEvent.click(headerToggle);

    expect(aside.getAttribute("data-collapsed")).toBe("true");
    expect(aside.style.getPropertyValue("--chat-sidebar-w")).toBe("72px");
    expect(aside.className).not.toContain("hidden");
    expect(window.localStorage.getItem("kardo:chat-sidebar-collapsed")).toBe("true");
    expect(screen.queryByPlaceholderText("جستجوی نام همکار...")).toBeNull();
    expect(screen.queryByTestId("chat-category-tabs")).toBeNull();
    expect(screen.queryByTestId("chat-sidebar-resize-handle")).toBeNull();

    // Unread badges and conversation switching work inside the collapsed rail
    const channelBadge = await screen.findByTestId("chat-collapsed-channel-badge-general");
    expect(channelBadge.textContent).toBe("۲");
    const colleagueBadge = await screen.findByTestId("chat-collapsed-user-badge-u2");
    expect(colleagueBadge.textContent).toBe("۳");

    const colleagueBtn = screen.getByRole("button", { name: "علی کارگر" });
    fireEvent.click(colleagueBtn);
    expect(await screen.findByPlaceholderText("پیام مستقیم به علی کارگر...")).toBeTruthy();

    // Re-expand via footer toggle
    const footerToggle = screen.getByTestId("chat-sidebar-footer-toggle");
    fireEvent.click(footerToggle);

    expect(aside.getAttribute("data-collapsed")).toBe("false");
    expect(aside.style.getPropertyValue("--chat-sidebar-w")).toBe("320px");
    expect(window.localStorage.getItem("kardo:chat-sidebar-collapsed")).toBe("false");
    expect(await screen.findByTestId("chat-category-tabs")).toBeTruthy();
    fireEvent.click(screen.getByTestId("chat-category-direct"));
    expect(await screen.findByPlaceholderText("جستجوی نام همکار...")).toBeTruthy();
    expect(screen.getByTestId("chat-sidebar-resize-handle")).toBeTruthy();
  });

  it("resizes the messenger sidebar via keyboard and resets on double-click with persistence", () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    const aside = screen.getByTestId("chat-sidebar-aside");
    const handle = screen.getByTestId("chat-sidebar-resize-handle");

    expect(aside.style.getPropertyValue("--chat-sidebar-w")).toBe("320px");

    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(aside.style.getPropertyValue("--chat-sidebar-w")).toBe("336px");
    expect(window.localStorage.getItem("kardo:chat-sidebar-width")).toBe("336");

    fireEvent.keyDown(handle, { key: "ArrowRight", shiftKey: true });
    expect(aside.style.getPropertyValue("--chat-sidebar-w")).toBe("304px");
    expect(window.localStorage.getItem("kardo:chat-sidebar-width")).toBe("304");

    fireEvent.doubleClick(handle);
    expect(aside.style.getPropertyValue("--chat-sidebar-w")).toBe("320px");
    expect(window.localStorage.getItem("kardo:chat-sidebar-width")).toBe("320");
  });

  it("opens slash commands on '/' and triggers order picker or quick templates", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    api.searchChatReferences.mockResolvedValue([
      {
        type: "reference",
        entityType: "production_order",
        entityId: "po-1",
        code: "WO-105",
        name: "کابینت نیاوران",
        subtitle: "مهندس کریمی",
        status: "CNC",
        url: "/admin/wood-industry?search=WO-105",
      },
    ]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    const input = await screen.findByPlaceholderText(/پیام در کانال/);
    fireEvent.change(input, { target: { value: "/", selectionStart: 1 } });

    const popover = await screen.findByTestId("chat-trigger-popover");
    expect(popover.textContent).toContain("/سفارش");
    expect(popover.textContent).toContain("/پرونده");
    expect(popover.textContent).toContain("/فوری");

    fireEvent.click(screen.getByText("پیام فوری کارگاهی"));
    expect((input as HTMLInputElement).value).toBe("🚨 فوری: ");

    fireEvent.click(screen.getByTestId("chat-slash-trigger"));
    expect(await screen.findByTestId("chat-trigger-popover")).toBeTruthy();

    fireEvent.click(screen.getByText("ارجاع و گفتگو درباره سفارش"));
    await waitFor(() => {
      expect(api.searchChatReferences).toHaveBeenCalledWith(
        expect.objectContaining({ scope: "orders" }),
      );
    });
    expect(await screen.findByText("کابینت نیاوران")).toBeTruthy();
  });

  it("supports '#' and '@' entity selection for orders and cases and sends reference attachments", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    api.searchChatReferences.mockResolvedValue([
      {
        type: "reference",
        entityType: "production_order",
        entityId: "po-1",
        code: "WO-105",
        name: "کابینت نیاوران",
        subtitle: "مهندس کریمی",
        status: "CNC",
        url: "/admin/wood-industry?search=WO-105",
      },
      {
        type: "reference",
        entityType: "crm_lead",
        entityId: "lead-1",
        code: "CRM",
        name: "پروژه برج الهیه",
        subtitle: "آقای حسینی",
        status: "مذاکره",
        url: "/admin/crm",
      },
    ]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    const input = await screen.findByPlaceholderText(/پیام در کانال/);
    fireEvent.change(input, { target: { value: "وضعیت #", selectionStart: 7 } });

    expect(await screen.findByText("کابینت نیاوران")).toBeTruthy();
    expect(screen.getByText("پروژه برج الهیه")).toBeTruthy();

    fireEvent.click(screen.getByText("کابینت نیاوران"));
    expect(await screen.findByTestId("chat-attached-references")).toBeTruthy();

    const nextVal = "وضعیت #WO-105 با @";
    fireEvent.change(input, {
      target: { value: nextVal, selectionStart: nextVal.length },
    });
    expect(await screen.findByTestId("chat-trigger-popover")).toBeTruthy();
    expect(await screen.findByText("پروژه برج الهیه")).toBeTruthy();

    fireEvent.click(screen.getByText("پروژه برج الهیه"));
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(api.sendInternalMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          channelId: "general",
          attachments: expect.arrayContaining([
            expect.objectContaining({
              type: "reference",
              entityType: "production_order",
              entityId: "po-1",
              code: "WO-105",
            }),
            expect.objectContaining({
              type: "reference",
              entityType: "crm_lead",
              entityId: "lead-1",
            }),
          ]),
        }),
      );
    });
  });

  it("activates topic discussion mode from a message reference card and auto-attaches it to replies", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    api.getChannelMessages.mockResolvedValue([
      {
        id: "m1",
        senderId: "u2",
        content: "برش #WO-105 تمام شد",
        createdAt: "2026-12-12T10:00:00.000Z",
        sender: { id: "u2", fullName: "علی کارگر", role: "STAFF" },
        attachments: [
          {
            type: "reference",
            entityType: "production_order",
            entityId: "po-1",
            code: "WO-105",
            name: "کابینت نیاوران",
            status: "برش",
            url: "/admin/wood-industry?search=WO-105",
          },
        ],
      },
      {
        id: "m2",
        senderId: "u2",
        content: "پیام عمومی نامرتبط",
        createdAt: "2026-12-12T10:05:00.000Z",
        sender: { id: "u2", fullName: "علی کارگر", role: "STAFF" },
      },
    ]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId("chat-reference-card-production_order-po-1")).toBeTruthy();
    expect(screen.getByText("پیام عمومی نامرتبط")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "گفتگو روی این مورد" }));

    expect(await screen.findByTestId("chat-active-topic-banner")).toBeTruthy();
    expect(screen.queryByText("پیام عمومی نامرتبط")).toBeNull();

    const input = await screen.findByPlaceholderText(/پیام در کانال/);
    fireEvent.change(input, { target: { value: "بسته بندی شود", selectionStart: 13 } });
    fireEvent.keyDown(input, { key: "Enter" });

      await waitFor(() => {
      expect(api.sendInternalMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          content: "بسته بندی شود",
          attachments: [
            expect.objectContaining({
              type: "reference",
              entityType: "production_order",
              entityId: "po-1",
              code: "WO-105",
            }),
          ],
        }),
      );
    });
  });

  it("allows uploading a profile photo directly from inside Chat and syncs auth store", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    const avatarBtn = await screen.findByTestId("chat-my-avatar-btn");
    fireEvent.click(avatarBtn);

    expect(await screen.findByText("عکس پروفایل من")).toBeTruthy();

    const fileInput = screen.getByTestId("profile-avatar-file-input") as HTMLInputElement;
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "avatar.png", {
      type: "image/png",
    });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    await waitFor(() => {
      expect(api.uploadMyAvatar).toHaveBeenCalledWith(pngFile);
    });
    await waitFor(() => {
      expect(authMocks.updateUser).toHaveBeenCalledWith({ avatarAssetId: "avatar-1" });
    });
  });

  it("toggles minimal group/channel search and filters channels and custom groups", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    api.listChatGroups.mockResolvedValue([
      {
        id: "g-cnc",
        channelId: "group:g-cnc",
        name: "تیم برش CNC",
        description: "هماهنگی دستگاه برش",
        icon: "🔨",
        createdById: "u1",
        createdBy: { id: "u1", fullName: "مدیر" },
        createdAt: "2026-12-12T08:00:00.000Z",
        updatedAt: "2026-12-12T08:00:00.000Z",
        isCreator: true,
        memberCount: 2,
        members: [],
      },
    ]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("تیم برش CNC")).toBeTruthy();
    expect(screen.queryByTestId("chat-channel-search-input")).toBeNull();

    fireEvent.click(screen.getByTestId("chat-channel-search-toggle"));
    const searchInput = await screen.findByTestId("chat-channel-search-input");

    fireEvent.change(searchInput, { target: { value: "CNC" } });
    expect(screen.getByText("تیم برش CNC")).toBeTruthy();
    expect(screen.queryByText("انبار متریال و پرتی‌ها")).toBeNull();

    fireEvent.change(searchInput, { target: { value: "ناموجود" } });
    expect(screen.getByText("گروه یا کانالی یافت نشد.")).toBeTruthy();

    fireEvent.keyDown(searchInput, { key: "Escape" });
    expect(screen.queryByTestId("chat-channel-search-input")).toBeNull();
    expect(screen.getByText("انبار متریال و پرتی‌ها")).toBeTruthy();
  });

  it("shows پروژه badge and expandable ProjectGroupInfoPanel for order project groups", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    api.listChatGroups.mockResolvedValue([
      {
        id: "g-proj-1",
        channelId: "group:g-proj-1",
        name: "کابینت نیاوران (WD-1405-0123)",
        description: "سفارش WD-1405-0123",
        icon: "🏗️",
        createdById: "u1",
        createdBy: { id: "u1", fullName: "مدیر" },
        productionOrderId: "ord-1",
        productionOrderCode: "WD-1405-0123",
        productionOrderStatus: "IN_PROGRESS",
        createdAt: "2026-12-12T08:00:00.000Z",
        updatedAt: "2026-12-12T08:00:00.000Z",
        isCreator: true,
        canManage: true,
        memberCount: 2,
        members: [
          { id: "u1", fullName: "مدیر", username: "admin", role: "ADMIN" },
          { id: "u2", fullName: "علی کارگر", username: "ali", role: "STAFF" },
        ],
      },
    ]);
    api.getProjectGroupInfo.mockResolvedValue({
      group: {
        id: "g-proj-1",
        channelId: "group:g-proj-1",
        name: "کابینت نیاوران (WD-1405-0123)",
        memberCount: 2,
        members: [
          { id: "u1", fullName: "مدیر", username: "admin", role: "ADMIN", jobTitle: "مدیر" },
          { id: "u2", fullName: "علی کارگر", username: "ali", role: "STAFF", jobTitle: "اپراتور برش" },
        ],
      },
      viewer: {
        isManager: true,
        canManage: true,
        canUploadAssets: true,
      },
      settings: {
        showProductionProgress: true,
        showMeasurements: true,
        showProjectPhotos: true,
        showOrderNotes: true,
        showCustomerName: true,
        showCustomerPhoneToManagers: true,
        showDeliveryInfo: false,
        allowMemberUploads: true,
      },
      order: {
        id: "ord-1",
        code: "WD-1405-0123",
        projectTitle: "کابینت نیاوران",
        productName: "کابینت مدرن",
        targetQuantity: 1,
        status: "IN_PROGRESS",
        currentStage: "SAW",
        progressPercent: 25,
        priority: 1,
        isDelayed: false,
        isPaused: false,
        customerName: "آقای رضایی",
        customerPhone: "09120001122",
        deliveryDestination: "PROJECT_ADDRESS",
        deliveryAddress: "نیاوران، کوچه گل",
        hardwareScope: "WORKSHOP",
        requiredServices: ["CUTTING"],
        notes: "یراق بلوم",
      },
      route: [
        { stationCode: "SAW", stationName: "برش ورق", isCurrent: true, isCompleted: false, assignedUserName: "علی کارگر" },
      ],
      cuttingList: {
        totalRows: 1,
        totalPieces: 4,
        cncCount: 0,
        edgeBandedCount: 1,
        items: [
          {
            id: "c1",
            partName: "دیواره چپ",
            materialType: "ام‌دی‌اف سفید ۱۶ میل",
            dimensions: "720×560",
            thicknessMm: 16,
            quantity: 4,
            edgeBanding: "2mm",
            requiresCnc: false,
            currentStationCode: "SAW",
            status: "PENDING",
          },
        ],
      },
      profiles: [],
      measurements: [],
      photos: [],
      collaborators: [],
      recentUpdates: [],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(api.listChatGroups).toHaveBeenCalled();
    });
    expect(screen.queryByText("کابینت نیاوران (WD-1405-0123)")).toBeNull();

    fireEvent.click(screen.getByTestId("chat-category-projects"));
    const groupBtn = await screen.findByText("کابینت نیاوران (WD-1405-0123)");
    expect(screen.getByText("پروژه")).toBeTruthy();

    fireEvent.click(groupBtn);
    expect(await screen.findByTestId("project-group-info-panel")).toBeTruthy();
    expect(await screen.findByText("WD-1405-0123")).toBeTruthy();

    expect(screen.getByTestId("project-group-manage-btn")).toBeTruthy();

    fireEvent.click(screen.getByTestId("project-group-info-toggle"));
    expect(await screen.findByText("آقای رضایی")).toBeTruthy();
    expect(screen.getByText("اپراتور برش")).toBeTruthy();
    expect(screen.queryByText("نیاوران، کوچه گل")).toBeNull();

    fireEvent.click(screen.getByTestId("project-group-tab-measurements"));
    expect(await screen.findByText("دیواره چپ")).toBeTruthy();
  });

  it("supports structural replyToId, server reactions/pins/bookmarks/mute, and hides open link on restricted reference cards", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    api.getChannelMessages.mockResolvedValue([
      {
        id: "m-10",
        senderId: "u2",
        channelId: "general",
        content: "گزارش قطعه برش",
        createdAt: "2026-12-12T10:00:00.000Z",
        sender: { id: "u2", fullName: "علی کارگر", role: "STAFF" },
        reactions: [{ emoji: "👍", count: 2, reactedByMe: false }],
        isPinned: false,
        isBookmarked: false,
        attachments: [
          {
            type: "reference",
            entityType: "customer",
            entityId: "cust-secret",
            code: "پرونده",
            name: "ارجاع محدودشده (پرونده)",
            status: "بدون مجوز مشاهده",
            url: "",
            canOpen: false,
            redacted: true,
          },
        ],
      },
    ]);
    api.listPinnedMessages.mockResolvedValue([
      {
        id: "pin-1",
        conversationKey: "general",
        pinnedAt: "2026-12-12T10:01:00.000Z",
        message: { id: "m-10", content: "گزارش قطعه برش", channelId: "general" },
      },
    ]);
    api.listBookmarkedMessages.mockResolvedValue([
      {
        id: "bm-1",
        bookmarkedAt: "2026-12-12T10:02:00.000Z",
        conversationKey: "general",
        message: {
          id: "m-10",
          content: "گزارش قطعه برش",
          channelId: "general",
          createdAt: "2026-12-12T10:00:00.000Z",
          sender: { id: "u2", fullName: "علی کارگر" },
        },
      },
    ]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("بدون مجوز مشاهده سند")).toBeTruthy();
    expect(await screen.findByTestId("chat-pinned-banner")).toBeTruthy();

    // واکنش سرورمحور
    fireEvent.click(screen.getByRole("button", { name: /👍.*۲/ }));
    await waitFor(() => {
      expect(api.toggleMessageReaction).toHaveBeenCalledWith("m-10", "👍");
    });

    // پاسخ ساختاری replyToId (بدون تزریق متن ساختگی)
    fireEvent.click(screen.getByTitle("پاسخ به این پیام"));
    const input = await screen.findByPlaceholderText(/پیام در کانال/);
    fireEvent.change(input, { target: { value: "بررسی شد", selectionStart: 8 } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(api.sendInternalMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          channelId: "general",
          content: "بررسی شد",
          replyToId: "m-10",
          clientMessageId: expect.stringMatching(/^msg_/),
        }),
      );
    });

    // بی‌صدا کردن گفتگو و بازکردن پنل پیام‌های ذخیره‌شده
    fireEvent.click(screen.getByTestId("chat-mute-toggle"));
    await waitFor(() => {
      expect(api.updateConversationMute).toHaveBeenCalledWith({
        conversationKey: "general",
        muted: true,
      });
    });

    fireEvent.click(screen.getByTestId("chat-bookmarks-toggle"));
    expect(await screen.findByTestId("chat-bookmarks-panel")).toBeTruthy();
    await waitFor(() => {
      expect(api.listBookmarkedMessages).toHaveBeenCalled();
    });
  });

  it("queues message honestly in offline outbox on network failure and drains with the same clientMessageId on reconnect", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    api.sendInternalMessage
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValueOnce({ id: "srv-msg-1" });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    const input = await screen.findByPlaceholderText(/پیام در کانال/);
    fireEvent.change(input, { target: { value: "گزارش آفلاین ایستگاه", selectionStart: 20 } });
    fireEvent.keyDown(input, { key: "Enter" });

    // پیام باید با برچسب صادقانه در صف ارسال دیده شود
    expect(await screen.findByText(/در صف ارسال \(در انتظار تأیید سرور\)/)).toBeTruthy();
    const firstClientId = api.sendInternalMessage.mock.calls[0][0].clientMessageId;
    expect(firstClientId).toBeTruthy();

    // با کلیک روی تلاش مجدد، دقیقاً با همان clientMessageId ارسال و پس از تأیید سرور از صف پاک می‌شود
    fireEvent.click(screen.getByRole("button", { name: "تلاش مجدد" }));

    await waitFor(() => {
      expect(api.sendInternalMessage).toHaveBeenCalledTimes(2);
    });
    expect(api.sendInternalMessage.mock.calls[1][0].clientMessageId).toBe(firstClientId);
    await waitFor(() => {
      expect(screen.queryByText(/در صف ارسال \(در انتظار تأیید سرور\)/)).toBeNull();
    });
  });

  it("separates conversations into همکاران, گروه عمومی, and گروه پروژه tabs with per-category unread counts", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    api.listChatGroups.mockResolvedValue([
      {
        id: "g-general-1",
        channelId: "group:g-general-1",
        name: "هماهنگی شیفت",
        description: "تیم صبح کارگاه",
        icon: "🛠️",
        createdById: "u1",
        createdBy: { id: "u1", fullName: "مدیر" },
        productionOrderId: null,
        createdAt: "2026-12-12T08:00:00.000Z",
        updatedAt: "2026-12-12T08:00:00.000Z",
        isCreator: true,
        memberCount: 2,
        members: [],
      },
      {
        id: "g-proj-1",
        channelId: "group:g-proj-1",
        name: "پروژه فرشته (59D003)",
        description: null,
        icon: "🏗️",
        createdById: "u1",
        createdBy: { id: "u1", fullName: "مدیر" },
        productionOrderId: "ord-59d003",
        productionOrderCode: "59D003",
        productionOrderStatus: "IN_PROGRESS",
        createdAt: "2026-12-12T08:00:00.000Z",
        updatedAt: "2026-12-12T08:00:00.000Z",
        isCreator: true,
        memberCount: 2,
        members: [],
      },
    ]);
    api.getChatUnreadSummary.mockResolvedValue({
      totalUnread: 10,
      channels: [
        { channelId: "general", unread: 2 },
        { channelId: "group:g-proj-1", unread: 5 },
      ],
      direct: [{ userId: "u2", unread: 3 }],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    const aside = screen.getByTestId("chat-sidebar-aside");
    expect(await within(aside).findByText("هماهنگی شیفت")).toBeTruthy();
    expect(within(aside).getByText("عمومی و اعلانات کاردو")).toBeTruthy();
    expect(within(aside).queryByText("پروژه فرشته (59D003)")).toBeNull();
    expect(within(aside).queryByText("علی کارگر")).toBeNull();

    expect((await screen.findByTestId("chat-category-general-unread")).textContent).toBe("۲");
    expect(screen.getByTestId("chat-category-projects-unread").textContent).toBe("۵");
    expect(screen.getByTestId("chat-category-direct-unread").textContent).toBe("۳");

    fireEvent.click(screen.getByTestId("chat-category-projects"));
    expect(await within(aside).findByText("پروژه فرشته (59D003)")).toBeTruthy();
    expect(within(aside).getByText("کد سفارش: 59D003")).toBeTruthy();
    expect(within(aside).queryByText("هماهنگی شیفت")).toBeNull();
    expect(within(aside).queryByText("عمومی و اعلانات کاردو")).toBeNull();

    fireEvent.click(screen.getByTestId("chat-category-direct"));
    expect(await within(aside).findByText("علی کارگر")).toBeTruthy();
    expect(within(aside).queryByText("پروژه فرشته (59D003)")).toBeNull();
    expect(within(aside).queryByText("عمومی و اعلانات کاردو")).toBeNull();
  });

  it("allows managers to edit built-in general groups from the chat header", async () => {
    window.HTMLElement.prototype.scrollTo = vi.fn();

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatPage />
      </QueryClientProvider>,
    );

    const editBtn = await screen.findByTestId("chat-edit-default-channel-btn");
    fireEvent.click(editBtn);

    expect(await screen.findByText("ویرایش گروه عمومی")).toBeTruthy();

    const nameInput = screen.getByDisplayValue("عمومی و اعلانات کاردو");
    fireEvent.change(nameInput, { target: { value: "اطلاعیه‌های اصلی کارگاه" } });

    const descInput = screen.getByPlaceholderText("شرح کوتاه موضوع گروه برای اعضا...");
    fireEvent.change(descInput, { target: { value: "اخبار روزانه" } });

    fireEvent.click(screen.getByRole("button", { name: "🏢" }));
    fireEvent.click(screen.getByRole("button", { name: "ذخیره تغییرات" }));

    await waitFor(() => {
      expect(api.updateDefaultChatChannel).toHaveBeenCalledWith("general", {
        name: "اطلاعیه‌های اصلی کارگاه",
        description: "اخبار روزانه",
        icon: "🏢",
      });
    });
  });
});
