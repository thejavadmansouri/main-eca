import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ProjectGroupInfoPanel } from "./project-group-info-panel";

const api = vi.hoisted(() => ({
  getProjectGroupInfo: vi.fn(),
  updateProjectGroupSettings: vi.fn().mockResolvedValue({
    groupId: "grp-1",
    settings: {
      showProductionProgress: true,
      showMeasurements: true,
      showProjectPhotos: true,
      showOrderNotes: true,
      showCustomerName: false,
      showCustomerPhoneToManagers: true,
      showDeliveryInfo: false,
      allowMemberUploads: true,
    },
  }),
  createProjectGroupAsset: vi.fn().mockResolvedValue({
    id: "meas-new",
    title: "اندازه جدید",
    dimensions: "1200×600",
    createdAt: "2026-12-16T08:00:00.000Z",
    canDelete: true,
  }),
  deleteProjectGroupAsset: vi.fn().mockResolvedValue({ success: true }),
  uploadChatAttachment: vi.fn().mockResolvedValue({
    id: "att-1",
    type: "image",
    url: "/notifications/messages/attachments/att-1",
    name: "photo.jpg",
  }),
  getChatAttachmentBlobUrl: vi.fn().mockResolvedValue("blob:http://localhost/photo-1"),
  downloadChatAttachment: vi.fn(),
  isProtectedChatAttachmentUrl: vi.fn((u: string) => u.startsWith("/notifications/messages/attachments/")),
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const basePayload = {
  group: {
    id: "grp-1",
    channelId: "group:grp-1",
    name: "کمد ونک (WD-1405-101)",
    memberCount: 2,
    members: [
      { id: "u-mgr", fullName: "مدیر تولید", username: "mgr", role: "ADMIN", jobTitle: "مدیر" },
      { id: "u-staff", fullName: "علی برشکار", username: "ali", role: "STAFF", jobTitle: "اپراتور برش" },
    ],
  },
  settings: {
    showProductionProgress: true,
    showMeasurements: true,
    showProjectPhotos: true,
    showOrderNotes: true,
    showCustomerName: true,
    showCustomerPhoneToManagers: true,
    showDeliveryInfo: false,
    allowMemberUploads: true,
  },
  order: {
    id: "ord-1",
    code: "WD-1405-101",
    projectTitle: "کمد ونک",
    productName: "کمد ریلی",
    targetQuantity: 2,
    status: "IN_PROGRESS",
    currentStage: "SAW",
    progressPercent: 45,
    priority: 1,
    customerName: "آقای کریمی",
    customerPhone: null as string | null,
    requiredServices: ["CUTTING"],
    notes: "توضیح فنی پروژه",
  },
  route: [
    { stationCode: "SAW", stationName: "برش ورق", isCurrent: true, isCompleted: false, assignedUserName: "علی" },
  ],
  cuttingList: {
    totalRows: 1,
    totalPieces: 2,
    cncCount: 0,
    edgeBandedCount: 1,
    items: [
      {
        id: "c1",
        partName: "درب کمد",
        materialType: "MDF سفید",
        dimensions: "2100×600",
        thicknessMm: 16,
        quantity: 2,
        edgeBanding: "2mm",
        requiresCnc: false,
        currentStationCode: "SAW",
        status: "PENDING",
      },
    ],
  },
  profiles: [],
  measurements: [
    {
      id: "m1",
      title: "عرض دهانه دیوار",
      dimensions: "2450 میلی‌متر",
      notes: "اندازه‌گیری لیزری",
      createdByName: "مدیر تولید",
      createdAt: "2026-12-16T07:00:00.000Z",
      canDelete: false,
    },
  ],
  photos: [
    {
      id: "asset:p1",
      assetId: "p1",
      source: "GROUP" as const,
      title: "عکس محل نصب",
      url: "data:image/png;base64,AAA",
      createdAt: "2026-12-16T07:00:00.000Z",
      canDelete: false,
    },
  ],
  collaborators: [],
  recentUpdates: [
    {
      id: "u1",
      stationCode: "SAW",
      title: "شروع برش",
      notes: "برش ردیف اول انجام شد",
      photosCount: 0,
      operatorName: "علی برشکار",
      createdAt: "2026-12-16T07:30:00.000Z",
    },
  ],
};

describe("ProjectGroupInfoPanel", () => {
  it("hides customer phone, BOM/financials, and manage controls for non-manager STAFF while allowing production/measurements/photos", async () => {
    api.getProjectGroupInfo.mockResolvedValue({
      ...basePayload,
      viewer: { isManager: false, canManage: false, canUploadAssets: true },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ProjectGroupInfoPanel
          groupId="grp-1"
          expanded={true}
          onToggleExpanded={vi.fn()}
          canAccessOrderPage={false}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/مسیر ایستگاه‌های تولید/)).toBeTruthy();
    expect(screen.queryByTestId("project-group-manage-btn")).toBeNull();
    expect(screen.queryByTestId("project-group-tab-manage")).toBeNull();
    expect(screen.queryByTestId("project-group-manager-customer-phone")).toBeNull();
    expect(screen.queryByText(/اقلام فرمول ساخت/)).toBeNull();

    // تب لیست اندازه‌ها
    fireEvent.click(screen.getByTestId("project-group-tab-measurements"));
    expect(await screen.findByText("عرض دهانه دیوار")).toBeTruthy();
    expect(screen.getByText("درب کمد")).toBeTruthy();
    expect(screen.queryByTitle("حذف اندازه")).toBeNull();

    // تب عکس‌های پروژه
    fireEvent.click(screen.getByTestId("project-group-tab-photos"));
    expect(await screen.findByText("عکس محل نصب")).toBeTruthy();
    expect(screen.queryByTitle("حذف عکس")).toBeNull();
  });

  it("shows manager-only customer phone and manage settings tab for ADMIN/MANAGER and persists toggles", async () => {
    api.getProjectGroupInfo.mockResolvedValue({
      ...basePayload,
      viewer: { isManager: true, canManage: true, canUploadAssets: true },
      order: { ...basePayload.order, customerPhone: "09123456789" },
      measurements: [{ ...basePayload.measurements[0], canDelete: true }],
      photos: [{ ...basePayload.photos[0], canDelete: true }],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ProjectGroupInfoPanel
          groupId="grp-1"
          expanded={true}
          onToggleExpanded={vi.fn()}
          canAccessOrderPage={true}
          onOpenEditGroup={vi.fn()}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId("project-group-manage-btn")).toBeTruthy();
    const phoneBanner = screen.getByTestId("project-group-manager-customer-phone");
    expect(phoneBanner.textContent).toContain("09123456789");

    // ورود به تب مدیریت گروه و تغییر تنظیمات
    fireEvent.click(screen.getByTestId("project-group-tab-manage"));
    expect(await screen.findByTestId("project-group-manage-section")).toBeTruthy();

    const toggle = screen.getByTestId("project-setting-showCustomerName") as HTMLInputElement;
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(api.updateProjectGroupSettings).toHaveBeenCalledWith("grp-1", {
        showCustomerName: false,
      });
    });

    // افزودن اندازه جدید از داخل پنل
    fireEvent.click(screen.getByTestId("project-group-tab-measurements"));
    fireEvent.click(screen.getByTestId("project-group-add-measurement-toggle"));
    fireEvent.change(screen.getByPlaceholderText(/عنوان اندازه/), {
      target: { value: "ارتفاع سقف" },
    });
    fireEvent.change(screen.getByPlaceholderText(/ابعاد/), {
      target: { value: "2800mm" },
    });
    fireEvent.click(screen.getByRole("button", { name: "ثبت اندازه" }));

    await waitFor(() => {
      expect(api.createProjectGroupAsset).toHaveBeenCalledWith("grp-1", {
        kind: "MEASUREMENT",
        title: "ارتفاع سقف",
        dimensions: "2800mm",
      });
    });
  });
});
