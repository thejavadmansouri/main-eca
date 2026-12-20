"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ClipboardList,
  AlertCircle,
  Plus,
  Mic,
  Sparkles,
  ArrowLeft,
  Warehouse,
  PackagePlus,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  Lock,
  ExternalLink,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import Link from "next/link";

import {
  createInventoryCount,
  getInventoryCount,
  getInventoryCounts,
  getLocations,
  getWarehouses,
  startCycleCount,
  startVoiceSession,
} from "@/lib/api";
import { faDate, toFa } from "@/lib/format";
import { useKardoDesignMode } from "@/components/design-preview/use-kardo-design-mode";
import {
  KardoCodeChip,
  KardoKpiStrip,
  KardoPageHeader,
  KardoPanel,
  KardoStatusPill,
} from "@/components/kardo-ds";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import type { CreateInventoryCountDto } from "@/lib/types";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/page-header";
import {
  LoadingState,
  ErrorState,
} from "@/components/states";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const ALLOWED: Array<"ADMIN" | "MANAGER" | "STAFF"> = [
  "ADMIN",
  "MANAGER",
  "STAFF",
];

export default function InventoryCountListPage() {
  const isProposed = useKardoDesignMode() === "proposed";
  const router = useRouter();
  const hasRole = useAuthStore((s) => s.hasRole);
  const canCreate = hasRole(...ALLOWED);
  const canRunCycle = hasRole("ADMIN", "MANAGER");
  const { toast } = useToast();

  const [selectedWarehouseId, setSelectedWarehouseId] = React.useState<string>("");
  const [sessionId, setSessionId] = React.useState<string>("");
  const [locationId, setLocationId] = React.useState<string>("");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [manualId, setManualId] = React.useState<string>("");
  const [countSearch, setCountSearch] = React.useState<string>("");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | "OPEN" | "FINISHED" | "APPLIED">("ALL");
  const [showManualForms, setShowManualForms] = React.useState<boolean>(false);

  // دیالوگ شمارش چرخشی
  const [cycleOpen, setCycleOpen] = React.useState(false);
  const [cycleWarehouseId, setCycleWarehouseId] = React.useState<string>("ALL");
  const [cycleCount, setCycleCount] = React.useState<string>("10");
  const [cycleExcludeDays, setCycleExcludeDays] = React.useState<string>("14");
  const [cycleError, setCycleError] = React.useState<{ text: string; isReadOnly?: boolean } | null>(null);

  const countsQ = useQuery({
    queryKey: ["inventory-counts"],
    queryFn: () => getInventoryCounts(),
    enabled: canCreate,
  });

  const warehousesQ = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => getWarehouses(),
  });

  // بارگذاری موقعیت‌ها — طبق بخش ۶.۶ — GET /locations
  const locationsQ = useQuery({
    queryKey: ["locations", "all"],
    queryFn: () => getLocations(),
  });

  const warehouses = warehousesQ.data ?? [];
  const filteredLocations = React.useMemo(() => {
    const all = locationsQ.data ?? [];
    if (!selectedWarehouseId) return all;
    return all.filter((l) => l.warehouseId === selectedWarehouseId);
  }, [locationsQ.data, selectedWarehouseId]);

  // ساخت سشن صوتی — طبق بخش ۶.۸ — POST /inventory-session/start
  const startSessionMut = useMutation({
    mutationFn: () =>
      startVoiceSession({
        warehouseId: selectedWarehouseId || undefined,
      }),
    onSuccess: (res) => {
      setSessionId(res.id);
      toast({
        title: "سشن صوتی شروع شد",
        description: "شناسه سشن با موفقیت ساخته شد.",
      });
    },
    onError: (e: unknown) => {
      const msg =
        e instanceof ApiException
          ? e.message
          : "شروع سشن ناموفق بود. می‌توانید شناسه را دستی وارد کنید.";
      toast({
        title: "خطا",
        description: msg,
        variant: "destructive",
      });
    },
  });

  const cycleMut = useMutation({
    mutationFn: (body: { warehouseId?: string; count: number; excludeDays: number }) =>
      startCycleCount(body),
    onSuccess: (res) => {
      setCycleError(null);
      setCycleOpen(false);
      countsQ.refetch();
      toast({
        title: "شمارش چرخشی ساخته شد",
        description: `${toFa(res.pickedCount)} قفسه برای شمارش انتخاب و ثبت شد.`,
      });
    },
    onError: (e: unknown) => {
      const isRo =
        e instanceof ApiException &&
        (e.code === "PREVIEW_READ_ONLY" || e.status === 403 && e.message.includes("پیش‌نمایش"));
      const msg =
        e instanceof ApiException
          ? e.message
          : "اجرای شمارش چرخشی ناموفق بود.";
      setCycleError({ text: msg, isReadOnly: isRo });
    },
  });

  const handleCycleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cycleMut.isPending) return;
    const countNum = Math.min(50, Math.max(1, parseInt(cycleCount, 10) || 10));
    const daysNum = Math.min(90, Math.max(1, parseInt(cycleExcludeDays, 10) || 14));
    setCycleError(null);
    cycleMut.mutate({
      warehouseId: cycleWarehouseId === "ALL" ? undefined : cycleWarehouseId,
      count: countNum,
      excludeDays: daysNum,
    });
  };

  // طبق بخش ۶.۹ — POST /inventory-count
  const createMut = useMutation({
    mutationFn: (dto: CreateInventoryCountDto) =>
      createInventoryCount(dto),
    onSuccess: (res) => {
      toast({
        title: "انبارگردانی شروع شد",
        description: "در حال انتقال به صفحه‌ی جزئیات...",
      });
      router.push(`/admin/inventory-count/${res.id}`);
    },
    onError: (e: unknown) => {
      const msg =
        e instanceof ApiException
          ? e.message
          : "ایجاد انبارگردانی ناموفق بود. دوباره تلاش کنید.";
      toast({
        title: "خطا",
        description: msg,
        variant: "destructive",
      });
    },
  });

  const handleStart = () => {
    if (!sessionId.trim()) {
      setFormError("ابتدا یک شناسه سشن وارد کنید یا سشن صوتی را شروع کنید.");
      return;
    }
    if (!locationId) {
      setFormError("موقعیت انبارگردانی را انتخاب کنید.");
      return;
    }
    setFormError(null);
    const dto: CreateInventoryCountDto = {
      sessionId: sessionId.trim(),
      locationId,
    };
    createMut.mutate(dto);
  };

  if (!canCreate) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="انبارگردانی"
          description="شروع و مدیریت فرآیند شمارش انبار"
          icon={ClipboardList}
        />
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>دسترسی غیرمجاز</AlertTitle>
          <AlertDescription>
            ایجاد انبارگردانی فقط برای مدیر کل، مدیر و کاربر مجاز است.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const allCounts = countsQ.data ?? [];
  const countStats = React.useMemo(() => {
    let open = 0;
    let finished = 0;
    let applied = 0;
    for (const c of allCounts) {
      if (c.status === "OPEN") open += 1;
      else if (c.status === "FINISHED") finished += 1;
      else if (c.status === "APPLIED") applied += 1;
    }
    return { total: allCounts.length, open, finished, applied };
  }, [allCounts]);

  const filteredCounts = React.useMemo(() => {
    const q = countSearch.trim().toLowerCase();
    return allCounts.filter((c) => {
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (selectedWarehouseId && c.location?.warehouseId && c.location.warehouseId !== selectedWarehouseId) {
        return false;
      }
      if (!q) return true;
      return (
        c.id.toLowerCase().includes(q) ||
        (c.location?.name ?? "").toLowerCase().includes(q) ||
        (c.location?.code ?? "").toLowerCase().includes(q)
      );
    });
  }, [allCounts, countSearch, statusFilter, selectedWarehouseId]);

  return (
    <div className={isProposed ? "flex flex-col gap-3.5" : "flex flex-col gap-6"}>
          <KardoPageHeader
            section="انبار و لجستیک"
            title="انبارگردانی و شمارش قفسه‌ها"
            subtitle="فهرست جلسات شمارش (باز، پایان‌یافته و اعمال‌شده)، شمارش چرخشی خودکار و ورود سریع به شمارش قفسه"
            icon={ClipboardList}
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => countsQ.refetch()}
                  disabled={countsQ.isFetching}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RefreshCw className={`size-3.5 ${countsQ.isFetching ? "animate-spin" : ""}`} />
                  به‌روزرسانی
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowManualForms((v) => !v)}
                  className="h-8 gap-1.5 text-xs"
                >
                  {showManualForms ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                  شمارش تک‌قفسه / شناسه
                </Button>
                <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                  <Link href="/admin/inventory?tab=operations">
                    <PackagePlus className="size-3.5" />
                    ثبت ورود موجودی
                  </Link>
                </Button>
              </div>
            }
            primaryAction={
              canRunCycle ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setCycleWarehouseId(selectedWarehouseId || "ALL");
                    setCycleError(null);
                    setCycleOpen(true);
                  }}
                  className="h-8 gap-1.5 text-xs font-semibold"
                >
                  <Sparkles className="size-3.5" />
                  شروع شمارش چرخشی
                </Button>
              ) : undefined
            }
          />

          <KardoKpiStrip
            items={[
              {
                id: "all",
                label: "کل جلسات شمارش",
                value: toFa(countStats.total),
                unit: "جلسه",
                hint: "نمایش همه وضعیت‌ها",
                icon: ClipboardList,
                tone: "brand",
                active: statusFilter === "ALL",
                onClick: () => setStatusFilter("ALL"),
              },
              {
                id: "open",
                label: "در حال شمارش (باز)",
                value: toFa(countStats.open),
                unit: "جلسه",
                hint: "آماده افزودن قلم یا پایان",
                icon: Clock,
                tone: countStats.open > 0 ? "warning" : "neutral",
                active: statusFilter === "OPEN",
                onClick: () => setStatusFilter((s) => (s === "OPEN" ? "ALL" : "OPEN")),
              },
              {
                id: "finished",
                label: "پایان‌یافته (منتظر اعمال)",
                value: toFa(countStats.finished),
                unit: "جلسه",
                hint: "نیازمند تأیید و اعمال مدیر",
                icon: AlertCircle,
                tone: countStats.finished > 0 ? "info" : "neutral",
                active: statusFilter === "FINISHED",
                onClick: () => setStatusFilter((s) => (s === "FINISHED" ? "ALL" : "FINISHED")),
              },
              {
                id: "applied",
                label: "اعمال‌شده روی موجودی",
                value: toFa(countStats.applied),
                unit: "جلسه",
                hint: "موجودی قفسه به‌روزرسانی شده",
                icon: CheckCircle2,
                tone: "success",
                active: statusFilter === "APPLIED",
                onClick: () => setStatusFilter((s) => (s === "APPLIED" ? "ALL" : "APPLIED")),
              },
            ]}
          />

          <KardoPanel noPadding>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-[var(--kardo-surface-subtle,var(--muted))] px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative min-w-[200px] flex-1 max-w-sm">
                  <Search className="absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={countSearch}
                    onChange={(e) => setCountSearch(e.target.value)}
                    placeholder="جستجو بر اساس نام قفسه، کد یا شناسه..."
                    className="h-8 ps-8 text-xs"
                  />
                </div>
                <Select
                  value={selectedWarehouseId || "ALL"}
                  onValueChange={(v) => setSelectedWarehouseId(v === "ALL" ? "" : v)}
                >
                  <SelectTrigger className="h-8 w-44 text-xs bg-card">
                    <SelectValue placeholder="همه انبارها" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">همه انبارها</SelectItem>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} ({w.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="inline-flex items-center rounded-[8px] border border-border bg-card p-0.5">
                  {(
                    [
                      { key: "ALL", label: "همه" },
                      { key: "OPEN", label: "باز" },
                      { key: "FINISHED", label: "پایان‌یافته" },
                      { key: "APPLIED", label: "اعمال‌شده" },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setStatusFilter(chip.key)}
                      className={`rounded-[6px] px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                        statusFilter === chip.key
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {toFa(filteredCounts.length)} از {toFa(allCounts.length)} جلسه
              </span>
            </div>

            {countsQ.isLoading ? (
              <div className="p-6">
                <LoadingState label="در حال بارگذاری فهرست انبارگردانی‌ها..." />
              </div>
            ) : countsQ.isError ? (
              <div className="p-6">
                <ErrorState
                  message="بارگذاری فهرست انبارگردانی‌ها ناموفق بود."
                  onRetry={() => countsQ.refetch()}
                />
              </div>
            ) : filteredCounts.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                هیچ جلسه انبارگردانی مطابق این فیلترها پیدا نشد.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>قفسه / موقعیت</TableHead>
                    <TableHead>شناسه جلسه</TableHead>
                    <TableHead className="text-center">وضعیت</TableHead>
                    <TableHead className="text-center">تعداد اقلام</TableHead>
                    <TableHead>تاریخ ایجاد</TableHead>
                    <TableHead className="w-[140px] text-center">اقدام</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCounts.map((c) => {
                    const tone =
                      c.status === "APPLIED"
                        ? "success"
                        : c.status === "FINISHED"
                          ? "info"
                          : "warning";
                    const label =
                      c.status === "APPLIED"
                        ? "اعمال‌شده"
                        : c.status === "FINISHED"
                          ? "پایان‌یافته"
                          : "باز (در حال شمارش)";
                    return (
                      <TableRow key={c.id}>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="text-[13px] font-semibold text-foreground">
                              {c.location?.name ?? "موقعیت نامشخص"}
                            </span>
                            {c.location?.code && (
                              <span className="text-[11px] text-muted-foreground font-mono">
                                {c.location.code}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <KardoCodeChip value={c.id} maxLen={14} />
                        </TableCell>
                        <TableCell className="text-center">
                          <KardoStatusPill tone={tone} label={label} />
                        </TableCell>
                        <TableCell className="text-center tabular-nums font-semibold">
                          {toFa(c.items?.length ?? 0)} قلم
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {c.createdAt ? faDate(c.createdAt) : "—"}
                        </TableCell>
                        <TableCell className="text-center">
                          <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
                            <Link href={`/admin/inventory-count/${encodeURIComponent(c.id)}`}>
                              <span>باز کردن</span>
                              <ExternalLink className="size-3" />
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </KardoPanel>

          {showManualForms && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
              <Card className="shadow-sm lg:col-span-3">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Plus className="h-4 w-4 text-accent" />
                    شروع انبارگردانی جدید (تک‌قفسه)
                  </CardTitle>
                  <CardDescription>
                    یک سشن شمارش جدید برای یک موقعیت مشخص ایجاد کنید.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="c-session">شناسه سشن</Label>
                    <div className="flex gap-2">
                      <Input
                        id="c-session"
                        value={sessionId}
                        onChange={(e) => setSessionId(e.target.value)}
                        placeholder="sess_abc123 یا UUID"
                        className="flex-1"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => startSessionMut.mutate()}
                        disabled={startSessionMut.isPending}
                      >
                        <Mic className="h-4 w-4" />
                        {startSessionMut.isPending ? "در حال ساخت..." : "شروع سشن"}
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="c-location">موقعیت انبارگردانی</Label>
                    <Select
                      value={locationId}
                      onValueChange={(v) => setLocationId(v)}
                      disabled={locationsQ.isLoading}
                    >
                      <SelectTrigger id="c-location" className="w-full">
                        <SelectValue placeholder="انتخاب موقعیت" />
                      </SelectTrigger>
                      <SelectContent>
                        {filteredLocations.map((l) => (
                          <SelectItem key={l.id} value={l.id}>
                            {l.name}
                            {l.code ? ` — ${l.code}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {formError && (
                    <Alert variant="destructive">
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription>{formError}</AlertDescription>
                    </Alert>
                  )}
                  <Button
                    type="button"
                    onClick={handleStart}
                    disabled={createMut.isPending}
                  >
                    <Plus className="h-4 w-4" />
                    {createMut.isPending ? "در حال ایجاد..." : "شروع انبارگردانی"}
                  </Button>
                </CardContent>
              </Card>

              <Card className="shadow-sm lg:col-span-2">
                <CardHeader>
                  <CardTitle className="text-base">دسترسی سریع با شناسه</CardTitle>
                  <CardDescription>
                    اگر شناسه‌ی یک شمارش را دارید مستقیماً باز کنید.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="m-id">شناسه انبارگردانی</Label>
                    <Input
                      id="m-id"
                      value={manualId}
                      onChange={(e) => setManualId(e.target.value)}
                      placeholder="count_abc123"
                    />
                  </div>
                  <Link
                    href={
                      manualId.trim()
                        ? `/admin/inventory-count/${encodeURIComponent(manualId.trim())}`
                        : "#"
                    }
                    className="inline-block"
                  >
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={!manualId.trim()}
                      className="w-full"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      رفتن به جزئیات
                    </Button>
                  </Link>
                  <QuickVerifyButton id={manualId.trim()} />
                </CardContent>
              </Card>
            </div>
          )}

          <Dialog open={cycleOpen} onOpenChange={setCycleOpen}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base font-bold">
                  <Sparkles className="size-4 text-primary" />
                  شروع شمارش چرخشی خودکار
                </DialogTitle>
                <DialogDescription className="text-xs">
                  سیستم قفسه‌هایی که دیرتر شمرده شده‌اند را به‌صورت خودکار انتخاب و جلسه‌های شمارش `OPEN` می‌سازد.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCycleSubmit} className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <Label htmlFor="cycle-wh">انبار هدف</Label>
                  <Select value={cycleWarehouseId} onValueChange={setCycleWarehouseId}>
                    <SelectTrigger id="cycle-wh" className="w-full">
                      <SelectValue placeholder="همه انبارهای مجاز" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">همه انبارهای مجاز</SelectItem>
                      {warehouses.map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.name} ({w.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="cycle-cnt">تعداد قفسه (۱ تا ۵۰)</Label>
                    <Input
                      id="cycle-cnt"
                      type="number"
                      min={1}
                      max={50}
                      value={cycleCount}
                      onChange={(e) => setCycleCount(e.target.value)}
                      dir="ltr"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cycle-days">معافیت شمارش اخیر (روز)</Label>
                    <Input
                      id="cycle-days"
                      type="number"
                      min={1}
                      max={90}
                      value={cycleExcludeDays}
                      onChange={(e) => setCycleExcludeDays(e.target.value)}
                      dir="ltr"
                    />
                  </div>
                </div>
                {cycleError && (
                  <Alert variant={cycleError.isReadOnly ? "default" : "destructive"}>
                    {cycleError.isReadOnly ? <Lock className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                    <AlertDescription className="text-xs">
                      {cycleError.isReadOnly
                        ? `${cycleError.text} — حالت پیش‌نمایش فقط‌خواندنی است؛ برای ساخت واقعی جلسات شمارش چرخشی از محیط عملیاتی استفاده کنید.`
                        : cycleError.text}
                    </AlertDescription>
                  </Alert>
                )}
                <DialogFooter className="gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setCycleOpen(false)}>
                    انصراف
                  </Button>
                  <Button type="submit" size="sm" disabled={cycleMut.isPending}>
                    {cycleMut.isPending ? "در حال انتخاب قفسه‌ها..." : "ایجاد جلسات شمارش چرخشی"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
    </div>
  );
}

// دکمه‌ی بررسی وجود یک شمارش (GET /inventory-count/:id) — طبق بخش ۶.۹
function QuickVerifyButton({ id }: { id: string }) {
  const { toast } = useToast();
  const [verifyError, setVerifyError] = React.useState<string | null>(null);
  const q = useQuery({
    queryKey: ["inventory-count", "verify", id],
    queryFn: () => getInventoryCount(id),
    enabled: false,
    retry: false,
  });

  React.useEffect(() => {
    setVerifyError(null);
  }, [id]);

  const handleVerify = async () => {
    if (!id) return;
    setVerifyError(null);
    const res = await q.refetch();
    const data = res.data;
    if (res.isError || !data) {
      const msg =
        res.error instanceof ApiException
          ? res.error.message
          : "انبارگردانی با این شناسه یافت نشد.";
      setVerifyError(msg);
      toast({
        title: "انبارگردانی پیدا نشد",
        description: msg,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "انبارگردانی پیدا شد",
      description: `موقعیت: ${data.location?.name ?? data.locationId ?? "—"}${
        data.status ? ` — وضعیت: ${data.status}` : ""
      }`,
    });
  };

  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant="ghost"
        disabled={!id || q.isFetching}
        onClick={handleVerify}
      >
        {q.isFetching ? (
          <LoadingState className="py-0" label="" />
        ) : (
          "بررسی وجود"
        )}
      </Button>
      {verifyError ? (
        <p className="text-center text-xs text-destructive">{verifyError}</p>
      ) : null}
    </div>
  );
}
