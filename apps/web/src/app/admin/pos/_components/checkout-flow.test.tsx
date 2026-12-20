import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { CheckoutFlow } from "./checkout-flow";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const apiMocks = vi.hoisted(() => ({
  creditCheck: vi.fn(),
  searchCustomers: vi.fn().mockResolvedValue([]),
  createCustomer: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  creditCheck: apiMocks.creditCheck,
  searchCustomers: apiMocks.searchCustomers,
  createCustomer: apiMocks.createCustomer,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CheckoutFlow — تسویه ساده شده صندوق", () => {
  it("گزینه ادامه نقدی گذری، روش‌های پرداخت و دکمه پرداخت ترکیبی/چک را نمایش می‌دهد", () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const onOpenFullPayment = vi.fn();

    render(
      <QueryClientProvider client={client}>
        <CheckoutFlow
          open={true}
          total={5_000_000}
          lineCount={2}
          customer={null}
          pending={false}
          onCustomerChange={vi.fn()}
          onSubmit={vi.fn()}
          onOpenFullPayment={onOpenFullPayment}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );

    const walkInBtn = screen.getByRole("button", {
      name: /ادامه به‌صورت فروش نقدی گذری/,
    });
    fireEvent.click(walkInBtn);

    const multiPayBtn = screen.getByRole("button", {
      name: /پرداخت ترکیبی \/ چک/,
    });
    fireEvent.click(multiPayBtn);
    expect(onOpenFullPayment).toHaveBeenCalledTimes(1);
  });

  it("02.05-F03: در حساب‌باز با عبور از سقف اعتبار، پیام مسدودکننده نشان می‌دهد، دکمه ثبت خاموش می‌شود و Enter ثبت نمی‌کند", async () => {
    apiMocks.creditCheck.mockResolvedValue({
      limit: 1_000_000,
      currentDebt: 800_000,
      projected: 1_100_000,
      available: 200_000,
      exceeded: true,
      exceededBy: 100_000,
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const onSubmit = vi.fn();

    render(
      <QueryClientProvider client={client}>
        <CheckoutFlow
          open={true}
          total={300_000}
          lineCount={1}
          customer={{
            id: "cust-1",
            firstName: "علی",
            lastName: "رضایی",
            fullName: "علی رضایی",
            phones: [],
          }}
          pending={false}
          onCustomerChange={vi.fn()}
          onSubmit={onSubmit}
          onOpenFullPayment={vi.fn()}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /حساب‌باز/ }));
    await waitFor(() =>
      expect(apiMocks.creditCheck).toHaveBeenCalledWith("cust-1", 300_000),
    );

    expect(await screen.findByText(/سقف اعتبار مشتری تکمیل است/)).toBeTruthy();
    expect(screen.queryByText(/ثبت می‌شود، ولی حواستان باشد/)).toBeNull();

    const submitBtn = screen.getByRole("button", {
      name: /ثبت فاکتور/,
    }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("02.05-F08: وقتی requireCustomer=true و مشتری انتخاب نشده، Enter روی فیلد خالی و Space به پرداخت/ثبت نقدی نمی‌رود", () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const onSubmit = vi.fn();

    render(
      <QueryClientProvider client={client}>
        <CheckoutFlow
          open={true}
          total={500_000}
          lineCount={1}
          customer={null}
          pending={false}
          requireCustomer={true}
          onCustomerChange={vi.fn()}
          onSubmit={onSubmit}
          onOpenFullPayment={vi.fn()}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );

    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Enter" });
    expect(screen.queryByRole("button", { name: /ثبت فاکتور/ })).toBeNull();

    fireEvent.keyDown(dialog, { key: " ", code: "Space" });
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
