// کلاینت و قرارداد داده‌ی «تقویم و قرارها» — همه‌ی درخواست‌ها از /appointments.
//
// بک‌اند این ماژول در حال تکمیل است و همه‌ی مسیرهای زیر زیر /appointments
// تعریف شده‌اند. UI هیچ‌جا مستقیم fetch نمی‌زند؛ فقط این فایل.
import { apiFetch, apiUrl, type ApiRequestInit } from "./api";
import { useAuthStore } from "./auth-store";
import { ApiException } from "./api-error-messages";
import type { ApiErrorBody } from "./types";

export type AppointmentStatus =
  | "SCHEDULED"
  | "CONFIRMED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW"
  | "NEEDS_ATTENTION";

export type AppointmentSource = "INTERNAL" | "PUBLIC" | "GOOGLE";

export type AppointmentResourceKind =
  | "STAFF"
  | "ROOM"
  | "SHOWROOM"
  | "INSTALLER"
  | "OTHER";

export type AppointmentGuestResponse =
  | "PENDING"
  | "ACCEPTED"
  | "DECLINED"
  | "TENTATIVE";

export type BookingLinkPurpose = "BOOK" | "CONFIRM" | "CANCEL" | "RESCHEDULE";

export type ReminderChannel = "SMS" | "EMAIL";

export type ReminderStatus =
  | "QUEUED"
  | "SENT"
  | "DELIVERED"
  | "FAILED"
  | "CANCELLED";

export type GoogleSyncStatus =
  | "PENDING"
  | "SYNCED"
  | "ERROR"
  | "DISCONNECTED"
  | "NEEDS_ATTENTION";

export interface AppointmentTypeRow {
  id: string;
  code: string;
  title: string;
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  color: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AppointmentResourceRow {
  id: string;
  name: string;
  kind: AppointmentResourceKind;
  employeeId?: string | null;
  userId?: string | null;
  isActive: boolean;
  employee?: { id: string; fullName?: string | null } | null;
  user?: { id: string; fullName?: string | null; username?: string } | null;
}

export interface AppointmentUserRef {
  id: string;
  fullName?: string | null;
  username?: string;
  role?: string;
}

export interface AppointmentCustomerRef {
  id: string;
  firstName: string;
  lastName?: string | null;
  fullName?: string;
  phones?: { id?: string; phone: string; label?: string | null }[];
}

export interface AppointmentCrmLeadRef {
  id: string;
  title: string;
  contactName?: string | null;
  contactPhone?: string | null;
  stage?: string | null;
  nextFollowUp?: string | null;
}

export interface AppointmentProductionOrderRef {
  id: string;
  orderNumber?: string | null;
  code?: string | null;
  title?: string | null;
  customerName?: string | null;
}

export interface AppointmentGuestRow {
  id: string;
  appointmentId?: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  response: AppointmentGuestResponse;
  respondedAt?: string | null;
  createdAt?: string;
  bookingLinks?: AppointmentBookingLinkRow[];
}

export interface AppointmentParticipantRow {
  id: string;
  appointmentId?: string;
  userId?: string | null;
  employeeId?: string | null;
  user?: AppointmentUserRef | null;
  employee?: { id: string; fullName?: string | null; personnelCode?: string } | null;
}

export interface AppointmentResourceAssignmentRow {
  id: string;
  appointmentId?: string;
  resourceId: string;
  resource?: AppointmentResourceRow;
}

export interface AppointmentHistoryRow {
  id: string;
  appointmentId: string;
  actorUserId?: string | null;
  actorUser?: AppointmentUserRef | null;
  changeType: string;
  field?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface AppointmentReminderRow {
  id: string;
  appointmentId: string;
  channel: ReminderChannel;
  scheduledFor: string;
  status: ReminderStatus;
  dedupeKey?: string;
  attemptCount?: number;
  lastError?: string | null;
  sentAt?: string | null;
  deliveredAt?: string | null;
  createdAt?: string;
}

export interface AppointmentBookingLinkRow {
  id: string;
  token: string;
  appointmentId?: string | null;
  guestId?: string | null;
  purpose: BookingLinkPurpose;
  expiresAt?: string | null;
  revokedAt?: string | null;
  createdAt?: string;
  /** آدرس کامل، اگر سرور بسازد. */
  url?: string;
}

export interface AppointmentGoogleSyncRow {
  id: string;
  appointmentId: string;
  connectionId: string;
  googleEventId?: string | null;
  googleEventVersion?: string | null;
  syncStatus: GoogleSyncStatus;
  lastSyncedAt?: string | null;
  lastError?: string | null;
}

export interface AppointmentRow {
  id: string;
  typeId: string;
  title: string;
  customerId?: string | null;
  crmLeadId?: string | null;
  productionOrderId?: string | null;
  responsibleUserId?: string | null;
  address?: string | null;
  privateNote?: string | null;
  status: AppointmentStatus;
  startTime: string;
  endTime: string;
  timezone: string;
  source: AppointmentSource;
  idempotencyKey?: string | null;
  version: number;
  outcome?: string | null;
  noShow?: boolean;
  nextFollowUpAt?: string | null;
  nextFollowUpOwnerId?: string | null;
  sourceTranscript?: string | null;
  voiceAudioPath?: string | null;
  voiceAudioMime?: string | null;
  voiceAudioExpiresAt?: string | null;
  createdAt?: string;
  updatedAt?: string;

