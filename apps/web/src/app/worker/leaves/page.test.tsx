import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  getMyProfile: vi.fn(),
  getLeaves: vi.fn(),
  getLeaveBalance: vi.fn(),
  createLeave: vi.fn(),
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
  getLeaves: mocks.getLeaves,
  getLeaveBalance: mocks.getLeaveBalance,
  createLeave: mocks.createLeave,
}));

import WorkerLeavesPage from "./page";

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <WorkerLeavesPage />
    </QueryClientProvider>,
  );
}

describe("WorkerLeavesPage (BUG-07)", () => {
  beforeEach(() => {
    mocks.getMyProfile.mockReset();
    mocks.getLeaves.mockReset();
    mocks.getLeaveBalance.mockReset();
    mocks.createLeave.mockReset();
    mocks.toast.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows inline notice and disables submit when employee profile is null", async () => {
    mocks.getMyProfile.mockResolvedValue({ id: "u1", employee: null });

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /درخواست جدید/ }));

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
    mocks.getLeaveBalance.mockResolvedValue({
      year: 1405,
      totalEntitledDays: 30,
      usedDays: 2,
      usedHourlyHours: 0,
      remainingDays: 28,
      sickDays: 0,
    });
    mocks.getLeaves.mockResolvedValue([]);
    mocks.createLeave.mockRejectedValueOnce(new Error("تداخل با مرخصی قبلی"));

    renderPage();

    await waitFor(() => {
      expect(mocks.getMyProfile).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: /درخواست جدید/ }));

    // Validation error without startDate
    const submitBtn = screen.getByRole("button", { name: /ثبت و ارسال درخواست/ }) as HTMLButtonElement;
    await waitFor(() => expect(submitBtn.disabled).toBe(false));
    fireEvent.click(submitBtn);

    expect(screen.getByText("تاریخ شروع الزامی است")).toBeTruthy();

    // Fill 1405/09/20 for both start & end and trigger API error
    const dayInputs = screen.getAllByLabelText("روز");
    const monthInputs = screen.getAllByLabelText("ماه");
    const yearInputs = screen.getAllByLabelText("سال");

    fireEvent.change(dayInputs[0], { target: { value: "20" } });
    fireEvent.change(monthInputs[0], { target: { value: "9" } });
    fireEvent.change(yearInputs[0], { target: { value: "1405" } });

    fireEvent.change(dayInputs[1], { target: { value: "20" } });
    fireEvent.change(monthInputs[1], { target: { value: "9" } });
    fireEvent.change(yearInputs[1], { target: { value: "1405" } });

    await waitFor(() => {
      expect(screen.getByText("۱ روز")).toBeTruthy();
    });

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mocks.createLeave).toHaveBeenCalledTimes(1);
      expect(mocks.createLeave.mock.calls[0][0]).toMatchObject({
        employeeId: "emp-1",
        startDate: "2026-12-11T12:00:00.000Z",
        endDate: "2026-12-11T12:00:00.000Z",
        days: 1,
      });
      expect(screen.getByText("تداخل با مرخصی قبلی")).toBeTruthy();
    });
  });
});
