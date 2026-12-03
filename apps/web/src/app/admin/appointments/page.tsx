"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Filter,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Settings2,
  Table2,
  Users,
} from "lucide-react";

import {
  DEFAULT_APPOINTMENT_SETTINGS,
  type AppointmentBookingLinkRow,
  type AppointmentResourceRow,
  type AppointmentRow,
  type AppointmentSettingsRow,
  type AppointmentStatus,
  type AppointmentTypeRow,
  type BookingLinkPurpose,
  type CreateAppointmentInput,
  type UpdateAppointmentInput,
  cancelAppointment,
  createAppointment,
  createBookingLink,
  disconnectGoogle,
  getAppointmentResources,
  getAppointmentSettings,
  getAppointmentTypes,
  getAppointments,
  getGoogleConnectUrl,
  getGoogleConnections,
  recordAppointmentOutcome,
  rescheduleAppointment,
  revokeBookingLink,
  saveAppointmentSettings,
  saveAppointmentType,
  updateAppointment,
} from "@/lib/appointments";
import {
  addDays,
  appointmentsForDay,
  findConflicts,
  jalaliFullDate,
  jalaliMonthLabel,
  monthGridDays,
  sameDay,
  startOfDay,
  startOfWeek,
  weekDays,
} from "@/lib/appointments-calendar";
import { useAuthStore } from "@/lib/auth-store";
import { getMyProfile } from "@/lib/api";
import {
  isNewAppointmentLaunch,
  parseAppointmentLaunch,
} from "@/lib/appointment-launch";
import { useInstallationModules } from "@/lib/installation-modules";
import { cn } from "@/lib/utils";

import { PageHeader } from "@/components/page-header";
import { ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AppointmentFormDialog,
  type AppointmentFormDefaults,
} from "./_components/appointment-form";
import { AppointmentDetailDialog } from "./_components/appointment-detail";
import { AppointmentsSettingsDialog } from "./_components/appointments-settings";
import {
  CalendarRangeLabel,
  ListCalendar,
  MonthCalendar,
  StaffSchedule,
  TimeGridCalendar,
} from "./_components/calendar-views";

type ViewMode = "week" | "day" | "month" | "list" | "staff";

const VIEWS: { key: ViewMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "week", label: "هفته", icon: LayoutGrid },
  { key: "day", label: "روز", icon: CalendarDays },
  { key: "month", label: "ماه", icon: Calendar },
  { key: "list", label: "فهرست", icon: List },
  { key: "staff", label: "برنامهٔ نیروها", icon: Users },
];

function rangeFor(view: ViewMode, anchor: Date): { from: Date; to: Date; days: ReturnType<typeof weekDays> } {
  if (view === "day") {
    const days = weekDays(anchor).filter((day) => sameDay(day.date, anchor));
    return { from: startOfDay(anchor), to: addDays(startOfDay(anchor), 1), days };
  }
  if (view === "month") {
    const days = monthGridDays(anchor);
    return {
      from: startOfDay(days[0].date),
      to: addDays(startOfDay(days[days.length - 1].date), 1),
      days,
    };
  }
  if (view === "list") {
    return {
      from: startOfDay(anchor),
      to: addDays(startOfDay(anchor), 30),
      days: weekDays(anchor),
    };
  }
  const start = startOfWeek(anchor);
  return {
    from: startOfDay(start),
    to: addDays(startOfDay(start), 7),
    days: weekDays(anchor),
  };
}

