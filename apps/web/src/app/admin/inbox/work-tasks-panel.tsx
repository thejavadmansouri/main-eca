"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  Boxes,
  Check,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Filter,
  Flame,
  HardHat,
  Layers,
  MapPin,
  MoreHorizontal,
  Package,
  PackageCheck,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
  LayoutGrid,
  List,
} from "lucide-react";

import { exportStructuredExcel, printElementAsPdf } from "@/lib/document-export";
import {
  apiFetch,
  getWorkTasks,
  getWorkTask,
  createWorkTask,
  updateWorkTask,
  deleteWorkTask,
  cancelWorkTask,
  reassignWorkTask,
  updateWorkTaskPriority,
  syncWorkTaskMutations,
  getWorkers,
  getWarehouses,
  getLocations,
} from "@/lib/api";
import type { WorkTask, WorkTaskItem, Worker, Warehouse, Location } from "@/lib/types";
import { formatDateTime, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ProductSearchSelect } from "@/components/product-search-select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface CreateTaskLineDraft {
  productId: string;
  productName: string;
  productSku?: string;
  locationId?: string;
  quantity: number;
}

export function WorkTasksPanel({ embedded = false }: { embedded?: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const printTaskRef = React.useRef<HTMLDivElement>(null);

  // فیلترها
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [kindFilter, setKindFilter] = React.useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = React.useState<string>("ALL");
  const [warehouseFilter, setWarehouseFilter] = React.useState<string>("ALL");
  const [workerFilter, setWorkerFilter] = React.useState<string>("ALL");
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [viewMode, setViewMode] = React.useState<"cards" | "table">("cards");

  // دیالوگ‌ها
  const [isCreateOpen, setIsCreateOpen] = React.useState(false);
  const [editTask, setEditTask] = React.useState<WorkTask | null>(null);
  const [editNote, setEditNote] = React.useState<string>("");
  const [editPriority, setEditPriority] = React.useState<"NORMAL" | "URGENT">("NORMAL");
  const [editWarehouseId, setEditWarehouseId] = React.useState<string>("");
  const [editAssigneeId, setEditAssigneeId] = React.useState<string>("");
  const [editLines, setEditLines] = React.useState<CreateTaskLineDraft[]>([]);
  const [detailTaskId, setDetailTaskId] = React.useState<string | null>(null);
  const [reassignTaskId, setReassignTaskId] = React.useState<string | null>(null);
  const [selectedWorkerId, setSelectedWorkerId] = React.useState<string>("");
  const [cancelTaskId, setCancelTaskId] = React.useState<string | null>(null);
  const [cancelReason, setCancelReason] = React.useState<string>("");
  const [printTask, setPrintTask] = React.useState<WorkTask | null>(null);
  const [itemDestBarcodes, setItemDestBarcodes] = React.useState<Record<string, string>>({});
  const [completePutawayTask, setCompletePutawayTask] = React.useState<WorkTask | null>(null);
  const [completePutawayDest, setCompletePutawayDest] = React.useState<string>("");

  // فرم ایجاد تسک جدید
  const [newKind, setNewKind] = React.useState<"PICK" | "PUTAWAY">("PICK");
  const [newPriority, setNewPriority] = React.useState<"NORMAL" | "URGENT">("NORMAL");
  const [newWarehouseId, setNewWarehouseId] = React.useState<string>("");
  const [newAssigneeId, setNewAssigneeId] = React.useState<string>("");
  const [newNote, setNewNote] = React.useState<string>("");
  const [newLines, setNewLines] = React.useState<CreateTaskLineDraft[]>([]);

  // کوئری‌ها
  const { data: tasks = [], isLoading, refetch } = useQuery({
    queryKey: ["work-tasks", statusFilter, warehouseFilter],
    queryFn: () =>
      getWorkTasks({
        status: statusFilter !== "ALL" ? (statusFilter as any) : undefined,
        warehouseId: warehouseFilter !== "ALL" ? warehouseFilter : undefined,
      }),
    refetchInterval: 4000,
  });

  const { data: workers = [] } = useQuery({
    queryKey: ["work-tasks-workers"],
    queryFn: () => getWorkers(),
  });

  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses", "active"],
    queryFn: () => getWarehouses(),
  });

  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => getLocations(),
  });

  const { data: taskDetail, isLoading: isLoadingDetail } = useQuery({
    queryKey: ["work-task-detail", detailTaskId],
    queryFn: () => (detailTaskId ? getWorkTask(detailTaskId) : null),
    enabled: !!detailTaskId,
  });

  React.useEffect(() => {
    if (warehouses.length > 0 && !newWarehouseId) {
      setNewWarehouseId(warehouses[0].id);
    }
  }, [warehouses, newWarehouseId]);

  // میوتیشن‌ها
  const createMutation = useMutation({
    mutationFn: createWorkTask,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-tasks"] });
      setIsCreateOpen(false);
      setNewLines([]);
      setNewNote("");
      toast({ title: "وظیفه کارگاهی ثبت شد", description: "وظیفه در تابلوی کارگران فعال گردید." });
    },
    onError: (err: any) => {
      toast({ title: "خطا در ثبت وظیفه", description: err.message, variant: "destructive" });
    },
  });

  const completeMutation = useMutation({
    mutationFn: (body: {
      id: string;
      toLocationId?: string;
      toLocationBarcode?: string;
      destinations?: Record<string, string>;
    }) => {
      const payload =
        body.toLocationId || body.toLocationBarcode || body.destinations
          ? {
              ...(body.toLocationId ? { toLocationId: body.toLocationId } : {}),
              ...(body.toLocationBarcode
                ? { toLocationBarcode: body.toLocationBarcode }
                : {}),
              ...(body.destinations ? { destinations: body.destinations } : {}),
            }
          : undefined;
      return apiFetch<WorkTask>(
        `/work-tasks/${encodeURIComponent(body.id)}/complete`,
        { method: "POST", body: payload },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-tasks"] });
      queryClient.invalidateQueries({ queryKey: ["work-task-detail"] });
      setCompletePutawayTask(null);
      setCompletePutawayDest("");
      setDetailTaskId(null);
      toast({ title: "وظیفه تکمیل شد", description: "تمام اقلام وظیفه با موفقیت تیک خوردند." });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در تکمیل وظیفه",
        description: err?.message || "امکان تکمیل وظیفه وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const reassignMutation = useMutation({
    mutationFn: (body: { id: string; workerIds: string[] }) =>
      reassignWorkTask(body.id, body.workerIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-tasks"] });
      setReassignTaskId(null);
      toast({ title: "تخصیص بروز شد", description: "کارگر جدید برای وظیفه تعیین شد." });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در تغییر تخصیص",
        description: err?.message || "امکان تغییر کارگر وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const priorityMutation = useMutation({
    mutationFn: (body: { id: string; priority: "NORMAL" | "URGENT" }) =>
      updateWorkTaskPriority(body.id, body.priority),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-tasks"] });
      toast({ title: "اولویت وظیفه تغییر کرد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در تغییر اولویت",
        description: err?.message || "امکان تغییر اولویت وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (body: { id: string; reason: string }) =>
      cancelWorkTask(body.id, body.reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-tasks"] });
      setCancelTaskId(null);
      setCancelReason("");
      toast({ title: "وظیفه لغو شد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در لغو وظیفه",
        description: err?.message || "امکان لغو وظیفه وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (body: {
      id: string;
      dto: Parameters<typeof updateWorkTask>[1];
    }) => updateWorkTask(body.id, body.dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-tasks"] });
      queryClient.invalidateQueries({ queryKey: ["work-tasks-count"] });
      queryClient.invalidateQueries({ queryKey: ["work-task-detail"] });
      setEditTask(null);
      toast({ title: "وظیفه با موفقیت ویرایش شد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ویرایش وظیفه",
        description: err?.message || "امکان ویرایش وظیفه وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteWorkTask(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-tasks"] });
      queryClient.invalidateQueries({ queryKey: ["work-tasks-count"] });
      toast({ title: "وظیفه حذف شد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در حذف وظیفه",
        description: err?.message || "امکان حذف وظیفه وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const openEditModal = async (task: WorkTask) => {
    setEditTask(task);
    setEditNote(task.note || "");
    setEditPriority((task.priority as "NORMAL" | "URGENT") || "NORMAL");
    setEditWarehouseId(task.warehouseId);
    setEditAssigneeId(task.assignedToId || task.assignees?.[0]?.id || "");
    try {
      const detail = await getWorkTask(task.id);
      setEditLines(
        (detail.items ?? []).map((it) => ({
          productId: it.productId,
          productName: it.product?.name || "کالا",
          productSku: it.product?.sku ?? undefined,
          locationId: it.locationId ?? undefined,
          quantity: it.quantity,
        })),
      );
    } catch {
      setEditLines([]);
    }
  };

  const TICK_ERROR_MESSAGES: Record<string, string> = {
    MISSING_DESTINATION: "برای چیدن این قلم، تعیین قفسه یا بارکد مقصد الزامی است.",
    DESTINATION_NOT_FOUND: "قفسه مقصد با این بارکد در انبار این وظیفه پیدا نشد.",
    TRANSFER_FAILED: "انتقال موجودی به قفسه مقصد ناموفق بود (موجودی مبدأ کافی نیست یا قفسه نامعتبر است).",
    TASK_CANCELLED: "این وظیفه لغو شده است.",
    TASK_NOT_VISIBLE: "دسترسی به این وظیفه امکان‌پذیر نیست.",
    ITEM_NOT_FOUND: "قلم مورد نظر در وظیفه یافت نشد.",
  };

  const tickItemMutation = useMutation({
    mutationFn: (body: { taskId: string; itemId: string; toLocationBarcode?: string }) =>
      syncWorkTaskMutations([
        {
          clientMutationId: `mgr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          taskId: body.taskId,
          itemId: body.itemId,
          ...(body.toLocationBarcode?.trim()
            ? { toLocationBarcode: body.toLocationBarcode.trim() }
            : {}),
        },
      ]),
    onSuccess: (res, vars) => {
      const result = res?.results?.[0];
      const status = result?.status;
      if (status === "OK" || status === "ALREADY_DONE") {
        queryClient.invalidateQueries({ queryKey: ["work-tasks"] });
        queryClient.invalidateQueries({ queryKey: ["work-task-detail"] });
        setItemDestBarcodes((prev) => {
          const next = { ...prev };
          delete next[vars.itemId];
          return next;
        });
        toast({
          title: status === "ALREADY_DONE" ? "این قلم قبلاً تیک خورده بود" : "قلم تیک خورد",
        });
        return;
      }
      toast({
        title: "ثبت تیک انجام نشد",
        description:
          (status && TICK_ERROR_MESSAGES[status]) ||
          result?.message ||
          "سرور اجازه ثبت تیک را نداد.",
        variant: "destructive",
      });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت تیک",
        description: err?.message || "ارتباط با سرور برقرار نشد.",
        variant: "destructive",
      });
    },
  });

  const handleRequestComplete = (task: WorkTask) => {
    const hasPending =
      task.items && task.items.length > 0
        ? task.items.some((i) => i.status === "PENDING")
        : task.doneItems < task.totalItems;
    if ((task.kind || "PICK") === "PUTAWAY" && hasPending) {
      if (task.items && task.items.length > 0) {
        const pending = task.items.filter((i) => i.status === "PENDING");
        const destinations: Record<string, string> = {};
        let allFilled = true;
        for (const it of pending) {
          const val = itemDestBarcodes[it.id]?.trim();
          if (!val) {
            allFilled = false;
            break;
          }
          destinations[it.id] = val;
        }
        if (allFilled) {
          completeMutation.mutate({ id: task.id, destinations });
          return;
        }
      }
      setCompletePutawayDest("");
      setCompletePutawayTask(task);
      return;
    }
    completeMutation.mutate({ id: task.id });
  };

  // فیلتر کردن وظایف
  const filteredTasks = tasks.filter((t) => {
    if (kindFilter !== "ALL" && (t.kind || "PICK") !== kindFilter) return false;
    if (priorityFilter !== "ALL" && (t.priority || "NORMAL") !== priorityFilter) return false;
    if (workerFilter === "UNASSIGNED" && (t.assignedToId || t.assignees?.length)) return false;
    if (
      workerFilter !== "ALL" &&
      workerFilter !== "UNASSIGNED" &&
      t.assignedToId !== workerFilter &&
      !t.assignees?.some((a) => a.id === workerFilter)
    ) {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const refNumber = String(t.invoice?.number || t.quotation?.number || t.purchase?.number || "");
      const matchesSearch =
        t.id.toLowerCase().includes(q) ||
        (t.note && t.note.toLowerCase().includes(q)) ||
        (t.assignedTo?.fullName && t.assignedTo.fullName.toLowerCase().includes(q)) ||
        refNumber.includes(q);
      if (!matchesSearch) return false;
    }

    return true;
  });

  const activeCount = tasks.filter((t) => t.status === "PENDING" || t.status === "IN_PROGRESS").length;
  const urgentCount = tasks.filter(
    (t) => (t.status === "PENDING" || t.status === "IN_PROGRESS") && t.priority === "URGENT",
  ).length;
  const completedCount = tasks.filter((t) => t.status === "COMPLETED").length;

  return (
    <div className="flex flex-col gap-4">
      {/* ۱. نوار ابزار و فیلترهای یک‌خطی مدرن */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border/80 bg-card p-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[300px]">
          <div className="relative min-w-[200px] flex-1 max-w-sm">
            <Search className="size-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/60 pointer-events-none" />
            <Input
              placeholder="جستجو در کد، یادداشت، کارگر یا شماره سند..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8.5 ps-8 text-xs bg-background"
            />
          </div>

          {/* فیلتر وضعیت */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8.5 rounded-lg border border-input bg-background px-2.5 text-xs font-bold text-foreground focus:outline-none"
          >
            <option value="ALL">همه وضعیت‌ها ({toFa(tasks.length)})</option>
            <option value="PENDING">در انتظار ({toFa(tasks.filter((t) => t.status === "PENDING").length)})</option>
            <option value="IN_PROGRESS">در جریان ({toFa(tasks.filter((t) => t.status === "IN_PROGRESS").length)})</option>
            <option value="COMPLETED">تکمیل‌شده ({toFa(completedCount)})</option>
            <option value="CANCELLED">لغوشده</option>
          </select>

          {/* فیلتر نوع کار */}
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            className="h-8.5 rounded-lg border border-input bg-background px-2.5 text-xs font-semibold text-foreground focus:outline-none"
          >
            <option value="ALL">همه نوع عملیات</option>
            <option value="PICK">برداشت از قفسه (PICK)</option>
            <option value="PUTAWAY">چیدن در قفسه (PUTAWAY)</option>
          </select>

          {/* فیلتر کارگر */}
          <select
            value={workerFilter}
            onChange={(e) => setWorkerFilter(e.target.value)}
            className="h-8.5 rounded-lg border border-input bg-background px-2.5 text-xs font-semibold text-foreground focus:outline-none"
          >
            <option value="ALL">همه کارگران</option>
            <option value="UNASSIGNED">استخر باز (بدون کارگر)</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.fullName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {urgentCount > 0 && (
            <Badge variant="destructive" className="gap-1 text-[11px] font-mono h-8.5 px-2.5 animate-pulse">
              <Flame className="size-3.5" />
              {toFa(urgentCount)} فوری
            </Badge>
          )}

          <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={cn(
                "p-1.5 rounded-md transition-colors",
                viewMode === "cards" ? "bg-card text-primary shadow-2xs" : "text-muted-foreground hover:text-foreground",
              )}
              title="نمای کارتی"
            >
              <LayoutGrid className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={cn(
                "p-1.5 rounded-md transition-colors",
                viewMode === "table" ? "bg-card text-primary shadow-2xs" : "text-muted-foreground hover:text-foreground",
              )}
              title="نمای جدولی"
            >
              <List className="size-3.5" />
            </button>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            className="h-8.5 text-xs gap-1.5"
          >
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} />
            بروزرسانی
          </Button>
          <Button
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="h-8.5 text-xs gap-1.5 bg-primary text-primary-foreground font-bold shadow-xs"
          >
            <Plus className="size-3.5" />
            تعریف وظیفه جدید
          </Button>
        </div>
      </div>

      {/* ۲. شبکه کارت‌ها یا جدول وظایف کارگاهی */}
      {filteredTasks.length === 0 ? (
        <Card className="flex flex-col items-center justify-center p-12 text-center border-dashed">
          <PackageCheck className="size-12 text-muted-foreground/40 mb-3" />
          <div className="text-sm font-bold text-foreground">هیچ وظیفه‌ای در این فیلتر یافت نشد</div>
          <Button
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="mt-4 gap-1.5 text-xs"
          >
            <Plus className="size-3.5" />
            ثبت اولین وظیفه
          </Button>
        </Card>
      ) : viewMode === "table" ? (
        <Card className="p-0 overflow-hidden border shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/60 text-muted-foreground font-semibold border-b border-border">
                <tr>
                  <th className="py-2.5 px-3">نوع / اولویت</th>
                  <th className="py-2.5 px-3">شرح و سند مرجع</th>
                  <th className="py-2.5 px-3">کارگر</th>
                  <th className="py-2.5 px-3 text-center">پیشرفت</th>
                  <th className="py-2.5 px-3 text-center">وضعیت</th>
                  <th className="py-2.5 px-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-medium">
                {filteredTasks.map((task) => {
                  const isUrgent = task.priority === "URGENT";
                  const isPick = (task.kind || "PICK") === "PICK";
                  const progressPct =
                    task.totalItems > 0 ? Math.round((task.doneItems / task.totalItems) * 100) : 0;
                  return (
                    <tr key={task.id} className="hover:bg-primary/[0.03] transition-colors">
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="text-[10px]">
                            {isPick ? "PICK" : "PUTAWAY"}
                          </Badge>
                          {isUrgent && (
                            <Badge variant="destructive" className="text-[10px]">فوری</Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-foreground">
                          {task.invoice?.number
                            ? `فاکتور #${toFa(task.invoice.number)}`
                            : task.purchase?.number
                              ? `خرید #${toFa(task.purchase.number)}`
                              : task.note || "دستور کار انبار"}
                        </div>
                        {task.note && task.invoice?.number && (
                          <span className="text-[11px] text-muted-foreground">{task.note}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {task.assignedTo?.fullName ||
                          task.assignees?.map((a) => a.fullName).join("، ") ||
                          "استخر عمومی"}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono">
                        {toFa(task.doneItems)}/{toFa(task.totalItems)} ({toFa(progressPct)}٪)
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <Badge variant="outline" className="text-[10px]">
                          {task.status === "COMPLETED"
                            ? "تکمیل"
                            : task.status === "IN_PROGRESS"
                              ? "در جریان"
                              : task.status === "CANCELLED"
                                ? "لغو"
                                : "در انتظار"}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] px-2"
                            onClick={() => setDetailTaskId(task.id)}
                          >
                            اقلام
                          </Button>
                          {task.status !== "COMPLETED" && task.status !== "CANCELLED" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] px-2"
                              onClick={() => openEditModal(task)}
                            >
                              <Pencil className="size-3" />
                            </Button>
                          )}
                          {task.status !== "COMPLETED" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] px-2 text-rose-600 border-rose-500/30 hover:bg-rose-500/10"
                              onClick={() => {
                                if (window.confirm("این وظیفه حذف شود؟")) {
                                  deleteMutation.mutate(task.id);
                                }
                              }}
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredTasks.map((task) => {
            const isUrgent = task.priority === "URGENT";
            const isPick = (task.kind || "PICK") === "PICK";
            const progressPct =
              task.totalItems > 0 ? Math.round((task.doneItems / task.totalItems) * 100) : 0;
            const refDoc = task.invoice?.number
              ? `فاکتور فروش #${toFa(task.invoice.number)}`
              : task.quotation?.number
                ? `پیش‌فاکتور #${toFa(task.quotation.number)}`
                : task.purchase?.number
                  ? `فاکتور خرید #${toFa(task.purchase.number)}`
                  : null;

            return (
              <div
                key={task.id}
                className={cn(
                  "kardo-card-interactive p-4 flex flex-col justify-between gap-3.5 border transition-all duration-200 rounded-2xl select-none",
                  isUrgent && task.status !== "COMPLETED" && task.status !== "CANCELLED"
                    ? "border-rose-500/50 bg-gradient-to-br from-card via-card to-rose-500/5 ring-1 ring-rose-500/30"
                    : "bg-card border-border/80 hover:border-primary/40",
                )}
              >
                {/* سربرگ کارت: نوع، اولویت و زمان */}
                <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2.5">
                  <div className="flex items-center gap-1.5">
                    {/* بج نوع کار */}
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black border shadow-2xs",
                        isPick
                          ? "bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-300"
                          : "bg-blue-500/10 text-blue-700 border-blue-500/30 dark:text-blue-300",
                      )}
                    >
                      {isPick ? <ArrowUpRight className="size-3" /> : <ArrowDownLeft className="size-3" />}
                      {isPick ? "برداشت از قفسه (PICK)" : "چیدن در قفسه (PUTAWAY)"}
                    </span>

                    {/* بج اولویت */}
                    {isUrgent && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white shadow-xs animate-pulse">
                        <Flame className="size-3" />
                        فوری
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground font-mono">
                    <Clock className="size-3" />
                    {task.ageHours !== undefined
                      ? task.ageHours === 0
                        ? "همین حالا"
                        : `${toFa(task.ageHours)} ساعت پیش`
                      : formatDateTime(task.createdAt)}
                  </div>
                </div>

                {/* بدنه: سند مرجع، یادداشت و انبار */}
                <div className="flex flex-col gap-2 text-xs">
                  {refDoc && (
                    <div className="font-bold text-foreground flex items-center gap-1.5 text-xs">
                      <span className="text-primary font-black bg-primary/10 px-2 py-0.5 rounded-md border border-primary/20">{refDoc}</span>
                    </div>
                  )}

                  {task.note && (
                    <p className="text-[11px] text-muted-foreground line-clamp-2 bg-muted/50 p-2 rounded-xl border border-border/50 leading-relaxed">
                      {task.note}
                    </p>
                  )}

                  {/* کارگر تخصیص‌یافته */}
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-2 text-xs">
                      <div className="p-1 rounded-lg bg-muted text-muted-foreground">
                        <HardHat className="size-3.5" />
                      </div>
                      <span className="text-muted-foreground font-medium">کارگر:</span>
                      {task.assignedTo?.fullName ? (
                        <strong className="text-foreground font-bold">{task.assignedTo.fullName}</strong>
                      ) : task.assignees && task.assignees.length > 0 ? (
                        <strong className="text-foreground font-bold">
                          {task.assignees.map((a) => a.fullName).join("، ")}
                        </strong>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 font-bold bg-amber-500/10 px-1.5 py-0.5 rounded text-[10px]">
                          استخر عمومی (بدون تخصیص)
                        </span>
                      )}
                    </div>

                    {/* وضعیت تسک */}
                    <Badge
                      variant={
                        task.status === "COMPLETED"
                          ? "default"
                          : task.status === "IN_PROGRESS"
                            ? "secondary"
                            : task.status === "CANCELLED"
                              ? "destructive"
                              : "outline"
                      }
                      className="text-[10px] h-5 rounded-full px-2 font-bold"
                    >
                      {task.status === "COMPLETED"
                        ? "تکمیل شد"
                        : task.status === "IN_PROGRESS"
                          ? "در حال انجام"
                          : task.status === "CANCELLED"
                            ? "لغو شده"
                            : "در انتظار"}
                    </Badge>
                  </div>
                </div>

                {/* نوار پیشرفت */}
                <div className="flex flex-col gap-1.5 bg-muted/40 p-2.5 rounded-xl border border-border/50">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-muted-foreground text-[11px] font-sans">پیشرفت اقلام:</span>
                    <strong className="font-bold text-foreground">
                      {toFa(task.doneItems)} از {toFa(task.totalItems)} قلم ({toFa(progressPct)}٪)
                    </strong>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                    <div
                      className={cn(
                        "h-2 rounded-full transition-all duration-300",
                        progressPct === 100
                          ? "bg-gradient-to-r from-emerald-500 to-emerald-600"
                          : isUrgent
                            ? "bg-gradient-to-r from-rose-500 to-rose-600"
                            : "bg-gradient-to-r from-primary to-emerald-500",
                      )}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {/* پاورقی: دکمه‌های عملیاتی واضح و منوی سه‌نقطه */}
                <div className="flex items-center justify-between pt-2 border-t border-border/60 gap-1.5">
                  <div className="flex items-center gap-1.5">
                    {task.status !== "COMPLETED" && task.status !== "CANCELLED" && (
                      <Button
                        size="sm"
                        onClick={() => handleRequestComplete(task)}
                        disabled={completeMutation.isPending}
                        className="h-8 text-xs px-3 bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 font-bold shadow-2xs"
                        title="تکمیل تمام اقلام این وظیفه"
                      >
                        <CheckCircle2 className="size-3.5" />
                        تکمیل
                      </Button>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDetailTaskId(task.id)}
                      className="h-8 text-xs px-2.5 gap-1.5 rounded-lg border-border hover:border-primary/50 shadow-2xs font-semibold"
                    >
                      <Layers className="size-3.5" />
                      اقلام و چک‌لیست
                    </Button>
                  </div>

                  <div className="flex items-center gap-1">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 rounded-lg text-muted-foreground hover:text-foreground"
                          title="عملیات بیشتر"
                        >
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52 text-xs">
                        <DropdownMenuItem
                          onClick={() => setPrintTask(task)}
                          className="gap-2 text-xs cursor-pointer"
                        >
                          <Printer className="size-3.5 text-muted-foreground" />
                          چاپ دستور کار انبار
                        </DropdownMenuItem>
                        {task.status !== "COMPLETED" && task.status !== "CANCELLED" && (
                          <DropdownMenuItem
                            onClick={() => openEditModal(task)}
                            className="gap-2 text-xs cursor-pointer"
                          >
                            <Pencil className="size-3.5 text-primary" />
                            ویرایش وظیفه و اقلام
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => {
                            setReassignTaskId(task.id);
                            setSelectedWorkerId(task.assignedToId || "");
                          }}
                          className="gap-2 text-xs cursor-pointer"
                        >
                          <UserPlus className="size-3.5 text-muted-foreground" />
                          تغییر کارگر تخصیص‌یافته
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() =>
                            priorityMutation.mutate({
                              id: task.id,
                              priority: isUrgent ? "NORMAL" : "URGENT",
                            })
                          }
                          className="gap-2 text-xs cursor-pointer"
                        >
                          <Flame className={cn("size-3.5", isUrgent ? "text-rose-600" : "text-amber-500")} />
                          {isUrgent ? "تغییر به اولویت عادی" : "تغییر به اولویت فوری (URGENT)"}
                        </DropdownMenuItem>
                        {task.status !== "COMPLETED" && task.status !== "CANCELLED" && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => setCancelTaskId(task.id)}
                              className="gap-2 text-xs text-amber-600 hover:text-amber-700 cursor-pointer"
                            >
                              <XCircle className="size-3.5" />
                              لغو وظیفه
                            </DropdownMenuItem>
                          </>
                        )}
                        {task.status !== "COMPLETED" && (
                          <DropdownMenuItem
                            onClick={() => {
                              if (window.confirm("آیا از حذف کامل این وظیفه مطمئن هستید؟")) {
                                deleteMutation.mutate(task.id);
                              }
                            }}
                            className="gap-2 text-xs text-rose-600 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                            حذف وظیفه
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ۳. مودال تعریف وظیفه کاری جدید */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="w-[96vw] max-w-4xl p-6 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <PackageCheck className="size-5 text-primary" />
                تعریف وظیفه جدید برای کارگران انبار (Work Task)
              </DialogTitle>
              <DialogDescription className="text-xs pt-1">
                ثبت وظیفه برداشت از قفسه (PICK) یا چیدن کالای ورودی (PUTAWAY) با اقلام مشخص
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCreateOpen(false)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="flex flex-col gap-3.5 py-2 text-xs">
            {/* نوع وظیفه و اولویت */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-foreground">نوع وظیفه کاری</label>
                <div className="grid grid-cols-2 gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => setNewKind("PICK")}
                    className={cn(
                      "flex items-center justify-center gap-1.5 p-2 rounded-lg border font-bold text-xs transition-all",
                      newKind === "PICK"
                        ? "border-amber-600 bg-amber-500/10 text-amber-900 dark:text-amber-200 ring-1 ring-amber-600"
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    <ArrowUpRight className="size-3.5" />
                    برداشت از قفسه (PICK)
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewKind("PUTAWAY")}
                    className={cn(
                      "flex items-center justify-center gap-1.5 p-2 rounded-lg border font-bold text-xs transition-all",
                      newKind === "PUTAWAY"
                        ? "border-blue-600 bg-blue-500/10 text-blue-900 dark:text-blue-200 ring-1 ring-blue-600"
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    <ArrowDownLeft className="size-3.5" />
                    چیدن در قفسه (PUTAWAY)
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-foreground">درجه اولویت</label>
                <div className="grid grid-cols-2 gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => setNewPriority("NORMAL")}
                    className={cn(
                      "flex items-center justify-center gap-1.5 p-2 rounded-lg border font-bold text-xs transition-all",
                      newPriority === "NORMAL"
                        ? "border-primary bg-primary/10 text-primary ring-1 ring-primary"
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    <Clock className="size-3.5" />
                    عادی (NORMAL)
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewPriority("URGENT")}
                    className={cn(
                      "flex items-center justify-center gap-1.5 p-2 rounded-lg border font-bold text-xs transition-all",
                      newPriority === "URGENT"
                        ? "border-rose-600 bg-rose-500/10 text-rose-700 dark:text-rose-200 ring-1 ring-rose-600"
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    <Flame className="size-3.5 text-rose-600" />
                    فوری (مشتری حاضر)
                  </button>
                </div>
              </div>
            </div>

            {/* انبار و تخصیص کارگر */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">انبار مبدأ/مقصد *</label>
                <select
                  value={newWarehouseId}
                  onChange={(e) => setNewWarehouseId(e.target.value)}
                  className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
                >
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name} ({wh.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">تخصیص به کارگر (اختیاری)</label>
                <select
                  value={newAssigneeId}
                  onChange={(e) => setNewAssigneeId(e.target.value)}
                  className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
                >
                  <option value="">استخر عمومی (قابل انجام توسط هر کارگری)</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.fullName} ({w.username})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* یادداشت دستور کار */}
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">دستور کار و توضیحات برای کارگر</label>
              <Textarea
                rows={2}
                placeholder="اقلام جهت تحویل به پیک موتوری ساعت ۱۲، با دقت بررسی شود..."
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                className="mt-1 text-xs resize-none"
              />
            </div>

            {/* بخش اقلام کالا */}
            <div className="pt-2 border-t border-border flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-foreground flex items-center gap-1.5">
                  <Boxes className="size-3.5 text-primary" />
                  اقلام کالایی این وظیفه ({toFa(newLines.length)} قلم)
                </span>
                <span className="text-[10px] text-muted-foreground">حداقل یک کالا باید انتخاب شود</span>
              </div>

              {/* ورودی افزودن سریع کالا */}
              <div className="p-2.5 rounded-lg border bg-muted/30 flex flex-col gap-2">
                <div className="text-[11px] font-semibold text-muted-foreground">انتخاب کالا جهت افزودن به لیست:</div>
                <ProductSearchSelect
                  onChange={(p) => {
                    if (p) {
                      setNewLines((prev) => [
                        ...prev,
                        {
                          productId: p.id,
                          productName: p.name,
                          productSku: p.sku || undefined,
                          quantity: 1,
                        },
                      ]);
                    }
                  }}
                  placeholder="جستجوی نام یا بارکد کالا برای افزودن..."
                />
              </div>

              {/* جدول اقلام ثبت‌شده */}
              {newLines.length > 0 && (
                <div className="rounded-lg border overflow-hidden">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-muted/60 text-muted-foreground font-semibold border-b">
                      <tr>
                        <th className="p-2">نام کالا</th>
                        <th className="p-2">قفسه / آدرس</th>
                        <th className="p-2 text-center w-24">تعداد</th>
                        <th className="p-2 text-center w-12">حذف</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y font-medium">
                      {newLines.map((line, idx) => (
                        <tr key={idx} className="hover:bg-muted/30">
                          <td className="p-2 font-bold text-foreground">
                            {line.productName}
                            {line.productSku && (
                              <span className="text-[10px] text-muted-foreground font-mono block">
                                کد: {line.productSku}
                              </span>
                            )}
                          </td>
                          <td className="p-2">
                            <select
                              value={line.locationId || ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                setNewLines((prev) =>
                                  prev.map((l, i) => (i === idx ? { ...l, locationId: val || undefined } : l)),
                                );
                              }}
                              className="h-7 w-full rounded border border-input bg-background px-1.5 text-[11px]"
                            >
                              <option value="">بدون قفسه مشخص</option>
                              {locations.map((loc) => (
                                <option key={loc.id} value={loc.id}>
                                  {loc.path || loc.name} ({loc.code})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2 text-center">
                            <Input
                              type="number"
                              min={1}
                              value={line.quantity}
                              onChange={(e) => {
                                const q = Number(e.target.value) || 1;
                                setNewLines((prev) =>
                                  prev.map((l, i) => (i === idx ? { ...l, quantity: q } : l)),
                                );
                              }}
                              className="h-7 w-20 text-center font-mono text-xs mx-auto"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setNewLines((prev) => prev.filter((_, i) => i !== idx))}
                              className="size-6 text-muted-foreground hover:text-rose-600"
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCreateOpen(false)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={newLines.length === 0 || !newWarehouseId || createMutation.isPending}
              onClick={() =>
                createMutation.mutate({
                  warehouseId: newWarehouseId,
                  kind: newKind,
                  priority: newPriority,
                  assignedToId: newAssigneeId || null,
                  assignedToIds: newAssigneeId ? [newAssigneeId] : undefined,
                  note: newNote,
                  lines: newLines.map((l) => ({
                    productId: l.productId,
                    locationId: l.locationId,
                    quantity: l.quantity,
                  })),
                })
              }
              className="gap-1.5 text-xs font-bold"
            >
              <CheckCircle2 className="size-3.5" />
              {createMutation.isPending ? "در حال ثبت..." : "ثبت و ارسال به کارگران"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ۴. مودال جزئیات و چک‌لیست اقلام تسک */}
      <Dialog open={!!detailTaskId} onOpenChange={() => setDetailTaskId(null)}>
        <DialogContent className="w-[96vw] max-w-4xl p-6 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <Layers className="size-5 text-primary" />
                چک‌لیست اقلام و پیشرفت وظیفه کارگاهی
              </DialogTitle>
              <DialogDescription className="text-xs pt-1">
                مشاهده اقلام، آدرس قفسه‌ها و ثبت تیک دستی توسط مدیر یا کارگر
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDetailTaskId(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          {isLoadingDetail ? (
            <div className="py-12 text-center text-muted-foreground text-xs">
              در حال بارگذاری جزئیات وظیفه...
            </div>
          ) : taskDetail ? (
            <div className="flex flex-col gap-3 py-2 text-xs">
              {/* سربرگ مشخصات */}
              <div className="p-3 rounded-lg border bg-muted/40 flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-muted-foreground font-mono">
                    کد تسک: {taskDetail.id}
                  </div>
                  <div className="font-bold text-foreground mt-0.5">
                    {taskDetail.note || "دستور کار بدون یادداشت"}
                  </div>
                </div>

                <div className="text-left font-mono">
                  <Badge
                    variant={
                      taskDetail.status === "COMPLETED"
                        ? "default"
                        : taskDetail.status === "IN_PROGRESS"
                          ? "secondary"
                          : taskDetail.status === "CANCELLED"
                            ? "destructive"
                            : "outline"
                    }
                    className="text-xs"
                  >
                    {taskDetail.status === "COMPLETED"
                      ? "تکمیل شده"
                      : taskDetail.status === "IN_PROGRESS"
                        ? "در حال انجام"
                        : taskDetail.status === "CANCELLED"
                          ? "لغو شده"
                          : "در انتظار"}
                  </Badge>
                  <div className="text-[11px] text-muted-foreground mt-1">
                    {toFa(taskDetail.doneItems)} / {toFa(taskDetail.totalItems)} قلم
                  </div>
                </div>
              </div>

              {/* جدول چک‌لیست */}
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-right text-xs">
                  <thead className="bg-muted/70 text-muted-foreground font-semibold border-b">
                    <tr>
                      <th className="p-2.5">نام کالا و بارکد</th>
                      <th className="p-2.5">
                        {taskDetail.kind === "PUTAWAY" ? "مبدأ / قفسه مقصد" : "آدرس قفسه"}
                      </th>
                      <th className="p-2.5 text-center">تعداد</th>
                      <th className="p-2.5 text-center">وضعیت تیک</th>
                      <th className="p-2.5 text-center">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y font-medium">
                    {taskDetail.items?.map((item) => {
                      const isDone = item.status === "DONE";
                      const isPutaway = (taskDetail.kind || "PICK") === "PUTAWAY";
                      const canTick =
                        !isDone &&
                        taskDetail.status !== "CANCELLED" &&
                        taskDetail.status !== "COMPLETED";
                      const warehouseLocs = locations.filter(
                        (l) =>
                          (!taskDetail.warehouseId || l.warehouseId === taskDetail.warehouseId) &&
                          l.isActive !== false &&
                          Boolean(l.barcode),
                      );
                      return (
                        <tr
                          key={item.id}
                          className={cn("transition-colors", isDone ? "bg-emerald-500/5" : "hover:bg-muted/30")}
                        >
                          <td className="p-2.5 font-bold text-foreground">
                            {item.product?.name || "کالای نامشخص"}
                            <div className="text-[10px] text-muted-foreground font-mono font-normal mt-0.5">
                              کد: {item.product?.sku || "—"} | بارکد: {item.product?.internalBarcode || "—"}
                            </div>
                          </td>
                          <td className="p-2.5">
                            {item.location ? (
                              <div className="flex items-center gap-1 font-mono text-[11px] text-foreground">
                                <MapPin className="size-3 text-muted-foreground" />
                                {item.location.code} ({item.location.name})
                              </div>
                            ) : (
                              <span className="text-muted-foreground text-[10px]">بدون قفسه مشخص</span>
                            )}
                            {isPutaway && canTick && (
                              <div className="mt-1.5 flex flex-col gap-1">
                                <select
                                  value={itemDestBarcodes[item.id] ?? ""}
                                  onChange={(e) =>
                                    setItemDestBarcodes((prev) => ({
                                      ...prev,
                                      [item.id]: e.target.value,
                                    }))
                                  }
                                  className="h-7 w-full min-w-[150px] rounded border border-input bg-background px-1.5 text-[11px]"
                                >
                                  <option value="">انتخاب قفسه مقصد...</option>
                                  {warehouseLocs.map((loc) => (
                                    <option key={loc.id} value={loc.barcode!}>
                                      {loc.path || loc.name} ({loc.code || loc.barcode})
                                    </option>
                                  ))}
                                </select>
                                <Input
                                  value={itemDestBarcodes[item.id] ?? ""}
                                  onChange={(e) =>
                                    setItemDestBarcodes((prev) => ({
                                      ...prev,
                                      [item.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="یا بارکد قفسه مقصد..."
                                  className="h-7 font-mono text-[11px]"
                                  dir="ltr"
                                />
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-center font-mono font-bold text-sm">
                            {toFa(item.quantity)} {item.product?.unit || "عدد"}
                          </td>
                          <td className="p-2.5 text-center">
                            {isDone ? (
                              <div className="flex flex-col items-center">
                                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                                  <Check className="size-3" />
                                  تیک خورد
                                </span>
                                {item.doneBy && (
                                  <span className="text-[9px] text-muted-foreground">
                                    توسط {item.doneBy.fullName}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-amber-600 dark:text-amber-400 font-bold text-[10px]">
                                در انتظار
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 text-center">
                            {canTick && (
                              <Button
                                size="sm"
                                onClick={() => {
                                  const destBarcode = itemDestBarcodes[item.id]?.trim();
                                  if (isPutaway && !destBarcode) {
                                    toast({
                                      title: "قفسه مقصد مشخص نشده",
                                      description: "برای چیدن کالا، ابتدا قفسه یا بارکد مقصد را انتخاب کنید.",
                                      variant: "destructive",
                                    });
                                    return;
                                  }
                                  tickItemMutation.mutate({
                                    taskId: taskDetail.id,
                                    itemId: item.id,
                                    toLocationBarcode: isPutaway ? destBarcode : undefined,
                                  });
                                }}
                                disabled={tickItemMutation.isPending}
                                className="h-6 text-[10px] px-2 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                              >
                                <Check className="size-2.5" />
                                ثبت تیک
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDetailTaskId(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            {taskDetail && taskDetail.status !== "COMPLETED" && taskDetail.status !== "CANCELLED" && (
              <Button
                size="sm"
                onClick={() => handleRequestComplete(taskDetail)}
                disabled={completeMutation.isPending}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs font-bold"
              >
                <CheckCircle2 className="size-3.5" />
                تکمیل کل وظیفه
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ۵. مودال تغییر تخصیص کارگر */}
      <Dialog open={!!reassignTaskId} onOpenChange={() => setReassignTaskId(null)}>
        <DialogContent className="w-[92vw] max-w-xl p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <UserPlus className="size-5 text-primary" />
                تخصیص مجدد کارگر به وظیفه
              </DialogTitle>
              <DialogDescription className="text-xs pt-1">
                انتخاب کارگر جدید یا بازگرداندن وظیفه به استخر عمومی کارگران
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReassignTaskId(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="py-3 text-xs">
            <label className="text-[11px] font-semibold text-muted-foreground">انتخاب کارگر مسئول:</label>
            <select
              value={selectedWorkerId}
              onChange={(e) => setSelectedWorkerId(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
            >
              <option value="">استخر عمومی (قابل انجام توسط همه کارگران)</option>
              {workers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.fullName} ({w.username})
                </option>
              ))}
            </select>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReassignTaskId(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={reassignMutation.isPending}
              onClick={() => {
                if (reassignTaskId) {
                  reassignMutation.mutate({
                    id: reassignTaskId,
                    workerIds: selectedWorkerId ? [selectedWorkerId] : [],
                  });
                }
              }}
              className="gap-1.5 text-xs font-bold"
            >
              <Check className="size-3.5" />
              ذخیره تخصیص
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ۶. مودال لغو وظیفه */}
      <Dialog open={!!cancelTaskId} onOpenChange={() => setCancelTaskId(null)}>
        <DialogContent className="w-[92vw] max-w-xl p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-bold text-rose-600">
                <XCircle className="size-5" />
                لغو وظیفه کاری
              </DialogTitle>
              <DialogDescription className="text-xs pt-1">
                دلیل لغو این وظیفه را جهت ثبت در سوابق سیستم کاردو وارد کنید.
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCancelTaskId(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="py-2 text-xs">
            <label className="text-[11px] font-semibold text-muted-foreground">علت لغو کار:</label>
            <Textarea
              rows={4}
              placeholder="انصراف مشتری، تغییر فاکتور، عدم تطابق کالا..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="mt-1 text-xs resize-none rounded-lg"
            />
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCancelTaskId(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={cancelMutation.isPending}
              onClick={() => {
                if (cancelTaskId) {
                  cancelMutation.mutate({ id: cancelTaskId, reason: cancelReason });
                }
              }}
              className="gap-1.5 text-xs font-bold"
            >
              <X className="size-3.5" />
              تأیید لغو وظیفه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ۷. پیش‌نمایش چاپ برگه کار و جمع‌آوری اقلام انبار */}
      <Dialog open={!!printTask} onOpenChange={() => setPrintTask(null)}>
        <DialogContent className="w-[96vw] max-w-4xl max-h-[90dvh] flex flex-col p-0 overflow-hidden border border-border shadow-2xl">
          <DialogHeader className="shrink-0 flex flex-row flex-wrap items-center justify-between gap-2 border-b px-6 py-4 pe-12">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <Printer className="size-5 text-primary" />
                برگه کار انبارداری (Pick &amp; Pack Sheet)
              </DialogTitle>
              <DialogDescription className="text-xs pt-1">
                نسخه آماده چاپ جهت تحویل فیزیکی به انباردار یا کارگر شیفت
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPrintTask(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
          {printTask && (
            <div ref={printTaskRef} className="printable-doc p-4 border rounded-xl bg-card flex flex-col gap-3 font-sans text-xs">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="font-bold text-sm text-primary">کاردو ERP — دستور کار انبارداری</span>
                <span className="font-mono text-muted-foreground">{toFa(new Date().toLocaleDateString("fa-IR"))}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-muted-foreground">نوع عملیات: </span>
                  <strong>{printTask.kind === "PUTAWAY" ? "چیدن در قفسه (PUTAWAY)" : "برداشت از قفسه (PICK)"}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">اولویت: </span>
                  <strong>{printTask.priority === "URGENT" ? "فوری (URGENT)" : "عادی"}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">کارگر مسئول: </span>
                  <strong>{printTask.assignedTo?.fullName || "استخر عمومی"}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">تعداد کل اقلام: </span>
                  <strong className="font-mono">{toFa(printTask.totalItems)} قلم</strong>
                </div>
              </div>

              {printTask.note && (
                <div className="bg-muted/40 p-2 rounded border text-[11px]">
                  <strong>یادداشت: </strong>
                  {printTask.note}
                </div>
              )}

              <div className="border-t pt-3 text-center text-muted-foreground text-[10px]">
                شناسه پیگیری سیستمی: <span className="font-mono">{printTask.id}</span>
              </div>
            </div>
          )}
          </div>

          <DialogFooter className="shrink-0 flex-wrap gap-2 border-t px-6 py-4 bg-card">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPrintTask(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            {printTask && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void exportStructuredExcel({
                    filename: `برگه-کار-${printTask.id.slice(0, 8)}`,
                    sheetName: "دستور کار انبار",
                    title: "برگه کار انبارداری کاردو ERP",
                    meta: [
                      ["شناسه کار", printTask.id],
                      ["نوع عملیات", printTask.kind === "PUTAWAY" ? "چیدن در قفسه (PUTAWAY)" : "برداشت از قفسه (PICK)"],
                      ["کارگر مسئول", printTask.assignedTo?.fullName || "استخر عمومی"],
                      ["اولویت", printTask.priority === "URGENT" ? "فوری" : "عادی"],
                      ["تعداد کل اقلام", printTask.totalItems],
                    ],
                    columns: [
                      { header: "فیلد", key: "field", width: 24 },
                      { header: "مقدار", key: "value", width: 42 },
                    ],
                    rows: [
                      { field: "یادداشت", value: printTask.note || "—" },
                      { field: "تاریخ چاپ", value: new Date().toLocaleDateString("fa-IR") },
                    ],
                  })
                }
                className="gap-1.5 text-xs font-bold border-emerald-600/30 text-emerald-700 hover:bg-emerald-500/10"
              >
                <FileSpreadsheet className="size-3.5" />
                خروجی اکسل
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() =>
                void printElementAsPdf(printTaskRef.current, {
                  title: `برگه-کار-${printTask?.id.slice(0, 8) || "task"}`,
                  pageSize: "A4",
                })
              }
              className="gap-1.5 text-xs font-bold"
            >
              <Printer className="size-3.5" />
              چاپ / PDF برگه کار
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* ۸. مودال انتخاب قفسه مقصد برای تکمیل وظیفه چیدن (PUTAWAY) */}
      <Dialog
        open={!!completePutawayTask}
        onOpenChange={(open) => {
          if (!open) {
            setCompletePutawayTask(null);
            setCompletePutawayDest("");
          }
        }}
      >
        <DialogContent className="w-[92vw] max-w-lg p-6 space-y-4 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <MapPin className="size-5 text-primary" />
              تعیین قفسه مقصد برای تکمیل چیدمان (PUTAWAY)
            </DialogTitle>
            <DialogDescription className="text-xs pt-1">
              اقلام باقی‌مانده این وظیفه از انبار موقت به قفسه مقصد انتخاب‌شده منتقل می‌شوند.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 text-xs">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">
                انتخاب قفسه مقصد:
              </label>
              <select
                value={completePutawayDest}
                onChange={(e) => setCompletePutawayDest(e.target.value)}
                className="mt-1.5 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="">انتخاب قفسه...</option>
                {locations
                  .filter(
                    (l) =>
                      (!completePutawayTask?.warehouseId ||
                        l.warehouseId === completePutawayTask.warehouseId) &&
                      l.isActive !== false &&
                      Boolean(l.barcode),
                  )
                  .map((loc) => (
                    <option key={loc.id} value={loc.barcode!}>
                      {loc.path || loc.name} ({loc.code || loc.barcode})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">
                یا وارد کردن / اسکن بارکد قفسه مقصد:
              </label>
              <Input
                value={completePutawayDest}
                onChange={(e) => setCompletePutawayDest(e.target.value)}
                placeholder="بارکد یا شناسه قفسه مقصد..."
                className="mt-1.5 h-9 font-mono text-xs"
                dir="ltr"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setCompletePutawayTask(null);
                setCompletePutawayDest("");
              }}
            >
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={!completePutawayDest.trim() || completeMutation.isPending}
              onClick={() => {
                if (completePutawayTask && completePutawayDest.trim()) {
                  completeMutation.mutate({
                    id: completePutawayTask.id,
                    toLocationBarcode: completePutawayDest.trim(),
                  });
                }
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs font-bold"
            >
              <CheckCircle2 className="size-3.5" />
              {completeMutation.isPending ? "در حال انتقال و تکمیل..." : "انتقال و تکمیل وظیفه"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ۹. مودال ویرایش وظیفه کاری */}
      <Dialog open={!!editTask} onOpenChange={(o) => !o && setEditTask(null)}>
        <DialogContent className="w-[96vw] max-w-4xl p-6 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="border-b pb-3">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Pencil className="size-4 text-primary" />
              ویرایش وظیفه کاری
            </DialogTitle>
            <DialogDescription className="text-xs">
              تغییر اولویت، انبار، کارگر مسئول، یادداشت و اقلام وظیفه
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">اولویت</label>
              <select
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value as "NORMAL" | "URGENT")}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="NORMAL">عادی (NORMAL)</option>
                <option value="URGENT">فوری (URGENT)</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">انبار</label>
              <select
                value={editWarehouseId}
                onChange={(e) => setEditWarehouseId(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                {warehouses.map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.name} ({wh.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">کارگر مسئول</label>
              <select
                value={editAssigneeId}
                onChange={(e) => setEditAssigneeId(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="">استخر عمومی</option>
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.fullName} ({w.username})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="text-xs">
            <label className="text-[11px] font-semibold text-muted-foreground">یادداشت دستور کار</label>
            <Textarea
              rows={2}
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              className="mt-1 text-xs resize-none"
            />
          </div>

          {editTask?.status === "PENDING" && (
            <div className="space-y-2 border-t pt-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold">اقلام وظیفه ({toFa(editLines.length)} قلم)</span>
              </div>
              <ProductSearchSelect
                onChange={(p) => {
                  if (p) {
                    setEditLines((prev) => [
                      ...prev,
                      {
                        productId: p.id,
                        productName: p.name,
                        productSku: p.sku || undefined,
                        quantity: 1,
                      },
                    ]);
                  }
                }}
                placeholder="افزودن کالا به وظیفه..."
              />
              {editLines.length > 0 && (
                <div className="max-h-44 overflow-y-auto rounded-lg border">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-muted/60 border-b">
                      <tr>
                        <th className="p-2">کالا</th>
                        <th className="p-2 text-center w-24">تعداد</th>
                        <th className="p-2 text-center w-12">حذف</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {editLines.map((line, idx) => (
                        <tr key={`${line.productId}-${idx}`}>
                          <td className="p-2 font-bold">{line.productName}</td>
                          <td className="p-2 text-center">
                            <Input
                              type="number"
                              min={1}
                              value={line.quantity}
                              onChange={(e) => {
                                const q = Math.max(1, Number(e.target.value) || 1);
                                setEditLines((prev) =>
                                  prev.map((l, i) => (i === idx ? { ...l, quantity: q } : l)),
                                );
                              }}
                              className="h-7 w-20 mx-auto text-center font-mono text-xs"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                setEditLines((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="size-6 text-rose-600"
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="gap-2 border-t pt-3">
            <Button variant="outline" size="sm" onClick={() => setEditTask(null)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={updateMutation.isPending || (editTask?.status === "PENDING" && editLines.length === 0)}
              onClick={() => {
                if (!editTask) return;
                updateMutation.mutate({
                  id: editTask.id,
                  dto: {
                    note: editNote,
                    priority: editPriority,
                    warehouseId: editWarehouseId,
                    assignedToIds: editAssigneeId ? [editAssigneeId] : [],
                    ...(editTask.status === "PENDING"
                      ? {
                          items: editLines.map((l) => ({
                            productId: l.productId,
                            locationId: l.locationId ?? null,
                            quantity: l.quantity,
                          })),
                        }
                      : {}),
                  },
                });
              }}
              className="gap-1.5 text-xs font-bold"
            >
              <CheckCircle2 className="size-3.5" />
              {updateMutation.isPending ? "در حال ذخیره..." : "ذخیره تغییرات"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
