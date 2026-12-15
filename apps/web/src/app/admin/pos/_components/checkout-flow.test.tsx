import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { CheckoutFlow } from "./checkout-flow";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

afterEach(() => cleanup());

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
});
