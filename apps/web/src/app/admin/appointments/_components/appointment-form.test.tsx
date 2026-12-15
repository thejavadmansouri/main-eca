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
      screen.getByRole("checkbox", { name: "ارسال تأییدیه" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      screen.getByRole("checkbox", { name: "پیامک" }).getAttribute("aria-checked"),
    ).toBe("true");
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

  it("کادر دیالوگ عرض sm:max-w را بازنویسی می‌کند، بدنه اسکرول دارد و تاریخ در label نیست", async () => {
    const { open } = renderDialog(async () => {});
    open();

    const dialog = await screen.findByRole("dialog");
    expect(dialog.className).toContain("sm:max-w-[min(96vw,64rem)]");
    expect(dialog.innerHTML).toContain("overflow-y-auto");

    const dayInput = screen.getByLabelText("روز");
    expect(dayInput.closest("label")).toBeNull();
  });

  it("در حالت ویرایش source و idempotencyKey نمی‌فرستد و version را ارسال می‌کند", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const existingAppt: any = {
      id: "appt-edit-1",
      typeId: "t1",
      title: "قرار قبلی",
      status: "SCHEDULED",
      startTime: new Date(2030, 0, 1, 10, 0).toISOString(),
      endTime: new Date(2030, 0, 1, 11, 0).toISOString(),
      timezone: "Asia/Tehran",
      source: "INTERNAL",
      version: 3,
      guests: [],
      participants: [],
      resourceAssignments: [],
    };
    render(
      <QueryClientProvider client={client}>
        <AppointmentFormDialog
          open={true}
          onOpenChange={() => {}}
          appointment={existingAppt}
          types={types}
          resources={[]}
          existing={[]}
          settings={settings}
          onSave={onSave}
        />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "ذخیرهٔ تغییرات" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const [payload, id] = onSave.mock.calls[0];
    expect(id).toBe("appt-edit-1");
    expect(payload).toMatchObject({ title: "قرار قبلی", version: 3 });
    expect(payload).not.toHaveProperty("source");
    expect(payload).not.toHaveProperty("idempotencyKey");
  });

  it("امکان لغو اتصال فرصت CRM و فعال‌سازی همگام‌سازی پیگیری را دارد", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const existingWithLead: any = {
      id: "appt-lead-1",
      typeId: "t1",
      title: "قرار متصل به CRM",
      crmLeadId: "lead-1",
      crmLead: {
        id: "lead-1",
        title: "کابینت نیاوران",
        nextFollowUp: "2030-06-05T08:00:00.000Z",
      },
      status: "SCHEDULED",
      startTime: new Date(2030, 0, 1, 10, 0).toISOString(),
      endTime: new Date(2030, 0, 1, 11, 0).toISOString(),
      timezone: "Asia/Tehran",
      source: "INTERNAL",
      version: 1,
      guests: [],
      participants: [],
      resourceAssignments: [],
    };

    render(
      <QueryClientProvider client={client}>
        <AppointmentFormDialog
          open={true}
          onOpenChange={() => {}}
          appointment={existingWithLead}
          types={types}
          resources={[]}
          existing={[]}
          settings={settings}
          onSave={onSave}
        />
      </QueryClientProvider>,
    );

    const syncBox = screen.getByRole("checkbox", {
      name: /به‌روزرسانی تاریخ پیگیری CRM/,
    });
    expect(syncBox.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(syncBox);
    expect(syncBox.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "ذخیرهٔ تغییرات" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      crmLeadId: "lead-1",
      syncCrmFollowUp: true,
    });
  });
});
