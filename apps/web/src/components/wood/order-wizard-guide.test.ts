import { describe, expect, it } from "vitest";
import { evaluateOrderPostSubmitStatus } from "./order-wizard-guide";

describe("evaluateOrderPostSubmitStatus", () => {
  const fixedNow = new Date("2026-06-15T12:00:00.000Z");

  it("maps each intakeStage to the exact guidance state without parsing notes", () => {
    const measurement = evaluateOrderPostSubmitStatus(
      {
        id: "ord-1",
        code: "WOOD-1405-0001",
        intakeStage: "AWAITING_MEASUREMENT",
        status: "DRAFT",
      },
      fixedNow,
    );
    expect(measurement.intakeStage).toBe("AWAITING_MEASUREMENT");
    expect(measurement.badgeLabel).toBe("در انتظار اندازه‌گیری");
    expect(measurement.nextActionHref).toBe("/admin/wood-industry?order=ord-1");
    expect(measurement.isQueueActive).toBe(false);
    expect(measurement.isQuoteExpired).toBe(false);

    const estimate = evaluateOrderPostSubmitStatus(
      {
        id: "ord-2",
        code: "WOOD-1405-0002",
        intakeStage: "ESTIMATE",
        status: "DRAFT",
        isProforma: true,
      },
      fixedNow,
    );
    expect(estimate.intakeStage).toBe("ESTIMATE");
    expect(estimate.badgeLabel).toBe("برآورد تخمینی");
    expect(estimate.nextActionHref).toBe("/admin/print/quotation/ord-2");

    const readyToQuote = evaluateOrderPostSubmitStatus(
      {
        id: "ord-3",
        code: "WOOD-1405-0003",
        intakeStage: "READY_TO_QUOTE",
        status: "DRAFT",
      },
      fixedNow,
    );
    expect(readyToQuote.intakeStage).toBe("READY_TO_QUOTE");
    expect(readyToQuote.badgeLabel).toBe("آماده قیمت‌گذاری");

    const quoted = evaluateOrderPostSubmitStatus(
      {
        id: "ord-4",
        code: "WOOD-1405-0004",
        intakeStage: "QUOTED",
        status: "DRAFT",
        isProforma: true,
        quoteValidUntil: "2026-06-22T12:00:00.000Z",
      },
      fixedNow,
    );
    expect(quoted.intakeStage).toBe("QUOTED");
    expect(quoted.badgeLabel).toBe("پیش‌فاکتور استعلامی");
    expect(quoted.isQuoteExpired).toBe(false);

    const confirmed = evaluateOrderPostSubmitStatus(
      {
        id: "ord-5",
        code: "WOOD-1405-0005",
        intakeStage: "CONFIRMED",
        status: "DRAFT",
        isProforma: false,
      },
      fixedNow,
    );
    expect(confirmed.intakeStage).toBe("CONFIRMED");
    expect(confirmed.badgeLabel).toBe("تأییدشده (منتظر آزادسازی)");
    expect(confirmed.isQueueActive).toBe(false);

    const released = evaluateOrderPostSubmitStatus(
      {
        id: "ord-6",
        code: "WOOD-1405-0006",
        intakeStage: "RELEASED",
        status: "IN_PROGRESS",
        currentStage: "SAW",
      },
      fixedNow,
    );
    expect(released.intakeStage).toBe("RELEASED");
    expect(released.isQueueActive).toBe(true);
    expect(released.stationName).toBe("SAW");
    expect(released.nextActionHref).toBe("/admin/shop-floor");

    const lost = evaluateOrderPostSubmitStatus(
      {
        id: "ord-7",
        code: "WOOD-1405-0007",
        intakeStage: "LOST",
        status: "CANCELLED",
      },
      fixedNow,
    );
    expect(lost.intakeStage).toBe("LOST");
    expect(lost.badgeLabel).toBe("لغو / از دست رفته");
  });

  it("ignores arbitrary notes text and only uses structured intakeStage / status fields", () => {
    const orderWithMisleadingNotes = {
      id: "ord-8",
      code: "WOOD-1405-0008",
      intakeStage: "CONFIRMED",
      status: "DRAFT",
      isProforma: false,
      notes: "نیاز به اندازه‌گیری و پیش‌فاکتور",
    } as any;

    const guidance = evaluateOrderPostSubmitStatus(orderWithMisleadingNotes, fixedNow);
    expect(guidance.intakeStage).toBe("CONFIRMED");
    expect(guidance.badgeLabel).toBe("تأییدشده (منتظر آزادسازی)");
  });

  it("flags expired proforma quotes with a warning while keeping QUOTED stage", () => {
    const expiredQuote = evaluateOrderPostSubmitStatus(
      {
        id: "ord-9",
        code: "WOOD-1405-0009",
        intakeStage: "QUOTED",
        status: "DRAFT",
        isProforma: true,
        quoteValidUntil: "2026-06-10T12:00:00.000Z",
      },
      fixedNow,
    );

    expect(expiredQuote.intakeStage).toBe("QUOTED");
    expect(expiredQuote.isQuoteExpired).toBe(true);
    expect(expiredQuote.quoteExpiredLabel).toBe("پیش‌فاکتور منقضی");
    expect(expiredQuote.description).toContain("مهلت اعتبار پیش‌فاکتور به پایان رسیده است");
  });
});
