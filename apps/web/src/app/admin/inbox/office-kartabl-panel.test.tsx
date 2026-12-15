import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OfficeKartablPanel, SecretariatPanel } from "./office-kartabl-panel";

const api = vi.hoisted(() => ({
  getOfficeKartabl: vi.fn(),
  listWorkflowTemplates: vi.fn(),
  createWorkflowTemplate: vi.fn(),
  listAdminRequests: vi.fn(),
  createAdminRequest: vi.fn(),
  getAdminRequestDetail: vi.fn(),
  decideAdminRequest: vi.fn(),
  resubmitAdminRequest: vi.fn(),
  cancelAdminRequest: vi.fn(),
  listCorrespondences: vi.fn(),
  createCorrespondence: vi.fn(),
  getCorrespondenceDetail: vi.fn(),
  referCorrespondence: vi.fn(),
  respondToCorrespondenceReferral: vi.fn(),
  archiveCorrespondence: vi.fn(),
  getStaffOptions: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  user: {
    id: "mgr-1",
    role: "MANAGER",
    permissions: [] as string[],
    fullName: "مدیر تولید",
  },
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: typeof authState) => unknown) => selector(authState),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Phase 5 — OfficeKartablPanel & SecretariatPanel", () => {
  it("صف تأیید کارتابل اداری را نمایش می‌دهد و تصمیم تأیید را با expectedVersion ثبت می‌کند", async () => {
    api.getOfficeKartabl.mockResolvedValue({
      pendingApprovals: [
        {
          stepId: "st-1",
          stepOrder: 1,
          stepTitle: "تأیید مدیر واحد",
          request: {
            id: "req-1",
            requestNumber: "REQ-1405-0001",
            title: "تعمیر دستگاه CNC",
            category: "MAINTENANCE",
            priority: "URGENT",
            confidentiality: "NORMAL",
            status: "PENDING",
            version: 2,
            requester: { id: "u-2", fullName: "رضا", username: "reza" },
            createdAt: "2026-12-15T08:00:00.000Z",
          },
        },
      ],
      openReferrals: [],
      myActiveRequests: [],
      counts: {
        pendingApprovals: 1,
        openReferrals: 0,
        myReturned: 0,
        myActiveRequests: 0,
        totalActionRequired: 1,
      },
      capabilities: { canManageOffice: true, canRegisterCorrespondence: true },
    });
    api.listWorkflowTemplates.mockResolvedValue({ items: [], canManage: true });
    api.listAdminRequests.mockResolvedValue({ items: [], total: 0, limit: 40, offset: 0 });
    api.decideAdminRequest.mockResolvedValue({
      id: "req-1",
      status: "APPROVED",
      version: 3,
      currentStepOrder: 1,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <OfficeKartablPanel />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("تعمیر دستگاه CNC")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "تأیید" }));
    const confirmBtn = await screen.findByRole("button", { name: "ثبت قطعی تصمیم" });
    fireEvent.click(confirmBtn);

    await waitFor(() =>
      expect(api.decideAdminRequest).toHaveBeenCalledWith(
        "req-1",
        expect.objectContaining({ action: "APPROVE", expectedVersion: 2 }),
      ),
    );
  });

  it("ارجاع باز دبیرخانه را نمایش می‌دهد و اقدام انجام شد را با یادداشت ثبت می‌کند", async () => {
    api.getOfficeKartabl.mockResolvedValue({
      pendingApprovals: [],
      openReferrals: [
        {
          id: "ref-1",
          correspondenceId: "cor-1",
          fromUserId: "mgr-1",
          toUserId: "mgr-1",
          instruction: "تا پایان وقت اداری پاسخ دهید",
          status: "OPEN",
          createdAt: "2026-12-15T08:00:00.000Z",
          fromUser: { id: "sec-1", fullName: "دبیرخانه", username: "sec" },
          correspondence: {
            id: "cor-1",
            registryNumber: "SEC-1405-0001",
            direction: "INCOMING",
            subject: "ابلاغیه ایمنی کارگاه",
            priority: "HIGH",
            confidentiality: "NORMAL",
            status: "IN_PROGRESS",
            createdAt: "2026-12-15T07:30:00.000Z",
          },
        },
      ],
      myActiveRequests: [],
      counts: {
        pendingApprovals: 0,
        openReferrals: 1,
        myReturned: 0,
        myActiveRequests: 0,
        totalActionRequired: 1,
      },
      capabilities: { canManageOffice: true, canRegisterCorrespondence: true },
    });
    api.listCorrespondences.mockResolvedValue({
      items: [],
      total: 0,
      canRegister: true,
      limit: 40,
      offset: 0,
    });
    api.respondToCorrespondenceReferral.mockResolvedValue({
      id: "ref-1",
      status: "DONE",
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <SecretariatPanel />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("ابلاغیه ایمنی کارگاه")).toBeTruthy();
    const noteInput = screen.getByPlaceholderText("یادداشت اقدام یا پاسخ ارجاع…");
    fireEvent.change(noteInput, { target: { value: "اقدام ایمنی انجام شد" } });
    fireEvent.click(screen.getByRole("button", { name: "اقدام انجام شد" }));

    await waitFor(() =>
      expect(api.respondToCorrespondenceReferral).toHaveBeenCalledWith("ref-1", {
        status: "DONE",
        responseNote: "اقدام ایمنی انجام شد",
      }),
    );
  });
});
