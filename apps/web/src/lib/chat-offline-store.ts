/**
 * ذخیرهٔ پیش‌نویس‌ها و صف ارسال آفلاین پیام‌رسان به‌تفکیک `userId`.
 *
 * قواعد فاز ۱ و ۲:
 * - هیچ پیش‌نویس یا صف ارسالی بین کاربران مختلف روی تبلت/مرورگر مشترک نشت نمی‌کند.
 * - پیام تا قبل از تأیید سرور فقط با وضعیت `PENDING` یا `FAILED` نمایش داده می‌شود.
 * - هر پیام در صف دارای `clientMessageId` یکتا است تا در ارسال مجدد پس از وصل شبکه،
 *   سرور پیام تکراری ایجاد نکند.
 */

export interface ChatOutboxReplyPreview {
  id: string;
  senderName: string;
  content: string;
}

export interface ChatOutboxItem {
  clientMessageId: string;
  userId: string;
  /** شناسه اپراتور کیوسک در لحظه صف‌کردن پیام (برای جلوگیری از ارسال زیر نام اپراتور بعدی) */
  operatorEmployeeId?: string | null;
  conversationKey: string;
  channelId?: string;
  recipientId?: string;
  content: string;
  replyToId?: string;
  replyPreview?: ChatOutboxReplyPreview | null;
  attachments?: any[];
  status: "PENDING" | "FAILED";
  attempts: number;
  error?: string | null;
  createdAt: string;
}

const DRAFT_KEY_PREFIX = "kardo:chat-drafts:";
const OUTBOX_KEY_PREFIX = "kardo:chat-outbox:";
const MAX_DRAFTS_PER_USER = 50;
const MAX_OUTBOX_PER_USER = 100;

function safeStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function buildConversationKey(
  userId: string | undefined | null,
  activeChannel: string | null,
  activeUserId: string | null,
): string {
  if (activeUserId && userId) {
    return `dm:${[userId, activeUserId].sort().join(":")}`;
  }
  return activeChannel || "general";
}

