import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { CorrectionDialog } from "./correction-dialog";
import { ReturnDialog } from "./return-dialog";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const apiMocks = vi.hoisted(() => ({
  getCorrectableLines: vi.fn(),
  createCorrection: vi.fn(),
  getReturnableLines: vi.fn(),
  createReturn: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getCorrectableLines: apiMocks.getCorrectableLines,
  createCorrection: apiMocks.createCorrection,
  getReturnableLines: apiMocks.getReturnableLines,
  createReturn: apiMocks.createReturn,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("CorrectionDialog & ReturnDialog — 02.05-F08 / HTTP LAN UUID safety", () => {
  it("CorrectionDialog بدون crypto.randomUUID (محیط HTTP محلی) کرش نمی‌کند و idempotencyKey می‌فرستد", async () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 17 + 3) & 0xff;
        return arr;
      },
      randomUUID: undefined,
    });

    apiMocks.getCorrectableLines.mockResolvedValue({
      correctable: true,
      isOpenAccount: false,
      invoice: { id: "inv-1", number: 1001, dueAmount: 0, customer: null },
      lines: [
        {
          saleLogId: "log-1",
          oldQuantity: 2,
          oldUnitPrice: 100_000,
          correctedBy: 0,
          product: { id: "p1", name: "کالای تست", unit: "عدد" },
        },
      ],
    });
    apiMocks.createCorrection.mockResolvedValue({ number: 55, amountAdjust: 100_000 });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <CorrectionDialog invoiceId="inv-1" onClose={vi.fn()} />
      </QueryClientProvider>,
    );

    const qtyInput = await screen.findByTitle(/فعلی: ۲/);
    fireEvent.change(qtyInput, { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "ادامه و بررسی" }));
    fireEvent.click(screen.getByRole("button", { name: "تأیید و ثبت اصلاحیه" }));

    await waitFor(() => expect(apiMocks.createCorrection).toHaveBeenCalledTimes(1));
    expect(apiMocks.createCorrection.mock.calls[0][0].idempotencyKey).toMatch(
      /^[0-9a-f-]{36}$/,
    );
  });

  it("ReturnDialog بدون crypto.randomUUID (محیط HTTP محلی) کرش نمی‌کند و idempotencyKey می‌فرستد", async () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 29 + 7) & 0xff;
        return arr;
      },
      randomUUID: undefined,
    });

    apiMocks.getReturnableLines.mockResolvedValue({
      returnable: true,
      isOpenAccount: false,
      customerBalance: 0,
      cashRefundable: 200_000,
      invoice: {
        id: "inv-1",
        number: 1001,
        total: 200_000,
        dueAmount: 0,
        customer: null,
      },
      lines: [
        {
          saleLogId: "log-1",
          sold: 2,
          returnable: 2,
          alreadyReturned: 0,
          effectiveUnitPrice: 100_000,
          product: { id: "p1", name: "کالای تست", unit: "عدد" },
        },
      ],
    });
    apiMocks.createReturn.mockResolvedValue({ number: 77, refundAmount: 100_000 });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <ReturnDialog invoiceId="inv-1" onClose={vi.fn()} />
      </QueryClientProvider>,
    );

    const plusBtn = await screen.findByRole("button", { name: "یک عدد بیشتر" });
    fireEvent.click(plusBtn);
    fireEvent.click(screen.getByRole("button", { name: "ثبت مرجوعی" }));

    await waitFor(() => expect(apiMocks.createReturn).toHaveBeenCalledTimes(1));
    expect(apiMocks.createReturn.mock.calls[0][0].idempotencyKey).toMatch(
      /^[0-9a-f-]{36}$/,
    );
  });
});