  type?: AppointmentTypeRow;
  customer?: AppointmentCustomerRef | null;
  crmLead?: AppointmentCrmLeadRef | null;
  productionOrder?: AppointmentProductionOrderRef | null;
  responsibleUser?: AppointmentUserRef | null;
  nextFollowUpOwner?: AppointmentUserRef | null;
  guests?: AppointmentGuestRow[];
  participants?: AppointmentParticipantRow[];
  resourceAssignments?: AppointmentResourceAssignmentRow[];
  history?: AppointmentHistoryRow[];
  reminders?: AppointmentReminderRow[];
  bookingLinks?: AppointmentBookingLinkRow[];
  googleSyncs?: AppointmentGoogleSyncRow[];
}

export interface AppointmentSettingsRow {
  id?: string;
  defaultReminderHoursBefore: number;
  sameDayOnlyConfirmation: boolean;
  timezone: string;
  workingHoursStart: string;
  workingHoursEnd: string;
  workingDays: number[];
  holidays: string[];
  bookingLeadMinutes: number;
  voiceAudioStorageEnabled?: boolean;
  voiceAudioRetentionDays?: number;
}

export interface AppointmentReminderConfigRow {
  id: string;
  typeId?: string | null;
  channel: ReminderChannel;
  templateKey?: string | null;
  hoursBefore: number;
  isActive: boolean;
}

export interface GoogleCalendarConnectionRow {
  id: string;
  userId?: string | null;
  googleEmail: string;
  calendarId: string;
  calendarName?: string | null;
  isActive: boolean;
  syncEnabled: boolean;
  syncStatus: GoogleSyncStatus;
  lastSyncAt?: string | null;
  lastError?: string | null;
  channelExpiresAt?: string | null;
}

export interface AvailabilitySlot {
  startTime: string;
  endTime: string;
  resourceIds?: string[];
  available?: boolean;
}

export interface AppointmentAvailability {
  date?: string;
  timezone?: string;
  slots: AvailabilitySlot[];
}

/**
 * پیش‌فرض‌های ورود به فرم قرار از مسیرهای دیگر (CRM، سفارش، پروندهٔ مشتری).
 * جدا از `CreateAppointmentInput` نگه داشته می‌شود تا اطلاعات نمایشی و
 * مخاطبِ یادآوری هم قابل انتقال باشند.
 */
export interface AppointmentLaunchDefaults {
  customerId?: string;
  crmLeadId?: string;
  crmLeadTitle?: string;
  crmLeadContactName?: string;
  crmLeadContactPhone?: string;
  productionOrderId?: string;
  productionOrderTitle?: string;
  reminderHoursBefore?: number | null;
  sourceTranscript?: string | null;
  voiceAudioPath?: string | null;
  voiceAudioMime?: string | null;
  voiceAudioExpiresAt?: string | null;
}

export interface CreateAppointmentInput {
  typeId: string;
  title: string;
  customerId?: string | null;
  crmLeadId?: string | null;
  productionOrderId?: string | null;
  responsibleUserId?: string | null;
  address?: string | null;
  privateNote?: string | null;
  status?: AppointmentStatus;
  startTime: string;
  endTime: string;
  timezone?: string;
  source?: AppointmentSource;
  resourceIds?: string[];
  participants?: { userId?: string; employeeId?: string }[];
  guests?: {
    name: string;
    phone?: string;
    email?: string;
    response?: AppointmentGuestResponse;
  }[];
  inviteChannels?: ReminderChannel[];
  reminderHoursBefore?: number | null;
  sendConfirmation?: boolean;
  syncCrmFollowUp?: boolean;
  createCrmLead?: boolean;
  sourceTranscript?: string | null;
  voiceAudioPath?: string | null;
  voiceAudioMime?: string | null;
  voiceAudioExpiresAt?: string | null;
  idempotencyKey?: string;
}

export type UpdateAppointmentInput = Partial<CreateAppointmentInput> & {
  version: number;
};

export interface PublicBookingContext {
  token: string;
  purpose: BookingLinkPurpose;
  expiresAt?: string | null;
  revokedAt?: string | null;
  appointment?: PublicAppointmentView | null;
  guest?: {
    id: string;
    name: string;
    phone?: string | null;
    email?: string | null;
    response: AppointmentGuestResponse;
  } | null;
  type?: AppointmentTypeRow | null;
  settings?: AppointmentSettingsRow | null;
  businessName?: string | null;
  canBook?: boolean;
  canConfirm?: boolean;
  canCancel?: boolean;
  canReschedule?: boolean;
  /** فقط ساعت‌های آزاد؛ هرگز جزئیات قرارهای اشغال‌شده. */
  slots?: AvailabilitySlot[];
}

/**
 * نمای عمومیِ قرار — عمداً فقط فیلدهای امن.
 * privateNote، یادداشت داخلی، تاریخچه و اطلاعات سایر مشتریان هرگز به مهمان نمی‌رسد.
 */
export interface PublicAppointmentView {
  id?: string;
  title: string;
  startTime: string;
  endTime: string;
  timezone: string;
  status: AppointmentStatus;
  type?: AppointmentTypeRow | null;
  address?: string | null;
  responsibleName?: string | null;
  customerName?: string | null;
}

export const APPOINTMENT_STATUSES: AppointmentStatus[] = [
  "SCHEDULED",
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
  "NEEDS_ATTENTION",
];

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  SCHEDULED: "برنامه‌ریزی‌شده",
  CONFIRMED: "تأییدشده",
  IN_PROGRESS: "در حال انجام",
  COMPLETED: "انجام‌شده",
  CANCELLED: "لغوشده",
  NO_SHOW: "عدم حضور",
  NEEDS_ATTENTION: "نیازمند رسیدگی",
};

export const APPOINTMENT_STATUS_COLORS: Record<AppointmentStatus, string> = {
  SCHEDULED: "bg-sky-500/10 text-sky-700 border-sky-500/30",
  CONFIRMED: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30",
  IN_PROGRESS: "bg-amber-500/10 text-amber-700 border-amber-500/30",
  COMPLETED: "bg-violet-500/10 text-violet-700 border-violet-500/30",
  CANCELLED: "bg-rose-500/10 text-rose-700 border-rose-500/30",
  NO_SHOW: "bg-orange-500/10 text-orange-700 border-orange-500/30",
  NEEDS_ATTENTION: "bg-red-500/10 text-red-700 border-red-500/30",
};

export const APPOINTMENT_SOURCE_LABELS: Record<AppointmentSource, string> = {
  INTERNAL: "داخلی",
  PUBLIC: "رزرو عمومی",
  GOOGLE: "گوگل کلندر",
};

export const APPOINTMENT_RESOURCE_KIND_LABELS: Record<
  AppointmentResourceKind,
  string
> = {
  STAFF: "نیرو",
  ROOM: "اتاق",
  SHOWROOM: "شوروم",
  INSTALLER: "نصب‌کننده",
  OTHER: "سایر",
};

export const GUEST_RESPONSE_LABELS: Record<AppointmentGuestResponse, string> = {
  PENDING: "در انتظار پاسخ",
  ACCEPTED: "پذیرفته",
  DECLINED: "رد شده",
  TENTATIVE: "احتمالی",
};

export const REMINDER_STATUS_LABELS: Record<ReminderStatus, string> = {
  QUEUED: "در صف",
  SENT: "ارسال شد",
  DELIVERED: "تحویل تأیید شد",
  FAILED: "ناموفق",
  CANCELLED: "لغو‌شده",
};

export const GOOGLE_SYNC_LABELS: Record<GoogleSyncStatus, string> = {
  PENDING: "در انتظار همگام‌سازی",
  SYNCED: "همگام",
  ERROR: "خطای همگام‌سازی",
  DISCONNECTED: "متصل نیست",
  NEEDS_ATTENTION: "نیازمند رسیدگی",
};

export const BOOKING_PURPOSE_LABELS: Record<BookingLinkPurpose, string> = {
  BOOK: "رزرو وقت",
  CONFIRM: "تأیید قرار",
  CANCEL: "لغو قرار",
  RESCHEDULE: "تغییر زمان",
};

export const DEFAULT_APPOINTMENT_SETTINGS: AppointmentSettingsRow = {
  defaultReminderHoursBefore: 24,
  sameDayOnlyConfirmation: true,
  timezone: "Asia/Tehran",
  workingHoursStart: "08:00",
  workingHoursEnd: "18:00",
  workingDays: [1, 2, 3, 4, 5, 6],
  holidays: [],
  bookingLeadMinutes: 15,
  voiceAudioStorageEnabled: true,
  voiceAudioRetentionDays: 30,
};

function toQuery(params: Record<string, unknown>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) {
      for (const item of v) qs.append(k, String(item));
    } else {
      qs.set(k, String(v));
    }
  }
  const text = qs.toString();
  return text ? `?${text}` : "";
}

