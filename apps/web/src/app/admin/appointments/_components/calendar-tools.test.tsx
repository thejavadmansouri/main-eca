import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { CalendarTools } from "./calendar-tools";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn(async (url: string) => url.includes("email/config") ? null : []),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function openSettings() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CalendarTools
        connections={[]}
        resources={[{ id: "r", name: "اتاق", kind: "ROOM", isActive: true }]}
        types={[{ id: "t", title: "بازدید", code: "VISIT", isActive: true,
          durationMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, color: "#fff" }]}
      />
    </QueryClientProvider>,
  );
}

it("binds a standalone booking link to the selected resource and appointment type", async () => {
  openSettings();
  fireEvent.change(screen.getByLabelText("نوع قرار عمومی"), { target: { value: "t" } });
  fireEvent.change(screen.getByLabelText("منبع رزرو عمومی"), { target: { value: "r" } });
  fireEvent.click(screen.getByText("ساخت لینک رزرو"));
  await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/appointments/booking-links", {
    method: "POST", body: { purpose: "BOOK", typeId: "t", resourceId: "r" },
  }));
});

it("preserves the existing SMTP password on a blank password field", async () => {
  openSettings();
  fireEvent.change(await screen.findByLabelText("سرور"), { target: { value: "smtp.example.test" } });
  fireEvent.change(screen.getByLabelText("ایمیل فرستنده"), { target: { value: "mail@example.test" } });
  fireEvent.click(screen.getByText("ذخیره تنظیمات ایمیل"));
  await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/appointments/email/config", {
    method: "POST", body: expect.objectContaining({ port: 587, password: undefined, secure: false }),
  }));
});
