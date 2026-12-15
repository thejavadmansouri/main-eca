import { readFileSync } from "fs";
import { resolve } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canSendOutboxItemForOperator,
  clearChatLocalStateForUser,
  drainChatOutboxForOperator,
  enqueueChatOutboxItem,
  filterChatOutboxForOperator,
  loadChatOutbox,
  type ChatOutboxItem,
} from "./chat-offline-store";
import { useKioskOperatorStore } from "./kiosk-operator-store";

const OP_A = {
  employeeId: "emp-a",
  linkedUserId: "u-a",
  personnelCode: "101",
  fullName: "علی برشکار",
  jobTitle: "اپراتور برش",
  departmentId: null,
  departmentName: null,
  avatarAssetId: null,
};

const OP_B = {
  employeeId: "emp-b",
  linkedUserId: "u-b",
  personnelCode: "102",
  fullName: "رضا مونتاژکار",
  jobTitle: "اپراتور مونتاژ",
  departmentId: null,
  departmentName: null,
  avatarAssetId: null,
};

describe("STAB-28 Web Chat Outbox Operator Isolation (Red → Green)", () => {
  const stationUserId = "station-tablet-1";

  beforeEach(() => {
    clearChatLocalStateForUser(stationUserId);
    useKioskOperatorStore.getState().clear();
  });

  afterEach(() => {
    clearChatLocalStateForUser(stationUserId);
    useKioskOperatorStore.getState().clear();
    vi.restoreAllMocks();
  });

  it("STAB-28: chat/page.tsx actually wires operatorEmployeeId on enqueue and filterChatOutboxForOperator on drain & manual retry", () => {
    const chatPagePath = resolve(__dirname, "../app/admin/chat/page.tsx");
    const src = readFileSync(chatPagePath, "utf8");

    expect(src).toContain("filterChatOutboxForOperator");
    expect(src).toContain("canSendOutboxItemForOperator");
    expect(src).toContain("drainChatOutboxForOperator");
    expect(src).toContain("operatorEmployeeId");
    expect(src).toContain("useKioskOperatorStore");
  });

  it("STAB-28: Operator A enqueue -> switch to Operator B -> expire B -> return Operator A preserves strict isolation across drain & manual retry", async () => {
    const sentLog: Array<{ id: string; byOperator: string | null }> = [];

    // ۱. اپراتور A در حالت آفلاین پیام ثبت می‌کند
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId,
      operatorToken: "tok-a-1",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      operator: OP_A,
    });
    const opAId = useKioskOperatorStore.getState().getValidOperator(stationUserId)?.employeeId ?? null;
    expect(opAId).toBe("emp-a");

    enqueueChatOutboxItem(stationUserId, {
      clientMessageId: "msg-a-1",
      operatorEmployeeId: opAId,
      conversationKey: "general",
      channelId: "general",
      content: "پیام آفلاین علی",
    });

    // ۲. اپراتور B وارد می‌شود و پیام خودش را ثبت می‌کند
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId,
      operatorToken: "tok-b-1",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      operator: OP_B,
    });
    const opBId = useKioskOperatorStore.getState().getValidOperator(stationUserId)?.employeeId ?? null;
    enqueueChatOutboxItem(stationUserId, {
      clientMessageId: "msg-b-1",
      operatorEmployeeId: opBId,
      conversationKey: "general",
      channelId: "general",
      content: "پیام آفلاین رضا",
    });

    // ارسال مجدد دستی روی پیام A هنگام فعال‌بودن B باید ممنوع باشد
    const itemA = loadChatOutbox(stationUserId).find((i) => i.clientMessageId === "msg-a-1")!;
    expect(canSendOutboxItemForOperator(itemA, opBId, false)).toBe(false);

    // تخلیه صف هنگام فعال‌بودن اپراتور B: فقط پیام B ارسال می‌شود و پیام A محفوظ می‌ماند
    const drainB = await drainChatOutboxForOperator({
      userId: stationUserId,
      activeOperatorEmployeeId: opBId,
      isOperatorSessionExpired: false,
      isOnline: true,
      send: async (item) => {
        sentLog.push({ id: item.clientMessageId, byOperator: opBId });
      },
    });
    expect(drainB).toEqual({ sentCount: 1, failedCount: 0, skippedCount: 1 });
    expect(sentLog).toEqual([{ id: "msg-b-1", byOperator: "emp-b" }]);
    expect(loadChatOutbox(stationUserId).map((i: ChatOutboxItem) => i.clientMessageId)).toEqual([
      "msg-a-1",
    ]);

    // ۳. اپراتور B یک پیام دیگر صف می‌کند و سپس نشست B منقضی می‌شود
    enqueueChatOutboxItem(stationUserId, {
      clientMessageId: "msg-b-2",
      operatorEmployeeId: opBId,
      conversationKey: "general",
      channelId: "general",
      content: "پیام دوم رضا پیش از انقضا",
    });
    enqueueChatOutboxItem(stationUserId, {
      clientMessageId: "msg-station-1",
      operatorEmployeeId: null,
      conversationKey: "general",
      channelId: "general",
      content: "پیام ایستگاه",
    });
    useKioskOperatorStore.getState().markExpired(stationUserId);
    const expiredFlag = useKioskOperatorStore.getState().isSessionExpired(stationUserId);
    const validAfterExpiry = useKioskOperatorStore.getState().getValidOperator(stationUserId)?.employeeId ?? null;
    expect(expiredFlag).toBe(true);
    expect(validAfterExpiry).toBeNull();

    // در وضعیت انقضا، هیچ پیامی (نه پیام B، نه پیام A و نه پیام ایستگاهی) نباید تخلیه یا دستی ارسال شود
    expect(filterChatOutboxForOperator(loadChatOutbox(stationUserId), validAfterExpiry, expiredFlag)).toEqual([]);
    for (const queued of loadChatOutbox(stationUserId)) {
      expect(canSendOutboxItemForOperator(queued, validAfterExpiry, expiredFlag)).toBe(false);
    }
    const drainExpired = await drainChatOutboxForOperator({
      userId: stationUserId,
      activeOperatorEmployeeId: validAfterExpiry,
      isOperatorSessionExpired: expiredFlag,
      isOnline: true,
      send: async (item) => {
        sentLog.push({ id: item.clientMessageId, byOperator: validAfterExpiry });
      },
    });
    expect(drainExpired.sentCount).toBe(0);
    expect(sentLog).toHaveLength(1);

    // ۴. اپراتور A دوباره با پین معتبر برمی‌گردد: فقط پیام معلق A تخلیه می‌شود و پیام B همچنان جدا می‌ماند
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId,
      operatorToken: "tok-a-2",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      operator: OP_A,
    });
    const returnedOpAId = useKioskOperatorStore.getState().getValidOperator(stationUserId)?.employeeId ?? null;
    const isExpiredNow = useKioskOperatorStore.getState().isSessionExpired(stationUserId);
    expect(canSendOutboxItemForOperator(itemA, returnedOpAId, isExpiredNow)).toBe(true);

    const drainReturnedA = await drainChatOutboxForOperator({
      userId: stationUserId,
      activeOperatorEmployeeId: returnedOpAId,
      isOperatorSessionExpired: isExpiredNow,
      isOnline: true,
      send: async (item) => {
        sentLog.push({ id: item.clientMessageId, byOperator: returnedOpAId });
      },
    });
    expect(drainReturnedA.sentCount).toBe(1);
    expect(sentLog).toEqual([
      { id: "msg-b-1", byOperator: "emp-b" },
      { id: "msg-a-1", byOperator: "emp-a" },
    ]);
    expect(loadChatOutbox(stationUserId).map((i) => i.clientMessageId)).toEqual([
      "msg-b-2",
      "msg-station-1",
    ]);
  });

  it("Addendum #2: re-evaluates operator identity before EACH item during mid-drain operator switch (keeps remaining PENDING)", async () => {
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId,
      operatorToken: "tok-a-mid",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      operator: OP_A,
    });

    enqueueChatOutboxItem(stationUserId, {
      clientMessageId: "msg-a-first",
      operatorEmployeeId: "emp-a",
      conversationKey: "general",
      channelId: "general",
      content: "پیام اول علی پیش از تعویض",
    });
    enqueueChatOutboxItem(stationUserId, {
      clientMessageId: "msg-a-second",
      operatorEmployeeId: "emp-a",
      conversationKey: "general",
      channelId: "general",
      content: "پیام دوم علی که نباید به نام رضا یا حین حضور رضا ارسال شود",
    });

    const sentIds: string[] = [];
    const result = await drainChatOutboxForOperator({
      userId: stationUserId,
      activeOperatorEmployeeId: "emp-a",
      isOperatorSessionExpired: false,
      resolveOperatorContext: () => {
        const kiosk = useKioskOperatorStore.getState();
        return {
          activeUserId: stationUserId,
          activeOperatorEmployeeId: kiosk.getValidOperator(stationUserId)?.employeeId ?? null,
          isOperatorSessionExpired: kiosk.isSessionExpired(stationUserId),
        };
      },
      isOnline: true,
      send: async (item) => {
        sentIds.push(item.clientMessageId);
        // درست حین ارسال پیام اول، اپراتور کیوسک به B تغییر می‌کند
        if (item.clientMessageId === "msg-a-first") {
          useKioskOperatorStore.getState().setOperatorSession({
            stationUserId,
            operatorToken: "tok-b-mid",
            expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
            operator: OP_B,
          });
        }
      },
    });

    expect(sentIds).toEqual(["msg-a-first"]);
    expect(result.sentCount).toBe(1);
    expect(result.skippedCount).toBe(1);
    expect(loadChatOutbox(stationUserId).map((i) => i.clientMessageId)).toEqual([
      "msg-a-second",
    ]);
  });

  it("Addendum #2: aborts remaining queued items mid-drain if operator PIN expires while first item is in flight", async () => {
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId,
      operatorToken: "tok-a-exp",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      operator: OP_A,
    });

    enqueueChatOutboxItem(stationUserId, {
      clientMessageId: "msg-a-exp-1",
      operatorEmployeeId: "emp-a",
      conversationKey: "general",
      channelId: "general",
      content: "پیام ۱ پیش از انقضا",
    });
    enqueueChatOutboxItem(stationUserId, {
      clientMessageId: "msg-a-exp-2",
      operatorEmployeeId: "emp-a",
      conversationKey: "general",
      channelId: "general",
      content: "پیام ۲ پس از انقضا",
    });

    const sentIds: string[] = [];
    const result = await drainChatOutboxForOperator({
      userId: stationUserId,
      activeOperatorEmployeeId: "emp-a",
      isOperatorSessionExpired: false,
      resolveOperatorContext: () => {
        const kiosk = useKioskOperatorStore.getState();
        return {
          activeUserId: stationUserId,
          activeOperatorEmployeeId: kiosk.getValidOperator(stationUserId)?.employeeId ?? null,
          isOperatorSessionExpired: kiosk.isSessionExpired(stationUserId),
        };
      },
      isOnline: true,
      send: async (item) => {
        sentIds.push(item.clientMessageId);
        if (item.clientMessageId === "msg-a-exp-1") {
          useKioskOperatorStore.getState().markExpired(stationUserId);
        }
      },
    });

    expect(sentIds).toEqual(["msg-a-exp-1"]);
    expect(result.sentCount).toBe(1);
    expect(result.skippedCount).toBe(1);
    expect(loadChatOutbox(stationUserId).map((i) => i.clientMessageId)).toEqual([
      "msg-a-exp-2",
    ]);
  });
});
