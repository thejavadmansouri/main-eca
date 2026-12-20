import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OfficeKartablPanel, SecretariatPanel } from "./office-kartabl-panel";
import { setCurrencyConfig } from "@/lib/currency";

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

const toastSpy = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => api);
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: typeof authState) => unknown) => selector(authState),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: toastSpy }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  authState.user = {
    id: "mgr-1",
    role: "MANAGER",
    permissions: [],
    fullName: "مدیر تولید",
  };
});

describe("Stage 5C — OfficeKartablPanel & SecretariatPanel Fixes", () => {
  it("STAB-49: request detail dialog renders formData with field labels AND inline decision buttons for eligible approver", async () => {
    api.getOfficeKartabl.mockResolvedValue({
      counts: { pendingApprovals: 1, myRequests: 0, pendingReferrals: 0 },
      pendingApprovals: [
        {
          stepId: "st-1",
          stepOrder: 1,
          stepTitle: "تأیید سرپرست",
          request: {
            id: "req-49",
            requestNumber: "REQ-1405-0049",
            title: "درخواست خرید مته CNC",
            category: "PURCHASE",
            priority: "HIGH",
            confidentiality: "NORMAL",
            status: "PENDING",
            version: 1,
            requesterUserId: "u-worker",
            requester: { id: "u-worker", fullName: "رضا", username: "reza" },
            createdAt: "2026-12-15T08:00:00.000Z",
          },
        },
      ],
      myRequests: [],
      pendingReferrals: [],
    });
    api.listWorkflowTemplates.mockResolvedValue([]);
    api.listAdminRequests.mockResolvedValue({
      items: [
        {
          id: "req-49",
          requestNumber: "REQ-1405-0049",
          title: "درخواست خرید مته CNC",
          category: "PURCHASE",
          priority: "HIGH",
          confidentiality: "NORMAL",
          status: "PENDING",
          currentStepOrder: 1,
          version: 1,
          requesterUserId: "u-worker",
          requester: { id: "u-worker", fullName: "رضا", username: "reza" },
          steps: [{ id: "st-1", stepOrder: 1, title: "تأیید سرپرست", status: "PENDING" }],
          createdAt: "2026-12-15T08:00:00.000Z",
        },
      ],
      total: 1,
    });
    api.getAdminRequestDetail.mockResolvedValue({
      id: "req-49",
      requestNumber: "REQ-1405-0049",
      title: "درخواست خرید مته CNC",
      description: "نیاز فوری خط برش و سی‌ان‌سی",
      category: "PURCHASE",
      priority: "HIGH",
      confidentiality: "NORMAL",
      status: "PENDING",
      currentStepOrder: 1,
      version: 1,
      requesterUserId: "u-worker",
      canDecideCurrentStep: true,
      canCancel: false,
      template: {
        id: "tpl-1",
        name: "خرید ابزار",
        fieldSchema: [
          { key: "diameterMm", label: "قطر مته (میلی‌متر)", type: "number", required: true },
          { key: "vendorNote", label: "توضیح تامین‌کننده", type: "text", required: false },
        ],
      },
      formData: {
        diameterMm: "8",
        vendorNote: "برند الماسه",
      },
      steps: [
        {
          id: "st-1",
          stepOrder: 1,
          title: "تأیید سرپرست",
          approverUserId: "mgr-1",
          status: "PENDING",
        },
      ],
      history: [],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <OfficeKartablPanel />
      </QueryClientProvider>,
    );

    const detailBtn = await screen.findByRole("button", { name: "جزئیات و مسیر تأیید" });
    fireEvent.click(detailBtn);

    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/قطر مته/)).toBeTruthy();
    expect(within(dialog).getByText("8")).toBeTruthy();
    expect(within(dialog).getByText("برند الماسه")).toBeTruthy();

    expect(within(dialog).getByRole("button", { name: /تأیید/ })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /بازگشت/ })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /رد/ })).toBeTruthy();
  });

  it("STAB-50: resubmit dialog edits template formData fields and submits updated formData", async () => {
    authState.user = { id: "u-worker", role: "STAFF", permissions: [], fullName: "رضا" };
    api.getOfficeKartabl.mockResolvedValue({
      counts: { pendingApprovals: 0, myRequests: 0, pendingReferrals: 0 },
      pendingApprovals: [],
      myRequests: [],
      pendingReferrals: [],
    });
    api.listWorkflowTemplates.mockResolvedValue([]);
    api.listAdminRequests.mockResolvedValue({
      items: [
        {
          id: "req-50",
          requestNumber: "REQ-1405-0050",
          title: "درخواست اصلاح‌شده",
          description: "توضیح قبلی",
          category: "GENERAL",
          priority: "NORMAL",
          confidentiality: "NORMAL",
          status: "RETURNED",
          currentStepOrder: 1,
          version: 2,
          requesterUserId: "u-worker",
          requester: { id: "u-worker", fullName: "رضا", username: "reza" },
          formData: { toolCode: "OLD-01" },
          template: {
            id: "tpl-tool",
            name: "درخواست ابزار",
            fieldSchema: [
              { key: "toolCode", label: "کد ابزار", type: "text", required: true },
            ],
          },
          steps: [{ id: "st-1", stepOrder: 1, title: "بررسی", status: "RETURNED" }],
          createdAt: "2026-12-15T08:00:00.000Z",
        },
      ],
      total: 1,
    });
    api.resubmitAdminRequest.mockResolvedValue({ id: "req-50", status: "PENDING" });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <OfficeKartablPanel />
      </QueryClientProvider>,
    );

    const resubmitBtn = await screen.findByRole("button", { name: "اصلاح و ارسال مجدد" });
    fireEvent.click(resubmitBtn);

    const dialog = await screen.findByRole("dialog");
    const toolInput = await within(dialog).findByDisplayValue("OLD-01");
    fireEvent.change(toolInput, { target: { value: "BLD-NEW-02" } });

    const submitBtn = within(dialog).getByRole("button", { name: "ارسال مجدد" });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.resubmitAdminRequest).toHaveBeenCalledWith(
        "req-50",
        expect.objectContaining({
          formData: expect.objectContaining({ toolCode: "BLD-NEW-02" }),
        }),
      );
    });
  });

  it("STAB-61: replying to a CONFIDENTIAL correspondence defaults new letter confidentiality to CONFIDENTIAL", async () => {
    api.getStaffOptions.mockResolvedValue([]);
    api.listCorrespondences.mockResolvedValue({
      items: [
        {
          id: "corr-conf",
          registryNumber: "1405/SEC/0010",
          direction: "INBOUND",
          subject: "نامه حقوقی محرمانه",
          body: "متن محرمانه",
          confidentiality: "CONFIDENTIAL",
          priority: "URGENT",
          status: "REGISTERED",
          createdAt: "2026-12-15T08:00:00.000Z",
          creator: { id: "mgr-1", fullName: "مدیر" },
          referrals: [],
          replies: [],
        },
      ],
      total: 1,
      canRegister: true,
    });
    api.getCorrespondenceDetail.mockResolvedValue({
      id: "corr-conf",
      registryNumber: "1405/SEC/0010",
      direction: "INBOUND",
      subject: "نامه حقوقی محرمانه",
      body: "متن محرمانه",
      confidentiality: "CONFIDENTIAL",
      priority: "URGENT",
      status: "REGISTERED",
      canArchive: true,
      referrals: [],
      replies: [],
    });
    api.createCorrespondence.mockResolvedValue({ id: "corr-reply", registryNumber: "1405/SEC/0011" });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <SecretariatPanel />
      </QueryClientProvider>,
    );

    const viewBtn = await screen.findByRole("button", { name: "مشاهده و ارجاع" });
    fireEvent.click(viewBtn);

    const replyBtn = await screen.findByRole("button", { name: "ثبت نامهٔ پاسخ" });
    fireEvent.click(replyBtn);

    const dialog = await screen.findByRole("dialog");
    const bodyInput = within(dialog).getByLabelText("متن نامه *");
    fireEvent.change(bodyInput, { target: { value: "پاسخ محرمانه ثبت شد" } });

    const submitReply = within(dialog).getByRole("button", { name: "ثبت با شماره دبیرخانه" });
    fireEvent.click(submitReply);

    await waitFor(() => {
      expect(api.createCorrespondence).toHaveBeenCalledWith(
        expect.objectContaining({
          confidentiality: "CONFIDENTIAL",
          parentId: "corr-conf",
        }),
      );
    });
  });

  it("06.05-F01 & STAB-37: displays RIAL salary_advance formData as Toman under stored=TOMAN/RIAL and warns when hrSynced is false on finalized HR request", async () => {
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });
    api.getOfficeKartabl.mockResolvedValue({
      counts: { pendingApprovals: 1, myRequests: 0, pendingReferrals: 0 },
      pendingApprovals: [
        {
          stepId: "st-adv-1",
          stepOrder: 1,
          stepTitle: "تأیید مدیر مالی",
          request: {
            id: "req-adv-1",
            requestNumber: "REQ-1405-0101",
            title: "درخواست مساعده — علی رضایی",
            category: "HR_ADVANCE",
            priority: "NORMAL",
            confidentiality: "NORMAL",
            status: "PENDING",
            version: 1,
            sourceType: "salary_advance",
            sourceId: "adv-1",
            requesterUserId: "u-worker",
            requester: { id: "u-worker", fullName: "علی رضایی", username: "ali" },
            createdAt: "2026-12-15T08:00:00.000Z",
          },
        },
      ],
      myRequests: [],
      pendingReferrals: [],
    });
    api.listWorkflowTemplates.mockResolvedValue([]);
    api.listAdminRequests.mockResolvedValue({
      items: [
        {
          id: "req-adv-1",
          requestNumber: "REQ-1405-0101",
          title: "درخواست مساعده — علی رضایی",
          category: "HR_ADVANCE",
          priority: "NORMAL",
          confidentiality: "NORMAL",
          status: "PENDING",
          currentStepOrder: 1,
          version: 1,
          sourceType: "salary_advance",
          sourceId: "adv-1",
          requesterUserId: "u-worker",
          requester: { id: "u-worker", fullName: "علی رضایی", username: "ali" },
          steps: [{ id: "st-adv-1", stepOrder: 1, title: "تأیید مدیر مالی", status: "PENDING" }],
          createdAt: "2026-12-15T08:00:00.000Z",
        },
      ],
      total: 1,
    });
    api.getAdminRequestDetail.mockResolvedValue({
      id: "req-adv-1",
      requestNumber: "REQ-1405-0101",
      title: "درخواست مساعده — علی رضایی",
      category: "HR_ADVANCE",
      priority: "NORMAL",
      confidentiality: "NORMAL",
      status: "PENDING",
      currentStepOrder: 1,
      version: 1,
      sourceType: "salary_advance",
      sourceId: "adv-1",
      requesterUserId: "u-worker",
      canDecideCurrentStep: true,
      canCancel: false,
      formData: {
        advanceId: "adv-1",
        amount: 50_000_000,
        currency: "RIAL",
        periodYear: 1405,
        periodMonth: 9,
        paymentMethod: "CARD",
      },
      steps: [
        {
          id: "st-adv-1",
          stepOrder: 1,
          title: "تأیید مدیر مالی",
          approverUserId: "mgr-1",
          status: "PENDING",
        },
      ],
      history: [],
    });
    api.decideAdminRequest.mockResolvedValue({
      id: "req-adv-1",
      status: "APPROVED",
      version: 2,
      hrSynced: false,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <OfficeKartablPanel />
      </QueryClientProvider>,
    );

    const detailBtn = await screen.findByRole("button", { name: "جزئیات و مسیر تأیید" });
    fireEvent.click(detailBtn);

    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/۵٬۰۰۰٬۰۰۰\s*تومان/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: /تأیید/ }));
    const confirmBtn = await screen.findByRole("button", { name: /ثبت قطعی تصمیم/ });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(api.decideAdminRequest).toHaveBeenCalledWith(
        "req-adv-1",
        expect.objectContaining({ action: "APPROVE" }),
      );
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: "destructive",
          title: expect.stringMatching(/همگام/),
        }),
      );
    });
  });
});