/** پاسخ سرور ممکن است آرایه یا {items}/{data} باشد. */
function asList<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object") {
    const body = value as { items?: unknown; data?: unknown; rows?: unknown };
    if (Array.isArray(body.items)) return body.items as T[];
    if (Array.isArray(body.data)) return body.data as T[];
    if (Array.isArray(body.rows)) return body.rows as T[];
  }
  return [];
}

export interface AppointmentListFilters {
  from?: string;
  to?: string;
  status?: AppointmentStatus | "ALL" | null;
  source?: AppointmentSource | "ALL" | null;
  ownerId?: string | null;
  customerId?: string | null;
  crmLeadId?: string | null;
  productionOrderId?: string | null;
  resourceId?: string | null;
  teamId?: string | null;
  search?: string | null;
}

export function getAppointments(
  filters: AppointmentListFilters = {},
): Promise<AppointmentRow[]> {
  const query = toQuery({
    from: filters.from,
    to: filters.to,
    status: filters.status === "ALL" ? undefined : filters.status,
    source: filters.source === "ALL" ? undefined : filters.source,
    ownerId: filters.ownerId,
    customerId: filters.customerId,
    crmLeadId: filters.crmLeadId,
    productionOrderId: filters.productionOrderId,
    resourceId: filters.resourceId,
    teamId: filters.teamId,
    search: filters.search,
  });
  return apiFetch<unknown>(`/appointments${query}`).then(asList<AppointmentRow>);
}

