import { describe, expect, it } from "vitest";
import {
  detectComposerTrigger,
  filterSlashCommands,
  messageMatchesReference,
  replaceTriggerRange,
  splitMessageTokens,
} from "./chat-composer-helpers";
import type { ChatReferenceItem } from "@/lib/api";

describe("chat-composer-helpers", () => {
  it("detects /, #, and @ triggers at start or after whitespace without false positives on emails/URLs", () => {
    expect(detectComposerTrigger("/", 1)).toEqual({
      trigger: "/",
      query: "",
      start: 0,
      end: 1,
    });

    expect(detectComposerTrigger("/سفا", 4)).toEqual({
      trigger: "/",
      query: "سفا",
      start: 0,
      end: 4,
    });

    expect(detectComposerTrigger("لطفاً #WO-10", 12)).toEqual({
      trigger: "#",
      query: "WO-10",
      start: 6,
      end: 12,
    });

    expect(detectComposerTrigger("سلام @علی", 9)).toEqual({
      trigger: "@",
      query: "علی",
      start: 5,
      end: 9,
    });

    // ایمیل و آدرس وب نباید منو باز کنند
    expect(detectComposerTrigger("ali@kardo.ir", 12)).toBeNull();
    expect(detectComposerTrigger("https://kardo.ir/order", 22)).toBeNull();
    expect(detectComposerTrigger("سلام همکاران", 12)).toBeNull();
  });

  it("filters slash commands by Persian and English aliases", () => {
    expect(filterSlashCommands("سفارش").map((c) => c.id)).toContain("order");
    expect(filterSlashCommands("crm").map((c) => c.id)).toContain("case");
    expect(filterSlashCommands("فوری").map((c) => c.id)).toContain("urgent");
    expect(filterSlashCommands("nonexistent-xyz")).toHaveLength(0);
  });

  it("replaces trigger range cleanly and computes next cursor", () => {
    const res = replaceTriggerRange("بررسی #WO در کارگاه", { start: 6, end: 9 }, "#WO-105 ");
    expect(res.nextText).toBe("بررسی #WO-105  در کارگاه");
    expect(res.nextCursor).toBe(14);
  });

  it("matches messages to a reference by attachment or order code", () => {
    const ref: ChatReferenceItem = {
      type: "reference",
      entityType: "production_order",
      entityId: "po-1",
      code: "WO-105",
      name: "کابینت نیاوران",
      url: "/admin/wood-industry?search=WO-105",
    };

    expect(
      messageMatchesReference(
        {
          content: "شروع برش",
          attachments: [{ type: "reference", entityType: "production_order", entityId: "po-1" }],
        },
        ref,
      ),
    ).toBe(true);

    expect(messageMatchesReference({ content: "وضعیت #WO-105 چطوره؟" }, ref)).toBe(true);
    expect(messageMatchesReference({ content: "سلام" }, ref)).toBe(false);
  });

  it("splits # and @ tokens inside Persian text", () => {
    const parts = splitMessageTokens("لطفاً @علی #WO-105 را چک کن");
    expect(parts).toEqual([
      { type: "text", value: "لطفاً " },
      { type: "mention", value: "@علی" },
      { type: "text", value: " " },
      { type: "hash", value: "#WO-105" },
      { type: "text", value: " را چک کن" },
    ]);
  });
});
