import type { ChatReferenceItem } from "@/lib/api";

export type ComposerTriggerKind = "/" | "#" | "@";

export interface ComposerTriggerMatch {
  trigger: ComposerTriggerKind;
  query: string;
  start: number;
  end: number;
}

export type SlashCommandId =
  | "order"
  | "case"
  | "mention"
  | "task"
  | "urgent"
  | "approve"
  | "group"
  | "file"
  | "search";

export interface SlashCommandItem {
  id: SlashCommandId;
  command: string;
  aliases: string[];
  title: string;
  description: string;
  badge: string;
}

export const CHAT_SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: "order",
    command: "/سفارش",
    aliases: ["order", "orders", "سفارش", "سفارشها"],
    title: "ارجاع و گفتگو درباره سفارش",
    description: "جستجو در سفارش‌های کارگاهی و آنلاین",
    badge: "سفارش",
  },
  {
    id: "case",
    command: "/پرونده",
    aliases: ["case", "dossier", "crm", "پرونده", "مشتری"],
    title: "ارجاع و گفتگو درباره پرونده",
    description: "جستجو در پرونده‌های CRM و مشتریان",
    badge: "پرونده",
  },
  {
    id: "mention",
    command: "/همکار",
    aliases: ["mention", "user", "staff", "همکار"],
    title: "منشن همکار یا ارجاع سریع",
    description: "باز کردن منوی @ برای انتخاب همکار یا سفارش",
    badge: "منشن",
  },
  {
    id: "task",
    command: "/وظیفه",
    aliases: ["task", "todo", "پیگیری", "کار"],
    title: "ثبت پیگیری / وظیفه کارگاهی",
    description: "درج قالب هماهنگی با مسئول و زمان",
    badge: "قالب",
  },
  {
    id: "urgent",
    command: "/فوری",
    aliases: ["urgent", "alert", "فوری", "اضطراری"],
    title: "پیام فوری کارگاهی",
    description: "درج برچسب اضطراری برای توجه سریع تیم",
    badge: "فوری",
  },
  {
    id: "approve",
    command: "/تایید",
    aliases: ["approve", "done", "ok", "تایید"],
    title: "تأیید و تحویل مرحله",
    description: "درج قالب آماده تأیید مرحله یا تحویل",
    badge: "تأیید",
  },
  {
    id: "group",
    command: "/گروه",
    aliases: ["group", "channel", "گروه"],
    title: "ساخت گروه کاری جدید",
    description: "ایجاد کانال/گروه جدید برای تیم یا پروژه",
    badge: "ابزار",
  },
  {
    id: "file",
    command: "/فایل",
    aliases: ["file", "upload", "attach", "فایل", "پیوست"],
    title: "پیوست فایل، عکس یا نقشه",
    description: "باز کردن پنجره انتخاب فایل",
    badge: "ابزار",
  },
  {
    id: "search",
    command: "/جستجو",
    aliases: ["search", "find", "جستجو"],
    title: "جستجو در پیام‌های گفتگو",
    description: "باز کردن نوار جستجوی درون همین گفتگو",
    badge: "ابزار",
  },
];

/**
 * تشخیص می‌دهد مکان‌نمای فعلی درون یک توکن `/`، `#` یا `@` قرار دارد یا نه.
 * فقط زمانی فعال می‌شود که کاراکتر تریگر در ابتدای متن یا بلافاصله بعد از فاصله باشد
 * (تا ایمیل‌هایی مثل `ali@kardo.ir` یا نشانی‌ها منو را باز نکنند).
 */
export function detectComposerTrigger(
  text: string,
  cursorPos?: number | null,
): ComposerTriggerMatch | null {
  const pos =
    typeof cursorPos === "number" && Number.isFinite(cursorPos)
      ? Math.max(0, Math.min(text.length, cursorPos))
      : text.length;

  let start = pos;
  while (start > 0 && !/\s/.test(text[start - 1])) {
    start -= 1;
  }

  const token = text.slice(start, pos);
  if (!token) return null;

  const first = token[0];
  if (first !== "/" && first !== "#" && first !== "@") {
    return null;
  }

  return {
    trigger: first,
    query: token.slice(1),
    start,
    end: pos,
  };
}

export function filterSlashCommands(query: string): SlashCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return CHAT_SLASH_COMMANDS;
  return CHAT_SLASH_COMMANDS.filter((item) => {
    if (item.command.toLowerCase().includes(q)) return true;
    if (item.title.toLowerCase().includes(q)) return true;
    if (item.description.toLowerCase().includes(q)) return true;
    return item.aliases.some((a) => a.toLowerCase().includes(q));
  });
}

export function replaceTriggerRange(
  text: string,
  range: { start: number; end: number },
  replacement: string,
): { nextText: string; nextCursor: number } {
  const before = text.slice(0, range.start);
  const after = text.slice(range.end);
  const nextText = `${before}${replacement}${after}`;
  return {
    nextText,
    nextCursor: before.length + replacement.length,
  };
}

export function referenceKey(
  ref: Pick<ChatReferenceItem, "entityType" | "entityId">,
): string {
  return `${ref.entityType}:${ref.entityId}`;
}

export function formatReferenceInsertToken(ref: ChatReferenceItem): string {
  if (ref.code && ref.code !== "CRM" && ref.code !== "پرونده") {
    return `#${ref.code} `;
  }
  const cleanName = ref.name.trim().slice(0, 24).replace(/\s+/g, "_");
  return `#${cleanName || ref.code} `;
}

export function messageMatchesReference(msg: any, ref: ChatReferenceItem): boolean {
  if (Array.isArray(msg?.attachments)) {
    const matched = msg.attachments.some(
      (att: any) =>
        att?.type === "reference" &&
        att?.entityType === ref.entityType &&
        att?.entityId === ref.entityId,
    );
    if (matched) return true;
  }

  if (
    ref.code &&
    ref.code !== "CRM" &&
    ref.code !== "پرونده" &&
    typeof msg?.content === "string" &&
    msg.content.includes(ref.code)
  ) {
    return true;
  }

  return false;
}

/**
 * جداسازی توکن‌های `#...` و `@...` برای نمایش متمایز داخل حباب پیام.
 */
export function splitMessageTokens(
  text: string,
): Array<{ type: "text" | "hash" | "mention"; value: string }> {
  if (!text) return [];
  const regex = /(^|\s)([#@][\p{L}\p{N}_.-]+)/gu;
  const parts: Array<{ type: "text" | "hash" | "mention"; value: string }> = [];
  let lastIndex = 0;

  for (const match of text.matchAll(regex)) {
    const idx = match.index ?? 0;
    const prefix = match[1] ?? "";
    const token = match[2] ?? "";
    const tokenStart = idx + prefix.length;

    if (tokenStart > lastIndex) {
      parts.push({ type: "text", value: text.slice(lastIndex, tokenStart) });
    }
    parts.push({
      type: token.startsWith("#") ? "hash" : "mention",
      value: token,
    });
    lastIndex = tokenStart + token.length;
  }

  if (lastIndex < text.length) {
    parts.push({ type: "text", value: text.slice(lastIndex) });
  }

  return parts;
}
