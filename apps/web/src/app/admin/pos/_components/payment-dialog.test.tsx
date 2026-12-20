import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { PaymentDialog } from "./payment-dialog";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const apiMocks = vi.hoisted(() => ({
  creditCheck: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  creditCheck: apiMocks.creditCheck,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderDialog(
  props: Partial<React.ComponentProps<typeof PaymentDialog>> = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const onConfirm = vi.fn();
  const res = render(
    <QueryClientProvider client={client}>
      <PaymentDialog
        open={true}
        total={300_000}
        hasCustomer={true}
        customerId="cust-1"
        customerCreditDays={30}
        onConfirm={onConfirm}
        onClose={vi.fn()}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { onConfirm, ...res };
}

describe("PaymentDialog — 02.05-F03, 02.05-F04, 02.05-F09", () => {
  it("02.05-F03: در انتخاب نسیه با عبور از سقف اعتبار، خطای مسدودکننده نشان می‌دهد و دکمه تأیید را غیرفعال می‌کند", async () => {
    apiMocks.creditCheck.mockResolvedValue({
      limit: 1_000_000,
      currentDebt: 800_000,
      projected: 1_100_000,
      available: 200_000,
      exceeded: true,
      exceededBy: 100_000,
    });

    const { onConfirm } = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "نسیه" }));

    await waitFor(() =>
      expect(apiMocks.creditCheck).toHaveBeenCalledWith("cust-1", 300_000),
    );
    expect(await screen.findByText(/سقف اعتبار مشتری تکمیل است/)).toBeTruthy();

    const confirmBtn = screen.getByRole("button", {
      name: /تأیید پرداخت|در حال ثبت/,
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);
    fireEvent.click(confirmBtn);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("02.05-F04: در حالت pending=true دکمه تأیید قفل می‌شود و دابل‌کلیک فقط صفر بار onConfirm می‌زند", () => {
    apiMocks.creditCheck.mockResolvedValue({
      limit: 0,
      currentDebt: 0,
      projected: 300_000,
      available: null,
      exceeded: false,
      exceededBy: 0,
    });

    const { onConfirm } = renderDialog({ pending: true });

    const confirmBtn = screen.getByRole("button", {
      name: /در حال ثبت/,
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("02.05-F04: با انتخاب مهلت نسیه از customerCreditDays، تاریخ سررسید محاسبه و به onConfirm ارسال می‌شود", async () => {
    apiMocks.creditCheck.mockResolvedValue({
      limit: 5_000_000,
      currentDebt: 0,
      projected: 300_000,
      available: 5_000_000,
      exceeded: false,
      exceededBy: 0,
    });

    const { onConfirm } = renderDialog({ customerCreditDays: 30 });

    fireEvent.click(screen.getByRole("button", { name: "نسیه" }));
    await waitFor(() => expect(apiMocks.creditCheck).toHaveBeenCalled());

    // انتخاب چیپ «۳۰ روز» یا انتخاب پیش‌فرض مهلت مشتری
    const chip30 = screen.getByRole("button", { name: /۳۰ روز/ });
    fireEvent.click(chip30);

    const confirmBtn = screen.getByRole("button", {
      name: "تأیید پرداخت",
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const [payments, dueDate] = onConfirm.mock.calls[0];
    expect(payments).toEqual([{ method: "CREDIT", amount: 300_000 }]);
    expect(typeof dueDate).toBe("string");
    const daysAhead =
      (new Date(dueDate).getTime() - Date.now()) / (24 * 3600 * 1000);
    expect(daysAhead).toBeGreaterThan(28);
    expect(daysAhead).toBeLessThan(32);
  });
});
