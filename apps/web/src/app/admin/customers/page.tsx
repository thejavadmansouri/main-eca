"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Building2,
  Download,
  ExternalLink,
  Eye,
  LayoutGrid,
  MapPin,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Table as TableIcon,
  Truck,
  User,
  Users,
  Wrench,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PageHeader } from "@/components/page-header";
import { CustomerCategoryBadge } from "@/components/customer-category-badge";
import { DataTablePagination } from "@/components/data-table-pagination";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";

import {
  deactivateCustomer,
  getCustomersHubStats,
  getSuppliers,
  searchCustomersPaged,
  type CustomerSort,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { unitLabel } from "@/lib/currency";
import { faDate, money, toFa } from "@/lib/format";
import { balanceTextClass } from "@/components/finance-badges";
import { useAuthStore } from "@/lib/auth-store";
import type { Customer, Supplier } from "@/lib/types";
import { SUPPLIER_PAY_METHOD_LABELS } from "@/lib/types";
import { cn } from "@/lib/utils";

import { CustomerDossierDialog } from "@/components/wood/customer-dossier-dialog";
import { ContactPhoneDisplay } from "./_components/contact-phone-display";
import { UnifiedCreateDialog, type PartyType } from "./_components/unified-create-dialog";
import { EditSupplierDialog } from "./_components/edit-supplier-dialog";

export type ContactTab = "RETAIL" | "WHOLESALE" | "SUPPLIER";
export type ViewMode = "KANBAN" | "TABLE";

const SORTS: { key: CustomerSort; label: string }[] = [
  { key: "dueDesc", label: "بیشترین بدهی" },
  { key: "name", label: "نام" },
  { key: "newest", label: "جدیدترین" },
  { key: "dueAsc", label: "کمترین بدهی" },
];

const PAGE_SIZE = 50;

export default function CustomersAndContactsHubPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const canManage = useAuthStore((s) => s.hasRole("ADMIN", "MANAGER"));

  // تب فعال
  const [activeTab, setActiveTab] = React.useState<ContactTab>("RETAIL");

  // حالت نمایش (کانبان اودو در برابر جدول نکست ای‌آرپی)
  const [viewMode, setViewMode] = React.useState<ViewMode>("KANBAN");

  // بازیابی حالت نمایش از حافظه مرورگر
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem("kardo:contact-view-mode") as ViewMode | null;
      if (saved === "KANBAN" || saved === "TABLE") setViewMode(saved);
    } catch {}
  }, []);

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem("kardo:contact-view-mode", mode);
    } catch {}
  };

  // فیلترها و جستجو
  const [q, setQ] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [sortBy, setSortBy] = React.useState<CustomerSort>("dueDesc");
  const [onlyDebtors, setOnlyDebtors] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [supplierPayFilter, setSupplierPayFilter] = React.useState<string>("ALL");

  // دیالوگ‌ها
  const [showCreate, setShowCreate] = React.useState(false);
  const [createInitialType, setCreateInitialType] = React.useState<PartyType>("RETAIL");
  const [dossierCustomer, setDossierCustomer] = React.useState<Customer | null>(null);
  const [editingSupplier, setEditingSupplier] = React.useState<Supplier | null>(null);
  const [deactivatingCustomer, setDeactivatingCustomer] = React.useState<Customer | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  // ریست صفحه با تغییر فیلتر
  React.useEffect(() => {
    setPage(1);
  }, [debounced, sortBy, onlyDebtors, activeTab, supplierPayFilter]);

  // آمار KPI کل پایگاه‌داده برای کارت‌های بالای صفحه
  const hubStatsQ = useQuery({
    queryKey: ["customers-hub-stats"],
    queryFn: getCustomersHubStats,
  });

  // ۱ و ۲. کوئری مشتریان با تفکیک سرورساید عادی / عمده
  const customersListQ = useQuery({
    queryKey: ["customers", activeTab, debounced, sortBy, onlyDebtors, page],
    queryFn: () =>
      searchCustomersPaged({
        q: debounced,
        page,
        pageSize: PAGE_SIZE,
        sortBy,
        onlyDebtors: onlyDebtors || undefined,
        segment: activeTab === "WHOLESALE" ? "WHOLESALE" : "RETAIL",
      }),
    enabled: activeTab === "RETAIL" || activeTab === "WHOLESALE",
    placeholderData: keepPreviousData,
  });

  // ۳. کوئری تأمین‌کنندگان
  const suppliersQ = useQuery({
    queryKey: ["suppliers"],
    queryFn: getSuppliers,
    enabled: canManage,
  });

  const customers = customersListQ.data?.data ?? [];
  const meta = customersListQ.data?.meta;

  // تأمین‌کنندگان فیلترشده
  const filteredSuppliers = React.useMemo(() => {
    let list = suppliersQ.data ?? [];
    if (debounced) {
      const lower = debounced.toLowerCase();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(lower) ||
          s.contactName?.toLowerCase().includes(lower) ||
          s.phone?.includes(debounced)
      );
    }
    if (supplierPayFilter !== "ALL") {
      list = list.filter((s) => s.preferredPayMethod === supplierPayFilter);
    }
    return list;
  }, [suppliersQ.data, debounced, supplierPayFilter]);

  // آمار کارت‌های بالای صفحه (Odoo Smart KPI Cards) از سرور
  const stats = React.useMemo(() => {
    return {
      retailCount: hubStatsQ.data?.retailCount ?? 0,
      retailDebt: hubStatsQ.data?.retailDebt ?? 0,
      wholesaleCount: hubStatsQ.data?.wholesaleCount ?? 0,
      wholesaleCredit: hubStatsQ.data?.wholesaleCredit ?? 0,
      suppliersCount: (suppliersQ.data ?? []).length,
    };
  }, [hubStatsQ.data, suppliersQ.data]);

  // میوتیشن‌های تغییر وضعیت
  const doDeactivateCustomer = useMutation({
    mutationFn: (id: string) => deactivateCustomer(id),
    onSuccess: (c) => {
      toast.success(`مشتری «${c.fullName}» غیرفعال شد.`);
      setDeactivatingCustomer(null);
      qc.invalidateQueries({ queryKey: ["customers"] });
      qc.invalidateQueries({ queryKey: ["customers-hub-stats"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiException ? e.message : "خطا در غیرفعال‌سازی"),
  });

  const openNewPartyDialog = (type: PartyType) => {
    setCreateInitialType(type);
    setShowCreate(true);
  };

  // خروجی اکسل/CSV ساده
  const handleExportCsv = () => {
    let csvContent = "data:text/csv;charset=utf-8,\uFEFF";
    if (activeTab === "RETAIL" || activeTab === "WHOLESALE") {
      csvContent += "شناسه,نام کامل,تلفن,دسته,بدهی ریال,سقف اعتبار ریال\n";
      customers.forEach((c) => {
        const ph = c.phones?.[0]?.phone ?? "";
        csvContent += `"${c.id}","${c.fullName}","${ph}","${c.category?.name || ""}","${c.summary?.totalDue || 0}","${c.creditLimit || 0}"\n`;
      });
    } else {
      csvContent += "شناسه,نام تأمین‌کننده,رابط,تلفن,مهلت پرداخت روز,روش تسویه\n";
      filteredSuppliers.forEach((s) => {
        csvContent += `"${s.id}","${s.name}","${s.contactName || ""}","${s.phone || ""}","${s.creditDays || 0}","${s.preferredPayMethod || ""}"\n`;
      });
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `kardo-${activeTab.toLowerCase()}-contacts.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("فایل خروجی اکسل با موفقیت دانلود شد.");
  };

  return (
    <div className="flex flex-col gap-4 bg-background outline-none pb-12" dir="rtl">
      <PageHeader
        title="مشتریان، همکاران و طرف‌های تجاری"
        description="مدیریت یکپارچه مشتریان عادی، خریداران عمده و تأمین‌کنندگان متریال کاردو"
        icon={Users}
        onExportExcel={handleExportCsv}
        onRefresh={() => {
          hubStatsQ.refetch();
          customersListQ.refetch();
          if (canManage) suppliersQ.refetch();
        }}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-[10px] border bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => handleViewModeChange("KANBAN")}
                title="نمای کارتی"
                className={cn(
                  "flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-xs font-bold transition-all cursor-pointer",
                  viewMode === "KANBAN"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutGrid className="size-3.5" />
                <span className="hidden md:inline">کارتی</span>
              </button>
              <button
                type="button"
                onClick={() => handleViewModeChange("TABLE")}
                title="نمای جدولی"
                className={cn(
                  "flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-xs font-bold transition-all cursor-pointer",
                  viewMode === "TABLE"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <TableIcon className="size-3.5" />
                <span className="hidden md:inline">جدولی</span>
              </button>
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="h-8 gap-1.5 bg-primary text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90">
                  <Plus className="size-3.5" />
                  <span>ثبت طرف‌حساب جدید</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={() => openNewPartyDialog("RETAIL")} className="text-xs font-medium gap-2 cursor-pointer">
                  <User className="size-4 text-primary" />
                  <span>ثبت مشتری جدید (خرد)</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openNewPartyDialog("WHOLESALE")} className="text-xs font-medium gap-2 cursor-pointer">
                  <Building2 className="size-4 text-sky-600" />
                  <span>ثبت مشتری عمده / همکار</span>
                </DropdownMenuItem>
                {canManage && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => openNewPartyDialog("SUPPLIER")} className="text-xs font-medium gap-2 cursor-pointer">
                      <Truck className="size-4 text-amber-600" />
                      <span>ثبت تأمین‌کننده متریال</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      <div>
        {/* ═════════════════════════ ۲. کارت‌های آماری سرآمد هوشمند ═════════════════════════ */}
        <div className={cn("grid grid-cols-2 gap-2.5", canManage ? "md:grid-cols-3" : "md:grid-cols-2")}>
          {/* کارت ۱: مشتریان عادی */}
          <div
            onClick={() => setActiveTab("RETAIL")}
            className={cn(
              "flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer select-none",
              activeTab === "RETAIL"
                ? "bg-blue-50/90 dark:bg-blue-950/40 border-blue-500 ring-2 ring-blue-400/60 shadow-sm"
                : "bg-card hover:bg-blue-50/30 dark:hover:bg-blue-950/20 border-border/70 hover:border-blue-300"
            )}
          >
            <div className="size-9 rounded-lg bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <User className="size-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-blue-900 dark:text-blue-200">۱. مشتریان عادی</span>
                <span className={cn(
                  "text-xs font-black tabular-nums px-1.5 py-0.2 rounded-full",
                  activeTab === "RETAIL" ? "bg-blue-600 text-white" : "bg-muted text-foreground"
                )}>
                  {toFa(stats.retailCount)}
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground truncate pt-0.5">
                مانده بدهی: <span className="font-bold text-foreground">{toFa(money(stats.retailDebt))} {unitLabel()}</span>
              </p>
            </div>
          </div>

          {/* کارت ۲: مشتریان عمده */}
          <div
            onClick={() => setActiveTab("WHOLESALE")}
            className={cn(
              "flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer select-none",
              activeTab === "WHOLESALE"
                ? "bg-sky-50/90 dark:bg-sky-950/40 border-sky-500 ring-2 ring-sky-400/60 shadow-sm"
                : "bg-card hover:bg-sky-50/30 dark:hover:bg-sky-950/20 border-border/70 hover:border-sky-300"
            )}
          >
            <div className="size-9 rounded-lg bg-sky-100 dark:bg-sky-900/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Building2 className="size-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-sky-900 dark:text-sky-200">۲. مشتریان عمده و همکاران</span>
                <span className={cn(
                  "text-xs font-black tabular-nums px-1.5 py-0.2 rounded-full",
                  activeTab === "WHOLESALE" ? "bg-sky-600 text-white" : "bg-muted text-foreground"
                )}>
                  {toFa(stats.wholesaleCount)}
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground truncate pt-0.5">
                اعتبار همکار: <span className="font-bold text-sky-700 dark:text-sky-400">{toFa(money(stats.wholesaleCredit))} {unitLabel()}</span>
              </p>
            </div>
          </div>

          {/* کارت ۴: تأمین‌کنندگان */}
          {canManage && (
            <div
              onClick={() => setActiveTab("SUPPLIER")}
              className={cn(
                "flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer select-none",
                activeTab === "SUPPLIER"
                  ? "bg-amber-50/90 dark:bg-amber-950/40 border-amber-500 ring-2 ring-amber-400/60 shadow-sm"
                  : "bg-card hover:bg-amber-50/30 dark:hover:bg-amber-950/20 border-border/70 hover:border-amber-300"
              )}
            >
              <div className="size-9 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Truck className="size-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200">۳. تأمین‌کنندگان متریال</span>
                  <span className={cn(
                    "text-xs font-black tabular-nums px-1.5 py-0.2 rounded-full",
                    activeTab === "SUPPLIER" ? "bg-amber-600 text-white" : "bg-muted text-foreground"
                  )}>
                    {toFa(stats.suppliersCount)}
                  </span>
                </div>
                <p className="text-[10px] text-muted-foreground truncate pt-0.5">
                  تأمین چوب و یراق: <span className="font-bold text-amber-700 dark:text-amber-400">طرف‌حساب رسمی</span>
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ═════════════════════════ ۳. نوار ابزار فیلتر و جستجو ═════════════════════════ */}
      <div className="border-b bg-card/60 px-4 py-2 sm:px-6">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">بخش فعال:</span>
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-bold",
                activeTab === "RETAIL" && "border-blue-500/40 text-blue-700 dark:text-blue-300 bg-blue-50/50 dark:bg-blue-950/30",
                activeTab === "WHOLESALE" && "border-sky-500/40 text-sky-700 dark:text-sky-300 bg-sky-50/50 dark:bg-sky-950/30",
                activeTab === "SUPPLIER" && "border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-50/50 dark:bg-amber-950/30"
              )}
            >
              {activeTab === "RETAIL" && `مشتریان عادی (${toFa(meta?.total ?? customers.length)})`}
              {activeTab === "WHOLESALE" && `مشتریان عمده و همکاران (${toFa(meta?.total ?? customers.length)})`}
              {canManage && activeTab === "SUPPLIER" && `تأمین‌کنندگان (${toFa(filteredSuppliers.length)})`}
            </Badge>
          </div>

          {/* ابزارهای فیلتر و جستجو */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative min-w-48 sm:min-w-64 flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="جستجو در نام، شماره تماس، کد ملی یا سمت..."
                className="h-8 ps-9 text-xs bg-background"
              />
            </div>

            {/* فیلترهای اختصاصی بر اساس تب */}
            {(activeTab === "RETAIL" || activeTab === "WHOLESALE") && (
              <>
                <button
                  type="button"
                  aria-pressed={onlyDebtors}
                  onClick={() => setOnlyDebtors((v) => !v)}
                  className={cn(
                    "h-8 px-2.5 rounded-md border text-xs font-medium transition-all whitespace-nowrap",
                    onlyDebtors
                      ? "border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/40"
                      : "bg-background text-muted-foreground hover:text-foreground"
                  )}
                >
                  فقط بدهکاران
                </button>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as CustomerSort)}
                  className="h-8 rounded-md border bg-background px-2 text-xs font-medium text-foreground"
                >
                  {SORTS.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </>
            )}

            {canManage && activeTab === "SUPPLIER" && (
              <select
                value={supplierPayFilter}
                onChange={(e) => setSupplierPayFilter(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs font-medium text-foreground"
              >
                <option value="ALL">همه روش‌های تسویه</option>
                <option value="CHEQUE">تسویه چکی</option>
                <option value="CASH">تسویه نقدی</option>
                <option value="BANK_TRANSFER">حواله بانکی</option>
              </select>
            )}
          </div>
        </div>
      </div>

      {/* ═════════════════════════ ۴. بدنه محتوای تب‌ها (کانبان یا جدول) ═════════════════════════ */}
      <div className="flex-1 p-4 sm:p-6 max-w-7xl mx-auto w-full">
        {/* ۱. تب مشتریان عادی */}
        {activeTab === "RETAIL" && (
          <div className="space-y-4">
            {customersListQ.isLoading ? (
              <LoadingState label="در حال بارگذاری مشتریان عادی..." />
            ) : customersListQ.isError ? (
              <ErrorState
                message="خطا در بارگذاری فهرست مشتریان"
                onRetry={() => customersListQ.refetch()}
              />
            ) : customers.length === 0 ? (
              <EmptyState
                title="مشتری عادی یافت نشد"
                description="عبارت جستجو را تغییر دهید یا با کلیک بر روی دکمه ثبت طرف‌حساب، مشتری جدید اضافه کنید."
                action={
                  <Button size="sm" onClick={() => openNewPartyDialog("RETAIL")} className="text-xs font-bold gap-1.5">
                    <Plus className="size-3.5" />
                    ثبت مشتری عادی جدید
                  </Button>
                }
              />
            ) : viewMode === "KANBAN" ? (
              /* نمای کانبان کارتی (Odoo Style) */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {customers.map((c) => {
                  const phone = c.phones?.[0]?.phone;
                  const extraPhones = Math.max(0, (c.phones?.length ?? 0) - 1);
                  const due = c.summary?.totalDue || 0;
                  return (
                    <div
                      key={c.id}
                      className="group relative rounded-xl border border-border/70 bg-card p-3.5 transition-all hover:border-primary/40 hover:shadow-xs flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="size-9 rounded-full bg-primary/10 text-primary font-black text-xs flex items-center justify-center shrink-0 ring-1 ring-primary/20">
                              {c.fullName.charAt(0)}
                            </div>
                            <div>
                              <Link
                                href={`/admin/customers/${c.id}`}
                                className="text-xs font-bold text-foreground hover:text-primary transition-colors block"
                              >
                                {c.fullName}
                              </Link>
                              <div className="mt-0.5">
                                <ContactPhoneDisplay phone={phone} extraCount={extraPhones} compact />
                              </div>
                            </div>
                          </div>

                          {c.category ? (
                            <CustomerCategoryBadge category={c.category} />
                          ) : (
                            <span className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded">
                              عادی
                            </span>
                          )}
                        </div>

                        {c.address && (
                          <p className="text-[11px] text-muted-foreground/80 truncate mt-2 flex items-center gap-1">
                            <MapPin className="size-3 shrink-0 text-muted-foreground/60" />
                            <span>{c.address}</span>
                          </p>
                        )}
                        {c.createdAt && (
                          <p className="text-[10px] text-muted-foreground mt-1">
                            ثبت: <span className="font-mono">{faDate(c.createdAt)}</span>
                          </p>
                        )}
                      </div>

                      <div className="mt-3 pt-2.5 border-t flex items-center justify-between text-xs">
                        <div>
                          <span className="text-[10px] text-muted-foreground block">مانده بدهی:</span>
                          <span className={cn("font-bold text-xs tabular-nums", due > 0 ? "text-amber-600" : "text-foreground")}>
                            {toFa(money(due))} {unitLabel()}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-[11px] font-bold text-primary hover:bg-primary/10 gap-1"
                          >
                            <Link href={`/admin/customers/${c.id}`}>
                              <ExternalLink className="size-3" />
                              پرونده کامل
                            </Link>
                          </Button>

                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDossierCustomer(c)}
                            title="خلاصه سریع ۳۶۰°"
                            className="size-7 text-muted-foreground hover:text-foreground"
                          >
                            <Eye className="size-3.5" />
                          </Button>

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="size-7">
                                <MoreVertical className="size-3.5" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem asChild className="text-xs">
                                <Link href={`/admin/customers/${c.id}`}>
                                  پرونده کامل و گردش حساب
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => setDossierCustomer(c)} className="text-xs">
                                پیش‌نمایش سریع پرونده
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => {
                                  if (phone) window.open(`tel:${phone}`);
                                  else toast.error("شماره‌ای ثبت نشده است.");
                                }}
                                className="text-xs"
                              >
                                تماس تلفنی مستقیم
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setDeactivatingCustomer(c)}
                                className="text-xs text-destructive focus:text-destructive"
                              >
                                غیرفعال‌سازی مشتری
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* نمای جدولی (ERPNext Table View) */
              <div className="rounded-xl border bg-card overflow-hidden shadow-2xs">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12 text-center">ردیف</TableHead>
                      <TableHead>نام مشتری</TableHead>
                      <TableHead>تلفن همراه</TableHead>
                      <TableHead>دسته‌بندی</TableHead>
                      <TableHead>سقف اعتبار</TableHead>
                      <TableHead className="text-end">مانده بدهی ({unitLabel()})</TableHead>
                      <TableHead className="w-40 text-center">عملیات</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customers.map((c, idx) => (
                      <TableRow key={c.id} className="hover:bg-muted/40">
                        <TableCell className="text-center tabular-nums text-xs text-muted-foreground">
                          {toFa((page - 1) * PAGE_SIZE + idx + 1)}
                        </TableCell>
                        <TableCell className="font-bold text-xs text-foreground">
                          <Link
                            href={`/admin/customers/${c.id}`}
                            className="hover:text-primary transition-colors"
                          >
                            {c.fullName}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <ContactPhoneDisplay
                            phone={c.phones?.[0]?.phone}
                            extraCount={Math.max(0, (c.phones?.length ?? 0) - 1)}
                          />
                        </TableCell>
                        <TableCell>
                          {c.category ? <CustomerCategoryBadge category={c.category} /> : "—"}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-muted-foreground">
                          {c.creditLimit ? `${toFa(money(c.creditLimit))} ${unitLabel()}` : "بدون سقف"}
                        </TableCell>
                        <TableCell className={cn("text-end font-bold text-xs tabular-nums", balanceTextClass(c.summary?.totalDue || 0))}>
                          {toFa(money(c.summary?.totalDue || 0))}
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="inline-flex items-center justify-center gap-1">
                            <Button
                              asChild
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs font-semibold text-primary"
                            >
                              <Link href={`/admin/customers/${c.id}`}>پرونده</Link>
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDossierCustomer(c)}
                              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                            >
                              خلاصه
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {meta && meta.total > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
                <p className="text-xs text-muted-foreground tabular-nums">
                  نمایش {toFa((meta.page - 1) * meta.pageSize + 1)} تا{" "}
                  {toFa(Math.min(meta.page * meta.pageSize, meta.total))} از{" "}
                  {toFa(meta.total)} مورد
                </p>
                <DataTablePagination
                  page={meta.page}
                  totalPages={meta.pageCount}
                  onChange={setPage}
                  className="mt-0"
                />
              </div>
            )}
          </div>
        )}

        {/* ۲. تب مشتریان عمده و همکاران */}
        {activeTab === "WHOLESALE" && (
          <div className="space-y-4">
            {customersListQ.isLoading ? (
              <LoadingState label="در حال بارگذاری مشتریان عمده و همکاران..." />
            ) : customersListQ.isError ? (
              <ErrorState
                message="خطا در بارگذاری فهرست مشتریان عمده"
                onRetry={() => customersListQ.refetch()}
              />
            ) : customers.length === 0 ? (
              <EmptyState
                title="مشتری عمده‌ای یافت نشد"
                description="مشتریان عمده شامل شرکت‌ها، دفاتر دکوراسیون و معماران همکار هستند."
                action={
                  <Button
                    size="sm"
                    onClick={() => openNewPartyDialog("WHOLESALE")}
                    className="bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs gap-1.5"
                  >
                    <Plus className="size-3.5" />
                    ثبت مشتری عمده / همکار جدید
                  </Button>
                }
              />
            ) : viewMode === "KANBAN" ? (
              /* نمای کانبان مشتریان عمده */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {customers.map((c) => {
                  const phone = c.phones?.[0]?.phone;
                  const extraPhones = Math.max(0, (c.phones?.length ?? 0) - 1);
                  return (
                    <div
                      key={c.id}
                      className="group relative rounded-xl border border-sky-200/80 dark:border-sky-800/80 bg-card p-3.5 transition-all hover:border-sky-400 hover:shadow-xs flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="size-9 rounded-lg bg-sky-100 dark:bg-sky-900/40 text-sky-600 font-black text-xs flex items-center justify-center shrink-0 ring-1 ring-sky-300">
                              <Building2 className="size-4" />
                            </div>
                            <div>
                              <Link
                                href={`/admin/customers/${c.id}`}
                                className="text-xs font-black text-foreground hover:text-sky-600 transition-colors block"
                              >
                                {c.fullName}
                              </Link>
                              <div className="mt-0.5">
                                <ContactPhoneDisplay phone={phone} extraCount={extraPhones} compact />
                              </div>
                            </div>
                          </div>

                          <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-300 text-[10px]">
                            همکار تجاری
                          </Badge>
                        </div>

                        <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px] bg-sky-50/50 dark:bg-sky-950/20 p-2 rounded-lg border border-sky-100 dark:border-sky-900/40">
                          <div>
                            <span className="text-muted-foreground block text-[10px]">سقف اعتبار:</span>
                            <span className="font-bold text-sky-700 dark:text-sky-300">
                              {c.creditLimit ? `${toFa(money(c.creditLimit))} ${unitLabel()}` : "نامحدود"}
                            </span>
                          </div>
                          <div>
                            <span className="text-muted-foreground block text-[10px]">مهلت چک:</span>
                            <span className="font-bold text-foreground">
                              {c.creditDays ? `${toFa(c.creditDays)} روز` : "نقدی"}
                            </span>
                          </div>
                        </div>
                        {c.createdAt && (
                          <p className="text-[10px] text-muted-foreground mt-1">
                            ثبت: <span className="font-mono">{faDate(c.createdAt)}</span>
                          </p>
                        )}
                      </div>

                      <div className="mt-3 pt-2.5 border-t flex items-center justify-between text-xs">
                        <div>
                          <span className="text-[10px] text-muted-foreground block">بدهی حساب‌باز:</span>
                          <span className="font-bold text-xs text-foreground tabular-nums">
                            {toFa(money(c.summary?.totalDue || 0))} {unitLabel()}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2.5 text-xs font-bold text-sky-600 hover:bg-sky-50 gap-1"
                          >
                            <Link href={`/admin/customers/${c.id}`}>
                              <ExternalLink className="size-3" />
                              پرونده کامل
                            </Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDossierCustomer(c)}
                            title="خلاصه سریع"
                            className="size-7 text-muted-foreground hover:text-foreground"
                          >
                            <Eye className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* جدول عمده */
              <div className="rounded-xl border bg-card overflow-hidden shadow-2xs">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12 text-center">ردیف</TableHead>
                      <TableHead>نام شرکت / کارفرما</TableHead>
                      <TableHead>شماره تماس</TableHead>
                      <TableHead>سقف اعتبار همکار</TableHead>
                      <TableHead>مهلت پرداخت</TableHead>
                      <TableHead className="text-end">مانده بدهی ({unitLabel()})</TableHead>
                      <TableHead className="w-40 text-center">عملیات</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customers.map((c, idx) => (
                      <TableRow key={c.id} className="hover:bg-muted/40">
                        <TableCell className="text-center tabular-nums text-xs text-muted-foreground">
                          {toFa((page - 1) * PAGE_SIZE + idx + 1)}
                        </TableCell>
                        <TableCell className="font-bold text-xs text-foreground">
                          <Link
                            href={`/admin/customers/${c.id}`}
                            className="hover:text-sky-600 transition-colors"
                          >
                            {c.fullName}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <ContactPhoneDisplay
                            phone={c.phones?.[0]?.phone}
                            extraCount={Math.max(0, (c.phones?.length ?? 0) - 1)}
                          />
                        </TableCell>
                        <TableCell className="text-xs font-bold text-sky-700 tabular-nums">
                          {c.creditLimit ? `${toFa(money(c.creditLimit))} ${unitLabel()}` : "—"}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-muted-foreground">
                          {c.creditDays ? `${toFa(c.creditDays)} روز` : "نقدی"}
                        </TableCell>
                        <TableCell className={cn("text-end font-bold text-xs tabular-nums", balanceTextClass(c.summary?.totalDue || 0))}>
                          {toFa(money(c.summary?.totalDue || 0))}
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="inline-flex items-center justify-center gap-1">
                            <Button
                              asChild
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs font-semibold text-sky-600"
                            >
                              <Link href={`/admin/customers/${c.id}`}>پرونده</Link>
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDossierCustomer(c)}
                              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                            >
                              خلاصه
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {meta && meta.total > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
                <p className="text-xs text-muted-foreground tabular-nums">
                  نمایش {toFa((meta.page - 1) * meta.pageSize + 1)} تا{" "}
                  {toFa(Math.min(meta.page * meta.pageSize, meta.total))} از{" "}
                  {toFa(meta.total)} مورد
                </p>
                <DataTablePagination
                  page={meta.page}
                  totalPages={meta.pageCount}
                  onChange={setPage}
                  className="mt-0"
                />
              </div>
            )}
          </div>
        )}

        {/* ۴. تب تأمین‌کنندگان */}
        {canManage && activeTab === "SUPPLIER" && (
          <div className="space-y-4">
            {suppliersQ.isLoading ? (
              <LoadingState label="در حال بارگذاری تأمین‌کنندگان..." />
            ) : suppliersQ.isError ? (
              <ErrorState
                message="خطا در بارگذاری فهرست تأمین‌کنندگان"
                onRetry={() => suppliersQ.refetch()}
              />
            ) : filteredSuppliers.length === 0 ? (
              <EmptyState
                title="تأمین‌کننده‌ای یافت نشد"
                description="تأمین‌کنندگان چوب، ورق، روکش، چسب و یراق‌آلات را از دکمه ثبت طرف‌حساب جدید اضافه کنید."
                action={
                  <Button
                    size="sm"
                    onClick={() => openNewPartyDialog("SUPPLIER")}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs gap-1.5"
                  >
                    <Plus className="size-3.5" />
                    ثبت تأمین‌کننده جدید
                  </Button>
                }
              />
            ) : viewMode === "KANBAN" ? (
              /* کارت‌های تأمین‌کنندگان */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredSuppliers.map((s) => (
                  <div
                    key={s.id}
                    className="group relative rounded-xl border border-amber-200/80 dark:border-amber-800/80 bg-card p-3.5 transition-all hover:border-amber-400 hover:shadow-xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="size-9 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-700 font-black text-xs flex items-center justify-center shrink-0 ring-1 ring-amber-300">
                            <Truck className="size-4" />
                          </div>
                          <div>
                            <Link
                              href={`/admin/suppliers/${s.id}`}
                              className="text-xs font-black text-foreground hover:text-amber-700 transition-colors block"
                            >
                              {s.name}
                            </Link>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              رابط: <span className="font-semibold text-foreground">{s.contactName || "—"}</span>
                            </p>
                          </div>
                        </div>

                        <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-300 text-[10px]">
                          {s.preferredPayMethod
                            ? SUPPLIER_PAY_METHOD_LABELS[s.preferredPayMethod]
                            : "تسویه عادی"}
                        </Badge>
                      </div>

                      <div className="mt-2.5 space-y-1 text-[11px] bg-amber-50/40 dark:bg-amber-950/20 p-2 rounded-lg">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">شماره تماس:</span>
                          <ContactPhoneDisplay phone={s.phone} compact />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">مهلت پرداخت:</span>
                          <span className="font-bold text-amber-800 dark:text-amber-300">
                            {s.creditDays ? `${toFa(s.creditDays)} روز` : "نقدی"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 pt-2.5 border-t flex items-center justify-between">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingSupplier(s)}
                        className="h-7 px-2.5 text-xs font-bold text-amber-700 hover:bg-amber-50 gap-1"
                      >
                        <Wrench className="size-3" />
                        ویرایش شرایط و حساب
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => router.push(`/admin/suppliers/${s.id}`)}
                        className="h-7 text-xs text-muted-foreground hover:text-foreground"
                      >
                        سوابق خرید
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* جدول تأمین‌کنندگان */
              <div className="rounded-xl border bg-card overflow-hidden shadow-2xs">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12 text-center">ردیف</TableHead>
                      <TableHead>نام شرکت / تأمین‌کننده</TableHead>
                      <TableHead>مسئول فروش</TableHead>
                      <TableHead>شماره تماس</TableHead>
                      <TableHead>مهلت پرداخت</TableHead>
                      <TableHead>روش تسویه</TableHead>
                      <TableHead className="w-40 text-center">عملیات</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredSuppliers.map((s, idx) => (
                      <TableRow key={s.id} className="hover:bg-muted/40">
                        <TableCell className="text-center tabular-nums text-xs text-muted-foreground">
                          {toFa(idx + 1)}
                        </TableCell>
                        <TableCell className="font-bold text-xs text-foreground">
                          <Link
                            href={`/admin/suppliers/${s.id}`}
                            className="hover:text-amber-700 transition-colors"
                          >
                            {s.name}
                          </Link>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {s.contactName || "—"}
                        </TableCell>
                        <TableCell>
                          <ContactPhoneDisplay phone={s.phone} />
                        </TableCell>
                        <TableCell className="text-xs tabular-nums font-bold text-amber-700">
                          {s.creditDays ? `${toFa(s.creditDays)} روز` : "نقدی"}
                        </TableCell>
                        <TableCell className="text-xs">
                          {s.preferredPayMethod ? SUPPLIER_PAY_METHOD_LABELS[s.preferredPayMethod] : "عادی"}
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="inline-flex items-center justify-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingSupplier(s)}
                              className="h-7 px-2 text-xs font-semibold text-amber-700"
                            >
                              ویرایش
                            </Button>
                            <Button
                              asChild
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                            >
                              <Link href={`/admin/suppliers/${s.id}`}>سوابق</Link>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ═════════════════════════ ۵. دیالوگ‌های یکپارچه ═════════════════════════ */}
      {/* ۱. دیالوگ ثبت طرف‌حساب جدید (۴گانه) */}
      <UnifiedCreateDialog
        open={showCreate}
        initialType={createInitialType}
        onOpenChange={setShowCreate}
        onSuccess={() => {
          hubStatsQ.refetch();
          customersListQ.refetch();
          if (canManage) suppliersQ.refetch();
        }}
      />

      {/* ۲. پرونده ۳۶۰ درجه کارفرما */}
      {dossierCustomer && (
        <CustomerDossierDialog
          customerId={dossierCustomer.id}
          open={!!dossierCustomer}
          onClose={() => setDossierCustomer(null)}
        />
      )}

      {/* ۴. دیالوگ ویرایش تأمین‌کننده */}
      <EditSupplierDialog
        supplier={editingSupplier}
        open={!!editingSupplier}
        onOpenChange={(v) => !v && setEditingSupplier(null)}
      />

      {/* ۵. دیالوگ تأیید غیرفعال‌سازی مشتری */}
      <ConfirmDialog
        open={!!deactivatingCustomer}
        title="غیرفعال کردن مشتری"
        description={`«${deactivatingCustomer?.fullName}» دیگر در فهرست‌ها نمی‌آید. سوابق سفارشات و گردش حساب او حفظ می‌شود.`}
        confirmText="غیرفعال کن"
        destructive
        loading={doDeactivateCustomer.isPending}
        onConfirm={() => deactivatingCustomer && doDeactivateCustomer.mutate(deactivatingCustomer.id)}
        onOpenChange={(v) => !v && setDeactivatingCustomer(null)}
      />
    </div>
  );
}
