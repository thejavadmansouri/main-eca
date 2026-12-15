import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type {
  CuttingListItemRow,
  StationCollaboratorRow,
  WorkstationRow,
} from "@/lib/types";
import {
  OrderProductionTreeMap,
  type TreeMapOrderSummary,
} from "./order-production-tree-map";

const apiMocks = vi.hoisted(() => ({
  getCuttingList: vi.fn(),
  getWoodOrder: vi.fn(),
  getOrderShortageProcurement: vi.fn(),
  listOrderCollaborators: vi.fn(),
  listCollaborationOperators: vi.fn(),
  applyStationTeamToOrder: vi.fn(),
  joinOrderCollaboration: vi.fn(),
  finishOrderCollaboration: vi.fn(),
  updateCollaborationShares: vi.fn(),
}));

const toastMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    ...apiMocks,
  };
});

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: toastMock }),
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const SAMPLE_WORKSTATIONS: WorkstationRow[] = [
  {
    id: "ws-saw",
    code: "SAW",
    name: "برش و لیبل QR",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    assignedUserName: "رضا برشکار",
    createdAt: "",
  },
  {
    id: "ws-veneer",
    code: "VENEER_PRESS",
    name: "پرس روکش طبیعی",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    createdAt: "",
  },
  {
    id: "ws-edge",
    code: "EDGE",
    name: "نوارکاری PVC",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    createdAt: "",
  },
  {
    id: "ws-cnc",
    code: "CNC",
    name: "ماشین‌کاری CNC",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    createdAt: "",
  },
  {
    id: "ws-glue",
    code: "GLUE",
    name: "چسب وکیوم",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    createdAt: "",
  },
  {
    id: "ws-vacuum",
    code: "VACUUM",
    name: "پرس وکیوم",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    createdAt: "",
  },
  {
    id: "ws-sanding",
    code: "SANDING",
    name: "سنباده و زیرسازی",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    createdAt: "",
  },
  {
    id: "ws-paint",
    code: "PAINT",
    name: "اتاق رنگ",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    teamMembers: [
      { userId: "u-ali", fullName: "علی رنگکار", role: "LEAD", roleTitle: "پاشش رنگ", defaultSharePercent: 60 },
      { userId: "u-hasan", fullName: "حسن زیرساز", role: "HELPER", roleTitle: "آستر و بتونه", defaultSharePercent: 40 },
    ],
    createdAt: "",
  },
  {
    id: "ws-assm",
    code: "ASSM",
    name: "مونتاژ و یراق",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    createdAt: "",
  },
  {
    id: "ws-qc",
    code: "QC_PACK",
    name: "کنترل کیفیت و بسته‌بندی",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    createdAt: "",
  },
  {
    id: "ws-load",
    code: "LOAD",
    name: "انبار و بارگیری",
    hourlyRate: 0,
    capacityMinutesPerDay: 480,
    status: "ACTIVE",
    location: null,
    createdAt: "",
  },
];

const SAMPLE_ORDER: TreeMapOrderSummary = {
  id: "ord-101",
  code: "WOOD-1405-0101",
  customerName: "آقای رضایی",
  projectTitle: "کابینت نئوکلاسیک آشپزخانه",
  dueDate: "2026-06-01T00:00:00.000Z",
  status: "IN_PROGRESS",
  currentStage: "PAINT",
  totalParts: 5,
  progressPercent: 45,
  customRoute: ["SAW", "VENEER_PRESS", "EDGE", "CNC", "GLUE", "VACUUM", "SANDING", "PAINT", "ASSM", "QC_PACK", "LOAD"],
};

