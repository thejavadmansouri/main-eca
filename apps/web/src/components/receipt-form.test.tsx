import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { ReceiptForm } from "./receipt-form";

const api = vi.hoisted(() => ({
  createReceipt: vi.fn().mockResolvedValue({
    id: "rec-1",
    number: 101,
    amount: 500000,
  }),
  getTreasuryAccounts: vi.fn().mockResolvedValue([
    {
      id: "acc-1",
      name: "صندوق مرکزی",
      type: "CASH_DESK",
      balance: 10000000,
      isActive: true,
    },
  ]),
  getShopSettings: vi.fn().mockResolvedValue({
    chequeRateBp: 0,
    chequeRateMode: "MONTHLY",
  }),
}));

vi.mock("@/lib/api", () => api);
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ReceiptForm (Employee & Quick Settlement)", () => {
  it("در حالت پرسنلی (OUT) علت پرداخت الزامی است و با receiptKind=EMPLOYEE ارسال می‌شود", async () => {
    const onDone = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ReceiptForm
          receiptKind="EMPLOYEE"
          employeeId="emp-1"
          employeeName="رضا کریمی"
          direction="OUT"
          onDone={onDone}
        />
      </QueryClientProvider>,
    );

    const inputs = screen.getAllByRole("textbox");
    // [0] = reason input, [1] = MoneyInput (amount), [2] = note input
    const amountInput = inputs.find((el) => el.getAttribute("inputmode") === "numeric")!;
    fireEvent.change(amountInput, { target: { value: "500000" } });

    const submitBtn = screen.getByRole("button", { name: "ثبت پرداخت پرسنلی" }) as HTMLButtonElement;
    // بدون علت پرداخت، دکمه غیرفعال است
    expect(submitBtn.disabled).toBe(true);

    const presetBtn = screen.getByRole("button", { name: "مساعده حقوق" });
    fireEvent.click(presetBtn);

    await waitFor(() => expect(submitBtn.disabled).toBe(false));
    fireEvent.click(submitBtn);

    await waitFor(() => expect(api.createReceipt).toHaveBeenCalledTimes(1));
    expect(api.createReceipt).toHaveBeenCalledWith(
      expect.objectContaining({
        receiptKind: "EMPLOYEE",
        employeeId: "emp-1",
        direction: "OUT",
        reason: "مساعده حقوق",
      }),
    );
  });
});
