"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  ClipboardList,
  AlertCircle,
  Plus,
  CheckCircle2,
  PlayCircle,
  Mic,
} from "lucide-react";

import {
  addInventoryCountItem,
  applyInventoryCount,
  finishInventoryCount,
  getCategories,
  getInventoryCount,
} from "@/lib/api";
import { useKardoDesignMode } from "@/components/design-preview/use-kardo-design-mode";
import { KardoReservationDrawer, KardoStatusPill } from "@/components/kardo-ds";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  CreateInventoryCountItemDto,
  InventoryCount,
  InventoryCountApplyResultItem,
} from "@/lib/types";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import { useToast } from "@/hooks/use-toast";
import { formatDateTime, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import {
  LoadingState,
  EmptyState,
  ErrorState,
} from "@/components/states";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ProductSearchSelect } from "@/components/product-search-select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const ALLOWED_ITEMS: Array<"ADMIN" | "MANAGER" | "STAFF"> = [
  "ADMIN",
  "MANAGER",
  "STAFF",
];
const ALLOWED_APPLY: Array<"ADMIN" | "MANAGER"> = ["ADMIN", "MANAGER"];

export default function InventoryCountDetailPage() {
  const isProposed = useKardoDesignMode() === "proposed";
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const hasRole = useAuthStore((s) => s.hasRole);
  const canAddItems = hasRole(...ALLOWED_ITEMS);
  const canApply = hasRole(...ALLOWED_APPLY);
  const [reserveTarget, setReserveTarget] = React.useState<{
    productId: string;
    productName: string;
    reservedHint?: number | null;
    triggerEl: HTMLElement | null;
  } | null>(null);
  const [applySummary, setApplySummary] = React.useState<
    InventoryCountApplyResultItem[] | null
  >(null);

  const queryClient = useQueryClient();
  const { toast } = useToast();

  // طبق بخش ۶.۹ — GET /inventory-count/:id
  const countQ = useQuery({
    queryKey: ["inventory-count", id],
    queryFn: () => getInventoryCount(id),
    enabled: !!id,
    refetchInterval: 15_000,
  });

  const categoriesQ = useQuery({
    queryKey: ["categories"],
    queryFn: () => getCategories(),
  });
  const categories = categoriesQ.data ?? [];
  const defaultCategoryId = React.useMemo(() => {
    const general = categories.find((c) => c.name === "عمومی" || c.code === "GENERAL");
    return general?.id ?? categories[0]?.id ?? "";
  }, [categories]);

  // ----- فرم افزودن آیتم -----
  const [itemForm, setItemForm] = React.useState<CreateInventoryCountItemDto>({
    name: "",
    goodQuantity: 0,
    badQuantity: 0,
    note: "",
    voiceText: "",
  });
  const [productId, setProductId] = React.useState<string>("");
  const [productLabel, setProductLabel] = React.useState<string>("");
  const [itemError, setItemError] = React.useState<string | null>(null);

  // ----- وضعیت دیالوگ‌ها -----
  const [finishOpen, setFinishOpen] = React.useState(false);
  const [applyOpen, setApplyOpen] = React.useState(false);

  // ----- mutation‌ها -----
  // طبق بخش ۶.۹ — POST /inventory-count/:id/items
  const addItemMut = useMutation({
    mutationFn: (dto: CreateInventoryCountItemDto) =>
      addInventoryCountItem(id, dto),
    onSuccess: () => {
      toast({
        title: "آیتم اضافه شد",
        description: `"${itemForm.name}" به لیست شمارش اضافه شد.`,
      });
      queryClient.invalidateQueries({
        queryKey: ["inventory-count", id],
      });
      // پاک کردن فرم
      setItemForm({
        name: "",
        categoryId: defaultCategoryId || undefined,
        brandId: undefined,
        vehicleModelId: undefined,
        goodQuantity: 0,
        badQuantity: 0,
        note: "",
        voiceText: "",
      });
      setProductId("");
      setProductLabel("");
      setItemError(null);
    },
    onError: (e: unknown) => {
      const msg =
        e instanceof ApiException
          ? e.message
          : "افزودن آیتم ناموفق بود. دوباره تلاش کنید.";
      toast({
        title: "خطا",
        description: msg,
        variant: "destructive",
      });
    },
  });

  // طبق بخش ۶.۹ — PATCH /inventory-count/:id/finish
  const finishMut = useMutation({
    mutationFn: () => finishInventoryCount(id),
    onSuccess: () => {
      toast({
        title: "شمارش پایان یافت",
        description: "این جلسه انبارگردانی پایان یافت.",
      });
      setFinishOpen(false);
      queryClient.invalidateQueries({
        queryKey: ["inventory-count", id],
      });
    },
    onError: (e: unknown) => {
      const msg =
        e instanceof ApiException
          ? e.message
          : "پایان شمارش ناموفق بود. دوباره تلاش کنید.";
      toast({
        title: "خطا",
        description: msg,
        variant: "destructive",
      });
    },
  });

  // طبق بخش ۶.۹ — POST /inventory-count/:id/apply
  const applyMut = useMutation({
    mutationFn: () => applyInventoryCount(id),
    onSuccess: (results) => {
      toast({
        title: "اعمال شد",
        description:
          "موجودی واقعی با نتیجه‌ی انبارگردانی به‌روزرسانی شد.",
      });
      setApplyOpen(false);
      if (isProposed && Array.isArray(results)) {
        setApplySummary(results);
      }
      queryClient.invalidateQueries({
        queryKey: ["inventory-count", id],
      });
      queryClient.invalidateQueries({
        queryKey: ["inventory", "current-stock"],
      });
      queryClient.invalidateQueries({ queryKey: ["inventory", "logs"] });
    },
    onError: (e: unknown) => {
      const msg =
        e instanceof ApiException
          ? e.message
          : "اعمال انبارگردانی ناموفق بود. دوباره تلاش کنید.";
      toast({
        title: "خطا",
        description: msg,
        variant: "destructive",
      });
    },
  });

  const handleAddItem = () => {
    if (!itemForm.name.trim()) {
      setItemError("نام آیتم اجباری است.");
      return;
    }
    const good = Number(itemForm.goodQuantity ?? 0);
    const bad = Number(itemForm.badQuantity ?? 0);
    if (good < 0 || bad < 0) {
      setItemError("مقادیر تعداد نمی‌توانند منفی باشند.");
      return;
    }
    setItemError(null);
    const dto: CreateInventoryCountItemDto = {
      name: itemForm.name.trim(),
      productId: productId || undefined,
      categoryId: itemForm.categoryId || defaultCategoryId || undefined,
      brandId: itemForm.brandId?.trim() || undefined,
      vehicleModelId: itemForm.vehicleModelId?.trim() || undefined,
      goodQuantity: good,
      badQuantity: bad,
      note: itemForm.note?.trim() || undefined,
      voiceText: itemForm.voiceText?.trim() || undefined,
    };
    addItemMut.mutate(dto);
  };

  if (!id) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="جزئیات انبارگردانی" icon={ClipboardList} />
        <ErrorState message="شناسه انبارگردانی نامعتبر است." />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="جزئیات انبارگردانی"
        description={`شناسه: ${id}`}
        icon={ClipboardList}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFinishOpen(true)}
              disabled={
                !countQ.data ||
                countQ.data.status === "FINISHED" ||
                countQ.data.status === "APPLIED" ||
                finishMut.isPending
              }
            >
              <CheckCircle2 className="h-4 w-4" />
              پایان شمارش
            </Button>
            {canApply ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() => setApplyOpen(true)}
                disabled={
                  countQ.data?.status !== "FINISHED" ||
                  applyMut.isPending
                }
                title={
                  countQ.data && countQ.data.status !== "FINISHED"
                    ? "اعمال روی موجودی فقط پس از پایان شمارش (وضعیت FINISHED) مجاز است"
                    : undefined
                }
              >
                <PlayCircle className="h-4 w-4" />
                اعمال روی موجودی
              </Button>
            ) : null}
          </div>
        }
      />

      {countQ.isLoading ? (
        <LoadingState label="در حال بارگذاری انبارگردانی..." />
      ) : countQ.isError || !countQ.data ? (
        <ErrorState
          message={
            countQ.error instanceof ApiException
              ? countQ.error.message
              : "انبارگردانی مورد نظر یافت نشد یا بارگذاری آن ناموفق بود."
          }
          onRetry={() => countQ.refetch()}
        />
      ) : (
        <CountView
          countQ={countQ}
          isProposed={isProposed}
          canApply={canApply}
          onInspectReservation={(t) => setReserveTarget(t)}
        />
      )}

      {/* فرم افزودن آیتم — فقط در صورت مجاز بودن و وجود سشن باز */}
      {canAddItems &&
      countQ.data &&
      countQ.data.status !== "FINISHED" &&
      countQ.data.status !== "APPLIED" ? (
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Plus className="h-4 w-4 text-accent" />
              افزودن آیتم
            </CardTitle>
            <CardDescription>
              یک قلم جدید به لیست شمارش اضافه کنید.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="i-name">
                  نام قلم <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="i-name"
                  value={itemForm.name ?? ""}
                  onChange={(e) =>
                    setItemForm((s) => ({ ...s, name: e.target.value }))
                  }
                  placeholder="لنت ترمز جلو"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="i-product">محصول (اختیاری)</Label>
                <ProductSearchSelect
                  value={productId}
                  onChange={(p) => {
                    setProductId(p?.id ?? "");
                    setProductLabel(p?.name ?? "");
                    setItemForm((s) => ({
                      ...s,
                      name: p?.name && !s.name ? p.name : s.name,
                      categoryId: p?.categoryId || defaultCategoryId || s.categoryId,
                    }));
                  }}
                  placeholder="جستجوی محصول..."
                />
                {productId ? (
                  <span className="text-xs text-muted-foreground">
                    انتخاب‌شده: {productLabel || productId}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="i-good">تعداد سالم</Label>
                <Input
                  id="i-good"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={itemForm.goodQuantity ?? 0}
                  onChange={(e) =>
                    setItemForm((s) => ({
                      ...s,
                      goodQuantity: Number(e.target.value),
                    }))
                  }
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="i-bad">تعداد خراب</Label>
                <Input
                  id="i-bad"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={itemForm.badQuantity ?? 0}
                  onChange={(e) =>
                    setItemForm((s) => ({
                      ...s,
                      badQuantity: Number(e.target.value),
                    }))
                  }
                />
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-2">
                <Label htmlFor="i-note">یادداشت (اختیاری)</Label>
                <Input
                  id="i-note"
                  value={itemForm.note ?? ""}
                  onChange={(e) =>
                    setItemForm((s) => ({ ...s, note: e.target.value }))
                  }
                  placeholder="توضیح کوتاه..."
                  maxLength={200}
                />
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-2">
                <Label htmlFor="i-voice" className="flex items-center gap-1">
                  <Mic className="h-3.5 w-3.5" />
                  متن گفتار (اختیاری)
                </Label>
                <Textarea
                  id="i-voice"
                  value={itemForm.voiceText ?? ""}
                  onChange={(e) =>
                    setItemForm((s) => ({
                      ...s,
                      voiceText: e.target.value,
                    }))
                  }
                  placeholder="متن پیاده‌سازی‌شده‌ی گفتار..."
                  rows={2}
                />
              </div>

              {/* انتخاب دسته‌بندی (با پیش‌فرض عمومی) و شناسه‌های تکمیلی */}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="i-cat">دسته‌بندی کالا</Label>
                <Select
                  value={itemForm.categoryId || defaultCategoryId || "__none"}
                  onValueChange={(v) =>
                    setItemForm((s) => ({
                      ...s,
                      categoryId: v === "__none" ? undefined : v,
                    }))
                  }
                >
                  <SelectTrigger id="i-cat">
                    <SelectValue placeholder="انتخاب دسته‌بندی (پیش‌فرض: عمومی)" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.length === 0 ? (
                      <SelectItem value="__none">عمومی</SelectItem>
                    ) : null}
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} {c.code ? `(${c.code})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="i-brand">شناسه برند (اختیاری)</Label>
                <Input
                  id="i-brand"
                  value={(itemForm as CreateInventoryCountItemDto).brandId ?? ""}
                  onChange={(e) =>
                    setItemForm((s) => ({
                      ...s,
                      brandId: e.target.value || undefined,
                    }))
                  }
                  placeholder="brandId"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="i-vm">شناسه مدل خودرو (اختیاری)</Label>
                <Input
                  id="i-vm"
                  value={(itemForm as CreateInventoryCountItemDto).vehicleModelId ?? ""}
                  onChange={(e) =>
                    setItemForm((s) => ({
                      ...s,
                      vehicleModelId: e.target.value || undefined,
                    }))
                  }
                  placeholder="vehicleModelId"
                />
              </div>
            </div>

            {itemError ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{itemError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={handleAddItem}
                disabled={addItemMut.isPending}
              >
                <Plus className="h-4 w-4" />
                {addItemMut.isPending ? "در حال افزودن..." : "افزودن آیتم"}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* دیالوگ پایان شمارش */}
      <ConfirmDialog
        open={finishOpen}
        onOpenChange={setFinishOpen}
        title="پایان شمارش"
        description="با تأیید این مرحله، جلسه انبارگردانی به‌عنوان تکمیل‌شده علامت‌گذاری می‌شود و آماده اعمال روی موجودی خواهد بود."
        confirmText="تأیید و پایان شمارش"
        cancelText="انصراف"
        loading={finishMut.isPending}
        onConfirm={() => finishMut.mutate()}
      />

      {/* دیالوگ اعمال روی موجودی — عملیات برگشت‌ناپذیر */}
      <ConfirmDialog
        open={applyOpen}
        onOpenChange={setApplyOpen}
        title="اعمال روی موجودی واقعی"
        description="با تأیید این مرحله، موجودی واقعی انبار مطابق مقادیر شمارش‌شده به‌روزرسانی می‌شود و این تغییر برگشت‌ناپذیر است."
        confirmText="تأیید و اعمال موجودی"
        cancelText="انصراف"
        destructive
        loading={applyMut.isPending}
        onConfirm={() => applyMut.mutate()}
      />

      <KardoReservationDrawer
        open={reserveTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReserveTarget(null);
        }}
        productId={reserveTarget?.productId ?? null}
        productName={reserveTarget?.productName ?? null}
        reservedHint={reserveTarget?.reservedHint ?? null}
        returnFocusTo={reserveTarget?.triggerEl ?? null}
      />

      <Dialog open={applySummary !== null} onOpenChange={(o) => !o && setApplySummary(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              گزارش نتایج اعمال انبارگردانی روی موجودی
            </DialogTitle>
            <DialogDescription className="text-xs">
              تغییرات اعمال‌شده، اقلام متصل‌نشده و تعارض‌های رزرو از خروجی سرور:
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-y-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead>کالا / قلم</TableHead>
                  <TableHead className="text-end">قبلی</TableHead>
                  <TableHead className="text-end">جدید</TableHead>
                  <TableHead className="text-end">اختلاف</TableHead>
                  <TableHead>وضعیت / رزرو</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(applySummary ?? []).map((row, idx) => (
                  <TableRow key={idx}>
                    <TableCell className="text-xs font-medium">
                      {row.product ?? row.item ?? "—"}
                    </TableCell>
                    <TableCell className="text-end tabular-nums text-xs">
                      {row.oldQty != null ? formatNumber(row.oldQty) : "—"}
                    </TableCell>
                    <TableCell className="text-end tabular-nums text-xs">
                      {row.newQty != null ? formatNumber(row.newQty) : "—"}
                    </TableCell>
                    <TableCell className="text-end tabular-nums text-xs font-bold">
                      {row.diff != null
                        ? `${row.diff > 0 ? "+" : ""}${formatNumber(row.diff)}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-xs">
                      {row.status === "NO_PRODUCT_LINK" ? (
                        <KardoStatusPill tone="neutral" label="متصل به کالا نیست (نادیده‌گرفته‌شد)" />
                      ) : row.hasReservationConflict ? (
                        <KardoStatusPill
                          tone="warning"
                          label={`کسری رزرو: ${formatNumber(row.reservationShortage ?? 0)}`}
                        />
                      ) : (
                        <KardoStatusPill tone="success" label="اعمال‌شده" />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DialogFooter>
            <Button type="button" size="sm" onClick={() => setApplySummary(null)}>
              بستن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ----- نمایش اطلاعات سشن + جدول آیتم‌ها -----
function CountView({
  countQ,
  isProposed,
  canApply,
  onInspectReservation,
}: {
  countQ: UseQueryResult<InventoryCount>;
  isProposed: boolean;
  canApply: boolean;
  onInspectReservation: (target: {
    productId: string;
    productName: string;
    reservedHint?: number | null;
    triggerEl: HTMLElement | null;
  }) => void;
}) {
  const data = countQ.data;
  if (!data) return null;

  const items = data.items ?? [];

  const statusBadge = (() => {
    const s = data.status ?? "ACTIVE";
    if (s === "FINISHED")
      return (
        <Badge className="bg-amber-100 text-amber-700">پایان‌یافته</Badge>
      );
    if (s === "APPLIED")
      return (
        <Badge className="bg-emerald-100 text-emerald-700">اعمال‌شده</Badge>
      );
    return (
      <Badge variant="secondary" className="bg-sky-100 text-sky-700">
        در حال انجام
      </Badge>
    );
  })();

  return (
    <>
      {/* اطلاعات سشن */}
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">اطلاعات جلسه</CardTitle>
          <CardDescription>
            جزئیات جلسه‌ی انبارگردانی و وضعیت فعلی.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
            <Info label="شناسه سشن" value={data.sessionId} />
            <Info
              label="موقعیت"
              value={data.location?.name ?? data.locationId}
            />
            <Info label="وضعیت" value={undefined} extra={statusBadge} />
            <Info label="تعداد آیتم‌ها" value={formatNumber(items.length)} />
            <Info
              label="تاریخ شروع"
              value={formatDateTime(data.createdAt)}
            />
            <Info
              label="تاریخ پایان"
              value={formatDateTime(data.finishedAt)}
            />
          </div>
        </CardContent>
      </Card>

      {/* هشدار اقلام بدون لینک کالا */}
      {(() => {
        const unlinkedCount = items.filter((i) => !i.productId).length;
        if (unlinkedCount === 0) return null;
        return (
          <Alert className="border-amber-500/60 bg-amber-500/10 text-amber-900 dark:text-amber-200">
            <AlertCircle className="h-4 w-4 text-amber-600" />
            <AlertDescription className="text-xs font-medium">
              {formatNumber(unlinkedCount)} قلم در این شمارش به کالای انبار متصل نیست و هنگام اعمال روی موجودی لحاظ نمی‌شود.
              {unlinkedCount === items.length
                ? " تا زمانی که حداقل یک قلم متصل وجود نداشته باشد، اعمال شمارش مجاز نیست."
                : ""}
            </AlertDescription>
          </Alert>
        );
      })()}

      {/* هشدار تعارض شمارش با رزروهای فعال */}
      {(data as any).hasReservationConflict && (
        <Alert variant="destructive" className="border-amber-500 bg-amber-500/10 text-amber-900 dark:text-amber-200">
          <AlertCircle className="h-4 w-4 text-amber-600" />
          <AlertDescription className="font-bold text-xs">
            ⚠️ تعارض موجودی فیزیکی با رزروهای فعال: در این جلسه، تعداد شمارش‌شده از جمع کل رزروهای فعال سفارش‌ها کمتر است (مجموع کسری: {formatNumber((data as any).totalReservationShortage || 0)}). اعمال این شمارش ممکن است به کسری مواد در خط تولید بینجامد.
          </AlertDescription>
        </Alert>
      )}

      {/* جدول آیتم‌ها */}
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">آیتم‌های شمارش‌شده</CardTitle>
          <CardDescription>
            فهرست اقلامی که در این جلسه شمرده شده‌اند.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {items.length === 0 ? (
            <EmptyState
              title="هنوز آیتمی اضافه نشده"
              description="از فرم پایین، اولین قلم را به این شمارش اضافه کنید."
              icon={ClipboardList}
            />
          ) : (
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="min-w-[180px]">نام قلم</TableHead>
                    <TableHead>محصول</TableHead>
                    <TableHead className="text-end">سالم</TableHead>
                    <TableHead className="text-end">خراب</TableHead>
                    <TableHead className="text-end">مجموع</TableHead>
                    <TableHead className="min-w-[180px]">یادداشت</TableHead>
                    <TableHead className="min-w-[200px]">متن گفتار</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((it) => (
                    <TableRow key={it.id}>
                      <TableCell className="font-medium">
                        {it.name}
                        {it.productId ? (
                          <span className="block text-xs text-muted-foreground">
                            {it.product?.name ?? it.productId}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {it.product?.name ?? "—"}
                      </TableCell>
                      <TableCell className="text-end">
                        <div className="flex flex-col items-end gap-1">
                          <Badge
                            variant="outline"
                            className="border-emerald-200 bg-emerald-50 text-emerald-700"
                          >
                            {formatNumber(it.goodQuantity ?? 0)}
                          </Badge>
                          {(it as any).hasReservationConflict &&
                            (isProposed && canApply && it.productId ? (
                              <button
                                type="button"
                                onClick={(e) =>
                                  onInspectReservation({
                                    productId: it.productId!,
                                    productName: it.product?.name ?? it.name,
                                    reservedHint: Number((it as any).reservedQuantity ?? 0),
                                    triggerEl: e.currentTarget,
                                  })
                                }
                                title="مشاهده تفکیک رزرو کالا"
                                className="inline-flex items-center rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] h-5 px-1.5 font-bold whitespace-nowrap cursor-pointer underline-offset-2 hover:underline"
                              >
                                تعارض با {formatNumber((it as any).reservedQuantity ?? 0)} رزرو (جزئیات)
                              </button>
                            ) : (
                              <Badge variant="destructive" className="bg-amber-600 hover:bg-amber-700 text-white text-[10px] h-4.5 px-1 font-bold whitespace-nowrap">
                                تعارض با {(it as any).reservedQuantity} رزرو
                              </Badge>
                            ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-end">
                        <Badge
                          variant="outline"
                          className="border-rose-200 bg-rose-50 text-rose-700"
                        >
                          {formatNumber(it.badQuantity ?? 0)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-end font-semibold">
                        {formatNumber(
                          (it.goodQuantity ?? 0) + (it.badQuantity ?? 0)
                        )}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate text-muted-foreground">
                        {it.note ?? "—"}
                      </TableCell>
                      <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">
                        {it.voiceText ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function Info({
  label,
  value,
  extra,
}: {
  label: string;
  value?: string | null;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      {extra ? (
        <div>{extra}</div>
      ) : (
        <span className="font-medium">{value && value !== "" ? value : "—"}</span>
      )}
    </div>
  );
}