export function getAppointment(id: string): Promise<AppointmentRow> {
  return apiFetch<AppointmentRow>(`/appointments/${encodeURIComponent(id)}`);
}

export function createAppointment(
  body: CreateAppointmentInput,
): Promise<AppointmentRow> {
  return apiFetch<AppointmentRow>("/appointments", { method: "POST", body });
}

export function updateAppointment(
  id: string,
  body: UpdateAppointmentInput,
): Promise<AppointmentRow> {
  return apiFetch<AppointmentRow>(`/appointments/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
}

export function rescheduleAppointment(
  id: string,
  body: {
    startTime: string;
    endTime: string;
    version: number;
    note?: string;
    syncCrmFollowUp?: boolean;
  },
): Promise<AppointmentRow> {
  return apiFetch<AppointmentRow>(
    `/appointments/${encodeURIComponent(id)}/reschedule`,
    { method: "POST", body },
  );
}

export function cancelAppointment(
  id: string,
  body: { version: number; note?: string } = { version: 1 },
): Promise<AppointmentRow> {
  return apiFetch<AppointmentRow>(
    `/appointments/${encodeURIComponent(id)}/cancel`,
    { method: "POST", body },
  );
}

export function recordAppointmentOutcome(
  id: string,
  body: {
    version: number;
    outcome: string;
    noShow?: boolean;
    nextFollowUpAt?: string | null;
    nextFollowUpOwnerId?: string | null;
    syncCrmFollowUp?: boolean;
  },
): Promise<AppointmentRow> {
  return apiFetch<AppointmentRow>(
    `/appointments/${encodeURIComponent(id)}/outcome`,
    { method: "POST", body },
  );
}

export function getAppointmentTypes(): Promise<AppointmentTypeRow[]> {
  return apiFetch<unknown>("/appointments/types").then(asList<AppointmentTypeRow>);
}

export type SaveAppointmentTypeInput = Partial<AppointmentTypeRow> & {
  title?: string;
  code?: string;
};

export function saveAppointmentType(
  body: SaveAppointmentTypeInput,
  id?: string,
): Promise<AppointmentTypeRow> {
  if (id) {
    const {
      code: _omitCode,
      id: _omitId,
      createdAt: _omitCreatedAt,
      updatedAt: _omitUpdatedAt,
      ...patchBody
    } = body;
    return apiFetch<AppointmentTypeRow>(
      `/appointments/types/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: patchBody,
      },
    );
  }
  return apiFetch<AppointmentTypeRow>("/appointments/types", {
    method: "POST",
    body,
  });
}

