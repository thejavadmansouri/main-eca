"use client";

import * as React from "react";
import Link from "next/link";
import { FixedAssets } from "./fixed-assets";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Wrench,
  Scissors,
  AlertTriangle,
  CheckCircle,
  Plus,
  RefreshCw,
  Clock,
  ArrowUpRight,
  ShieldCheck,
  RotateCcw,
  Send,
  ArrowRight,
  FolderOpen,
} from "lucide-react";

import {
  getWorkshopTools,
  createWorkshopTool,
  updateWorkshopTool,
  recordToolUsage,
  sendToolToSharpening,
  returnToolFromSharpening,
  getMachines,
} from "@/lib/api";
import { toFa } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ErrorState } from "@/components/states";
import type { CreateWorkshopToolDto, WorkshopToolRow } from "@/lib/types";

const TOOL_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "آماده کار",
  NEEDS_SHARPENING: "تیزکاری الزامی",
  IN_SHARPENING: "در کارگاه تیزکنی",
  RETIRED: "بازنشسته",
};

export function WorkshopToolsTab() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [isAddOpen, setIsAddOpen] = React.useState(false);
  const [usageTarget, setUsageTarget] = React.useState<WorkshopToolRow | null>(null);
  const [addedUsage, setAddedUsage] = React.useState<number>(150);
  const [typeFilter, setTypeFilter] = React.useState<string>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [searchTerm, setSearchTerm] = React.useState<string>("");

  // New Tool Form
  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [toolType, setToolType] = React.useState<"MAIN_SAW" | "SCORER_SAW" | "CNC_BIT" | "ROUTER_BIT">("MAIN_SAW");
  const [machineId, setMachineId] = React.useState<string>("NONE");
  const [machineName, setMachineName] = React.useState("پانل‌بر کاتینگ پایون");
  const [unit, setUnit] = React.useState<"METERS" | "HOURS">("METERS");
  const [brand, setBrand] = React.useState("");
  const [serialNumber, setSerialNumber] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [maxThreshold, setMaxThreshold] = React.useState(1500);
  const [notes, setNotes] = React.useState("");

  // Queries
  const { data: tools = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["workshop-tools"],
    queryFn: () => getWorkshopTools(),
  });

  const { data: machines = [] } = useQuery({
    queryKey: ["machines"],
    queryFn: () => getMachines(),
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: createWorkshopTool,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workshop-tools"] });
      toast({ title: "ثبت ابزار", description: "ابزار یا تیغ‌اره با موفقیت ثبت شد." });
      setIsAddOpen(false);
      setCode("");
      setName("");
      setBrand("");
      setSerialNumber("");
      setLocation("");
      setNotes("");
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err.message, variant: "destructive" });
    },
  });

  const recordUsageMutation = useMutation({
    mutationFn: ({ id, usage }: { id: string; usage: number }) =>
      recordToolUsage(id, usage),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["workshop-tools"] });
      toast({
        title: "ثبت کارکرد",
        description: `کارکرد ثبت شد. وضعیت: ${TOOL_STATUS_LABELS[updated.status] ?? updated.status}`,
      });
      setUsageTarget(null);
    },
  });

  const sendSharpenMutation = useMutation({
    mutationFn: (id: string) => sendToolToSharpening(id, "ارسال به کارگاه تیزکنی جهت سنگ‌زنی الماسه"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workshop-tools"] });
      toast({ title: "ارسال به تیزکاری", description: "تیغ‌اره به وضعیت «در حال تیزکاری» تغییر یافت." });
    },
  });

  const returnSharpenMutation = useMutation({
    mutationFn: returnToolFromSharpening,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workshop-tools"] });
      toast({ title: "دریافت تیغه", description: "تیغ‌اره تیز شد؛ کنتور کارکرد صفر و دوره جدید فعال گردید." });
    },
  });

  const toggleRetireMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "ACTIVE" | "RETIRED" }) =>
      updateWorkshopTool(id, { status }),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ["workshop-tools"] });
      toast({
        title: vars.status === "RETIRED" ? "بازنشسته شد" : "بازگشت به سرویس",
        description: vars.status === "RETIRED" ? "ابزار از چرخه فعال خارج شد." : "ابزار دوباره فعال شد.",
      });
    },
  });

  const criticalTools = tools.filter((t) => t.healthStatus === "CRITICAL_SHARPEN" || t.status === "NEEDS_SHARPENING");
  const filteredTools = React.useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return tools.filter((t) => {
      if (typeFilter !== "ALL" && t.toolType !== typeFilter) return false;
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      if (q && !`${t.code} ${t.name} ${t.brand ?? ""} ${t.machineName ?? ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tools, typeFilter, statusFilter, searchTerm]);

  return (
    <div className="space-y-4">
      <FixedAssets />
      {/* هدر شاخص‌ها و آلارم‌ها */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-3.5 border-border bg-blue-500/5 border-blue-500/20">
          <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">
            کل ابزارها و تیغه‌های فعال
          </div>
          <div className="text-2xl font-black text-blue-700 dark:text-blue-400 mt-1">
            {isLoading || isError ? "—" : <>{toFa(tools.length)} <span className="text-xs font-normal">ابزار صنعتی</span></>}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            پایش آنلاین متراژ برش و ساعت اسپیندل
          </div>
        </Card>

        <Card className={`p-3.5 border transition-all ${isLoading || isError ? "border-border bg-muted/20" : criticalTools.length > 0 ? "bg-red-500/10 border-red-500/30" : "bg-emerald-500/5 border-emerald-500/20"}`}>
          <div className={`text-[11px] font-semibold ${isLoading || isError ? "text-muted-foreground" : criticalTools.length > 0 ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>
            هشدار استهلاک و تیزکاری فوری
          </div>
          <div className={`text-2xl font-black mt-1 ${isLoading || isError ? "text-muted-foreground" : criticalTools.length > 0 ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>
            {isLoading || isError ? "—" : <>{toFa(criticalTools.length)} <span className="text-xs font-normal">تیغه نیازمند تیزکاری</span></>}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {isLoading || isError ? "وضعیت در دسترس نیست" : criticalTools.length > 0 ? "خطر لب‌پریدگی روکش هایگلاس" : "تمام تیغه‌ها در محدوده استاندارد برش هستند"}
          </div>
        </Card>

        <Card className="p-3.5 border-border flex items-center justify-between">
          <div>
            <div className="text-xs font-bold">تعریف تیغه یا مته جدید</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              کاتینگ، سی‌ان‌سی، لولا گازور
            </div>
          </div>
          <Button onClick={() => setIsAddOpen(true)} className="gap-1.5 text-xs h-8">
            <Plus className="size-3.5" />
            افزودن ابزار
          </Button>
        </Card>
      </div>

      {/* فیلتر نوع، وضعیت و جستجو */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2.5">
        <Input
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="جستجوی کد، نام ابزار، برند یا دستگاه..."
          className="h-8 flex-1 min-w-[180px] text-xs"
        />
        <select
          aria-label="فیلتر نوع ابزار"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="h-8 rounded-md border border-border bg-background px-2 text-xs font-medium"
        >
          <option value="ALL">همه انواع ابزار</option>
          <option value="MAIN_SAW">تیغ‌اره اصلی</option>
          <option value="SCORER_SAW">تیغ‌اره خط‌زن</option>
          <option value="CNC_BIT">مته و فرز CNC</option>
          <option value="ROUTER_BIT">مته گازور / فرز نجاری</option>
        </select>
        <select
          aria-label="فیلتر وضعیت ابزار"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 rounded-md border border-border bg-background px-2 text-xs font-medium"
        >
          <option value="ALL">همه وضعیت‌ها</option>
          <option value="ACTIVE">آماده کار</option>
          <option value="NEEDS_SHARPENING">تیزکاری الزامی</option>
          <option value="IN_SHARPENING">در کارگاه تیزکنی</option>
          <option value="RETIRED">بازنشسته</option>
        </select>
      </div>

      {/* لیست کارت‌های ابزارآلات کارگاهی */}
      {isLoading ? (
        <div className="py-12 text-center text-xs text-muted-foreground">در حال خواندن کارنامه ابزارآلات...</div>
      ) : isError ? (
        <ErrorState
          message="خطا در دریافت اطلاعات ابزارآلات کارگاهی"
          error={error}
          onRetry={() => refetch()}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredTools.map((tool) => {
            const isSharpening = tool.status === "IN_SHARPENING";
            const isCritical = tool.healthStatus === "CRITICAL_SHARPEN" || tool.status === "NEEDS_SHARPENING";
            const isWarning = tool.healthStatus === "WARNING_80";

            let barColor = "bg-emerald-500";
            if (isCritical) barColor = "bg-red-500";
            else if (isWarning) barColor = "bg-amber-500";

            const unit = tool.unit === "HOURS" || tool.toolType.includes("CNC") || tool.toolType.includes("ROUTER") ? "ساعت" : "متر طول برش";

            return (
              <Card
                key={tool.id}
                className={`p-4 border transition-all ${
                  isCritical
                    ? "border-red-500/50 bg-red-500/5 shadow-xs"
                    : isSharpening
                    ? "border-blue-500/30 bg-blue-500/5 opacity-80"
                    : "border-border bg-card"
                }`}
              >
                <div className="flex items-start justify-between border-b border-border/60 pb-2.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-black text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                        {tool.code}
                      </span>
                      <Link href={`/admin/wood-industry/tools/${tool.id}`} className="text-xs font-bold text-foreground hover:text-primary hover:underline">
                        {tool.name}
                      </Link>
                      <Link
                        href={`/admin/wood-industry/tools/${tool.id}`}
                        title="پروندهٔ ابزار — عکس‌ها، شناسنامه و تاریخچه"
                        className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                      >
                        <FolderOpen className="size-3" />
                        پرونده
                      </Link>
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-1 flex flex-wrap items-center gap-2">
                      <span>دستگاه مستقر: <b>{tool.machineName || "کارگاه"}</b></span>
                      {(tool as { machineId?: string | null; machine?: { id: string; code: string } | null }).machineId ||
                      (tool as { machine?: { id: string; code: string } | null }).machine ? (
                        <Badge variant="outline" className="text-[9px] py-0 px-1 border-blue-500/30 bg-blue-500/5 text-blue-700 dark:text-blue-300">
                          کارکرد خودکار از دستگاه
                        </Badge>
                      ) : null}
                      <span>•</span>
                      <span>سابقۀ تیزکاری: <b>{toFa(tool.sharpeningCount)} بار</b></span>
                    </div>
                  </div>

                  <Badge
                    variant="outline"
                    className={`text-[10px] ${
                      isCritical
                        ? "text-red-700 bg-red-500/10 border-red-500/30"
                        : isSharpening
                        ? "text-blue-700 bg-blue-500/10 border-blue-500/30"
                        : "text-emerald-700 bg-emerald-500/10 border-emerald-500/30"
                    }`}
                  >
                    {isSharpening ? "در کارگاه تیزکنی" : isCritical ? "تیزکاری الزامی" : "آماده کار"}
                  </Badge>
                  {(tool as { dueMaintenanceCount?: number }).dueMaintenanceCount ? (
                    <Badge variant="outline" className="text-[10px] text-amber-700 bg-amber-500/10 border-amber-500/30">
                      {toFa((tool as { dueMaintenanceCount?: number }).dueMaintenanceCount ?? 0)} نگهداری سررسید
                    </Badge>
                  ) : null}
                </div>

                {/* پراگرس‌بار مصرف و استهلاک */}
                <div className="my-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[11px] text-muted-foreground">میزان مصرف فعلی / سقف مجاز:</span>
                    <strong className="font-mono text-xs">
                      {toFa(tool.currentUsage.toLocaleString())} / {toFa(tool.maxThreshold.toLocaleString())} {unit} ({toFa(tool.usagePercent)}%)
                    </strong>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2.5 overflow-hidden border border-border/50">
                    <div
                      className={`h-2.5 rounded-full transition-all ${barColor}`}
                      style={{ width: `${tool.usagePercent}%` }}
                    />
                  </div>
                </div>

                {tool.notes && (
                  <div className="text-[11px] text-muted-foreground bg-muted/40 p-2 rounded mb-3 line-clamp-1">
                    {tool.notes}
                  </div>
                )}

                {/* دکمه‌های عملیاتی */}
                <div className="flex items-center gap-2 pt-2 border-t border-border/60">
                  {tool.status === "RETIRED" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full text-[11px] h-7 gap-1"
                      disabled={toggleRetireMutation.isPending}
                      onClick={() => toggleRetireMutation.mutate({ id: tool.id, status: "ACTIVE" })}
                    >
                      <RotateCcw className="size-3" />
                      بازگرداندن به سرویس فعال
                    </Button>
                  ) : !isSharpening ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 text-[11px] h-7 gap-1"
                        onClick={() => {
                          setUsageTarget(tool);
                          setAddedUsage(tool.unit === "HOURS" || tool.toolType.includes("CNC") ? 5 : 200);
                        }}
                      >
                        <Clock className="size-3" />
                        ثبت کارکرد جدید
                      </Button>

                      <Button
                        size="sm"
                        variant={isCritical ? "default" : "outline"}
                        className={`text-[11px] h-7 gap-1 ${isCritical ? "bg-red-600 hover:bg-red-700 text-white" : ""}`}
                        disabled={sendSharpenMutation.isPending}
                        onClick={() => sendSharpenMutation.mutate(tool.id)}
                      >
                        <Send className="size-3" />
                        ارسال به تیزکنی
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-[11px] h-7 px-2 text-muted-foreground hover:text-destructive"
                        disabled={toggleRetireMutation.isPending}
                        onClick={() => toggleRetireMutation.mutate({ id: tool.id, status: "RETIRED" })}
                        title="بازنشستگی ابزار"
                      >
                        بازنشسته
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      className="w-full text-[11px] h-7 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                      disabled={returnSharpenMutation.isPending}
                      onClick={() => returnSharpenMutation.mutate(tool.id)}
                    >
                      <RotateCcw className="size-3" />
                      دریافت از تیزکنی (صفر کردن کنتور کارکرد)
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* مودال ثبت کارکرد جدید */}
      <Dialog open={!!usageTarget} onOpenChange={(open) => !open && setUsageTarget(null)}>
        <DialogContent className="w-[92vw] max-w-lg p-6 border border-border shadow-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <DialogTitle className="text-base font-bold">ثبت کارکرد ابزار / برش</DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  متراژ برش یا ساعت کارکرد انجام‌شده توسط «{usageTarget?.name}» را وارد کنید:
                </DialogDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setUsageTarget(null)}
                className="gap-1.5 text-xs font-bold hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
            </div>
          </DialogHeader>

          <div className="py-3 text-xs space-y-2">
            <label className="text-[11px] font-bold text-foreground">
              مقدار کارکرد اضافه شده ({usageTarget?.unit === "HOURS" || usageTarget?.toolType.includes("CNC") ? "ساعت" : "متر طول"}):
            </label>
            <Input
              type="number"
              value={addedUsage}
              onChange={(e) => setAddedUsage(Number(e.target.value))}
              className="h-9 text-xs font-mono font-bold"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setUsageTarget(null)} className="gap-2 text-xs font-bold">
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={recordUsageMutation.isPending || addedUsage <= 0}
              onClick={() => {
                if (usageTarget) {
                  recordUsageMutation.mutate({ id: usageTarget.id, usage: addedUsage });
                }
              }}
              className="gap-1.5 text-xs font-bold"
            >
              <CheckCircle className="size-3.5" />
              افزودن به کنتور
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال تعریف ابزار جدید */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="w-[92vw] max-w-2xl max-h-[90vh] overflow-y-auto p-6 border border-border shadow-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between border-b pb-3">
              <DialogTitle className="text-base font-bold">تعریف تیغه‌اره یا ابزار برشی جدید</DialogTitle>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAddOpen(false)}
                className="gap-1.5 text-xs font-bold hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-foreground">کد شناسایی *</label>
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="BLD-02 یا CNC-03"
                  className="mt-1.5 h-9 text-xs font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-foreground">نوع ابزار *</label>
                <Select
                  value={toolType}
                  onValueChange={(val: any) => {
                    setToolType(val);
                    setUnit(val === "CNC_BIT" || val === "ROUTER_BIT" ? "HOURS" : "METERS");
                  }}
                >
                  <SelectTrigger className="w-full mt-1.5 h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MAIN_SAW">تیغ‌اره دیسکی اصلی (Main Saw)</SelectItem>
                    <SelectItem value="SCORER_SAW">تیغ‌اره خط‌زن دو تکه (Scorer)</SelectItem>
                    <SelectItem value="CNC_BIT">مته و فرز مارپیچ CNC</SelectItem>
                    <SelectItem value="ROUTER_BIT">مته لولا گازور / فرم‌دهی</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-foreground">نام و مشخصات ابزار *</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="تیغ‌اره لایتز ۳۰۰ میل ۹۶ دندانه"
                className="mt-1.5 h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">اتصال به دستگاه</label>
                <Select
                  value={machineId}
                  onValueChange={(val) => {
                    setMachineId(val);
                    const found = machines.find((m) => m.id === val);
                    if (found) setMachineName(found.name);
                  }}
                >
                  <SelectTrigger className="w-full mt-1.5 h-9 text-xs">
                    <SelectValue placeholder="انتخاب دستگاه..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">ثبت دستی نام دستگاه</SelectItem>
                    {machines.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.code} — {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">نام دستگاه مستقر</label>
                <Input
                  value={machineName}
                  onChange={(e) => setMachineName(e.target.value)}
                  placeholder="پانل‌بر کاتینگ ۱"
                  className="mt-1.5 h-9 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">واحد کنتور کارکرد</label>
                <Select value={unit} onValueChange={(v) => setUnit(v as "METERS" | "HOURS")}>
                  <SelectTrigger className="w-full mt-1.5 h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="METERS">متر طول برش</SelectItem>
                    <SelectItem value="HOURS">ساعت کارکرد اسپیندل</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">آستانه تیزکاری ({unit === "HOURS" ? "ساعت" : "متر"})</label>
                <Input
                  type="number"
                  value={maxThreshold}
                  onChange={(e) => setMaxThreshold(Number(e.target.value))}
                  className="mt-1.5 h-9 text-xs font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">برند سازنده</label>
                <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="فرود / لایتز" className="mt-1.5 h-9 text-xs" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">شماره سریال</label>
                <Input value={serialNumber} onChange={e=>setSerialNumber(e.target.value)} />
                <label className="text-xs">مکان نگهداری</label>
                <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="قفسه ابزار کارگاه ۱" className="mt-1.5 h-9 text-xs" />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">یادداشت فنی</label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مخصوص برش شیت‌های ام‌دی‌اف روکش ملامینه"
                className="mt-1.5 h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsAddOpen(false)} className="gap-2 text-xs font-bold">
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={createMutation.isPending || !code || !name}
              onClick={() => {
                createMutation.mutate({
                  code,
                  name,
                  toolType,
                  machineId: machineId !== "NONE" ? machineId : undefined,
                  machineName,
                  unit,
                  brand: brand.trim() || undefined,
                  serialNumber: serialNumber.trim() || undefined,
                  location: location.trim() || undefined,
                  maxThreshold,
                  notes,
                } as CreateWorkshopToolDto);
              }}
              className="gap-2 text-xs font-bold"
            >
              <CheckCircle className="size-3.5" />
              ثبت و صدور کارنامه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
