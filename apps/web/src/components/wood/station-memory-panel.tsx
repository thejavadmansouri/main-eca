"use client";

import * as React from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clock,
  ClipboardCheck,
  Lightbulb,
  Lock,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Timer,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { faDate, faDateTime, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  WORKSHOP_STATION_REGISTRY,
  stationLabelFa,
} from "@/lib/workshop-stations";

export type ShiftCode = "MORNING" | "EVENING" | "NIGHT" | "CUSTOM";

export type StationMemoryEntryType =
  | "EXPERIENCE"
  | "SOLUTION"
  | "DOWNTIME"
  | "MACHINE_TIP"
  | "SAFETY";

export interface StationMemoryUserBrief {
  id: string;
  fullName: string;
  username?: string;
  role?: string;
}

export interface ShiftHandoverItem {
  id: string;
  stationCode: string;
  shiftDate: string;
  shiftCode: ShiftCode | string;
  outgoingUserId: string;
  incomingUserId?: string | null;
  wipSummary?: string | null;
  downtimeMinutes?: number | null;
  downtimeReason?: string | null;
  issuesNote?: string | null;
  solutionNote?: string | null;
  mediaUrls?: string[];
  tags?: string[];
  status: "SUBMITTED" | "ACKNOWLEDGED" | string;
  acknowledgedAt?: string | null;
  acknowledgedById?: string | null;
  createdAt: string;
  outgoingUser?: StationMemoryUserBrief | null;
  incomingUser?: StationMemoryUserBrief | null;
  acknowledgedBy?: StationMemoryUserBrief | null;
}

export interface ShiftHandoverListResponse {
  items: ShiftHandoverItem[];
  total: number;
}

export interface StationMemoryFeedItem {
  id: string;
  source: "MEMORY_NOTE" | "SHIFT_HANDOVER" | "DEFECT_RESOLUTION";
  entryType: string;
  stationCode: string;
  stationLabel?: string;
  title: string;
  content: string;
  occurredAt: string;
  author?: StationMemoryUserBrief | null;
  downtimeMinutes?: number | null;
  tags?: string[];
  mediaUrls?: string[];
  isPinned?: boolean;
  status?: string | null;
}

export interface StationMemorySearchResponse {
  items: StationMemoryFeedItem[];
  total: number;
  counts?: {
    notes?: number;
    handovers?: number;
    defectResolutions?: number;
  };
}

export interface CreateShiftHandoverPayload {
  stationCode: string;
  shiftDate: string;
  shiftCode: ShiftCode;
  incomingUserId?: string;
  wipSummary?: string;
  downtimeMinutes?: number;
  downtimeReason?: string;
  issuesNote?: string;
  solutionNote?: string;
  tags?: string[];
}

export interface CreateMemoryNotePayload {
  stationCode: string;
  entryType: StationMemoryEntryType;
  title: string;
  content: string;
  productionOrderId?: string;
  downtimeMinutes?: number;
  tags?: string[];
  isPinned?: boolean;
}

export interface StationMemoryPanelProps {
  defaultStationCode?: string;
  productionOrderId?: string;
  availableUsers?: StationMemoryUserBrief[];
  onFetchHandovers?: (query: {
    stationCode?: string;
    q?: string;
  }) => Promise<ShiftHandoverListResponse>;
  onCreateHandover?: (
    payload: CreateShiftHandoverPayload,
  ) => Promise<ShiftHandoverItem>;
  onAcknowledgeHandover?: (id: string) => Promise<ShiftHandoverItem>;
  onSearchMemory?: (query: {
    stationCode?: string;
    q?: string;
    entryType?: string;
  }) => Promise<StationMemorySearchResponse>;
  onCreateMemoryNote?: (payload: CreateMemoryNotePayload) => Promise<unknown>;
  onTogglePinNote?: (id: string) => Promise<{ id: string; isPinned: boolean }>;
  className?: string;
}

export const SHIFT_CODE_LABELS_FA: Record<ShiftCode, string> = {
  MORNING: "شیفت صبح",
  EVENING: "شیفت عصر",
  NIGHT: "شیفت شب",
  CUSTOM: "شیفت سفارشی",
};

export const MEMORY_ENTRY_TYPE_LABELS_FA: Record<string, string> = {
  EXPERIENCE: "تجربه کاری",
  SOLUTION: "راه‌حل فنی",
  DOWNTIME: "توقف ایستگاه",
  MACHINE_TIP: "نکته دستگاه",
  SAFETY: "نکته ایمنی",
  SHIFT_HANDOVER: "تحویل شیفت",
  DEFECT_RESOLUTION: "نتیجه پرونده خرابی",
};

