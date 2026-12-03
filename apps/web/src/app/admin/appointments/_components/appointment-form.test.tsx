import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import type {
  AppointmentLaunchDefaults,
  AppointmentSettingsRow,
  AppointmentTypeRow,
} from "@/lib/appointments";
import { parseAppointmentLaunch } from "@/lib/appointment-launch";

import {
  AppointmentFormDialog,
  type AppointmentFormDefaults,
} from "./appointment-form";

/*
 * jsdom چند API مرورگر را ندارد که Radix هنگام بازشدن دیالوگ صدا می‌زند.
 * نبودشان ایرادِ کامپوننت نیست، کمبودِ محیط تست است.
 */
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia;

afterEach(() => cleanup());

const types: AppointmentTypeRow[] = [
  {
    id: "t1",
    code: "MEASUREMENT",
    title: "بازدید اندازه‌گیری",
    durationMinutes: 60,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    color: "#0ea5e9",
    isActive: true,
  },
];

const settings: AppointmentSettingsRow = {
  defaultReminderHoursBefore: 24,
  sameDayOnlyConfirmation: true,
  timezone: "Asia/Tehran",
  workingHoursStart: "08:00",
  workingHoursEnd: "18:00",
  workingDays: [1, 2, 3, 4, 5, 6],
  holidays: [],
  bookingLeadMinutes: 15,
};

const launch: AppointmentLaunchDefaults = parseAppointmentLaunch(
  new URLSearchParams({
    new: "1",
    crmLeadId: "lead-1",
    customerId: "customer-1",
    leadTitle: "آشپزخانه ام‌دی‌اف رضایی",
    leadContactName: "آقای رضایی",
    leadContactPhone: "09121234567",
  }),
);

const defaults: AppointmentFormDefaults = {
  ...launch,
  title: launch.crmLeadTitle,
  typeId: "t1",
  startTime: new Date(2030, 0, 1, 10, 0).toISOString(),
  endTime: new Date(2030, 0, 1, 11, 0).toISOString(),
};

function renderDialog(onSave: (input: unknown) => Promise<void>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const ui = (open: boolean, launchDefaults?: AppointmentFormDefaults) => (
    <QueryClientProvider client={client}>
      <AppointmentFormDialog
        open={open}
        onOpenChange={() => {}}
        appointment={null}
        defaults={launchDefaults}
        types={types}
        resources={[]}
        existing={[]}
        settings={settings}
        onSave={onSave as any}
      />
    </QueryClientProvider>
  );
  const view = render(ui(false));
  return { view, open: () => view.rerender(ui(true, defaults)) };
}

describe("فرم قرار — پیش‌پرکردن از CRM", () => {
  it("پس از بازشدن، مشتری، فرصت، عنوان و مخاطبِ یادآوری را از CRM پر می‌کند", async () => {
    const { open } = renderDialog(async () => {});

    open();

    await waitFor(() =>
      expect(screen.getByText(/فرصت: آشپزخانه ام‌دی‌اف رضایی/)).toBeTruthy(),
    );
    expect(screen.getByDisplayValue("آشپزخانه ام‌دی‌اف رضایی")).toBeTruthy();
    expect(screen.getByDisplayValue("آقای رضایی")).toBeTruthy();
    expect(screen.getByDisplayValue("09121234567")).toBeTruthy();
    expect(
      (screen.getByRole("checkbox", { name: "ارسال تأییدیه" }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(
      (screen.getByRole("checkbox", { name: "پیامک" }) as HTMLInputElement)
        .checked,
    ).toBe(true);
  });

  it("هنگام ثبت، فرصت و گیرندهٔ پیامک را به payload می‌فرستد — بدون ارسال بیرونی", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { open } = renderDialog(onSave);

    open();

    await screen.findByDisplayValue("09121234567");
    fireEvent.click(screen.getByRole("button", { name: "ثبت قرار" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const [payload] = onSave.mock.calls[0];

    expect(payload).toMatchObject({
      typeId: "t1",
      title: "آشپزخانه ام‌دی‌اف رضایی",
      customerId: "customer-1",
      crmLeadId: "lead-1",
      guests: [{ name: "آقای رضایی", phone: "09121234567" }],
      inviteChannels: ["SMS"],
      sendConfirmation: true,
    });
  });
});