const SAMPLE_CUTTING_ITEMS: CuttingListItemRow[] = [
  {
    id: "part-1",
    productionOrderId: "ord-101",
    partName: "بدنه چپ کابینت",
    materialType: "MDF سفید ۱۶ میل",
    lengthMm: 720,
    widthMm: 560,
    thicknessMm: 16,
    quantity: 2,
    grainDirection: "LENGTHWISE",
    edgeL1: "PVC 1mm",
    edgeL2: "",
    edgeW1: "",
    edgeW2: "",
    barcode: "P-101-1",
    isCut: true,
    isEdged: false,
    isCncDone: false,
    isAssembled: false,
    currentStationCode: "EDGE",
    completedStations: ["SAW"],
    designSnapshot: {
      route: {
        steps: [
          { stationCode: "SAW", required: true },
          { stationCode: "EDGE", required: true },
          { stationCode: "ASSM", required: true },
          { stationCode: "QC_PACK", required: true },
          { stationCode: "LOAD", required: true },
        ],
      },
    },
    status: "IN_PROGRESS",
    createdAt: "",
  },
  {
    id: "part-2",
    productionOrderId: "ord-101",
    partName: "درب ابزارخورده ممبران",
    materialType: "MDF خام ۱۶ میل",
    lengthMm: 716,
    widthMm: 396,
    thicknessMm: 16,
    quantity: 1,
    grainDirection: "LENGTHWISE",
    edgeL1: "",
    edgeL2: "",
    edgeW1: "",
    edgeW2: "",
    barcode: "P-101-2",
    isCut: true,
    isEdged: false,
    isCncDone: true,
    isAssembled: false,
    currentStationCode: "VACUUM",
    completedStations: ["SAW", "VENEER_PRESS", "CNC", "GLUE"],
    designSnapshot: {
      style: "shaker",
      cncOps: [{ kind: "pocket" }],
      route: {
        steps: [
          { stationCode: "SAW", required: true },
          { stationCode: "VENEER_PRESS", required: true },
          { stationCode: "CNC", required: true },
          { stationCode: "GLUE", required: true },
          { stationCode: "VACUUM", required: true },
          { stationCode: "SANDING", required: true },
          { stationCode: "ASSM", required: true },
          { stationCode: "QC_PACK", required: true },
          { stationCode: "LOAD", required: true },
        ],
      },
    },
    status: "IN_PROGRESS",
    createdAt: "",
  },
  {
    id: "part-4",
    productionOrderId: "ord-101",
    partName: "درب رنگ پلی‌اورتان",
    materialType: "MDF خام ۱۶ میل",
    lengthMm: 716,
    widthMm: 396,
    thicknessMm: 16,
    quantity: 1,
    grainDirection: "LENGTHWISE",
    edgeL1: "",
    edgeL2: "",
    edgeW1: "",
    edgeW2: "",
    barcode: "P-101-4",
    isCut: true,
    isEdged: false,
    isCncDone: true,
    isAssembled: false,
    currentStationCode: "PAINT",
    completedStations: ["SAW", "CNC", "SANDING"],
    designSnapshot: {
      style: "shaker",
      cncOps: [{ kind: "pocket" }],
      route: {
        steps: [
          { stationCode: "SAW", required: true },
          { stationCode: "CNC", required: true },
          { stationCode: "SANDING", required: true },
          { stationCode: "PAINT", required: true },
          { stationCode: "ASSM", required: true },
          { stationCode: "QC_PACK", required: true },
          { stationCode: "LOAD", required: true },
        ],
      },
    },
    status: "IN_PROGRESS",
    createdAt: "",
  },
  {
    id: "part-3",
    productionOrderId: "ord-101",
    partName: "فیبر پشت ۳ میل",
    materialType: "فیبر پشت ۳ میل سفید",
    lengthMm: 700,
    widthMm: 500,
    thicknessMm: 3,
    quantity: 2,
    grainDirection: "NONE",
    edgeL1: "",
    edgeL2: "",
    edgeW1: "",
    edgeW2: "",
    barcode: "P-101-3",
    isCut: true,
    isEdged: false,
    isCncDone: false,
    isAssembled: false,
    currentStationCode: "ASSM",
    completedStations: ["SAW"],
    designSnapshot: {
      route: {
        steps: [
          { stationCode: "SAW", required: true },
          { stationCode: "ASSM", required: true },
          { stationCode: "QC_PACK", required: true },
          { stationCode: "LOAD", required: true },
        ],
      },
    },
    status: "IN_PROGRESS",
    createdAt: "",
  },
];

