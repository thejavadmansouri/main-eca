import { apiFetch } from "./api";

export type ShiftChecklistTrigger =
  | "SHIFT_START"
  | "SHIFT_END"
  | "MID_SHIFT"
  | "CUSTOM";

export type ShiftChecklistTargetMode = "ALL" | "CUSTOM";

export type ShiftChecklistRunStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED";

export interface ShiftChecklistTemplateItem {
  id: string;
  title: string;
  description?: string | null;
  isRequired: boolean;
  requiresNote: boolean;
  sortOrder: number;
}

export interface ShiftChecklistAssignee {
  id?: string;
  userId: string | null;
  employeeId: string | null;
  fullName?: string;
  personnelCode?: string | null;
  jobTitle?: string | null;
  role?: string | null;
}

export interface ShiftChecklistTemplate {
  id: string;
  title: string;
  description?: string | null;
  trigger: ShiftChecklistTrigger;
  category: string;
  targetMode: ShiftChecklistTargetMode;
  targetRoles: string[];
  targetStationCodes: string[];
  targetDepartmentIds: string[];
  targetJobTitles: string[];
  isMandatory: boolean;
  showOnMobile: boolean;
  showOnStationTablet: boolean;
  isActive: boolean;
  sortOrder: number;
  createdBy?: { id: string; fullName: string } | null;
  createdAt: string;
  updatedAt: string;
  items: ShiftChecklistTemplateItem[];
  assignees: ShiftChecklistAssignee[];
  completedToday?: number;
  inProgressToday?: number;
}

export interface ShiftChecklistTargetOptions {
  roles: Array<{ value: string; label: string }>;
  stations: Array<{ code: string; label: string }>;
  departments: Array<{ id: string; name: string; code: string }>;
  jobTitles: string[];
  workers: Array<{
    key: string;
    userId: string | null;
    employeeId: string | null;
    fullName: string;
    subtitle: string;
    role: string | null;
    departmentId: string | null;
    jobTitle: string | null;
  }>;
}

export interface ActiveShiftChecklistItem {
  id: string;
  title: string;
  description?: string | null;
  isRequired: boolean;
  requiresNote: boolean;
  sortOrder: number;
  checked: boolean;
  note: string;
  checkedAt?: string | null;
}

export interface ActiveShiftChecklist {
  templateId: string;
  title: string;
  description?: string | null;
  trigger: ShiftChecklistTrigger;
  category: string;
  isMandatory: boolean;
  showOnMobile: boolean;
  showOnStationTablet: boolean;
  runId: string | null;
  status: ShiftChecklistRunStatus;
  note: string;
  completedAt?: string | null;
  checkedCount: number;
  totalCount: number;
  items: ActiveShiftChecklistItem[];
}

export interface MyActiveShiftChecklistsResponse {
  workDate: string;
  actor: {
    actorKey: string;
    actorName: string;
    role: string | null;
    stationCode: string | null;
    isKioskOperator: boolean;
  };
  summary: {
    total: number;
    completed: number;
    pendingStart: number;
    pendingEnd: number;
    pendingOther: number;
    totalStart: number;
    totalEnd: number;
  };
  checklists: ActiveShiftChecklist[];
}

export interface ShiftChecklistRunItemRow {
  id: string;
  templateItemId: string | null;
  titleSnapshot: string;
  isRequired: boolean;
  checked: boolean;
  note?: string | null;
  checkedAt?: string | null;
  sortOrder: number;
}

export interface ShiftChecklistRunRow {
  id: string;
  templateId: string;
  templateTitle: string;
  category: string;
  isMandatory: boolean;
  workDate: string;
  actorKey: string;
  actorName: string;
  stationCode: string | null;
  stationLabel: string | null;
  deviceType: string;
  trigger: ShiftChecklistTrigger;
  status: ShiftChecklistRunStatus;
  note?: string | null;
  startedAt: string;
  completedAt?: string | null;
  updatedAt: string;
  checkedCount: number;
  totalCount: number;
  items: ShiftChecklistRunItemRow[];
}

export interface ShiftChecklistRunsResponse {
  summary: {
    workDate: string;
    total: number;
    completed: number;
    inProgress: number;
    pending: number;
    shiftStartCompleted: number;
    shiftEndCompleted: number;
  };
  runs: ShiftChecklistRunRow[];
}

export interface ShiftChecklistTemplatePayload {
  title: string;
  description?: string | null;
  trigger: ShiftChecklistTrigger;
  category?: string;
  targetMode: ShiftChecklistTargetMode;
  targetRoles?: string[];
  targetStationCodes?: string[];
  targetDepartmentIds?: string[];
  targetJobTitles?: string[];
  assignees?: Array<{ userId?: string | null; employeeId?: string | null }>;
  isMandatory?: boolean;
  showOnMobile?: boolean;
  showOnStationTablet?: boolean;
  isActive?: boolean;
  sortOrder?: number;
  items: Array<{
    id?: string;
    title: string;
    description?: string | null;
    isRequired?: boolean;
    requiresNote?: boolean;
    sortOrder?: number;
  }>;
}

