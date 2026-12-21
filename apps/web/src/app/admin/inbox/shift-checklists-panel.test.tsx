import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getShiftChecklistTargets: vi.fn(),
  getShiftChecklistTemplates: vi.fn(),
  createShiftChecklistTemplate: vi.fn(),
  updateShiftChecklistTemplate: vi.fn(),
  duplicateShiftChecklistTemplate: vi.fn(),
  deleteShiftChecklistTemplate: vi.fn(),
  getMyActiveShiftChecklists: vi.fn(),
  submitShiftChecklist: vi.fn(),
  getShiftChecklistRuns: vi.fn(),
}));

vi.mock("@/lib/shift-checklists-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/shift-checklists-api")>(
    "@/lib/shift-checklists-api",
  );
  return {
    ...actual,
    ...mocks,
  };
});

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { ShiftChecklistsPanel } from "./shift-checklists-panel";

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("ShiftChecklistsPanel", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders manager template list and opens create dialog with ALL/CUSTOM targeting", async () => {
    mocks.getShiftChecklistTargets.mockResolvedValue({
      roles: [
        { value: "STAFF", label: "کارگر / اپراتور" },
        { value: "SALES", label: "فروشنده" },
      ],
      stations: [{ code: "SAW", label: "برش ورق" }],
      departments: [{ id: "d1", name: "تولید", code: "PROD" }],
      jobTitles: ["اپراتور برش"],
      workers: [
        {
          key: "emp:e1",
          userId: "u1",
          employeeId: "e1",
          fullName: "علی رضایی",
          subtitle: "اپراتور برش",
          role: "STAFF",
          departmentId: "d1",
          jobTitle: "اپراتور برش",
        },
      ],
    });
    mocks.getShiftChecklistTemplates.mockResolvedValue([
      {
        id: "tpl-1",
        title: "چک‌لیست اول صبح برش",
        description: "بررسی تیغه و فشار باد",
        trigger: "SHIFT_START",
        category: "SAFETY",
        targetMode: "CUSTOM",
        targetRoles: [],
        targetStationCodes: ["SAW"],
        targetDepartmentIds: [],
        targetJobTitles: [],
        isMandatory: true,
        showOnMobile: true,
        showOnStationTablet: true,
        isActive: true,
        sortOrder: 0,
        createdAt: "2026-12-21T05:00:00.000Z",
        updatedAt: "2026-12-21T05:00:00.000Z",
        items: [
          {
            id: "i1",
            title: "بررسی تیغه",
            isRequired: true,
            requiresNote: false,
            sortOrder: 0,
          },
        ],
        assignees: [],
        completedToday: 2,
        inProgressToday: 0,
      },
    ]);
    mocks.getMyActiveShiftChecklists.mockResolvedValue({
      workDate: "2026-12-21",
      actor: {
        actorKey: "user:admin",
        actorName: "مدیر",
        role: "ADMIN",
        stationCode: null,
        isKioskOperator: false,
      },
      summary: {
        total: 0,
        completed: 0,
        pendingStart: 0,
        pendingEnd: 0,
        pendingOther: 0,
        totalStart: 0,
        totalEnd: 0,
      },
      checklists: [],
    });

    wrap(<ShiftChecklistsPanel canManage />);

    await waitFor(() => {
      expect(screen.getByText("چک‌لیست اول صبح برش")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /چک‌لیست جدید/i }));
    expect(screen.getByText("ایجاد قالب چک‌لیست جدید")).toBeTruthy();
    expect(screen.getByRole("button", { name: "همه کارگران" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "انتخابی / گروهی" }));
    expect(screen.getByText("ایستگاه‌های کارگاه")).toBeTruthy();
    expect(screen.getByText("برش ورق")).toBeTruthy();
  });
});