export function getAppointmentResources(): Promise<AppointmentResourceRow[]> {
  return apiFetch<unknown>("/appointments/resources").then(
    asList<AppointmentResourceRow>,
  );
}

export function saveAppointmentResource(
  body: Partial<AppointmentResourceRow> & { name: string; kind: AppointmentResourceKind },
  id?: string,
): Promise<AppointmentResourceRow> {
  const path = id
    ? `/appointments/resources/${encodeURIComponent(id)}`
    : "/appointments/resources";
  return apiFetch<AppointmentResourceRow>(path, {
    method: id ? "PATCH" : "POST",
    body,
  });
}

export function getAppointmentSettings(): Promise<AppointmentSettingsRow> {
  return apiFetch<AppointmentSettingsRow>("/appointments/settings");
}

export function saveAppointmentSettings(
  body: Partial<AppointmentSettingsRow>,
): Promise<AppointmentSettingsRow> {
  return apiFetch<AppointmentSettingsRow>("/appointments/settings", {
    method: "PATCH",
    body,
  });
}

export function getReminderConfigs(): Promise<AppointmentReminderConfigRow[]> {
  return apiFetch<unknown>("/appointments/reminder-configs").then(
    asList<AppointmentReminderConfigRow>,
  );
}

export function saveReminderConfig(
  body: Partial<AppointmentReminderConfigRow> & {
    channel: ReminderChannel;
    hoursBefore: number;
  },
  id?: string,
): Promise<AppointmentReminderConfigRow> {
  const path = id
    ? `/appointments/reminder-configs/${encodeURIComponent(id)}`
    : "/appointments/reminder-configs";
  return apiFetch<AppointmentReminderConfigRow>(path, {
    method: id ? "PATCH" : "POST",
    body,
  });
}

export function getAvailability(params: {
  from: string;
  to: string;
  typeId?: string;
  resourceIds?: string[];
}): Promise<AppointmentAvailability> {
  const query = toQuery({
    from: params.from,
    to: params.to,
    typeId: params.typeId,
    resourceId: params.resourceIds,
  });
  return apiFetch<AppointmentAvailability>(`/appointments/availability${query}`);
}

export function getAppointmentReminders(
  id: string,
): Promise<AppointmentReminderRow[]> {
  return apiFetch<unknown>(
    `/appointments/${encodeURIComponent(id)}/reminders`,
  ).then(asList<AppointmentReminderRow>);
}

export function createBookingLink(
  id: string,
  body: {
    guestId?: string;
    purpose: BookingLinkPurpose;
    expiresAt?: string | null;
  },
): Promise<AppointmentBookingLinkRow> {
  return apiFetch<AppointmentBookingLinkRow>(
    `/appointments/${encodeURIComponent(id)}/booking-links`,
    { method: "POST", body },
  );
}

export function revokeBookingLink(
  linkId: string,
): Promise<AppointmentBookingLinkRow> {
  return apiFetch<AppointmentBookingLinkRow>(
    `/appointments/booking-links/${encodeURIComponent(linkId)}/revoke`,
    { method: "POST" },
  );
}

