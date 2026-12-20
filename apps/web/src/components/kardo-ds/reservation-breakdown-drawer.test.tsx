import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { KardoReservationDrawer } from "./reservation-breakdown-drawer";
import { ApiException } from "@/lib/api-error-messages";

const api = vi.hoisted(() => ({
  getReservationBreakdown: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  user: {
    id: "u1",
    username: "admin",
    fullName: "مدیر کل",
    role: "ADMIN" as "ADMIN" | "MANAGER" | "SALES" | "STAFF",
    canManageSite: true,
  },
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getReservationBreakdown: api.getReservationBreakdown,
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: { user: typeof authState.user }) => unknown) =>
    selector({ user: authState.user }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  authState.user = {
    id: "u1",
    username: "admin",
    fullName: "مدیر کل",
    role: "ADMIN",
    canManageSite: true,
  };
});

function renderWithQuery(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>{node}</QueryClientProvider>,
  );
}

describe("KardoReservationDrawer", () => {
  it("shows loading state then renders all 4 reservation groups and product-wide scope notice", async () => {
    api.getReservationBreakdown.mockResolvedValueOnce({
      pickTasks: [
        {
          taskId: "task-12345678",
          quantity: 3,
          invoiceNumber: 1042,
          assignedTo: "انباردار اول",
          createdAt: "2026-12-10T10:00:00.000Z",
        },
      ],
      quotations: [
        {
          quotationId: "q-1",
          number: 205,
          quantity: 4,
          validUntil: "2026-12-25T00:00:00.000Z",
          customer: "خریدار آزمایشی",
        },
      ],
      onlineOrders: [
        {
          orderId: "ord-1",
          number: 901,
          quantity: 2,
        },
      ],
      workshopOrders: [
        {
          orderId: "wo-1",
          code: "59D002",
          customerName: "کارفرمای کارگاه",
          projectTitle: "کابینت پروژه",
          status: "IN_PROGRESS",
          reservedQuantity: 5,
        },
      ],
    });

    renderWithQuery(
      <KardoReservationDrawer
        open
        onOpenChange={() => {}}
        productId="prod-1"
        productName="ورق MDF سفید"
        productSku="SKU-01"
        warehouseFilterName="انبار مرکزی"
      />,
    );

    expect(screen.getByTestId("reservation-loading")).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText(/پیش‌فاکتور #205|پیش‌فاکتور #۲۰۵/)).toBeTruthy();
    });

    expect(screen.getByText(/دامنهٔ داده: تفکیک رزرو کل کالا در سطح کل سیستم/)).toBeTruthy();
    expect(screen.getByText(/انبار «انبار مرکزی»/)).toBeTruthy();
    expect(screen.getByText("59D002")).toBeTruthy();
    expect(screen.getByText("۵ عدد")).toBeTruthy();

    const links = screen.getAllByRole("link").map((el) => el.getAttribute("href"));
    expect(links).toContain("/admin/inbox?tab=tasks");
    expect(links).toContain("/admin/quotations");
    expect(links).toContain("/admin/online-orders");
    expect(links).toContain("/admin/wood-industry?order=wo-1");
  });

  it("hides workshop & online-order navigation links for SALES role without site permission", async () => {
    authState.user = {
      id: "u2",
      username: "seller",
      fullName: "فروشنده",
      role: "SALES",
      canManageSite: false,
    };

    api.getReservationBreakdown.mockResolvedValueOnce({
      pickTasks: [],
      quotations: [
        {
          quotationId: "q-2",
          number: 300,
          quantity: 2,
          validUntil: "2026-12-25T00:00:00.000Z",
          customer: "مشتری فروش",
        },
      ],
      onlineOrders: [{ orderId: "ord-2", number: 902, quantity: 1 }],
      workshopOrders: [
        {
          orderId: "wo-2",
          code: "59C001",
          customerName: "کارفرما",
          projectTitle: "پروژه",
          status: "PLANNED",
          reservedQuantity: 3,
        },
      ],
    });

    renderWithQuery(
      <KardoReservationDrawer
        open
        onOpenChange={() => {}}
        productId="prod-2"
        productName="لولا گازور"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("59C001")).toBeTruthy();
    });

    const links = screen.getAllByRole("link").map((el) => el.getAttribute("href"));
    expect(links).toContain("/admin/quotations");
    expect(links).not.toContain("/admin/wood-industry?order=wo-2");
    expect(links).not.toContain("/admin/online-orders");
  });

  it("renders empty state when all 4 reservation groups are empty", async () => {
    api.getReservationBreakdown.mockResolvedValueOnce({
      pickTasks: [],
      quotations: [],
      onlineOrders: [],
      workshopOrders: [],
    });

    renderWithQuery(
      <KardoReservationDrawer
        open
        onOpenChange={() => {}}
        productId="prod-empty"
        productName="کالای بدون رزرو"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("رزرو فعالی برای این کالا ثبت نشده است")).toBeTruthy();
    });
  });

  it("handles 403 and network errors cleanly and supports retry", async () => {
    api.getReservationBreakdown
      .mockRejectedValueOnce(new Error("Network down"))
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce({
        pickTasks: [],
        quotations: [],
        onlineOrders: [],
        workshopOrders: [],
      });

    renderWithQuery(
      <KardoReservationDrawer
        open
        onOpenChange={() => {}}
        productId="prod-err"
        productName="کالا"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("خطا در ارتباط با سرور")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /تلاش مجدد/ }));

    await waitFor(() => {
      expect(screen.getByText("رزرو فعالی برای این کالا ثبت نشده است")).toBeTruthy();
    });
    expect(api.getReservationBreakdown).toHaveBeenCalledTimes(3);

    cleanup();
    api.getReservationBreakdown
      .mockRejectedValueOnce(new ApiException(403, { error: "FORBIDDEN", message: "دسترسی مجاز نیست" }))
      .mockRejectedValueOnce(new ApiException(403, { error: "FORBIDDEN", message: "دسترسی مجاز نیست" }));
    renderWithQuery(
      <KardoReservationDrawer
        open
        onOpenChange={() => {}}
        productId="prod-403"
        productName="کالا"
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("عدم دسترسی به جزئیات رزرو")).toBeTruthy();
    });
  });

  it("blocks STAFF cleanly without calling the API", () => {
    authState.user = {
      id: "u3",
      username: "staff",
      fullName: "انباردار",
      role: "STAFF",
      canManageSite: false,
    };

    renderWithQuery(
      <KardoReservationDrawer
        open
        onOpenChange={() => {}}
        productId="prod-staff"
        productName="کالا"
      />,
    );

    expect(screen.getByText("دسترسی غیرمجاز")).toBeTruthy();
    expect(api.getReservationBreakdown).not.toHaveBeenCalled();
  });
});