const SAMPLE_COLLABORATORS: StationCollaboratorRow[] = [
  {
    id: "col-1",
    productionOrderId: "ord-101",
    stationCode: "PAINT",
    userId: "u-ali",
    operatorName: "علی رنگکار",
    role: "LEAD",
    status: "ACTIVE",
    sharePercent: 60,
    effectiveSharePercent: 60,
    liveMinutes: 45,
  },
  {
    id: "col-2",
    productionOrderId: "ord-101",
    stationCode: "PAINT",
    userId: "u-hasan",
    operatorName: "حسن زیرساز",
    role: "HELPER",
    status: "ACTIVE",
    sharePercent: 40,
    effectiveSharePercent: 40,
    liveMinutes: 30,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.getCuttingList.mockResolvedValue(SAMPLE_CUTTING_ITEMS);
  apiMocks.getOrderShortageProcurement.mockResolvedValue({
    orderId: "ord-101",
    orderCode: "WOOD-1405-0101",
    hasShortage: false,
    shortageCount: 0,
    unmappedCount: 0,
    materials: [],
    warehouses: [],
  });
  apiMocks.getWoodOrder.mockResolvedValue({
    id: "ord-101",
    code: "WOOD-1405-0101",
    customRoute: SAMPLE_ORDER.customRoute,
    initialMaterials: {
      lockedNestingPlan: {
        version: 1,
        lockedAt: "2026-05-01T10:00:00.000Z",
        source: "step2_nesting",
        sheets: [
          {
            sheetNumber: 1,
            materialName: "MDF سفید ۱۶ میل",
            thicknessMm: 16,
            width: 3660,
            height: 1830,
            efficiency: 84,
            parts: [
              {
                id: "part-1",
                name: "بدنه چپ کابینت",
                width: 560,
                height: 720,
                x: 10,
                y: 10,
                barcode: "P-101-1",
              },
            ],
          },
          {
            sheetNumber: 2,
            materialName: "MDF خام ۱۶ میل",
            thicknessMm: 16,
            width: 3660,
            height: 1830,
            efficiency: 79,
            parts: [
              {
                id: "part-2",
                name: "درب ابزارخورده ممبران",
                width: 396,
                height: 716,
                x: 10,
                y: 10,
                barcode: "P-101-2",
              },
            ],
          },
        ],
      },
    },
  });
  apiMocks.listOrderCollaborators.mockResolvedValue(SAMPLE_COLLABORATORS);
  apiMocks.listCollaborationOperators.mockResolvedValue([
    { id: "u-ali", username: "ali", fullName: "علی رنگکار", role: "STAFF" },
    { id: "u-hasan", username: "hasan", fullName: "حسن زیرساز", role: "STAFF" },
    { id: "u-omid", username: "omid", fullName: "امید نقاش", role: "STAFF" },
  ]);
  apiMocks.applyStationTeamToOrder.mockResolvedValue({
    stationCode: "PAINT",
    collaborators: SAMPLE_COLLABORATORS,
  });
  apiMocks.updateCollaborationShares.mockResolvedValue(SAMPLE_COLLABORATORS);
  apiMocks.joinOrderCollaboration.mockResolvedValue({
    stationCode: "PAINT",
    collaborators: SAMPLE_COLLABORATORS,
  });
  apiMocks.finishOrderCollaboration.mockResolvedValue({
    finished: SAMPLE_COLLABORATORS[1],
    collaborators: [SAMPLE_COLLABORATORS[0]],
  });
});

afterEach(() => {
  cleanup();
});