export function getGoogleConnections(): Promise<GoogleCalendarConnectionRow[]> {
  return apiFetch<unknown>("/appointments/google/connections").then(
    asList<GoogleCalendarConnectionRow>,
  );
}

export function getGoogleConnectUrl(calendarId?: string): Promise<{ url: string }> {
  return apiFetch<{ url: string }>(
    `/appointments/google/connect-url${toQuery({ calendarId })}`,
  );
}

export function disconnectGoogle(connectionId: string): Promise<unknown> {
  return apiFetch(
    `/appointments/google/connections/${encodeURIComponent(connectionId)}/disconnect`,
    { method: "POST" },
  );
}

// ───────────────────────── رزرو عمومی (بدون احراز هویت) ─────────────────────────

async function publicFetch<R>(
  path: string,
  init: ApiRequestInit = {},
): Promise<R> {
  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string>) ?? {}),
  };
  let body: BodyInit | undefined;
  if (init.body != null) {
    if (typeof init.body === "string") {
      body = init.body;
      if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
    } else {
      body = JSON.stringify(init.body);
      headers["Content-Type"] = "application/json";
    }
  }
  const res = await fetch(`${apiUrl()}${path}`, {
    ...init,
    body,
    headers,
    credentials: "omit",
    cache: "no-store",
  });
  const contentType = res.headers.get("content-type") ?? "";
  const parsed = contentType.includes("application/json")
    ? await res.json().catch(() => null)
    : null;
  if (!res.ok) {
    throw new ApiException(
      res.status,
      (parsed ?? {
        error: `HTTP_${res.status}`,
        message: res.status === 404 ? "این لینک معتبر نیست یا منقضی شده است" : "خطای سرور",
      }) as ApiErrorBody,
    );
  }
  return parsed as R;
}

export function getPublicBooking(token: string): Promise<PublicBookingContext> {
  return publicFetch<PublicBookingContext>(
    `/appointments/public/${encodeURIComponent(token)}`,
  );
}

export function getPublicAvailability(
  token: string,
  date: string,
): Promise<AppointmentAvailability> {
  return publicFetch<AppointmentAvailability>(
    `/appointments/public/${encodeURIComponent(token)}/availability${toQuery({ date })}`,
  );
}

export function bookPublicAppointment(
  token: string,
  body: { startTime: string; name?: string; phone?: string; email?: string },
): Promise<PublicBookingContext> {
  return publicFetch<PublicBookingContext>(
    `/appointments/public/${encodeURIComponent(token)}/book`,
    { method: "POST", body },
  );
}

export function confirmPublicAppointment(
  token: string,
): Promise<PublicBookingContext> {
  return publicFetch<PublicBookingContext>(
    `/appointments/public/${encodeURIComponent(token)}/confirm`,
    { method: "POST" },
  );
}

export function respondPublicAppointment(token: string, response: "DECLINED" | "TENTATIVE") {
  return publicFetch<unknown>(
    `/appointments/public/${encodeURIComponent(token)}/respond`,
    { method: "POST", body: { response } },
  );
}

export function cancelPublicAppointment(
  token: string,
  body: { reason?: string } = {},
): Promise<PublicBookingContext> {
  return publicFetch<PublicBookingContext>(
    `/appointments/public/${encodeURIComponent(token)}/cancel`,
    { method: "POST", body },
  );
}

export function reschedulePublicAppointment(
  token: string,
  body: { startTime: string },
): Promise<PublicBookingContext> {
  return publicFetch<PublicBookingContext>(
    `/appointments/public/${encodeURIComponent(token)}/reschedule`,
    { method: "POST", body },
  );
}

// ───────────────────────── کمک‌کننده‌های نمایش ─────────────────────────

export function appointmentTypeTitle(
  appointment: AppointmentRow,
  types?: AppointmentTypeRow[],
): string {
  return (
    appointment.type?.title ??
    types?.find((t) => t.id === appointment.typeId)?.title ??
    "قرار"
  );
}

export function appointmentTypeColor(
  appointment: AppointmentRow,
  types?: AppointmentTypeRow[],
): string {
  return (
    appointment.type?.color ??
    types?.find((t) => t.id === appointment.typeId)?.color ??
    "#64748b"
  );
}