function parseIsoDateParam(value: string | null): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export default function AppointmentsPage() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const modules = useInstallationModules().data?.modules;
  const profileQuery = useQuery({
    queryKey: ["my-profile"],
    queryFn: getMyProfile,
    enabled: Boolean(user) && !user?.employee?.department?.id,
    staleTime: 5 * 60_000,
  });
  const myTeamId =
    user?.employee?.department?.id ??
    profileQuery.data?.employee?.department?.id ??
    null;
  const [view, setView] = React.useState<ViewMode>("week");
  const [anchor, setAnchor] = React.useState<Date>(
    () => parseIsoDateParam(searchParams.get("date")) ?? new Date(),
  );
  const [status, setStatus] = React.useState<AppointmentStatus | "ALL">("ALL");
  const [source, setSource] = React.useState<"ALL" | "INTERNAL" | "PUBLIC" | "GOOGLE">("ALL");
  const [scope, setScope] = React.useState<"ALL" | "ME" | "TEAM">("ALL");
  const [resourceFilter, setResourceFilter] = React.useState("ALL");

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<AppointmentRow | null>(null);
  const [formDefaults, setFormDefaults] = React.useState<AppointmentFormDefaults | undefined>();
  const [selected, setSelected] = React.useState<AppointmentRow | null>(null);
  const [detailOpen, setDetailOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const handledNew = React.useRef(false);
  const handledOpen = React.useRef(false);

  const range = React.useMemo(() => rangeFor(view, anchor), [view, anchor]);
  const fromIso = range.from.toISOString();
  const toIso = range.to.toISOString();

  const appointmentsQuery = useQuery({
    queryKey: ["appointments", fromIso, toIso, status, source, scope, resourceFilter, user?.id, myTeamId],
    queryFn: () =>
      getAppointments({
        from: fromIso,
        to: toIso,
        status,
        source,
        ownerId: scope === "ME" ? user?.id : undefined,
        teamId: scope === "TEAM" ? myTeamId ?? undefined : undefined,
        resourceId: resourceFilter === "ALL" ? undefined : resourceFilter,
      }),
    refetchInterval: 60_000,
  });

  const typesQuery = useQuery({
    queryKey: ["appointment-types"],
    queryFn: getAppointmentTypes,
  });
  const resourcesQuery = useQuery({
    queryKey: ["appointment-resources"],
    queryFn: getAppointmentResources,
  });
  const settingsQuery = useQuery({
    queryKey: ["appointment-settings"],
    queryFn: getAppointmentSettings,
  });
  const googleQuery = useQuery({
    queryKey: ["appointment-google-connections"],
    queryFn: getGoogleConnections,
  });

  const types = typesQuery.data ?? [];
  const resources = resourcesQuery.data ?? [];
  const settings = settingsQuery.data ?? DEFAULT_APPOINTMENT_SETTINGS;
  const connections = googleQuery.data ?? [];
  const appointments = appointmentsQuery.data ?? [];
  const now = new Date();
  const launchDefaults = React.useMemo(
    () => parseAppointmentLaunch(searchParams),
    [searchParams],
  );

  React.useEffect(() => {
    if (handledNew.current) return;
    if (!isNewAppointmentLaunch(searchParams)) return;
    // نوع قرار از سرور می‌آید؛ پیش از رسیدن آن فرم با نوع خالی باز نشود.
    if (!typesQuery.isFetched) return;
    handledNew.current = true;
    const date = parseIsoDateParam(searchParams.get("date"));
    const start = date ?? new Date();
    if (!date) {
      start.setSeconds(0, 0);
      start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0);
    }
    const type = types.find((item) => item.isActive) ?? types[0];
    const end = new Date(start.getTime() + (type?.durationMinutes ?? 60) * 60_000);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFormDefaults({
      ...launchDefaults,
      title: launchDefaults.crmLeadTitle,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      typeId: type?.id,
    });
    setEditing(null);
    setFormOpen(true);
  }, [searchParams, types, typesQuery.isFetched, launchDefaults]);

  React.useEffect(() => {
    if (handledOpen.current) return;
    const id = searchParams.get("open");
    if (!id || appointments.length === 0) return;
    const found = appointments.find((row) => row.id === id);
    if (found) {
      handledOpen.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelected(found);
      setDetailOpen(true);
    }
  }, [searchParams, appointments]);

  const invalidateAll = React.useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["appointments"] });
    queryClient.invalidateQueries({ queryKey: ["appointment"] });
    queryClient.invalidateQueries({ queryKey: ["appointment-reminders"] });
  }, [queryClient]);

  const saveMutation = useMutation({
    mutationFn: async ({ input, id }: { input: CreateAppointmentInput | UpdateAppointmentInput; id?: string }) => {
      if (id) return updateAppointment(id, input as UpdateAppointmentInput);
      return createAppointment(input as CreateAppointmentInput);
    },
    onSuccess: (saved) => {
      invalidateAll();
      setSelected(saved);
      toast.success("قرار ذخیره شد.");
    },
  });

  const quickMoveMutation = useMutation({
    mutationFn: ({ row, start, end }: { row: AppointmentRow; start: Date; end: Date }) =>
      rescheduleAppointment(row.id, {
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        version: row.version,
      }),
    onSuccess: () => {
      invalidateAll();
      toast.success("زمان قرار جابه‌جا شد.");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "جابه‌جایی قرار انجام نشد.");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ row, note }: { row: AppointmentRow; note?: string }) =>
      cancelAppointment(row.id, { version: row.version, note }),
    onSuccess: () => {
      invalidateAll();
      toast.success("قرار لغو و ظرفیت منابع آزاد شد.");
    },
  });

  const outcomeMutation = useMutation({
    mutationFn: ({
      row,
      input,
    }: {
      row: AppointmentRow;
      input: {
        outcome: string;
        noShow: boolean;
        nextFollowUpAt: string | null;
        nextFollowUpOwnerId: string | null;
      };
    }) =>
      recordAppointmentOutcome(row.id, {
        version: row.version,
        outcome: input.outcome,
        noShow: input.noShow,
        nextFollowUpAt: input.nextFollowUpAt,
        nextFollowUpOwnerId: input.nextFollowUpOwnerId,
      }),
    onSuccess: () => {
      invalidateAll();
      toast.success("نتیجه و پیگیری ثبت شد.");
    },
  });

  const linkMutation = useMutation({
    mutationFn: ({
      row,
      purpose,
      guestId,
    }: {
      row: AppointmentRow;
      purpose: BookingLinkPurpose;
      guestId?: string;
    }) => createBookingLink(row.id, { purpose, guestId }),
    onSuccess: () => {
      invalidateAll();
      queryClient.invalidateQueries({ queryKey: ["appointment", selected?.id] });
      toast.success("لینک ساخته شد.");
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (link: AppointmentBookingLinkRow) => revokeBookingLink(link.id),
    onSuccess: () => {
      invalidateAll();
      toast.success("لینک باطل شد.");
    },
  });

  const settingsMutation = useMutation({
    mutationFn: (input: Partial<AppointmentSettingsRow>) => saveAppointmentSettings(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointment-settings"] });
      toast.success("تنظیمات تقویم ذخیره شد.");
    },
  });

  const typeMutation = useMutation({
    mutationFn: ({
      input,
      id,
    }: {
      input: Partial<AppointmentTypeRow> & { code: string; title: string };
      id?: string;
    }) => saveAppointmentType(input, id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointment-types"] });
      toast.success("نوع قرار ذخیره شد.");
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: disconnectGoogle,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointment-google-connections"] });
      toast.success("اتصال گوگل قطع شد.");
    },
  });

  const openCreate = (start?: Date) => {
    const base = start ?? new Date();
    if (!start) {
      base.setSeconds(0, 0);
      base.setMinutes(Math.ceil(base.getMinutes() / 15) * 15, 0, 0);
    }
    const type = types.find((item) => item.isActive) ?? types[0];
    setFormDefaults({
      ...launchDefaults,
      title: launchDefaults.crmLeadTitle,
      startTime: base.toISOString(),
      endTime: new Date(base.getTime() + (type?.durationMinutes ?? 60) * 60_000).toISOString(),
      typeId: type?.id,
    });
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (row: AppointmentRow) => {
    setEditing(row);
    setFormDefaults(undefined);
    setFormOpen(true);
    setDetailOpen(false);
  };

  const quickChange = (row: AppointmentRow, start: Date, end: Date) => {
    if (end.getTime() <= start.getTime()) return;
    const conflicts = findConflicts(
      {
        id: row.id,
        startTime: start,
        endTime: end,
        resourceIds: row.resourceAssignments?.map((assignment) => assignment.resourceId) ?? [],
        responsibleUserId: row.responsibleUserId,
      },
      appointments,
      resources,
    );
    if (conflicts.length > 0) {
      toast.warning(
        `این زمان با «${conflicts[0].appointment.title}» تداخل دارد (${conflicts[0].reasons.join("، ")}). از فرم ویرایش استفاده کنید.`,
      );
      return;
    }
    quickMoveMutation.mutate({ row, start, end });
  };

  const navigate = (direction: -1 | 1) => {
    setAnchor((current) => {
      if (view === "day") return addDays(current, direction);
      if (view === "month") return new Date(current.getFullYear(), current.getMonth() + direction, 1);
      if (view === "list") return addDays(current, direction * 30);
      return addDays(current, direction * 7);
    });
  };

  const counts = React.useMemo(() => {
    const today = appointmentsForDay(appointments, now);
    return {
      today: today.length,
      scheduled: appointments.filter((row) => row.status === "SCHEDULED" || row.status === "CONFIRMED").length,
      needsAttention: appointments.filter((row) => row.status === "NEEDS_ATTENTION").length,
      cancelled: appointments.filter((row) => row.status === "CANCELLED").length,
    };
  }, [appointments, now]);

  const selectedFresh =
    appointments.find((row) => row.id === selected?.id) ?? selected;

  const connectGoogle = async (calendarId: string) => {
    const result = await getGoogleConnectUrl(calendarId);
    if (result?.url) {
      window.location.href = result.url;
      return;
    }
    throw new Error("آدرس اتصال گوگل از سرور دریافت نشد.");
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="تقویم و قرارها"
        description="زمان‌بندی بازدید اندازه‌گیری، تأیید طرح، جلسهٔ شوروم، نصب و خدمات پس از فروش"
        icon={Calendar}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {modules !== null && modules !== undefined && !modules.includes("appointments") && (
              <Badge variant="outline" className="text-destructive">
                ماژول قرارها در قرارداد فعال نیست
              </Badge>
            )}
            <Button variant="outline" onClick={() => setSettingsOpen(true)}>
              <Settings2 className="me-1.5 size-4" /> تنظیمات
            </Button>
            <Button onClick={() => openCreate()}>
              <Plus className="me-1.5 size-4" /> قرار جدید
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="بازهٔ قبل">
            <ChevronRight className="size-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAnchor(new Date())}>
            امروز
          </Button>
          <Button variant="ghost" size="icon" onClick={() => navigate(1)} aria-label="بازهٔ بعد">
            <ChevronLeft className="size-4" />
          </Button>
        </div>

        <div className="text-sm font-semibold">
          {view === "month" ? jalaliMonthLabel(anchor) : view === "day" ? jalaliFullDate(anchor) : `${jalaliFullDate(range.from)} تا ${jalaliFullDate(addDays(range.to, -1))}`}
        </div>

        <div className="mx-1 h-6 w-px bg-border" />

        <div className="flex flex-wrap items-center gap-1">
          {VIEWS.map((item) => {
            const Icon = item.icon;
            return (
              <Button
                key={item.key}
                variant={view === item.key ? "default" : "ghost"}
                size="sm"
                onClick={() => setView(item.key)}
                aria-pressed={view === item.key}
              >
                <Icon className="me-1 size-3.5" /> {item.label}
              </Button>
            );
          })}
        </div>

        <div className="ms-auto flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Filter className="size-3.5" /> فیلتر
          </span>
          <select
            value={scope}
            onChange={(event) => setScope(event.target.value as typeof scope)}
            className="h-8 rounded-lg border bg-card px-2 text-xs"
            aria-label="دامنهٔ دید"
          >
            <option value="ALL">همهٔ کارگاه</option>
            <option value="TEAM" disabled={!myTeamId}>
              تیم من
            </option>
            <option value="ME">من</option>
          </select>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as typeof status)}
            className="h-8 rounded-lg border bg-card px-2 text-xs"
            aria-label="وضعیت"
          >
            <option value="ALL">همهٔ وضعیت‌ها</option>
            <option value="SCHEDULED">برنامه‌ریزی‌شده</option>
            <option value="CONFIRMED">تأییدشده</option>
            <option value="IN_PROGRESS">در حال انجام</option>
            <option value="COMPLETED">انجام‌شده</option>
            <option value="NO_SHOW">عدم حضور</option>
            <option value="NEEDS_ATTENTION">نیازمند رسیدگی</option>
            <option value="CANCELLED">لغوشده</option>
          </select>
          <select
            value={source}
            onChange={(event) => setSource(event.target.value as typeof source)}
            className="h-8 rounded-lg border bg-card px-2 text-xs"
            aria-label="منبع رزرو"
          >
            <option value="ALL">همهٔ منابع</option>
            <option value="INTERNAL">داخلی</option>
            <option value="PUBLIC">رزرو مشتری</option>
            <option value="GOOGLE">گوگل کلندر</option>
          </select>
          <select
            value={resourceFilter}
            onChange={(event) => setResourceFilter(event.target.value)}
            className="h-8 max-w-40 rounded-lg border bg-card px-2 text-xs"
            aria-label="نیرو یا منبع"
          >
            <option value="ALL">همهٔ نیروها و منابع</option>
            {resources.map((resource) => (
              <option key={resource.id} value={resource.id}>
                {resource.name}
              </option>
            ))}
          </select>
          <Button variant="ghost" size="icon" onClick={() => appointmentsQuery.refetch()} aria-label="تازه‌سازی">
            <RefreshCw className={cn("size-4", appointmentsQuery.isFetching && "animate-spin")} />
          </Button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-4">
        {[
          { label: "امروز", value: counts.today, icon: CalendarDays },
          { label: "در جریان", value: counts.scheduled, icon: Table2 },
          { label: "نیازمند رسیدگی", value: counts.needsAttention, icon: AlertTriangle },
          { label: "لغوشده", value: counts.cancelled, icon: Calendar },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-muted">
                <Icon className="size-4 text-muted-foreground" />
              </span>
              <span>
                <span className="block text-[11px] text-muted-foreground">{item.label}</span>
                <span className="block text-lg font-bold leading-none">{item.value.toLocaleString("fa-IR")}</span>
              </span>
            </div>
          );
        })}
      </div>

      {appointmentsQuery.isLoading ? (
        <LoadingState label="در حال بارگذاری قرارها…" />
      ) : appointmentsQuery.isError ? (
        <ErrorState
          message="دریافت قرارها از /appointments انجام نشد."
          onRetry={() => appointmentsQuery.refetch()}
        />
      ) : (
        <>
          {view === "week" || view === "day" ? (
            <div className="space-y-2">
              <TimeGridCalendar
                days={range.days}
                appointments={appointments}
                types={types}
                resources={resources}
                settings={settings}
                selectedId={selected?.id}
                onSelect={(row) => {
                  setSelected(row);
                  setDetailOpen(true);
                }}
                onCreateAt={openCreate}
                onQuickChange={quickChange}
              />
              <p className="text-[11px] text-muted-foreground">
                کلیک روی خانهٔ خالی قرار می‌سازد. با فوکوس روی قرار: Alt + ←/→ جابه‌جایی ۱۵ دقیقه‌ای و Alt + ↑/↓ تغییر مدت.
              </p>
            </div>
          ) : view === "month" ? (
            <MonthCalendar
              days={range.days}
              appointments={appointments}
              types={types}
              onSelect={(row) => {
                setSelected(row);
                setDetailOpen(true);
              }}
              onDayClick={(day) => {
                setAnchor(day);
                setView("day");
              }}
            />
          ) : view === "list" ? (
            <ListCalendar
              appointments={appointments}
              types={types}
              onSelect={(row) => {
                setSelected(row);
                setDetailOpen(true);
              }}
            />
          ) : (
            <StaffSchedule
              days={range.days}
              appointments={appointments}
              types={types}
              resources={resources}
              onSelect={(row) => {
                setSelected(row);
                setDetailOpen(true);
              }}
            />
          )}
        </>
      )}

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        <CalendarRangeLabel anchor={anchor} view={view} />
        {modules === null || modules === undefined ? null : (
          <span>مجوز فعال: {modules.includes("appointments") ? "تقویم و قرارها" : "بدون مجوز"}</span>
        )}
      </div>

      <AppointmentFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) {
            setEditing(null);
            setFormDefaults(undefined);
          }
        }}
        appointment={editing}
        defaults={formDefaults}
        types={types}
        resources={resources}
        existing={appointments}
        settings={settings}
        onSave={async (input, id) => {
          await saveMutation.mutateAsync({ input, id });
        }}
      />

      <AppointmentDetailDialog
        appointment={selectedFresh}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        types={types}
        resources={resources}
        onEdit={openEdit}
        onCancel={async (row, note) => {
          await cancelMutation.mutateAsync({ row, note });
          setDetailOpen(false);
        }}
        onOutcome={async (row, input) => {
          await outcomeMutation.mutateAsync({ row, input });
        }}
        onCreateLink={async (row, purpose, guestId) => {
          const result = await linkMutation.mutateAsync({ row, purpose, guestId });
          return result;
        }}
        onRevokeLink={async (link) => {
          await revokeMutation.mutateAsync(link);
        }}
      />

      <AppointmentsSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={settings}
        types={types}
        connections={connections}
        onSaveSettings={async (input) => {
          await settingsMutation.mutateAsync(input);
        }}
        onSaveType={async (input, id) => {
          await typeMutation.mutateAsync({ input, id });
        }}
        onConnectGoogle={connectGoogle}
        onDisconnectGoogle={async (connectionId) => {
          await disconnectMutation.mutateAsync(connectionId);
        }}
      />
    </div>
  );
}
