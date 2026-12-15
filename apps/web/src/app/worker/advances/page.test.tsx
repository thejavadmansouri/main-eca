import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  getMyProfile: vi.fn(),
  getSalaryAdvances: vi.fn(),
  createSalaryAdvance: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: () => ({ user: { id: "u1", fullName: "کارگر", role: "STAFF" } }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/lib/api", () => ({
  getMyProfile: mocks.getMyProfile,
  getSalaryAdvances: mocks.getSalaryAdvances,
  createSalaryAdvance: mocks.createSalaryAdvance,
}));

import WorkerAdvancesPage from "./page";

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <WorkerAdvancesPage />
    </QueryClientProvider>,
  );
}

describe("WorkerAdvancesPage (BUG-07)", () => {
  beforeEach(() => {
    mocks.getMyProfile.mockReset();
    mocks.getSalaryAdvances.mockReset();
    mocks.createSalaryAdvance.mockReset();
    mocks.toast.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows inline notice and disables submit when employee profile is null", async () => {
    mocks.getMyProfile.mockResolvedValue({ id: "u1", employee: null });

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^درخواست مساعده$/ }));

    await waitFor(() => {
      expect(
        screen.getByText("پرونده پرسنلی شما هنوز ثبت نشده؛ لطفاً به مدیر اطلاع دهید"),
      ).toBeTruthy();
    });

    const submitBtn = screen.getByRole("button", { name: /ثبت و ارسال درخواست/ }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  it("renders inline validation and API errors visibly inside the modal form", async () => {
    mocks.getMyProfile.mockResolvedValue({ id: "u1", employee: { id: "emp-1" } });
    mocks.getSalaryAdvances.mockResolvedValue([]);
    mocks.createSalaryAdvance.mockRejectedValueOnce(new Error("سقف مساعده ماهانه پر شده است"));

    renderPage();

    await waitFor(() => {
      expect(mocks.getMyProfile).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: /^درخواست مساعده$/ }));

    const submitBtn = screen.getByRole("button", { name: /ثبت و ارسال درخواست/ }) as HTMLButtonElement;
    await waitFor(() => expect(submitBtn.disabled).toBe(false));

    // Validation error when amount is 0
    fireEvent.click(submitBtn);
    expect(screen.getByText(/لطفاً مبلغ مساعده درخواستی را به/)).toBeTruthy();

    // Enter amount and trigger API error
    const amountInput = screen.getByPlaceholderText("۰");
    fireEvent.change(amountInput, { target: { value: "5000000" } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mocks.createSalaryAdvance).toHaveBeenCalled();
      expect(screen.getByText("سقف مساعده ماهانه پر شده است")).toBeTruthy();
    });
  });
});