describe("OrderProductionTreeMap", () => {
  it("renders root order, clickable sheet nodes, specialty branches (VENEER_PRESS, GLUE, VACUUM, PAINT, CNC, EDGE) and direct back-fiber lane with NO customer view toggle", async () => {
    renderWithClient(
      <OrderProductionTreeMap
        orders={[SAMPLE_ORDER]}
        workstations={SAMPLE_WORKSTATIONS}
        activeOrderId="ord-101"
      />,
    );

    // Root order node
    expect(screen.getByTestId("tree-root-order")).toBeTruthy();
    expect(screen.getByText("کابینت نئوکلاسیک آشپزخانه")).toBeTruthy();

    // Wait for async cutting list + order detail + collaborators
    await waitFor(() => {
      expect(screen.getByText("نقشه برش قفل‌شده")).toBeTruthy();
    });

    // Clickable sheet nodes from locked plan
    expect(screen.getByText("MDF سفید ۱۶ میل")).toBeTruthy();
    expect(screen.getByText("MDF خام ۱۶ میل")).toBeTruthy();

    // All key branches & specialty stations rendered
    expect(screen.getByTestId("station-node-SAW")).toBeTruthy();
    expect(screen.getByTestId("station-node-VENEER_PRESS")).toBeTruthy();
    expect(screen.getByTestId("station-node-EDGE")).toBeTruthy();
    expect(screen.getByTestId("station-node-CNC")).toBeTruthy();
    expect(screen.getByTestId("station-node-GLUE")).toBeTruthy();
    expect(screen.getByTestId("station-node-VACUUM")).toBeTruthy();
    expect(screen.getByTestId("station-node-SANDING")).toBeTruthy();
    expect(screen.getByTestId("station-node-PAINT")).toBeTruthy();
    expect(screen.getByTestId("station-node-ASSM")).toBeTruthy();
    expect(screen.getByTestId("station-node-QC_PACK")).toBeTruthy();
    expect(screen.getByTestId("station-node-LOAD")).toBeTruthy();

    // Direct back-fiber lane
    expect(screen.getByTestId("direct-branch-node")).toBeTruthy();

    // Collaborator badges directly on PAINT node
    expect(screen.getByText("علی رنگکار")).toBeTruthy();
    expect(screen.getByText("حسن زیرساز")).toBeTruthy();

    // STRICT: NO Customer/Employer view toggle exists (Workshop Manager only)
    expect(screen.queryByText(/نمای مشتری/i)).toBeNull();
    expect(screen.queryByText(/نمای کارفرما/i)).toBeNull();
    expect(screen.queryByText(/حالت کارفرما/i)).toBeNull();
  });

  it("opens Sheet Inspector showing material, sheet count, mini SVG layout, and cut pieces with CNC status when clicking a sheet node", async () => {
    renderWithClient(
      <OrderProductionTreeMap
        orders={[SAMPLE_ORDER]}
        workstations={SAMPLE_WORKSTATIONS}
        activeOrderId="ord-101"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("MDF سفید ۱۶ میل")).toBeTruthy();
    });

    fireEvent.click(screen.getByText("MDF سفید ۱۶ میل"));

    const inspector = await screen.findByTestId("tree-inspector-panel");
    expect(inspector.textContent).toContain("جزئیات ورق برش");
    expect(inspector.textContent).toContain("بدنه چپ کابینت");
    expect(inspector.textContent).toContain("P-101-1");
    expect(inspector.textContent).toContain("بدون CNC");
    // Mini SVG preview exists
    expect(inspector.querySelector("svg[role='img']")).toBeTruthy();

    // Switch to CNC door sheet and verify CNC reason shows
    fireEvent.click(screen.getByText("MDF خام ۱۶ میل"));
    await waitFor(() => {
      expect(screen.getByTestId("tree-inspector-panel").textContent).toContain(
        "درب ابزارخورده ممبران",
      );
      expect(screen.getByTestId("tree-inspector-panel").textContent).toContain("CNC:");
    });
  });

  it("opens Station Inspector showing pieces at that station, collaborators, shares, and calls applyStationTeamToOrder / updateCollaborationShares", async () => {
    renderWithClient(
      <OrderProductionTreeMap
        orders={[SAMPLE_ORDER]}
        workstations={SAMPLE_WORKSTATIONS}
        activeOrderId="ord-101"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("station-node-PAINT")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("station-node-PAINT"));

    const inspector = await screen.findByTestId("tree-inspector-panel");
    expect(inspector.textContent).toContain("اتاق رنگ");
    expect(inspector.textContent).toContain("علی رنگکار");
    expect(inspector.textContent).toContain("حسن زیرساز");
    expect(inspector.textContent).toContain("درب رنگ پلی‌اورتان");
    expect(inspector.textContent).not.toContain("درب ابزارخورده ممبران");

    // Click apply station team button
    fireEvent.click(screen.getByText("اعمال تیم پیش‌فرض ایستگاه"));
    await waitFor(() => {
      expect(apiMocks.applyStationTeamToOrder).toHaveBeenCalledWith("ord-101", "PAINT");
    });

    // Click save shares button
    fireEvent.click(screen.getByText("ذخیره درصد مشارکت"));
    await waitFor(() => {
      expect(apiMocks.updateCollaborationShares).toHaveBeenCalledWith({
        productionOrderId: "ord-101",
        stationCode: "PAINT",
        shares: expect.arrayContaining([
          { userId: "u-ali", sharePercent: 60 },
          { userId: "u-hasan", sharePercent: 40 },
        ]),
      });
    });
  });

  it("renders a friendly manager empty state when there are 0 orders", () => {
    const onNew = vi.fn();
    const onStaff = vi.fn();

    renderWithClient(
      <OrderProductionTreeMap
        orders={[]}
        workstations={SAMPLE_WORKSTATIONS}
        onOpenNewOrder={onNew}
        onOpenWorkstations={onStaff}
      />,
    );

    expect(screen.getByText("هنوز سفارش فعالی در خط تولید کارگاه نیست")).toBeTruthy();
    fireEvent.click(screen.getByText("ثبت اولین سفارش ساخت"));
    expect(onNew).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("معرفی نیروی ایستگاه‌ها"));
    expect(onStaff).toHaveBeenCalledTimes(1);
  });

  it("renders interactive ProdCard order picker without <select>, supports search, and shows all 15 canonical stations without raw English codes", async () => {
    const secondOrder: TreeMapOrderSummary = {
      id: "ord-202",
      code: "WOOD-1405-0202",
      customerName: "خانم محمدی",
      projectTitle: "کمد دیواری مدرن",
      status: "IN_PROGRESS",
      currentStage: "VACUUM",
      piecesTotal: 14,
      piecesDone: 7,
      progressPercent: 50,
      stationPieceCounts: {
        SAW: { total: 14, done: 14 },
        VACUUM: { total: 6, done: 2, inProgress: 4 },
      },
    };

    const { container } = renderWithClient(
      <OrderProductionTreeMap
        orders={[SAMPLE_ORDER, secondOrder]}
        workstations={SAMPLE_WORKSTATIONS}
        activeOrderId="ord-101"
      />,
    );

    // No native <select> order picker exists
    expect(container.querySelector("select[aria-label='انتخاب سفارش برای نمایش نقشه درختی']")).toBeNull();

    // Order cards exist
    expect(screen.getByTestId("order-picker-card-ord-101")).toBeTruthy();
    expect(screen.getByTestId("order-picker-card-ord-202")).toBeTruthy();

    // Toggle all 15 workshop stations
    fireEvent.click(screen.getByText(/همه ایستگاه‌های کارگاه/));
    await waitFor(() => {
      expect(screen.getByTestId("station-node-GLASS")).toBeTruthy();
      expect(screen.getByTestId("station-node-DRILL")).toBeTruthy();
      expect(screen.getByTestId("station-node-MITER")).toBeTruthy();
      expect(screen.getByTestId("station-node-INST")).toBeTruthy();
    });

    // Never expose raw English station codes in visible UI text
    expect(screen.queryByText("VENEER_PRESS")).toBeNull();
    expect(screen.queryByText("QC_PACK")).toBeNull();

    // Search filters order cards
    const searchInput = screen.getByLabelText("جستجوی سفارش");
    fireEvent.change(searchInput, { target: { value: "محمدی" } });
    expect(screen.queryByTestId("order-picker-card-ord-101")).toBeNull();
    expect(screen.getByTestId("order-picker-card-ord-202")).toBeTruthy();

    // Clicking second order card switches to it and prefers additive counts when cutting list is empty
    apiMocks.getCuttingList.mockResolvedValueOnce([]);
    apiMocks.getWoodOrder.mockResolvedValueOnce({ id: "ord-202", code: "WOOD-1405-0202" });
    fireEvent.click(screen.getByTestId("order-picker-card-ord-202"));

    await waitFor(() => {
      expect(screen.getByTestId("tree-root-order").textContent).toContain("کمد دیواری مدرن");
    });
    expect(screen.getByTestId("tree-root-order").textContent).toContain("۷ از ۱۴");
  });
});
