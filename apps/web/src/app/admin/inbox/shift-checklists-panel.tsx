"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Edit3,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Sun,
  Tablet,
  Trash2,
  Users,
  X,
} from "lucide-react";

import {
  SHIFT_CHECKLIST_RUN_STATUS_LABELS,
  SHIFT_CHECKLIST_TRIGGER_LABELS,
  SHIFT_CHECKLIST_TRIGGER_SHORT_LABELS,
  createShiftChecklistTemplate,
  deleteShiftChecklistTemplate,
  duplicateShiftChecklistTemplate,
  getMyActiveShiftChecklists,
  getShiftChecklistRuns,
  getShiftChecklistTargets,
  getShiftChecklistTemplates,
  updateShiftChecklistTemplate,
  type ActiveShiftChecklist,
  type ShiftChecklistRunStatus,
  type ShiftChecklistTargetMode,
  type ShiftChecklistTemplate,
  type ShiftChecklistTemplatePayload,
  type ShiftChecklistTrigger,
} from "@/lib/shift-checklists-api";
import { ApiException } from "@/lib/api-error-messages";
import { formatDateTime, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ShiftChecklistRunnerModal } from "@/components/shift-checklists/ShiftChecklistRunnerModal";

interface ItemDraft {
  key: string;
  id?: string;
  title: string;
  description: string;
  isRequired: boolean;
  requiresNote: boolean;
}

interface TemplateFormState {
  title: string;
  description: string;
  trigger: ShiftChecklistTrigger;
  category: string;
  targetMode: ShiftChecklistTargetMode;
  targetRoles: string[];
  targetStationCodes: string[];
  targetDepartmentIds: string[];
  targetJobTitles: string[];
  selectedWorkerKeys: string[];
  isMandatory: boolean;
  showOnMobile: boolean;
  showOnStationTablet: boolean;
  isActive: boolean;
  items: ItemDraft[];
}

function makeItemKey() {
  return `item-${Math.random().toString(36).slice(2, 9)}`;
}

function emptyForm(trigger: ShiftChecklistTrigger = "SHIFT_START"): TemplateFormState {
  return {
    title: "",
    description: "",
    trigger,
    category: "GENERAL",
    targetMode: "ALL",
    targetRoles: [],
    targetStationCodes: [],
    targetDepartmentIds: [],
    targetJobTitles: [],
    selectedWorkerKeys: [],
    isMandatory: true,
    showOnMobile: true,
    showOnStationTablet: true,
    isActive: true,
    items: [
      {
        key: makeItemKey(),
        title: "",
        description: "",
        isRequired: true,
        requiresNote: false,
      },
    ],
  };
}

function formFromTemplate(tpl: ShiftChecklistTemplate): TemplateFormState {
  const workerKeys = tpl.assignees.map((a) =>
    a.employeeId ? `emp:${a.employeeId}` : `user:${a.userId}`,
  );
  return {
    title: tpl.title,
    description: tpl.description ?? "",
    trigger: tpl.trigger,
    category: tpl.category || "GENERAL",
    targetMode: tpl.targetMode,
    targetRoles: tpl.targetRoles ?? [],
    targetStationCodes: tpl.targetStationCodes ?? [],
    targetDepartmentIds: tpl.targetDepartmentIds ?? [],
    targetJobTitles: tpl.targetJobTitles ?? [],
    selectedWorkerKeys: workerKeys,
    isMandatory: tpl.isMandatory,
    showOnMobile: tpl.showOnMobile,
    showOnStationTablet: tpl.showOnStationTablet,
    isActive: tpl.isActive,
    items:
      tpl.items.length > 0
        ? tpl.items.map((i) => ({
            key: i.id,
            id: i.id,
            title: i.title,
            description: i.description ?? "",
            isRequired: i.isRequired,
            requiresNote: i.requiresNote,
          }))
        : emptyForm(tpl.trigger).items,
  };
}

