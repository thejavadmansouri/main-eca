import { describe, expect, it } from "vitest";

import { eventsSocketUrl, KEYS_BY_EVENT } from "./use-live-events";

/**
 * قراردادِ پلِ realtime.
 *
 * هر نوعِ رویدادی که بک‌اند پخش می‌کند باید یا اینجا نگاشتِ هدفمند داشته باشد
 * یا آگاهانه به fallbackِ «همه را تازه کن» واگذار شود. fallback روی یک POS شلوغ
 * همه‌ی کوئری‌های فعال صفحه را refetch می‌کند (حتی جستجوی زنده) — پس نباید
 * بی‌سروصدا برای رویدادهای پرتکرار افتاده باشد.
 *
 * اگر بک‌اند نوعِ جدیدی اضافه کرد، این تست شکست می‌خورد تا نگاشتِ آن آگاهانه
 * تصمیم گرفته شود — نه اینکه سنگینیِ fallback پنهان بماند.
 */

/** همه‌ی انواعِ `RealtimeEventType` بک‌اند (src/realtime/realtime.events.ts). */
const BACKEND_EVENT_TYPES = [
  "workshop.changed",
  "sale.created",
  "sale.canceled",
  "stock.changed",
  "receipt.created",
  "payout.created",
  "payment.reversed",
  "payment.recomposed",
  "return.created",
  "correction.created",
  "work-task.progress",
  "open-account.created",
  "open-account.settled",
  "cheque.updated",
  "shortage.created",
  "shortage.updated",
  "online-order.created",
  "online-order.decided",
  "purchase.changed",
  "supplier.changed",
  "customer.changed",
  "product.changed",
  "tool.changed",
  "machine.changed",
  "notification.created",
  "chat.message",
  "appointment.changed",
  "hr.leave.changed",
  "hr.advance.changed",
  "work-task.assigned",
  "office.changed",
] as const;

describe("KEYS_BY_EVENT — پل realtime", () => {
  it("همه‌ی رویدادهای بک‌اند نگاشتِ هدفمند دارند — هیچ‌کدام به fallback نمی‌افتند", () => {
    for (const type of BACKEND_EVENT_TYPES) {
      expect(KEYS_BY_EVENT[type], `رویدادِ ${type} باید نگاشت داشته باشد`).toBeDefined();
    }
  });

  it("شکلِ نگاشت سالم است: هر رویداد، فهرستِ کلیدهای غیرخالی", () => {
    for (const [type, keys] of Object.entries(KEYS_BY_EVENT)) {
      expect(keys.length, `${type} نباید نگاشتِ خالی داشته باشد`).toBeGreaterThan(0);
      for (const key of keys) {
        expect(key.length).toBeGreaterThan(0);
        expect(typeof key[0]).toBe("string");
      }
    }
  });

  it("رسید → فهرستِ حساب‌بازها و جدول‌های ریزگردش (F3 و F4) تازه می‌شوند", () => {
    const keys = KEYS_BY_EVENT["receipt.created"];
    for (const prefix of [
      "open-accounts",
      "open-plain-invoices",
      "open-plain-customer",
      "open-account-customer",
      "pos-customer-invoices",
      "pos-customer-balances",
    ]) {
      expect(
        keys.some((k) => k[0] === prefix),
        `receipt.created باید ${prefix} را تازه کند`,
      ).toBe(true);
    }
  });

  it("پرداخت به مشتری → فهرستِ حساب‌بازها و مانده‌ی پرونده‌ها تازه می‌شوند", () => {
    const keys = KEYS_BY_EVENT["payout.created"];
    for (const prefix of [
      "open-accounts",
      "pos-customer-balances",
      "open-plain-customer",
      "open-account-customer",
    ]) {
      expect(
        keys.some((k) => k[0] === prefix),
        `payout.created باید ${prefix} را تازه کند`,
      ).toBe(true);
    }
  });

  it("هر رویدادِ پولی → فهرست فاکتورها، مشتری‌ها، بدهکاران و صورت‌حساب همه‌جا تازه می‌شوند", () => {
    for (const type of [
      "receipt.created",
      "payout.created",
      "payment.reversed",
      "payment.recomposed",
      "cheque.updated",
      "open-account.settled",
    ] as const) {
      const keys = KEYS_BY_EVENT[type];
      for (const prefix of [
        "invoice",
        "invoices-list",
        "customer",
        "customers",
        "debtors",
        "statement",
        "credit-check",
      ]) {
        expect(
          keys.some((k) => k[0] === prefix),
          `${type} باید ${prefix} را تازه کند`,
        ).toBe(true);
      }
    }
  });

  it("فاکتور خرید → خریدها، تأمین‌کننده و موجودی تازه می‌شوند", () => {
    const keys = KEYS_BY_EVENT["purchase.changed"];
    for (const prefix of ["purchases", "suppliers", "supplier", "inventory", "products"]) {
      expect(keys.some((k) => k[0] === prefix)).toBe(true);
    }
  });

  it("برگشت و اصلاحیه → پرونده‌ی حسابِ کلی و ریزگردش‌ها تازه می‌شوند", () => {
    for (const type of ["return.created", "correction.created"] as const) {
      const keys = KEYS_BY_EVENT[type];
      for (const prefix of ["open-accounts", "open-account", "open-plain-invoices"]) {
        expect(keys.some((k) => k[0] === prefix)).toBe(true);
      }
    }
  });
});