export const SHIFT_CHECKLIST_TRIGGER_LABELS: Record<ShiftChecklistTrigger, string> = {
  SHIFT_START: "شروع شیفت (اول صبح)",
  SHIFT_END: "پایان شیفت",
  MID_SHIFT: "میانه شیفت",
  CUSTOM: "سفارشی / دوره‌ای",
};

export const SHIFT_CHECKLIST_TRIGGER_SHORT_LABELS: Record<ShiftChecklistTrigger, string> = {
  SHIFT_START: "شروع شیفت",
  SHIFT_END: "پایان شیفت",
  MID_SHIFT: "میانه شیفت",
  CUSTOM: "سفارشی",
};

export const SHIFT_CHECKLIST_RUN_STATUS_LABELS: Record<ShiftChecklistRunStatus, string> = {
  PENDING: "تکمیل‌نشده",
  IN_PROGRESS: "در حال تکمیل",
  COMPLETED: "تکمیل‌شده",
};

export function getShiftChecklistTargets(): Promise<ShiftChecklistTargetOptions> {
  return apiFetch<ShiftChecklistTargetOptions>("/shift-checklists/targets");
}

export function getShiftChecklistTemplates(params?: {
  trigger?: ShiftChecklistTrigger;
  isActive?: boolean;
  search?: string;
  workDate?: string;
}): Promise<ShiftChecklistTemplate[]> {
  const qs = new URLSearchParams();
  if (params?.trigger) qs.set("trigger", params.trigger);
  if (typeof params?.isActive === "boolean") {
    qs.set("isActive", String(params.isActive));
  }
  if (params?.search) qs.set("search", params.search);
  if (params?.workDate) qs.set("workDate", params.workDate);
  const query = qs.toString();
  return apiFetch<ShiftChecklistTemplate[]>(
    `/shift-checklists/templates${query ? `?${query}` : ""}`,
  );
}

export function createShiftChecklistTemplate(
  body: ShiftChecklistTemplatePayload,
): Promise<ShiftChecklistTemplate> {
  return apiFetch<ShiftChecklistTemplate>("/shift-checklists/templates", {
    method: "POST",
    body,
  });
}

export function updateShiftChecklistTemplate(
  id: string,
  body: Partial<ShiftChecklistTemplatePayload>,
): Promise<ShiftChecklistTemplate> {
  return apiFetch<ShiftChecklistTemplate>(
    `/shift-checklists/templates/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body,
    },
  );
}

export function duplicateShiftChecklistTemplate(
  id: string,
): Promise<ShiftChecklistTemplate> {
  return apiFetch<ShiftChecklistTemplate>(
    `/shift-checklists/templates/${encodeURIComponent(id)}/duplicate`,
    { method: "POST" },
  );
}

export function deleteShiftChecklistTemplate(
  id: string,
): Promise<{ ok: boolean; id: string }> {
  return apiFetch<{ ok: boolean; id: string }>(
    `/shift-checklists/templates/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function getMyActiveShiftChecklists(params?: {
  stationCode?: string;
  deviceType?: "MOBILE" | "STATION_TABLET" | "WEB";
  trigger?: ShiftChecklistTrigger;
  workDate?: string;
}): Promise<MyActiveShiftChecklistsResponse> {
  const qs = new URLSearchParams();
  if (params?.stationCode) qs.set("stationCode", params.stationCode);
  if (params?.deviceType) qs.set("deviceType", params.deviceType);
  if (params?.trigger) qs.set("trigger", params.trigger);
  if (params?.workDate) qs.set("workDate", params.workDate);
  const query = qs.toString();
  return apiFetch<MyActiveShiftChecklistsResponse>(
    `/shift-checklists/my-active${query ? `?${query}` : ""}`,
  );
}

export function submitShiftChecklist(
  templateId: string,
  body: {
    workDate?: string;
    stationCode?: string | null;
    deviceType?: "MOBILE" | "STATION_TABLET" | "WEB";
    note?: string | null;
    finalize?: boolean;
    items: Array<{
      templateItemId: string;
      checked: boolean;
      note?: string | null;
    }>;
  },
): Promise<{
  runId: string;
  templateId: string;
  workDate: string;
  status: ShiftChecklistRunStatus;
  note: string;
  completedAt?: string | null;
  checkedCount: number;
  totalCount: number;
}> {
  return apiFetch(
    `/shift-checklists/templates/${encodeURIComponent(templateId)}/submit`,
    {
      method: "POST",
      body,
    },
  );
}

export function getShiftChecklistRuns(params?: {
  workDate?: string;
  trigger?: ShiftChecklistTrigger;
  status?: ShiftChecklistRunStatus;
  stationCode?: string;
  templateId?: string;
}): Promise<ShiftChecklistRunsResponse> {
  const qs = new URLSearchParams();
  if (params?.workDate) qs.set("workDate", params.workDate);
  if (params?.trigger) qs.set("trigger", params.trigger);
  if (params?.status) qs.set("status", params.status);
  if (params?.stationCode) qs.set("stationCode", params.stationCode);
  if (params?.templateId) qs.set("templateId", params.templateId);
  const query = qs.toString();
  return apiFetch<ShiftChecklistRunsResponse>(
    `/shift-checklists/runs${query ? `?${query}` : ""}`,
  );
}
