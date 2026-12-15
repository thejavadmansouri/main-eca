import { describe, expect, it } from "vitest";
import {
  INTAKE_STAGE_META,
  QUOTE_EXPIRED_LABEL,
  getIntakeStageMeta,
  isQuoteExpired,
  resolveOrderIntakeStage,
} from "./intake-stage";
import type { OrderIntakeStage } from "./types";

describe("intake-stage helper", () => {
  const stages: OrderIntakeStage[] = [
    "AWAITING_MEASUREMENT",
    "ESTIMATE",
    "READY_TO_QUOTE",
    "QUOTED",
    "CONFIRMED",
    "RELEASED",
    "LOST",
  ];

  it("provides label, badge styling, and next action metadata for every intakeStage", () => {
    for (const stage of stages) {
      const meta = getIntakeStageMeta(stage);
      expect(meta).toBe(INTAKE_STAGE_META[stage]);
      expect(meta.label.trim().length).toBeGreaterThan(0);
      expect(meta.badgeClass.trim().length).toBeGreaterThan(0);
      expect(meta.nextActionLabel.trim().length).toBeGreaterThan(0);
      expect(meta.getNextActionHref("ord-123")).toMatch(/^\/admin\//);
    }
  });

  it("resolves explicit intakeStage directly and falls back cleanly for legacy orders", () => {
    expect(resolveOrderIntakeStage({ intakeStage: "ESTIMATE", status: "DRAFT" })).toBe("ESTIMATE");
    expect(resolveOrderIntakeStage({ status: "IN_PROGRESS" })).toBe("RELEASED");
    expect(resolveOrderIntakeStage({ status: "CANCELLED" })).toBe("LOST");
    expect(resolveOrderIntakeStage({ status: "DRAFT", designPending: true })).toBe("AWAITING_MEASUREMENT");
    expect(resolveOrderIntakeStage({ status: "DRAFT", isProforma: true })).toBe("QUOTED");
    expect(resolveOrderIntakeStage({ status: "DRAFT", isProforma: false })).toBe("CONFIRMED");
  });

  it("detects expired quotes only while quote is still open and quoteValidUntil is in the past", () => {
    const now = new Date("2026-06-15T12:00:00.000Z");

    expect(
      isQuoteExpired(
        {
          intakeStage: "QUOTED",
          isProforma: true,
          quoteValidUntil: "2026-06-10T12:00:00.000Z",
        },
        now,
      ),
    ).toBe(true);

    expect(
      isQuoteExpired(
        {
          intakeStage: "ESTIMATE",
          isProforma: true,
          quoteValidUntil: "2026-06-10T12:00:00.000Z",
        },
        now,
      ),
    ).toBe(true);

    expect(
      isQuoteExpired(
        {
          intakeStage: "QUOTED",
          isProforma: true,
          quoteValidUntil: "2026-06-20T12:00:00.000Z",
        },
        now,
      ),
    ).toBe(false);

    // Confirmed/released/lost orders must never warn as expired proforma
    expect(
      isQuoteExpired(
        {
          intakeStage: "CONFIRMED",
          isProforma: false,
          quoteValidUntil: "2026-06-10T12:00:00.000Z",
        },
        now,
      ),
    ).toBe(false);
    expect(
      isQuoteExpired(
        {
          intakeStage: "RELEASED",
          quoteValidUntil: "2026-06-10T12:00:00.000Z",
        },
        now,
      ),
    ).toBe(false);
    expect(
      isQuoteExpired(
        {
          intakeStage: "LOST",
          quoteValidUntil: "2026-06-10T12:00:00.000Z",
        },
        now,
      ),
    ).toBe(false);

    expect(isQuoteExpired({ intakeStage: "QUOTED", quoteValidUntil: null }, now)).toBe(false);
    expect(isQuoteExpired({ intakeStage: "QUOTED", quoteValidUntil: "not-a-date" }, now)).toBe(false);
    expect(QUOTE_EXPIRED_LABEL).toBe("پیش‌فاکتور منقضی");
  });
});