it("refreshes both station queues, the cutting list and the production boards on handover", () => {
  expect(KEYS_BY_EVENT["workshop.changed"]).toEqual(expect.arrayContaining([
    ["wood-station-queue"], ["cutting-list"], ["shopfloor-matrix"], ["production-matrix"], ["production-orders"],
  ]));
});

it("اعلان‌ها و پیام‌رسان نگاشت هدفمند دارند و به invalidateAll نمی‌افتند", () => {
  expect(KEYS_BY_EVENT["notification.created"]).toEqual(
    expect.arrayContaining([
      "notifications",
      "alerts",
      "my-notifications",
      "unread-notifications-count",
      "notifications-center",
      "sidebar-notifications",
    ].map((r) => [r])),
  );
  expect(KEYS_BY_EVENT["chat.message"]).toEqual(
    expect.arrayContaining([
      "chat-messages",
      "chat-unread",
      "chat-groups",
      "channel-messages",
      "direct-messages",
      "chat-unread-summary",
      "sidebar-notifications",
    ].map((r) => [r])),
  );
  expect(KEYS_BY_EVENT["workshop.changed"]).toEqual(
    expect.arrayContaining([["sidebar-notifications"]]),
  );
  expect(KEYS_BY_EVENT["cheque.updated"]).toEqual(
    expect.arrayContaining([["sidebar-notifications"]]),
  );
  expect(KEYS_BY_EVENT["workshop.changed"]).toEqual(
    expect.arrayContaining([["wood-station-history"], ["active-work-sessions"]]),
  );
  expect(KEYS_BY_EVENT["work-task.progress"]).toEqual(
    expect.arrayContaining([["work-tasks-count"], ["work-task-detail"]]),
  );
});

describe("07.09-F05 — همگام‌سازی مرکز کنترل، داشبورد و BI در WebSocket", () => {
  it("workshop.changed، hr.leave.changed و hr.advance.changed کلید workshop-control-center را invalidate می‌کنند", () => {
    for (const ev of ["workshop.changed", "hr.leave.changed", "hr.advance.changed"] as const) {
      expect(
        KEYS_BY_EVENT[ev].some((k) => k[0] === "workshop-control-center"),
        `${ev} باید workshop-control-center را invalidate کند`,
      ).toBe(true);
    }
    expect(
      KEYS_BY_EVENT["workshop.changed"].some((k) => k[0] === "station-batch-review"),
      "workshop.changed باید station-batch-review را invalidate کند",
    ).toBe(true);
  });

  it("sale.created و رویدادهای مالی/موجودی کلیدهای داشبورد و BI را invalidate می‌کنند", () => {
    for (const prefix of [
      "admin-dashboard",
      "dashboard-sales",
      "dashboard-profit",
      "dashboard-cheques",
      "bi-metrics",
      "bi-sales",
      "bi-profit",
      "bi-by-category",
      "bi-inventory",
    ]) {
      expect(
        KEYS_BY_EVENT["sale.created"].some((k) => k[0] === prefix),
        `sale.created باید ${prefix} را invalidate کند`,
      ).toBe(true);
    }
    expect(
      KEYS_BY_EVENT["shortage.created"].some((k) => k[0] === "inventory-shortages-dashboard"),
    ).toBe(true);
    expect(
      KEYS_BY_EVENT["workshop.changed"].some((k) => k[0] === "wood-orders-dashboard"),
    ).toBe(true);
  });
});

describe("eventsSocketUrl — پشتیبانی از پروکسی غیر-LAN (/__kardo_api)", () => {
  it("روی localhost و LAN مستقیم به پورت API وصل می‌شود", () => {
    expect(
      eventsSocketUrl("tok+1", {
        protocol: "http:",
        hostname: "localhost",
        host: "localhost:3001",
      }),
    ).toBe("ws://localhost:3000/events/ws?token=tok%2B1");

    expect(
      eventsSocketUrl("tok", {
        protocol: "http:",
        hostname: "192.168.1.50",
        host: "192.168.1.50:3001",
      }),
    ).toBe("ws://192.168.1.50:3000/events/ws?token=tok");
  });

  it("روی دامنه اینترنتی/تونل از مسیر پروکسی /__kardo_api/events/ws استفاده می‌کند", () => {
    expect(
      eventsSocketUrl("tok", {
        protocol: "https:",
        hostname: "kardo.example.com",
        host: "kardo.example.com",
      }),
    ).toBe("wss://kardo.example.com/__kardo_api/events/ws?token=tok");
  });
});
