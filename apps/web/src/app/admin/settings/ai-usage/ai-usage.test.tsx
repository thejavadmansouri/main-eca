import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AiUsageReportPage from "./page";

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  roles: ["MANAGER"] as string[],
}));

vi.mock("@/lib/api", () => ({
  apiFetch: mocks.apiFetch,
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: any) => any) =>
    selector({
      hasRole: (...roles: string[]) => roles.some((r) => mocks.roles.includes(r)),
    }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/settings/ai-usage",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.roles = ["MANAGER"];
});

describe("AiUsageReportPage", () => {
  it("renders summary cards in Toman, per-design table, and detailed call logs", async () => {
    mocks.apiFetch.mockImplementation((path: string) => {
      if (path.startsWith("/studio-agent/usage/summary")) {
        return Promise.resolve({
          exchangeRate: 100000,
          monthlyBudgetToman: 500000,
          today: { costToman: 1200, costUsd: 0.012, totalTokens: 4500, calls: 3 },
          month: { costToman: 45000, costUsd: 0.45, totalTokens: 120000, calls: 42 },
          total: {
            costToman: 80000,
            costUsd: 0.8,
            inputTokens: 90000,
            outputTokens: 30000,
            totalTokens: 120000,
            calls: 50,
            aiCalls: 30,
            quickAnswers: 20,
          },
          byModel: [
            {
              provider: "gemini",
              model: "gemini-3.5-flash",
              calls: 12,
              inputTokens: 40000,
              outputTokens: 10000,
              totalTokens: 50000,
              costUsd: 0.37,
              costToman: 37000,
            },
          ],
          byDraft: [
            {
              draftId: "draft-99",
              title: "آشپزخانه آقای رضایی",
              customerName: "رضا رضایی",
              approvalStatus: "DRAFT",
              revision: 2,
              callsCount: 4,
              inputTokens: 12000,
              outputTokens: 3000,
              totalTokens: 15000,
              costUsd: 0.11,
              costToman: 11000,
              lastUsedAt: "2026-12-17T08:00:00.000Z",
            },
          ],
        });
      }
      return Promise.resolve({
        page: 1,
        pageSize: 20,
        total: 2,
        totalPages: 1,
        items: [
          {
            id: "log-1",
            createdAt: "2026-12-17T08:00:00.000Z",
            source: "ai",
            purpose: "design",
            intent: null,
            provider: "gemini",
            model: "gemini-3.5-flash",
            inputTokens: 2000,
            outputTokens: 500,
            thoughtsTokens: 100,
            totalTokens: 2500,
            costUsd: 0.0185,
            costToman: 1850,
            durationMs: 920,
            ok: true,
            errorMessage: null,
            user: { id: "u1", fullName: "مدیر سیستم", username: "admin" },
            draft: { id: "draft-99", title: "آشپزخانه آقای رضایی", customerName: "رضا رضایی" },
          },
          {
            id: "log-2",
            createdAt: "2026-12-17T07:55:00.000Z",
            source: "quick_answer",
            purpose: "quick_answer",
            intent: "order_status",
            provider: "quick_answer",
            model: "deterministic",
            inputTokens: 0,
            outputTokens: 0,
            thoughtsTokens: 0,
            totalTokens: 0,
            costUsd: 0,
            costToman: 0,
            durationMs: 12,
            ok: true,
            errorMessage: null,
            user: { id: "u1", fullName: "مدیر سیستم", username: "admin" },
            draft: null,
          },
        ],
      });
    });

    render(<AiUsageReportPage />);

    const todayCard = await screen.findByTestId("ai-usage-today-toman");
    expect(todayCard.textContent).toContain("۱٬۲۰۰ تومان");

    const draftTable = await screen.findByTestId("ai-usage-by-draft-table");
    expect(draftTable.textContent).toContain("آشپزخانه آقای رضایی");
    expect(draftTable.textContent).toContain("۱۱٬۰۰۰ تومان");

    const logsTable = await screen.findByTestId("ai-usage-logs-table");
    expect(logsTable.textContent).toContain("۰ تومان (رایگان)");
    expect(logsTable.textContent).toContain("۱٬۸۵۰ تومان");
    expect(screen.getByTestId("ai-usage-exchange-rate-readonly")).toBeTruthy();
  });

  it("allows ADMIN to update USD exchange rate inline via PATCH /studio-agent/settings/exchange-rate", async () => {
    mocks.roles = ["ADMIN"];
    mocks.apiFetch.mockImplementation((path: string) => {
      if (path.startsWith("/studio-agent/usage/summary")) {
        return Promise.resolve({
          exchangeRate: 100000,
          monthlyBudgetToman: null,
          today: { costToman: 0, costUsd: 0, totalTokens: 0, calls: 0 },
          month: { costToman: 0, costUsd: 0, totalTokens: 0, calls: 0 },
          total: {
            costToman: 0,
            costUsd: 0,
            inputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            calls: 0,
            aiCalls: 0,
            quickAnswers: 0,
          },
          byModel: [],
          byDraft: [],
        });
      }
      if (path === "/studio-agent/settings/exchange-rate") {
        return Promise.resolve({ usdToTomanRate: 115000 });
      }
      return Promise.resolve({ page: 1, pageSize: 20, total: 0, totalPages: 1, items: [] });
    });

    render(<AiUsageReportPage />);

    const rateInput = (await screen.findByTestId("ai-usage-exchange-rate-input")) as HTMLInputElement;
    expect(rateInput.value).toBe("100000");

    fireEvent.change(rateInput, { target: { value: "115000" } });
    fireEvent.click(screen.getByTestId("ai-usage-exchange-rate-save"));

    await waitFor(() => {
      expect(mocks.apiFetch).toHaveBeenCalledWith("/studio-agent/settings/exchange-rate", {
        method: "PATCH",
        body: { usdToTomanRate: 115000 },
      });
    });
  });
});
