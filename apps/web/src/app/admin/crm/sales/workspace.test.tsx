import { afterEach, expect, it, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import Sales from "./page";
import Inquiry from "../../../inquiry/[id]/page";
vi.mock("./sales.module.css", () => ({default: {}}));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "form-1" }) }));
vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn(),
  getCrmAssignees: async () => [],
}));
function mount(Page: typeof Sales | typeof Inquiry) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("normalizes the mobile number before posting an inquiry", async () => {
  vi.mocked(apiFetch)
    .mockResolvedValueOnce({ name: "Campaign", field: "City" })
    .mockResolvedValueOnce({ ok: true });
  mount(Inquiry);
  fireEvent.change(await screen.findByLabelText("نام و نام خانوادگی"), {
    target: { value: "Test" },
  });
  fireEvent.change(screen.getByLabelText("شماره موبایل"), {
    target: { value: "+98 ۹۱۲ ۱۲۳ ۴۵۶۷" },
  });
  fireEvent.change(screen.getByLabelText("City"), {
    target: { value: "Tehran" },
  });
  fireEvent.click(screen.getByRole("button", { name: "درخواست تماس" }));
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain("ثبت شد"),
  );
  expect(apiFetch).toHaveBeenLastCalledWith("/crm/inquiry/form-1", {
    method: "POST",
    body: { name: "Test", phone: "09121234567", answer: "Tehran" },
  });
});
it("filters contacts using local digits without exposing manager controls to viewers", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce({
    admin: false,
    canEdit: false,
    userId: "u",
    leads: ["09121111111", "09123333333"].map((phone, i) => ({
      id: String(i),
      title: "Lead" + i,
      contactName: "Test",
      contactPhone: phone,
      salesContacts: [],
      activities: [],
      stage: "LEAD",
      probability: 25,
    })),
    tasks: [],
    pipelines: [],
    goals: [],
    campaigns: [],
    rules: [],
  });
  mount(Sales);
  const search = await screen.findByRole("searchbox");
  fireEvent.change(search, { target: { value: "۰۹۱۲۳۳۳" } });
  expect(screen.getByRole("option", { name: /Lead1/ })).toBeTruthy();
  expect(screen.queryByRole("option", { name: /Lead0/ })).toBeNull();
  expect(screen.queryByText("اتوماسیون")).toBeNull();
  expect(screen.queryByText(/وظیفه جدید/)).toBeNull();
});
