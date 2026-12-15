import { afterEach, describe, expect, it } from "vitest";
import {
  buildConversationKey,
  clearChatDraft,
  clearChatLocalStateForUser,
  createClientMessageId,
  enqueueChatOutboxItem,
  isRetryableChatSendError,
  loadChatDraft,
  loadChatOutbox,
  removeChatOutboxItem,
  saveChatDraft,
  updateChatOutboxItemStatus,
} from "./chat-offline-store";

afterEach(() => {
  window.localStorage.clear();
});

describe("chat-offline-store (Phase 2 user-scoped drafts & offline outbox)", () => {
  it("isolates drafts per userId and conversationKey on a shared browser/tablet", () => {
    saveChatDraft("user-a", "workshop", "پیش‌نویس کارگر الف");
    saveChatDraft("user-b", "workshop", "پیش‌نویس کارگر ب");

    expect(loadChatDraft("user-a", "workshop")).toBe("پیش‌نویس کارگر الف");
    expect(loadChatDraft("user-b", "workshop")).toBe("پیش‌نویس کارگر ب");
    expect(loadChatDraft("user-a", "general")).toBe("");

    clearChatDraft("user-a", "workshop");
    expect(loadChatDraft("user-a", "workshop")).toBe("");
    expect(loadChatDraft("user-b", "workshop")).toBe("پیش‌نویس کارگر ب");
  });

  it("canonicalizes DM conversation keys deterministically regardless of participant order", () => {
    expect(buildConversationKey("u2", null, "u1")).toBe("dm:u1:u2");
    expect(buildConversationKey("u1", null, "u2")).toBe("dm:u1:u2");
    expect(buildConversationKey("u1", "group:g1", null)).toBe("group:g1");
  });

  it("isolates offline outbox per userId and deduplicates by clientMessageId", () => {
    const cid = createClientMessageId();
    enqueueChatOutboxItem("user-a", {
      clientMessageId: cid,
      conversationKey: "group:ord-1",
      channelId: "group:ord-1",
      content: "عکس و ویس قطعه",
      attachments: [
        { type: "image", url: "/notifications/messages/attachments/1" },
        { type: "audio", url: "/notifications/messages/attachments/2" },
      ],
    });
    // re-enqueue same clientMessageId should update in place, never duplicate
    enqueueChatOutboxItem("user-a", {
      clientMessageId: cid,
      conversationKey: "group:ord-1",
      channelId: "group:ord-1",
      content: "عکس و ویس قطعه",
      attachments: [
        { type: "image", url: "/notifications/messages/attachments/1" },
        { type: "audio", url: "/notifications/messages/attachments/2" },
      ],
    });

    expect(loadChatOutbox("user-a")).toHaveLength(1);
    expect(loadChatOutbox("user-b")).toHaveLength(0);

    updateChatOutboxItemStatus("user-a", cid, "FAILED", "خطای سرور");
    expect(loadChatOutbox("user-a")[0]).toMatchObject({
      clientMessageId: cid,
      status: "FAILED",
      attempts: 1,
      error: "خطای سرور",
    });

    removeChatOutboxItem("user-a", cid);
    expect(loadChatOutbox("user-a")).toHaveLength(0);
  });

  it("clears both drafts and outbox for the logging-out user without touching another user", () => {
    saveChatDraft("user-a", "general", "متن الف");
    enqueueChatOutboxItem("user-a", {
      clientMessageId: "cid-a",
      conversationKey: "general",
      channelId: "general",
      content: "صف الف",
    });
    saveChatDraft("user-b", "general", "متن ب");

    clearChatLocalStateForUser("user-a");

    expect(loadChatDraft("user-a", "general")).toBe("");
    expect(loadChatOutbox("user-a")).toHaveLength(0);
    expect(loadChatDraft("user-b", "general")).toBe("متن ب");
  });

  it("distinguishes retryable network/5xx errors from permanent 4xx validation/ACL errors", () => {
    expect(isRetryableChatSendError({ message: "Failed to fetch" })).toBe(true);
    expect(isRetryableChatSendError({ status: 503, message: "Service Unavailable" })).toBe(true);
    expect(isRetryableChatSendError({ status: 429, message: "Too Many Requests" })).toBe(true);
    expect(isRetryableChatSendError({ status: 400, message: "Bad Request" })).toBe(false);
    expect(isRetryableChatSendError({ status: 403, message: "Forbidden" })).toBe(false);
    expect(isRetryableChatSendError({ status: 404, message: "Not Found" })).toBe(false);
  });
});
