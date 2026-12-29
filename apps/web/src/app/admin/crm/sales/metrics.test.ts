import { describe, it, expect } from "vitest";
import { advice, kpis, Lead, month, phoneKey, Task } from "./metrics";
const at = "2026-11-30T20:30:00Z";
const lead = {
  id: "a",
  stage: "LEAD",
  stageSince: at,
  createdAt: at,
  expectedCloseDate: at,
  estimatedValue: 200,
  probability: 40,
  activities: [],
} as unknown as Lead;
describe("sales metrics", () => {
  it("uses Tehran midnight for the calendar boundary", () => {
    expect(month(at)).toBe("2026-12");
    expect(month("2026-11-30T20:29:59Z")).toBe("2026-11");
  });
  it("excludes undated, lost and closed deals from weighted open forecasts", () => {
    const stats = kpis(
      [
        lead,
        { ...lead, stage: "LOST" },
        { ...lead, stage: "WON" },
        { ...lead, expectedCloseDate: null },
        { ...lead, stage: "WON", stageSince: null },
      ],
      "2026-12",
    );
    expect(stats).toMatchObject({
      amount: 200,
      forecast: 80,
      won: 1,
      rate: 50,
    });
    expect(kpis([], "2026-12").rate).toBeNull();
  });
  it("normalizes Persian, Arabic and international numbers without trimming landlines", () => {
    expect(phoneKey("+98 ۹۱۲-۱۲۳۴۵۶۷")).toBe("09121234567");
    expect(phoneKey("٠٩١٢١٢٣٤٥٦٧")).toBe("09121234567");
    expect(phoneKey("021-12345678")).toBe("02112345678");
  });
  it("ignores completed and unrelated tasks when flagging risk", () => {
    const task = { leadId: "a", dueAt: at } as Task;
    const now = Date.parse(at) + 60000;
    expect(
      advice(
        lead,
        [
          { ...task, doneAt: at },
          { ...task, leadId: "b" },
        ],
        undefined,
        now,
      ).overdue,
    ).toBe(false);
    expect(advice(lead, [task], undefined, now)).toMatchObject({
      overdue: true,
      score: 20,
    });
  });
});
