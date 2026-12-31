import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PayrollSlipRow } from "@/lib/types";
import { ReverseSalaryDialog } from "./reverse-salary-dialog";

const api = vi.hoisted(() => ({ reverseSalaryPayment: vi.fn() }));
vi.mock("@/lib/api", () => api);
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function show(amount: number) {
  const close = vi.fn();
  const slip = { id: "s", status: "PAID", netPayable: amount, voucherId: "v" } as PayrollSlipRow;
  render(<QueryClientProvider client={new QueryClient()}>
    <ReverseSalaryDialog slip={slip} close={close} />
  </QueryClientProvider>);
  return close;
}
it("requires confirmation and a reason before submitting the original voucher", async () => {
  api.reverseSalaryPayment.mockResolvedValueOnce({ reversalId: "r" });
  const close = show(300);
  const send = screen.getByRole("button", {name:"ثبت سند معکوس"});
  fireEvent.click(send);
  expect(api.reverseSalaryPayment).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox"),{target:{value:"  returned once  "}});
  fireEvent.click(send);
  expect(api.reverseSalaryPayment).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(send);
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(api.reverseSalaryPayment).toHaveBeenCalledWith("s","v","returned once");
});
it("keeps zero-settlement conflicts visible without closing", async () => {
  api.reverseSalaryPayment.mockRejectedValueOnce(new Error("conflict"));
  const close = show(0);
  expect(screen.getByText(/ماندهٔ خزانه تغییر نمی‌کند/)).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox"),{target:{value:"undo recovery"}});
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", {name:"ثبت سند معکوس"}));
  expect((await screen.findByRole("alert")).textContent).toContain("conflict");
  expect(close).not.toHaveBeenCalled();
});