export function customerName(
  customer?: AppointmentCustomerRef | null,
): string | null {
  if (!customer) return null;
  if (customer.fullName) return customer.fullName;
  return [customer.firstName, customer.lastName].filter(Boolean).join(" ");
}

export function customerPhone(
  customer?: AppointmentCustomerRef | null,
): string | null {
  return customer?.phones?.[0]?.phone ?? null;
}

export function guestDisplayName(guest: AppointmentGuestRow): string {
  return guest.name || guest.phone || guest.email || "مهمان";
}

export function participantName(
  participant: AppointmentParticipantRow,
): string {
  return (
    participant.user?.fullName ||
    participant.user?.username ||
    participant.employee?.fullName ||
    "همکار"
  );
}

/** نامِ منابع مشترکِ یک قرار — نیرو/اتاق/شوروم/نصب‌کننده. */
export function appointmentResourceNames(
  appointment: AppointmentRow,
  resources?: AppointmentResourceRow[],
): string[] {
  return (appointment.resourceAssignments ?? []).map((assignment) => {
    const resource =
      assignment.resource ?? resources?.find((r) => r.id === assignment.resourceId);
    return resource?.name ?? "منبع";
  });
}

export function statusLabel(status: AppointmentStatus | string): string {
  return (
    APPOINTMENT_STATUS_LABELS[status as AppointmentStatus] ?? String(status)
  );
}

export function sourceLabel(source: AppointmentSource | string): string {
  return (
    APPOINTMENT_SOURCE_LABELS[source as AppointmentSource] ?? String(source)
  );
}

export function reminderStatusLabel(status: ReminderStatus | string): string {
  return REMINDER_STATUS_LABELS[status as ReminderStatus] ?? String(status);
}

export interface VoiceAppointmentIntakeResult {
  transcript: string;
  transcriptionMode: "text" | "whisper" | "fallback";
  extracted: {
    title: string;
    typeId: string | null;
    typeCode: string | null;
    startTime: string | null;
    endTime: string | null;
    durationMinutes: number;
    dateMatched: boolean;
    timeMatched: boolean;
    contactName: string | null;
    contactPhone: string;
    address: string | null;
    reminderHoursBefore: number | null;
    notes: string | null;
  };
  matchedCustomers: Array<{
    id: string;
    fullName: string;
    phone: string | null;
    address: string | null;
  }>;
  matchedLeads: Array<{
    id: string;
    title: string;
    contactName: string;
    contactPhone: string;
    stage: string;
    customerId: string | null;
  }>;
  conflicts: Array<{
    id: string;
    title: string;
    startTime: string;
    endTime: string;
    responsibleUserName: string | null;
    isSameUser: boolean;
  }>;
  audio: {
    path: string;
    mime: string;
    expiresAt: string;
  } | null;
  audioSkippedReason?: "STORAGE_DISABLED" | "NO_FILE" | "NOT_REQUESTED";
  voiceAudioStorageEnabled: boolean;
  voiceAudioRetentionDays: number;
}

export function voiceIntakeAppointment(input: {
  transcript?: string;
  file?: File | null;
  saveAudio?: boolean;
}): Promise<VoiceAppointmentIntakeResult> {
  const formData = new FormData();
  if (input.transcript?.trim()) {
    formData.append("transcript", input.transcript.trim());
  }
  if (input.file) {
    formData.append("file", input.file, input.file.name || "voice-note.webm");
  }
  if (input.saveAudio) {
    formData.append("saveAudio", "true");
  }
  return apiFetch<VoiceAppointmentIntakeResult>("/appointments/voice-intake", {
    method: "POST",
    body: formData,
  });
}

export async function fetchAppointmentVoiceAudioBlob(id: string): Promise<Blob> {
  const token = useAuthStore.getState().token;
  const res = await fetch(`${apiUrl()}/appointments/${encodeURIComponent(id)}/voice-audio`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: "include",
  });
  if (!res.ok) {
    throw new ApiException(res.status, {
      error: `HTTP_${res.status}`,
      message:
        res.status === 404
          ? "فایل صوتی یافت نشد یا مدت نگهداری آن پایان یافته است."
          : "بارگذاری فایل صوتی انجام نشد.",
    });
  }
  return res.blob();
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