function todayTehranKey(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

const PRESETS: Array<{
  label: string;
  trigger: ShiftChecklistTrigger;
  title: string;
  category: string;
  items: string[];
}> = [
  {
    label: "شروع شیفت کارگاه",
    trigger: "SHIFT_START",
    title: "چک‌لیست اول صبح و راه‌اندازی دستگاه",
    category: "SAFETY",
    items: [
      "بررسی نظافت میز و اطراف دستگاه",
      "بررسی برق، فشار باد و ایمنی حفاظ‌ها",
      "بررسی تیغه، ابزار و سلامت اولیه دستگاه",
      "پوشیدن تجهیزات ایمنی فردی (عینک/گوشی/دستکش)",
    ],
  },
  {
    label: "پایان شیفت و خاموشی",
    trigger: "SHIFT_END",
    title: "چک‌لیست پایان شیفت و ایمنی خروج",
    category: "CLEANING",
    items: [
      "جارو و جمع‌آوری خاک‌اره و ضایعات",
      "خاموش کردن دستگاه‌ها، مکنده و کمپرسور",
      "جمع‌آوری ابزارها در جای مشخص",
      "بررسی وضعیت کار نیمه‌تمام برای شیفت بعد",
    ],
  },
];

function TriggerBadge({ trigger }: { trigger: ShiftChecklistTrigger }) {
  if (trigger === "SHIFT_START") {
    return (
      <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/20 border-amber-500/30 gap-1 text-[11px]">
        <Sun className="size-3" />
        شروع شیفت
      </Badge>
    );
  }
  if (trigger === "SHIFT_END") {
    return (
      <Badge className="bg-indigo-500/15 text-indigo-700 hover:bg-indigo-500/20 border-indigo-500/30 gap-1 text-[11px]">
        <Moon className="size-3" />
        پایان شیفت
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="gap-1 text-[11px]">
      <ClipboardCheck className="size-3" />
      {SHIFT_CHECKLIST_TRIGGER_SHORT_LABELS[trigger]}
    </Badge>
  );
}

export function ShiftChecklistsPanel({
  canManage = false,
}: {
  canManage?: boolean;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [subTab, setSubTab] = React.useState<string>(
    canManage ? "templates" : "mine",
  );
  const [search, setSearch] = React.useState("");
  const [triggerFilter, setTriggerFilter] = React.useState<string>("ALL");

  // گزارش روزانه
  const [reportDate, setReportDate] = React.useState<string>(todayTehranKey);
  const [reportTrigger, setReportTrigger] = React.useState<string>("ALL");
  const [reportStatus, setReportStatus] = React.useState<string>("ALL");
  const [reportStation, setReportStation] = React.useState<string>("ALL");
  const [expandedRunId, setExpandedRunId] = React.useState<string | null>(null);

  // دیالوگ ایجاد/ویرایش قالب
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<TemplateFormState>(() => emptyForm());
  const [workerSearch, setWorkerSearch] = React.useState("");
  const [customJobTitle, setCustomJobTitle] = React.useState("");

  // اجرای چک‌لیست من
  const [runnerOpen, setRunnerOpen] = React.useState(false);
  const [runnerTrigger, setRunnerTrigger] = React.useState<
    ShiftChecklistTrigger | "ALL"
  >("ALL");

  const targetsQuery = useQuery({
    queryKey: ["shift-checklists-targets"],
    queryFn: getShiftChecklistTargets,
    enabled: canManage,
    staleTime: 60_000,
  });

  const templatesQuery = useQuery({
    queryKey: ["shift-checklists-templates", triggerFilter, search],
    queryFn: () =>
      getShiftChecklistTemplates({
        trigger:
          triggerFilter !== "ALL"
            ? (triggerFilter as ShiftChecklistTrigger)
            : undefined,
        search: search.trim() || undefined,
      }),
    enabled: canManage,
  });

  const runsQuery = useQuery({
    queryKey: [
      "shift-checklists-runs",
      reportDate,
      reportTrigger,
      reportStatus,
      reportStation,
    ],
    queryFn: () =>
      getShiftChecklistRuns({
        workDate: reportDate,
        trigger:
          reportTrigger !== "ALL"
            ? (reportTrigger as ShiftChecklistTrigger)
            : undefined,
        status:
          reportStatus !== "ALL"
            ? (reportStatus as ShiftChecklistRunStatus)
            : undefined,
        stationCode: reportStation !== "ALL" ? reportStation : undefined,
      }),
    enabled: canManage && subTab === "runs",
  });

  const myActiveQuery = useQuery({
    queryKey: ["shift-checklists-my-active", "WEB", "", "self"],
    queryFn: () => getMyActiveShiftChecklists({ deviceType: "WEB" }),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["shift-checklists-templates"] });
    queryClient.invalidateQueries({ queryKey: ["shift-checklists-runs"] });
    queryClient.invalidateQueries({ queryKey: ["shift-checklists-my-active"] });
    queryClient.invalidateQueries({ queryKey: ["shift-checklists-count"] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const cleanTitle = form.title.trim();
      if (!cleanTitle) {
        throw new Error("عنوان چک‌لیست را وارد کنید.");
      }
      const cleanItems = form.items
        .map((i, idx) => ({
          ...(i.id ? { id: i.id } : {}),
          title: i.title.trim(),
          description: i.description.trim() || null,
          isRequired: i.isRequired,
          requiresNote: i.requiresNote,
          sortOrder: idx,
        }))
        .filter((i) => i.title.length > 0);
      if (cleanItems.length === 0) {
        throw new Error("حداقل یک مورد چک‌لیست با عنوان وارد کنید.");
      }

      const workers = targetsQuery.data?.workers ?? [];
      const assignees =
        form.targetMode === "CUSTOM"
          ? form.selectedWorkerKeys
              .map((key) => workers.find((w) => w.key === key))
              .filter(Boolean)
              .map((w) => ({
                userId: w!.userId,
                employeeId: w!.employeeId,
              }))
          : [];

      const payload: ShiftChecklistTemplatePayload = {
        title: cleanTitle,
        description: form.description.trim() || null,
        trigger: form.trigger,
        category: form.category.trim() || "GENERAL",
        targetMode: form.targetMode,
        targetRoles: form.targetMode === "CUSTOM" ? form.targetRoles : [],
        targetStationCodes:
          form.targetMode === "CUSTOM" ? form.targetStationCodes : [],
        targetDepartmentIds:
          form.targetMode === "CUSTOM" ? form.targetDepartmentIds : [],
        targetJobTitles:
          form.targetMode === "CUSTOM" ? form.targetJobTitles : [],
        assignees,
        isMandatory: form.isMandatory,
        showOnMobile: form.showOnMobile,
        showOnStationTablet: form.showOnStationTablet,
        isActive: form.isActive,
        items: cleanItems,
      };

      if (editingId) {
        return updateShiftChecklistTemplate(editingId, payload);
      }
      return createShiftChecklistTemplate(payload);
    },
    onSuccess: () => {
      invalidateAll();
      setDialogOpen(false);
      setEditingId(null);
      toast({
        title: editingId ? "چک‌لیست ویرایش شد" : "چک‌لیست جدید ساخته شد",
        description: "تغییرات بلافاصله روی موبایل و تبلت ایستگاه‌ها اعمال می‌شود.",
      });
    },
    onError: (err: unknown) => {
      toast({
        variant: "destructive",
        title: "خطا در ذخیره چک‌لیست",
        description:
          err instanceof ApiException
            ? err.message
            : err instanceof Error
              ? err.message
              : "عملیات ناموفق بود.",
      });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (tpl: ShiftChecklistTemplate) =>
      updateShiftChecklistTemplate(tpl.id, { isActive: !tpl.isActive }),
    onSuccess: () => {
      invalidateAll();
      toast({ title: "وضعیت چک‌لیست به‌روزرسانی شد" });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => duplicateShiftChecklistTemplate(id),
    onSuccess: () => {
      invalidateAll();
      toast({
        title: "کپی چک‌لیست ساخته شد",
        description: "نسخه جدید به‌صورت غیرفعال ایجاد شد تا ابتدا بررسی کنید.",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteShiftChecklistTemplate(id),
    onSuccess: () => {
      invalidateAll();
      toast({ title: "چک‌لیست حذف شد" });
    },
  });

  const openCreate = (trigger: ShiftChecklistTrigger = "SHIFT_START") => {
    setEditingId(null);
    setForm(emptyForm(trigger));
    setWorkerSearch("");
    setCustomJobTitle("");
    setDialogOpen(true);
  };

  const openEdit = (tpl: ShiftChecklistTemplate) => {
    setEditingId(tpl.id);
    setForm(formFromTemplate(tpl));
    setWorkerSearch("");
    setCustomJobTitle("");
    setDialogOpen(true);
  };

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setForm((prev) => ({
      ...prev,
      title: preset.title,
      trigger: preset.trigger,
      category: preset.category,
      items: preset.items.map((title) => ({
        key: makeItemKey(),
        title,
        description: "",
        isRequired: true,
        requiresNote: false,
      })),
    }));
  };

  const toggleArrayValue = (
    field:
      | "targetRoles"
      | "targetStationCodes"
      | "targetDepartmentIds"
      | "targetJobTitles"
      | "selectedWorkerKeys",
    value: string,
  ) => {
    setForm((prev) => {
      const list = prev[field];
      const next = list.includes(value)
        ? list.filter((v) => v !== value)
        : [...list, value];
      return { ...prev, [field]: next };
    });
  };

  const addItem = () => {
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          key: makeItemKey(),
          title: "",
          description: "",
          isRequired: true,
          requiresNote: false,
        },
      ],
    }));
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    setForm((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.items.length) return prev;
      const copy = [...prev.items];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return { ...prev, items: copy };
    });
  };

  const templates = templatesQuery.data ?? [];
  const targets = targetsQuery.data;
  const filteredWorkers = React.useMemo(() => {
    const q = workerSearch.trim().toLowerCase();
    const list = targets?.workers ?? [];
    if (!q) return list;
    return list.filter(
      (w) =>
        w.fullName.toLowerCase().includes(q) ||
        w.subtitle.toLowerCase().includes(q),
    );
  }, [targets?.workers, workerSearch]);

  const roleLabelMap = React.useMemo(
    () =>
      Object.fromEntries(
        (targets?.roles ?? []).map((r) => [r.value, r.label]),
      ),
    [targets?.roles],
  );
  const stationLabelMap = React.useMemo(
    () =>
      Object.fromEntries(
        (targets?.stations ?? []).map((s) => [s.code, s.label]),
      ),
    [targets?.stations],
  );
  const depLabelMap = React.useMemo(
    () =>
      Object.fromEntries(
        (targets?.departments ?? []).map((d) => [d.id, d.name]),
      ),
    [targets?.departments],
  );

  const myData = myActiveQuery.data;

  const renderMyChecklistsSection = () => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card p-3.5">
        <div>
          <p className="text-sm font-bold">چک‌لیست‌های شیفت امروز شما</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {myData
              ? `تاریخ: ${toFa(myData.workDate)} • ${toFa(myData.summary.completed)} از ${toFa(myData.summary.total)} تکمیل شده`
              : "در حال بارگذاری..."}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => myActiveQuery.refetch()}
          className="gap-1.5"
        >
          <RefreshCw className="size-3.5" />
          به‌روزرسانی
        </Button>
      </div>

      {myData && myData.checklists.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {myData.checklists.map((cl: ActiveShiftChecklist) => {
            const isDone = cl.status === "COMPLETED";
            return (
              <Card key={cl.templateId} className="p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <TriggerBadge trigger={cl.trigger} />
                      {cl.isMandatory && (
                        <Badge variant="outline" className="text-[10px] border-rose-500/40 text-rose-600">
                          الزامی
                        </Badge>
                      )}
                      {isDone && (
                        <Badge className="bg-emerald-600 text-white text-[10px] gap-1">
                          <CheckCircle2 className="size-3" />
                          تکمیل‌شده
                        </Badge>
                      )}
                    </div>
                    <h3 className="text-sm font-bold">{cl.title}</h3>
                    {cl.description && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {cl.description}
                      </p>
                    )}
                  </div>
                  <span className="text-xs font-bold tabular-nums shrink-0 text-muted-foreground">
                    {toFa(cl.checkedCount)}/{toFa(cl.totalCount)}
                  </span>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant={isDone ? "outline" : "default"}
                  onClick={() => {
                    setRunnerTrigger(cl.trigger);
                    setRunnerOpen(true);
                  }}
                >
                  {isDone ? "مشاهده و ویرایش" : "شروع و تکمیل چک‌لیست"}
                </Button>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="p-8 text-center text-xs text-muted-foreground">
          چک‌لیست فعالی برای امروز شما تعریف نشده است.
        </Card>
      )}
    </div>
  );

  return (
    <div className="space-y-4" dir="rtl">
      {canManage ? (
        <Tabs value={subTab} onValueChange={setSubTab} className="w-full">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList className="bg-card border border-border rounded-xl p-1 h-auto">
              <TabsTrigger value="templates" className="text-xs font-bold px-3 py-1.5">
                قالب‌های چک‌لیست
              </TabsTrigger>
              <TabsTrigger value="runs" className="text-xs font-bold px-3 py-1.5">
                گزارش اجرای روزانه
              </TabsTrigger>
              <TabsTrigger value="mine" className="text-xs font-bold px-3 py-1.5">
                چک‌لیست‌های امروز من
              </TabsTrigger>
            </TabsList>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                onClick={() => openCreate("SHIFT_START")}
              >
                <Sun className="size-3.5 text-amber-600" />
                چک‌لیست شروع شیفت
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                onClick={() => openCreate("SHIFT_END")}
              >
                <Moon className="size-3.5 text-indigo-600" />
                چک‌لیست پایان شیفت
              </Button>
              <Button
                type="button"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => openCreate("CUSTOM")}
              >
                <Plus className="size-4" />
                چک‌لیست جدید
              </Button>
            </div>
          </div>

          <TabsContent value="templates" className="mt-3 space-y-3">
            <Card className="p-3 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="جستجو در عنوان یا دسته چک‌لیست..."
                  className="ps-8 h-9 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {[
                  { value: "ALL", label: "همه زمان‌ها" },
                  { value: "SHIFT_START", label: "شروع شیفت" },
                  { value: "SHIFT_END", label: "پایان شیفت" },
                  { value: "MID_SHIFT", label: "میانه شیفت" },
                  { value: "CUSTOM", label: "سفارشی" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTriggerFilter(opt.value)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors",
                      triggerFilter === opt.value
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background hover:bg-muted",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </Card>

            {templatesQuery.isLoading ? (
              <Card className="p-8 text-center text-xs text-muted-foreground">
                در حال دریافت قالب‌های چک‌لیست...
              </Card>
            ) : templates.length === 0 ? (
              <Card className="p-10 text-center space-y-3">
                <ClipboardCheck className="size-10 mx-auto text-muted-foreground/50" />
                <p className="text-sm font-bold">هنوز هیچ چک‌لیستی تعریف نشده است</p>
                <p className="text-xs text-muted-foreground">
                  می‌توانید چک‌لیست اول صبح، پایان شیفت یا هر چک‌لیست سفارشی را برای همه یا گروه خاصی از کارگران بسازید.
                </p>
                <Button size="sm" onClick={() => openCreate("SHIFT_START")} className="gap-1.5">
                  <Plus className="size-4" />
                  ساخت اولین چک‌لیست
                </Button>
              </Card>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {templates.map((tpl) => (
                  <Card
                    key={tpl.id}
                    className={cn(
                      "p-4 flex flex-col gap-3",
                      !tpl.isActive && "opacity-65",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <TriggerBadge trigger={tpl.trigger} />
                          {tpl.isMandatory && (
                            <Badge variant="outline" className="text-[10px] border-rose-500/40 text-rose-600">
                              الزامی
                            </Badge>
                          )}
                          {!tpl.isActive && (
                            <Badge variant="secondary" className="text-[10px]">
                              غیرفعال
                            </Badge>
                          )}
                        </div>
                        <h3 className="text-sm font-bold truncate">{tpl.title}</h3>
                        {tpl.description && (
                          <p className="text-xs text-muted-foreground line-clamp-2">
                            {tpl.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Switch
                          checked={tpl.isActive}
                          onCheckedChange={() => toggleActiveMutation.mutate(tpl)}
                          aria-label={`فعال‌سازی ${tpl.title}`}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {tpl.targetMode === "ALL" ? (
                        <Badge variant="secondary" className="gap-1">
                          <Users className="size-3" />
                          همه کارگران
                        </Badge>
                      ) : (
                        <>
                          {tpl.targetRoles.map((r) => (
                            <Badge key={`r-${r}`} variant="outline">
                              نقش: {roleLabelMap[r] ?? r}
                            </Badge>
                          ))}
                          {tpl.targetStationCodes.map((s) => (
                            <Badge key={`s-${s}`} variant="outline">
                              ایستگاه: {stationLabelMap[s] ?? s}
                            </Badge>
                          ))}
                          {tpl.targetDepartmentIds.map((d) => (
                            <Badge key={`d-${d}`} variant="outline">
                              واحد: {depLabelMap[d] ?? d}
                            </Badge>
                          ))}
                          {tpl.targetJobTitles.map((j) => (
                            <Badge key={`j-${j}`} variant="outline">
                              سمت: {j}
                            </Badge>
                          ))}
                          {tpl.assignees.length > 0 && (
                            <Badge variant="outline">
                              {toFa(tpl.assignees.length)} نفر انتخابی
                            </Badge>
                          )}
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="tabular-nums font-medium">
                          {toFa(tpl.items.length)} مورد
                        </span>
                        <span className="inline-flex items-center gap-1">
                          {tpl.showOnMobile && (
                            <Smartphone className="size-3.5 text-sky-600" />
                          )}
                          {tpl.showOnStationTablet && (
                            <Tablet className="size-3.5 text-emerald-600" />
                          )}
                        </span>
                        <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                          امروز: {toFa(tpl.completedToday ?? 0)} تکمیل
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          onClick={() => openEdit(tpl)}
                          title="ویرایش"
                        >
                          <Edit3 className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          onClick={() => duplicateMutation.mutate(tpl.id)}
                          title="کپی"
                        >
                          <Copy className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 text-rose-600 hover:text-rose-700"
                          onClick={() => deleteMutation.mutate(tpl.id)}
                          title="حذف"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="runs" className="mt-3 space-y-3">
            <Card className="p-3 flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground">
                  تاریخ
                </label>
                <Input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  className="h-9 text-xs w-[155px]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground">
                  زمان
                </label>
                <select
                  value={reportTrigger}
                  onChange={(e) => setReportTrigger(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value="ALL">همه</option>
                  <option value="SHIFT_START">شروع شیفت</option>
                  <option value="SHIFT_END">پایان شیفت</option>
                  <option value="MID_SHIFT">میانه شیفت</option>
                  <option value="CUSTOM">سفارشی</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground">
                  وضعیت
                </label>
                <select
                  value={reportStatus}
                  onChange={(e) => setReportStatus(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value="ALL">همه</option>
                  <option value="COMPLETED">تکمیل‌شده</option>
                  <option value="IN_PROGRESS">در حال تکمیل</option>
                  <option value="PENDING">تکمیل‌نشده</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground">
                  ایستگاه
                </label>
                <select
                  value={reportStation}
                  onChange={(e) => setReportStation(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value="ALL">همه ایستگاه‌ها</option>
                  {(targets?.stations ?? []).map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5"
                onClick={() => runsQuery.refetch()}
              >
                <RefreshCw className="size-3.5" />
                بروزرسانی
              </Button>
            </Card>

            {runsQuery.data && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                <Card className="p-3">
                  <p className="text-[11px] text-muted-foreground">کل ثبت‌های روز</p>
                  <p className="text-lg font-bold tabular-nums mt-0.5">
                    {toFa(runsQuery.data.summary.total)}
                  </p>
                </Card>
                <Card className="p-3">
                  <p className="text-[11px] text-muted-foreground">تکمیل‌شده</p>
                  <p className="text-lg font-bold tabular-nums text-emerald-600 mt-0.5">
                    {toFa(runsQuery.data.summary.completed)}
                  </p>
                </Card>
                <Card className="p-3">
                  <p className="text-[11px] text-muted-foreground">شروع شیفت تکمیل</p>
                  <p className="text-lg font-bold tabular-nums text-amber-600 mt-0.5">
                    {toFa(runsQuery.data.summary.shiftStartCompleted)}
                  </p>
                </Card>
                <Card className="p-3">
                  <p className="text-[11px] text-muted-foreground">پایان شیفت تکمیل</p>
                  <p className="text-lg font-bold tabular-nums text-indigo-600 mt-0.5">
                    {toFa(runsQuery.data.summary.shiftEndCompleted)}
                  </p>
                </Card>
              </div>
            )}

            <Card className="divide-y divide-border/70">
              {runsQuery.isLoading ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  در حال دریافت گزارش...
                </div>
              ) : (runsQuery.data?.runs ?? []).length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  رکوردی برای فیلتر انتخاب‌شده در این تاریخ ثبت نشده است.
                </div>
              ) : (
                (runsQuery.data?.runs ?? []).map((run) => {
                  const isExpanded = expandedRunId === run.id;
                  return (
                    <div key={run.id} className="p-3.5 space-y-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRunId(isExpanded ? null : run.id)
                        }
                        className="w-full flex flex-wrap items-center justify-between gap-2 text-start"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold">
                              {run.actorName}
                            </span>
                            <TriggerBadge trigger={run.trigger} />
                            <Badge
                              className={cn(
                                "text-[10px]",
                                run.status === "COMPLETED"
                                  ? "bg-emerald-600 text-white"
                                  : run.status === "IN_PROGRESS"
                                    ? "bg-amber-500 text-white"
                                    : "bg-muted text-muted-foreground",
                              )}
                            >
                              {SHIFT_CHECKLIST_RUN_STATUS_LABELS[run.status]}
                            </Badge>
                            {run.stationLabel && (
                              <Badge variant="outline" className="text-[10px]">
                                ایستگاه: {run.stationLabel}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {run.templateTitle} •{" "}
                            {toFa(run.checkedCount)} از {toFa(run.totalCount)} مورد •{" "}
                            {run.completedAt
                              ? formatDateTime(run.completedAt)
                              : formatDateTime(run.updatedAt)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 text-xs text-muted-foreground">
                          <span>
                            {run.deviceType === "STATION_TABLET"
                              ? "تبلت ایستگاه"
                              : run.deviceType === "WEB"
                                ? "وب"
                                : "موبایل"}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="size-4" />
                          ) : (
                            <ChevronDown className="size-4" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="pt-2 ps-2 space-y-1.5 border-t border-border/50">
                          {run.note && (
                            <p className="text-xs rounded-lg bg-muted/50 p-2">
                              <strong>یادداشت کلی:</strong> {run.note}
                            </p>
                          )}
                          {run.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-xs py-1"
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    "inline-flex size-4 items-center justify-center rounded border text-[10px]",
                                    item.checked
                                      ? "bg-emerald-600 border-emerald-600 text-white"
                                      : "border-muted-foreground/40",
                                  )}
                                >
                                  {item.checked ? "✓" : ""}
                                </span>
                                <span
                                  className={cn(
                                    item.checked ? "text-foreground" : "text-muted-foreground",
                                  )}
                                >
                                  {item.titleSnapshot}
                                </span>
                              </div>
                              {item.note && (
                                <span className="text-[11px] text-amber-700 dark:text-amber-400">
                                  یادداشت: {item.note}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </Card>
          </TabsContent>

          <TabsContent value="mine" className="mt-3">
            {renderMyChecklistsSection()}
          </TabsContent>
        </Tabs>
      ) : (
        renderMyChecklistsSection()
      )}

      {/* دیالوگ ایجاد / ویرایش قالب چک‌لیست */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          dir="rtl"
          className="max-w-3xl max-h-[92vh] flex flex-col p-0 overflow-hidden"
        >
          <DialogHeader className="px-5 pt-5 pb-3 border-b border-border/70 text-start">
            <DialogTitle className="text-base font-bold">
              {editingId ? "ویرایش قالب چک‌لیست" : "ایجاد قالب چک‌لیست جدید"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              مشخص کنید این چک‌لیست چه زمانی و برای کدام کارگران روی گوشی اندروید و تبلت ایستگاه نمایش داده شود.
            </DialogDescription>
            {!editingId && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2">
                <span className="text-[11px] text-muted-foreground">
                  الگوی آماده:
                </span>
                {PRESETS.map((preset) => (
                  <Button
                    key={preset.label}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => applyPreset(preset)}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            )}
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {/* مشخصات پایه */}
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1 md:col-span-2">
                <label className="text-xs font-semibold">عنوان چک‌لیست *</label>
                <Input
                  value={form.title}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="مثلاً: چک‌لیست اول صبح دستگاه CNC"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold">زمان نمایش</label>
                <select
                  value={form.trigger}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      trigger: e.target.value as ShiftChecklistTrigger,
                    }))
                  }
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  {Object.entries(SHIFT_CHECKLIST_TRIGGER_LABELS).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ),
                  )}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold">دسته‌بندی</label>
                <Input
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                  placeholder="GENERAL / SAFETY / CLEANING / MACHINE"
                />
              </div>

              <div className="space-y-1 md:col-span-2">
                <label className="text-xs font-semibold">توضیحات (اختیاری)</label>
                <Textarea
                  value={form.description}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  rows={2}
                  placeholder="راهنمای کوتاه برای کارگر..."
                />
              </div>
            </div>

            {/* تنظیمات نمایش و الزام */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 rounded-xl border border-border/70 bg-muted/20 p-3">
              <label className="flex items-center justify-between gap-2 text-xs font-medium cursor-pointer">
                <span>الزامی</span>
                <Switch
                  checked={form.isMandatory}
                  onCheckedChange={(v) =>
                    setForm((prev) => ({ ...prev, isMandatory: v }))
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs font-medium cursor-pointer">
                <span>نمایش موبایل</span>
                <Switch
                  checked={form.showOnMobile}
                  onCheckedChange={(v) =>
                    setForm((prev) => ({ ...prev, showOnMobile: v }))
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs font-medium cursor-pointer">
                <span>تبلت ایستگاه</span>
                <Switch
                  checked={form.showOnStationTablet}
                  onCheckedChange={(v) =>
                    setForm((prev) => ({ ...prev, showOnStationTablet: v }))
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs font-medium cursor-pointer">
                <span>فعال</span>
                <Switch
                  checked={form.isActive}
                  onCheckedChange={(v) =>
                    setForm((prev) => ({ ...prev, isActive: v }))
                  }
                />
              </label>
            </div>

            {/* هدف‌گذاری کارگران */}
            <div className="space-y-3 rounded-xl border border-border p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold">مخاطبان چک‌لیست</p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, targetMode: "ALL" }))
                    }
                    className={cn(
                      "rounded-lg border px-3 py-1.5 text-xs font-semibold",
                      form.targetMode === "ALL"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background",
                    )}
                  >
                    همه کارگران
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, targetMode: "CUSTOM" }))
                    }
                    className={cn(
                      "rounded-lg border px-3 py-1.5 text-xs font-semibold",
                      form.targetMode === "CUSTOM"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background",
                    )}
                  >
                    انتخابی / گروهی
                  </button>
                </div>
              </div>

              {form.targetMode === "CUSTOM" && (
                <div className="space-y-3 pt-1">
                  {/* نقش‌ها */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      نقش کاربری
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(targets?.roles ?? []).map((r) => {
                        const selected = form.targetRoles.includes(r.value);
                        return (
                          <button
                            key={r.value}
                            type="button"
                            onClick={() => toggleArrayValue("targetRoles", r.value)}
                            className={cn(
                              "rounded-lg border px-2.5 py-1 text-xs font-medium",
                              selected
                                ? "border-primary bg-primary/15 text-primary"
                                : "border-border hover:bg-muted",
                            )}
                          >
                            {r.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* ایستگاه‌ها */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      ایستگاه‌های کارگاه
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(targets?.stations ?? []).map((s) => {
                        const selected = form.targetStationCodes.includes(s.code);
                        return (
                          <button
                            key={s.code}
                            type="button"
                            onClick={() =>
                              toggleArrayValue("targetStationCodes", s.code)
                            }
                            className={cn(
                              "rounded-lg border px-2.5 py-1 text-xs font-medium",
                              selected
                                ? "border-emerald-600 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "border-border hover:bg-muted",
                            )}
                          >
                            {s.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* واحدهای سازمانی */}
                  {(targets?.departments ?? []).length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold text-muted-foreground">
                        واحد سازمانی (دپارتمان)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(targets?.departments ?? []).map((d) => {
                          const selected = form.targetDepartmentIds.includes(d.id);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() =>
                                toggleArrayValue("targetDepartmentIds", d.id)
                              }
                              className={cn(
                                "rounded-lg border px-2.5 py-1 text-xs font-medium",
                                selected
                                  ? "border-sky-600 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                  : "border-border hover:bg-muted",
                              )}
                            >
                              {d.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* عنوان شغلی */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      عنوان شغلی (سمت)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {Array.from(
                        new Set([
                          ...(targets?.jobTitles ?? []),
                          ...form.targetJobTitles,
                        ]),
                      ).map((title) => {
                        const selected = form.targetJobTitles.includes(title);
                        return (
                          <button
                            key={title}
                            type="button"
                            onClick={() =>
                              toggleArrayValue("targetJobTitles", title)
                            }
                            className={cn(
                              "rounded-lg border px-2.5 py-1 text-xs font-medium",
                              selected
                                ? "border-amber-600 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                : "border-border hover:bg-muted",
                            )}
                          >
                            {title}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-1.5 max-w-sm">
                      <Input
                        value={customJobTitle}
                        onChange={(e) => setCustomJobTitle(e.target.value)}
                        placeholder="افزودن عنوان شغلی دلخواه..."
                        className="h-8 text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8"
                        onClick={() => {
                          const v = customJobTitle.trim();
                          if (!v) return;
                          if (!form.targetJobTitles.includes(v)) {
                            toggleArrayValue("targetJobTitles", v);
                          }
                          setCustomJobTitle("");
                        }}
                      >
                        افزودن
                      </Button>
                    </div>
                  </div>

                  {/* کارگران مشخص */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      کارگران مشخص ({toFa(form.selectedWorkerKeys.length)} انتخاب‌شده)
                    </p>
                    <Input
                      value={workerSearch}
                      onChange={(e) => setWorkerSearch(e.target.value)}
                      placeholder="جستجوی نام کارگر یا کد پرسنلی..."
                      className="h-8 text-xs"
                    />
                    <div className="max-h-36 overflow-y-auto rounded-lg border border-border p-1.5 grid gap-1 sm:grid-cols-2">
                      {filteredWorkers.map((w) => {
                        const selected = form.selectedWorkerKeys.includes(w.key);
                        return (
                          <button
                            key={w.key}
                            type="button"
                            onClick={() =>
                              toggleArrayValue("selectedWorkerKeys", w.key)
                            }
                            className={cn(
                              "flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-start text-xs",
                              selected
                                ? "border-primary bg-primary/10 text-primary font-semibold"
                                : "border-transparent hover:bg-muted",
                            )}
                          >
                            <div className="min-w-0">
                              <p className="truncate">{w.fullName}</p>
                              {w.subtitle && (
                                <p className="text-[10px] text-muted-foreground truncate">
                                  {w.subtitle}
                                </p>
                              )}
                            </div>
                            {selected && <CheckCircle2 className="size-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* آیتم‌های چک‌لیست */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold">
                  موارد چک‌لیست ({toFa(form.items.length)})
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 text-xs"
                  onClick={addItem}
                >
                  <Plus className="size-3.5" />
                  افزودن مورد
                </Button>
              </div>

              <div className="space-y-2">
                {form.items.map((item, idx) => (
                  <div
                    key={item.key}
                    className="rounded-xl border border-border p-2.5 space-y-2 bg-card"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-muted-foreground w-5 text-center tabular-nums">
                        {toFa(idx + 1)}
                      </span>
                      <Input
                        value={item.title}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            items: prev.items.map((it) =>
                              it.key === item.key
                                ? { ...it, title: e.target.value }
                                : it,
                            ),
                          }))
                        }
                        placeholder="عنوان مورد (مثلاً: بررسی فشار باد کمپرسور)"
                        className="h-9 text-xs flex-1"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        disabled={idx === form.items.length - 1}
                        onClick={() => moveItem(idx, 1)}
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-rose-600"
                        disabled={form.items.length === 1}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            items: prev.items.filter((it) => it.key !== item.key),
                          }))
                        }
                      >
                        <X className="size-3.5" />
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 ps-7 text-[11px]">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <Switch
                          checked={item.isRequired}
                          onCheckedChange={(v) =>
                            setForm((prev) => ({
                              ...prev,
                              items: prev.items.map((it) =>
                                it.key === item.key
                                  ? { ...it, isRequired: v }
                                  : it,
                              ),
                            }))
                          }
                        />
                        <span>الزامی</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <Switch
                          checked={item.requiresNote}
                          onCheckedChange={(v) =>
                            setForm((prev) => ({
                              ...prev,
                              items: prev.items.map((it) =>
                                it.key === item.key
                                  ? { ...it, requiresNote: v }
                                  : it,
                              ),
                            }))
                          }
                        />
                        <span>نیاز به یادداشت</span>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter className="px-5 py-3.5 border-t border-border/70 bg-muted/20 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogOpen(false)}
            >
              انصراف
            </Button>
            <Button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
              className="gap-1.5"
            >
              {saveMutation.isPending && (
                <Loader2 className="size-4 animate-spin" />
              )}
              {editingId ? "ذخیره تغییرات" : "ثبت و انتشار چک‌لیست"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {myData && (
        <ShiftChecklistRunnerModal
          open={runnerOpen}
          onOpenChange={setRunnerOpen}
          workDate={myData.workDate}
          actorName={myData.actor.actorName}
          deviceType="WEB"
          triggerFilter={runnerTrigger}
          checklists={myData.checklists}
        />
      )}
    </div>
  );
}
