import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const apiMocks = vi.hoisted(() => ({
  getEmployeeById: vi.fn(),
  getEmployeeWorkshop: vi.fn(),
  getDepartments: vi.fn(),
  getHrRulingTypes: vi.fn(),
  getPayrollPeriods: vi.fn(),
  calculatePayrollSlip: vi.fn(),
  deleteContract: vi.fn(),
  downloadHrDocumentPage: vi.fn(),
  getAvailableEmployeeAccounts: vi.fn(),
  getEmployeeDocuments: vi.fn(),
  getHrDocumentBlobUrl: vi.fn(),
  getHrOnboardingCapabilities: vi.fn(),
  manageEmployeeAccount: vi.fn(),
  uploadEmployeeAvatar: vi.fn(),
  deleteEmployeeAvatar: vi.fn(),
  getEmployeeSummary: vi.fn(),
  createEmployeeProfileRecord: vi.fn(),
  deleteEmployeeProfileRecord: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "emp-1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    ...apiMocks,
  };
});
vi.mock("@/components/design-preview/use-kardo-design-mode", () => ({
  useKardoDesignMode: () => "classic",
}));
vi.mock("@/components/profile-avatar", () => ({
  ProfileAvatar: () => <div data-testid="avatar" />,
  ProfileAvatarDialog: () => null,
}));
vi.mock("./employees/[id]/_components/hr-kiosk-attendance-panel", () => ({
  HrKioskAttendancePanel: () => <div />,
}));
vi.mock("./employee-summary-card", () => ({
  EmployeeSummaryCard: () => <div />,
}));
vi.mock("./employee-dialog", () => ({ EmployeeDialog: () => null }));
vi.mock("./decree-dialog", () => ({ DecreeDialog: () => null }));
vi.mock("./decree-print-dialog", () => ({ DecreePrintDialog: () => null }));
vi.mock("./payslip-print-dialog", () => ({ PayslipPrintDialog: () => null }));

import EmployeeProfilePage from "./employees/[id]/page";

describe("06.05-F09 EmployeeProfilePage bankAccount null check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.getEmployeeById.mockResolvedValue({
      id: "emp-1",
      firstName: "علی",
      lastName: "رضایی",
      nationalId: "0011223344",
      mobile: "09120001122",
      personnelCode: "1001",
      jobTitle: "اپراتور برش",
      hireDate: "2025-03-21T00:00:00.000Z",
      isActive: true,
      childrenCount: 0,
      bankAccount: null,
      iban: null,
      contracts: [],
      payrollSlips: [],
    });
    apiMocks.getDepartments.mockResolvedValue([]);
    apiMocks.getHrRulingTypes.mockResolvedValue([]);
    apiMocks.getPayrollPeriods.mockResolvedValue([]);
    apiMocks.getHrOnboardingCapabilities.mockResolvedValue({ canViewDocuments: false });
    apiMocks.getEmployeeSummary.mockRejectedValue(new Error("skip"));
  });

  afterEach(() => {
    cleanup();
  });

  it("renders ثبت نشده when employee.bankAccount is null and never invents بانک ملی ایران", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <EmployeeProfilePage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("نام بانک عامل:")).toBeTruthy();
    expect(screen.getByText("ثبت نشده")).toBeTruthy();
    expect(screen.queryByText(/بانک ملی ایران/)).toBeNull();
  });
});
