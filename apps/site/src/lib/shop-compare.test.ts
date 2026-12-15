import { beforeEach, describe, expect, it } from "vitest";
import { MAX_COMPARE_ITEMS, useShopCompare } from "./shop-compare";

describe("useShopCompare store", () => {
  beforeEach(() => {
    useShopCompare.getState().clear();
  });

  it("adds, toggles off, and enforces MAX_COMPARE_ITEMS limit", () => {
    for (let i = 1; i <= MAX_COMPARE_ITEMS; i++) {
      const res = useShopCompare.getState().toggle(`prod-${i}`);
      expect(res).toEqual({ added: true, full: false });
    }
    expect(useShopCompare.getState().ids).toEqual([
      "prod-1",
      "prod-2",
      "prod-3",
      "prod-4",
    ]);

    // ۵مین کالا نباید اضافه شود
    const over = useShopCompare.getState().toggle("prod-5");
    expect(over).toEqual({ added: false, full: true });
    expect(useShopCompare.getState().ids).toHaveLength(MAX_COMPARE_ITEMS);

    // تاگل مجدد کالای موجود آن را حذف می‌کند
    const removed = useShopCompare.getState().toggle("prod-2");
    expect(removed).toEqual({ added: false, full: false });
    expect(useShopCompare.getState().ids).toEqual(["prod-1", "prod-3", "prod-4"]);
  });
});