export function createClientMessageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `msg_${crypto.randomUUID()}`;
  }
  return `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// ──────────────────── پیش‌نویس‌های مجزا برای هر کاربر ────────────────────

function readDraftMap(userId: string): Record<string, string> {
  const storage = safeStorage();
  if (!storage || !userId) return {};
  try {
    const raw = storage.getItem(`${DRAFT_KEY_PREFIX}${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

function writeDraftMap(userId: string, map: Record<string, string>) {
  const storage = safeStorage();
  if (!storage || !userId) return;
  try {
    const entries = Object.entries(map).filter(([, v]) => typeof v === "string" && v.length > 0);
    if (!entries.length) {
      storage.removeItem(`${DRAFT_KEY_PREFIX}${userId}`);
      return;
    }
    const trimmed = Object.fromEntries(entries.slice(-MAX_DRAFTS_PER_USER));
    storage.setItem(`${DRAFT_KEY_PREFIX}${userId}`, JSON.stringify(trimmed));
  } catch {
    // ignore quota errors
  }
}

export function loadChatDraft(userId: string | undefined | null, conversationKey: string): string {
  if (!userId || !conversationKey) return "";
  return readDraftMap(userId)[conversationKey] ?? "";
}

export function saveChatDraft(
  userId: string | undefined | null,
  conversationKey: string,
  text: string,
): void {
  if (!userId || !conversationKey) return;
  const map = readDraftMap(userId);
  if (!text || !text.trim()) {
    delete map[conversationKey];
  } else {
    map[conversationKey] = text;
  }
  writeDraftMap(userId, map);
}

export function clearChatDraft(userId: string | undefined | null, conversationKey: string): void {
  if (!userId || !conversationKey) return;
  const map = readDraftMap(userId);
  if (conversationKey in map) {
    delete map[conversationKey];
    writeDraftMap(userId, map);
  }
}

// ──────────────────── صف ارسال آفلاین مجزا برای هر کاربر ────────────────────

export function loadChatOutbox(userId: string | undefined | null): ChatOutboxItem[] {
  const storage = safeStorage();
  if (!storage || !userId) return [];
  try {
    const raw = storage.getItem(`${OUTBOX_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ChatOutboxItem =>
        Boolean(item) &&
        typeof item.clientMessageId === "string" &&
        item.userId === userId &&
        typeof item.conversationKey === "string",
    );
  } catch {
    return [];
  }
}

/**
 * فیلتر صف پیام‌های آفلاین بر اساس اپراتور کیوسک فعال و وضعیت انقضای پین:
 * - پیام صف‌شده توسط اپراتور A هرگز هنگام فعال‌بودن اپراتور B تخلیه نمی‌شود.
 * - در صورت انقضای نشست اپراتور روی تبلت مشترک (`isOperatorSessionExpired === true`)،
 *   هیچ پیامی تا تأیید مجدد پین یا «پایان نوبت» تخلیه نمی‌شود (STAB-28 Addendum).
 */
export function filterChatOutboxForOperator(
  items: ChatOutboxItem[],
  activeOperatorEmployeeId?: string | null,
  isOperatorSessionExpired = false,
): ChatOutboxItem[] {
  if (isOperatorSessionExpired) return [];
  const currentOp = activeOperatorEmployeeId ?? null;
  return items.filter((item) => (item.operatorEmployeeId ?? null) === currentOp);
}

/**
 * بررسی مجازبودن ارسال مجدد دستی یک پیام صف آفلاین برای اپراتور فعال کنونی.
 */
export function canSendOutboxItemForOperator(
  item: ChatOutboxItem,
  activeOperatorEmployeeId?: string | null,
  isOperatorSessionExpired = false,
): boolean {
  if (isOperatorSessionExpired) return false;
  return (item.operatorEmployeeId ?? null) === (activeOperatorEmployeeId ?? null);
}

/**
 * اجرای یک دور تخلیهٔ صف آفلاین پیام‌رسان با رعایت کامل جداسازی اپراتور کیوسک.
 */
export async function drainChatOutboxForOperator(params: {
  userId: string;
  activeOperatorEmployeeId?: string | null;
  isOperatorSessionExpired?: boolean;
  /** خواندن وضعیت لحظه‌ای حساب و اپراتور پیش از ارسال تک‌تک اقلام صف آفلاین (جلوگیری از نشت حین تعویض اپراتور). */
  resolveOperatorContext?: () => {
    activeUserId?: string | null;
    activeOperatorEmployeeId: string | null;
    isOperatorSessionExpired: boolean;
  };
  isOnline?: boolean;
  send: (item: ChatOutboxItem) => Promise<unknown>;
  onItemsChange?: (items: ChatOutboxItem[]) => void;
}): Promise<{ sentCount: number; failedCount: number; skippedCount: number }> {
  const {
    userId,
    activeOperatorEmployeeId = null,
    isOperatorSessionExpired = false,
    resolveOperatorContext,
    isOnline = true,
    send,
    onItemsChange,
  } = params;
  if (!userId || !isOnline) {
    return { sentCount: 0, failedCount: 0, skippedCount: 0 };
  }
  const initialCtx = resolveOperatorContext
    ? resolveOperatorContext()
    : {
        activeUserId: userId,
        activeOperatorEmployeeId,
        isOperatorSessionExpired,
      };
  if (initialCtx.activeUserId && initialCtx.activeUserId !== userId) {
    return {
      sentCount: 0,
      failedCount: 0,
      skippedCount: loadChatOutbox(userId).filter((i) => i.status === "PENDING").length,
    };
  }

  const allPending = loadChatOutbox(userId).filter((i) => i.status === "PENDING");
  const eligible = filterChatOutboxForOperator(
    allPending,
    initialCtx.activeOperatorEmployeeId,
    initialCtx.isOperatorSessionExpired,
  );
  let skippedCount = allPending.length - eligible.length;
  if (!eligible.length) {
    return { sentCount: 0, failedCount: 0, skippedCount };
  }

  let sentCount = 0;
  let failedCount = 0;
  for (const item of eligible) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) break;

    // بازبینی مجدد هویت حساب و اعتبار اپراتور بلافاصله پیش از ارسال هر پیام منفرد
    if (resolveOperatorContext) {
      const liveCtx = resolveOperatorContext();
      const userMismatch = Boolean(liveCtx.activeUserId !== undefined && liveCtx.activeUserId !== userId);
      if (
        userMismatch ||
        !canSendOutboxItemForOperator(
          item,
          liveCtx.activeOperatorEmployeeId,
          liveCtx.isOperatorSessionExpired,
        )
      ) {
        skippedCount += 1;
        continue;
      }
    }

    try {
      await send(item);
      const next = removeChatOutboxItem(userId, item.clientMessageId);
      onItemsChange?.(next);
      sentCount += 1;
    } catch (err: any) {
      if (isRetryableChatSendError(err)) {
        const next = updateChatOutboxItemStatus(
          userId,
          item.clientMessageId,
          "PENDING",
          err?.message || "در انتظار اتصال مجدد",
        );
        onItemsChange?.(next);
        break;
      }
      const next = updateChatOutboxItemStatus(
        userId,
        item.clientMessageId,
        "FAILED",
        err?.message || "ارسال پیام رد شد",
      );
      onItemsChange?.(next);
      failedCount += 1;
    }
  }
  return { sentCount, failedCount, skippedCount };
}

function saveChatOutbox(userId: string, items: ChatOutboxItem[]): void {
  const storage = safeStorage();
  if (!storage || !userId) return;
  try {
    const scoped = items
      .filter((i) => i.userId === userId)
      .slice(-MAX_OUTBOX_PER_USER);
    if (!scoped.length) {
      storage.removeItem(`${OUTBOX_KEY_PREFIX}${userId}`);
      return;
    }
    storage.setItem(`${OUTBOX_KEY_PREFIX}${userId}`, JSON.stringify(scoped));
  } catch {
    // ignore quota errors
  }
}

export function enqueueChatOutboxItem(
  userId: string,
  item: Omit<ChatOutboxItem, "userId" | "status" | "attempts" | "createdAt"> & {
    status?: "PENDING" | "FAILED";
    attempts?: number;
    createdAt?: string;
  },
): ChatOutboxItem[] {
  if (!userId) return [];
  const current = loadChatOutbox(userId);
  const existingIdx = current.findIndex((i) => i.clientMessageId === item.clientMessageId);
  const record: ChatOutboxItem = {
    ...item,
    userId,
    status: item.status ?? "PENDING",
    attempts: item.attempts ?? 0,
    createdAt: item.createdAt ?? new Date().toISOString(),
  };
  const next =
    existingIdx >= 0
      ? current.map((c, idx) => (idx === existingIdx ? record : c))
      : [...current, record];
  saveChatOutbox(userId, next);
  return next;
}

export function updateChatOutboxItemStatus(
  userId: string,
  clientMessageId: string,
  status: "PENDING" | "FAILED",
  error?: string | null,
): ChatOutboxItem[] {
  if (!userId) return [];
  const current = loadChatOutbox(userId);
  const next = current.map((item) =>
    item.clientMessageId === clientMessageId
      ? {
          ...item,
          status,
          attempts: item.attempts + (status === "FAILED" ? 1 : 0),
          error: error ?? null,
        }
      : item,
  );
  saveChatOutbox(userId, next);
  return next;
}

export function removeChatOutboxItem(userId: string, clientMessageId: string): ChatOutboxItem[] {
  if (!userId) return [];
  const next = loadChatOutbox(userId).filter((i) => i.clientMessageId !== clientMessageId);
  saveChatOutbox(userId, next);
  return next;
}

export function clearChatLocalStateForUser(userId: string | undefined | null): void {
  const storage = safeStorage();
  if (!storage || !userId) return;
  try {
    storage.removeItem(`${DRAFT_KEY_PREFIX}${userId}`);
    storage.removeItem(`${OUTBOX_KEY_PREFIX}${userId}`);
  } catch {
    // ignore
  }
}

/**
 * تشخیص خطاهای موقت/شبکه‌ای (قابل ارسال مجدد در صف آفلاین)
 * در برابر خطاهای قطعی اعتبارسنجی یا مجوز (۴۰۰/۴۰۳/۴۰۴).
 */
export function isRetryableChatSendError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  const anyErr = err as any;
  const status = Number(anyErr?.status ?? anyErr?.statusCode ?? 0);
  if (status >= 500 || status === 408 || status === 429) {
    return true;
  }
  if (status >= 400 && status < 500) {
    return false;
  }
  const msg = String(anyErr?.message || "").toLowerCase();
  return (
    msg.includes("network") ||
    msg.includes("failed to fetch") ||
    msg.includes("load failed") ||
    msg.includes("timeout") ||
    msg.includes("offline") ||
    status === 0
  );
}