const SELECT_CLASS =
  "flex h-9 w-full rounded-[10px] border border-[var(--separator)] bg-card px-3 py-1.5 text-[13px] text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50";

function isForbiddenError(err: unknown): boolean {
  if (err instanceof ApiException && err.status === 403) return true;
  if (
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    Number((err as { status?: unknown }).status) === 403
  ) {
    return true;
  }
  return false;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return "خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.";
}

function parseTags(raw: string): string[] {
  return raw
    .split(/[,،]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function defaultFetchHandovers(query: {
  stationCode?: string;
  q?: string;
}): Promise<ShiftHandoverListResponse> {
  const qs = new URLSearchParams();
  if (query.stationCode) qs.set("stationCode", query.stationCode);
  if (query.q) qs.set("q", query.q);
  const str = qs.toString();
  return apiFetch<ShiftHandoverListResponse>(
    `/wood-industry/shift-handovers${str ? `?${str}` : ""}`,
  );
}

function defaultCreateHandover(
  payload: CreateShiftHandoverPayload,
): Promise<ShiftHandoverItem> {
  return apiFetch<ShiftHandoverItem>("/wood-industry/shift-handovers", {
    method: "POST",
    body: payload,
  });
}

function defaultAcknowledgeHandover(id: string): Promise<ShiftHandoverItem> {
  return apiFetch<ShiftHandoverItem>(
    `/wood-industry/shift-handovers/${encodeURIComponent(id)}/acknowledge`,
    { method: "PATCH" },
  );
}

function defaultSearchMemory(query: {
  stationCode?: string;
  q?: string;
  entryType?: string;
}): Promise<StationMemorySearchResponse> {
  const qs = new URLSearchParams();
  if (query.stationCode) qs.set("stationCode", query.stationCode);
  if (query.q) qs.set("q", query.q);
  if (query.entryType) qs.set("entryType", query.entryType);
  const str = qs.toString();
  return apiFetch<StationMemorySearchResponse>(
    `/wood-industry/station-memory/search${str ? `?${str}` : ""}`,
  );
}

function defaultCreateMemoryNote(
  payload: CreateMemoryNotePayload,
): Promise<unknown> {
  return apiFetch("/wood-industry/station-memory", {
    method: "POST",
    body: payload,
  });
}

function defaultTogglePinNote(
  id: string,
): Promise<{ id: string; isPinned: boolean }> {
  return apiFetch<{ id: string; isPinned: boolean }>(
    `/wood-industry/station-memory/${encodeURIComponent(id)}/pin`,
    { method: "PATCH" },
  );
}

function entryBadgeVariant(
  entryType: string,
): "default" | "secondary" | "destructive" | "success" | "warning" | "outline" {
  switch (entryType) {
    case "SOLUTION":
      return "success";
    case "DOWNTIME":
      return "warning";
    case "SAFETY":
      return "destructive";
    case "MACHINE_TIP":
      return "default";
    case "DEFECT_RESOLUTION":
      return "outline";
    default:
      return "secondary";
  }
}

export function StationMemoryPanel({
  defaultStationCode = "",
  productionOrderId,
  availableUsers = [],
  onFetchHandovers,
  onCreateHandover,
  onAcknowledgeHandover,
  onSearchMemory,
  onCreateMemoryNote,
  onTogglePinNote,
  className,
}: StationMemoryPanelProps) {
  const fetchHandoversFn = onFetchHandovers ?? defaultFetchHandovers;
  const createHandoverFn = onCreateHandover ?? defaultCreateHandover;
  const ackHandoverFn = onAcknowledgeHandover ?? defaultAcknowledgeHandover;
  const searchMemoryFn = onSearchMemory ?? defaultSearchMemory;
  const createNoteFn = onCreateMemoryNote ?? defaultCreateMemoryNote;
  const togglePinFn = onTogglePinNote ?? defaultTogglePinNote;

  const [activeTab, setActiveTab] = React.useState<"handovers" | "memory">(
    "handovers",
  );
  const [stationFilter, setStationFilter] = React.useState(defaultStationCode);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [entryTypeFilter, setEntryTypeFilter] = React.useState("");

  React.useEffect(() => {
    setStationFilter(defaultStationCode);
    if (defaultStationCode) {
      setHoStation(defaultStationCode);
      setNoteStation(defaultStationCode);
    }
  }, [defaultStationCode]);

  // وضعیت تحویل شیفت
  const [handoversLoading, setHandoversLoading] = React.useState(true);
  const [handoversUnauthorized, setHandoversUnauthorized] =
    React.useState(false);
  const [handoversError, setHandoversError] = React.useState<string | null>(
    null,
  );
  const [handovers, setHandovers] = React.useState<ShiftHandoverItem[]>([]);
  const [ackingId, setAckingId] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  // وضعیت جستجوی حافظه ایستگاه
  const [memoryLoading, setMemoryLoading] = React.useState(true);
  const [memoryUnauthorized, setMemoryUnauthorized] = React.useState(false);
  const [memoryError, setMemoryError] = React.useState<string | null>(null);
  const [memoryItems, setMemoryItems] = React.useState<StationMemoryFeedItem[]>(
    [],
  );
  const [memoryCounts, setMemoryCounts] =
    React.useState<StationMemorySearchResponse["counts"]>(undefined);
  const [pinningId, setPinningId] = React.useState<string | null>(null);

  // دیالوگ ثبت تحویل شیفت جدید
  const [handoverDialogOpen, setHandoverDialogOpen] = React.useState(false);
  const [hoStation, setHoStation] = React.useState(defaultStationCode || "SAW");
  const [hoDate, setHoDate] = React.useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [hoShiftCode, setHoShiftCode] = React.useState<ShiftCode>("MORNING");
  const [hoIncomingUserId, setHoIncomingUserId] = React.useState("");
  const [hoWipSummary, setHoWipSummary] = React.useState("");
  const [hoDowntimeMinutes, setHoDowntimeMinutes] = React.useState("0");
  const [hoDowntimeReason, setHoDowntimeReason] = React.useState("");
  const [hoIssuesNote, setHoIssuesNote] = React.useState("");
  const [hoSolutionNote, setHoSolutionNote] = React.useState("");
  const [hoTagsText, setHoTagsText] = React.useState("");
  const [hoSubmitting, setHoSubmitting] = React.useState(false);
  const [hoFormError, setHoFormError] = React.useState<string | null>(null);

  // دیالوگ ثبت یادداشت حافظه ایستگاه
  const [noteDialogOpen, setNoteDialogOpen] = React.useState(false);
  const [noteStation, setNoteStation] = React.useState(
    defaultStationCode || "SAW",
  );
  const [noteType, setNoteType] =
    React.useState<StationMemoryEntryType>("EXPERIENCE");
  const [noteTitle, setNoteTitle] = React.useState("");
  const [noteContent, setNoteContent] = React.useState("");
  const [noteDowntime, setNoteDowntime] = React.useState("0");

  const stationOptions = React.useMemo(() => {
    const list = [...WORKSHOP_STATION_REGISTRY];
    const seen = new Set<string>(list.map((s) => s.code));
    for (const raw of [defaultStationCode, stationFilter, hoStation, noteStation]) {
      const code = raw?.trim();
      if (code && !seen.has(code)) {
        seen.add(code);
        list.push({ code, nameFa: stationLabelFa(code) || code } as (typeof list)[number]);
      }
    }
    return list;
  }, [defaultStationCode, stationFilter, hoStation, noteStation]);
  const [noteTagsText, setNoteTagsText] = React.useState("");
  const [notePinned, setNotePinned] = React.useState(false);
  const [noteSubmitting, setNoteSubmitting] = React.useState(false);
  const [noteFormError, setNoteFormError] = React.useState<string | null>(null);

  const loadHandovers = React.useCallback(async () => {
    setHandoversLoading(true);
    setHandoversError(null);
    setHandoversUnauthorized(false);
    try {
      const res = await fetchHandoversFn({
        stationCode: stationFilter || undefined,
        q: searchQuery.trim() || undefined,
      });
      setHandovers(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      if (isForbiddenError(err)) {
        setHandoversUnauthorized(true);
      } else {
        setHandoversError(getErrorMessage(err));
      }
      setHandovers([]);
    } finally {
      setHandoversLoading(false);
    }
  }, [fetchHandoversFn, stationFilter, searchQuery]);

  const loadMemory = React.useCallback(async () => {
    setMemoryLoading(true);
    setMemoryError(null);
    setMemoryUnauthorized(false);
    try {
      const res = await searchMemoryFn({
        stationCode: stationFilter || undefined,
        q: searchQuery.trim() || undefined,
        entryType: entryTypeFilter || undefined,
      });
      setMemoryItems(Array.isArray(res?.items) ? res.items : []);
      setMemoryCounts(res?.counts);
    } catch (err) {
      if (isForbiddenError(err)) {
        setMemoryUnauthorized(true);
      } else {
        setMemoryError(getErrorMessage(err));
      }
      setMemoryItems([]);
      setMemoryCounts(undefined);
    } finally {
      setMemoryLoading(false);
    }
  }, [searchMemoryFn, stationFilter, searchQuery, entryTypeFilter]);

  React.useEffect(() => {
    void loadHandovers();
  }, [loadHandovers]);

  React.useEffect(() => {
    void loadMemory();
  }, [loadMemory]);

  const handleCreateHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    setHoFormError(null);
    if (!hoStation) {
      setHoFormError("انتخاب ایستگاه الزامی است.");
      return;
    }
    if (!hoDate) {
      setHoFormError("تاریخ شیفت الزامی است.");
      return;
    }

    setHoSubmitting(true);
    try {
      const created = await createHandoverFn({
        stationCode: hoStation,
        shiftDate: new Date(`${hoDate}T08:00:00.000Z`).toISOString(),
        shiftCode: hoShiftCode,
        incomingUserId: hoIncomingUserId || undefined,
        wipSummary: hoWipSummary.trim() || undefined,
        downtimeMinutes: Math.max(0, Math.round(Number(hoDowntimeMinutes) || 0)),
        downtimeReason: hoDowntimeReason.trim() || undefined,
        issuesNote: hoIssuesNote.trim() || undefined,
        solutionNote: hoSolutionNote.trim() || undefined,
        tags: parseTags(hoTagsText),
      });
      setHandovers((prev) => [created, ...prev]);
      setHandoverDialogOpen(false);
      setHoWipSummary("");
      setHoDowntimeMinutes("0");
      setHoDowntimeReason("");
      setHoIssuesNote("");
      setHoSolutionNote("");
      setHoTagsText("");
      void loadMemory();
    } catch (err) {
      setHoFormError(getErrorMessage(err));
    } finally {
      setHoSubmitting(false);
    }
  };

  const handleAcknowledge = async (id: string) => {
    setAckingId(id);
    setActionError(null);
    try {
      const updated = await ackHandoverFn(id);
      setHandovers((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      void loadMemory();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setAckingId(null);
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setNoteFormError(null);

    if (!noteStation) {
      setNoteFormError("انتخاب ایستگاه الزامی است.");
      return;
    }
    if (!noteTitle.trim() || !noteContent.trim()) {
      setNoteFormError("عنوان و شرح یادداشت الزامی است.");
      return;
    }

    setNoteSubmitting(true);
    try {
      await createNoteFn({
        stationCode: noteStation,
        entryType: noteType,
        title: noteTitle.trim(),
        content: noteContent.trim(),
        productionOrderId,
        downtimeMinutes: Math.max(0, Math.round(Number(noteDowntime) || 0)),
        tags: parseTags(noteTagsText),
        isPinned: notePinned,
      });
      setNoteDialogOpen(false);
      setNoteTitle("");
      setNoteContent("");
      setNoteDowntime("0");
      setNoteTagsText("");
      setNotePinned(false);
      void loadMemory();
    } catch (err) {
      setNoteFormError(getErrorMessage(err));
    } finally {
      setNoteSubmitting(false);
    }
  };

  const handleTogglePin = async (id: string) => {
    setPinningId(id);
    setActionError(null);
    try {
      const updated = await togglePinFn(id);
      setMemoryItems((prev) =>
        prev.map((item) =>
          item.id === updated.id ? { ...item, isPinned: updated.isPinned } : item,
        ),
      );
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setPinningId(null);
    }
  };

  const isUnauthorized = handoversUnauthorized && memoryUnauthorized;

  return (
    <section
      dir="rtl"
      className={cn(
        "flex flex-col gap-4 rounded-[18px] border border-[var(--separator)] bg-card/90 p-4 sm:p-5",
        className,
      )}
    >
      {/* هدر */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <BookOpen className="size-5 text-primary" />
            <h2 className="text-[16px] font-semibold text-foreground">
              تحویل شیفت و حافظه قابل جستجوی ایستگاه
            </h2>
          </div>
          <p className="text-[12.5px] text-muted-foreground">
            ثبت و تأیید تحویل شیفت، مستندسازی تجربه‌ها، راه‌حل‌ها، توقف‌ها و
            جستجو در دانش جمعی ایستگاه
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void loadHandovers();
              void loadMemory();
            }}
            disabled={handoversLoading || memoryLoading}
          >
            <RefreshCw
              className={cn(
                "size-3.5",
                (handoversLoading || memoryLoading) && "animate-spin",
              )}
            />
            بروزرسانی
          </Button>
          {!isUnauthorized ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setNoteStation(stationFilter || defaultStationCode || "SAW");
                  setNoteFormError(null);
                  setNoteDialogOpen(true);
                }}
              >
                <Lightbulb className="size-4" />
                ثبت یادداشت حافظه
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setHoStation(stationFilter || defaultStationCode || "SAW");
                  setHoFormError(null);
                  setHandoverDialogOpen(true);
                }}
              >
                <Plus className="size-4" />
                ثبت تحویل شیفت
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* نوار فیلتر مشترک */}
      {!isUnauthorized ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 start-2.5 size-4 text-muted-foreground" />
            <Input
              aria-label="جستجو در حافظه ایستگاه"
              placeholder="جستجو در تجربه‌ها، راه‌حل‌ها، توقف‌ها..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="ps-8 text-[13px]"
            />
          </div>

          <select
            aria-label="فیلتر ایستگاه"
            className={SELECT_CLASS}
            value={stationFilter}
            onChange={(e) => setStationFilter(e.target.value)}
          >
            <option value="">همه ایستگاه‌های کارگاه</option>
            {stationOptions.map((st) => (
              <option key={st.code} value={st.code}>
                {st.nameFa}
              </option>
            ))}
          </select>

          <select
            aria-label="فیلتر نوع ورودی حافظه"
            className={SELECT_CLASS}
            value={entryTypeFilter}
            onChange={(e) => setEntryTypeFilter(e.target.value)}
          >
            <option value="">همه انواع دانش و گزارش‌ها</option>
            <option value="EXPERIENCE">تجربه کاری</option>
            <option value="SOLUTION">راه‌حل فنی</option>
            <option value="DOWNTIME">توقف ایستگاه</option>
            <option value="MACHINE_TIP">نکته دستگاه</option>
            <option value="SAFETY">نکته ایمنی</option>
            <option value="SHIFT_HANDOVER">تحویل شیفت</option>
            <option value="DEFECT_RESOLUTION">نتیجه پرونده خرابی</option>
          </select>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[12px] border border-destructive/30 bg-destructive/5 px-3 py-2 text-[12.5px] text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {/* تب‌ها */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "handovers" | "memory")}
      >
        <TabsList>
          <TabsTrigger value="handovers">
            <ClipboardCheck className="size-4" />
            تحویل شیفت
          </TabsTrigger>
          <TabsTrigger value="memory">
            <BookOpen className="size-4" />
            حافظه ایستگاه و جستجو
          </TabsTrigger>
        </TabsList>

        {/* تب ۱: تحویل شیفت */}
        <TabsContent value="handovers" className="mt-2 flex flex-col gap-3">
          {handoversLoading ? (
            <div data-testid="handovers-loading" className="flex flex-col gap-3">
              <Skeleton className="h-24 w-full rounded-[14px]" />
              <Skeleton className="h-24 w-full rounded-[14px]" />
            </div>
          ) : handoversUnauthorized ? (
            <div
              data-testid="handovers-unauthorized"
              className="flex flex-col items-center gap-2 rounded-[14px] border border-[var(--separator)] bg-muted/30 p-6 text-center"
            >
              <Lock className="size-7 text-muted-foreground" />
              <div className="text-[14px] font-semibold">
                دسترسی به بخش تحویل شیفت ندارید
              </div>
            </div>
          ) : handoversError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-destructive/30 bg-destructive/5 p-4 text-[13px] text-destructive"
            >
              <span>{handoversError}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void loadHandovers()}
              >
                تلاش مجدد
              </Button>
            </div>
          ) : handovers.length === 0 ? (
            <div
              data-testid="handovers-empty"
              className="flex flex-col items-center gap-2.5 rounded-[14px] border border-dashed border-[var(--separator-strong)] bg-muted/20 p-8 text-center"
            >
              <ClipboardCheck className="size-8 text-muted-foreground/70" />
              <div className="text-[14px] font-semibold text-foreground">
                هنوز گزارش تحویل شیفتی ثبت نشده است
              </div>
              <p className="max-w-md text-[12.5px] text-muted-foreground">
                در پایان هر شیفت، وضعیت کار در جریان، توقف‌ها و راه‌حل‌های
                انجام‌شده را برای شیفت بعدی ثبت کنید.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => setHandoverDialogOpen(true)}
              >
                <Plus className="size-4" />
                ثبت تحویل شیفت
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {handovers.map((ho) => (
                <article
                  key={ho.id}
                  data-testid={`handover-card-${ho.id}`}
                  className="flex flex-col gap-2.5 rounded-[14px] border border-[var(--separator)] bg-background/70 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default">
                        {stationLabelFa(ho.stationCode)}
                      </Badge>
                      <Badge variant="outline">
                        {SHIFT_CODE_LABELS_FA[ho.shiftCode as ShiftCode] ??
                          ho.shiftCode}
                      </Badge>
                      <Badge
                        variant={
                          ho.status === "ACKNOWLEDGED" ? "success" : "warning"
                        }
                      >
                        {ho.status === "ACKNOWLEDGED"
                          ? "تأییدشده توسط شیفت بعدی"
                          : "ثبت‌شده — در انتظار تأیید"}
                      </Badge>
                      <span className="inline-flex items-center gap-1 text-[12px] text-muted-foreground">
                        <Clock className="size-3.5" />
                        {faDate(ho.shiftDate)}
                      </span>
                    </div>

                    {ho.status !== "ACKNOWLEDGED" ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={ackingId === ho.id}
                        onClick={() => void handleAcknowledge(ho.id)}
                      >
                        <CheckCircle2 className="size-3.5" />
                        {ackingId === ho.id
                          ? "در حال تأیید..."
                          : "تأیید تحویل شیفت"}
                      </Button>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-1 gap-2 rounded-[10px] border border-[var(--separator)] bg-muted/25 p-2.5 text-[12px] sm:grid-cols-3">
                    <div>
                      <span className="text-muted-foreground">
                        تحویل‌دهنده:{" "}
                      </span>
                      <span className="font-medium text-foreground">
                        {ho.outgoingUser?.fullName ?? "ثبت نشده"}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        تحویل‌گیرنده / تأییدکننده:{" "}
                      </span>
                      <span className="font-medium text-foreground">
                        {ho.acknowledgedBy?.fullName ??
                          ho.incomingUser?.fullName ??
                          "تعیین نشده"}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">مدت توقف: </span>
                      <span className="font-medium text-foreground">
                        {ho.downtimeMinutes != null && ho.downtimeMinutes > 0
                          ? `${toFa(ho.downtimeMinutes)} دقیقه`
                          : "بدون توقف"}
                      </span>
                    </div>
                  </div>

                  {ho.wipSummary ? (
                    <p className="text-[13px] text-foreground">
                      <span className="font-semibold">کار در جریان: </span>
                      {ho.wipSummary}
                    </p>
                  ) : null}

                  {ho.downtimeReason ? (
                    <p className="text-[12.5px] text-warning">
                      <span className="font-semibold">علت توقف: </span>
                      {ho.downtimeReason}
                    </p>
                  ) : null}

                  {ho.issuesNote ? (
                    <p className="text-[12.5px] text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        چالش‌ها و نکات:{" "}
                      </span>
                      {ho.issuesNote}
                    </p>
                  ) : null}

                  {ho.solutionNote ? (
                    <p className="rounded-[8px] bg-success/10 px-2.5 py-1.5 text-[12.5px] text-foreground">
                      <span className="font-semibold text-success">
                        راه‌حل انجام‌شده:{" "}
                      </span>
                      {ho.solutionNote}
                    </p>
                  ) : null}

                  {ho.tags && ho.tags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {ho.tags.map((tag) => (
                        <Badge
                          key={tag}
                          variant="secondary"
                          className="text-[11px]"
                        >
                          #{tag}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </TabsContent>

        {/* تب ۲: حافظه یکپارچه ایستگاه و جستجو */}
        <TabsContent value="memory" className="mt-2 flex flex-col gap-3">
          {memoryCounts ? (
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
              <span>نتایج یافت‌شده:</span>
              <Badge variant="secondary">
                یادداشت‌ها: {toFa(memoryCounts.notes ?? 0)} مورد
              </Badge>
              <Badge variant="secondary">
                تحویل شیفت‌ها: {toFa(memoryCounts.handovers ?? 0)} مورد
              </Badge>
              <Badge variant="secondary">
                راه‌حل پرونده‌های خرابی:{" "}
                {toFa(memoryCounts.defectResolutions ?? 0)} مورد
              </Badge>
            </div>
          ) : null}

          {memoryLoading ? (
            <div data-testid="memory-loading" className="flex flex-col gap-3">
              <Skeleton className="h-24 w-full rounded-[14px]" />
              <Skeleton className="h-24 w-full rounded-[14px]" />
            </div>
          ) : memoryUnauthorized ? (
            <div
              data-testid="memory-unauthorized"
              className="flex flex-col items-center gap-2 rounded-[14px] border border-[var(--separator)] bg-muted/30 p-6 text-center"
            >
              <Lock className="size-7 text-muted-foreground" />
              <div className="text-[14px] font-semibold">
                دسترسی به جستجوی حافظه ایستگاه ندارید
              </div>
            </div>
          ) : memoryError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-destructive/30 bg-destructive/5 p-4 text-[13px] text-destructive"
            >
              <span>{memoryError}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void loadMemory()}
              >
                تلاش مجدد
              </Button>
            </div>
          ) : memoryItems.length === 0 ? (
            <div
              data-testid="memory-empty"
              className="flex flex-col items-center gap-2.5 rounded-[14px] border border-dashed border-[var(--separator-strong)] bg-muted/20 p-8 text-center"
            >
              <BookOpen className="size-8 text-muted-foreground/70" />
              <div className="text-[14px] font-semibold text-foreground">
                موردی در حافظه ایستگاه با این جستجو پیدا نشد
              </div>
              <p className="max-w-md text-[12.5px] text-muted-foreground">
                تجربه‌ها، راه‌حل‌های فنی و نکات تنظیم دستگاه‌ها را ثبت کنید تا
                کل تیم کارگاه به آن دسترسی داشته باشد.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => setNoteDialogOpen(true)}
              >
                <Lightbulb className="size-4" />
                ثبت یادداشت جدید
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {memoryItems.map((item) => (
                <article
                  key={`${item.source}:${item.id}`}
                  data-testid={`memory-card-${item.id}`}
                  className={cn(
                    "flex flex-col gap-2 rounded-[14px] border bg-background/70 p-4",
                    item.isPinned
                      ? "border-primary/40 bg-primary/[0.03]"
                      : "border-[var(--separator)]",
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={entryBadgeVariant(item.entryType)}>
                        {MEMORY_ENTRY_TYPE_LABELS_FA[item.entryType] ??
                          item.entryType}
                      </Badge>
                      <Badge variant="outline">
                        {item.stationLabel ?? stationLabelFa(item.stationCode)}
                      </Badge>
                      {item.isPinned ? (
                        <Badge variant="default">سنجاق‌شده</Badge>
                      ) : null}
                      {item.downtimeMinutes != null &&
                      item.downtimeMinutes > 0 ? (
                        <Badge variant="warning">
                          <Timer className="size-3" />
                          توقف: {toFa(item.downtimeMinutes)} دقیقه
                        </Badge>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11.5px] text-muted-foreground">
                        {faDateTime(item.occurredAt)}
                      </span>
                      {item.source === "MEMORY_NOTE" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={pinningId === item.id}
                          onClick={() => void handleTogglePin(item.id)}
                          aria-label={
                            item.isPinned ? "برداشتن سنجاق" : "سنجاق کردن یادداشت"
                          }
                        >
                          {item.isPinned ? (
                            <PinOff className="size-3.5" />
                          ) : (
                            <Pin className="size-3.5" />
                          )}
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <h3 className="text-[14px] font-semibold text-foreground">
                    {item.title}
                  </h3>
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    {item.content}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11.5px] text-muted-foreground">
                    <span>
                      ثبت‌کننده: {item.author?.fullName ?? "ثبت نشده"}
                    </span>
                    {item.tags && item.tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {item.tags.map((t) => (
                          <Badge
                            key={t}
                            variant="secondary"
                            className="text-[10.5px]"
                          >
                            #{t}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* دیالوگ ثبت تحویل شیفت */}
      <Dialog open={handoverDialogOpen} onOpenChange={setHandoverDialogOpen}>
        <DialogContent
          dir="rtl"
          className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle>ثبت تحویل شیفت ایستگاه</DialogTitle>
            <DialogDescription>
              وضعیت کارهای نیمه‌تمام، توقف‌های فنی و راه‌حل‌های انجام‌شده را
              برای تحویل شفاف به شیفت بعدی ثبت کنید.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateHandover} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ho-station">ایستگاه *</Label>
                <select
                  id="ho-station"
                  className={SELECT_CLASS}
                  value={hoStation}
                  onChange={(e) => setHoStation(e.target.value)}
                  required
                >
                  {stationOptions.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.nameFa}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ho-shift">نوبت شیفت *</Label>
                <select
                  id="ho-shift"
                  className={SELECT_CLASS}
                  value={hoShiftCode}
                  onChange={(e) => setHoShiftCode(e.target.value as ShiftCode)}
                >
                  {(Object.keys(SHIFT_CODE_LABELS_FA) as ShiftCode[]).map(
                    (code) => (
                      <option key={code} value={code}>
                        {SHIFT_CODE_LABELS_FA[code]}
                      </option>
                    ),
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ho-date">تاریخ شیفت *</Label>
                <Input
                  id="ho-date"
                  type="date"
                  dir="ltr"
                  value={hoDate}
                  onChange={(e) => setHoDate(e.target.value)}
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ho-incoming">اپراتور شیفت بعدی (اختیاری)</Label>
                <select
                  id="ho-incoming"
                  className={SELECT_CLASS}
                  value={hoIncomingUserId}
                  onChange={(e) => setHoIncomingUserId(e.target.value)}
                >
                  <option value="">انتخاب نشده</option>
                  {availableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ho-wip">خلاصه کار در جریان (WIP)</Label>
              <Textarea
                id="ho-wip"
                rows={2}
                placeholder="کدام سفارش‌ها و قطعات در دست انجام یا باقی‌مانده هستند؟"
                value={hoWipSummary}
                onChange={(e) => setHoWipSummary(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ho-downtime">مدت توقف (دقیقه)</Label>
                <Input
                  id="ho-downtime"
                  type="number"
                  min={0}
                  max={1440}
                  dir="ltr"
                  value={hoDowntimeMinutes}
                  onChange={(e) => setHoDowntimeMinutes(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ho-downtime-reason">علت توقف (اختیاری)</Label>
                <Input
                  id="ho-downtime-reason"
                  placeholder="مثلاً تعویض تیغه یا تنظیم باد"
                  value={hoDowntimeReason}
                  onChange={(e) => setHoDowntimeReason(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ho-issues">چالش‌ها و موارد مهم شیفت</Label>
              <Textarea
                id="ho-issues"
                rows={2}
                value={hoIssuesNote}
                onChange={(e) => setHoIssuesNote(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ho-solution">راه‌حل یا اقدام انجام‌شده</Label>
              <Textarea
                id="ho-solution"
                rows={2}
                value={hoSolutionNote}
                onChange={(e) => setHoSolutionNote(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ho-tags">برچسب‌ها (جدا شده با ویرگول)</Label>
              <Input
                id="ho-tags"
                placeholder="مثلاً تیغه، کالیبراسیون، چسب"
                value={hoTagsText}
                onChange={(e) => setHoTagsText(e.target.value)}
              />
            </div>

            {hoFormError ? (
              <div
                role="alert"
                className="rounded-[10px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive"
              >
                {hoFormError}
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setHandoverDialogOpen(false)}
              >
                انصراف
              </Button>
              <Button type="submit" disabled={hoSubmitting}>
                {hoSubmitting ? "در حال ثبت..." : "ثبت تحویل شیفت"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* دیالوگ ثبت یادداشت در حافظه ایستگاه */}
      <Dialog open={noteDialogOpen} onOpenChange={setNoteDialogOpen}>
        <DialogContent
          dir="rtl"
          className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle>ثبت یادداشت در حافظه ایستگاه</DialogTitle>
            <DialogDescription>
              تجربه کاری، راه‌حل مشکل تکراری، نکته تنظیم دستگاه یا هشدار ایمنی
              را ثبت کنید.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateNote} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="note-station">ایستگاه *</Label>
                <select
                  id="note-station"
                  className={SELECT_CLASS}
                  value={noteStation}
                  onChange={(e) => setNoteStation(e.target.value)}
                  required
                >
                  {stationOptions.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.nameFa}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="note-type">نوع یادداشت *</Label>
                <select
                  id="note-type"
                  className={SELECT_CLASS}
                  value={noteType}
                  onChange={(e) =>
                    setNoteType(e.target.value as StationMemoryEntryType)
                  }
                >
                  <option value="EXPERIENCE">تجربه کاری</option>
                  <option value="SOLUTION">راه‌حل فنی</option>
                  <option value="DOWNTIME">توقف ایستگاه</option>
                  <option value="MACHINE_TIP">نکته دستگاه</option>
                  <option value="SAFETY">نکته ایمنی</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="note-title">عنوان *</Label>
              <Input
                id="note-title"
                placeholder="مثلاً تنظیم دمای چسب نوار ۲ میل روی MDF سفید"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="note-content">شرح کامل تجربه / راه‌حل *</Label>
              <Textarea
                id="note-content"
                rows={3}
                placeholder="جزئیات دقیق برای استفاده سایر همکاران در شیفت‌های بعدی..."
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="note-downtime">مدت توقف مرتبط (دقیقه)</Label>
                <Input
                  id="note-downtime"
                  type="number"
                  min={0}
                  dir="ltr"
                  value={noteDowntime}
                  onChange={(e) => setNoteDowntime(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="note-tags">برچسب‌ها (با ویرگول)</Label>
                <Input
                  id="note-tags"
                  placeholder="چسب، دما، پی‌وی‌سی"
                  value={noteTagsText}
                  onChange={(e) => setNoteTagsText(e.target.value)}
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-[12.5px] text-foreground">
              <input
                type="checkbox"
                checked={notePinned}
                onChange={(e) => setNotePinned(e.target.checked)}
                className="size-4 rounded border-[var(--separator-strong)]"
              />
              سنجاق کردن به‌عنوان نکته مهم ایستگاه
            </label>

            {noteFormError ? (
              <div
                role="alert"
                className="rounded-[10px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive"
              >
                {noteFormError}
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setNoteDialogOpen(false)}
              >
                انصراف
              </Button>
              <Button type="submit" disabled={noteSubmitting}>
                {noteSubmitting ? "در حال ذخیره..." : "ثبت در حافظه ایستگاه"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
