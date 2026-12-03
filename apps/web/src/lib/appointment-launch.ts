// ساخت و خواندن پارامترهای «ورود به فرم قرار» از CRM، سفارش و پروندهٔ مشتری.
// خالص و قابل آزمون؛ هیچ ارسال بیرونی انجام نمی‌دهد.
import type { AppointmentLaunchDefaults } from "./appointments";

export const APPOINTMENT_NEW_FLAG = "1";

export const APPOINTMENT_LAUNCH_PARAMS = {
  isNew: "new",
  customerId: "customerId",
  crmLeadId: "crmLeadId",
  crmLeadTitle: "leadTitle",
  crmLeadContactName: "leadContactName",
  crmLeadContactPhone: "leadContactPhone",
  productionOrderId: "productionOrderId",
  productionOrderTitle: "orderTitle",
} as const;

export interface CrmLeadLaunchSource {
  id: string;
  title: string;
  customerId?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
}

interface QueryReader {
  get(name: string): string | null;
}

function clean(value: string | null | undefined): string | undefined {
  const text = value?.trim();
  return text ? text : undefined;
}

/** پارامترهای مسیر CRM → فرم قرار، شامل مخاطبِ یادآوری از همان فرصت فروش. */
export function crmAppointmentLaunchParams(
  lead: CrmLeadLaunchSource,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set(APPOINTMENT_LAUNCH_PARAMS.isNew, APPOINTMENT_NEW_FLAG);
  params.set(APPOINTMENT_LAUNCH_PARAMS.crmLeadId, lead.id);

  const customerId = clean(lead.customerId);
  if (customerId) params.set(APPOINTMENT_LAUNCH_PARAMS.customerId, customerId);

  const contactName = clean(lead.contactName);
  if (contactName) {
    params.set(APPOINTMENT_LAUNCH_PARAMS.crmLeadContactName, contactName);
  }
  const contactPhone = clean(lead.contactPhone);
  if (contactPhone) {
    params.set(APPOINTMENT_LAUNCH_PARAMS.crmLeadContactPhone, contactPhone);
  }

  const title = clean(lead.title);
  if (title) params.set(APPOINTMENT_LAUNCH_PARAMS.crmLeadTitle, title);

  return params;
}

/** آدرس کاملِ صفحهٔ قرارها برای گشودن فرم از یک فرصت فروش. */
export function crmAppointmentLaunchUrl(lead: CrmLeadLaunchSource): string {
  return `/admin/appointments?${crmAppointmentLaunchParams(lead).toString()}`;
}

/** خواندن پارامترهای مسیر و تبدیل به پیش‌فرض‌های قابل‌اتکا برای فرم. */
export function parseAppointmentLaunch(
  searchParams: QueryReader,
): AppointmentLaunchDefaults {
  return {
    customerId: clean(searchParams.get(APPOINTMENT_LAUNCH_PARAMS.customerId)),
    crmLeadId: clean(searchParams.get(APPOINTMENT_LAUNCH_PARAMS.crmLeadId)),
    crmLeadTitle: clean(
      searchParams.get(APPOINTMENT_LAUNCH_PARAMS.crmLeadTitle),
    ),
    crmLeadContactName: clean(
      searchParams.get(APPOINTMENT_LAUNCH_PARAMS.crmLeadContactName),
    ),
    crmLeadContactPhone: clean(
      searchParams.get(APPOINTMENT_LAUNCH_PARAMS.crmLeadContactPhone),
    ),
    productionOrderId: clean(
      searchParams.get(APPOINTMENT_LAUNCH_PARAMS.productionOrderId),
    ),
    productionOrderTitle: clean(
      searchParams.get(APPOINTMENT_LAUNCH_PARAMS.productionOrderTitle),
    ),
  };
}

/** آیا این آدرس باید فرم قرار تازه را باز کند؟ */
export function isNewAppointmentLaunch(searchParams: QueryReader): boolean {
  return (
    searchParams.get(APPOINTMENT_LAUNCH_PARAMS.isNew) === APPOINTMENT_NEW_FLAG
  );
}
