import { describe, expect, it } from "vitest";

import type { CrmLeadLaunchSource } from "./appointment-launch";
import {
  crmAppointmentLaunchParams,
  crmAppointmentLaunchUrl,
  isNewAppointmentLaunch,
  parseAppointmentLaunch,
} from "./appointment-launch";

const lead: CrmLeadLaunchSource = {
  id: "lead-1",
  title: "آشپزخانه ام‌دی‌اف رضایی",
  customerId: "customer-1",
  contactName: "آقای رضایی",
  contactPhone: "09121234567",
};

describe("CRM → فرم قرار", () => {
  it("شناسهٔ فرصت، مشتری و مخاطبِ یادآوری را به پارامترهای مسیر منتقل می‌کند", () => {
    const params = crmAppointmentLaunchParams(lead);

    expect(params.get("new")).toBe("1");
    expect(params.get("crmLeadId")).toBe("lead-1");
    expect(params.get("customerId")).toBe("customer-1");
    expect(params.get("leadTitle")).toBe("آشپزخانه ام‌دی‌اف رضایی");
    expect(params.get("leadContactName")).toBe("آقای رضایی");
    expect(params.get("leadContactPhone")).toBe("09121234567");
  });

  it("آدرس ساخته‌شده با همان پیش‌فرض‌ها به فرم برمی‌گردد", () => {
    const url = crmAppointmentLaunchUrl(lead);
    expect(url.startsWith("/admin/appointments?")).toBe(true);

    const query = new URLSearchParams(url.split("?")[1]);
    expect(isNewAppointmentLaunch(query)).toBe(true);
    expect(parseAppointmentLaunch(query)).toEqual({
      customerId: "customer-1",
      crmLeadId: "lead-1",
      crmLeadTitle: "آشپزخانه ام‌دی‌اف رضایی",
      crmLeadContactName: "آقای رضایی",
      crmLeadContactPhone: "09121234567",
      productionOrderId: undefined,
      productionOrderTitle: undefined,
    });
  });

  it("مقادیر خالی را به فرم منتقل نمی‌کند و پارامترِ تکراری اضافه نمی‌سازد", () => {
    const params = crmAppointmentLaunchParams({
      id: "lead-2",
      title: "بازدید",
      customerId: " ",
      contactName: "",
      contactPhone: null,
    });

    expect(params.has("customerId")).toBe(false);
    expect(params.has("leadContactName")).toBe(false);
    expect(params.has("leadContactPhone")).toBe(false);
    expect(params.getAll("crmLeadId")).toEqual(["lead-2"]);
  });
});
