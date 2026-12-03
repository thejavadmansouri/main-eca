import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SheetReceiptsDialog } from "./sheet-receipts-dialog";
import { recordOrderSheets } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  getLocations: async () => [],
  searchProducts: async () => [],
  getOrderSheets: async () => ({
    warehouseId: "wh",
    plannedAreaM2: 5,
    issues: [
      {
        id: "receipt",
        lengthMm: 2800,
        widthMm: 1220,
        thicknessMm: 16,
        returns: [],
        inventoryLog: {
          quantity: 3,
          product: { name: "MDF" },
          location: { name: "A" },
        },
      },
    ],
  }),
  recordOrderSheets: vi.fn(),
}));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.resetAllMocks();
});

it("reuses the full-sheet return receipt after a lost response", async () => {
  vi.mocked(recordOrderSheets)
    .mockRejectedValueOnce(new Error("قطع ارتباط"))
    .mockResolvedValueOnce({ id: "ok" });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SheetReceiptsDialog
        order={{ id: "o1", code: "MO1" }}
        onClose={() => {}}
      />
    </QueryClientProvider>,
  );
  fireEvent.change(await screen.findByLabelText("نوع رسید"), {
    target: { value: "returns" },
  });
  fireEvent.change(screen.getByLabelText("حواله تحویل"), {
    target: { value: "receipt" },
  });
  fireEvent.change(screen.getByLabelText("تعداد ورق"), {
    target: { value: "1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "ثبت رسید" }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "ثبت رسید" }));
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain("رسید ثبت شد"),
  );
  const [first, second] = vi.mocked(recordOrderSheets).mock.calls;
  expect(first).toEqual([
    "o1",
    expect.any(String),
    { kind: "returns", issueId: "receipt", quantity: 1 },
  ]);
  expect(second).toEqual(first);
});
