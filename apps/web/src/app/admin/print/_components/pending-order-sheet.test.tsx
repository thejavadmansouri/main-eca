import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { PendingOrderSheet, type PendingOrderPrintData } from "./pending-order-sheet";

const getShopSettings = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ getShopSettings }));

afterEach(() => {
  cleanup();
  getShopSettings.mockReset();
});

describe("PendingOrderSheet", () => {
  it("renders سند خلاصه سفارش در انتظار with Jalali dates, colleague/customer info, item breakdown, and totals", () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    getShopSettings.mockResolvedValue({
      name: "کارگاه چوب کاردو",
      phone: "02155551234",
      address: "شهرک صنعتی",
    });

    const order: PendingOrderPrintData = {
      id: "ord-1",
      code: "WOOD-1405-1024",
      status: "DRAFT",
      projectTitle: "کابینت آشپزخانه واحد ۳",
      projectOrigin: "COLLABORATOR_REFERRAL",
      customerName: "احمد بهرامی",
      customerPhone: "09120001122",
      deliveryDestination: "PROJECT_ADDRESS",
      deliveryAddress: "تهران، سعادت‌آباد",
      createdAt: "2026-08-18T08:00:00.000Z",
      dueDate: "1405/06/10",
      priority: 2,
      estimatedMinutes: 180,
      totalCost: 9_000_000,
      customRoute: ["SAW", "EDGE", "ASSM"],
      referrer: {
        fullName: "حسین معمار",
        phones: [{ phone: "09123334455" }],
      },
      initialMaterials: {
        priceLines: [
          {
            id: "l1",
            name: "ورق ام‌دی‌اف مغز سبز ۱۶ میل",
            material: "پاک‌چوب",
            dimensions: "2800 × 1220",
            color: "سفید",
            quantity: 4,
            unit: "ورق",
            unitPrice: 2_500_000,
            totalPrice: 10_000_000,
          },
        ],
        pricingSummary: {
          subTotal: 10_000_000,
          discountAmount: 1_000_000,
          finalTotal: 9_000_000,
          depositPercent: 40,
          depositAmount: 3_600_000,
          balanceAmount: 5_400_000,
          validityDays: 7,
        },
      },
    };

    render(
      <QueryClientProvider client={client}>
        <PendingOrderSheet order={order} size="a4" />
      </QueryClientProvider>,
    );

    expect(screen.getByText("سند خلاصه سفارش در انتظار")).toBeTruthy();
    expect(screen.getByText("WOOD-۱۴۰۵-۱۰۲۴")).toBeTruthy();
    expect(screen.getByText("احمد بهرامی")).toBeTruthy();
    expect(screen.getByText("حسین معمار")).toBeTruthy();
    expect(screen.getByText("معرفی همکار")).toBeTruthy();
    expect(screen.getByText("۱۴۰۵/۰۶/۱۰")).toBeTruthy();
    expect(screen.getByText("۱۴۰۵/۰۵/۲۷")).toBeTruthy();
    expect(screen.getByText(/ورق ام‌دی‌اف مغز سبز ۱۶ میل/)).toBeTruthy();
    expect(screen.getAllByText(/۱۰٬۰۰۰٬۰۰۰/).length).toBeGreaterThan(0);
    expect(screen.getByText(/۹٬۰۰۰٬۰۰۰/)).toBeTruthy();
    expect(screen.getByText(/۳٬۶۰۰٬۰۰۰/)).toBeTruthy();
    expect(screen.getByText(/۵٬۴۰۰٬۰۰۰/)).toBeTruthy();
    expect(screen.queryByText(/2026/)).toBeNull();
  });
});
